"""Rebuild site/jobs.json: real internships in India and the Gulf, each one read in full. Standard library only, no keys.

  python3 pipeline/refresh.py              daily refresh of pipeline/companies.json
  python3 pipeline/refresh.py --hours 6    reuse boards already read in the last 6 hours (default 0, so everything is read again)
  python3 pipeline/refresh.py --budget 50  stop starting new boards after 50 seconds; the rest keep their last listings

Good manners: one request at a time per provider that asks for it, robots.txt checked for every Workday site, a named user agent.
"""
import concurrent.futures as cf, datetime as dt, gzip, hashlib, html, json, pathlib, re, sys, time, urllib.error, urllib.parse, urllib.request
from facts import FRESH, facts, lines, plain, quote, work

HERE = pathlib.Path(__file__).parent
OUT = HERE.parent / "site" / "jobs.json"
CACHE = HERE / ".cache"
TODAY = dt.date.today()
START = time.time()
def option(name, default): return float(sys.argv[sys.argv.index(name) + 1]) if name in sys.argv else default
CITIES = [(r"bengaluru|bangalore", "Bengaluru", "India"), (r"navi mumbai|mumbai|thane\b", "Mumbai", "India"), (r"gurgaon|gurugram", "Gurugram", "India"),
    (r"noida", "Noida", "India"), (r"\bdelhi", "Delhi", "India"), (r"hyderabad", "Hyderabad", "India"), (r"chennai", "Chennai", "India"),
    (r"\bpune\b", "Pune", "India"), (r"kolkata", "Kolkata", "India"), (r"ahmedabad", "Ahmedabad", "India"), (r"jaipur", "Jaipur", "India"),
    (r"kochi\b|cochin", "Kochi", "India"), (r"coimbatore", "Coimbatore", "India"), (r"indore", "Indore", "India"), (r"sanand", "Sanand", "India"),
    (r"abu ?dhabi", "Abu Dhabi", "UAE"), (r"dubai", "Dubai", "UAE"), (r"sharjah", "Sharjah", "UAE"), (r"riyadh", "Riyadh", "Saudi Arabia"),
    (r"jeddah", "Jeddah", "Saudi Arabia"), (r"dammam|khobar|dhahran", "Dammam", "Saudi Arabia"), (r"\bdoha\b", "Doha", "Qatar"),
    (r"manama", "Manama", "Bahrain"), (r"muscat", "Muscat", "Oman"), (r"kuwait", "Kuwait City", "Kuwait")]
NATIONS = [(r"\bindia\b", "India"), (r"united arab emirates|\buae\b", "UAE"), (r"\bsaudi\b|\bksa\b", "Saudi Arabia"),
           (r"\bqatar\b", "Qatar"), (r"\bbahrain\b", "Bahrain"), (r"\boman\b", "Oman")]
