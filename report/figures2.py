"""Extra report figures: architecture, flowcharts and program-output screenshots.

    python3 report/figures2.py      -> report/fig/*.svg  (convert with soffice, see README)
"""

import os
import re
import subprocess
import sys
import tempfile
import time
from pathlib import Path
from xml.sax.saxutils import escape

ROOT = Path(__file__).resolve().parent.parent
sys.path.insert(0, str(ROOT / "report"))
from figures import OUT  # noqa: E402


def svg(name, w, h, body):
    defs = ('<defs><marker id="ah" viewBox="0 0 10 10" refX="9" refY="5" markerUnits="userSpaceOnUse" '
            'markerWidth="13" markerHeight="13" orient="auto-start-reverse">'
            '<path d="M0,0 L10,5 L0,10 z" fill="#000"/></marker></defs>')
    doc = (f'<svg xmlns="http://www.w3.org/2000/svg" width="{w}" height="{h}" viewBox="0 0 {w} {h}">'
           + defs + f'<rect width="{w}" height="{h}" fill="white"/>' + body + "</svg>")
    (OUT / f"{name}.svg").write_text(doc, encoding="utf-8")

SERIF = "Times New Roman"
MONO = "Liberation Mono, Courier New, monospace"
PANEL = "#eaf2ec"


def t(x, y, s, size=22, anchor="middle", weight="normal", font=SERIF, fill="#000"):
    return (f'<text x="{x}" y="{y}" font-family="{font}" font-size="{size}" text-anchor="{anchor}" '
            f'font-weight="{weight}" fill="{fill}">{escape(s)}</text>')


def box(x, y, w, h, lines, fill="#fff", size=21, weight="normal", rx=0):
    out = f'<rect x="{x}" y="{y}" width="{w}" height="{h}" rx="{rx}" fill="{fill}" stroke="#000" stroke-width="1.6"/>'
    n = len(lines)
    for i, line in enumerate(lines):
        yy = y + h / 2 + (i - (n - 1) / 2) * (size + 4) + size * 0.35
        out += t(x + w / 2, yy, line, size, weight=weight)
    return out


def arrow(x1, y1, x2, y2, both=False, label=None, lx=None, ly=None):
    out = (f'<line x1="{x1}" y1="{y1}" x2="{x2}" y2="{y2}" stroke="#000" stroke-width="2" '
           f'marker-end="url(#ah)" {"marker-start=\"url(#ah)\"" if both else ""}/>')
    if label:
        out += t(lx, ly, label, 19, anchor="start", weight="bold")
    return out


def poly(points):
    pts = " ".join(f"{x},{y}" for x, y in points)
    return f'<polyline points="{pts}" fill="none" stroke="#000" stroke-width="2" marker-end="url(#ah)"/>'


# ------------------------------------------------------------ architecture
def fig_architecture():
    b = ""
    def panel(x, title, items, fills):
        out = f'<rect x="{x}" y="20" width="420" height="500" fill="{PANEL}" stroke="#000" stroke-width="1.6"/>'
        out += t(x + 210, 56, title, 23, weight="bold")
        for i, (lines, fill) in enumerate(zip(items, fills)):
            y = 84 + i * 84
            out += box(x + 25, y, 370, 62, lines, fill=fill, size=20)
            if i < len(items) - 1:
                out += arrow(x + 210, y + 62, x + 210, y + 84)
        return out
    b += panel(20, "Sender (lightdrop send)",
               [["Read the file,", "compute SHA-256"], ["Split into 1024-byte packets"],
                ["Add header: sequence", "number + CRC-32"], ["Send all packets, then DONE;", "resend packets in NACK"],
                ["channel.py: lose or damage", "packets on purpose (testing)"]],
               ["#fff"] * 4 + ["#fff4d6"])
    b += panel(860, "Receiver (lightdrop receive)",
               [["Check CRC-32,", "throw away bad packets"], ["Store payload by", "sequence number"],
                ["On DONE: find gaps,", "send NACK [missing]"], ["Join packets in order,", "check SHA-256"],
                ["Save file, send COMPLETE"]], ["#fff"] * 5)
    b += f'<rect x="490" y="150" width="340" height="250" rx="40" fill="#e8eef8" stroke="#000" stroke-width="1.6" stroke-dasharray="8 6"/>'
    b += t(660, 190, "IP network", 23, weight="bold")
    b += t(660, 218, "UDP datagrams, port 9000", 20)
    b += arrow(450, 270, 850, 270)
    b += t(660, 258, "META, DATA, DONE", 20, weight="bold")
    b += arrow(850, 340, 450, 340)
    b += t(660, 328, "META_ACK, NACK, COMPLETE", 20, weight="bold")
    b += t(660, 380, "(packets may be lost or damaged)", 18, fill="#b42318")
    svg("fig_architecture", 1300, 540, b)


