"""Read one job post and pull out what decides whether a student can apply. Rules only: every fact keeps the employer's words."""
import datetime as dt, html, re

def plain(s):
    s = html.unescape(html.unescape(s or ""))
    s = re.sub(r"(?i)<(/p|/li|/h\d|/div|br|/tr)[^>]*>", "\n", s)
    return re.sub(r"[ \t\xa0]+", " ", re.sub(r"<[^>]+>", " ", s)).strip()

def lines(text):
    out = []
    for l in re.split(r"[\n•●▪]+|(?<=[a-z)\]])[.;!?]\s+(?=[A-Z])", text):
        l = re.sub(r"\s+", " ", l).strip(" -*·")
        if len(l) > 3: out.append(l)
    return out

def quote(l, m=None, n=170):
    if len(l) <= n: return l
    a = max(0, (m.start() if m else 0) - 50)
    a = l.rfind(" ", 0, a) + 1 if a else 0
    return ("…" if a else "") + l[a:a + n].rsplit(" ", 1)[0] + "…"

NUM = r"(\d{1,2})\s*(?:(?:-|–|—|to)\s*(\d{1,2}))?\s*\+?\s*(years?|yrs?|months?)"
EXP = [re.compile(NUM + r"(?:(?!internship|programme|program|duration)[^.]){0,45}\bexperience", re.I),
       re.compile(r"\bexperience\b(?:(?!internship|programme|program|duration)[^.\d]){0,30}" + NUM, re.I)]
BRAG = re.compile(r"\b(we have|we've|our (company|team|clients)|founded|has (over|more than)|for (over|more than)|celebrat|industry leader)\b", re.I)
GAIN = re.compile(r"\b(gain|get|earn|build|receive|offers?|provid\w+|hands-on)\b[^.]{0,40}\bexperience\b(?! of)", re.I)
SOFT = re.compile(r"\b(prefer\w*|a plus|nice to have|bonus|ideally|advantage\w*|desirable|not required)\b", re.I)
PG = re.compile(r"\b(post[- ]?graduat\w*|master['’]?s|mba|pgdm|m\.?tech|ph\.?\s?d)\b", re.I)
UG = re.compile(r"\b(bachelor\w*|under[- ]?graduat\w*|b\.?\s?tech|b\.?e\.?/|bba|b\.?com|b\.?sc|diploma|any degree|graduates? from any|college students?|bs/ms|b\.?s\.?/|degree or|any graduate|graduate in any|graduate\s?/|graduation\s?/)", re.I)
STUDENT = re.compile(r"\b(currently (pursuing|enrolled|studying)|pursuing (a|an|your|their|any|final|b|m)|enrolled in|penultimate|final[- ]year|pre-?final|(undergraduate|university|college|postgraduate) students?|students? (who|pursuing|currently|from|in their|are welcome)|freshers or candidates pursuing)", re.I)
FRESH = re.compile(r"\b(freshers?|fresh graduates?|recent graduates?|new grads?|no (prior|previous) (work )?experience|0\s*(?:-|–|to)\s*[12]\s*(?:years?|yrs?))\b", re.I)
GRAD = re.compile(r"\b(graduat\w*|batch|class of|passing out|pass-?outs?)\b", re.I)
PGONLY = re.compile(r"\b(enrolled in|pursuing|hold\w*)\b[^.]{0,30}\b(mba|pgdm|master['’]?s)\b", re.I)
NATION = "uae|saudis?|emiratis?|omanis?|qataris?|bahrainis?|kuwaitis?|gcc"
NATIONAL = re.compile(rf"\b({NATION})\s+(nationals?|citizens?|graduates|talents?|only)\b|\bfor emirati|\btamheer\b|\b(omani|emirati|qatari|kuwaiti|bahraini)\s+(internship|trainee|graduate)|\buaen\b|\bnationals only\b", re.I)
NOTONLY = re.compile(r"\b(all nationalities|regardless|encourag|equal opportunit|irrespective)", re.I)
VISA = re.compile(r"\b(visa|work permit|work authori[sz]ation|right to work|authori[sz]ed to work|residen(ce|cy) (permit|status|visa)|iqama|noc)\b", re.I)
CARD = re.compile(r"\bvisa (inc|card|network)|mastercard|visa,|equal", re.I)
UNPAID = re.compile(r"\b(unpaid|no stipend|without (pay|stipend)|voluntary internship)\b", re.I)
COMMISSION = re.compile(r"\b(commission[- ]only|(no|not a|without( a)?) (fixed )?(monthly )?(stipend|salary|pay)\b.{0,60}\bcommission|commission\b.{0,90}\bno (fixed|monthly|base)( monthly)? (stipend|salary|pay)|unpaid\b.{0,30}\bcommission|paid a commission)", re.I)
PAID = re.compile(r"\b(paid internship|(monthly |competitive |internship )?stipend|(monthly|training) allowance|(?:₹|inr|aed|sar|rs\.?)\s?\d[\d,]*k?(?:\s*(?:-|–|to)\s*(?:₹|inr|aed|sar|rs\.?)?\s?\d[\d,]*k?)?\s*(?:/|per|a|p\.?m)\s*(?:month|pm|week)?)", re.I)
DUR = re.compile(r"\b(\d{1,2}|two|three|four|six|twelve)\s*(?:(?:-|–|to)\s*(\d{1,2}))?[\s-]*(months?|weeks?)\b", re.I)
DURCTX = re.compile(r"\b(duration|intern(ship)?|program(me)?|placement|contract|commit|period|assignment|full[- ]time)\b", re.I)
WORDS = dict(two=2, three=3, four=4, six=6, twelve=12)
SKILLS = "Python Java JavaScript TypeScript React Node.js SQL Excel PowerPoint Figma Canva Photoshop Illustrator AutoCAD MATLAB Tableau Power BI Machine Learning Docker Kubernetes Linux Verilog Android iOS Flutter Unity Maya Blender Premiere Tally SEO Social Media Copywriting Arabic Hindi Tamil Kannada Telugu Malayalam".split()
SKILLS = [s for s in SKILLS if s not in ("Power", "BI", "Machine", "Learning", "Social", "Media")] + ["Power BI", "Machine Learning", "Social Media", "C++", "Accounting", "Recruitment"]