INTERN = re.compile(r"\b(interns?|internships?|trainees?|apprentice(ship)?s?|co-?op|working student|cooperative training|tamheer)\b", re.I)
NOTINTERN = re.compile(r"\b(manager|director|head|lead|vp|principal|president|chief|coordinator|recruiter)\b.*\b(intern|trainee|apprentice)", re.I)
RETURN = re.compile(r"\b(returnship|return(ing)? to work|career (comeback|restart))\b", re.I)
MANAGERINTERN = re.compile(r"\b(manager|lead)s?\s+(intern|trainee)", re.I)
SENIOR = re.compile(r"\b(senior|sr|lead|manager|head|director|principal|staff|vp|vice president|architect|chief|expert|specialist|partner|supervisor|ii+|iv|[2-9])\b", re.I)
FIELDS = [("Campus ambassador", r"\bambassador|campus (promoter|lead|partner|growth)"), ("Core engineering & science", r"\bdata cent(er|re)\b(?!.*\bsecurity)"), ("Operations", r"\bphysical\W+security|data cent(er|re) security|\bwhs\b|\b(retail|vendor)\b"),
    ("Finance", r"\b(financial analyst|ar analyst|valuation)\b"), ("Marketing", r"\b(market research|consumer insights)\b"), ("Data & AI", r"\b(ai|agentic\s?ai|ml)\b.*\b(r&d|rnd|engineer)\b|\bagenticai\b"), ("Software", r"\b(automation test\w*|security researcher|software qa)\b"), ("People & HR", r"\b(hr|hrms|employee engagement|human resources?|people|talent|recruit\w*|culture)\b"),
    ("Design", r"\b(design(er)?|ux|ui|creative|graphic|video|3d|animation|interior)\b(?!.*\bengineer)(?!.*\bic\b)"),
    ("Core engineering & science", r"\b(maintenance|fabrication|weld\w*|piping|drilling|retrofit|rf|dram|technician|(service|control|design|sales|apprentice|diploma|graduate|trainee) engineers?|(trainee|graduate|intern)\W+engineering|engineering (operations|&|trainee)|product engineering|graduate engineering|research (and|&) development|civil|structural|mechanical|electrical|electronics|site|bim|hvac|manufacturing|production|repair|architecture|agricultur\w*|horticulture|propulsion|aero|robotics|draft\w*|architect|bms|controls|quality control|power grids?|energy|service technician|biotech\w*|systems eng|hardware|asic|vlsi|fpga|silicon|embedded|biolog\w*|chem\w*|lab\w*|automation|analog\w*|cad|mako|r&d|immunology|industrial(?! trainee))\b"),
    ("Data & AI", r"\b(data|business analysis|machine learning|ml|ai|analytics|analyst|scientist|quant\w*|actuarial)\b"),
    ("Finance", r"\b(financ\w*|cma|costing|f&a|recovery|account(s|ant|ing)|audit\w*|tax|treasury|investment|risk|credit|ca|banking)\b"),
    ("Marketing", r"\b(marketing|brand|content|social media|seo|growth|influencer|instagram|reels?|creator|advertising|ads|editor|journalis\w*|writ(er|ing)|communications?|pr|copywriter|copy|editorial|public relations|outreach|media|leads|outbound|events?)\b"),
    ("Software", r"\b(web|website|wordpress|python|java|mern|software|developer|engineer(ing)?|sde|backend|frontend|full.?stack|devops|qa|qc|android|ios|flutter|security|cyber\w*|quality assurance|algorithm|sap|oracle|rpa|power bi|\.net|artificial intelligence|application|system development|grc|cloud|it|programmer|technology|tech)\b"),
    ("Hospitality", r"\b(hotel|guest|chef|commis?|kitchen|pastry\w*|food|beverages?|f&b|culinary|laundry|housekeeping|front office|rooms?|concierge|spa|reservations?)\b"),
    ("Sales", r"\b(client|account rep|merchant acquisition|insurance|revenue|agency|channel|medical representative|corporate development|tele-?\s?sales|tele-?call\w*|lead generation|counsell?or|sales|business development|partnerships?|bdr|sdr|relationship)\b"), ("Law & policy", r"\b(company secretary|regulatory|shariah|legal|counsel|compliance|policy|law)\b"),
    ("Product", r"\b(product|program|project)\b"), ("Operations", r"\b(founder\W?s office|executive assistant|management|virtual assistant|operations?|ops|supply|logistics|warehouse|support|customer|crm|catalog|document|procurement|purchasing|sourcing|category|catalogue|stores?|order fulfill?ment|planning|onboarding|billing|special projects|interview coordination|scrum|e-?commerce|admin\w*|store|instore|facilities|area|safety|whs|learning)\b")]
NAMES = {"paytm": "Paytm", "zeta": "Zeta", "fampay": "FamPay", "trendyol": "Trendyol", "cred": "CRED", "meesho": "Meesho", "hevodata": "Hevo Data", "levelai": "Level AI",
         "rubrik job board": "Rubrik", "sarvam": "Sarvam AI", "signoz": "SigNoz", "ziina": "Ziina", "openai": "OpenAI", "mindtickle": "Mindtickle"}
MONTHS = "january february march april may june july august september october november december".split()
OPEN_DAYS, KEEP_DAYS, PITCH_DAYS = 60, 7, 45


def get(url, body=None, tries=2):
    for n in range(tries):
        try:
            req = urllib.request.Request(urllib.parse.quote(url, safe=":/?&=%;,@+$!*'()#~[]"), data=json.dumps(body).encode() if body else None,
                headers={"User-Agent": "darwaza-internship-index/2.0", "Accept": "text/plain" if url.endswith("robots.txt") else "application/json", "Content-Type": "application/json", "Accept-Encoding": "gzip"})
            with urllib.request.urlopen(req, timeout=25) as r: raw = r.read(); raw = gzip.decompress(raw) if raw[:2] == b"\x1f\x8b" else raw
            return json.loads(raw) if raw[:1] in b"[{" else raw.decode("utf-8", "replace")
        except urllib.error.HTTPError as e:
            if e.code < 500 and e.code != 429 or n == tries - 1: raise
            time.sleep(12 if e.code == 429 else 2)
        except Exception:
            if n == tries - 1: raise
            time.sleep(2)


def allowed(robots, path):
    """Minimal robots.txt check for our user agent: the longest matching rule in the * group wins."""
    rules, agents, fresh = [], [], True
    for l in str(robots).splitlines():
        k, _, v = l.split("#")[0].partition(":"); k, v = k.strip().lower(), v.strip()
        if k == "user-agent": agents = agents + [v] if fresh else [v]; fresh = True
        elif k in ("allow", "disallow"):
            fresh = False
            if "*" in agents and v and re.match(re.escape(v).replace(r"\*", ".*").replace(r"\$", "$"), path): rules.append((len(v), k == "allow"))
    return max(rules)[1] if rules else True


def place(text, country=None):
    for rx, city, nation in CITIES:
        if re.search(rx, text, re.I) and (not country or nation == country): return city, nation
    if country: return "", country
    return next((("", n) for rx, n in NATIONS if re.search(rx, text, re.I)), None)

