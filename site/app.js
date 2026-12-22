import { TASKS, parse, pickNumber } from "./prompts.js";
import { flags } from "./scam.js";
import { fit, LABEL } from "./fit.js";
import { PROGRAMMES } from "./programmes.js";

const $ = id => document.getElementById(id);
const esc = v => String(v ?? "").replace(/[&<>"']/g, c => `&#${c.charCodeAt(0)};`);
const link = u => /^https:\/\//.test(u) ? esc(u) : "#";
const GULF = ["UAE", "Saudi Arabia", "Qatar", "Kuwait", "Bahrain", "Oman"];
const FIELDS = ["Any field", "Software", "Data & AI", "Marketing", "Finance", "Design", "People & HR", "Sales", "Operations", "Product", "Core engineering & science", "Hospitality", "Law & policy", "Campus ambassador"];
const PLACES = ["India and the Gulf", "India", "Anywhere in the Gulf", ...GULF, "Bengaluru", "Mumbai", "Delhi NCR", "Hyderabad", "Pune", "Chennai", "Remote"];
const STATUS = ["Saved", "Applied", "Got a reply", "Interview", "Offer", "No reply", "Rejected"];
const REPLIED = ["Got a reply", "Interview", "Offer", "Rejected"];
const INPUTS = ["level", "grad", "exp", "home", "field", "where", "skills", "name", "course", "about"];
const TABS = ["open", "ask", "no", "paid", "pitch"];
const EXPLAIN = {
  open: "The employer's post says someone like you can apply. Where the post has a clear line, we quote it so you can check.",
  ask: "Nothing rules you out, but the post leaves something important unsaid. Ask before you spend time on it.",
  no: "Skip these. The post rules you out, and here is the line that does it.",
  paid: "Structured programmes with published pay that job boards often miss. Checked on the official pages on 22 December 2026.",
  pitch: "No internship is advertised here. These employers posted a job in the last 45 days that says beginners are welcome, so asking about an internship is reasonable. Try the open ones first.",
};

/* ---------- saved state ---------- */
const KEY = "darwaza2";
let state = { me: {}, tracked: [], tab: "open", seen: null };
try {
  const now = JSON.parse(localStorage.getItem(KEY) || "null"), old = JSON.parse(localStorage.getItem("darwaza1") || "null");
  if (now) state = { ...state, ...now };
  else if (old) { // applications saved by the first version still open
    state.me = old.me || {};
    state.tracked = (old.tracked || []).map(t => ({ ...t, status: t.status === "Followed up" ? "Applied" : t.status === "Closed" ? "No reply" : t.status, o: { id: t.id, c: t.o.c, t: t.o.t || t.o.rows[0].t, n: t.o.n, city: t.o.city, f: t.o.rows[0].f, u: t.o.rows[0].u, d: t.o.d, x: {}, pitch: t.o.kind === "pitch" } }));
  }
} catch {}
if (!TABS.includes(state.tab)) state.tab = "open";
const save = () => { try { localStorage.setItem(KEY, JSON.stringify(state)); } catch {} };

/* ---------- AI: Claude inside claude.ai, otherwise our own free endpoint ---------- */
const claudeAI = window.claude?.use ? window.claude.use("sample").catch(() => null) : null;
async function ai(task, data) {
  if (claudeAI) {
    const sample = await Promise.race([claudeAI, new Promise(r => setTimeout(r, 15000, null))]);
    if (!sample) throw new Error("no AI here");
    return parse((await sample(TASKS[task](data))).text);
  }
  const r = await fetch("api/ai", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ task, data }), signal: AbortSignal.timeout(45000) });
  if (!r.ok) throw new Error("AI unavailable");
  return r.json();
}
async function busy(button, text, fn) {
  const old = button.textContent; button.disabled = true; button.textContent = text;
  try { return await fn(); } finally { button.disabled = false; button.textContent = old; }
}
let toastTimer;
function toast(text, undo) {
  const t = $("toast"); t.textContent = text; t.hidden = false;
  if (undo) { const b = document.createElement("button"); b.textContent = "Undo"; b.onclick = () => { undo(); t.hidden = true; }; t.append(b); }
  clearTimeout(toastTimer); toastTimer = setTimeout(() => t.hidden = true, 6000);
}
async function copy(text, done) { try { await navigator.clipboard.writeText(text); toast(done); } catch { toast("Copying is blocked here. Select the text and copy it."); } }