def months(m): return int(m[1]) * (1 if m[3].lower().startswith("month") else 12)

def facts(title, body, today=None):
    today = today or dt.date.today()
    text = plain(body); ls = lines(text); f = {}
    def put(k, v, q): f.setdefault(k, {"v": v, "q": q})
    if m := re.search(r"\bph\.?\s?d\b", title, re.I): put("level", "phd", title)
    if NATIONAL.search(title): put("national", True, title)
    if UNPAID.search(title): put("pay", "unpaid", title)
    hard = []
    for l in ls:
        for rx in EXP:
            m = rx.search(l)
            if m and not BRAG.search(l) and not GAIN.search(l) and int(m[1]) <= 15: hard.append((months(m), bool(SOFT.search(l)), quote(l, m))); break
        if (m := NATIONAL.search(l)) and not NOTONLY.search(l): put("national", True, quote(l, m))
        if (m := COMMISSION.search(l)): f["pay"] = {"v": "commission", "q": quote(l, m)}
        elif (m := UNPAID.search(l)): put("pay", "unpaid", quote(l, m))
        elif (m := PAID.search(l)) and not re.search(r"\b(unpaid|deposit|fee)\b", l, re.I): put("pay", "paid", quote(l, m))
        if (m := VISA.search(l)) and not CARD.search(l): put("visa", True, quote(l, m))
        if (m := STUDENT.search(l)) and not re.search(r"final[- ]year (project|exam)", l, re.I): put("student", True, quote(l, m))
        elif (m := FRESH.search(l)): put("fresher", True, quote(l, m))
        if GRAD.search(l):
            ys = [int(y) for y in re.findall(r"\b(20[23]\d)\b", l) if today.year - 3 <= int(y) <= today.year + 5]
            if ys:
                lo = min(ys); hi = max(ys)
                if re.search(r"\bor later|onwards|and later\b", l, re.I): hi = 2099
                put("grad", [lo, hi], quote(l, GRAD.search(l)))
        if (m := DUR.search(l)) and DURCTX.search(l) and not re.search(r"\bexperience\b|probation|notice|\bago\b|every", l, re.I):
            n = WORDS.get(m[1].lower()) or int(m[1]); unit = m[3].lower().rstrip("s")
            if 1 <= n <= (12 if unit == "month" else 52): put("duration", f"{n}{'–' + m[2] if m[2] else ''} {unit}{'' if n == 1 and not m[2] else 's'}", quote(l, m))
        if (m := PG.search(l)) and not SOFT.search(l) and re.search(r"\b(degree|pursuing|enrolled|student|qualification|complet|graduat|required|must|have)\w*\b", l, re.I): f.setdefault("_pg", quote(l, m)); f["_only"] = f.get("_only") or bool(PGONLY.search(l) and not UG.search(l))
    if hard:
        need = [h for h in hard if not h[1]]
        low = min(need or hard)
        put("exp", low[0], low[2])
        if not need: f["exp"]["soft"] = True
    pg, only = f.pop("_pg", None), f.pop("_only", False)
    if re.search(r"\bbachelor|\bb\.?\s?tech\b|\bbba\b|\bb\.?com\b|graduate in any", title + "\n" + text, re.I): only = False
    if pg and (only or not UG.search(title + "\n" + text)) and "level" not in f: put("level", "pg", pg)
    f["skills"] = [s for s in SKILLS if re.search(rf"(?<![A-Za-z]){re.escape(s)}(?![A-Za-z+])", text, re.I if len(s) > 4 else 0)][:7]
    return f

