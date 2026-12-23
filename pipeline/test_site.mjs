import assert from "node:assert"; import test from "node:test";
import { flags } from "../site/scam.js"; import { fit } from "../site/fit.js"; import { TASKS, parse, pickNumber } from "../site/prompts.js"; import { candidates, hasSkill } from "../site/match.js"; import { onRequestPost } from "../functions/api/ai.js";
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
