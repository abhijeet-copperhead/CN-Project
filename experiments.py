"""Re-run the measurements quoted in the report.

    python experiments.py
"""

import os
import tempfile
import threading
from pathlib import Path

from lightdrop import Receiver, Sender
from safeexit import Building, EvacuationNetwork

OFFICE = Path(__file__).parent / "safeexit" / "buildings" / "office.json"


def safeexit_table():
    b = Building.load(OFFICE)
    scenarios = [
        ("Fire at S6", ["S6"]),
        ("Fire at S10", ["S10"]),
        ("Fire at S10 + S8", ["S10", "S8"]),
        ("Fire at S1 + S10", ["S1", "S10"]),
    ]
    modes = [("Plain DV", False, False), ("Poisoned reverse", True, False),
             ("Poison + loop guard", True, True)]
    net = EvacuationNetwork(b)
    print(f"SafeExit cold start: {net.run()} rounds, {net.messages_sent} messages\n")
    print(f"{'Scenario':<20}" + "".join(f"{m[0]:>24}" for m in modes))
    for name, fire in scenarios:
        row = f"{name:<20}"
        for _, poison, guard in modes:
            net = EvacuationNetwork(b, poisoned_reverse=poison, loop_guard=guard)
            net.run()
            m0 = net.messages_sent
            net.set_fire(*fire)
            r = net.run()
            row += f"{f'{r} rnd / {net.messages_sent - m0} msg':>24}"
        print(row)
    print()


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
    safeexit_table()
    lightdrop_table()