def field(title):   # the words before the first comma name the job; the rest is often the team
    return next((n for t in (title.split(",")[0], title) for n, rx in FIELDS if re.search(rx, t, re.I)), "Other")
def is_intern(title): return bool(INTERN.search(title)) and not RETURN.search(title) and (bool(re.search(r"\bintern\s*(\(.*\))?$", title, re.I)) or not NOTINTERN.search(title) or bool(MANAGERINTERN.search(title)))

def current(title, date, text=""):
    """Recent, or clearly for a future intake. A title naming a month that has passed is closed."""
    m = re.search(r"\b(" + "|".join(x[:3] + r"\w*" for x in MONTHS) + r")\s*[-,]?\s*(20\d\d)\b", title, re.I)
    if m:
        month = next(i for i, x in enumerate(MONTHS, 1) if x.startswith(m[1].lower()[:3]))
        if (int(m[2]), month) < (TODAY.year, TODAY.month): return False
    age = (TODAY - dt.date.fromisoformat(date)).days
    future = re.search(rf"\b({TODAY.year + 1}|{TODAY.year + 2})\b", title) or re.search(rf"\b(starting|start|summer|winter|spring|from)\b[^.\n]{{0,25}}\b{TODAY.year + 1}\b", text, re.I)
    return age <= OPEN_DAYS or bool(future) and age <= 150


def row(src, company, title, where, url, date, body="", country=None, remote=False):
    title = re.sub(r"\s+", " ", title or "").strip(); spot = place(where or "", country)
    if not spot or not str(url).startswith("https://") or not re.match(r"\d{4}-\d\d-\d\d", date or ""): return None
    if not spot[0]:   # a town outside our list still gets its name
        town = re.split(r"[,|/(]", where or "")[0].strip()
        if re.fullmatch(r"[A-Za-z][A-Za-z .'-]{2,24}", town) and not re.search(r"none|null|remote|multiple|location|anywhere|nation|state|region|office|\bpan\b|hybrid|india|gulf|middle|emirates|saudi|qatar|bahrain|oman|kuwait|\buae\b|\bksa\b|pradesh|nadu|karnataka|maharashtra|gujarat|kerala|haryana|bengal|punjab|rajasthan|telangana|bihar|odisha", town, re.I) and not place(town):
            spot = (town.title() if town.isupper() or town.islower() else town, spot[1])
    body = re.sub(r"data:[\w/+.-]+;base64,[\w+/=]+", "", body or "")
    company = re.sub(r"\s+(careers|(software )?private limited|\(?p(vt|rivate)\.?\)? *l(td|imited)\.?|limited|ltd\.?|llp|l\.?l\.?c|plc\.?)$", "", (company or "").strip(), flags=re.I)
    company = NAMES.get(company.lower(), company if company != company.lower() else company.replace("-", " ").title())
    return dict(id=hashlib.sha1(url.encode()).hexdigest()[:8], s=src, c=company, t=title, city=spot[0], n=spot[1], f=field(title), u=url, d=date[:10],
                r=bool(remote or re.search(r"\bremote\b|telecommute", f"{title} {where}", re.I)), body=body)

def money(d):
    lo, hi, per = d.get("min_salary") or 0, d.get("max_salary") or 0, {"monthly": "a month", "annually": "a year", "daily": "a day", "weekly": "a week"}.get(d.get("pay_in"), "in total")
    if d.get("not_disclosed") or not (lo or hi): return ""
    return f"₹{lo:,}–{hi:,} {per}" if lo and hi and lo != hi else f"₹{lo or hi:,} {per}"

def ms(v): return dt.datetime.fromtimestamp(v / 1000, dt.timezone.utc).date().isoformat() if v else ""


def greenhouse(c):
    return [row("", c.get("name") or j.get("company_name"), j["title"], j["location"]["name"], j["absolute_url"], (j.get("first_published") or j["updated_at"])[:10], j.get("content"))
            for j in get(f"https://boards-api.greenhouse.io/v1/boards/{c['board']}/jobs?content=true")["jobs"]]
def lever(c):
    return [row("", c.get("name") or c["board"], j["text"], str(j["categories"].get("location")), j["hostedUrl"], ms(j.get("createdAt")),
                f"{j.get('description')}\n" + "\n".join(f"{l['text']}\n{l['content']}" for l in j.get("lists", [])) + f"\n{j.get('additional')}",
                {"IN": "India", "AE": "UAE", "SA": "Saudi Arabia", "QA": "Qatar"}.get(j.get("country")), j.get("workplaceType") == "remote")
            for j in get(f"https://api.lever.co/v0/postings/{c['board']}?mode=json")]
def ashby(c):
    return [row("", c.get("name") or c["board"], j["title"], str(j.get("location")), j["jobUrl"], (j.get("publishedAt") or "")[:10], j.get("descriptionHtml"), None, j.get("isRemote"))
            for j in get(f"https://api.ashbyhq.com/posting-api/job-board/{c['board']}")["jobs"] if j.get("isListed", True)]
