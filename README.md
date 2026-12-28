# CN Project: SafeExit and LightDrop

Two small Computer Networks projects in plain Python. Both use only the standard library, so you don't need to install anything.

| Project | Networking idea | What it does |
|---|---|---|
| **SafeExit** | Distance-vector routing (Bellman-Ford, as in RIP) | Every emergency exit sign acts as a router. The signs swap distance vectors with their neighbours, and each one points to the shortest *safe* way out. If a fire or smoke is reported, the signs re-route by themselves. |
| **LightDrop** | Reliable transport over UDP | Splits a file into numbered packets and puts a CRC-32 on each one. Lost or corrupted packets are recovered with NACK-based selective repeat. At the end, SHA-256 confirms the whole file arrived intact. |

## Requirements

- Python 3.10 or newer (no third-party packages)
- Works on Linux, macOS and Windows

```bash
git clone https://github.com/abhijeet-copperhead/CN-Project.git
cd CN-Project
```

> Windows: write `python` wherever these steps say `python3`.

---

## SafeExit

```bash
python3 -m safeexit                                   # normal day: every sign points to its nearest exit
python3 -m safeexit --fire S6                         # fire at sign S6
python3 -m safeexit --live --fire S10,S8              # converge first, then fire breaks out and signs re-route
python3 -m safeexit --fire S6 --smoke S3-S4 -v        # smoky corridor + print every routing round
python3 -m safeexit --live --fire S10,S8 --no-loop-guard   # see the count-to-infinity problem
python3 -m safeexit --building my_floor.json          # your own floor plan
```

| Option | Meaning |
|---|---|
| `--fire S7,S3` | These signs or exits are on fire. They go dark and nobody may pass through them. |
| `--smoke S1-S2` | This corridor is smoky, so its cost is multiplied by 5. |
| `--block S8-EXIT_B` | This corridor is closed. |
| `--live` | Run normal routing first, then add the hazards and show how the signs re-converge. |
| `--no-poison`, `--no-loop-guard` | Turn off loop protection so you can compare. |
| `-v` | Print each sign's distance after every round. |

The output is an ASCII map. Each sign shows its arrow, `E` marks an exit and `X` marks a fire. After the map comes a table with every sign's next hop, exit, distance and full path. The last line compares the distributed result with a centralised Bellman-Ford run (`MATCH`).

**Floor plan format** (`safeexit/buildings/office.json`):

```json
{ "name": "My floor",
  "nodes": [ {"id": "EXIT_A", "type": "exit", "pos": [0, 0]},
             {"id": "S1", "pos": [2, 0]} ],
  "edges": [ ["EXIT_A", "S1"], ["S1", "S2", 12.5] ] }
```

An edge without a length gets its length from the grid positions (1 unit = 5 m).

---

## LightDrop

**Quick demo** (sender and receiver on one machine, with 20% packet loss and 5% corruption):

```bash
python3 -m lightdrop demo --size 500000 --loss 0.2 --corrupt 0.05
```

**Two terminals, or two computers on the same network:**

```bash
# terminal 1 - receiver
python3 -m lightdrop receive --port 9000 --out downloads

# terminal 2 - sender
python3 -m lightdrop send path/to/file.pdf --host 127.0.0.1 --port 9000 --loss 0.1 --corrupt 0.02
```

To send between two computers, use the receiver's IP address as `--host`. You may also need to allow UDP port 9000 through its firewall.

| Option | Meaning |
|---|---|
| `--loss 0.2` | Drop 20% of outgoing packets on purpose. |
| `--corrupt 0.05` | Flip one random bit in 5% of outgoing packets. |
| `--chunk 1024` | Payload bytes per packet (up to 1450). |
| `--seed 7` | Make the random faults repeatable. |

---

## Tests and measurements

```bash
python3 -m unittest discover -s tests -v     # 12 tests
python3 experiments.py                       # numbers used in the report
```

## Project layout

```
safeexit/      router.py (sign routers, DV protocol), bellman_ford.py (reference),
               building.py (floor plan), __main__.py (CLI + ASCII map), buildings/office.json
lightdrop/     packet.py (format + CRC-32), channel.py (fault injection),
               sender.py, receiver.py, __main__.py (CLI)
tests/         unit tests for both projects
report/        project report (DOCX + PDF)
experiments.py reproduces the tables in the report
```

## Report

`report/CN_Project_Report.docx` and `report/CN_Project_Report.pdf` contain the 15-page project report. It uses A4 paper, Times New Roman 12 pt, 1.5 line spacing, and margins of 1.5" on the left and 1" elsewhere. Before you submit it, replace the `[Student Name]`, `[Roll Number]`, `[Guide Name]` and `[Institute Name]` placeholders on the title page.

To rebuild the report after changing code or text (needs Node.js and LibreOffice):

```bash
python3 report/figures.py                                        # figures + measured results
cd report/fig && soffice --headless --convert-to png *.svg && cd ../..
cd report && npm install docx@9 && node build_report.js
soffice --headless --convert-to pdf CN_Project_Report.docx
python3 toc_pages.py && node build_report.js                     # refresh contents page numbers
```
