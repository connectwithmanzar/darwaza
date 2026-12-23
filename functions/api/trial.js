// Cloudflare Pages Function for internships posted on Darwaza. Needs a D1 database bound as DB and a secret called ADMIN_KEY.
// A CV is sent on its own after the application, as plain text to ?cv, so a slow upload can never lose the application.
// GET lists approved posts. POST {act, ...}: "post", "apply" and "withdraw" are public; everything else needs the admin password.
import { APPLICANT, CV_TEXT, isPdf, KEEP_DAYS, POST, readApplication, readPost, toRole, todayInIndia, warnings } from "../../site/trial.js";
const reply = (body, status = 200) => Response.json(body, { status, headers: { "Cache-Control": "no-store" } });
const ready = new WeakSet(), ADDED = ["city", "country", "college", "github", "linkedin"];   // boxes added after the first applicants
const NO_ORPHANS = "DELETE FROM cvs WHERE applicant NOT IN (SELECT id FROM applicants)", MAX_CVS = 300;   // 300 full-size CVs fit in the free 500 MB
async function tables(DB) {
  if (ready.has(DB)) return;
  await DB.batch([
    DB.prepare("CREATE TABLE IF NOT EXISTS posts (id INTEGER PRIMARY KEY AUTOINCREMENT, status TEXT NOT NULL, created TEXT NOT NULL, company TEXT, website TEXT, title TEXT, field TEXT, city TEXT, remote INTEGER, stipend INTEGER, months INTEGER, openings INTEGER, closes TEXT, work TEXT, who TEXT, skills TEXT, contact TEXT, email TEXT)"),
    DB.prepare("CREATE TABLE IF NOT EXISTS applicants (id INTEGER PRIMARY KEY AUTOINCREMENT, post INTEGER NOT NULL, status TEXT NOT NULL, created TEXT NOT NULL, token TEXT NOT NULL, name TEXT, email TEXT, phone TEXT, course TEXT, grad TEXT, link TEXT, note TEXT, UNIQUE(post, email))"),
    DB.prepare("CREATE TABLE IF NOT EXISTS cvs (applicant INTEGER PRIMARY KEY, data TEXT NOT NULL)"),
  ]);
  const has = async () => (await DB.prepare("PRAGMA table_info(applicants)").all()).results.map(r => r.name);
  const old = await has();
  for (const c of ADDED) if (!old.includes(c)) try { await DB.prepare(`ALTER TABLE applicants ADD COLUMN ${c} TEXT`).run(); } catch (e) { if (!(await has()).includes(c)) throw e; }   // two visitors can arrive at once
  ready.add(DB);
}
const now = () => new Date().toISOString(), ago = n => new Date(Date.now() - n * 864e5).toISOString();
async function tidy(DB) { // students are told their details are deleted, so this runs on ordinary visits, about once an hour
  await DB.batch([DB.prepare("DELETE FROM applicants WHERE created < ?").bind(ago(KEEP_DAYS)), DB.prepare(NO_ORPHANS), DB.prepare("DELETE FROM posts WHERE closes < ? AND id NOT IN (SELECT post FROM applicants)").bind(ago(KEEP_DAYS).slice(0, 10))]);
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

async function saveCv(request, DB) { // the secret token from the application proves whose CV this is
  try {
    const k = slot("cv", request.headers.get("CF-Connecting-IP") || "unknown"); if (await count(k) >= 40) return reply({ error: "Too many tries from your network. Please wait an hour." }, 429);
    await add(k); if (+request.headers.get("Content-Length") > CV_TEXT) return reply({ error: "Your CV must be a PDF of 1 MB or less." }, 413);
    const text = await request.text(); if (!isPdf(text)) return reply({ error: "Your CV must be a PDF of 1 MB or less." }, 400);
    await tables(DB); const who = await DB.prepare("SELECT id FROM applicants WHERE token = ?").bind(await hash(request.headers.get("X-Token") || "")).first();
    if (!who) return reply({ error: "We couldn't find your application." }, 404);
    if ((await DB.prepare("SELECT COUNT(*) AS n FROM cvs WHERE applicant <> ?").bind(who.id).first()).n >= MAX_CVS) return reply({ error: "We can't take more CVs right now." }, 507);
    await DB.prepare("INSERT INTO cvs (applicant, data) VALUES (?, ?) ON CONFLICT(applicant) DO UPDATE SET data = excluded.data").bind(who.id, text).run();
    return reply({ ok: true });
  } catch (e) { console.error("cv failed", e?.message); return reply({ error: "Something went wrong on our side. Please try again." }, 500); }
}

export async function onRequestPost({ request, env }) {
  if (request.headers.get("Origin") !== new URL(request.url).origin) return reply({ error: "This page can't send that." }, 403);
  if (!env.DB) return reply({ error: "This part of Darwaza isn't set up yet." }, 503);
  if (new URL(request.url).searchParams.has("cv")) return saveCv(request, env.DB);
  const raw = await request.text(); if (raw.length > 12000) return reply({ error: "That's too long. Please shorten it." }, 413);
  let b; try { b = JSON.parse(raw); } catch {} if (!b || typeof b !== "object" || typeof b.act !== "string") return reply({ error: "Something was missing. Please try again." }, 400);
  const ip = request.headers.get("CF-Connecting-IP") || "unknown", d = b.data && typeof b.data === "object" ? b.data : {}, DB = env.DB;
  try {
    await tables(DB);
    if (["post", "apply", "withdraw"].includes(b.act)) {
      const k = slot(b.act, ip); if (await count(k) >= { post: 10, apply: 40, withdraw: 40 }[b.act]) return reply({ error: "Too many tries from your network. Please wait an hour." }, 429);   // a campus can share one address
      await add(k); if (d.fax) return reply({ ok: true, token: "" });   // a hidden box only bots fill in
    }
    if (b.act === "post") {
      const { value: v, error } = readPost(d, todayInIndia()); if (error) return reply({ error }, 400);
      if ((await DB.prepare("SELECT COUNT(*) AS n FROM posts WHERE status = 'pending'").first()).n >= 100) return reply({ error: "We have many posts to check. Please try again tomorrow." }, 429);
      const keys = Object.keys(v); await DB.prepare(`INSERT INTO posts (status, created, ${keys.join(", ")}) VALUES ('pending', ?, ${keys.map(() => "?").join(", ")})`).bind(now(), ...Object.values(v)).run();   // column names come from readPost, never from the visitor
      return reply({ ok: true });
    }
    if (b.act === "apply") {
      const post = await DB.prepare("SELECT id FROM posts WHERE id = ? AND status = 'live' AND closes >= ?").bind(+String(d.post).replace(/^dw/, "") || 0, todayInIndia()).first();
      if (!post) return reply({ error: "This internship has closed." }, 404);
      const { value: v, error } = readApplication(d); if (error) return reply({ error }, 400);
      if ((await DB.prepare("SELECT COUNT(*) AS n FROM applicants WHERE post = ?").bind(post.id).first()).n >= 200) return reply({ error: "This internship has enough applicants for now." }, 409);
      const token = crypto.randomUUID(), keys = Object.keys(v), done = await DB.prepare(`INSERT INTO applicants (post, status, created, token, ${keys.join(", ")}) VALUES (?, 'new', ?, ?, ${keys.map(() => "?").join(", ")}) ON CONFLICT(post, email) DO NOTHING`).bind(post.id, now(), await hash(token), ...Object.values(v)).run();   // column names come from readApplication
      return done.meta.changes ? reply({ ok: true, token }) : reply({ error: "This email has already been used to apply here." }, 409);
    }
    if (b.act === "withdraw") {
      await DB.batch([DB.prepare("DELETE FROM applicants WHERE token = ?").bind(await hash(String(d.token || ""))), DB.prepare(NO_ORPHANS)]); return reply({ ok: true });
    }

    // ----- only for whoever runs Darwaza -----
    const tries = slot("key", ip); if ((env.ADMIN_KEY || "").length < 12) return reply({ error: "This version can't see a password of 12 or more characters. Check ADMIN_KEY in Cloudflare, then upload the site again, because a new password only works after an upload." }, 503);
    if (await count(tries) >= 10) return reply({ error: "Too many wrong passwords. Please wait an hour." }, 429);
    if (!same(await hash(request.headers.get("X-Admin-Key") || ""), await hash(env.ADMIN_KEY))) { await add(tries); return reply({ error: "Wrong password." }, 401); }
    const id = +d.id || 0;
    if (b.act === "list") {
      await tidy(DB); const posts = (await DB.prepare("SELECT * FROM posts ORDER BY id DESC LIMIT 300").all()).results, people = (await DB.prepare("SELECT id, post, status, created, name, email, phone, city, country, college, course, grad, github, linkedin, link, note, EXISTS(SELECT 1 FROM cvs WHERE applicant = applicants.id) AS cv FROM applicants ORDER BY id DESC LIMIT 2000").all()).results;
      return reply({ posts: posts.map(p => ({ ...p, warnings: warnings(p) })), people });
    }
    if (b.act === "get-cv") { const cv = await DB.prepare("SELECT data FROM cvs WHERE applicant = ?").bind(id).first(); return cv ? reply({ pdf: cv.data }) : reply({ error: "This CV is no longer here." }, 404); }
    if (b.act === "set-post" && Object.hasOwn(POST, d.status)) await DB.prepare("UPDATE posts SET status = ? WHERE id = ?").bind(d.status, id).run();
    else if (b.act === "set-person" && Object.hasOwn(APPLICANT, d.status)) await DB.prepare("UPDATE applicants SET status = ? WHERE id = ?").bind(d.status, id).run();
    else if (b.act === "delete-person") await DB.batch([DB.prepare("DELETE FROM applicants WHERE id = ?").bind(id), DB.prepare(NO_ORPHANS)]);
    else if (b.act === "delete-post") await DB.batch([DB.prepare("DELETE FROM applicants WHERE post = ?").bind(id), DB.prepare(NO_ORPHANS), DB.prepare("DELETE FROM posts WHERE id = ?").bind(id)]);
    else return reply({ error: "Unknown action." }, 400);
    return reply({ ok: true });
  } catch (e) { console.error("trial failed", b.act, e?.message); return reply({ error: "Something went wrong on our side. Please try again." }, 500); }   // never logs what people typed
}
