"""Draw the report figures as SVG (stdlib only), from the real program output.

    python3 report/figures.py         -> report/fig/*.svg
Convert to PNG with:  soffice --headless --convert-to png --outdir report/fig report/fig/*.svg
"""

import json
import os
import sys
import tempfile
import threading
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
sys.path.insert(0, str(ROOT))

from lightdrop import Receiver, Sender                      # noqa: E402

OUT = ROOT / "report" / "fig"
OUT.mkdir(parents=True, exist_ok=True)
FONT = "Times New Roman"
ARROW_DEFS = """<defs>
<marker id="ah" viewBox="0 0 10 10" refX="9" refY="5" markerUnits="userSpaceOnUse" markerWidth="22" markerHeight="22" orient="auto-start-reverse">
<path d="M0,0 L10,5 L0,10 z" fill="{c}"/></marker></defs>"""


def svg(name, w, h, body, arrow_colour="#000"):
    doc = (f'<svg xmlns="http://www.w3.org/2000/svg" width="{w}" height="{h}" viewBox="0 0 {w} {h}">'
           + ARROW_DEFS.format(c=arrow_colour)
           + f'<rect width="{w}" height="{h}" fill="white"/>' + body + "</svg>")
    (OUT / f"{name}.svg").write_text(doc, encoding="utf-8")


def text(x, y, s, size=28, anchor="middle", weight="normal", fill="#000"):
    return (f'<text x="{x}" y="{y}" font-family="{FONT}" font-size="{size}" '
            f'text-anchor="{anchor}" font-weight="{weight}" fill="{fill}">{s}</text>')


# ----------------------------------------------------------- Fig: packet fmt
def fig_packet():
    fields = [("Magic 'LD'", 2), ("Ver", 1), ("Type", 1), ("Session ID", 4), ("Seq. no.", 4),
              ("Total", 4), ("Len", 2), ("CRC-32", 4)]
    unit, x, y, h = 60, 40, 80, 90
    body = text(40, 45, "Header: 22 bytes (network byte order)", 28, anchor="start", weight="bold")
    off = 0
    for name, size in fields:
        wdt = size * unit
        body += f'<rect x="{x}" y="{y}" width="{wdt}" height="{h}" fill="#e8eef8" stroke="#000" stroke-width="2"/>'
        body += text(x + wdt / 2, y + 42, name, 24 if size > 1 else 20)
        body += text(x + wdt / 2, y + 74, f"{size} B", 20, fill="#444")
        body += text(x, y + h + 30, str(off), 20, fill="#444")
        x += wdt
        off += size
    body += text(x, y + h + 30, str(off), 20, fill="#444")
    body += f'<rect x="{x}" y="{y}" width="260" height="{h}" fill="#fff4d6" stroke="#000" stroke-width="2"/>'
    body += text(x + 130, y + 42, "Payload", 26) + text(x + 130, y + 74, "0 - 1450 B", 20, fill="#444")
    body += text(40, y + h + 80, "CRC-32 is computed over header (CRC field = 0) + payload. "
                 "Max datagram 1472 B = 1500 B Ethernet MTU - 20 B IP - 8 B UDP.", 22, anchor="start")
    svg("fig_packet_format", x + 300, y + h + 110, body)


# ------------------------------------------------------------- Fig: sequence
def fig_sequence():
    W, L, R = 1300, 260, 1040
    msgs = [
        ("META (name, size, SHA-256)", "r", False), ("META_ACK", "l", False),
        ("DATA 0", "r", False), ("DATA 1", "r", True), ("DATA 2", "r", False),
        ("DATA 3  (bit error: CRC fails, dropped)", "r", "c"), ("DATA 4 ... N-1", "r", False),
        ("DONE", "r", False), ("NACK [1, 3]", "l", False),
        ("DATA 1 (resend)", "r", False), ("DATA 3 (resend)", "r", False),
        ("DONE", "r", False), ("COMPLETE (SHA-256 OK)", "l", False),
    ]
    top, step = 115, 52
    H = top + step * len(msgs) + 40
    body = (f'<rect x="{L-110}" y="20" width="220" height="60" fill="#e8eef8" stroke="#000"/>' + text(L, 60, "Sender", 32, weight="bold")
            + f'<rect x="{R-110}" y="20" width="220" height="60" fill="#e8eef8" stroke="#000"/>' + text(R, 60, "Receiver", 32, weight="bold")
            + f'<line x1="{L}" y1="80" x2="{L}" y2="{H-20}" stroke="#000" stroke-width="2" stroke-dasharray="8 6"/>'
            + f'<line x1="{R}" y1="80" x2="{R}" y2="{H-20}" stroke="#000" stroke-width="2" stroke-dasharray="8 6"/>')
    for i, (label, d, bad) in enumerate(msgs):
        y = top + i * step
        x1, x2 = (L, R) if d == "r" else (R, L)
        y2 = y + 30
        if bad is True:
            xm = (L + R) / 2 + 80
            body += f'<line x1="{x1}" y1="{y}" x2="{xm}" y2="{y + 30 * (xm - L) / (R - L)}" stroke="#d1242f" stroke-width="3"/>'
            body += text(xm + 22, y + 30 * (xm - L) / (R - L) + 10, "X lost", 30, anchor="start", fill="#d1242f", weight="bold")
            body += text((L + R) / 2 - 60, y - 6, label, 27, fill="#d1242f")
            continue
        colour = "#b35c00" if bad == "c" else "#000"
        body += (f'<line x1="{x1}" y1="{y}" x2="{x2}" y2="{y2}" stroke="{colour}" stroke-width="3" '
                 f'marker-end="url(#ah)"/>')
        body += text((L + R) / 2, (y + y2) / 2 - 16, label, 27, fill=colour)
    svg("fig_sequence", W, H, body)


