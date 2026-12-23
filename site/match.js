// Decides which internships the AI may choose from. Plain rules, so it can be tested without a browser or AI.
import { fit } from "./fit.js";
export const words = s => (s || "").toLowerCase().split(/[,;\n]+/).map(w => w.trim()).filter(Boolean);
const cache = new Map();
export function hasSkill(text, w) { // whole words only: "AI" must not match "trainee", and "C" must not match "C++"
  if (!cache.has(w)) cache.set(w, new RegExp(`(^|[^a-z0-9+#])${w.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}(?![a-z0-9+#])`, "i"));
  return cache.get(w).test(text);
}
export const daysTo = (d, today) => Math.round((Date.parse(d) - Date.parse(today)) / 864e5);
const token = amt => { const n = /a month/.test(amt || "") && (amt.replace(/,/g, "").match(/\d+/g) || []).map(Number); return !!n && Math.max(...n) < 4000; }; // "₹1,000–2,000 a month"
export function score(r, me, today) {
  const has = `${r.t}, ${(r.x?.skills || []).join(", ")}`;
  const work = (r.x?.work || []).join(", "), mine = words(me.skills);
  return mine.filter(w => hasSkill(has, w)).length * 5 + mine.filter(w => !hasSkill(has, w) && hasSkill(work, w)).length * 3 + (r.x?.pay?.v === "paid" ? (token(r.x.pay.amt) ? 0 : 2) : 0) - ((r.x?.skills || []).includes("Arabic") && !hasSkill(me.skills || "", "arabic") ? 6 : 0) - Math.max(0, daysTo(today, r.d)) / 20;
}
export function candidates(roles, me, { skip = new Set(), today, max = 12, taste = () => 0 }) {
  const any = !me.field || me.field === "Any field", ambassador = me.field === "Campus ambassador";
  const coop = r => r.n === "Saudi Arabia" && (me.home || "india") === "india" && /co-?op|cooperative/i.test(r.t); // for students at Saudi universities
  const key = r => { const w = r.c.toLowerCase().split(/\s+/); return w[0].length > 6 ? w[0] : w.join(" "); }; // "Honeywell" and "Honeywell Technologies" are one employer
  const ok = roles.filter(r => !coop(r) && !skip.has(r.id) && r.x?.pay?.v !== "commission" && (ambassador || !r.x?.promo) && (!r.e || r.e > today))
    .map(r => ({ r, v: fit(r, me).v })).filter(o => o.v !== "no")
    .map(o => ({ ...o, t: taste(o.r) })).filter(o => o.t !== null) // null: they turned it down
    .map(o => ({ ...o, s: score(o.r, me, today) + o.t + (o.v === "open" ? 3 : 0) })).sort((a, b) => b.s - a.s);
  const employers = new Set(), fields = {}, best = ok.filter(({ r }) => { // recent, not unpaid, one per employer, and no field takes over
    if (r.x?.pay?.v === "unpaid" || (!r.e && daysTo(today, r.d) > 45) || employers.has(key(r)) || (any && (fields[r.f] || 0) >= 3)) return false;
    employers.add(key(r)); fields[r.f] = (fields[r.f] || 0) + 1; return true;
  });
  if (best.length < 5) best.push(...ok.filter(o => !best.includes(o)).slice(0, 5 - best.length)); // little to choose from: relax those rules
  // Gulf posts are nearly always "ask first" for students in India, so they get their own places on a mixed list.
  const gulf = best.filter(o => o.r.n !== "India"), india = best.filter(o => o.r.n === "India"), g = Math.max(max - india.length, Math.min(4, gulf.length));
  return [...india.slice(0, max - Math.min(g, gulf.length)), ...gulf.slice(0, g)].sort((a, b) => b.s - a.s).map(o => o.r);
}
