// Cloudflare Pages Function for internships posted on First Break. Needs a D1 database bound as DB and a secret called ADMIN_KEY.
// A CV is sent on its own after joining, as plain text to ?cv, so a slow upload can never lose the sign-up.
// GET lists approved posts. POST {act, ...}: "post", "join", "me", "leave", "apply" and "withdraw", "help", "nohelp" and "plan" are public; everything else needs the admin password.
import { AI_DAYS, APPLICANT, CV_TEXT, HELP, isPdf, JOIN_DAYS, KEEP_DAYS, PACKS, POST, readHelp, readNote, readPost, readStudent, toRole, todayInIndia, warnings } from "../../site/trial.js";
const reply = (body, status = 200) => Response.json(body, { status, headers: { "Cache-Control": "no-store" } });
const ready = new WeakSet(), ADDED = { applicants: ["city", "country", "college", "github", "linkedin"], students: ["github", "link", "help", "helped", "helpstatus", "pack", "aiuntil"] };   // boxes added after the first people used them
const COPIED = ["name", "email", "phone", "city", "country", "college", "course", "grad", "github", "linkedin", "link"];   // from a student to each application
const NO_ORPHANS = "DELETE FROM cvs WHERE applicant NOT IN (SELECT id FROM applicants)", NO_STUDENT_ORPHANS = "DELETE FROM student_cvs WHERE student NOT IN (SELECT id FROM students)", MAX_CVS = 300, CV_COUNT = "SELECT (SELECT COUNT(*) FROM cvs) + (SELECT COUNT(*) FROM student_cvs) AS n";   // 300 full-size CVs fit in the free 500 MB
async function tables(DB) {
  if (ready.has(DB)) return;
  await DB.batch([
    DB.prepare("CREATE TABLE IF NOT EXISTS posts (id INTEGER PRIMARY KEY AUTOINCREMENT, status TEXT NOT NULL, created TEXT NOT NULL, company TEXT, website TEXT, title TEXT, field TEXT, city TEXT, remote INTEGER, stipend INTEGER, months INTEGER, openings INTEGER, closes TEXT, work TEXT, who TEXT, skills TEXT, contact TEXT, email TEXT)"),
    DB.prepare("CREATE TABLE IF NOT EXISTS applicants (id INTEGER PRIMARY KEY AUTOINCREMENT, post INTEGER NOT NULL, status TEXT NOT NULL, created TEXT NOT NULL, token TEXT NOT NULL, name TEXT, email TEXT, phone TEXT, course TEXT, grad TEXT, link TEXT, note TEXT, UNIQUE(post, email))"),
    DB.prepare("CREATE TABLE IF NOT EXISTS cvs (applicant INTEGER PRIMARY KEY, data TEXT NOT NULL)"),
    DB.prepare("CREATE TABLE IF NOT EXISTS students (id INTEGER PRIMARY KEY AUTOINCREMENT, created TEXT NOT NULL, updated TEXT NOT NULL, token TEXT NOT NULL, name TEXT, email TEXT UNIQUE, phone TEXT, city TEXT, country TEXT, college TEXT, course TEXT, grad TEXT, linkedin TEXT, field TEXT, place TEXT, skills TEXT)"),
    DB.prepare("CREATE TABLE IF NOT EXISTS student_cvs (student INTEGER PRIMARY KEY, data TEXT NOT NULL)"),
  ]);
  for (const [t, columns] of Object.entries(ADDED)) {
    const has = async () => (await DB.prepare(`PRAGMA table_info(${t})`).all()).results.map(r => r.name), old = await has();
    for (const c of columns) if (!old.includes(c)) try { await DB.prepare(`ALTER TABLE ${t} ADD COLUMN ${c} TEXT`).run(); } catch (e) { if (!(await has()).includes(c)) throw e; }   // two visitors can arrive at once
  }
  ready.add(DB);
}
const now = () => new Date().toISOString(), ago = n => new Date(Date.now() - n * 864e5).toISOString();
async function tidy(DB) { // students are told their details are deleted, so this runs on ordinary visits, about once an hour
  await DB.batch([DB.prepare("DELETE FROM applicants WHERE created < ?").bind(ago(KEEP_DAYS)), DB.prepare(NO_ORPHANS), DB.prepare("DELETE FROM students WHERE updated < ?").bind(ago(JOIN_DAYS)), DB.prepare(NO_STUDENT_ORPHANS), DB.prepare("DELETE FROM posts WHERE closes < ? AND id NOT IN (SELECT post FROM applicants)").bind(ago(KEEP_DAYS).slice(0, 10))]);
}
const hash = async s => [...new Uint8Array(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(s)))].map(b => b.toString(16).padStart(2, "0")).join("");
const same = (a, b) => { let d = a.length ^ b.length; for (let i = 0; i < a.length; i++) d |= a.charCodeAt(i) ^ b.charCodeAt(i); return d === 0; };
const slot = (what, ip) => new Request(`https://limit.invalid/${what}/${encodeURIComponent(ip)}/${Math.floor(Date.now() / 36e5)}`);
const count = async k => Number(await (await caches.default.match(k))?.text() || 0);
const add = async k => caches.default.put(k, new Response(String(await count(k) + 1), { headers: { "Cache-Control": "max-age=3600" } }));

