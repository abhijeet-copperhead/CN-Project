"""LightDrop - reliable file transfer over UDP.

The file is split into numbered packets, every packet carries a CRC-32
checksum, and the receiver asks again (NACK) for any packet that was lost
or corrupted until the whole file has arrived. The final file is checked
with SHA-256.
"""

from .packet import Packet, PacketType, CorruptPacket, encode, decode, split_file
from .channel import LossyChannel
from .sender import Sender
from .receiver import Receiver

__all__ = [
    "Packet", "PacketType", "CorruptPacket", "encode", "decode", "split_file",
    "LossyChannel", "Sender", "Receiver",
]
