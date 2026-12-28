"""A UDP socket wrapper that can drop or damage packets on purpose.

On localhost almost nothing is lost, so to show error detection and
recovery we inject faults: each outgoing datagram is dropped with
probability `loss` and has one random bit flipped with probability
`corrupt`.
"""

from __future__ import annotations

import random
import socket


class LossyChannel:
    def __init__(self, sock: socket.socket, loss: float = 0.0, corrupt: float = 0.0,
                 seed: int | None = None):
        if not (0 <= loss < 1 and 0 <= corrupt < 1):
            raise ValueError("loss and corrupt must be in [0, 1)")
        self.sock = sock
        self.loss = loss
        self.corrupt = corrupt
        self.rng = random.Random(seed)
        self.sent = 0
        self.dropped = 0
        self.corrupted = 0

    def sendto(self, data: bytes, addr) -> None:
        self.sent += 1
        if self.loss and self.rng.random() < self.loss:
            self.dropped += 1
            return
        if self.corrupt and self.rng.random() < self.corrupt:
            self.corrupted += 1
            buf = bytearray(data)
            i = self.rng.randrange(len(buf))
            buf[i] ^= 1 << self.rng.randrange(8)
            data = bytes(buf)
        self.sock.sendto(data, addr)