export async function onRequestGet({ env }) {
  if (!env.DB) return reply({ posts: [] });
  try {
    await tables(env.DB);
    const k = slot("tidy", "all"); if (!await count(k)) { await add(k); await tidy(env.DB); }
    const { results } = await env.DB.prepare("SELECT * FROM posts WHERE status = 'live' AND closes >= ? ORDER BY id DESC LIMIT 100").bind(todayInIndia()).all();
    return reply({ posts: results.map(toRole) });
  } catch (e) { console.error("trial list failed", e?.message); return reply({ posts: [] }); }
}

const LIMIT = { post: 10, apply: 150, withdraw: 40, join: 150, leave: 40, me: 150, help: 40, nohelp: 40, plan: 300 };   // public actions, per network per hour. A whole class can share one network
async function saveCv(request, DB) { // the secret token from joining proves whose CV this is
  try {
    const k = slot("cv", request.headers.get("CF-Connecting-IP") || "unknown"); if (await count(k) >= 40) return reply({ error: "Too many tries from your network. Please wait an hour." }, 429);
    await add(k); if (+request.headers.get("Content-Length") > CV_TEXT) return reply({ error: "Your CV must be a PDF of 1 MB or less." }, 413);
    const text = await request.text(); if (!isPdf(text)) return reply({ error: "Your CV must be a PDF of 1 MB or less." }, 400);
    await tables(DB); const who = await DB.prepare("SELECT id FROM students WHERE token = ?").bind(await hash(request.headers.get("X-Token") || "")).first();
    if (!who) return reply({ error: "We couldn't find your details. Please join again." }, 404);
    if (!await DB.prepare("SELECT 1 AS y FROM student_cvs WHERE student = ?").bind(who.id).first() && (await DB.prepare(CV_COUNT).first()).n >= MAX_CVS) return reply({ error: "We can't take more CVs right now." }, 507);
    await DB.prepare("INSERT INTO student_cvs (student, data) VALUES (?, ?) ON CONFLICT(student) DO UPDATE SET data = excluded.data").bind(who.id, text).run();
    return reply({ ok: true });
  } catch (e) { console.error("cv failed", e?.message); return reply({ error: "Something went wrong on our side. Please try again." }, 500); }
}