/* ---------- matching ---------- */
let roles = [], pitches = [], fresh = new Set(), shown = 20, picks = {}, loaded = false;
const placeOf = r => [r.city, r.n].filter((v, i, a) => v && a.indexOf(v) === i).join(", ");
const words = s => (s || "").toLowerCase().split(/[,;\n]+/).map(w => w.trim()).filter(w => w.length > 1);
function inPlace(r) {
  const w = state.me.where;
  if (!w || w === PLACES[0]) return true;
  if (w === "Anywhere in the Gulf") return r.n !== "India";
  if (w === "Delhi NCR") return /^(Delhi|Noida|Gurugram|Ghaziabad|Faridabad)/.test(r.city);
  if (w === "Remote") return r.r;
  return r.n === w || r.city.startsWith(w);
}
const found = r => { const has = `${r.t} ${r.c} ${r.city} ${r.n} ${r.f}`.toLowerCase(); return $("find-text").value.toLowerCase().split(/\s+/).every(w => has.includes(w)) && (!$("paid-only").checked || r.x?.pay?.v === "paid"); };
const inField = r => !state.me.field || state.me.field === FIELDS[0] || r.f === state.me.field;
function score(r) {
  const has = `${r.t} ${(r.x?.skills || []).join(" ")}`.toLowerCase(), age = (Date.now() - new Date(r.d)) / 864e5;
  return (picks[r.id] ? 1000 - picks[r.id].rank : 0) + words(state.me.skills).filter(w => has.includes(w)).length * 5 + (r.x?.pay?.v === "paid" ? 2 : 0) + (fresh.has(r.id) ? 2 : 0) - age / 20;
}
function spread(list) { // best first, but no employer fills the page: each repeat drops down
  const n = {};
  return list.map(r => ({ r, s: score(r) })).sort((a, b) => b.s - a.s).map(o => { const k = n[o.r.c] = (n[o.r.c] || 0) + 1; return { r: o.r, s: o.s - (k > 1 && !picks[o.r.id] ? (k - 1) * 4 : 0) }; }).sort((a, b) => b.s - a.s).map(o => o.r);
}
function groups() {
  const g = { open: [], ask: [], no: [], pitch: spread(pitches.filter(r => inPlace(r) && inField(r) && found(r))) };
  for (const r of roles) if (inPlace(r) && inField(r) && found(r)) g[fit(r, state.me).v].push(r);
  for (const k of ["open", "ask", "no"]) g[k] = spread(g[k]);
  return g;
}
const day = d => new Date(d + "T00:00").toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric" });
const say = w => `<p class="say"><b>${esc(w.t)}.</b>${w.q ? ` <q>${esc(w.q)}</q>` : ""}</p>`;
const payOf = r => r.x?.pay?.amt || { paid: "Paid", unpaid: "Unpaid", commission: "Commission only" }[r.x?.pay?.v] || "";
const factRow = r => `<p class="facts small"><span><b>Pay:</b> ${esc(payOf(r) || "Post doesn't say")}</span><span><b>Length:</b> ${esc(r.x?.duration?.v || "Post doesn't say")}</span><span><b>Posted:</b> ${day(r.d)}</span>${r.e ? `<span><b>Apply by:</b> ${day(r.e)}</span>` : ""}${/^unstop/.test(r.s) ? "<span>Listed on Unstop</span>" : ""}</p>`;

