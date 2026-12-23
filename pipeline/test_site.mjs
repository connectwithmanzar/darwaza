import assert from "node:assert"; import test from "node:test";
import { flags } from "../site/scam.js"; import { fit } from "../site/fit.js"; import { TASKS, parse, pickNumber } from "../site/prompts.js"; import { candidates, hasSkill } from "../site/match.js"; import { doubts, honestWhy, ownWhy, pickRequest, readPicks, taste, usefulWhy } from "../site/brain.js"; import { STUDENTS } from "../site/students.js"; import fs from "node:fs"; import { onRequestPost } from "../functions/api/ai.js";
test("scam rules", () => {
  assert.ok(flags("Congratulations! Pay a refundable security deposit of Rs 2000 by UPI within 24 hours. hr.google@gmail.com").length >= 4);
  assert.ok(flags("Come to Dubai on a visit visa, we will convert it").length);
  assert.deepEqual(flags("Thank you for applying. Your interview is on Monday at our Mumbai office. The stipend is INR 25,000 a month."), []);
});
test("prompts mark unadvertised roles and cap input", () => {
  assert.match(TASKS.kit({ pitch: true, role: "Analyst" }), /Internship: NOT ADVERTISED/);
  assert.match(TASKS.kit({ role: "HR Intern" }), /Do not mention any sample/); assert.match(TASKS.kit({ role: "HR Intern", proof: "https://x.dev" }), /first two sentences/);
  assert.ok(TASKS.scam({ offer: "x".repeat(99999) }).length < 7000);
  assert.deepEqual(parse('```json\n{"a":1}\n```'), { a: 1 }); assert.throws(() => parse("sorry"));
});
const F = (n, x, me) => fit({ n, x }, me);
test("verdict", () => {
  const student = { v: true, q: "Currently pursuing a degree" }, ug = { level: "ug", exp: "0", home: "india", grad: "2028" };
  assert.equal(F("India", { student }, ug).v, "open"); assert.equal(F("India", {}, ug).v, "ask"); assert.equal(F("India", { student }, {}).v, "open");
  assert.equal(F("UAE", { student }, ug).v, "ask"); assert.equal(F("UAE", { student }, { ...ug, home: "gulf" }).v, "open");
  assert.equal(F("India", { student, exp: { v: 3, q: "3-6 months" } }, ug).v, "no"); assert.equal(F("India", { student, exp: { v: 3, q: "" } }, { ...ug, exp: "3" }).v, "open");
  assert.equal(F("India", { student, exp: { v: 12, soft: true } }, ug).v, "ask");
  assert.equal(F("India", { level: { v: "pg" } }, ug).v, "no"); assert.equal(F("India", { level: { v: "phd" } }, { level: "pg" }).v, "no");
  assert.equal(F("Saudi Arabia", { student, national: { v: true } }, { ...ug, home: "gulf" }).v, "no");
  assert.equal(F("India", { grad: { v: [2027, 2027] } }, ug).v, "no"); assert.equal(F("India", { grad: { v: [2027, 2099] } }, ug).v, "open");
});
test("final-year posts", () => {
  const post = q => ({ n: "India", t: "Intern", x: { student: { v: true, q } } }), at = new Date(2026, 11, 22), v = (q, grad) => fit(post(q), { grad }, at).v;
  assert.equal(v("Final-year students (B.Tech)", "2027"), "open"); assert.equal(v("Final-year students (B.Tech)", "2028"), "no"); assert.equal(v("Final-year students", ""), "open");
  assert.equal(v("final year or pre-final year preferred", "2028"), "open"); assert.equal(v("final year or pre-final year preferred", "2029"), "ask");
  assert.equal(v("Penultimate or final-year students", "2028"), "open"); assert.equal(v("Currently pursuing a degree", "2029"), "open");
});
test("pay warnings", () => {
  const v = (x, t = "Intern") => fit({ n: "India", t, x: { fresher: { v: true }, ...x } }, {});
  assert.equal(v({}).v, "open"); assert.equal(v({ pay: { v: "commission" } }).v, "ask"); assert.match(v({ pay: { v: "paid", not: "first month is unpaid" } }).why[0].t, /unpaid/); assert.equal(v({ promo: true }).v, "ask");
});
const store = new Map(); globalThis.caches = { default: { match: async k => store.get(k.url)?.clone(), put: async (k, v) => void store.set(k.url, v) } };
const call = (body, { origin = "https://d.test", ip = "1", run = async () => ({ response: GOOD }) } = {}) =>
  onRequestPost({ request: new Request("https://d.test/api/ai", { method: "POST", headers: { Origin: origin, "CF-Connecting-IP": ip }, body: typeof body === "string" ? body : JSON.stringify(body) }), env: { AI: { run } } });
