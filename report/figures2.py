"""Extra report figures: architecture, flowcharts and program-output screenshots.

    python3 report/figures2.py      -> report/fig/*.svg  (convert with soffice, see README)
"""

import re
import subprocess
import sys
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
    # SafeExit panel
    b += f'<rect x="20" y="20" width="560" height="640" fill="{PANEL}" stroke="#000" stroke-width="1.6"/>'
    b += t(300, 52, "SafeExit (python -m safeexit)", 24, weight="bold")
    b += box(70, 80, 460, 60, ["Floor plan: office.json", "signs, exits, corridor lengths"])
    b += arrow(300, 140, 300, 180)
    b += f'<rect x="50" y="180" width="500" height="250" fill="#fff" stroke="#000" stroke-width="1.6"/>'
    b += t(300, 208, "EvacuationNetwork (one round = all signs talk)", 21, weight="bold")
    for i, (x, lab) in enumerate([(80, "Sign S1"), (230, "Sign S2"), (380, "Sign S3")]):
        b += box(x, 240, 120, 56, [lab, "router"], fill=PANEL, size=19)
    b += arrow(200, 268, 230, 268, both=True)
    b += arrow(350, 268, 380, 268, both=True)
    b += t(300, 330, "distance vectors: exit → (cost, path)", 19)
    b += box(80, 350, 420, 60, ["Bellman-Ford: D(x) = min [ c(x,v) + D(v) ]", "poisoned reverse + loop guard"], size=19)
    b += arrow(300, 430, 300, 470)
    b += t(316, 456, "hazards: fire, smoke", 18, anchor="start", weight="bold")
    b += box(70, 470, 460, 60, ["Check with central Bellman-Ford"])
    b += arrow(300, 530, 300, 570)
    b += box(70, 570, 460, 64, ["Output: ASCII map with arrows,", "table of next hop and distance"])

    # LightDrop panel
    X = 620
    b += f'<rect x="{X}" y="20" width="560" height="640" fill="{PANEL}" stroke="#000" stroke-width="1.6"/>'
    b += t(X + 280, 52, "LightDrop (python -m lightdrop)", 24, weight="bold")
    b += f'<rect x="{X+30}" y="80" width="500" height="200" fill="#fff" stroke="#000" stroke-width="1.6"/>'
    b += t(X + 280, 106, "sender.py", 21, weight="bold")
    b += box(X + 60, 120, 440, 46, ["Split file into 1024-byte packets"], size=19)
    b += box(X + 60, 176, 440, 46, ["Header: seq. number + CRC-32"], size=19)
    b += box(X + 60, 232, 440, 38, ["channel.py: drop / corrupt on purpose"], size=19)
    b += arrow(X + 280, 280, X + 280, 370, both=True)
    b += t(X + 295, 320, "UDP, port 9000", 19, anchor="start", weight="bold")
    b += t(X + 295, 344, "DATA →   ← NACK / COMPLETE", 18, anchor="start")
    b += f'<rect x="{X+30}" y="370" width="500" height="270" fill="#fff" stroke="#000" stroke-width="1.6"/>'
    b += t(X + 280, 396, "receiver.py", 21, weight="bold")
    b += box(X + 60, 412, 440, 46, ["Check CRC-32, drop bad packets"], size=19)
    b += box(X + 60, 468, 440, 46, ["Store by sequence number, find gaps"], size=19)
    b += box(X + 60, 524, 440, 46, ["Send NACK with missing numbers"], size=19)
    b += box(X + 60, 580, 440, 46, ["Join packets, check SHA-256, save"], size=19)
    svg("fig_architecture", 1200, 680, b)


# ---------------------------------------------------------- flowcharts
def diamond(cx, cy, w, h, lines, size=19):
    pts = f"{cx},{cy-h/2} {cx+w/2},{cy} {cx},{cy+h/2} {cx-w/2},{cy}"
    out = f'<polygon points="{pts}" fill="#fff" stroke="#000" stroke-width="1.6"/>'
    n = len(lines)
    for i, line in enumerate(lines):
        out += t(cx, cy + (i - (n - 1) / 2) * (size + 3) + size * 0.35, line, size)
    return out


def terminal(cx, cy, w, h, label):
    return box(cx - w / 2, cy - h / 2, w, h, [label], rx=h / 2, size=20)


def fig_flow_lightdrop():
    cx, W = 300, 380
    b = terminal(cx, 30, 140, 40, "Start")
    b += arrow(cx, 50, cx, 75)
    b += box(cx - W / 2, 75, W, 56, ["Read file, split into packets,", "compute SHA-256"], size=19)
    b += arrow(cx, 131, cx, 156)
    b += box(cx - W / 2, 156, W, 46, ["Send META"], size=19)
    b += arrow(cx, 202, cx, 222)
    b += diamond(cx, 267, 300, 90, ["META_ACK", "received?"])
    b += poly([(cx - 150, 267), (cx - 230, 267), (cx - 230, 179), (cx - W / 2, 179)])
    b += t(cx - 160, 257, "No", 19, weight="bold", anchor="end")
    b += arrow(cx, 312, cx, 342)
    b += t(cx + 10, 332, "Yes", 19, anchor="start", weight="bold")
    b += box(cx - W / 2, 342, W, 46, ["Send every DATA packet once"], size=19)
    b += arrow(cx, 388, cx, 413)
    b += box(cx - W / 2, 413, W, 46, ["Send DONE, wait 0.5 s"], size=19)
    b += arrow(cx, 459, cx, 479)
    b += diamond(cx, 524, 300, 90, ["Any reply?"])
    b += poly([(cx - 150, 524), (cx - 230, 524), (cx - 230, 436), (cx - W / 2, 436)])
    b += t(cx - 160, 514, "No", 19, weight="bold", anchor="end")
    b += arrow(cx, 569, cx, 594)
    b += t(cx + 10, 588, "Yes", 19, anchor="start", weight="bold")
    b += diamond(cx, 639, 300, 90, ["NACK or", "COMPLETE?"])
    b += poly([(cx + 150, 639), (cx + 260, 639), (cx + 260, 560)])
    b += box(cx + 150, 480, 220, 80, ["Resend only the", "missing packets"], size=19)
    b += poly([(cx + 260, 480), (cx + 260, 436), (cx + W / 2, 436)])
    b += t(cx + 160, 629, "NACK", 19, anchor="start", weight="bold")
    b += arrow(cx, 684, cx, 714)
    b += t(cx + 10, 704, "COMPLETE", 19, anchor="start", weight="bold")
    b += box(cx - W / 2, 714, W, 56, ["Receiver checked SHA-256,", "file saved"], size=19)
    b += arrow(cx, 770, cx, 795)
    b += terminal(cx, 815, 140, 40, "End")
    svg("fig_flow_lightdrop", 720, 845, b)