function card(r) {
  const kept = state.tracked.some(t => t.id === r.id), f = !r.pitch && fit(r, state.me);
  return `<li><div><h3>${esc(r.t)}${fresh.has(r.id) ? `<span class="new">New</span>` : ""}</h3><p>${esc(r.c)}, ${esc(placeOf(r))}${r.r ? ", remote" : ""}</p>
  ${r.pitch ? say({ t: "Beginners welcome", q: r.q }) : factRow(r) + say(f.why[0]) + (f.v === "ask" && f.why[1] ? say(f.why[1]) : "")}
  ${picks[r.id] ? `<p class="why">${esc(picks[r.id].why)}</p>` : ""}</div>
  <div class="acts"><button class="${f.v === "no" ? "" : "go"}" data-role="${esc(r.id)}">${r.pitch ? "Write a pitch" : f.v === "no" ? "See details" : "Help me apply"}</button><button data-save="${esc(r.id)}" ${kept ? "disabled" : ""}>${kept ? "Saved" : "Save"}</button></div></li>`;
}
const programme = p => `<li><div><h3>${esc(p.name)}</h3><p>${esc(p.place)}</p><p class="say"><b>Pay:</b> ${esc(p.pay)}</p><p class="say"><b>Who:</b> ${esc(p.who)}</p><p class="say"><b>When:</b> ${esc(p.when)}</p></div><div class="acts"><a class="btn go" href="${link(p.url)}" target="_blank" rel="noopener">Official page</a></div></li>`;
function draw() {
  if (!loaded) return;
  const g = groups(), open = PROGRAMMES.filter(p => !p.to || p.to >= localDay());
  const names = { open: LABEL.open, ask: LABEL.ask, no: LABEL.no, paid: "Paid programmes", pitch: "Cold pitch" };
  $("t-pitch").hidden = !g.pitch.length; if (state.tab === "pitch" && !g.pitch.length) state.tab = "open";
  for (const t of TABS) { $("t-" + t).textContent = `${names[t]} (${t === "paid" ? open.length : g[t].length})`; $("t-" + t).setAttribute("aria-selected", state.tab === t); }
  const n = g.open.length + g.ask.length + g.no.length;
  $("count").textContent = n ? `We read ${n} live internship post${n === 1 ? "" : "s"} for this search. ${g.open.length} open to you, ${g.ask.length} to ask about, ${g.no.length} to skip.` : "No live internship posts match this field and place today.";
  $("explain").textContent = EXPLAIN[state.tab];
  const list = state.tab === "paid" ? open : g[state.tab], other = ["open", "ask"].find(t => t !== state.tab && g[t].length);
  $("results").innerHTML = list.slice(0, shown).map(state.tab === "paid" ? programme : card).join("") || `<li><div><h3>Nothing here for this search</h3><p>${other ? `Look in “${LABEL[other]}”, which has ${g[other].length}, or try` : "Try"} another field or place.</p></div></li>`;
  $("more").hidden = list.length <= shown;
}
const find = id => roles.find(r => r.id === id) || pitches.find(r => r.id === id) || state.tracked.find(t => t.id === id)?.o;

