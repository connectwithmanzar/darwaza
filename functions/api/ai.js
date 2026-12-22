// Cloudflare Pages Function: POST /api/ai {task, data}. Needs a Workers AI binding named AI.
// Prompts live on the server, so this endpoint cannot be used as a general free chatbot.
import { TASKS, parse } from "../../site/prompts.js";
const reply = (body, status = 200) => Response.json(body, { status, headers: { "Cache-Control": "no-store" } });
const PER_HOUR = 20;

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

  try {
    const out = await env.AI.run(env.AI_MODEL || "@cf/meta/llama-3.1-8b-instruct-fp8-fast", {
      messages: [{ role: "user", content: TASKS[body.task](body.data) }], max_tokens: 1100, temperature: 0.4,
    });
    const r = out.response ?? out.choices?.[0]?.message?.content;
    return reply(typeof r === "object" && r ? r : parse(String(r)));
  } catch (e) {
    console.error("ai", body.task, e?.message);   // never logs student data
    return reply({ error: "ai_unavailable" }, 503);
  }
}
