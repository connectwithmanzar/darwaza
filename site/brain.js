// The rules around the AI: what it is told about a student, what they turned down, and which of its claims we let through.
import { hasSkill } from "./match.js";
import { fit, LABEL } from "./fit.js";
import { pickNumber } from "./prompts.js";

export const TOOLS = "python,java,javascript,typescript,react,node.js,sql,excel,powerpoint,figma,canva,photoshop,illustrator,autocad,matlab,tableau,power bi,machine learning,docker,kubernetes,linux,verilog,android,ios,flutter,unity,maya,blender,premiere,tally,seo,copywriting,arabic,hindi,tamil,kannada,telugu,malayalam,c++,django,flask,angular,aws,azure,solidworks,wordpress,html,css,mongodb,tensorflow,pytorch,sap,photography,video editing".split(",");
const ORDINARY = new Set("excel react unity maya blender flask angular premiere tally sap".split(" ")); // also plain words, so AI must write them with a capital
const names = (text, t) => hasSkill(text, t) && (!ORDINARY.has(t) || new RegExp(`\\b(${t[0].toUpperCase()}${t.slice(1)}|${t.toUpperCase()})\\b`).test(text));
const full = s => s.replace(/\bml\b/gi, "ML, machine learning").replace(/\bjs\b/gi, "JS, javascript").replace(/\breact\.?js\b/gi, "react").replace(/\bnode\b(?!\.js)/gi, "node.js").replace(/\bms excel\b/gi, "excel");
export const studentText = me => full([me.skills, me.course, me.about].filter(Boolean).join(", "));
export const roleText = r => [r.t, r.c, ...(r.x?.work || []), ...(r.x?.skills || []), ...["student", "fresher", "exp", "level", "grad", "duration", "visa", "pay"].map(k => r.x?.[k]?.q)].filter(Boolean).join(", ");
const numbers = s => (String(s).match(/\d[\d,.]*/g) || []).map(n => n.replace(/[,.]/g, "").replace(/^0+/, "")).filter(Boolean);

