"""Second pass: read page numbers of sections, figures and tables from the PDF.

    python3 page_numbers.py <report.pdf>   -> page_numbers.json
"""
import json, re, subprocess, sys

pdf = sys.argv[1]
n = int(re.search(r"Pages:\s+(\d+)", subprocess.run(["pdfinfo", pdf], capture_output=True, text=True).stdout).group(1))
pages = [subprocess.run(["pdftotext", "-f", str(i), "-l", str(i), "-layout", pdf, "-"],
                        capture_output=True, text=True).stdout for i in range(1, n + 1)]
found = {}
for i, txt in enumerate(pages, start=1):
    if i <= 3:                     # title page and contents pages
        continue
    for line in txt.splitlines():
        t = " ".join(line.split())
        for key, pat in ((r"s\1", r"^(\d)\. [A-Z][A-Z ]+$"), (r"\1", r"^(\d\.\d) \S"),
                         (r"fig\1", r"^Fig\. (\d+)\. "), (r"tab\1", r"^Table (\d+)\. ")):
            m = re.match(pat, t)
            if m:
                k = m.expand(key)
                found.setdefault(k, i)
# sections spanning several pages get a range, e.g. "8-9"
starts = sorted((v, k) for k, v in found.items() if k.startswith("s"))
out = {k: str(v) for k, v in found.items()}
for j, (start, k) in enumerate(starts):
    end = (starts[j + 1][0] - 1) if j + 1 < len(starts) else n
    out[k] = f"{start}-{end}" if end > start else str(start)
json.dump(out, open("page_numbers.json", "w"), indent=1)
print(out)