def fig_flow_safeexit():
    cx, W = 420, 400
    b = terminal(cx, 30, 140, 40, "Start")
    b += arrow(cx, 50, cx, 75)
    b += box(cx - W / 2, 75, W, 56, ["Load floor plan; exits have", "distance 0, signs know nothing"], size=19)
    b += arrow(cx, 131, cx, 156)
    b += box(cx - W / 2, 156, W, 56, ["Every live sign sends its", "distance vector to neighbours"], size=19)
    b += arrow(cx, 212, cx, 237)
    b += box(cx - W / 2, 237, W, 56, ["Drop routes that pass through", "this sign (loop guard)"], size=19)
    b += arrow(cx, 293, cx, 318)
    b += box(cx - W / 2, 318, W, 56, ["New cost = link cost + cost", "of neighbour; keep the minimum"], size=19)
    b += arrow(cx, 374, cx, 394)
    b += diamond(cx, 444, 300, 100, ["Did any table", "change?"])
    b += poly([(cx + 150, 444), (cx + 250, 444), (cx + 250, 184), (cx + W / 2, 184)])
    b += t(cx + 160, 434, "Yes", 19, anchor="start", weight="bold")
    b += arrow(cx, 494, cx, 524)
    b += t(cx + 10, 514, "No", 19, anchor="start", weight="bold")
    b += box(cx - W / 2, 524, W, 56, ["Each sign shows an arrow to", "its next hop (converged)"], size=19)
    b += arrow(cx, 580, cx, 600)
    b += diamond(cx, 650, 300, 100, ["Fire or smoke", "reported?"])
    b += poly([(cx - 150, 650), (cx - 250, 650), (cx - 250, 184), (cx - W / 2, 184)])
    b += t(cx - 260, 420, "Yes: change", 18, anchor="end", weight="bold")
    b += t(cx - 260, 442, "link costs", 18, anchor="end", weight="bold")
    b += arrow(cx, 700, cx, 730)
    b += t(cx + 10, 720, "No", 19, anchor="start", weight="bold")
    b += terminal(cx, 750, 140, 40, "End")
    svg("fig_flow_safeexit", 760, 780, b)


# ------------------------------------------------------- output screenshots
def screenshot(name, title, lines, width=1240, size=19):
    lh = size + 7
    h = 70 + lh * len(lines) + 20
    b = f'<rect x="1" y="1" width="{width-2}" height="{h-2}" fill="#fafafa" stroke="#888" stroke-width="2"/>'
    b += f'<rect x="1" y="1" width="{width-2}" height="44" fill="#e6e6e6" stroke="#888" stroke-width="2"/>'
    for i, c in enumerate(["#ff5f57", "#febc2e", "#28c840"]):
        b += f'<circle cx="{26 + i * 26}" cy="23" r="8" fill="{c}"/>'
    b += t(width / 2, 30, title, 19, font="Liberation Sans, Arial", fill="#333")
    for i, line in enumerate(lines):
        colour = "#1a7f37" if re.search(r"MATCH|SUCCESS|IDENTICAL|OK$", line) else (
            "#b42318" if "OUT (fire)" in line or "missing" in line else "#111")
        b += (f'<text x="22" y="{74 + i * lh}" font-family="{MONO}" font-size="{size}" fill="{colour}" '
              f'xml:space="preserve">{escape(line)}</text>')
    svg(name, width, h, b)


def run(cmd):
    return subprocess.run(cmd, cwd=ROOT, capture_output=True, text=True, timeout=120).stdout


def fig_screens():
    out = run([sys.executable, "-m", "safeexit", "--live", "--fire", "S10,S8"])
    part = out[out.index("Phase 2"):].splitlines()
    keep = [l for l in part if l.strip() and not l.startswith("    ") and "legend" not in l]
    screenshot("fig_screen_safeexit", "python3 -m safeexit --live --fire S10,S8",
               ["$ python3 -m safeexit --live --fire S10,S8"] + keep, size=18)

    out = run([sys.executable, "-m", "lightdrop", "demo", "--size", "500000",
               "--loss", "0.2", "--corrupt", "0.05", "--seed", "7"])
    lines = [re.sub(r"/tmp/lightdrop_\w+/", "", l) for l in out.splitlines()]
    lines = [l for l in lines if l.strip() and "received copy" not in l]
    screenshot("fig_screen_lightdrop", "python3 -m lightdrop demo --loss 0.2 --corrupt 0.05",
               ["$ python3 -m lightdrop demo --size 500000 --loss 0.2 --corrupt 0.05 --seed 7"] + lines, size=18)


if __name__ == "__main__":
    fig_architecture()
    fig_flow_lightdrop()
    fig_flow_safeexit()
    fig_screens()
    print("ok")