def amazon(c):
    out = []
    for code, nation in (("IND", "India"), ("ARE", "UAE"), ("SAU", "Saudi Arabia"), ("QAT", "Qatar"), ("BHR", "Bahrain"), ("KWT", "Kuwait")):
        for j in get(f"https://www.amazon.jobs/en/search.json?base_query=intern&result_limit=100&country={code}")["jobs"]:
            out.append(row("", "Amazon", j["title"], j.get("city") or j["location"], "https://www.amazon.jobs" + j["job_path"], dt.datetime.strptime(re.sub(r"\s+", " ", j["posted_date"]), "%B %d, %Y").date().isoformat(),
                           "\n".join(str(j.get(k) or "") for k in ("description", "basic_qualifications", "preferred_qualifications")), nation))
        time.sleep(1)
    return out
def workable(c):
    out = []
    for loc, nation in (("India", "India"), ("United Arab Emirates", "UAE"), ("Saudi Arabia", "Saudi Arabia"), ("Qatar", "Qatar"), ("Bahrain", "Bahrain"), ("Kuwait", "Kuwait"), ("Oman", "Oman")):
        for q in ("internship", "intern", "trainee"):
            token = ""
            for _ in range(4):
                p = get("https://jobs.workable.com/api/v1/jobs?" + urllib.parse.urlencode({"query": q, "location": loc} | ({"pageToken": token} if token else {})))
                for j in p["jobs"]:
                    out.append(row("", j["company"]["title"], j["title"], f"{j['location'].get('city')} {j['location'].get('subregion')}", j["url"], j["created"][:10],
                                   "\n".join(str(j.get(k) or "") for k in ("description", "requirementsSection", "benefitsSection")), nation, j.get("workplace") == "remote"))
                token = p.get("nextPageToken"); time.sleep(1)
                if not token or not any(is_intern(j["title"]) for j in p["jobs"]): break
    return out
GULF = {"IN": "India", "AE": "UAE", "SA": "Saudi Arabia", "QA": "Qatar", "BH": "Bahrain", "KW": "Kuwait", "OM": "Oman"}
def oracle(c):
    """Oracle Recruiting's public careers feed. board = host/siteNumber."""
    host, site = c["board"].split("/"); base = f"https://{host}.oraclecloud.com"; api = "/hcmRestApi/resources/latest/recruitingCEJobRequisition"
    robots_ok(base, api + "s")
    ask = lambda path, finder: get(f"{base}{api}{path}&onlyData=true&finder=" + urllib.parse.quote(finder, safe=";=,"))["items"]
    found, out, have = {}, [], known(c)
    for code, nation in GULF.items():
        if nation not in c.get("in", list(GULF.values())): continue
        for word in ("intern", "trainee"):
            time.sleep(2)
            for j in ask("s?expand=requisitionList.secondaryLocations", f"findReqs;siteNumber={site},limit=100,sortBy=RELEVANCY,keyword={word},location={dict(UAE='United Arab Emirates').get(nation, nation)}")[0].get("requisitionList") or []:
                places = [(j.get("PrimaryLocationCountry"), j.get("PrimaryLocation"))] + [(x.get("CountryCode"), x.get("Name")) for x in j.get("secondaryLocations") or []]
                here = next((w for k, w in places if k == code), None)
                if here and is_intern(j["Title"]) and current(j["Title"], j["PostedDate"], str(TODAY.year + 1)): found[j["Id"]] = (j, here, nation)
    for i, (j, here, nation) in list(found.items())[:40]:
        url = f"{base}/hcmUI/CandidateExperience/en/sites/{site}/job/{i}"
        if url in have and have[url]["d"] == j["PostedDate"][:10]: out.append(have[url]); continue
        time.sleep(2); d = (ask("Details?expand=all", f'ById;Id="{i}",siteNumber={site}') or [{}])[0]
        if (end := d.get("ExternalPostedEndDate")) and end[:10] < TODAY.isoformat(): continue
        out.append(row("", c["name"], j["Title"], here, url, j["PostedDate"],
                       "\n".join(str(d.get(k) or "") for k in ("ExternalDescriptionStr", "ExternalResponsibilitiesStr", "ExternalQualificationsStr")), nation, j.get("WorkplaceTypeCode") == "ORA_REMOTE"))
    return out
def robots_ok(base, path):
    try: text = get(base + "/robots.txt", tries=1)
    except urllib.error.HTTPError as e:
        if e.code != 404: raise
        text = ""
    if not allowed(text, path): raise PermissionError("robots.txt says no")
