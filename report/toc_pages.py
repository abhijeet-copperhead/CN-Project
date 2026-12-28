"""Second pass: read heading page numbers from the PDF into toc_pages.json."""
import json, re, subprocess, sys
pdf = sys.argv[1] if len(sys.argv) > 1 else "CN_Project_Report.pdf"
n = int(re.search(r"Pages:\s+(\d+)", subprocess.run(["pdfinfo", pdf], capture_output=True, text=True).stdout).group(1))
pages = [subprocess.run(["pdftotext", "-f", str(i), "-l", str(i), "-layout", pdf, "-"],
                        capture_output=True, text=True).stdout for i in range(1, n + 1)]
FRONT = 3                      # title, abstract (i), contents (ii)
roman = {2: "i", 3: "ii"}
toc = {"Abstract": "i"}
for i, txt in enumerate(pages, start=1):
    if i <= FRONT:
        continue
    for line in txt.splitlines():
        t = " ".join(line.split())
        m = re.match(r"^(CHAPTER \d+)$", t) or re.match(r"^(\d\.\d) ", t)
        key = m.group(1) if m else ("References" if t == "REFERENCES" else
                                    "Appendix A" if t.startswith("APPENDIX A") else None)
        if key and key not in toc:
            toc[key] = str(i - FRONT)
json.dump(toc, open("toc_pages.json", "w"), indent=1)
print(toc)
