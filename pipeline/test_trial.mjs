import assert from "node:assert"; import test from "node:test";
import { fakeD1 } from "./d1_stub.mjs"; import { onRequestGet, onRequestPost } from "../functions/api/trial.js"; import { readPost, todayInIndia, web } from "../site/trial.js"; import { fit } from "../site/fit.js"; import { candidates } from "../site/match.js";
const store = new Map(); globalThis.caches = { default: { match: async k => store.get(k.url)?.clone(), put: async (k, v) => void store.set(k.url, v) } };
const soon = new Date(Date.now() + 10 * 864e5).toISOString().slice(0, 10), KEY = "test-only-key-1234";
const JOB = { company: "Asha Foods", website: "ashafoods.example.com", title: "Marketing Intern", field: "Marketing", city: "Pune", remote: false, stipend: "8000", months: "3", openings: "2", closes: soon, work: "- Plan weekly Instagram posts\n- Write product descriptions", who: "Any bachelor's student", skills: "Canva, Writing", contact: "Ravi Test", email: "ravi@ashafoods.example.com", nofee: true };
const ME = { name: "Test Student", email: "student@example.com", phone: "98765 43210", course: "BBA, Test College", grad: "2028", link: "", note: "I run my college club's Instagram page and would like to help.", agree: true };
const setup = (extra = {}) => { store.clear(); const env = { DB: fakeD1(), ADMIN_KEY: KEY, ...extra };
  const send = async (act, data = {}, { key, origin = "https://d.test", ip = "1" } = {}) => { const r = await onRequestPost({ env, request: new Request("https://d.test/api/trial", { method: "POST", headers: { Origin: origin, "CF-Connecting-IP": ip, ...(key ? { "X-Admin-Key": key } : {}) }, body: JSON.stringify({ act, data }) }) }); return { status: r.status, ...await r.json() }; };
  return { env, send, live: async () => (await (await onRequestGet({ env })).json()).posts }; };