const GOOD = '{"verdict":"Be careful","reasons":["x"],"reply":"y"}';
const good = { task: "scam", data: { offer: "hi" } };
test("server function", async () => {
  assert.deepEqual(await (await call(good)).json(), JSON.parse(GOOD));
  assert.equal((await call(good, { origin: "https://evil.test" })).status, 403);
  for (const b of ["{", "null", { task: "constructor", data: {} }, { task: "scam" }]) assert.equal((await call(b)).status, 400);
  assert.equal((await call("x".repeat(20001))).status, 413);
  const err = console.error; console.error = () => {}; assert.equal((await call(good, { run: async () => { throw new Error("quota"); } })).status, 503); console.error = err;
  let last; for (let i = 0; i < 41; i++) last = await call(good, { ip: "9" }); assert.equal(last.status, 429);
});

test("messy AI replies", async () => {
  const order = []; await call({ task: "picks", data: {} }, { ip: "o", run: async m => { order.push(m); return { response: '{"picks":[{"id":"o1","why":"x"}]}' }; } }); assert.match(order[0], /70b/); assert.equal(order.length, 1);
  let n = 0; const fell = await call({ task: "picks", data: {} }, { ip: "f", run: async () => { if (!n++) throw new Error("JSON Mode couldn't be met"); return { response: '{"picks":[{"id":"o1","why":"x"}]}' }; } }); assert.equal(fell.headers.get("X-AI-Missed"), "json"); assert.match(fell.headers.get("X-AI-Model"), /8b/);
  const live = '{\n  "picks": [\n    {\n      "id": "o1",\n      "why": "You know \\"SQL\\", they use it."\n    },\n    {\n      "id": "option o12",\n      "why": "Open to beginners."\n    ]\n}';
  assert.throws(() => JSON.parse(live)); assert.deepEqual(parse(live).picks.map(p => [pickNumber(p.id), p.why]), [[1, 'You know "SQL", they use it.'], [12, "Open to beginners."]]);
  assert.equal(parse('{"message":"Hi,\n\nI am Asha","a":[1,],}').message, "Hi,\n\nI am Asha"); assert.equal(pickNumber("none"), -1);
  const err = console.error, logs = []; console.error = (...a) => logs.push(a.join(" "));
  const used = [], run = replies => async m => { used.push(m); return { response: replies[used.length - 1] }; }, picks = { task: "picks", data: {} };
  assert.equal((await (await call(picks, { ip: "a", run: run([live]) })).json()).picks.length, 2); assert.equal(used.length, 1); used.length = 0;
  assert.equal((await (await call(good, { ip: "b", run: run(["secret sorry", JSON.parse(GOOD)]) })).json()).verdict, "Be careful"); assert.equal(used.length, 2); used.length = 0;
  assert.equal((await call(good, { ip: "c", run: run(["no", '{"verdict":1}']) })).status, 503); assert.ok(!logs.join().includes("secret")); console.error = err;
});