/* ---------- one role: facts, message, sample ---------- */
const shareUrl = r => claudeAI ? r.u : `${location.origin}${location.pathname}#role-${r.id}`;
const shareText = r => `${r.t} at ${r.c}, ${placeOf(r)}. ${payOf(r) ? payOf(r) + ". " : ""}${r.x?.duration ? r.x.duration.v + ". " : ""}Check if you can apply: ${shareUrl(r)}`;
function plainKit(r, proof) {
  const me = state.me, x = r.x || {};
  return { basic: true,
    message: `Hello,\n\n${me.name ? `I'm ${me.name}` : "I'm a student"}${me.course ? `, studying ${me.course}` : ""}${me.grad ? `, graduating in ${me.grad}` : ""}. ${proof ? `I made this, which is close to the work in your ${r.t} role: ${proof}\n\n` : ""}${r.pitch ? `I saw your ${r.t} opening, which welcomes beginners. Would the team consider an intern?` : `I'd like to apply for the ${r.t} role in ${placeOf(r)}.`}${me.skills ? ` I can work with ${me.skills}.` : ""}${!r.pitch && r.n !== "India" && (me.home || "india") === "india" ? " Do you arrange the visa for this internship?" : ""}\n\nThank you,\n${me.name || "[Your name]"}`,
    project: { title: `A small ${r.f.toLowerCase()} sample`, steps: ["Read the post and pick one task it names.", `Do a small version of it with public information${x.skills?.length ? `, using ${x.skills[0]}` : ""}.`, "Put it on one page or in one link, with a line on what you'd improve."] },
    questions: [`Why ${r.c}?`, "Tell me about something you made or organised.", "What hours can you work, and from when?"],
    gap: "If you have little experience, one finished sample is stronger than a longer resume." };
}
function drawRole(r, kit) {
  const f = !r.pitch && fit(r, state.me), t = state.tracked.find(t => t.id === r.id), wa = `https://wa.me/?text=${encodeURIComponent(shareText(r))}`;
  $("kt").textContent = r.t; $("ks").textContent = `${r.c}, ${placeOf(r)}`;
  $("kb").innerHTML = `<div class="stack">${f ? `<h3>${LABEL[f.v]}</h3>${f.why.map(say).join("")}${factRow(r)}` : `<h3>Cold pitch</h3><p>No internship is advertised. You're asking if they would take an intern.</p>${r.q ? say({ t: "Beginners welcome", q: r.q }) : ""}`}
   <div class="acts"><a class="btn" href="${link(r.u)}" target="_blank" rel="noopener">Read the full post</a><a class="btn" href="${esc(wa)}" target="_blank" rel="noopener">Share on WhatsApp</a><button id="share">Copy to share</button></div></div>
  <div class="panel stack"><h3>Show, don't tell</h3><label>Link to something you've finished, and what it is (optional)<input id="proof" placeholder="https://… A dashboard I built with public cricket data" value="${esc(t?.proof || "")}"></label><button class="go" id="write">${kit ? "Write it again" : "Write my message with AI"}</button>${kit ? "" : `<p class="small">No sample yet? AI will suggest one you can finish in an afternoon.</p>`}</div>
  ${kit ? `<div class="stack"><h3>Your message</h3>${kit.basic ? "<p>AI is unavailable right now, so this is a basic draft.</p>" : ""}<textarea id="msg" aria-label="Your message"></textarea><div class="acts"><button class="go" id="copy">Copy message</button>${r.pitch ? `<a class="btn" target="_blank" rel="noopener" href="https://www.linkedin.com/search/results/people/?keywords=${encodeURIComponent(`${r.c} ${r.f} ${r.city || r.n}`)}">Find who to send it to</a>` : `<a class="btn" target="_blank" rel="noopener" href="${link(r.u)}">Open the application</a>`}<button id="done">I sent it</button></div></div>
  <div class="stack"><h3>Make this first: ${esc(kit.project?.title)}</h3><ol>${(kit.project?.steps || []).map(s => `<li>${esc(s)}</li>`).join("")}</ol><p>Finish it, paste the link above, and write the message again.</p></div>
  <div class="stack"><h3>Your weak spot</h3><p>${esc(kit.gap)}</p></div>
  <div class="stack"><h3>Practise these questions</h3><ul class="plain">${(kit.questions || []).map(s => `<li>${esc(s)}</li>`).join("")}</ul></div>` : ""}`;
  $("share").onclick = () => copy(shareText(r), "Copied. Send it to a friend.");
  $("write").onclick = () => write(r);
  if (!kit) return;
  $("msg").value = kit.message;
  $("msg").oninput = () => { kit.message = $("msg").value; const t = state.tracked.find(t => t.id === r.id); if (t) { t.kit = kit; save(); } };
  $("copy").onclick = () => copy($("msg").value, "Message copied");
  $("done").onclick = () => { track(r, "Applied", { kit, proof: $("proof").value.trim() }); $("kit").close(); toast("Added to My applications"); };
}
let run = 0;
async function write(r) {
  const mine = ++run, proof = $("proof").value.trim(), x = r.x || {};
  let kit;
  await busy($("write"), "Writing…", async () => {
    try {
      kit = await ai("kit", { student: state.me, company: r.c, place: placeOf(r), pitch: !!r.pitch, role: r.t, proof, facts: [r.q, ...["student", "fresher", "exp", "level", "grad", "duration", "visa"].map(k => x[k]?.q), x.skills?.length ? "Skills: " + x.skills.join(", ") : ""].filter(Boolean).join(" | ") });
      if (typeof kit?.message !== "string" || !Array.isArray(kit.project?.steps) || !Array.isArray(kit.questions)) throw new Error("incomplete");
    } catch { kit = plainKit(r, proof); }
  });
  if (mine !== run || !$("kit").open) return;
  const t = state.tracked.find(t => t.id === r.id); if (t) { t.kit = kit; t.proof = proof; save(); }
  drawRole(r, kit); $("proof").value = proof; $("msg").scrollIntoView({ block: "center" });
}
function openRole(r) { run++; drawRole(r, state.tracked.find(t => t.id === r.id)?.kit); if (!$("kit").open) $("kit").showModal(); $("kit").scrollTop = 0; }

/* ---------- tracker ---------- */
function localDay(add = 0) { const d = new Date(); d.setDate(d.getDate() + add); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`; }
function track(r, status, more = {}) {
  let t = state.tracked.find(t => t.id === r.id);
  if (!t) state.tracked.unshift(t = { id: r.id, o: r });
  Object.assign(t, more, { status }); if (status === "Applied") t.follow = localDay(7);
  save(); draw(); drawTracked();
}
const results = () => { const sent = state.tracked.filter(t => t.status !== "Saved"), back = sent.filter(t => REPLIED.includes(t.status)); return { sent: sent.length, back: back.length, talks: sent.filter(t => ["Interview", "Offer"].includes(t.status)).length }; };
function drawTracked() {
  const s = results(); $("rate").textContent = s.sent ? `${s.back} of ${s.sent} employers replied.` : "Mark an application as applied to start counting replies."; $("copyrate").hidden = !s.sent;
  $("tracked").innerHTML = state.tracked.map(t => `<li><div><h3>${esc(t.o.pitch ? `Pitch: ${t.o.t}` : t.o.t)}</h3><p>${esc(t.o.c)}, ${esc(placeOf(t.o))}</p>${t.status === "Applied" && t.follow ? `<p class="${t.follow <= localDay() ? "tag" : "soft"}">Follow up ${t.follow <= localDay() ? "now" : "on " + day(t.follow)}</p>` : ""}${loaded && !t.o.pitch && t.status === "Saved" && !roles.some(r => r.id === t.id) ? `<p class="tag">No longer in our listings. Check the post is still open.</p>` : ""}</div>
  <div class="acts"><select data-status="${esc(t.id)}" aria-label="Status" style="width:auto">${STATUS.map(s => `<option${s === t.status ? " selected" : ""}>${s}</option>`).join("")}</select><button data-role="${esc(t.id)}">Open</button><button data-drop="${esc(t.id)}">Remove</button></div></li>`).join("") || `<li><div><h3>No applications yet</h3><p>Save an internship and it will appear here.</p></div></li>`;
}

