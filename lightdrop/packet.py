"""LightDrop packet format.

 0      2      3      4          8          12         16     18         22
 +------+------+------+----------+----------+----------+------+----------+---------
 | 'LD' | ver  | type | session  |   seq    |  total   | len  |  CRC-32  | payload
 +------+------+------+----------+----------+----------+------+----------+---------

All fields are big-endian (network byte order). The CRC-32 covers the whole
header (with the CRC field set to zero) plus the payload, so a flipped bit
anywhere in the datagram is detected.
"""

from __future__ import annotations

import struct
import zlib
from dataclasses import dataclass
from enum import IntEnum

MAGIC = b"LD"
VERSION = 1
HEADER = struct.Struct("!2sBBIIIHI")
HEADER_SIZE = HEADER.size                 # 22 bytes
MAX_DATAGRAM = 1472                       # fits a 1500-byte Ethernet MTU
MAX_PAYLOAD = MAX_DATAGRAM - HEADER_SIZE  # 1450 bytes
DEFAULT_CHUNK = 1024


class PacketType(IntEnum):
    META = 1        # sender -> receiver: file name, size, chunk count, SHA-256
    META_ACK = 2    # receiver -> sender: ready
    DATA = 3        # sender -> receiver: one chunk of the file
    DONE = 4        # sender -> receiver: "I've sent everything, what's missing?"
    NACK = 5        # receiver -> sender: list of missing sequence numbers
    COMPLETE = 6    # receiver -> sender: all chunks received, hash result


class CorruptPacket(Exception):
    """Raised when a datagram fails the magic, length or CRC check."""


@dataclass
class Packet:
    type: PacketType
    session: int
    seq: int
    total: int
    payload: bytes = b""


def _crc(header_wo_crc: bytes, payload: bytes) -> int:
    return zlib.crc32(payload, zlib.crc32(header_wo_crc)) & 0xFFFFFFFF


def encode(ptype: PacketType, session: int, seq: int, total: int, payload: bytes = b"") -> bytes:
    if len(payload) > MAX_PAYLOAD:
        raise ValueError(f"payload {len(payload)} > {MAX_PAYLOAD} bytes")
    header0 = HEADER.pack(MAGIC, VERSION, int(ptype), session, seq, total, len(payload), 0)
    crc = _crc(header0, payload)
    return HEADER.pack(MAGIC, VERSION, int(ptype), session, seq, total, len(payload), crc) + payload


def decode(datagram: bytes) -> Packet:
    if len(datagram) < HEADER_SIZE:
        raise CorruptPacket("too short")
    magic, ver, ptype, session, seq, total, length, crc = HEADER.unpack_from(datagram)
    payload = datagram[HEADER_SIZE:]
    if magic != MAGIC or ver != VERSION:
        raise CorruptPacket("bad magic/version")
    if length != len(payload):
        raise CorruptPacket("length mismatch")
    header0 = HEADER.pack(magic, ver, ptype, session, seq, total, length, 0)
    if _crc(header0, payload) != crc:
        raise CorruptPacket("CRC mismatch")
    try:
        ptype = PacketType(ptype)
    except ValueError as exc:
        raise CorruptPacket("unknown type") from exc
    return Packet(ptype, session, seq, total, payload)


def split_file(data: bytes, chunk_size: int = DEFAULT_CHUNK) -> list[bytes]:
    if not 1 <= chunk_size <= MAX_PAYLOAD:
        raise ValueError(f"chunk size must be 1..{MAX_PAYLOAD}")
    if not data:
        return [b""]
    return [data[i:i + chunk_size] for i in range(0, len(data), chunk_size)]


def pack_seq_list(seqs: list[int]) -> bytes:
    return struct.pack(f"!{len(seqs)}I", *seqs)


def unpack_seq_list(payload: bytes) -> list[int]:
    n = len(payload) // 4
    return list(struct.unpack(f"!{n}I", payload[: n * 4]))


MAX_NACK = MAX_PAYLOAD // 4               # 362 sequence numbers per NACK
