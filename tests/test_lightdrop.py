import os
import tempfile
import threading
import unittest
from pathlib import Path

from lightdrop import CorruptPacket, PacketType, Receiver, Sender, decode, encode, split_file
from lightdrop.packet import MAX_PAYLOAD, pack_seq_list, unpack_seq_list
from lightdrop.sender import TransferError


def transfer(data: bytes, **kw):
    tmp = Path(tempfile.mkdtemp())
    src = tmp / "in.bin"
    src.write_bytes(data)
    rx = Receiver("127.0.0.1", 0, tmp / "out", log=None)
    box = {}
    t = threading.Thread(target=lambda: box.update(rx.receive_one()), daemon=True)
    t.start()
    stats = Sender(src, "127.0.0.1", rx.port, log=None, **kw).send()
    t.join(10)
    rx.close()
    return stats, Path(box["path"]).read_bytes()


class PacketTests(unittest.TestCase):
    def test_roundtrip(self):
        raw = encode(PacketType.DATA, 0xABCD, 5, 9, b"hello")
        p = decode(raw)
        self.assertEqual((p.type, p.session, p.seq, p.total, p.payload),
                         (PacketType.DATA, 0xABCD, 5, 9, b"hello"))

    def test_every_single_bit_flip_detected(self):
        raw = encode(PacketType.DATA, 1, 2, 3, b"some payload bytes")
        for i in range(len(raw) * 8):
            buf = bytearray(raw)
            buf[i // 8] ^= 1 << (i % 8)
            with self.assertRaises(CorruptPacket):
                decode(bytes(buf))

    def test_split(self):
        self.assertEqual(split_file(b"abcdefg", 3), [b"abc", b"def", b"g"])
        self.assertEqual(split_file(b"", 3), [b""])

    def test_nack_list_roundtrip(self):
        seqs = [0, 7, 99, 4_000_000]
        self.assertEqual(unpack_seq_list(pack_seq_list(seqs)), seqs)

    def test_payload_too_large(self):
        with self.assertRaises(ValueError):
            encode(PacketType.DATA, 1, 0, 1, b"x" * (MAX_PAYLOAD + 1))


class TransferTests(unittest.TestCase):
    def test_clean_transfer(self):
        data = os.urandom(100_000)
        stats, got = transfer(data)
        self.assertTrue(stats["ok"])
        self.assertEqual(got, data)

    def test_lossy_corrupt_transfer(self):
        data = os.urandom(300_000)
        stats, got = transfer(data, loss=0.3, corrupt=0.1, seed=42)
        self.assertTrue(stats["ok"])
        self.assertEqual(got, data)
        self.assertGreater(stats["retransmitted"], 0)

    def test_empty_file(self):
        stats, got = transfer(b"")
        self.assertTrue(stats["ok"])
        self.assertEqual(got, b"")

    def test_largest_packets(self):
        data = os.urandom(50_000)
        stats, got = transfer(data, chunk_size=MAX_PAYLOAD, loss=0.1, seed=3)
        self.assertEqual(got, data)

    def test_receiver_not_running(self):
        tmp = Path(tempfile.mkdtemp())
        (tmp / "a.bin").write_bytes(b"abc")
        with self.assertRaises(TransferError):
            Sender(tmp / "a.bin", "127.0.0.1", 9, timeout=0.05, max_retries=3, log=None).send()


if __name__ == "__main__":
    unittest.main()