/* ---------- scam check ---------- */
const listOf = a => `<ul class="plain">${a.map(x => `<li>${esc(x)}</li>`).join("")}</ul>`;
function drawFlags(extra = "") {
  const text = $("offer").value.trim(), f = flags(text);
  $("verdict").innerHTML = !text ? "" : `<div class="panel stack">${extra || `<h3>${f.length ? `${f.length} warning ${f.length === 1 ? "sign" : "signs"} so far` : "No common warning signs so far"}</h3>`}${f.length ? listOf(f) : extra ? "" : "<p>That doesn't prove it's real. Check it with the company.</p>"}</div>`;
}

/* ---------- events ---------- */
document.addEventListener("click", e => {
  const b = e.target.closest("button"); if (!b) return;
  const { role, save: keep, drop } = b.dataset;
  if (role) { const r = find(role); if (r) openRole(r); }
  if (keep) { const r = find(keep); if (r) { track(r, "Saved"); toast("Saved to My applications"); } }
  if (drop) { const i = state.tracked.findIndex(t => t.id === drop), [t] = state.tracked.splice(i, 1), redo = () => { save(); draw(); drawTracked(); }; redo(); toast("Removed", () => { state.tracked.splice(i, 0, t); redo(); }); }
});
document.addEventListener("change", e => { const id = e.target.dataset?.status; if (id) track(state.tracked.find(t => t.id === id).o, e.target.value); });
const year = new Date().getFullYear();
$("grad").innerHTML = `<option value="">Choose year</option>` + Array.from({ length: 8 }, (_, i) => `<option>${year - 2 + i}</option>`).join("");
$("field").innerHTML = FIELDS.map(f => `<option>${esc(f)}</option>`).join(""); $("where").innerHTML = PLACES.map(f => `<option>${esc(f)}</option>`).join("");
for (const id of INPUTS) { if (state.me[id]) $(id).value = state.me[id]; $(id).addEventListener("input", () => { state.me[id] = $(id).value; picks = {}; shown = 20; save(); draw(); }); }
for (const t of TABS) $("t-" + t).onclick = () => { state.tab = t; shown = 20; save(); draw(); };
for (const id of ["find-text", "paid-only"]) $(id).addEventListener("input", () => { shown = 20; draw(); });
$("more").onclick = () => { shown += 20; draw(); };
$("kx").onclick = () => $("kit").close(); $("kit").addEventListener("close", () => { run++; if (location.hash.startsWith("#role-")) history.replaceState(null, "", "#find"); });
$("copyrate").onclick = () => { const s = results(); copy(`Darwaza results: ${s.sent} sent, ${s.back} replies, ${s.talks} interviews or offers.`, "Results copied"); };
$("offer").oninput = () => drawFlags();
$("profile").onsubmit = e => { e.preventDefault(); busy($("pick"), "Comparing you with today's posts…", async () => {
  const g = groups(), options = [...g.open, ...g.ask].slice(0, 25);
  if (!options.length) return toast("Nothing to pick from. Try another field or place.");
  try {
    const got = await ai("picks", { student: state.me, options: options.map((r, i) => ({ id: "o" + i, text: `${r.t} | ${r.c} | ${placeOf(r)} | ${LABEL[fit(r, state.me).v]} | ${fit(r, state.me).why.map(w => w.t).join(", ")} | ${(r.x.skills || []).join(", ")}` })) });
    picks = {}; (got.picks || []).slice(0, 5).forEach((p, i) => { const r = options[pickNumber(p?.id)]; if (r && typeof p.why === "string" && !picks[r.id]) picks[r.id] = { why: p.why, rank: i }; });
    const n = Object.keys(picks); if (!n.length) throw new Error("no picks");
    const a = n.filter(id => g.open.some(r => r.id === id)).length; state.tab = a ? "open" : "ask";
    toast(`Your picks are at the top. Open to you: ${a}. Ask first: ${n.length - a}.`);
  } catch { toast("AI is unavailable right now. These are sorted by your answers and skills."); }
  draw(); $("t-open").scrollIntoView({ block: "start" });
}); };
$("fill").onclick = () => { const resume = $("about").value.trim(); if (resume.length < 40) return toast("Paste your resume text first"); busy($("fill"), "Reading your resume…", async () => {
  try { const r = await ai("resume", { resume }), keys = ["name", "course", "skills", "about"], before = { ...state.me };
    const put = m => { for (const k of keys) $(k).value = state.me[k] = m[k] || ""; save(); draw(); };
    put(Object.fromEntries(keys.map(k => [k, typeof r[k] === "string" && r[k] ? r[k] : before[k]]))); toast("Details filled in. Please check them.", () => put(before));
  } catch { toast("AI is unavailable right now. You can type your details instead."); } }); };