# ---------------------------------------------------------- flowcharts
def diamond(cx, cy, w, h, lines, size=23):
    pts = f"{cx},{cy-h/2} {cx+w/2},{cy} {cx},{cy+h/2} {cx-w/2},{cy}"
    out = f'<polygon points="{pts}" fill="#fff" stroke="#000" stroke-width="1.6"/>'
    n = len(lines)
    for i, line in enumerate(lines):
        out += t(cx, cy + (i - (n - 1) / 2) * (size + 3) + size * 0.35, line, size)
    return out


def terminal(cx, cy, w, h, label):
    return box(cx - w / 2, cy - h / 2, w, h, [label], rx=h / 2, size=24)


def fig_flow_lightdrop():
    cx, W = 300, 380
    b = terminal(cx, 30, 140, 40, "Start")
    b += arrow(cx, 50, cx, 75)
    b += box(cx - W / 2, 75, W, 56, ["Read file, split into packets,", "compute SHA-256"], size=23)
    b += arrow(cx, 131, cx, 156)
    b += box(cx - W / 2, 156, W, 46, ["Send META"], size=23)
    b += arrow(cx, 202, cx, 222)
    b += diamond(cx, 267, 300, 90, ["META_ACK", "received?"])
    b += poly([(cx - 150, 267), (cx - 230, 267), (cx - 230, 179), (cx - W / 2, 179)])
    b += t(cx - 160, 257, "No", 22, weight="bold", anchor="end")
    b += arrow(cx, 312, cx, 342)
    b += t(cx + 10, 332, "Yes", 22, anchor="start", weight="bold")
    b += box(cx - W / 2, 342, W, 46, ["Send every DATA packet once"], size=23)
    b += arrow(cx, 388, cx, 413)
    b += box(cx - W / 2, 413, W, 46, ["Send DONE, wait 0.5 s"], size=23)
    b += arrow(cx, 459, cx, 479)
    b += diamond(cx, 524, 300, 90, ["Any reply?"])
    b += poly([(cx - 150, 524), (cx - 230, 524), (cx - 230, 436), (cx - W / 2, 436)])
    b += t(cx - 160, 514, "No", 22, weight="bold", anchor="end")
    b += arrow(cx, 569, cx, 594)
    b += t(cx + 10, 588, "Yes", 22, anchor="start", weight="bold")
    b += diamond(cx, 639, 300, 90, ["NACK or", "COMPLETE?"])
    b += poly([(cx + 150, 639), (cx + 260, 639), (cx + 260, 560)])
    b += box(cx + 150, 480, 220, 80, ["Resend only the", "missing packets"], size=23)
    b += poly([(cx + 260, 480), (cx + 260, 436), (cx + W / 2, 436)])
    b += t(cx + 160, 629, "NACK", 22, anchor="start", weight="bold")
    b += arrow(cx, 684, cx, 714)
    b += t(cx + 10, 704, "COMPLETE", 22, anchor="start", weight="bold")
    b += box(cx - W / 2, 714, W, 56, ["Receiver checked SHA-256,", "file saved"], size=23)
    b += arrow(cx, 770, cx, 795)
    b += terminal(cx, 815, 140, 40, "End")
    svg("fig_flow_lightdrop", 720, 845, b)


def fig_flow_receiver():
    cx, W, D = 280, 330, 260
    BUS, RX, RW = 780, 470, 260
    b = terminal(cx, 30, 140, 40, "Start")
    b += arrow(cx, 50, cx, 75)
    b += box(cx - W / 2, 75, W, 46, ["Wait for a UDP datagram"], size=23)
    rows = [(189, ["CRC-32", "correct?"], "No", ["Throw it away", "(counted as corrupt)"], "Yes"),
            (300, ["META?"], "Yes", ["Save name, size, hash;", "send META_ACK"], "No"),
            (411, ["DATA?"], "Yes", ["Store payload at its", "sequence number"], "No (DONE)"),
            (522, ["All packets", "received?"], "No", ["Send NACK with the", "missing numbers"], "Yes")]
    prev = 121
    for cy, q, side, action, down in rows:
        b += arrow(cx, prev, cx, cy - 43)
        if prev != 121:
            b += t(cx + 10, cy - 52, last_down, 22, anchor="start", weight="bold")
        b += diamond(cx, cy, D, 86, q)
        b += arrow(cx + D / 2, cy, RX, cy)
        b += t(cx + D / 2 + 8, cy - 8, side, 22, anchor="start", weight="bold")
        b += box(RX, cy - 28, RW, 56, action, size=21)
        b += f'<line x1="{RX + RW}" y1="{cy}" x2="{BUS}" y2="{cy}" stroke="#000" stroke-width="2"/>'
        prev, last_down = cy + 43, down
    b += poly([(BUS, 522), (BUS, 98), (cx + W / 2, 98)])
    b += arrow(cx, 565, cx, 590)
    b += t(cx + 10, 582, "Yes", 22, anchor="start", weight="bold")
    b += box(cx - W / 2, 590, W, 56, ["Join packets in order,", "compare SHA-256"], size=23)
    b += arrow(cx, 646, cx, 671)
    b += box(cx - W / 2, 671, W, 46, ["Send COMPLETE, save file"], size=23)
    b += arrow(cx, 717, cx, 742)
    b += terminal(cx, 762, 140, 40, "End")
    svg("fig_flow_receiver", 810, 795, b)