test("which internships the AI may choose from", () => {
  assert.ok(!hasSkill("Trainee, Email", "ai")); assert.ok(hasSkill("AI Intern", "ai")); assert.ok(hasSkill("Dev, C++", "c++")); assert.ok(!hasSkill("Dev, C++", "c")); assert.ok(hasSkill("R, SQL", "r"));
  const today = "2026-12-22", P = (id, o = {}) => ({ id, c: "Co" + id, t: "Intern", n: "India", f: "Software", d: "2026-12-20", e: "2027-01-10", ...o, x: { student: { v: true, q: "students" }, ...o.x } });
  const run = (list, me = {}, more = {}) => candidates(list, { field: "Software", ...me }, { today, ...more }).map(r => r.id), five = [1, 2, 3, 4, 5].map(i => P("p" + i));
  assert.deepEqual(run([...five, P("late", { e: today }), P("old", { e: "", d: "2026-10-01" }), P("promo", { x: { promo: true } }), P("comm", { x: { pay: { v: "commission" } } }), P("free", { x: { pay: { v: "unpaid" } } }), P("phd", { x: { level: { v: "phd" } } })]).sort(), ["p1", "p2", "p3", "p4", "p5"]);
  assert.deepEqual(run([P("a"), P("free", { x: { pay: { v: "unpaid" } } })]).length, 2);           // unpaid only when little else is left
  assert.equal(run([...five, P("b", { c: "Cop1" })]).length, 5); assert.equal(run([P("a", { c: "Same" }), P("b", { c: "Same", e: "", d: "2026-09-01" }), P("late", { e: today })]).length, 2);
  assert.ok(!run(five, {}, { skip: new Set(["p1", "p2"]) }).some(id => ["p1", "p2"].includes(id)));
  assert.equal(run([...five, P("sql", { x: { skills: ["SQL"] } })], { skills: "SQL" })[0], "sql");
  const ar = [...five, P("ar", { x: { skills: ["Arabic"], pay: { v: "paid" } } })]; assert.equal(run(ar).at(-1), "ar"); assert.equal(run(ar, { skills: "Arabic" })[0], "ar");
  const many = Array.from({ length: 40 }, (_, i) => P("i" + i)), gulf = Array.from({ length: 12 }, (_, i) => P("g" + i, { n: "UAE" }));
  assert.equal(run([...many, ...gulf]).filter(id => id[0] === "g").length, 4); assert.equal(run([...many, ...gulf]).length, 12); assert.equal(run([many[0], ...gulf]).length, 12); assert.equal(run(many).length, 12);
  assert.equal(run(Array.from({ length: 9 }, (_, i) => P("x" + i)), { field: "Any field" }).length, 5);
  assert.deepEqual(run([P("a", { n: "Saudi Arabia", t: "IT Trainee (CO-OP)" })]), []); assert.equal(run([...five, P("h1", { c: "Honeywell" }), P("h2", { c: "Honeywell Technologies" })]).length, 6);
});

