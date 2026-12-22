import assert from "node:assert"; import test from "node:test";
import { flags } from "../site/scam.js"; import { fit } from "../site/fit.js"; import { TASKS, parse } from "../site/prompts.js"; import { onRequestPost } from "../functions/api/ai.js";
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
const call = (body, { origin = "https://d.test", ip = "1", run = async () => ({ response: '{"ok":true}' }) } = {}) =>
  onRequestPost({ request: new Request("https://d.test/api/ai", { method: "POST", headers: { Origin: origin, "CF-Connecting-IP": ip }, body: typeof body === "string" ? body : JSON.stringify(body) }), env: { AI: { run } } });
const good = { task: "scam", data: { offer: "hi" } };
test("server function", async () => {
  assert.deepEqual(await (await call(good)).json(), { ok: true });
  assert.equal((await call(good, { origin: "https://evil.test" })).status, 403);
  for (const b of ["{", "null", { task: "constructor", data: {} }, { task: "scam" }]) assert.equal((await call(b)).status, 400);
  assert.equal((await call("x".repeat(20001))).status, 413);
  const err = console.error; console.error = () => {}; assert.equal((await call(good, { run: async () => { throw new Error("quota"); } })).status, 503); console.error = err;
  let last; for (let i = 0; i < 21; i++) last = await call(good, { ip: "9" }); assert.equal(last.status, 429);
});