# ------------------------------------------------------- output screenshots
def window(title, lines, y0=0, width=1240, size=18):
    lh = size + 7
    h = 70 + lh * len(lines) + 16
    b = f'<rect x="1" y="{y0+1}" width="{width-2}" height="{h-2}" fill="#fafafa" stroke="#888" stroke-width="2"/>'
    b += f'<rect x="1" y="{y0+1}" width="{width-2}" height="44" fill="#e6e6e6" stroke="#888" stroke-width="2"/>'
    for i, c in enumerate(["#ff5f57", "#febc2e", "#28c840"]):
        b += f'<circle cx="{26 + i * 26}" cy="{y0+23}" r="8" fill="{c}"/>'
    b += t(width / 2, y0 + 30, title, 19, font="Liberation Sans, Arial", fill="#333")
    for i, line in enumerate(lines):
        colour = "#1a7f37" if re.search(r"SUCCESS|IDENTICAL|OK$", line) else (
            "#b42318" if "missing" in line else "#111")
        b += (f'<text x="22" y="{y0 + 74 + i * lh}" font-family="{MONO}" font-size="{size}" fill="{colour}" '
              f'xml:space="preserve">{escape(line)}</text>')
    return b, h


def screenshot(name, title, lines, width=1240, size=18):
    b, h = window(title, lines, 0, width, size)
    svg(name, width, h, b)


def run(cmd):
    return subprocess.run(cmd, cwd=ROOT, capture_output=True, text=True, timeout=120).stdout


def fig_screens():
    out = run([sys.executable, "-m", "lightdrop", "demo", "--size", "500000",
               "--loss", "0.2", "--corrupt", "0.05", "--seed", "7"])
    lines = [re.sub(r"/tmp/lightdrop_\w+/", "", l) for l in out.splitlines()]
    lines = [l for l in lines if l.strip() and "received copy" not in l]
    screenshot("fig_screen_lightdrop", "python3 -m lightdrop demo --loss 0.2 --corrupt 0.05",
               ["$ python3 -m lightdrop demo --size 500000 --loss 0.2 --corrupt 0.05 --seed 7"] + lines)

    # two terminals: receiver and sender as separate processes
    tmp = Path(tempfile.mkdtemp())
    (tmp / "photo.jpg").write_bytes(os.urandom(300_000))
    rx = subprocess.Popen([sys.executable, "-m", "lightdrop", "receive", "--port", "9000", "--out", "downloads"],
                          cwd=tmp, stdout=subprocess.PIPE, text=True, env={**os.environ, "PYTHONPATH": str(ROOT)})
    time.sleep(1)
    tx = subprocess.run([sys.executable, "-m", "lightdrop", "send", "photo.jpg", "--host", "127.0.0.1",
                         "--port", "9000", "--loss", "0.1", "--corrupt", "0.02", "--seed", "3"],
                        cwd=tmp, capture_output=True, text=True, timeout=60,
                        env={**os.environ, "PYTHONPATH": str(ROOT)}).stdout
    time.sleep(0.5)
    rx.terminate()
    rlines = [re.sub(re.escape(str(tmp)) + "/", "", l) for l in rx.communicate()[0].splitlines() if l.strip()]
    slines = [l for l in tx.splitlines() if l.strip()]
    b1, h1 = window("Terminal 1 - receiver", ["$ python3 -m lightdrop receive --port 9000 --out downloads"] + rlines)
    b2, h2 = window("Terminal 2 - sender", ["$ python3 -m lightdrop send photo.jpg --host 127.0.0.1 --port 9000 "
                                           "--loss 0.1 --corrupt 0.02 --seed 3"] + slines, h1 + 24)
    svg("fig_screen_two", 1240, h1 + 24 + h2, b1 + b2)


if __name__ == "__main__":
    fig_architecture()
    fig_flow_lightdrop()
    fig_flow_receiver()
    fig_screens()
    print("ok")
