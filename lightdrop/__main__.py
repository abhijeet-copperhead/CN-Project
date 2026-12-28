"""LightDrop command line.

  python -m lightdrop receive --port 9000 --out downloads
  python -m lightdrop send photo.jpg --host 127.0.0.1 --port 9000 --loss 0.2 --corrupt 0.05
  python -m lightdrop demo --size 500000 --loss 0.2 --corrupt 0.05
"""

from __future__ import annotations

import argparse
import os
import tempfile
import threading
from pathlib import Path

from .packet import DEFAULT_CHUNK
from .receiver import Receiver
from .sender import Sender, TransferError


def print_stats(s: dict) -> None:
    print("\n  ---------------- transfer report ----------------")
    print(f"  file               : {s['file']} ({s['bytes']} bytes)")
    print(f"  packets in file    : {s['packets']}")
    print(f"  DATA packets sent  : {s['data_sent']}  (retransmitted {s['retransmitted']})")
    print(f"  dropped (injected) : {s['dropped_by_channel']}")
    print(f"  corrupted (inject.): {s['corrupted_by_channel']}")
    print(f"  NACK rounds        : {s['nack_rounds']}")
    print(f"  time               : {s['seconds']} s  ({s['throughput_kBps']} KiB/s)")
    print(f"  SHA-256            : {s['sha256'][:32]}...")
    print(f"  result             : {'SUCCESS - file is identical' if s['ok'] else 'FAILED'}")
    print("  -------------------------------------------------\n")


def main(argv=None) -> int:
    p = argparse.ArgumentParser(prog="lightdrop", description="Reliable file transfer over UDP")
    sub = p.add_subparsers(dest="cmd", required=True)

    r = sub.add_parser("receive", help="wait for one file")
    r.add_argument("--host", default="0.0.0.0")
    r.add_argument("--port", type=int, default=9000)
    r.add_argument("--out", default="downloads", help="folder to save into")
    r.add_argument("--keep", action="store_true", help="keep receiving files")

    def common(sp):
        sp.add_argument("--chunk", type=int, default=DEFAULT_CHUNK, help="payload bytes per packet")
        sp.add_argument("--loss", type=float, default=0.0, help="drop probability 0..1")
        sp.add_argument("--corrupt", type=float, default=0.0, help="bit-flip probability 0..1")
        sp.add_argument("--seed", type=int, help="random seed for repeatable runs")

    s = sub.add_parser("send", help="send a file")
    s.add_argument("file")
    s.add_argument("--host", default="127.0.0.1")
    s.add_argument("--port", type=int, default=9000)
    common(s)

    d = sub.add_parser("demo", help="sender + receiver on this machine")
    d.add_argument("--file", help="file to send (default: random bytes)")
    d.add_argument("--size", type=int, default=200_000, help="size of random test file")
    common(d)

    args = p.parse_args(argv)

    if args.cmd == "receive":
        rx = Receiver(args.host, args.port, args.out)
        print(f"[receiver] listening on UDP {args.host}:{rx.port}, saving to {args.out}/")
        try:
            while True:
                st = rx.receive_one()
                print(f"[receiver] packets ok {st['received']}, corrupt dropped {st['corrupt']}, "
                      f"duplicates {st['duplicates']}, NACKs sent {st['nacks_sent']}")
                if not args.keep:
                    return 0 if st["ok"] else 1
        except KeyboardInterrupt:
            return 0
        finally:
            rx.close()

    if args.cmd == "send":
        try:
            st = Sender(args.file, args.host, args.port, args.chunk, args.loss,
                        args.corrupt, seed=args.seed).send()
        except TransferError as exc:
            print(f"[sender] transfer failed: {exc}. Is the receiver running on "
                  f"{args.host}:{args.port}?")
            return 1
        print_stats(st)
        return 0 if st["ok"] else 1

    # demo
    tmp = Path(tempfile.mkdtemp(prefix="lightdrop_"))
    if args.file:
        src = Path(args.file)
    else:
        src = tmp / "random.bin"
        src.write_bytes(os.urandom(args.size))
    rx = Receiver("127.0.0.1", 0, tmp / "out")
    box = {}
    t = threading.Thread(target=lambda: box.update(rx.receive_one()), daemon=True)
    t.start()
    st = Sender(src, "127.0.0.1", rx.port, args.chunk, args.loss, args.corrupt,
                seed=args.seed).send()
    t.join(timeout=10)
    rx.close()
    print_stats(st)
    if box:
        same = Path(box["path"]).read_bytes() == src.read_bytes()
        print(f"  receiver saw {box['corrupt']} corrupt packet(s) (dropped by CRC check), "
              f"{box['duplicates']} duplicate(s)")
        print(f"  byte-for-byte compare with original: {'IDENTICAL' if same else 'DIFFERENT'}")
        print(f"  received copy: {box['path']}\n")
    return 0 if st["ok"] else 1


if __name__ == "__main__":
    raise SystemExit(main())
