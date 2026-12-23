import datetime as dt, unittest
from facts import facts, work
import refresh as R
from refresh import TODAY, allowed, current, dedupe, field, is_intern, pitchable, place, row
D = TODAY.isoformat()
def F(body, title="Intern"): return facts(title, body, dt.date(2026, 12, 22))

class Facts(unittest.TestCase):
    def test_experience(self):
        self.assertEqual(F("<li>3-6 months of experience in social media management</li>")["exp"]["v"], 3)
        self.assertEqual(F("Experience: 0–1 year (Students / Recent Graduates)")["exp"]["v"], 0)
        self.assertEqual(F("2+ years of relevant work experience")["exp"]["v"], 24)
        self.assertTrue(F("1 year of experience is a plus")["exp"]["soft"])
        for t in ["We have 30 years of experience in testing", "A 6 month internship to gain hands-on experience", "Gain experience over a 3 month programme"]: self.assertNotIn("exp", F(t), t)
    def test_level(self):
        self.assertEqual(F("You have a postgraduate degree in Finance")["level"]["v"], "pg")
        self.assertNotIn("level", F("Pursuing a Bachelor's or Master's degree"))
        self.assertNotIn("level", F("Pursuing or recently completed Graduation/MBA in HR")); self.assertNotIn("level", F("Any Graduate/ Postgraduate can have a go"))
        self.assertEqual(F("Currently enrolled in a premier MBA program.\nGood with undergraduate teams")["level"]["v"], "pg")
        self.assertEqual(F("", "Research Intern (PhD), Storage")["level"]["v"], "phd")
    def test_nationality(self):
        self.assertIn("national", F("This program is designed to develop Saudi graduates"))
        self.assertIn("national", F("", "Internship Night - For Emirati Nationals"))
        self.assertNotIn("national", F("Upskilling for national LLMs across the UAE"))
    def test_other(self):
        self.assertEqual(F("graduation date between December 2027 and June 2028")["grad"]["v"], [2027, 2028])
        self.assertEqual(F("Duration: 3-6 months")["duration"]["v"], "3–6 months")
        self.assertEqual(F("", "Marketing Internship - Unpaid")["pay"]["v"], "unpaid")
        self.assertEqual(F("Stipend: INR 25,000 per month")["pay"]["v"], "paid")
        self.assertNotIn("visa", F("We work with Visa, Mastercard and others"))
        self.assertNotIn("visa", F("With executive and company sponsorship, these groups build networks")); self.assertIn("visa", F("Already hold a valid UAE residence visa"))
        self.assertIn("student", F("Currently pursuing a degree in HR"))

class Listing(unittest.TestCase):
    def test_intern(self):
        for t in ["HR Intern", "2027 Program Manager Intern", "Culinary - Apprentice", "Co-op/Apprentice (Non-Tech)"]: self.assertTrue(is_intern(t), t)
        for t in ["Internal Audit Lead", "International Sales", "Manager, Internship Program", "Campus Recruiter, Interns"]: self.assertFalse(is_intern(t), t)
    def test_place(self):
        self.assertEqual(place("Bangalore, India"), ("Bengaluru", "India"))
        for t in ["Indianapolis, Indiana", "Romania", "London"]: self.assertIsNone(place(t), t)
    def test_current(self):
        old = (TODAY - dt.timedelta(days=100)).isoformat()
        self.assertFalse(current("HR Intern", old)); self.assertTrue(current(f"{TODAY.year + 1} HR Intern", old)); self.assertFalse(current("Internship - Laundry - January 2020", D))
    def test_robots(self):
        self.assertFalse(allowed("User-agent: *\nDisallow: /Careers/", "/Careers/")); self.assertTrue(allowed("User-agent: *\nAllow: /Jobs/\nDisallow: /refreshFacet/", "/Jobs/"))
        self.assertTrue(allowed("User-agent: BadBot\nDisallow: /", "/x")); self.assertFalse(allowed("User-agent: *\nDisallow: /\nAllow: /a/", "/b/"))
    def test_pitch_gate(self):
        r = lambda t, b, w="Pune, India", d=D: pitchable(row("s", "X", t, w, "https://x/1", d, b))
        self.assertIn("Freshers", r("Marketing Associate", "Freshers are welcome to apply"))
        self.assertIsNone(r("Senior Analyst", "Freshers welcome")); self.assertIsNone(r("Engineer II", "Freshers welcome"))
        self.assertIsNone(r("Marketing Associate", "Join our team")); self.assertIsNone(r("Analyst", "Freshers welcome. 2+ years of experience needed"))
        self.assertIsNone(r("Marketing Associate", "Freshers welcome", "Dubai, UAE"))
    def test_row(self):
        self.assertIsNone(row("s", "X", "Intern", "Dubai", "javascript:1", D)); self.assertEqual(len(dedupe([row("s", "X", "HR Intern", "Dubai", f"https://x/{i}", D) for i in range(3)])), 1)
        self.assertEqual(field("HR Intern"), "People & HR"); self.assertEqual(field("SDE I Intern, Amazon University Talent Acquisition"), "Software")
        self.assertEqual(field("2027 Financial Analyst Intern"), "Finance")
        for t, f in {"Maintenance Engineering & Services Intern": "Core engineering & science", "Welding Engineer Intern": "Core engineering & science", "Market Research Internship": "Marketing", "Python Developer Internship": "Software", "Software Engineer Intern": "Software", "Database Reliability Engineer Intern": "Software", "AI Engineer Internship": "Data & AI", "Data Analyst Internship": "Data & AI", "Machine Learning Engineer Internship": "Data & AI", "CA Industrial Trainee": "Finance", "Sales Internship": "Sales", "Security Researcher - Intern": "Software"}.items(): self.assertEqual(field(t), f, t)
        self.assertEqual(field("Business Analyst Intern"), "Data & AI"); self.assertEqual(field("Data Center Technician - 2027 Internship"), "Core engineering & science")