const ROLE = { id: "a", t: "Data Analyst Intern", c: "Acme", n: "India", city: "Pune", f: "Data & AI", d: "2026-12-20", x: { work: ["Build weekly sales reports in Excel", "Clean customer data"], skills: ["SQL", "Excel"], student: { v: true, q: "Students welcome" }, pay: { v: "paid", amt: "₹15,000 a month" } } };
test("AI reasons must be backed by facts", () => {
  const me = { field: "Data & AI", skills: "SQL", course: "BSc statistics", exp: "0" }, extra = "₹15,000 a month", ok = (w, m = me) => honestWhy(w, m, ROLE, extra);
  for (const w of ["You know SQL, and this role builds weekly sales reports.", "You study statistics and the intern cleans customer data.", "The role uses Excel and pays ₹15,000 a month.", "You can excel here because you study statistics.", "As a statistics student, you can clean customer data.", "As a beginner, you can apply."]) assert.ok(ok(w), w);
  for (const w of ["Your Python skills fit this role.", "You know Excel, which the role needs.", "Your experience in analytics suits this.", "It pays ₹40,000 a month.", "Option o3 is best.", "", "You study commerce and this role cleans data.", "As a marketing student, you suit this role."]) assert.ok(!ok(w), w);
  assert.ok(!ok("Your statistics background fits.", { field: "Data & AI" })); assert.ok(ok("Your machine learning skills could help with customer data.", { skills: "ML" }));
  assert.match(ownWhy(ROLE, me), /mentions SQL, which you listed/); assert.match(ownWhy(ROLE, {}), /“Build weekly sales reports in Excel”/);
  const req = pickRequest([ROLE], me), got = readPicks({ picks: [{ id: "o0", why: "Your Python skills fit." }, { id: "o0", why: "again" }, { id: "o9", why: "no such post" }, {}] }, [ROLE], me, req);
  assert.equal(got.length, 1); assert.ok(got[0].own && !/Python/.test(got[0].why)); assert.match(TASKS.picks(req), /Build weekly sales reports/); assert.ok(!TASKS.picks(pickRequest([ROLE], { name: "Asha Rao" })).includes("Asha"));
});
test("messages are checked for things the student never said", () => {
  const me = { name: "Asha", course: "BSc statistics, 2nd year", skills: "SQL", grad: "2028", exp: "0" }, d = (m, p = "") => doubts(m, me, ROLE, p);
  assert.deepEqual(d("Hello, I'm Asha, a 2nd year statistics student graduating in 2028. I use SQL. Could I help build weekly sales reports?"), []);
  assert.equal(d("I know Tableau and improved sales by 35%.").length, 2); assert.match(d("I have 2 years of analytics experience.").join(), /experience/); assert.match(d("Thanks, [Your name]").join(), /blank/);
  assert.match(d("See my work.", "https://a.dev/x cricket dashboard").join(), /left out the link/); assert.deepEqual(d("See https://a.dev/x, my cricket dashboard.", "https://a.dev/x cricket dashboard"), []); assert.match(d("Mail me at a@b.com").join(), /email/);
});
test("learns from what the student turned down", () => {
  const R = (id, t, o = {}) => ({ ...ROLE, id, t, c: "C" + id, ...o }), list = [R("1", "Video Editing Intern"), R("2", "Graphic Design Intern"), R("3", "Video Producer Intern"), R("4", "UX Design Intern", { city: "Surat" })];
  const go = nope => candidates(list, { field: "Any field" }, { today: "2026-12-22", max: 4, taste: taste(nope) }).map(r => r.id), no = (r, why) => ({ id: r.id, t: r.t, c: r.c, city: r.city, n: r.n, why });
  assert.equal(go([no(list[0], "work")]).at(-1), "3"); assert.ok(!go([no(list[0], "work")]).includes("1")); assert.equal(go([no({ ...list[3], id: "z", c: "Z" }, "place")]).at(-1), "4"); assert.ok(!go([{ ...no(list[1], "company"), id: "z" }]).includes("2"));
  assert.equal(taste([], [list[0]])(list[2]) > 0, true); assert.equal(taste()(list[0]), 0);
});
test("made-up students get a sensible shortlist from the live list", () => {
  const d = JSON.parse(fs.readFileSync(new URL("../site/jobs.json", import.meta.url))), today = d.updated.slice(0, 10);
  for (const s of STUDENTS) {
    const near = r => s.me.where === "India" ? r.n === "India" : s.me.where === "Anywhere in the Gulf" ? r.n !== "India" : true;
    const list = candidates(d.internships.filter(r => r.f === s.me.field && near(r)), s.me, { today, taste: taste(s.nope) }), wrong = list.filter(r => s.avoid.test(r.t));
    assert.ok(list.length >= 5, s.say); assert.ok(wrong.length <= 2, `${s.say}: ${wrong.map(r => r.t)}`); assert.ok(list.every(r => fit(r, s.me).v !== "no"));
    assert.ok(JSON.stringify({ task: "picks", data: pickRequest(list, { ...s.me, about: "x".repeat(9000) }, s.nope) }).length < 19000);
    if (process.env.SHOW) console.log("\n" + s.say + "\n" + list.map(r => `  ${r.t.slice(0, 60)} | ${r.n} | ${(r.x.work || ["-"])[0].slice(0, 80)}`).join("\n"));
  }
});

