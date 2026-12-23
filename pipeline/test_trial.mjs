import assert from "node:assert"; import test from "node:test";
import { fakeD1 } from "./d1_stub.mjs"; import { onRequestGet, onRequestPost } from "../functions/api/trial.js"; import { onRequestPost as aiPost } from "../functions/api/ai.js"; import { CV_TEXT, PACKS, readPost, readStudent, splitCourse, suits, todayInIndia, web } from "../site/trial.js"; import { fit } from "../site/fit.js"; import { candidates } from "../site/match.js";
const store = new Map(); globalThis.caches = { default: { match: async k => store.get(k.url)?.clone(), put: async (k, v) => void store.set(k.url, v) } };
const soon = new Date(Date.now() + 10 * 864e5).toISOString().slice(0, 10), KEY = "test-only-key-1234";
const JOB = { company: "Asha Foods", website: "ashafoods.example.com", title: "Marketing Intern", field: "Marketing", city: "Pune", remote: false, stipend: "8000", months: "3", openings: "2", closes: soon, work: "- Plan weekly Instagram posts\n- Write product descriptions", who: "Any bachelor's student", skills: "Canva, Writing", contact: "Ravi Test", email: "ravi@ashafoods.example.com", nofee: true };
const ME = { name: "Test Student", email: "student@example.com", phone: "98765 43210", city: "Pune", country: "India", college: "Test College", course: "BBA", grad: "2028", link: "", note: "I run my college club's Instagram page and would like to help.", agree: true };
const JOIN = { ...ME, email: "joiner@example.com", field: "Marketing", place: "city", skills: "Canva" };
const setup = (extra = {}) => { store.clear(); const env = { DB: fakeD1(), ADMIN_KEY: KEY, ...extra };
  const send = async (act, data = {}, { key, origin = "https://d.test", ip = "1" } = {}) => { const r = await onRequestPost({ env, request: new Request("https://d.test/api/trial", { method: "POST", headers: { Origin: origin, "CF-Connecting-IP": ip, ...(key ? { "X-Admin-Key": key } : {}) }, body: JSON.stringify({ act, data }) }) }); return { status: r.status, ...await r.json() }; };
  const apply = async (email = ME.email, over = {}) => { const j = await send("join", { ...JOIN, email }); if (j.token) known[email] = j.token; return send("apply", { token: known[email], post: "dw1", note: ME.note, agree: true, ...over }); }, known = {};
  const cv = async (token, body) => { const r = await onRequestPost({ env, request: new Request("https://d.test/api/trial?cv", { method: "POST", headers: { Origin: "https://d.test", "X-Token": token, "Content-Length": String(body.length) }, body }) }); return { status: r.status, ...await r.json() }; };
  return { env, send, apply, known, cv, live: async () => (await (await onRequestGet({ env })).json()).posts }; };