# ------------------------------------------------------------ bar chart util
def bar_chart(name, title, groups, series, values, ylabel, colours):
    W, H, ml, mb, mt = 1000, 600, 100, 110, 70
    pw, ph = W - ml - 60, H - mb - mt
    raw = max(max(v) for v in values) * 1.1 / 5
    mag = 10 ** len(str(int(raw))) / 10
    tick = next(m * mag for m in (1, 2, 2.5, 5, 10) if m * mag >= raw)
    vmax = tick * 5
    body = text(W / 2, 42, title, 30, weight="bold")
    for t in range(6):
        val = vmax * t / 5
        y = mt + ph - ph * t / 5
        body += f'<line x1="{ml}" y1="{y}" x2="{ml+pw}" y2="{y}" stroke="#ddd"/>'
        body += text(ml - 12, y + 8, f"{val:.0f}", 24, anchor="end")
    body += f'<line x1="{ml}" y1="{mt+ph}" x2="{ml+pw}" y2="{mt+ph}" stroke="#000" stroke-width="2"/>'
    body += f'<text x="30" y="{mt+ph/2}" font-family="{FONT}" font-size="24" text-anchor="middle" transform="rotate(-90 30 {mt+ph/2})">{ylabel}</text>'
    gw = pw / len(groups)
    bw = gw * 0.75 / len(series)
    for gi, g in enumerate(groups):
        gx = ml + gi * gw + gw * 0.125
        for si in range(len(series)):
            v = values[si][gi]
            bh = ph * v / vmax
            x = gx + si * bw
            body += f'<rect x="{x}" y="{mt+ph-bh}" width="{bw-4}" height="{bh}" fill="{colours[si]}"/>'
            body += text(x + bw / 2 - 2, mt + ph - bh - 8, f"{v:g}", 22)
        body += text(ml + gi * gw + gw / 2, mt + ph + 34, g, 24)
    lx = ml + 20
    for si, s in enumerate(series):
        body += f'<rect x="{lx}" y="{H-50}" width="26" height="26" fill="{colours[si]}"/>' + text(lx + 36, H - 30, s, 24, anchor="start")
        lx += 50 + len(s) * 12
    svg(name, W, H, body)


def fig_lightdrop():
    data = os.urandom(1_000_000)
    tmp = Path(tempfile.mkdtemp())
    src = tmp / "t.bin"
    src.write_bytes(data)
    rows = []
    for loss, cor in [(0, 0), (0.05, 0.01), (0.1, 0.02), (0.2, 0.05), (0.3, 0.05), (0.5, 0.1)]:
        rx = Receiver("127.0.0.1", 0, tmp / "o", log=None)
        box = {}
        t = threading.Thread(target=lambda: box.update(rx.receive_one()), daemon=True)
        t.start()
        s = Sender(src, "127.0.0.1", rx.port, loss=loss, corrupt=cor, seed=1, log=None).send()
        t.join(10)
        rx.close()
        rows.append({"loss": loss, "corrupt": cor, "sent": s["data_sent"], "resent": s["retransmitted"],
                     "rounds": s["nack_rounds"], "dropped": s["dropped_by_channel"],
                     "corrupted": s["corrupted_by_channel"], "crc_rejected": box.get("corrupt"),
                     "seconds": s["seconds"], "ok": s["ok"]})
    bar_chart("fig_lightdrop", "LightDrop: packets sent for a 1 MB file (977 packets)",
              [f"{int(r['loss']*100)}% / {int(r['corrupt']*100)}%" for r in rows],
              ["Total DATA packets sent", "Retransmissions"],
              [[r["sent"] for r in rows], [r["resent"] for r in rows]], "Packets",
              ["#4f7cc0", "#d1242f"])
    bar_chart("fig_time", "LightDrop: time to send a 1 MB file",
              [f"{int(r['loss']*100)}% / {int(r['corrupt']*100)}%" for r in rows],
              ["Transfer time (seconds)"], [[r["seconds"] for r in rows]], "Seconds", ["#4f7cc0"])
    return rows