def title_case(slug): return re.sub(r"[-_]+", " ", slug).title()
def zoho(c):
    """Zoho Recruit puts every open job in one hidden field on the careers page. board = company.zohorecruit.in or .com"""
    base = "https://" + c["board"]; robots_ok(base, "/jobs/Careers")
    page = str(get(base + "/jobs/Careers", tries=1)); m = re.search(r'<input[^>]*\bid="jobs"[^>]*>', page)
    raw = m and re.search(r'value="([^"]*)"', m[0]) or m and re.search(r"value='([^']*)'", m[0])
    if not raw: return []
    name = re.search(r'property="og:site_name"\s+content="([^"]+)"', page)
    name = c.get("name") or name and html.unescape(name[1]) or title_case(c["board"].split(".")[0]); have, out, opened = known(c), [], 0
    for j in json.loads(html.unescape(raw[1])):
        if not j.get("Publish", True): continue
        url, title = f"{base}/jobs/Careers/{j['id']}", j.get("Posting_Title") or j.get("Job_Opening_Name") or ""
        where = f"{j.get('City') if j.get('City') not in (None, 'NA') else ''}, {j.get('State') or ''}, {j.get('Country') or ''}"
        if is_intern(title) and place(where) and not (j.get("Date_Opened") and j.get("Job_Description")):   # some employers show these only on the job's own page
            if url in have: out.append(have[url]); continue
            if opened < 40:
                opened += 1; time.sleep(1); j = j | zoho_job(str(get(url, tries=1)))
        # an ordinary job with no date still tells us the employer hires here; the old date keeps it off the site
        out.append(row("", name, title, where, url, j.get("Date_Opened") or ("" if is_intern(title) else "2000-01-01"), f"{j.get('Job_Description') or ''}\n{('Experience: ' + str(j['Work_Experience'])) if j.get('Work_Experience') else ''}", None, j.get("Remote_Job")))
    return out
def zoho_job(page):
    m = re.search(r"JSON\.parse\('(\[\{(?:[^'\\]|\\.)*?\}\])'\);\s*var page_id", page, re.S)
    if not m: return {}
    text = re.sub(r"\\(?:x([0-9a-fA-F]{2})|u([0-9a-fA-F]{4})|(.))", lambda k: chr(int(k[1] or k[2], 16)) if k[1] or k[2] else k[3], m[1], flags=re.S)
    try: d = json.loads(text, strict=False)[0]
    except (ValueError, IndexError): return {}
    return {k: d[k] for k in ("Date_Opened", "Job_Description", "Work_Experience") if d.get(k)}
def keka(c):
    base = f"https://{c['board']}.keka.com"; robots_ok(base, "/careers/api/embedjobs/default/active/x")
    page = str(get(base + "/careers/", tries=1)); m = re.search(r"/ats/documents/([0-9a-f-]{36})", page)
    name = re.search(r"<title>\s*Careers at ([^<]+)", page); name = c.get("name") or name and html.unescape(name[1]).strip() or title_case(c["board"])
    if not m: return []
    time.sleep(1); out = []
    for j in get(f"{base}/careers/api/embedjobs/default/active/{m[1]}", tries=1):
        spot = next((l for l in j.get("jobLocations") or [] if l.get("countryCode") in GULF), None)
        if spot: out.append(row("", name, j["title"], f"{spot.get('city')}, {spot.get('state')}", f"{base}/careers/jobdetails/{j['id']}", (j.get("publishedOn") or "")[:10],
                                f"{j.get('description') or ''}\n{('Experience: ' + str(j['experience'])) if j.get('experience') else ''}", GULF[spot["countryCode"]]))
    return out
def site(c):
    """Any careers site with a sitemap and standard JobPosting data (Phenom, some Avature and others). board = host"""
    base = "https://" + c["board"]
    try: robots = str(get(base + "/robots.txt", tries=1))
    except urllib.error.HTTPError as e:
        if e.code != 404: raise
        robots = ""
    maps, links, have, out = re.findall(r"(?im)^\s*sitemap:\s*(\S+)", robots)[:2] or [base + "/sitemap.xml"], [], known(c), []
    for n, m in enumerate(maps):
        if n > 8 or not m.startswith(base + "/"): continue
        time.sleep(1); locs = [html.unescape(x.strip()) for x in re.findall(r"<loc>\s*([^<]+)", str(get(m)))]
        links += [x for x in locs if not x.split("?")[0].endswith(".xml")]; maps += [x for x in locs if x.split("?")[0].endswith(".xml")]
    skip_file = cached(c).with_name("skip_" + cached(c).name)   # internships in other countries, so they are not opened again tomorrow
    try: skip = set(json.loads(skip_file.read_text()))
    except Exception: skip = set()
    jobs = {}
    for u in links:   # the same job often appears once per language; keep the English page
        m = re.search(r"/job(?:s|detail)?/(?:[^/]*/)*?([\w-]*\d{4,}[\w-]*)", u, re.I)
        if m and is_intern(urllib.parse.unquote(u.split(base)[-1]).replace("-", " ")) and (m[1] not in jobs or "/en" in u and "/en" not in jobs[m[1]]): jobs[m[1]] = u
    opened = 0
    for u in jobs.values():
        if u in have: out.append(have[u]); continue
        if u in skip or opened >= 60 or not allowed(robots, u[len(base):]): continue
        opened += 1; time.sleep(1)
        try: page = str(get(u, tries=1))
        except urllib.error.HTTPError as e:
            if e.code in (404, 410): skip.add(u); continue
            raise
        if r := posting(page, u, c.get("name")): out.append(r)
        else: skip.add(u)
    CACHE.mkdir(exist_ok=True); skip_file.write_text(json.dumps(sorted(skip)))
    return out
