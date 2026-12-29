# CN Project: LightDrop

**LightDrop** is a reliable file transfer program over UDP, written in plain Python (standard library only, nothing to install).

UDP gives no promise of delivery, so LightDrop adds reliability itself:

1. The file is split into numbered packets of 1024 bytes (sequence numbers).
2. Every packet carries a CRC-32 checksum. Damaged packets are thrown away.
3. After sending everything, the sender sends `DONE`. The receiver answers with a **NACK** listing only the missing packets (selective repeat), and the sender resends just those.
4. At the end, a SHA-256 hash of the whole file proves the copy is identical.

## Requirements

- Python 3.10 or newer (no third-party packages)
- Works on Linux, macOS and Windows

```bash
git clone https://github.com/abhijeet-copperhead/CN-Project.git
cd CN-Project
```

> Windows: write `python` wherever these steps say `python3`.

---

## How to run (step by step)

**1. Go to the project folder**
```bash
cd CN-Project
```

**2. Run the demo (main thing to show)**
```bash
python3 -m lightdrop demo --loss 0.2 --corrupt 0.05
```
It splits a test file into packets, loses 20 % and damages 5 % on purpose, recovers them with NACK, and ends with `SUCCESS - file is identical`.

**3. Run the tests**
```bash
python3 -m unittest discover -s tests
```

**4. Two terminals (real use)**

Terminal 1, receiver:
```bash
python3 -m lightdrop receive --port 9000 --out downloads
```

Terminal 2, sender:
```bash
python3 -m lightdrop send report/CCA_Report_LightDrop_Abhijeet_Sharma_1DT24IS003.pdf --host 127.0.0.1 --port 9000 --loss 0.2 --corrupt 0.05
```
Press **Ctrl + C** in Terminal 1 to stop the receiver. The received file is in `downloads/`. For two computers, use the receiver's IP address after `--host`.

**5. Open the report**
```bash
xdg-open report/CCA_Report_LightDrop_Abhijeet_Sharma_1DT24IS003.pdf
```
(Windows: `start report\CCA_Report_LightDrop_Abhijeet_Sharma_1DT24IS003.pdf`, macOS: `open report/...`)

### How it works (simple)

1. **Lost:** `channel.py` rolls a dice and sometimes just doesn't send a packet.
2. **Damaged:** `channel.py` flips one bit inside a packet.
3. **Checked:** every packet has a CRC-32 code (`packet.py`). If the receiver's code doesn't match, the packet is thrown away.
4. **Finding missing:** every packet has a number. The receiver lists the numbers it doesn't have (`receiver.py`).
5. **Asking again:** the receiver sends a NACK, for example "send 5, 12, 40 again".
6. **Resending:** the sender resends only those, and repeats until nothing is missing (`sender.py`).
7. **Final check:** the receiver checks the whole file with SHA-256. If it matches, the file is perfect.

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
python3 -m unittest discover -s tests -v     # 10 tests
python3 experiments.py                       # numbers used in the report
```

## Project layout

```
lightdrop/     packet.py (format + CRC-32), channel.py (fault injection),
               sender.py, receiver.py, __main__.py (CLI)
tests/         unit tests
report/        project report (DOCX + PDF) and the scripts that build it
experiments.py reproduces the tables in the report
```

## Report

`report/CCA_Report_LightDrop_Abhijeet_Sharma_1DT24IS003.pdf` (and the editable `.docx`) is the CCA report in the DSATM format. It runs to 17 pages: a title page, contents tables, sections 1 to 9 (with the SDG theme in 1.1), 10 figures and 8 tables. It uses A4 paper and Times New Roman, with a border on every page.

To rebuild the report after changing code or text (needs Node.js and LibreOffice):

```bash
python3 report/figures.py && python3 report/figures2.py          # figures + measured results
cd report/fig && soffice --headless --convert-to png *.svg && cd ..
npm install docx@9 && node build_report.js
soffice --headless --convert-to pdf CCA_Report_*.docx
python3 page_numbers.py CCA_Report_*.pdf && node build_report.js  # fill in page numbers, then convert again
```
