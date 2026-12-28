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
from safeexit import Building, EvacuationNetwork             # noqa: E402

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


# ---------------------------------------------------------------- Fig: floor
def fig_floor(name, fire):
    b = Building.load(ROOT / "safeexit" / "buildings" / "office.json")
    net = EvacuationNetwork(b)
    net.run()
    if fire:
        net.set_fire(*fire)
        net.run()
    S, OX, OY = 100, 80, 70
    P = {k: (OX + n.x * S, OY + n.y * S) for k, n in b.nodes.items()}
    body = ""
    for e in b.edges:
        (x1, y1), (x2, y2) = P[e.a], P[e.b]
        dead = e.a in net.fire or e.b in net.fire
        body += (f'<line x1="{x1}" y1="{y1}" x2="{x2}" y2="{y2}" stroke="{"#ccc" if dead else "#777"}" '
                 f'stroke-width="6" {"stroke-dasharray=\"12 10\"" if dead else ""}/>')
        mx, my = (x1 + x2) / 2, (y1 + y2) / 2
        body += text(mx + (0 if y1 == y2 else 44), my + (40 if y1 == y2 else 8), f"{e.length:g} m", 24, fill="#666")
    for sid in b.signs:
        if sid in net.fire:
            continue
        r = net.routers[sid].best_route()
        if r and r[2]:
            (x1, y1), (x2, y2) = P[sid], P[r[2]]
            f = 0.62
            body += (f'<line x1="{x1}" y1="{y1}" x2="{x1 + (x2 - x1) * f}" y2="{y1 + (y2 - y1) * f}" '
                     f'stroke="#1a7f37" stroke-width="7" marker-end="url(#ah)"/>')
    for k, n in b.nodes.items():
        x, y = P[k]
        if k in net.fire:
            body += f'<circle cx="{x}" cy="{y}" r="44" fill="#d1242f"/>' + text(x, y + 11, k, 30, fill="white", weight="bold")
        elif n.is_exit:
            body += f'<rect x="{x-62}" y="{y-30}" width="124" height="60" rx="6" fill="#1a7f37"/>' \
                    + text(x, y + 10, k.replace("EXIT_", "EXIT "), 28, fill="white", weight="bold")
        else:
            r = net.routers[k].best_route()
            body += f'<circle cx="{x}" cy="{y}" r="42" fill="#fff" stroke="#0b3d91" stroke-width="5"/>' \
                    + text(x, y + 11, k, 30, weight="bold", fill="#0b3d91")
            if r:
                body += text(x - 46, y - 46, f"{r[1]:g} m", 28, anchor="end", fill="#0b3d91", weight="bold")
    w = int(OX * 2 + 14 * S)
    h = int(OY + 9 * S + 60)
    svg(name, w, h, body, arrow_colour="#1a7f37")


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
    top, step = 120, 62
    H = top + step * len(msgs) + 40
    body = (f'<rect x="{L-110}" y="20" width="220" height="60" fill="#e8eef8" stroke="#000"/>' + text(L, 60, "Sender", 28, weight="bold")
            + f'<rect x="{R-110}" y="20" width="220" height="60" fill="#e8eef8" stroke="#000"/>' + text(R, 60, "Receiver", 28, weight="bold")
            + f'<line x1="{L}" y1="80" x2="{L}" y2="{H-20}" stroke="#000" stroke-width="2" stroke-dasharray="8 6"/>'
            + f'<line x1="{R}" y1="80" x2="{R}" y2="{H-20}" stroke="#000" stroke-width="2" stroke-dasharray="8 6"/>')
    for i, (label, d, bad) in enumerate(msgs):
        y = top + i * step
        x1, x2 = (L, R) if d == "r" else (R, L)
        y2 = y + 30
        if bad is True:
            xm = (L + R) / 2 + 80
            body += f'<line x1="{x1}" y1="{y}" x2="{xm}" y2="{y + 30 * (xm - L) / (R - L)}" stroke="#d1242f" stroke-width="3"/>'
            body += text(xm + 22, y + 30 * (xm - L) / (R - L) + 10, "X lost", 26, anchor="start", fill="#d1242f", weight="bold")
            body += text((L + R) / 2 - 60, y - 6, label, 22, fill="#d1242f")
            continue
        colour = "#b35c00" if bad == "c" else "#000"
        body += (f'<line x1="{x1}" y1="{y}" x2="{x2}" y2="{y2}" stroke="{colour}" stroke-width="3" '
                 f'marker-end="url(#ah)"/>')
        body += text((L + R) / 2, (y + y2) / 2 - 16, label, 22, fill=colour)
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


def fig_convergence():
    b = Building.load(ROOT / "safeexit" / "buildings" / "office.json")
    scen = [("Fire S6", ["S6"]), ("Fire S10", ["S10"]), ("Fire S10+S8", ["S10", "S8"]), ("Fire S1+S10", ["S1", "S10"])]
    modes = [("Plain distance vector", False, False), ("Poisoned reverse", True, False),
             ("Poisoned reverse + loop guard", True, True)]
    vals, data = [], {}
    for mname, poison, guard in modes:
        row = []
        for sname, fire in scen:
            net = EvacuationNetwork(b, poisoned_reverse=poison, loop_guard=guard)
            net.run()
            net.set_fire(*fire)
            row.append(net.run())
        vals.append(row)
        data[mname] = row
    bar_chart("fig_convergence", "Rounds needed to re-converge after a fire",
              [s[0] for s in scen], [m[0] for m in modes], vals, "Rounds",
              ["#9aa5b1", "#4f7cc0", "#1a7f37"])
    return data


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
    return rows


if __name__ == "__main__":
    fig_floor("fig_floor_normal", [])
    fig_floor("fig_floor_fire", ["S10", "S8"])
    fig_packet()
    fig_sequence()
    results = {"convergence": fig_convergence(), "lightdrop": fig_lightdrop()}
    (OUT / "results.json").write_text(json.dumps(results, indent=2))
    print(json.dumps(results, indent=2))