def posting(page, url, company):
    for block in re.findall(r"<script[^>]*ld\+json[^>]*>(.*?)</script>", page, re.S):
        try: data = json.loads(block, strict=False)
        except ValueError: continue
        for d in data if isinstance(data, list) else [data]:
            if not isinstance(d, dict) or d.get("@type") != "JobPosting": continue
            spots = d.get("jobLocation") or []
            for l in spots if isinstance(spots, list) else [spots]:
                a = l.get("address") if isinstance(l, dict) else {}; a = a if isinstance(a, dict) else {}
                land = a.get("addressCountry"); land = land.get("name") if isinstance(land, dict) else land
                if r := row("", company, html.unescape(d.get("title") or ""), f"{a.get('addressLocality')}, {a.get('addressRegion')}, {GULF.get(land, land)}", url, str(d.get("datePosted") or "")[:10], html.unescape(d.get("description") or "")): return r
def successfactors(c):
    """SAP career sites list every job in sitemap.xml. Only internship pages in the region are opened. board = host"""
    base = "https://" + c["board"]; robots_ok(base, "/job/x"); time.sleep(1)
    have, out = known(c), []
    for url in dict.fromkeys(re.findall(r"<loc>\s*(https://[^<]*/job/[^<]+?)\s*</loc>", str(get(base + "/sitemap.xml")))):
        slug = urllib.parse.unquote(html.unescape(url)).split("/job/")[1].replace("-", " ")
        if not (is_intern(slug) and place(slug)) or len(out) >= 40: continue
        if url in have: out.append(have[url]); continue
        time.sleep(1); page = str(get(html.unescape(url), tries=1))
        item = lambda k: next((html.unescape(x) for x in re.findall(rf'itemprop="{k}"[^>]*?content="([^"]*)"', page)), "")
        title = re.search(r'itemprop="title"[^>]*>(.*?)</', page, re.S); body = re.search(r'itemprop="description"[^>]*>(.*?)(?:<div class="[^"]*(?:applylink|jobfooter)|<footer|Find similar jobs|id="similar|</body>)', page, re.S | re.I)
        date = next((d for f in ("%a %b %d %H:%M:%S UTC %Y", "%Y-%m-%d") for d in [when(item("datePosted"), f)] if d), "")
        if title: out.append(row("", c["name"], html.unescape(re.sub("<[^>]+>", "", title[1])), slug, url, date, body[1] if body else ""))
    return out
def when(text, form):
    try: return dt.datetime.strptime(text if "%H" in form else text[:10], form).date().isoformat()
    except ValueError: return ""
def unstop(c):
    """Unstop's public feed. robots.txt allows /api/public/*. We keep facts and link back; the wording stays on Unstop."""
    path = "/api/public/opportunity/search-result"; out = []
    if not allowed(get("https://unstop.com/robots.txt"), path): raise PermissionError("robots.txt says no")
    for page in range(1, 21):
        time.sleep(1); d = get(f"https://unstop.com{path}?opportunity=internships&per_page=100&oppstatus=open&page={page}")["data"]
        out += [unstop_row(j) for j in d["data"]]
        if not d.get("next_page_url"): break
    return out
def unstop_row(j):
    job, need = j.get("jobDetail") or {}, j.get("regnRequirements") or {}
    who = need.get("eligibility"); who = (json.loads(who) if isinstance(who, str) else who) or {}
    sector, kinds = who.get("sector") or [], {f["name"] for f in j.get("filters") or [] if f.get("type") == "eligible"}
    if sector == ["corporates"] or (j.get("organisation") or {}).get("name") == "Unstop" and not is_intern(j["title"]): return None
    spots = [l for l in j.get("locations") or [] if l.get("country")]; nations = [l["country"] for l in spots]
    nation = "India" if not spots or "India" in nations else next((n for x in nations if (n := (place(x) or ("", ""))[1])), None)
    if not nation: return None
    cities = list(dict.fromkeys((place(l["city"], nation) or ("",))[0] or l["city"] for l in spots if l.get("city")))
    r = row("", (j.get("organisation") or {}).get("name"), j["title"], "", j["seo_url"], (j.get("approved_date") or j["updated_at"])[:10], j.get("details"), nation, job.get("type") == "wfh")
    if not r: return None
    x = {}
    if job.get("paid_unpaid") == "unpaid": x["pay"] = {"v": "unpaid"}
    elif job.get("paid_unpaid") == "paid": x["pay"] = {"v": "paid"} | ({"amt": a} if (a := money(job)) else {})
    if "students" in sector: x["student"] = {"v": True}
    if "fresher" in sector: x["fresher"] = {"v": True}
    years = [y for y in who.get("studentPassoutYearsSelected") or [] if isinstance(y, int)]
    if years and "fresher" not in sector: x["grad"] = {"v": [min(years), max(years)]}
    if "Postgraduate" in kinds and not kinds & {"Undergraduate", "Fresher", "All"}: x["level"] = {"v": "pg"}
    return r | dict(i=1, x=x, city=(cities[0] + (f" and {len(cities) - 1} more" if len(cities) > 1 else "")) if cities else "") | ({"e": e[:10]} if (e := need.get("end_regn_dt") or j.get("end_date")) else {})