class Sources(unittest.TestCase):
    def unstop(self, **k):
        job = {"title": "Sales Internship", "organisation": {"name": "Acme Pvt. Ltd."}, "seo_url": "https://unstop.com/internships/x", "approved_date": D + " 10:00:00", "details": "<p>Hi</p>", "locations": [{"city": "Salem", "country": "India"}],
               "jobDetail": {"paid_unpaid": "paid", "min_salary": 5000, "max_salary": 8000, "pay_in": "monthly", "type": "in_office"}, "filters": [{"type": "eligible", "name": "Undergraduate"}], "regnRequirements": {"eligibility": '{"sector":["students"],"studentPassoutYearsSelected":[2027,2028]}', "end_regn_dt": "2027-01-05T00:00:00+05:30"}}
        return R.unstop_row(job | k)
    def test_unstop(self):
        r = self.unstop(); self.assertEqual((r["c"], r["city"], r["n"], r["e"], r["x"]["pay"]["amt"], r["x"]["grad"]["v"]), ("Acme", "Salem", "India", "2027-01-05", "₹5,000–8,000 a month", [2027, 2028]))
        self.assertIsNone(self.unstop(locations=[{"city": "Paris", "country": "France"}])); self.assertIsNone(self.unstop(regnRequirements={"eligibility": '{"sector":["corporates"]}'}))
    def test_employer_post_beats_copy(self):
        mine = R.row("", "Acme", "Intern - Sales", "Pune, India", "https://a.co/1", D); copy = self.unstop(title="Sales Internship")
        self.assertEqual([r["u"] for r in dedupe([copy, mine])], ["https://a.co/1"]); self.assertEqual(len(dedupe([copy, self.unstop(title="Design Internship", seo_url="https://unstop.com/2")])), 2)
    def test_commission(self):
        for t in ["Compensation is commission-only, with 8% on each deal", "This internship has no fixed stipend; interns earn commission of 10%", "Ambassadors earn a 15% commission; there is no fixed stipend"]: self.assertEqual(F(t)["pay"]["v"], "commission", t)
        self.assertNotEqual(F("Monthly stipend of ₹5,000 plus 5% commission").get("pay", {}).get("v"), "commission"); self.assertNotIn("pay", F("We run a commission-free ordering platform"))

class Coverage(unittest.TestCase):
    def test_score(self):
        import coverage_check as V
        ours = [{"c": "Ketto Online Ventures", "t": "Product Intern"}]
        self.assertEqual([x[2] for x in V.score([("Ketto Online Ventures Pvt Ltd", "Intern - Product"), ("Ketto Online Ventures", "Design Intern"), ("Acme", "Intern")], ours)], ["found", "employer known, post missing", "employer unknown"])
        lo, hi = V.interval(50, 100); self.assertAlmostEqual(lo, .40, 1); self.assertAlmostEqual(hi, .60, 1)
    def test_site_posting(self):
        page = '<script type="application/ld+json">{"@type":"JobPosting","title":"Summer Intern","datePosted":"2026-12-01","description":"x","jobLocation":{"address":{"addressLocality":"Pune","addressCountry":"India"}}}</script>'
        self.assertEqual(R.posting(page, "https://a.co/job/1", "A")["city"], "Pune"); self.assertIsNone(R.posting(page.replace("India", "France").replace("Pune", "Paris"), "https://a.co/job/1", "A"))
    def test_pitch_needs_a_welcome(self):
        p = lambda t, b: pitchable(R.row("", "A", t, "Pune, India", "https://a.co/1", D, b))
        self.assertTrue(p("Sales Associate", "Freshers are welcome to apply")); self.assertFalse(p("Sales Associate", "Experience: 0-2 years")); self.assertFalse(p("Executive", "Our leaders joined as freshers and students")); self.assertFalse(p("Staff Nurse", "Freshers welcome"))
    def test_work(self):
        post = "<p>About us</p><p>managing assets in excess of USD 1 billion</p><h3>Key Responsibilities:</h3><ul><li>Build weekly sales reports in Excel.</li><li>Clean customer data and fix errors</li></ul><h3>Requirements</h3><li>Working knowledge of SQL databases</li><h3>Benefits</h3><p>Support your growth with a certificate</p>"
        self.assertEqual(work(post), ["Build weekly sales reports in Excel", "Clean customer data and fix errors"]); self.assertEqual(work("<p>Great company culture.</p>"), [])
        self.assertTrue(all(len(l) <= 112 for l in work("<p>Responsibilities</p><p>Develop " + "very long words " * 20 + "</p>")))
    def test_returnship(self): self.assertFalse(is_intern("PMO Intern (Returnship Program)"))

if __name__ == "__main__": unittest.main()