export async function onRequestPost({ request, env }) {
  if (request.headers.get("Origin") !== new URL(request.url).origin) return reply({ error: "This page can't send that." }, 403);
  if (!env.DB) return reply({ error: "This part of First Break isn't set up yet." }, 503);
  if (new URL(request.url).searchParams.has("cv")) return saveCv(request, env.DB);
  const raw = await request.text(); if (raw.length > 12000) return reply({ error: "That's too long. Please shorten it." }, 413);
  let b; try { b = JSON.parse(raw); } catch {} if (!b || typeof b !== "object" || typeof b.act !== "string") return reply({ error: "Something was missing. Please try again." }, 400);
  const ip = request.headers.get("CF-Connecting-IP") || "unknown", d = b.data && typeof b.data === "object" ? b.data : {}, DB = env.DB;
  try {
    await tables(DB);
    if (Object.hasOwn(LIMIT, b.act)) {
      const k = slot(b.act, ip); if (await count(k) >= LIMIT[b.act]) return reply({ error: "Too many tries from your network. Please wait an hour." }, 429);   // a campus can share one address
      await add(k); if (d.fax) return reply({ ok: true, token: "" });   // a hidden box only bots fill in
    }
    if (b.act === "post") {
      const { value: v, error } = readPost(d, todayInIndia()); if (error) return reply({ error }, 400);
      if ((await DB.prepare("SELECT COUNT(*) AS n FROM posts WHERE status = 'pending'").first()).n >= 100) return reply({ error: "We have many posts to check. Please try again tomorrow." }, 429);
      const keys = Object.keys(v); await DB.prepare(`INSERT INTO posts (status, created, ${keys.join(", ")}) VALUES ('pending', ?, ${keys.map(() => "?").join(", ")})`).bind(now(), ...Object.values(v)).run();   // column names come from readPost, never from the visitor
      return reply({ ok: true });
    }
    if (b.act === "apply") { // members only: who they are comes from the details they joined with, never from this request
      const me = await DB.prepare("SELECT * FROM students WHERE token = ?").bind(await hash(String(d.token || ""))).first(); if (!me) return reply({ error: "Join free first. It takes about a minute, and then you can apply.", join: true }, 401);
      const post = await DB.prepare("SELECT id FROM posts WHERE id = ? AND status = 'live' AND closes >= ?").bind(+String(d.post).replace(/^dw/, "") || 0, todayInIndia()).first();
      if (!post) return reply({ error: "This internship has closed." }, 404);
      const { value: note, error } = readNote(d); if (error) return reply({ error }, 400);
      if ((await DB.prepare("SELECT COUNT(*) AS n FROM applicants WHERE post = ?").bind(post.id).first()).n >= 200) return reply({ error: "This internship has enough applicants for now." }, 409);
      const token = crypto.randomUUID(), done = await DB.prepare(`INSERT INTO applicants (post, status, created, token, note, ${COPIED.join(", ")}) VALUES (?, 'new', ?, ?, ?, ${COPIED.map(() => "?").join(", ")}) ON CONFLICT(post, email) DO NOTHING`).bind(post.id, now(), await hash(token), note, ...COPIED.map(k => me[k] ?? "")).run();
      if (!done.meta.changes) return reply({ error: "You've already applied to this one." }, 409);
      const cv = (await DB.prepare(CV_COUNT).first()).n < MAX_CVS && !!(await DB.prepare("INSERT INTO cvs (applicant, data) SELECT a.id, c.data FROM applicants a, student_cvs c WHERE a.token = ? AND c.student = ?").bind(await hash(token), me.id).run()).meta.changes;
      return reply({ ok: true, token, cv });
    }
    if (b.act === "withdraw") {
      await DB.batch([DB.prepare("DELETE FROM applicants WHERE token = ?").bind(await hash(String(d.token || ""))), DB.prepare(NO_ORPHANS)]); return reply({ ok: true });
    }
    if (b.act === "me") { // opens a student's private link in another browser
      const me = await DB.prepare(`SELECT ${COPIED.join(", ")}, field, place, skills, EXISTS(SELECT 1 FROM student_cvs WHERE student = students.id) AS cv FROM students WHERE token = ?`).bind(await hash(String(d.token || ""))).first();
      return me ? reply({ ok: true, me }) : reply({ error: "This private link no longer works. You can join again." }, 404);
    }
    if (b.act === "join") { // with a token, this updates the student's own details
      const { value: v, error } = readStudent(d); if (error) return reply({ error }, 400);
      const keys = Object.keys(v), mine = d.token ? await DB.prepare("SELECT id FROM students WHERE token = ?").bind(await hash(String(d.token))).first() : null, taken = await DB.prepare("SELECT id FROM students WHERE email = ?").bind(v.email).first();
      if (taken && taken.id !== mine?.id) return reply({ error: "This email has already joined.", taken: true }, 409);
      if (mine) { await DB.prepare(`UPDATE students SET updated = ?, ${keys.map(k => k + " = ?").join(", ")} WHERE id = ?`).bind(now(), ...Object.values(v), mine.id).run(); return reply({ ok: true, token: String(d.token) }); }
      if ((await DB.prepare("SELECT COUNT(*) AS n FROM students").first()).n >= 5000) return reply({ error: "Our student list is full right now. You can still apply to any internship here." }, 507);
      const token = crypto.randomUUID(), t = now(), done = await DB.prepare(`INSERT INTO students (created, updated, token, ${keys.join(", ")}) VALUES (?, ?, ?, ${keys.map(() => "?").join(", ")}) ON CONFLICT(email) DO NOTHING`).bind(t, t, await hash(token), ...Object.values(v)).run();
      return done.meta.changes ? reply({ ok: true, token }) : reply({ error: "This email has already joined.", taken: true }, 409);
    }
    if (b.act === "plan") { // what this student asked for, and whether AI messages are open to them
      const me = await DB.prepare("SELECT help, helpstatus, pack, aiuntil FROM students WHERE token = ?").bind(await hash(String(d.token || ""))).first(); if (!me) return reply({ error: "Join free first.", join: true }, 401);
      return reply({ ok: true, ai: me.aiuntil || "", help: me.helpstatus ? { ...JSON.parse(me.help), pack: me.pack || "ready", status: me.helpstatus } : null });
    }
    if (b.act === "help" || b.act === "nohelp") { // optional paid help with one internship. No money moves here
      const me = await DB.prepare("SELECT id, helpstatus FROM students WHERE token = ?").bind(await hash(String(d.token || ""))).first(); if (!me) return reply({ error: "Join free first, then ask for help.", join: true }, 401);
      if (b.act === "nohelp") { if (me.helpstatus === "paid") return reply({ error: "You've already paid, so please reply to our email to cancel." }, 409); await DB.prepare("UPDATE students SET help = '', helped = '', helpstatus = '' WHERE id = ? AND helpstatus IN ('new', 'emailed')").bind(me.id).run(); return reply({ ok: true }); }
      if (me.helpstatus && me.helpstatus !== "done") return reply({ error: "You've already asked for help. We'll email you." }, 409);
      const { value, pack, error } = readHelp(d); if (error) return reply({ error }, 400);
      const done = await DB.prepare("UPDATE students SET help = ?, helped = ?, pack = ?, helpstatus = 'new' WHERE id = ? AND (SELECT COUNT(*) FROM students WHERE helped > ? AND COALESCE(pack, 'ready') = ?) < ?").bind(value, now(), pack, me.id, ago(PACKS[pack].days), pack, PACKS[pack].places).run();   // one person does this work, so places are limited
      return done.meta.changes ? reply({ ok: true }) : reply({ error: `This package is full right now. Please try again in ${pack === "apply" ? "a few weeks" : "a few days"}.` }, 409);
    }
    if (b.act === "leave") {
      await DB.batch([DB.prepare("DELETE FROM students WHERE token = ?").bind(await hash(String(d.token || ""))), DB.prepare(NO_STUDENT_ORPHANS)]); return reply({ ok: true });
    }
    if (b.act === "withdraw") {
      await DB.batch([DB.prepare("DELETE FROM applicants WHERE token = ?").bind(await hash(String(d.token || ""))), DB.prepare(NO_ORPHANS)]); return reply({ ok: true });
    }

    // ----- only for whoever runs First Break -----
    const tries = slot("key", ip); if ((env.ADMIN_KEY || "").length < 12) return reply({ error: "This version can't see a password of 12 or more characters. Check ADMIN_KEY in Cloudflare, then upload the site again, because a new password only works after an upload." }, 503);
    if (await count(tries) >= 10) return reply({ error: "Too many wrong passwords. Please wait an hour." }, 429);
    if (!same(await hash(request.headers.get("X-Admin-Key") || ""), await hash(env.ADMIN_KEY))) { await add(tries); return reply({ error: "Wrong password." }, 401); }
    const id = +d.id || 0;
    if (b.act === "list") {
      await tidy(DB); const posts = (await DB.prepare("SELECT * FROM posts ORDER BY id DESC LIMIT 300").all()).results, people = (await DB.prepare("SELECT id, post, status, created, name, email, phone, city, country, college, course, grad, github, linkedin, link, note, EXISTS(SELECT 1 FROM cvs WHERE applicant = applicants.id) AS cv FROM applicants ORDER BY id DESC LIMIT 2000").all()).results;
      return reply({ posts: posts.map(p => ({ ...p, warnings: warnings(p) })), people, students: (await DB.prepare("SELECT id, created, updated, name, email, phone, city, country, college, course, grad, linkedin, github, link, field, place, skills, help, helped, helpstatus, pack, aiuntil, EXISTS(SELECT 1 FROM student_cvs WHERE student = students.id) AS cv FROM students ORDER BY id DESC").all()).results });
    }
    if (b.act === "get-cv") { const cv = await DB.prepare(d.of === "student" ? "SELECT data FROM student_cvs WHERE student = ?" : "SELECT data FROM cvs WHERE applicant = ?").bind(id).first(); return cv ? reply({ pdf: cv.data }) : reply({ error: "This CV is no longer here." }, 404); }
    if (b.act === "set-post" && Object.hasOwn(POST, d.status)) await DB.prepare("UPDATE posts SET status = ? WHERE id = ?").bind(d.status, id).run();
    else if (b.act === "set-person" && Object.hasOwn(APPLICANT, d.status)) await DB.prepare("UPDATE applicants SET status = ? WHERE id = ?").bind(d.status, id).run();
    else if (b.act === "set-help" && Object.hasOwn(HELP, d.status)) { // paying opens AI messages for a while. Undoing "paid" closes them, and marking the work done leaves them open
      const till = d.status === "paid" ? "CASE WHEN helpstatus IN ('paid', 'done') THEN aiuntil ELSE ? END" : d.status === "done" ? "aiuntil" : "CASE WHEN helpstatus = 'paid' THEN '' ELSE aiuntil END";
      await DB.prepare(`UPDATE students SET aiuntil = ${till}, helpstatus = ? WHERE id = ? AND helpstatus != ''`).bind(...(d.status === "paid" ? [ago(-AI_DAYS)] : []), d.status, id).run();
    }
    else if (b.act === "delete-person") await DB.batch([DB.prepare("DELETE FROM applicants WHERE id = ?").bind(id), DB.prepare(NO_ORPHANS)]);
    else if (b.act === "delete-student") await DB.batch([DB.prepare("DELETE FROM students WHERE id = ?").bind(id), DB.prepare(NO_STUDENT_ORPHANS)]);
    else if (b.act === "delete-post") await DB.batch([DB.prepare("DELETE FROM applicants WHERE post = ?").bind(id), DB.prepare(NO_ORPHANS), DB.prepare("DELETE FROM posts WHERE id = ?").bind(id)]);
    else return reply({ error: "Unknown action." }, 400);
    return reply({ ok: true });
  } catch (e) { console.error("trial failed", b.act, e?.message); return reply({ error: "Something went wrong on our side. Please try again." }, 500); }   // never logs what people typed
}