test("full journey: post, approve, apply, introduce, withdraw", async () => {
  const t = setup(); assert.equal((await t.send("post", JOB)).ok, true); assert.deepEqual(await t.live(), []);                 // hidden until approved
  assert.equal((await t.apply()).status, 404); assert.equal((await t.send("apply", { ...ME, post: "dw1" })).status, 401); assert.equal((await t.send("apply", { ...ME, post: "dw1", token: "guess" })).join, true);
  let all = await t.send("list", {}, { key: KEY }); assert.equal(all.posts[0].status, "pending"); assert.deepEqual(all.posts[0].warnings, []);
  assert.ok((await t.send("set-post", { id: 1, status: "live" }, { key: KEY })).ok); const posts = await t.live(); assert.equal(posts[0].id, "dw1");
  assert.ok(!/ravi|Ravi/.test(JSON.stringify(posts)), "the contact must stay private"); assert.equal(posts[0].x.pay.amt, "₹8,000 a month"); assert.deepEqual(posts[0].x.work, ["Plan weekly Instagram posts", "Write product descriptions"]);
  assert.equal(fit(posts[0], { level: "ug" }).v, "open"); assert.equal(candidates(posts, { field: "Marketing" }, { today: todayInIndia() }).length, 1);
  const a = await t.apply(ME.email, { name: "Someone Else", email: "forged@example.com" }); assert.ok(a.token.length > 30); assert.equal((await t.apply()).status, 409);
  all = await t.send("list", {}, { key: KEY }); assert.equal(all.people[0].phone, "+919876543210"); assert.equal(all.people[0].name, ME.name); assert.equal(all.people[0].email, ME.email); assert.ok(!("token" in all.people[0]));
  await t.send("set-person", { id: 1, status: "introduced" }, { key: KEY }); assert.equal((await t.send("list", {}, { key: KEY })).people[0].status, "introduced");
  await t.send("withdraw", { token: "wrong" }); assert.equal((await t.send("list", {}, { key: KEY })).people.length, 1); await t.send("withdraw", { token: a.token }); assert.equal((await t.send("list", {}, { key: KEY })).people.length, 0);
  await t.apply(); await t.send("delete-post", { id: 1 }, { key: KEY }); all = await t.send("list", {}, { key: KEY }); assert.equal(all.posts.length + all.people.length, 0);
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
  await t.send("set-post", { id: 1, status: "live" }, { key: KEY }); for (const o of [{ agree: false }, { note: "hi" }]) assert.equal((await t.apply(ME.email, o)).status, 400);
  for (const o of [{ email: "a b@c" }, { phone: "12" }, { link: "javascript:x" }, { name: "" }, { city: "" }, { country: "" }, { course: "" }, { github: "https://evil.example.com/me" }, { linkedin: "https://github.com/me" }]) assert.ok(readStudent({ ...JOIN, ...o }).error, JSON.stringify(o));
  assert.equal((await t.send("post", { ...JOB, fax: "1" })).ok, true); assert.equal((await t.send("list", {}, { key: KEY })).posts.length, 1);
  assert.equal((await t.send("set-post", { id: 1, status: "x" }, { key: KEY })).status, 400);
  const u = setup(); await u.send("post", { ...JOB, email: "asha@gmail.com", stipend: "0", work: "Hit sales targets for commission\nCollect a registration fee from users" }); assert.ok((await u.send("list", {}, { key: KEY })).posts[0].warnings.length >= 4);
});
test("old applicants are deleted, and closed posts disappear", async () => {
  const t = setup(); await t.send("post", JOB); await t.send("set-post", { id: 1, status: "live" }, { key: KEY }); await t.apply();
  t.env.DB.raw.exec("UPDATE applicants SET created = '2020-01-01T00:00:00.000Z'"); store.clear(); await t.live(); assert.equal(t.env.DB.raw.prepare("SELECT COUNT(*) n FROM applicants").get().n, 0);
  t.env.DB.raw.exec("UPDATE posts SET closes = '2020-01-01'"); assert.deepEqual(await t.live(), []); store.clear(); await t.live(); assert.equal(t.env.DB.raw.prepare("SELECT COUNT(*) n FROM posts").get().n, 0);
});
const PDF = Buffer.from("%PDF-1.4 a test CV").toString("base64");
test("profile links and the split college and course", () => {
  const v = readStudent({ ...JOIN, github: "@some-one", linkedin: "www.linkedin.com/in/me" }).value; assert.equal(v.github, "https://github.com/some-one"); assert.equal(v.linkedin, "https://www.linkedin.com/in/me");
  assert.equal(readStudent({ ...JOIN, linkedin: "me-1" }).value.linkedin, "https://linkedin.com/in/me-1"); assert.match(readStudent({ ...JOIN, github: "https://notgithub.com/x" }).error, /GitHub/); assert.match(readStudent({ ...JOIN, github: "javascript:alert(1)" }).error, /GitHub/);
  assert.deepEqual(splitCourse("BCom, Delhi University"), { college: "Delhi University", course: "BCom" }); assert.deepEqual(splitCourse("Galgotias University"), { college: "Galgotias University", course: "" }); assert.deepEqual(splitCourse(undefined), { college: "", course: "" });
});
test("CVs: only the student can add one, only the owner can read it, and it goes when they go", async () => {
  const t = setup(), n = q => t.env.DB.raw.prepare(`SELECT COUNT(*) n FROM ${q}`).get().n; await t.send("post", JOB); await t.send("set-post", { id: 1, status: "live" }, { key: KEY });
  const no = await t.apply("none@example.com"); assert.equal(no.cv, false);
  const a = (await t.send("join", JOIN)).token; t.known[JOIN.email] = a;
  assert.equal((await t.cv("wrong", PDF)).status, 404); assert.equal((await t.cv(a, "PGh0bWw+")).status, 400); assert.equal((await t.cv(a, "JVBERi0" + "A".repeat(CV_TEXT))).status, 413); assert.equal(n("student_cvs"), 0);
  assert.ok((await t.cv(a, PDF)).ok); assert.ok((await t.cv(a, PDF)).ok); assert.equal(n("student_cvs"), 1);
  const sent = await t.apply(JOIN.email); assert.equal(sent.cv, true); assert.equal(n("cvs"), 1);
  assert.equal((await t.send("get-cv", { id: 2 })).status, 401); assert.equal((await t.send("get-cv", { id: 2 }, { key: KEY })).pdf, PDF); assert.equal((await t.send("get-cv", { id: 1 }, { key: KEY })).status, 404); assert.equal((await t.send("get-cv", { id: 2, of: "student" }, { key: KEY })).pdf, PDF);
  const p = (await t.send("list", {}, { key: KEY })).people[0]; assert.equal(p.cv, 1); assert.equal(p.college, "Test College"); assert.ok(!JSON.stringify(p).includes(PDF));
  await t.send("withdraw", { token: sent.token }); assert.equal(n("cvs"), 0); assert.equal(n("student_cvs"), 1);
  await t.apply(JOIN.email); await t.send("delete-person", { id: 3 }, { key: KEY }); assert.equal(n("cvs"), 0);
  await t.apply(JOIN.email); t.env.DB.raw.exec("UPDATE applicants SET created = '2020-01-01T00:00:00.000Z'"); store.clear(); await t.live(); assert.equal(n("cvs"), 0);
  await t.apply(JOIN.email); await t.send("leave", { token: a }); assert.equal(n("student_cvs"), 0); assert.equal(n("cvs"), 1); await t.send("delete-post", { id: 1 }, { key: KEY }); assert.equal(n("cvs"), 0);
});
test("the live database, made before these boxes existed, is upgraded and keeps its applicants", async () => {
  const t = setup(); t.env.DB.raw.exec("CREATE TABLE applicants (id INTEGER PRIMARY KEY AUTOINCREMENT, post INTEGER NOT NULL, status TEXT NOT NULL, created TEXT NOT NULL, token TEXT NOT NULL, name TEXT, email TEXT, phone TEXT, course TEXT, grad TEXT, link TEXT, note TEXT, UNIQUE(post, email))");
  t.env.DB.raw.prepare("INSERT INTO applicants (post, status, created, token, name, email, course) VALUES (1, 'new', ?, 'x', 'Old One', 'old@example.com', 'BBA, Old College')").run(new Date().toISOString());
  t.env.DB.raw.exec("CREATE TABLE students (id INTEGER PRIMARY KEY AUTOINCREMENT, created TEXT NOT NULL, updated TEXT NOT NULL, token TEXT NOT NULL, name TEXT, email TEXT UNIQUE, phone TEXT, city TEXT, country TEXT, college TEXT, course TEXT, grad TEXT, linkedin TEXT, field TEXT, place TEXT, skills TEXT)");
  await t.send("post", JOB); await t.send("set-post", { id: 1, status: "live" }, { key: KEY }); assert.ok((await t.apply()).ok);
  const { people } = await t.send("list", {}, { key: KEY }); assert.equal(people.length, 2); assert.equal(people[1].course, "BBA, Old College"); assert.equal(people[1].college, null); assert.equal(people[0].city, "Pune");
});
test("students join, change their details, are private, and can leave", async () => {
  const t = setup(), row = q => t.env.DB.raw.prepare(q).get().n, all = async () => (await t.send("list", {}, { key: KEY })).students;
  for (const o of [{ agree: false }, { field: "" }, { field: "Nope" }, { place: "constructor" }, { email: "x" }, { college: "" }]) assert.ok(readStudent({ ...JOIN, ...o }).error, JSON.stringify(o));
  const a = await t.send("join", JOIN); assert.ok(a.token.length > 30); assert.equal((await t.send("join", JOIN)).status, 409); assert.equal((await t.send("join", { ...JOIN, token: "guess" })).status, 409);
  const b = await t.send("join", { ...JOIN, token: a.token, city: "Delhi", email: "new@example.com" }); assert.equal(b.token, a.token); let l = await all(); assert.equal(l.length, 1); assert.equal(l[0].city, "Delhi"); assert.equal(l[0].email, "new@example.com"); assert.ok(!("token" in l[0]));
  await t.send("join", { ...JOIN, email: "other@example.com" }); assert.equal((await t.send("join", { ...JOIN, token: a.token, email: "other@example.com" })).status, 409);
  assert.equal((await t.send("me", { token: "bad" })).status, 404); const me = (await t.send("me", { token: a.token })).me; assert.equal(me.email, "new@example.com"); assert.equal(me.field, "Marketing"); assert.ok(!("token" in me) && !("id" in me));
  assert.equal((await t.send("delete-student", { id: 1 }, { ip: "9" })).status, 401); await t.send("leave", { token: "bad" }); assert.equal((await all()).length, 2);
  await t.send("leave", { token: a.token }); assert.equal((await all()).length, 1); assert.equal((await t.send("me", { token: a.token })).status, 404);
  await t.send("delete-student", { id: 2 }, { key: KEY }); assert.equal((await all()).length, 0);
  await t.send("join", JOIN); t.env.DB.raw.exec("UPDATE students SET updated = '2020-01-01T00:00:00.000Z'"); store.clear(); await t.live(); assert.equal(row("SELECT COUNT(*) n FROM students"), 0);
});
test("which students fit a post", () => {
  const post = { field: "Marketing", city: "New Delhi", remote: 0 }, s = { field: "Marketing", place: "city", city: "Greater Noida" };
  assert.ok(suits(post, s)); assert.ok(suits(post, { ...s, field: "Any field" })); assert.ok(!suits(post, { ...s, field: "Finance" })); assert.ok(!suits(post, { ...s, city: "Pune" })); assert.ok(suits(post, { ...s, city: "Pune", place: "any" }));
  assert.ok(!suits(post, { ...s, city: "Pune", place: "remote" })); assert.ok(suits({ ...post, remote: 1 }, { ...s, city: "Pune", place: "remote" })); assert.ok(!suits({ field: "Marketing", city: "", remote: 1 }, s));
});
test("paid packages: only for joined students, one at a time, limited each week, and private", async () => {
  const t = setup(), ask = (token, o = {}) => t.send("help", { token, pack: "ready", title: "Marketing Intern", company: "Asha Foods", link: "https://a.example.com/x", ...o }), all = async () => (await t.send("list", {}, { key: KEY })).students, W = PACKS.ready.places;
  assert.equal((await ask("guess")).status, 401); const k = []; for (let i = 0; i < W + 3; i++) k.push((await t.send("join", { ...JOIN, email: `h${i}@example.com` })).token);
  assert.equal((await ask(k[0], { pack: "constructor" })).status, 400); assert.ok((await ask(k[0], { link: "javascript:alert(1)" })).ok); assert.equal((await ask(k[0])).status, 409);
  let one = (await all()).find(s => s.email === "h0@example.com"); assert.equal(one.helpstatus, "new"); assert.equal(JSON.parse(one.help).u, ""); assert.equal((await t.send("plan", { token: k[0] })).help.pack, "ready");
  for (let i = 1; i < W; i++) assert.ok((await ask(k[i])).ok); assert.match((await ask(k[W])).error, /full/); assert.ok((await ask(k[W + 1], { pack: "apply", title: "", company: "" })).ok, "each package has its own places"); assert.match((await ask(k[W + 2], { pack: "apply" })).error, /full/);
  assert.ok((await t.send("nohelp", { token: k[1] })).ok); assert.ok((await ask(k[W])).ok); assert.equal((await t.send("plan", { token: k[1] })).help, null); assert.equal((await t.send("plan", { token: "guess" })).status, 401);
  assert.equal((await t.send("set-help", { id: one.id, status: "paid" })).status, 401); assert.equal((await t.send("set-help", { id: one.id, status: "x" }, { key: KEY })).status, 400);
  await t.send("set-help", { id: one.id, status: "paid" }, { key: KEY }); assert.equal((await t.send("nohelp", { token: k[0] })).status, 409);
  await t.send("set-help", { id: 2, status: "paid" }, { key: KEY }); assert.equal((await all()).find(s => s.id === 2).helpstatus, "");
  await t.send("join", { ...JOIN, token: k[0], email: "h0@example.com", city: "Delhi" }); one = (await all()).find(s => s.id === one.id); assert.equal(one.helpstatus, "paid"); assert.ok(!("help" in (await t.send("me", { token: k[0] })).me));
  const age = days => t.env.DB.raw.prepare("UPDATE students SET helped = ? WHERE pack = 'apply'").run(new Date(Date.now() - days * 864e5).toISOString());
  age(20); assert.match((await ask(k[W + 2], { pack: "apply" })).error, /full/, "4 weeks of work, so one student at a time"); age(29); assert.ok((await ask(k[W + 2], { pack: "apply" })).ok);
  await t.send("leave", { token: k[0] }); assert.ok(!(await all()).some(s => s.id === one.id));
});
test("AI messages are written only for students who paid", async () => {
  const t = setup(), kit = { message: "Hello", project: { title: "x", steps: ["a"] }, questions: ["q"], gap: "g" }; let calls = 0; t.env.AI = { run: async () => { calls++; return { response: JSON.stringify(kit) }; } };
  const write = async token => (await aiPost({ env: t.env, request: new Request("https://d.test/api/ai", { method: "POST", headers: { Origin: "https://d.test", "CF-Connecting-IP": "7" }, body: JSON.stringify({ task: "kit", data: { role: "Intern", company: "A" }, token }) }) })).status;
  assert.equal(await write("x"), 402); const { token } = await t.send("join", JOIN), set = status => t.send("set-help", { id: 1, status }, { key: KEY }), till = async () => (await t.send("plan", { token })).ai;
  assert.equal(await write(undefined), 402); assert.equal(await write(token), 402); await set("paid"); assert.equal(await write(token), 402, "nothing was asked for, so nothing can be paid"); await t.send("help", { token, pack: "apply" }); assert.equal(await write(token), 402); assert.equal(calls, 0);
  await set("paid"); assert.equal(await write(token), 200); const first = await till(); await set("done"); assert.equal(await write(token), 200); await set("paid"); assert.equal(await till(), first, "changing the status again must not add days");
  await set("emailed"); assert.equal(await write(token), 402); await set("paid"); t.env.DB.raw.prepare("UPDATE students SET aiuntil = '2020-01-01'").run(); assert.equal(await write(token), 402);
});
