"""LightDrop sender.

Protocol (selective repeat with negative acknowledgements):

  1. META     -> receiver, repeated until META_ACK arrives
  2. DATA 0..N-1 sent back to back
  3. DONE     -> receiver answers NACK [missing seqs] or COMPLETE
  4. resend only the NACKed packets, go to 3
"""

from __future__ import annotations

import hashlib
import json
import os
import random
import socket
import time
from pathlib import Path

from .channel import LossyChannel
from .packet import (DEFAULT_CHUNK, MAX_DATAGRAM, CorruptPacket, PacketType,
                     decode, encode, split_file, unpack_seq_list)


class TransferError(Exception):
    pass


class Sender:
    def __init__(self, path: str | Path, host: str = "127.0.0.1", port: int = 9000,
                 chunk_size: int = DEFAULT_CHUNK, loss: float = 0.0, corrupt: float = 0.0,
                 timeout: float = 0.5, max_retries: int = 20, max_rounds: int = 200,
                 seed: int | None = None, log=print):
        self.path = Path(path)
        self.addr = (host, port)
        self.chunk_size = chunk_size
        self.timeout = timeout
        self.max_retries = max_retries
        self.max_rounds = max_rounds
        self.log = log or (lambda *a, **k: None)
        self.sock = socket.socket(socket.AF_INET, socket.SOCK_DGRAM)
        self.sock.settimeout(timeout)
        self.channel = LossyChannel(self.sock, loss, corrupt, seed)
        self.session = random.Random(seed).getrandbits(32) if seed is not None \
            else int.from_bytes(os.urandom(4), "big")

    # --------------------------------------------------------------- helpers
    def _send(self, ptype, seq=0, payload=b""):
        self.channel.sendto(encode(ptype, self.session, seq, self.total, payload), self.addr)

    def _wait_for(self, *types):
        """Wait one timeout for a reply of the given types from our session."""
        deadline = time.monotonic() + self.timeout
        while True:
            left = deadline - time.monotonic()
            if left <= 0:
                return None
            self.sock.settimeout(left)
            try:
                data, _ = self.sock.recvfrom(MAX_DATAGRAM)
            except socket.timeout:
                return None
            except ConnectionResetError:      # Windows: ICMP port unreachable
                return None
            try:
                pkt = decode(data)
            except CorruptPacket:
                continue
            if pkt.session == self.session and pkt.type in types:
                return pkt

    # --------------------------------------------------------------- main
    def send(self) -> dict:
        data = self.path.read_bytes()
        chunks = split_file(data, self.chunk_size)
        self.total = len(chunks)
        digest = hashlib.sha256(data).hexdigest()
        stats = {"file": self.path.name, "bytes": len(data), "packets": self.total,
                 "data_sent": 0, "retransmitted": 0, "nack_rounds": 0,
                 "control_retries": 0}
        t0 = time.monotonic()

        # 1. handshake
        meta = json.dumps({"name": self.path.name, "size": len(data),
                           "chunk_size": self.chunk_size, "sha256": digest}).encode()
        for attempt in range(self.max_retries):
            self._send(PacketType.META, 0, meta)
            if self._wait_for(PacketType.META_ACK):
                break
            stats["control_retries"] += 1
        else:
            raise TransferError("receiver did not answer META")
        self.log(f"[sender] session {self.session:08x}: {self.path.name}, "
                 f"{len(data)} bytes in {self.total} packets of {self.chunk_size} B")

        # 2. send every packet once
        for seq, chunk in enumerate(chunks):
            self._send(PacketType.DATA, seq, chunk)
            stats["data_sent"] += 1

        # 3./4. ask what is missing, resend it
        result = None
        retries = 0
        while stats["nack_rounds"] < self.max_rounds:
            self._send(PacketType.DONE)
            reply = self._wait_for(PacketType.NACK, PacketType.COMPLETE)
            if reply is None:
                retries += 1
                stats["control_retries"] += 1
                if retries > self.max_retries:
                    raise TransferError("receiver stopped answering")
                continue
            retries = 0
            if reply.type == PacketType.COMPLETE:
                result = json.loads(reply.payload.decode())
                break
            missing = unpack_seq_list(reply.payload)
            stats["nack_rounds"] += 1
            self.log(f"[sender] round {stats['nack_rounds']}: receiver missing "
                     f"{reply.seq} packet(s), resending {len(missing)}")
            for seq in missing:
                if 0 <= seq < self.total:
                    self._send(PacketType.DATA, seq, chunks[seq])
                    stats["data_sent"] += 1
                    stats["retransmitted"] += 1
        else:
            raise TransferError("too many NACK rounds")

        elapsed = time.monotonic() - t0
        stats.update({
            "ok": bool(result and result.get("ok")),
            "sha256": digest,
            "seconds": round(elapsed, 3),
            "throughput_kBps": round(len(data) / 1024 / elapsed, 1) if elapsed else 0,
            "dropped_by_channel": self.channel.dropped,
            "corrupted_by_channel": self.channel.corrupted,
        })
        self.sock.close()
        return stats