def line_chart(name, title, groups, series, values, ylabel, colours, dashed=()):
    W, H, ml, mb, mt = 1000, 600, 100, 110, 70
    pw, ph = W - ml - 60, H - mb - mt
    vmax = 2500
    body = text(W / 2, 42, title, 30, weight="bold")
    for t in range(6):
        val = vmax * t / 5
        y = mt + ph - ph * t / 5
        body += f'<line x1="{ml}" y1="{y}" x2="{ml+pw}" y2="{y}" stroke="#ddd"/>'
        body += text(ml - 12, y + 8, f"{val:.0f}", 24, anchor="end")
    body += f'<line x1="{ml}" y1="{mt+ph}" x2="{ml+pw}" y2="{mt+ph}" stroke="#000" stroke-width="2"/>'
    body += f'<line x1="{ml}" y1="{mt}" x2="{ml}" y2="{mt+ph}" stroke="#000" stroke-width="2"/>'
    body += f'<text x="30" y="{mt+ph/2}" font-family="{FONT}" font-size="24" text-anchor="middle" transform="rotate(-90 30 {mt+ph/2})">{ylabel}</text>'
    gw = pw / len(groups)
    X = [ml + gw * (i + 0.5) for i in range(len(groups))]
    for i, g in enumerate(groups):
        body += text(X[i], mt + ph + 34, g, 24)
    for si, vals in enumerate(values):
        pts = [(X[i], mt + ph - ph * v / vmax) for i, v in enumerate(vals)]
        dash = 'stroke-dasharray="12 8"' if si in dashed else ""
        body += (f'<polyline points="{" ".join(f"{x},{y}" for x, y in pts)}" fill="none" '
                 f'stroke="{colours[si]}" stroke-width="4" {dash}/>')
        for (x, y), v in zip(pts, vals):
            body += f'<circle cx="{x}" cy="{y}" r="7" fill="{colours[si]}"/>'
            if si == len(values) - 1:
                body += text(x - 12, y - 16, f"{v:g}", 22, anchor="end")
            else:
                body += text(x + 12, y + 30, f"{v:g}", 22, anchor="start", fill="#555")
    lx = ml + 20
    for si, sname in enumerate(series):
        body += f'<line x1="{lx}" y1="{H-37}" x2="{lx+40}" y2="{H-37}" stroke="{colours[si]}" stroke-width="4" {"stroke-dasharray=\"12 8\"" if si in dashed else ""}/>'
        body += text(lx + 50, H - 30, sname, 24, anchor="start")
        lx += 70 + len(sname) * 12
    svg(name, W, H, body)


def fig_formula(rows):
    calc = [round(977 / (1 - (r["loss"] + (1 - r["loss"]) * r["corrupt"]))) for r in rows]
    line_chart("fig_formula", "Calculated and measured packets sent (977-packet file)",
               [f"{int(r['loss']*100)}% / {int(r['corrupt']*100)}%" for r in rows],
               ["Calculated S = N / (1 - q)", "Measured"],
               [calc, [r["sent"] for r in rows]], "Packets sent", ["#888888", "#4f7cc0"], dashed=(0,))


def chunk_sizes():
    data = os.urandom(1_000_000)
    tmp = Path(tempfile.mkdtemp())
    src = tmp / "t.bin"
    src.write_bytes(data)
    rows = []
    for size in (256, 512, 1024, 1450):
        rx = Receiver("127.0.0.1", 0, tmp / "o", log=None)
        t = threading.Thread(target=rx.receive_one, daemon=True)
        t.start()
        s = Sender(src, "127.0.0.1", rx.port, chunk_size=size, loss=0.1, corrupt=0.02, seed=1, log=None).send()
        t.join(10)
        rx.close()
        rows.append({"chunk": size, "packets": s["packets"], "sent": s["data_sent"], "resent": s["retransmitted"],
                     "rounds": s["nack_rounds"], "header_pct": round(22 * 100 / (22 + size), 1),
                     "seconds": s["seconds"], "ok": s["ok"]})
    return rows


def crc_test(n=20000):
    import random
    from lightdrop import CorruptPacket, PacketType, decode, encode
    rnd = random.Random(5)
    rows = []
    for bits in (1, 2, 3, 8, 32):
        caught = 0
        for _ in range(n):
            raw = bytearray(encode(PacketType.DATA, 1, rnd.randrange(1000), 1000, rnd.randbytes(1024)))
            for pos in rnd.sample(range(len(raw) * 8), bits):
                raw[pos // 8] ^= 1 << (pos % 8)
            try:
                decode(bytes(raw))
            except CorruptPacket:
                caught += 1
        rows.append({"bits": bits, "tested": n, "caught": caught})
    return rows


if __name__ == "__main__":
    fig_packet()
    fig_sequence()
    results = {"lightdrop": fig_lightdrop(), "chunks": chunk_sizes(), "crc": crc_test()}
    fig_formula(results["lightdrop"])
    (OUT / "results.json").write_text(json.dumps(results, indent=2))
    print(json.dumps(results, indent=2))
