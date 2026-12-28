"""Re-run the measurements quoted in the report.

    python experiments.py
"""

import os
import tempfile
import threading
from pathlib import Path

from lightdrop import Receiver, Sender


def lightdrop_table(size=1_000_000):
    data = os.urandom(size)
    tmp = Path(tempfile.mkdtemp())
    src = tmp / "test.bin"
    src.write_bytes(data)
    print(f"LightDrop, {size} byte file, 1024-byte packets")
    print(f"{'loss':>5} {'corrupt':>8} {'sent':>6} {'resent':>7} {'rounds':>7} {'time s':>7} {'ok':>4}")
    for loss, corrupt in [(0, 0), (0.05, 0.01), (0.1, 0.02), (0.2, 0.05), (0.3, 0.05), (0.5, 0.1)]:
        rx = Receiver("127.0.0.1", 0, tmp / "out", log=None)
        t = threading.Thread(target=rx.receive_one, daemon=True)
        t.start()
        s = Sender(src, "127.0.0.1", rx.port, loss=loss, corrupt=corrupt, seed=1, log=None).send()
        t.join(10)
        rx.close()
        print(f"{loss:>5} {corrupt:>8} {s['data_sent']:>6} {s['retransmitted']:>7} "
              f"{s['nack_rounds']:>7} {s['seconds']:>7} {str(s['ok']):>4}")


if __name__ == "__main__":
    lightdrop_table()