DOHEAD = re.compile(r"^(?:\W*)(?:(?:key |your |main |primary |core |day[- ]to[- ]day |selected |the |job |role |internship |intern)*\W*(?:roles?|responsibilit\w+|duties|tasks)(?: (?:and|&) (?:responsibilit\w+|duties|tasks))?(?: of the (?:intern|role))?(?: include\w*)?|what (?:you|you['’]ll|you will|the intern)(?:['’]ll| will)? (?:be )?(?:do|doing|work\w*|own|learn and do)\b.{0,20}|selected intern.{0,60}(?:include|responsib\w*).{0,12}|in this role.{0,25}|about the (?:role|internship))\s*:?\s*$", re.I)
STOPHEAD = re.compile(r"\b(requirements?|qualifications?|eligib\w*|who can apply|skills?|what we|perks|benefits|about (us|the company)|why join|how to apply|stipend|preferred|must have|you have|you bring)\b.{0,25}:?\s*$", re.I)
VERB = re.compile(r"^\W*(?:you will |you['’]ll |to |will |the intern will )?((?:assist|support|help|work|creat|develop|design|build|conduct|manag|prepar|research|analy[sz]|write|writ|edit|plan|coordinat|maintain|test|identif|generat|collect|clean|monitor|run|execut|collaborat|participat|contribut|handl|draft|updat|document|perform|engag|schedul|review|optimi[sz]|implement|organi[sz]|shoot|shadow|track|learn|perform|debug|deploy|reach|source|screen|contact|promot|ensur|process|reconcil|gather|post|record|produc|troubleshoot|integrat|automat|communicat|respond|call|visit|pitch|sell|onboard)(?:e|es|s|ing|y|ies|ying|tain|t)?)\s+(\S.*)", re.I)
NOTWORK = re.compile(r"\b(stipend|salary|certificate|apply|equal opportunit|visa|years? of|degree|our (mission|company|culture)|we (are|offer|provide)|benefits?|perks|https?:|@|benefit|work(ing)? (mode|knowledge|hours|days|location|from|experience)|learning and|in excess of|[bm]illion|process to|schedule|global(ly)? leader|full[- ]time|knowledge of|contact (us|person))\b", re.I)
def work(body):
    """Up to three lines saying what the intern would do, in the employer's words."""
    ls, out, inside = lines(plain(body)), [], False
    for want in (True, False):   # first the lines under a "what you'll do" heading, then any line that starts with an action
        for l in ls:
            if len(l) < 70 and DOHEAD.search(l): inside = True; continue
            if len(l) < 60 and STOPHEAD.search(l): inside = False; continue
            if (inside or not want) and 18 <= len(l) <= 400 and VERB.match(l) and l.strip(" '\"-*·")[0].isupper() and not NOTWORK.search(l):
                q = quote(l.strip(" .;,'\"-*·"), n=110)
                if q not in out: out.append(q)
            if len(out) == 3: return out
        if len(out) >= 2: return out
        inside = False
    return out