$("check").onclick = () => { const offer = $("offer").value.trim(); if (!offer) return toast("Paste an offer first"); busy($("check"), "Checking…", async () => {
  try { const r = await ai("scam", { offer }); if ($("offer").value.trim() !== offer) return;
    const f = flags(offer), v = ["Likely scam", "Be careful", "No obvious red flags"].includes(r.verdict) ? r.verdict : "Be careful";
    drawFlags(`<h3>${f.length && v === "No obvious red flags" ? "Be careful" : v}</h3>${listOf(Array.isArray(r.reasons) ? r.reasons : [])}<p><b>Ask them:</b> ${esc(r.reply)}</p>${f.length ? "<p><b>Also spotted by our rules:</b></p>" : ""}`);
  } catch { drawFlags(); toast("AI is unavailable right now, so only the basic check ran."); } }); };
function route() {
  const h = location.hash.slice(1), v = ["my-applications", "scam-check"].includes(h) ? h : "find";
  for (const s of ["find", "my-applications", "scam-check"]) { $("v-" + s).hidden = s !== v; const a = document.querySelector(`nav a[href="#${s}"]`); s === v ? a.setAttribute("aria-current", "page") : a.removeAttribute("aria-current"); }
  if (h.startsWith("role-")) { if (!loaded) return; const r = find(h.slice(5)); r ? openRole(r) : toast("That internship is no longer listed. Here are today's."); }
  else scrollTo(0, 0);
}
addEventListener("hashchange", route); route(); drawTracked();
addEventListener("claude:export", e => { const g = groups(); e.detail.setRows("#results", ["open", "ask", "no"].flatMap(k => g[k].map(r => ({ Verdict: LABEL[k], Role: r.t, Company: r.c, Place: placeOf(r), Why: fit(r, state.me).why.map(w => w.t).join("; "), Link: r.u })))); });

try {
  const res = await fetch("jobs.json"); if (!res.ok) throw new Error(res.status);
  const d = await res.json(); roles = d.internships.filter(r => !r.e || r.e >= localDay()); pitches = d.pitches.map(r => ({ ...r, pitch: true })); loaded = true;
  if (state.seen) { const was = new Set(state.seen); fresh = new Set(roles.filter(r => !was.has(r.id)).map(r => r.id)); if (fresh.size) toast(`${fresh.size} new internship${fresh.size === 1 ? "" : "s"} since your last visit`); }
  state.seen = roles.map(r => r.id); save(); $("door").classList.add("open"); draw(); drawTracked(); route();
} catch (e) { console.error(e); $("count").textContent = "Today's internships didn't load. Please refresh the page."; }
