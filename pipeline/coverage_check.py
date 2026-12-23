"""What are we missing? Scores First Break against internships found somewhere it does not read.

  python3 pipeline/coverage_check.py sample.csv

sample.csv has one internship per line: employer,title (extra columns are ignored, a header line is fine).
Pick about 50 a week at random from LinkedIn, Naukri, Internshala, Bayt, a college notice and so on, and write them
down BEFORE searching First Break. Then add every missed employer to pipeline/companies.json or pipeline/candidates/.
"""
import csv, json, math, pathlib, re, sys
OUT = pathlib.Path(__file__).parent.parent / "site" / "jobs.json"

def firm(s): return re.sub(r"\W+", "", re.sub(r"\b(pvt|private|ltd|limited|llp|inc|technologies|india|group|careers)\b", "", (s or "").lower()))[:9]
def job(s): return frozenset(re.findall(r"[a-z0-9]+", re.sub(r"\b(interns?|internships?|trainees?|the|and|for|of|in|at)\b", " ", (s or "").lower())))
def same(a, b): return a == b or bool(a and b) and len(a & b) / len(a | b) >= .6
def interval(hit, n, z=1.96):
    p = hit / n; mid = (p + z * z / 2 / n) / (1 + z * z / n); half = z * math.sqrt(p * (1 - p) / n + z * z / 4 / n / n) / (1 + z * z / n)
    return max(0, mid - half), min(1, mid + half)
def score(pairs, ours):
    known = {}
    for r in ours: known.setdefault(firm(r["c"]), []).append(job(r["t"]))
    return [(c, t, "found" if any(same(job(t), x) for x in known.get(firm(c), [])) else "employer known, post missing" if firm(c) in known else "employer unknown") for c, t in pairs]

if __name__ == "__main__":
    rows = [(r[0].strip(), r[1].strip()) for r in csv.reader(open(sys.argv[1], encoding="utf-8")) if len(r) > 1 and r[0].strip().lower() not in ("employer", "company")]
    if not rows: sys.exit("No rows found. Each line needs: employer,title")
    got = score(rows, json.loads(OUT.read_text())["internships"]); hit = sum(g[2] == "found" for g in got); lo, hi = interval(hit, len(got))
    for c, t, why in got:
        if why != "found": print(f"MISSED  {c} | {t} | {why}")
    print(f"First Break had {hit} of {len(got)} ({hit / len(got):.0%}). The true figure is probably between {lo:.0%} and {hi:.0%}." + ("" if len(got) >= 100 else " Combine a few weeks: 100 or more gives a steadier answer."))
