// Cloudflare Pages Function: POST /api/ai {task, data}. Needs a Workers AI binding named AI.
// Prompts live on the server, so this endpoint cannot be used as a general free chatbot.
import { TASKS, USABLE, parse } from "../../site/prompts.js";
const reply = (body, status = 200, more = {}) => Response.json(body, { status, headers: { "Cache-Control": "no-store", ...more } });
// Messages come with a paid package, so the server checks that before writing one. Hiding the button would not be enough.
async function paid(DB, token) {
  if (!DB || typeof token !== "string" || !token) return false;
  const h = [...new Uint8Array(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(token)))].map(b => b.toString(16).padStart(2, "0")).join("");
  try { return !!await DB.prepare("SELECT 1 AS y FROM students WHERE token = ? AND aiuntil > ?").bind(h, new Date().toISOString()).first(); } catch { return false; }
}
const PER_HOUR = 40;   // a whole campus can share one address, so this is not per student
// The small model costs far less of the free allowance. Choosing internships needs better judgement, so the strong model goes first there.
const SMALL = ["@cf/meta/llama-3.1-8b-instruct-fp8-fast", {}], STRONG = ["@cf/meta/llama-3.3-70b-instruct-fp8-fast", {}];
// No JSON mode: Cloudflare says it can refuse a request outright ("JSON Mode couldn't be met"), and our own reader copes with untidy replies.
const reason = m => /json/i.test(m) ? "json" : /neuron|quota|allocation|limit/i.test(m) ? "limit" : /time/i.test(m) ? "timeout" : /capacity/i.test(m) ? "busy" : "error";

export async function onRequestPost({ request, env }) {
  if (request.headers.get("Origin") !== new URL(request.url).origin) return reply({ error: "forbidden" }, 403);
  const raw = await request.text();
  if (raw.length > 20000) return reply({ error: "too_long" }, 413);
  let body;
  try { body = JSON.parse(raw); } catch { return reply({ error: "bad_json" }, 400); }
  if (!body || !Object.hasOwn(TASKS, body.task) || typeof body.data !== "object" || !body.data) return reply({ error: "bad_task" }, 400);

  // Best-effort limit per visitor and location. The hard stop is the free plan's own daily allowance.
  const ip = request.headers.get("CF-Connecting-IP") || "unknown";
  const key = new Request(`https://limit.invalid/${encodeURIComponent(ip)}/${Math.floor(Date.now() / 36e5)}`);
  const used = Number(await (await caches.default.match(key))?.text() || 0);
  if (used >= PER_HOUR) return reply({ error: "slow_down" }, 429);
  await caches.default.put(key, new Response(String(used + 1), { headers: { "Cache-Control": "max-age=3600" } }));

  if (body.task === "kit" && !await paid(env.DB, body.token)) return reply({ error: "locked" }, 402);

  const missed = [];   // which models failed and roughly why, for the AI check page
  const messages = [{ role: "user", content: TASKS[body.task](body.data) }];
  for (const [model, extra] of body.task === "picks" ? [STRONG, SMALL] : [SMALL, STRONG]) {
    let out;
    try { out = await env.AI.run(model, { messages, max_tokens: 1100, temperature: body.task === "picks" ? 0.1 : 0.4, ...extra }); }
    catch (e) { console.error("ai call failed", body.task, model, e?.message); missed.push(reason(String(e?.message))); continue; }
    try {
      const r = out.response ?? out.choices?.[0]?.message?.content, got = typeof r === "object" && r ? r : parse(String(r));
      if (USABLE[body.task](got)) return reply(got, 200, { "X-AI-Model": model, "X-AI-Missed": missed.join(",") });
    } catch {}
    console.error("ai reply unusable", body.task, model); missed.push("unreadable");   // never logs the reply, it can hold student data
  }
  return reply({ error: "ai_unavailable" }, 503);
}