test("AI reasons must help, not just be true (from a real run on 23 December 2026)", () => {
  const R = (t, c, city, n, x) => ({ ...ROLE, t, c, city, n, x }), py = R("Python Development Internship", "IntelleQAcademy", "", "India", { work: ["Assist in the development and maintenance of Python-based applications"], skills: ["Python"] });
  const weld = R("Welding Engineer Intern", "FMC Technologies", "Dammam", "Saudi Arabia", { work: ["Develops and ensures implementation of Manufacturing activities on a given project"] }), gd = R("Graphic Design Internship", "SlashWell", "", "India", { work: ["Create social media posts, flyers and banners"], skills: ["Figma"] });
  const wea = R("Weatherford UAE 2027 Winter Engineering Operations Internship Program", "Weatherford", "Abu Dhabi", "UAE", { work: ["Contribute to real-world projects that drive safe, efficient, and sustainable energy"] });
  for (const [w, r] of [["you know Python", py], ["You want to work in core engineering & science, but this role is in a different field.", weld], ["You want to work in the Gulf, and this internship is in Abu Dhabi, UAE.", wea], ["You can apply for this paid Graphic Design Internship at SlashWell in India.", gd]]) assert.ok(!usefulWhy(w, r), w);
  for (const [w, r] of [["You'd help build and maintain Python applications, which uses the Python you already have.", py], ["You'd make social media posts, flyers and banners, a good use of your Canva skills.", gd], ["You'd work on manufacturing tasks for a live project, close to your mechanical course.", weld]]) assert.ok(usefulWhy(w, r), w);
  const pay = amt => ({ ...ROLE, id: amt, c: amt, x: { ...ROLE.x, pay: { v: "paid", amt } } }), ids = candidates([pay("₹1,000–2,000 a month"), pay("₹10,000–15,000 a month")], { field: "Data & AI" }, { today: "2026-12-22" }).map(r => r.id); assert.match(ids[0], /15,000/);
});

test("skills AI says you already have must be yours (second real run)", () => {
  const ok = (w, me) => honestWhy(w, me, { ...ROLE, x: { ...ROLE.x, work: ["Generate client interest, develop manufacturing activities, design social posts, use React"] } });
  assert.ok(!ok("You'd generate prospective client interest, which uses the finance skills you already have.", { field: "Finance" }));
  assert.ok(!ok("You'd analyse data, which uses the Excel you already have.", { skills: "SQL" })); assert.ok(!ok("You'd analyse data, which uses the SQL and Excel you already have.", { skills: "SQL" }));
  for (const [w, me] of [["You'd develop manufacturing activities, which uses the mechanical skills you already have.", { course: "B.E. mechanical" }], ["You'd create posts, which uses the Figma and Canva you already have.", { skills: "Figma, Canva" }], ["You'd work on frontend activities, which uses the React and Python you already have.", { skills: "Python, React" }], ["You'd learn invoice entry and approvals.", {}]]) assert.ok(ok(w, me), w);
});
test("chartered accountancy training", () => {
  const v = (t, q, me = {}) => fit({ n: "India", t, x: { student: { v: true, q } } }, me).v, hsbc = "Cleared CA Intermediate (both groups) and currently pursuing final CA";
  assert.equal(v("CA Industrial Trainee (12 Months)", hsbc, { course: "BCom" }), "no"); assert.equal(v("CA Industrial Trainee (12 Months)", hsbc, { course: "CA Inter" }), "open"); assert.equal(v("Article Trainee - Valuations", "Students"), "no");
  assert.equal(v("Industrial Trainee - Valuation", "Students"), "ask"); assert.equal(v("Finance Intern", "B.Com, M.Com, CA Inter, or related commerce background"), "open"); assert.equal(v("Trainee / Assistant | CMA Inter / Articleship / Fresher", "Students"), "open"); assert.equal(v("Apprentice, California (CA) office", "Students"), "open");
});
