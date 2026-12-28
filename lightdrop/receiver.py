"""LightDrop receiver: collects packets, checks CRCs, NACKs the gaps."""

from __future__ import annotations

import hashlib
import json
import socket
import time
from pathlib import Path

from .packet import (MAX_DATAGRAM, MAX_NACK, CorruptPacket, PacketType, decode,
                     encode, pack_seq_list)


class Receiver:
    def __init__(self, host: str = "0.0.0.0", port: int = 9000, out_dir: str | Path = ".",
                 idle_timeout: float = 30.0, log=print):
        self.out_dir = Path(out_dir)
        self.idle_timeout = idle_timeout
        self.log = log or (lambda *a, **k: None)
        self.sock = socket.socket(socket.AF_INET, socket.SOCK_DGRAM)
        try:
            self.sock.setsockopt(socket.SOL_SOCKET, socket.SO_RCVBUF, 4 * 1024 * 1024)
        except OSError:
            pass
        self.sock.bind((host, port))
        self.port = self.sock.getsockname()[1]

    def _reply(self, addr, ptype, session, seq, total, payload=b""):
        self.sock.sendto(encode(ptype, session, seq, total, payload), addr)

    def receive_one(self) -> dict:
        """Receive a single file and return statistics about it."""
        session = None
        meta = None
        chunks: dict[int, bytes] = {}
        total = 0
        stats = {"received": 0, "corrupt": 0, "duplicates": 0, "nacks_sent": 0}
        result = None
        self.sock.settimeout(1.0)
        last_activity = time.monotonic()

        while True:
            if time.monotonic() - last_activity > self.idle_timeout:
                raise TimeoutError("no packets for %.0f s" % self.idle_timeout)
            try:
                data, addr = self.sock.recvfrom(MAX_DATAGRAM)
            except socket.timeout:
                if result is not None:          # finished and sender went quiet
                    break
                continue
            except ConnectionResetError:
                continue
            last_activity = time.monotonic()
            try:
                pkt = decode(data)
            except CorruptPacket:
                stats["corrupt"] += 1           # dropped; will be NACKed later
                continue

            if pkt.type == PacketType.META:
                if session is None:
                    session, total = pkt.session, pkt.total
                    meta = json.loads(pkt.payload.decode())
                    self.log(f"[receiver] incoming {meta['name']} ({meta['size']} bytes, "
                             f"{total} packets) from {addr[0]}:{addr[1]}")
                if pkt.session == session:
                    self._reply(addr, PacketType.META_ACK, session, 0, total)
                continue

            if session is None or pkt.session != session:
                continue

            if pkt.type == PacketType.DATA:
                if pkt.seq >= total:
                    continue
                if pkt.seq in chunks:
                    stats["duplicates"] += 1
                else:
                    chunks[pkt.seq] = pkt.payload
                    stats["received"] += 1

            elif pkt.type == PacketType.DONE:
                if result is not None:
                    self._reply(addr, PacketType.COMPLETE, session, 0, total,
                                json.dumps(result).encode())
                    continue
                missing = [s for s in range(total) if s not in chunks]
                if missing:
                    stats["nacks_sent"] += 1
                    self._reply(addr, PacketType.NACK, session, len(missing), total,
                                pack_seq_list(missing[:MAX_NACK]))
                    continue
                result = self._finish(meta, chunks, total)
                self._reply(addr, PacketType.COMPLETE, session, 0, total,
                            json.dumps(result).encode())
                self.sock.settimeout(0.5)       # linger for a repeated DONE

        stats.update(result)
        return stats

    def _finish(self, meta: dict, chunks: dict[int, bytes], total: int) -> dict:
        data = b"".join(chunks[i] for i in range(total))[: meta["size"]]
        digest = hashlib.sha256(data).hexdigest()
        ok = digest == meta["sha256"]
        self.out_dir.mkdir(parents=True, exist_ok=True)
        out = self.out_dir / ("received_" + Path(meta["name"]).name)
        out.write_bytes(data)
        self.log(f"[receiver] saved {out} - SHA-256 {'OK' if ok else 'MISMATCH'}")
        return {"ok": ok, "sha256": digest, "path": str(out)}

    def close(self) -> None:
        self.sock.close()