// One AI reason. It is dropped if it credits the student with something they never told us, or uses a number that is not in the post.
export function honestWhy(why, me, r, extra = "") {
  const mine = studentText(me), role = roleText(r), known = `${mine}, ${me.field || ""}, ${me.grad || ""}, ${role}, ${extra}`;
  if (!why || /\bo\d+\b/.test(why)) return false;
  for (const t of TOOLS) if (names(why, t)) {
    if (!hasSkill(known, t)) return false;
    if (!hasSkill(mine, t) && new RegExp(`\\b(your|you (have|know|use|can|already))\\b[^.;,]{0,40}${t.replace(/[.+]/g, "\\$&")}`, "i").test(why)) return false;
  }
  const studies = why.match(/\b(?:you(?:'re| are)? (?:study|studying|studied|major(?:ing)? in)|your (?:studies|degree|course|coursework|background) in|as an? )\s*([a-z&/ .-]+?)(?: student\b|,|\.|;| and | which | so | at |$)/i);
  if (studies && !/^(student|beginner|fresher|graduate|intern)/i.test(studies[1]) && !studies[1].toLowerCase().split(/[^a-z]+/).some(w => w.length > 3 && !/^(year|final|first|second|third|student|college|this|with|that)$/.test(w) && mine.toLowerCase().includes(w.slice(0, 6)))) return false;
  const owned = why.match(/(?:\bthe|\byour|\buses|\busing) ([a-z0-9&,+#./ -]+?) you(?:'ve| have)? (?:already )?(?:have|know|got|gave|learnt|learned)\b/i); // "the finance skills you already have"
  if (owned && !owned[1].split(/,| and | & /).every(part => part.toLowerCase().replace(/[^a-z0-9+#. ]/g, "").split(/\s+/).some(w => w.length > 1 && !/^(the|your|skills?|knowledge|experience|basic|some|in|of|background)$/.test(w) && mine.toLowerCase().includes(w.slice(0, 7))))) return false;
  if (!mine.trim() && /\byour (\w+ )?(skills?|experience|background|knowledge|coursework|degree in|projects?|expertise|passion|studies)\b/i.test(why)) return false;
  if (!(+me.exp > 0) && !/\b(experience|worked|intern)/i.test(me.about || "") && /\byour (\w+ ){0,2}experience\b/i.test(why)) return false;
  const seen = new Set(numbers(known)); return numbers(why).every(n => seen.has(n));
}
// Honest is not enough: "you know Python" helps nobody. A useful reason is a full sentence that names something in the work itself, and never argues against its own pick.
const stem = s => new Set((s.toLowerCase().match(/[a-z+#]{4,}/g) || []).filter(w => !COMMON.has(w)).map(w => w.slice(0, 6)));
const COMMON = new Set("this that with your you're will would have from into role post work working intern interns internship internships student students program programme company team paid month months apply applying open india gulf dubai help support assist assisting need needs want wants using skills skill experience about their they them which where also good great learn based level field".split(" "));
export function usefulWhy(why, r) {
  if (why.trim().split(/\s+/).length < 8 || /\b(different (field|kind|area)|not (a )?(match|relevant|related|your)|does ?n[o']t (match|fit|suit)|unrelated|outside your|although|however)\b/i.test(why)) return false;
  const work = r.x?.work?.length || r.x?.skills?.length ? [...(r.x.work || []), ...(r.x.skills || [])].join(", ") : r.t, has = stem(work), said = stem(why), short = (r.x?.skills || []).some(s => names(why, s.toLowerCase()));
  return short || [...said].some(w => has.has(w) && !stem(`${r.c}, ${placeOf(r)}`).has(w));
}
// The reason we write ourselves when the AI's is missing or was dropped. Every word comes from the post or the student.
export function ownWhy(r, me) {
  const text = roleText(r), hit = (me.skills || "").split(/[,;\n]+/).map(w => w.trim()).filter(w => w && hasSkill(text, w.toLowerCase())).slice(0, 3);
  const a = hit.length ? `The post mentions ${hit.join(hit.length > 2 ? ", " : " and ")}, which you listed.` : "", b = r.x?.work?.[0] ? `The work: “${r.x.work[0]}”` : "";
  return [a, b].filter(Boolean).join(" ");
}
// Things in an AI message the student should check, because neither their details nor the post contain them.
export function doubts(message, me, r, proof = "") {
  const known = [studentText(me), me.name, me.grad, proof, roleText(r), r.city, r.n, r.x?.duration?.v].filter(Boolean).join(", "), out = [];
  const tools = TOOLS.filter(t => names(message, t) && !hasSkill(`${studentText(me)}, ${proof}`, t));
  if (tools.length) out.push(`It mentions ${tools.map(t => message.match(new RegExp(t.replace(/[.+]/g, "\\$&"), "i"))[0]).join(", ")}, which isn't in your details.`);
  const seen = new Set(numbers(known)), odd = [...new Set(numbers(message))].filter(n => !seen.has(n));
  if (odd.length) out.push(`It uses a number we can't trace: ${odd.join(", ")}.`);
  if (/\[[^\]]+\]/.test(message)) out.push("It has a blank in square brackets for you to fill in.");
  const links = message.match(/https?:\/\/\S+|\S+@\S+\.\w+/g) || []; if (links.some(l => !proof.includes(l.replace(/[).,]+$/, "")))) out.push("It has a link or email address you didn't give.");
  if (proof && /https?:\/\/\S+/.test(proof) && !message.includes(proof.match(/https?:\/\/[^\s,]+/)[0])) out.push("It left out the link to your work.");
  if (!(+me.exp > 0) && !/experience|worked|intern/i.test(me.about || "") && /\b(my|i have|with) [^.]{0,30}(years?|months?) of [^.]{0,20}experience/i.test(message)) out.push("It claims work experience you didn't mention.");
  return out;
}

/* ---------- what the student turned down ---------- */
export const NOPES = { work: "Wrong kind of work", place: "Wrong place", pay: "Pay too low", company: "Not this company" };
const DULL = new Set("intern interns internship internships trainee trainees program programme summer winter graduate apprentice associate executive junior months month paid remote india dubai with and for the".split(" "));
const topic = t => [...new Set(t.toLowerCase().split(/[^a-z+#]+/).filter(w => w.length > 2 && !DULL.has(w)))];
export function taste(noped = [], liked = []) { // returns points to add to a role's score, and null when it should never be picked
  const bad = {}, good = {}, cities = new Set(), firms = new Set(), ids = new Set(noped.map(n => n.id)); let pay = 0;
  for (const n of noped) {
    if (n.why === "work") for (const w of topic(n.t)) bad[w] = (bad[w] || 0) + 1;
    if (n.why === "place") cities.add(n.city || n.n); if (n.why === "company") firms.add(n.c.toLowerCase()); if (n.why === "pay") pay++;
  }
  for (const r of liked) for (const w of topic(r.t)) good[w] = (good[w] || 0) + 1;
  return r => {
    if (ids.has(r.id) || firms.has(r.c.toLowerCase())) return null;
    const ws = topic(r.t), sum = (o, cap) => Math.min(cap, ws.reduce((n, w) => n + (o[w] || 0), 0));
    return sum(good, 3) * 1.5 - sum(bad, 4) * 3 - (cities.has(r.city || r.n) ? 8 : 0) - (pay && r.x?.pay?.v !== "paid" ? 4 : 0);
  };
}

/* ---------- what we send the AI, and what we accept back ---------- */
export const placeOf = r => [r.city, r.n].filter((v, i, a) => v && a.indexOf(v) === i).join(", ");
export const payOf = r => r.x?.pay?.amt || { paid: "Paid", unpaid: "Unpaid", commission: "Commission only" }[r.x?.pay?.v] || "";
export function pickRequest(options, me, noped = []) {
  return { student: { ...me, name: "", about: (me.about || "").slice(0, 3500) },
    nope: noped.slice(-6).map(n => `${n.t.slice(0, 60)} (${NOPES[n.why].toLowerCase()})`).join("; "),
    options: options.map((r, i) => { const f = fit(r, me); return { id: "o" + i, text: [r.t.slice(0, 90), (r.x?.work || []).join("; ").slice(0, 300) || "work not described", r.c.slice(0, 40), placeOf(r), LABEL[f.v], f.why.map(w => w.t).slice(0, 2).join(", "), (r.x?.skills || []).slice(0, 6).join(", "), payOf(r) || "pay not given", r.e || "no last date"].map(v => v.replace(/\|/g, "/")).join(" | ") }; }) };
}
export function readPicks(res, options, me, request, want = 5) { // own: true means the reason is ours, because the AI's was not backed by the facts
  const got = [];
  for (const p of res.picks || []) {
    const i = pickNumber(p?.id), r = options[i]; if (!r || got.some(g => g.id === r.id)) continue;
    const why = typeof p.why === "string" ? p.why.trim() : "";
    got.push(honestWhy(why, me, r, request.options[i].text) && usefulWhy(why, r) ? { id: r.id, ai: true, why } : { id: r.id, ai: true, own: true, why: ownWhy(r, me) });
  }
  return got.slice(0, want);
}