test("full journey: post, approve, apply, introduce, withdraw", async () => {
  const t = setup(); assert.equal((await t.send("post", JOB)).ok, true); assert.deepEqual(await t.live(), []);                 // hidden until approved
  assert.equal((await t.send("apply", { ...ME, post: "dw1" })).status, 404);
  let all = await t.send("list", {}, { key: KEY }); assert.equal(all.posts[0].status, "pending"); assert.deepEqual(all.posts[0].warnings, []);
  assert.ok((await t.send("set-post", { id: 1, status: "live" }, { key: KEY })).ok); const posts = await t.live(); assert.equal(posts[0].id, "dw1");
  assert.ok(!/ravi|Ravi/.test(JSON.stringify(posts)), "the contact must stay private"); assert.equal(posts[0].x.pay.amt, "₹8,000 a month"); assert.deepEqual(posts[0].x.work, ["Plan weekly Instagram posts", "Write product descriptions"]);
  assert.equal(fit(posts[0], { level: "ug" }).v, "open"); assert.equal(candidates(posts, { field: "Marketing" }, { today: todayInIndia() }).length, 1);
  const a = await t.send("apply", { ...ME, post: "dw1" }); assert.ok(a.token.length > 30); assert.equal((await t.send("apply", { ...ME, post: "dw1" })).status, 409);
  all = await t.send("list", {}, { key: KEY }); assert.equal(all.people[0].phone, "+919876543210"); assert.ok(!("token" in all.people[0]));
  await t.send("set-person", { id: 1, status: "introduced" }, { key: KEY }); assert.equal((await t.send("list", {}, { key: KEY })).people[0].status, "introduced");
  await t.send("withdraw", { token: "wrong" }); assert.equal((await t.send("list", {}, { key: KEY })).people.length, 1); await t.send("withdraw", { token: a.token }); assert.equal((await t.send("list", {}, { key: KEY })).people.length, 0);
  await t.send("apply", { ...ME, post: "dw1" }); await t.send("delete-post", { id: 1 }, { key: KEY }); all = await t.send("list", {}, { key: KEY }); assert.equal(all.posts.length + all.people.length, 0);
});
test("only the owner can see or change applicants", async () => {
  const t = setup(); await t.send("post", JOB);
  for (const act of ["list", "set-post", "set-person", "delete-person", "delete-post"]) { assert.equal((await t.send(act, { id: 1, status: "live" }, { ip: act })).status, 401); assert.equal((await t.send(act, { id: 1, status: "live" }, { ip: act, key: KEY + "x" })).status, 401); }
  assert.deepEqual(await t.live(), []); assert.equal((await t.send("list", {}, { key: KEY, origin: "https://evil.test" })).status, 403);
  for (let i = 0; i < 10; i++) await t.send("list", {}, { key: "guess", ip: "bad" }); assert.equal((await t.send("list", {}, { key: KEY, ip: "bad" })).status, 429);
  assert.equal((await setup({ ADMIN_KEY: undefined }).send("list", {}, { key: "" })).status, 503); assert.equal((await setup({ ADMIN_KEY: "short" }).send("list", {}, { key: "short" })).status, 503);
  assert.equal((await setup({ DB: undefined }).send("post", JOB)).status, 503); assert.deepEqual(await setup({ DB: undefined }).live(), []);
});
test("bad or hostile input", async () => {
  const t = setup(), today = todayInIndia(), bad = o => readPost({ ...JOB, ...o }, today).error;
  assert.equal(bad({}), undefined); for (const o of [{ company: "" }, { website: "javascript:alert(1)" }, { website: "nope" }, { field: "Any" }, { city: "" }, { stipend: "" }, { stipend: "-1" }, { months: "13" }, { closes: today }, { closes: "2099-01-01" }, { work: "Things" }, { email: "x" }, { nofee: "true" }]) assert.ok(bad(o), JSON.stringify(o));
  assert.equal(web("http://a.co/x"), "https://a.co/x"); assert.equal(web("https://u:p@a.co"), "");
  await t.send("post", { ...JOB, title: "'); DROP TABLE posts;--", company: "<img src=x onerror=alert(1)>" }); assert.equal((await t.send("list", {}, { key: KEY })).posts[0].title, "'); DROP TABLE posts;--");
  await t.send("set-post", { id: 1, status: "live" }, { key: KEY }); for (const o of [{ agree: false }, { email: "a b@c" }, { phone: "12" }, { link: "javascript:x" }, { note: "hi" }, { name: "" }]) assert.equal((await t.send("apply", { ...ME, ...o, post: "dw1" })).status, 400, JSON.stringify(o));
  assert.equal((await t.send("post", { ...JOB, fax: "1" })).ok, true); assert.equal((await t.send("list", {}, { key: KEY })).posts.length, 1);
  assert.equal((await t.send("set-post", { id: 1, status: "x" }, { key: KEY })).status, 400);
  const u = setup(); await u.send("post", { ...JOB, email: "asha@gmail.com", stipend: "0", work: "Hit sales targets for commission\nCollect a registration fee from users" }); assert.ok((await u.send("list", {}, { key: KEY })).posts[0].warnings.length >= 4);
});
test("old applicants are deleted, and closed posts disappear", async () => {
  const t = setup(); await t.send("post", JOB); await t.send("set-post", { id: 1, status: "live" }, { key: KEY }); await t.send("apply", { ...ME, post: "dw1" });
  t.env.DB.raw.exec("UPDATE applicants SET created = '2020-01-01T00:00:00.000Z'"); store.clear(); await t.live(); assert.equal(t.env.DB.raw.prepare("SELECT COUNT(*) n FROM applicants").get().n, 0);
  t.env.DB.raw.exec("UPDATE posts SET closes = '2020-01-01'"); assert.deepEqual(await t.live(), []); store.clear(); await t.live(); assert.equal(t.env.DB.raw.prepare("SELECT COUNT(*) n FROM posts").get().n, 0);
});