def workday(c):
    host, site = c["board"].split("/"); base = f"https://{host}.myworkdayjobs.com"; api = f"{base}/wday/cxs/{host.split('.')[0]}/{site}"
    robots = get(base + "/robots.txt"); time.sleep(1)
    if not allowed(robots, f"/{site}/") or not allowed(robots, f"/wday/cxs/{host.split('.')[0]}/{site}/jobs"): raise PermissionError("robots.txt says no")
    found, out = {}, []
    for q in c.get("queries") or ("intern india",):
        for j in get(api + "/jobs", {"appliedFacets": {}, "limit": 20, "offset": 0, "searchText": q}).get("jobPostings", []):
            where = f"{j.get('locationsText')} {(j.get('externalPath') or '').split('/')[2:3]}".replace("-", " ")
            if j.get("externalPath") and is_intern(j.get("title") or "") and (place(where) or "Locations" in where): found[j["externalPath"]] = 1
        time.sleep(1)
    for path in list(found)[:12]:
        d = get(api + path)["jobPostingInfo"]; time.sleep(1)
        where = " ".join([d.get("location") or ""] + (d.get("additionalLocations") or []) + [(d.get("country") or {}).get("descriptor") or ""])
        out.append(row("", c.get("name") or host.split(".")[0], d["title"], where, d.get("externalUrl") or base + "/" + site + path, d.get("startDate") or "", d.get("jobDescription")))
    return out

SOURCES = dict(zoho=(zoho, 2, 1), keka=(keka, 2, 1), successfactors=(successfactors, 3, 1), site=(site, 4, 1), unstop=(unstop, 1, 0), oracle=(oracle, 4, 0), greenhouse=(greenhouse, 8, 0), ashby=(ashby, 5, 0), lever=(lever, 1, 1), workday=(workday, 1, 0), amazon=(amazon, 1, 0), workable=(workable, 1, 0))

strikes = {}   # after three refusals in a row a provider is left alone for the rest of the run

def cached(c): return CACHE / (re.sub(r"\W+", "_", f"{c['src']}_{c['board']}") + ".json")
def known(c):
    """Posts read on an earlier run, so each one is only fetched once."""
    try: return {r["u"]: r for r in json.loads(cached(c).read_text())}
    except Exception: return {}
def safe(c):
    fn, _, pause = SOURCES[c["src"]]
    file = cached(c)
    if file.exists() and time.time() - file.stat().st_mtime < option("--hours", 0) * 3600: return c, json.loads(file.read_text()), None
    if time.time() - START > option("--budget", 1e9): return c, [], "not reached in time"
    if strikes.get(c["src"], 0) >= 3: return c, [], "provider asked us to slow down"
    try: rows, err = [r for r in fn(c) if r], None
    except Exception as e: rows, err = [], f"{type(e).__name__} {getattr(e, 'code', '') or e}"[:70]
    strikes[c["src"]] = strikes.get(c["src"], 0) + 1 if err and "429" in err else 0
    for r in rows: r["s"] = f"{c['src']}:{c['board']}"
    if not err: CACHE.mkdir(exist_ok=True); file.write_text(json.dumps(rows))
    time.sleep(pause)
    return c, rows, err

def collect(companies):
    pools, jobs = [], []
    for src, (_, n, _) in SOURCES.items():
        pools.append(p := cf.ThreadPoolExecutor(n)); jobs += [p.submit(safe, c) for c in companies if c["src"] == src]
    return [j.result() for j in jobs]


WELCOME = re.compile(r"\b(freshers?|fresh graduates?|recent graduates?|final[- ]year|students?)\b.{0,60}\b(welcome|can apply|may apply|encouraged|eligible|ideal|considered|preferred)|\b(open to|ideal for|suits?|suitable for|looking for|welcome)\b.{0,30}\b(freshers?|fresh graduates?|recent graduates?|students?)\b", re.I)
LICENSED = re.compile(r"\b(doctor|nurs\w*|pharmac\w*|phlebotom\w*|cardiolog\w*|h(a)?ematolog\w*|physio\w*|chartered|articleship|driver|technician|teacher|faculty|trainer|test|an(a)?esthe\w*|mentors?|open application)\b", re.I)
def pitchable(r):
    """An ordinary opening is worth a cold pitch only if the employer says in writing that beginners are welcome."""
    if r["n"] != "India" or SENIOR.search(r["t"]) or LICENSED.search(r["t"]) or (TODAY - dt.date.fromisoformat(r["d"])).days > PITCH_DAYS: return None
    f = facts(r["t"], r["body"])
    if f.get("exp", {}).get("v", 0) > 0 or "national" in f or "level" in f: return None
    for l in lines(plain(r["body"])):
        if (m := WELCOME.search(l)) and not re.search(r"\b(not (open|suitable|be)|no freshers|mentor|manage|hire|train|reporting|leadership|joined|post qualification)\b", l, re.I): return quote(l, m)

