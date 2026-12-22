"""Find employers we don't know yet. Checks the names in pipeline/candidates/ and keeps boards with openings in India or the Gulf.

  python3 pipeline/discover.py greenhouse keka --budget 900    check these systems for up to 15 minutes, then carry on next time

Each name is checked once, then again after 60 days. Results: pipeline/discovered/<system>.json as {name: [date, openings, internships]}.
"""
import concurrent.futures as cf, datetime as dt, json, sys, time
import refresh as R

HERE, TODAY = R.HERE, R.TODAY.isoformat()
# threads and seconds between requests, per system
PACE = dict(greenhouse=(5, .6), ashby=(4, .8), lever=(1, 1), keka=(2, 1), zoho=(2, 1))

def look(src, board):
    c = {"src": src, "board": board}
    if src == "greenhouse":   # titles and places first; the full posts are only read for boards that stay
        jobs = R.get(f"https://boards-api.greenhouse.io/v1/boards/{board}/jobs", tries=1)["jobs"]
        if not any(R.place((j.get("location") or {}).get("name") or "") for j in jobs): return []
    rows = [r for r in R.SOURCES[src][0](c) if r]
    if rows:
        for r in rows: r["s"] = f"{src}:{board}"
        R.CACHE.mkdir(exist_ok=True); R.cached(c).write_text(json.dumps(rows))
    return rows

def sweep(src, budget):
    file = HERE / "discovered" / f"{src}.json"; file.parent.mkdir(exist_ok=True)
    try: seen = json.loads(file.read_text())
    except FileNotFoundError: seen = {}
    old = (R.TODAY - dt.timedelta(days=60)).isoformat()
    todo = [b for b in (HERE / "candidates" / f"{src}.txt").read_text().split() if seen.get(b, [""])[0] < old]
    start, stop, (threads, pause) = time.time(), [], PACE[src]
    def one(b):
        if stop or time.time() - start > budget: return
        try: rows = look(src, b); seen[b] = [TODAY, len(rows), sum(R.is_intern(r["t"]) for r in rows)]
        except Exception as e:
            code = getattr(e, "code", 0)
            if code == 429: stop.append(1); print(src, "asked us to slow down, stopping")
            elif code or isinstance(e, PermissionError): seen[b] = [TODAY, 0, 0]
        time.sleep(pause)
    with cf.ThreadPoolExecutor(threads) as p:
        for i, _ in enumerate(p.map(one, todo)):
            if i % 200 == 199: file.write_text(json.dumps(seen))
    file.write_text(json.dumps(dict(sorted(seen.items())), separators=(",", ":")).replace("],", "],\n"))
    keep = {b: v for b, v in seen.items() if v[1]}
    print(f"{src}: {len(seen)} checked, {len(keep)} hire in the region, {sum(1 for v in keep.values() if v[2])} have internships now ({sum(v[2] for v in keep.values())} posts), {sum(1 for b in todo if b not in seen)} left", flush=True)

def merge():
    path = HERE / "companies.json"; companies = json.loads(path.read_text()); known = {(c["src"], c["board"].lower()) for c in companies}
    for f in sorted((HERE / "discovered").glob("*.json")):
        for b, v in json.loads(f.read_text()).items():
            if v[1] and (f.stem, b.lower()) not in known: known.add((f.stem, b.lower())); companies.append({"src": f.stem, "board": b})
    path.write_text("[\n" + ",\n".join(json.dumps(c) for c in companies) + "\n]\n"); print(len(companies), "boards in companies.json")

if __name__ == "__main__":
    for src in [a for a in sys.argv[1:] if a in PACE]: sweep(src, R.option("--budget", 900))
    if "--no-merge" not in sys.argv: merge()