def words(r):   # "Paytm, Data Analyst Internship" and "Paytm, Intern - Data Analyst" are one role
    return re.sub(r"\W+", "", r["c"].lower()), frozenset(re.findall(r"[a-z0-9+]+", re.sub(r"\b(interns?|internships?|trainees?|months?|the|and|for|at|in)\b", " ", r["t"].lower())))
def dedupe(rows):
    seen, out = set(), []
    direct = {words(r) for r in rows if not r.get("i")}
    rows = [r for r in rows if not r.get("i") or words(r) not in direct]   # prefer the employer's own post to a job board's copy
    for r in sorted(rows, key=lambda r: r["d"], reverse=True):
        k = (r["c"].lower(), re.sub(r"\W+", " ", r["t"].lower()).strip(), r["city"], r["n"])
        if k not in seen: seen.add(k); out.append(r)
    return out


def main():
    path = HERE / "companies.json"; companies = json.loads(path.read_text())
    results = collect(companies)
    failed = {f"{c['src']}:{c['board']}": e for c, _, e in results if e}
    for b, e in failed.items(): print("FAILED", b, e)
    if sum("not reached" not in e and "slow down" not in e for e in failed.values()) > 0.4 * len(results): sys.exit("Too many boards failed, so the previous jobs.json was kept.")
    rows = [r for _, rs, _ in results for r in rs]
    for r in rows: r["f"] = field(r["t"]); r["city"] = re.sub(r" [A-Z]{2}$", "", r["city"]); r["c"] = re.sub(r"\s+(candidate portal|careers?)$", "", r["c"], flags=re.I)
    interns = []
    for r in dedupe([r for r in rows if (r.get("i") or is_intern(r["t"])) and r.get("e", "9") >= TODAY.isoformat() and current(r["t"], r["d"], plain(r["body"]))]):
        body = r.pop("body"); x = facts(r["t"], body); doing = work(body); given = r.pop("x", {}); r.pop("i", None)
        pay = x.get("pay", {}).get("v")
        if pay == "commission": given.pop("pay", None)
        if pay == "unpaid" and given.get("pay", {}).get("v") == "paid": given["pay"]["not"] = x["pay"]["q"]   # listed as paid, but the text says otherwise
        if re.search(r"\bcampus\b.*\b(ambassador|promoter|partner|lead)|\bambassador\b", r["t"], re.I): x["promo"] = True
        r["x"] = x | {k: ({"q": x[k]["q"]} if k in x and x[k]["v"] == v["v"] else {}) | v for k, v in given.items()}; r["seen"] = TODAY.isoformat()
        if doing: r["x"]["work"] = doing
        interns.append(r)
    # A board that is briefly down keeps yesterday's internships for up to a week.
    try: old = json.loads(OUT.read_text()).get("internships", [])
    except Exception: old = []
    have = {r["id"] for r in interns}
    interns += [r for r in old if r.get("s") in failed and "robots" not in failed[r["s"]] and r["id"] not in have and r.get("e", "9") >= TODAY.isoformat() and current(r["t"], r["d"]) and (TODAY - dt.date.fromisoformat(r["seen"])).days <= KEEP_DAYS]
    hiring = {r["c"] for r in interns}
    pitches, asked = [], set()
    for r in dedupe([r for r in rows if "body" in r and not r.get("i") and not is_intern(r["t"]) and r["c"] not in hiring]):
        if r["c"] not in asked and (q := pitchable(r)): asked.add(r["c"]); doing = work(r.pop("body")); pitches.append(r | {"q": q} | ({"x": {"work": doing}} if doing else {}))   # one per company
    if len(interns) < 20: sys.exit("Suspiciously few internships, so the previous jobs.json was kept.")
    data = dict(updated=dt.datetime.now(dt.timezone.utc).isoformat(timespec="minutes"), boards=len(results), scanned=len(rows), internships=interns, pitches=pitches)
    tmp = OUT.with_suffix(".tmp"); tmp.write_text(json.dumps(data, ensure_ascii=False, separators=(",", ":")).replace('},{"id"', '},\n{"id"')); tmp.replace(OUT)
    count = {}
    for r in interns: k = "India" if r["n"] == "India" else "Gulf"; count[k, r["f"]] = count.get((k, r["f"]), 0) + 1
    print(f"{len(interns)} internships at {len(hiring)} employers, {len(pitches)} beginner-friendly jobs to pitch, {len(rows)} posts scanned, {len(failed)} boards failed")
    for k, v in sorted(count.items()): print("  ", *k, v)

if __name__ == "__main__": main()
