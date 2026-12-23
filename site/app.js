import { TASKS, parse } from "./prompts.js";
import { NOPES, doubts, ownWhy, payOf, pickRequest, placeOf, readPicks, taste } from "./brain.js";
import { candidates, daysTo, score as base } from "./match.js";
import { flags } from "./scam.js";
import { fit, LABEL } from "./fit.js";
import { joined, remember, trial } from "./send.js";
import { GULF_ON, PACKS, rupees } from "./trial.js";
import { calm, countTo, mine, morph, still, typing } from "./motion.js";
import { PROGRAMMES } from "./programmes.js";

const $ = id => document.getElementById(id);
const esc = v => String(v ?? "").replace(/[&<>"']/g, c => `&#${c.charCodeAt(0)};`);
const link = u => /^https:\/\//.test(u) ? esc(u) : "#";
const GULF = ["UAE", "Saudi Arabia", "Qatar", "Kuwait", "Bahrain", "Oman"];
const FIELDS = ["Any field", "Software", "Data & AI", "Marketing", "Finance", "Design", "People & HR", "Sales", "Operations", "Product", "Core engineering & science", "Hospitality", "Law & policy", "Campus ambassador"];
const CITIES = ["Bengaluru", "Mumbai", "Delhi NCR", "Hyderabad", "Pune", "Chennai", "Remote"], PLACES = [...(GULF_ON ? ["India and the Gulf", "India", "Anywhere in the Gulf", ...GULF] : ["India"]), ...CITIES];
const STATUS = ["Saved", "Applied", "Got a reply", "Interview", "Offer", "No reply", "Rejected"];
const REPLIED = ["Got a reply", "Interview", "Offer", "Rejected"];
const INPUTS = ["level", "grad", "exp", "home", "field", "where", "skills", "name", "course", "about"];
const TABS = ["open", "ask", "no", "paid", "pitch"], VIEWS = ["find", "apply-here", "my-applications", "scam-check", "picks", "get-ready"];
const EXPLAIN = {
  open: "The post says students or beginners like you can apply, and we found nothing that rules you out.",
  ask: "Nothing rules you out, but something important is unclear. Ask the employer before you spend time on it.",
  no: "The post asks for something you don't have. We show the employer's line so you can check.",
  paid: "Programmes with published pay that job boards often miss. Checked on the official pages on 22 December 2026.",
  pitch: "No internship is advertised here. These employers have a job open to beginners, so you can ask if they take interns.",
};

/* ---------- saved state ---------- */
const KEY = "darwaza2";
let state = { me: {}, tracked: [], tab: "open", seen: null, picks: null, nope: [], skip: [], help: null, ai: "" };
try {
  const now = JSON.parse(localStorage.getItem(KEY) || "null"), old = JSON.parse(localStorage.getItem("darwaza1") || "null");
  if (now) state = { ...state, ...now };
  else if (old) { // applications saved by the first version still open
    state.me = old.me || {};
    state.tracked = (old.tracked || []).map(t => ({ ...t, status: t.status === "Followed up" ? "Applied" : t.status === "Closed" ? "No reply" : t.status, o: { id: t.id, c: t.o.c, t: t.o.t || t.o.rows[0].t, n: t.o.n, city: t.o.city, f: t.o.rows[0].f, u: t.o.rows[0].u, d: t.o.d, x: {}, pitch: t.o.kind === "pitch" } }));
  }
} catch {}
if (!TABS.includes(state.tab)) state.tab = "open";
if (!GULF_ON) { if (state.me.where && !PLACES.includes(state.me.where)) state.me.where = PLACES[0]; if (state.me.home) state.me.home = "india"; }
const save = () => { try { localStorage.setItem(KEY, JSON.stringify(state)); } catch {} };

/* ---------- AI: Claude inside claude.ai, otherwise our own free endpoint ---------- */
const claudeAI = window.claude?.use ? window.claude.use("sample").catch(() => null) : null;
async function ai(task, data) {
  if (claudeAI) {
    const sample = await Promise.race([claudeAI, new Promise(r => setTimeout(r, 15000, null))]);
    if (!sample) throw new Error("no AI here");
    return parse((await sample(TASKS[task](data))).text);
  }
  const r = await fetch("api/ai", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ task, data, ...(task === "kit" ? { token: joined()?.token } : {}) }), signal: AbortSignal.timeout(45000) });
  if (!r.ok) throw Object.assign(new Error("AI unavailable"), { busy: r.status === 429, locked: r.status === 402 });
  return r.json();
}
const AI_BUSY = "Too many AI requests came from your network in the last hour. Please try again later.";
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

const member = () => !!claudeAI || !!joined();
const joinLink = r => `join.html${r ? `?next=${encodeURIComponent(r.id)}` : ""}`;

/* ---------- matching ---------- */
let everything = [], roles = [], pitches = [], fresh = new Set(), shown = 20, loaded = false;
function inPlace(r, w = state.me.where) {
  if (!w || w === PLACES[0]) return true;
  if (w === "Anywhere in the Gulf") return r.n !== "India";
  if (w === "Delhi NCR") return /^(Delhi|Noida|Gurugram|Ghaziabad|Faridabad)/.test(r.city);
  if (w === "Remote") return r.r;
  return r.n === w || r.city.startsWith(w);
}
const HIGH = 10000, high = r => { const p = r.x?.pay?.amt || "", n = /₹.*a month/.test(p) && p.match(/\d[\d,]*/); return !!n && +n[0].replace(/,/g, "") >= HIGH; };   // the lowest pay in the post counts, so a range can't mislead
// The best-paid internships come with a package. Ones companies post here stay open to everyone, because those companies want applicants.
const locked = r => high(r) && r.s !== "darwaza" && !canWrite();
function gate() { roles = everything.filter(r => !locked(r)); const n = everything.filter(locked).length; for (const id of ["v-high", "m-high"]) { $(id).hidden = !n; $(id).querySelector("b").textContent = n; } if (!canWrite()) $("high-only").checked = false; $("high-only").parentElement.hidden = !canWrite(); }
const found = r => { const has = `${r.t} ${r.c} ${r.city} ${r.n} ${r.f}`.toLowerCase(); return $("find-text").value.toLowerCase().split(/\s+/).every(w => has.includes(w)) && (!$("paid-only").checked || r.x?.pay?.v === "paid") && (!$("high-only").checked || high(r)); };
const inField = r => !state.me.field || state.me.field === FIELDS[0] || r.f === state.me.field;
const score = r => base(r, state.me, localDay()) + (fresh.has(r.id) ? 2 : 0);
function spread(list) { // best first, but no employer fills the page: each repeat drops down
  const n = {};
  return list.map(r => ({ r, s: score(r) })).sort((a, b) => b.s - a.s).map(o => { const k = n[o.r.c] = (n[o.r.c] || 0) + 1; return { r: o.r, s: o.s - (k - 1) * 4 }; }).sort((a, b) => b.s - a.s).map(o => o.r);
}
function groups() {
  const g = { open: [], ask: [], no: [], direct: roles.filter(r => r.s === "darwaza"), pitch: spread(pitches.filter(r => inPlace(r) && inField(r) && found(r))) };
  for (const r of roles) if (inPlace(r) && inField(r) && found(r)) g[fit(r, state.me).v].push(r);
  for (const k of ["open", "ask", "no"]) g[k] = spread(g[k]);
  return g;
}
const day = d => new Date(d + "T00:00").toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric" });
const short = d => new Date(d + "T00:00").toLocaleDateString("en-GB", { day: "numeric", month: "short" });
const say = w => `<p><b>${esc(w.t)}.</b>${w.q ? ` <q>${esc(w.q)}</q>` : ""}</p>`;
const payRow = r => { const p = payOf(r), l = r.x?.duration?.v; return p || l ? `<p><span class="pay">${esc(p || "Pay not given")}</span> · ${esc(l || "Length not given")}</p>` : `<p class="soft">Pay and length not given</p>`; };
function dateRow(r, full) {
  const n = r.e ? daysTo(r.e, localDay()) : 99, by = !r.e ? "" : n > 3 ? `Apply by ${short(r.e)}` : `<span class="soon">${n < 1 ? "Closes today" : n === 1 ? "Closes tomorrow" : `Closes in ${n} days`}</span>`;
  return `<p class="soft small">${[by, full || !r.e ? `Posted ${short(r.d)}` : "", r.s === "darwaza" ? "Posted on First Break by the company" : /^unstop/.test(r.s) ? "Listed on Unstop" : full ? "From the employer's careers page" : ""].filter(Boolean).join(" · ")}</p>`;
}
const chip = v => `<span class="chip ${v === "open" ? "" : v}">${LABEL[v]}</span>`;

const initials = c => c.replace(/[^\p{L}\p{N} ]/gu, " ").trim().split(/\s+/).slice(0, 2).map(w => w[0]).join("").toUpperCase();
const tile = r => `<span class="tile" data-f="${esc(r.f)}" aria-hidden="true"><b>${esc(initials(r.c))}</b></span>`;
const HEART = `<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 20C5 15 3 12 3 8.500A4.500 4.500 0 0 1 12 7a4.500 4.500 0 0 1 9 1.500C21 12 19 15 12 20Z"/></svg>`;
function card(r, pick, own) { // pick: { why } when this card is one of the AI picks. The title is the button, and it covers the whole card
  const kept = state.tracked.some(t => t.id === r.id), f = !r.pitch && fit(r, state.me), isNew = (r.s === "darwaza" && !own ? `<span class="chip new">Apply here</span>` : "") + (fresh.has(r.id) ? `<span class="chip new">New</span>` : "");
  const line = r.pitch ? { t: "Beginners welcome", q: r.q } : f.why[0], n = r.e ? daysTo(r.e, localDay()) : 99, len = r.x?.duration?.v;
  const when = !r.e ? `Posted ${short(r.d)}` : n > 3 ? `Apply by ${short(r.e)}` : `<span class="soon">${n < 1 ? "Closes today" : n === 1 ? "Closes tomorrow" : `Closes in ${n} days`}</span>`;
  return `<li data-f="${esc(r.f)}">${pick || isNew ? `<p class="chips">${pick ? chip(f.v) : ""}${isNew}</p>` : ""}<div class="who">${tile(r)}<div><p>${esc(r.c)}</p><h3><button class="cover" data-role="${esc(r.id)}">${esc(r.t)}</button></h3></div></div>
  ${pick?.why ? `<p class="why"><b>${pick.own ? "Why it fits:" : "Why AI picked this:"}</b> ${esc(pick.why)}</p>` : ""}
  <div class="facts"><div>${r.pitch ? "" : `<p><b>${esc(payOf(r) || "Pay not given")}</b>${len ? ` • ${esc(len)}` : ""}</p>`}<p class="soft">${esc(placeOf(r))}${r.r ? " • Remote" : ""}${r.pitch ? "" : ` • ${when}`}</p>${r.pitch || f.v !== "open" ? `<div class="clip">${say(line)}</div>` : `<p class="yes">${esc(line.t)}</p>`}</div>${member() ? `<button class="heart" data-save="${esc(r.id)}" aria-label="${kept ? "Saved" : `Save ${esc(r.t)}`}" ${kept ? "disabled" : ""}>${HEART}</button>` : ""}</div>
  ${own || pick ? `<div class="acts">${own ? `<button class="go" data-role="${esc(r.id)}">${state.tracked.some(t => t.id === r.id && t.token) ? "You applied" : "See details and apply"}</button>` : ""}${pick ? `<button class="link" data-nope="${esc(r.id)}" aria-expanded="false">Not for me</button>` : ""}</div>` : ""}</li>`;
}
const programme = p => `<li><h3>${esc(p.name)}</h3><p class="soft">${esc(p.place)}</p><p><b>Pay:</b> ${esc(p.pay)}</p><p><b>Who:</b> ${esc(p.who)}</p><p><b>When:</b> ${esc(p.when)}</p><div class="acts"><a class="btn" href="${link(p.url)}" target="_blank" rel="noopener">Open official page</a></div></li>`;
function draw() {
  if (!loaded) return;
  if (!member()) { drawDirect(roles.filter(r => r.s === "darwaza")); return drawVisitor(); }
  const g = groups(), open = PROGRAMMES.filter(p => (GULF_ON || !p.gulf) && (!p.to || p.to >= localDay()));
  $("t-pitch").hidden = !g.pitch.length; if (state.tab === "pitch" && !g.pitch.length) state.tab = "open";
  for (const t of ["open", "ask", "no"]) { $("t-" + t).textContent = `${LABEL[t]} ${g[t].length}`; $("t-" + t).setAttribute("aria-selected", state.tab === t); }
  drawDirect(g.direct);
  $("t-paid").textContent = `Paid programmes (${open.length})`; $("t-pitch").textContent = `Ask for an internship (${g.pitch.length})`;
  for (const t of ["paid", "pitch"]) $("t-" + t).setAttribute("aria-pressed", state.tab === t);
  const n = g.open.length + g.ask.length + g.no.length;
  drawDeck(g);
  $("count").textContent = n ? `${n.toLocaleString("en-IN")} ${n === 1 ? "internship matches" : "internships match"} your search` : "No internships match your search today";
  $("explain").textContent = EXPLAIN[state.tab]; $("last").hidden = !savedPicks().length;
  const list = state.tab === "paid" ? open : g[state.tab], other = ["open", "ask"].find(t => t !== state.tab && g[t].length);
  $("results").innerHTML = list.slice(0, shown).map(r => state.tab === "paid" ? programme(r) : card(r)).join("") || `<li><h3>Nothing here for this search</h3><p>${other ? `Look in “${LABEL[other]}”, which has ${g[other].length}, or try` : "Try"} another field or place.</p></li>`;
  $("more").hidden = list.length <= shown;
}

/* ---------- visitors: search first, then a page of cards, fields and places ---------- */
const NICK = { "Core engineering & science": "Engineering", "Law & policy": "Law" }, SHOW = 9, look = { f: "", p: "" }, UG = { level: "ug", exp: "0", home: "india" };
const stillLabel = () => $("still").textContent = calm() ? "Play motion" : "Pause motion"; $("still").onclick = () => { still(!calm()); stillLabel(); };
const rank = new Map(), rankOf = r => { if (!rank.has(r.id)) rank.set(r.id, base(r, UG, localDay()) + (r.s === "darwaza" ? 900 : 0) + (fit(r, UG).v === "open" ? 60 : 0) + (r.x?.pay?.amt ? 30 : 0)); return rank.get(r.id); };
function mixed(list) { // no company twice, and at most two from one field, until there is nothing else to show
  const a = [], b = [], n = {}; for (const r of list) (a.length < SHOW && !a.some(x => x.c === r.c) && (look.f || (n[r.f] || 0) < 2) ? (n[r.f] = (n[r.f] || 0) + 1, a) : b).push(r); return [...a, ...b].slice(0, SHOW);
}
function drawListing() {
  const words = $("q").value.toLowerCase().split(/\s+/), list = roles.filter(r => (!look.f || r.f === look.f) && inPlace(r, look.p) && words.every(w => `${r.t} ${r.c} ${r.city} ${r.n} ${r.f}`.toLowerCase().includes(w))).sort((a, b) => rankOf(b) - rankOf(a));
  $("v-title").innerHTML = `${look.f ? `<em>${esc(NICK[look.f] || look.f)}</em> internships` : look.p === "Remote" ? "<em>Remote</em> internships" : "Internships"}${look.p === "Remote" ? look.f ? ", <em>remote</em>" : "" : ` in <em>${esc((look.p || PLACES[0]).replace("Anywhere in", ""))}</em>`}${look.f || look.p ? ` <button class="clear" id="clear">Clear</button>` : ""}`;
  countTo($("v-count"), list.length, n => `${n.toLocaleString("en-IN")} ${n === 1 ? "internship" : "internships"} open`);
  $("taste").innerHTML = mixed(list).map((r, i) => card(r).replace("<li ", `<li style="--i:${i}" `)).join("") || `<li><h3>Nothing matches that today</h3><p>Try fewer words, or pick a field below. New internships arrive every morning.</p></li>`;
  $("v-more").innerHTML = list.length > SHOW ? `<a href="join.html${look.f ? `?field=${encodeURIComponent(look.f)}` : ""}">Join free to see all ${list.length.toLocaleString("en-IN")}</a>` : "";
}
function drawVisitor() {
  if (!loaded) return; drawListing();
  const tiles = (id, key, all, has, art) => { $(id).innerHTML = all.map(v => [v, roles.filter(r => has(r, v)).length]).filter(x => x[1]).sort((a, b) => b[1] - a[1]).slice(0, 12).map(([v, n], i) => `<li style="--i:${i}"><button data-${key}="${esc(v)}" data-f="${key === "lookf" ? esc(v) : ""}">${art}<span>${esc(NICK[v] || v)}</span><small>${n.toLocaleString("en-IN")}</small></button></li>`).join(""); };
  tiles("fields", "lookf", FIELDS.slice(1), (r, v) => r.f === v, `<i class="mini" aria-hidden="true"></i>`);
  tiles("places", "lookp", [...(GULF_ON ? GULF : []), ...CITIES], (r, v) => inPlace(r, v), `<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 21c5-5.500 7-8.500 7-11.500a7 7 0 0 0-14 0C5 12.500 7 15.500 12 21ZM12 12a2.500 2.500 0 1 0 0-5 2.500 2.500 0 0 0 0 5Z"/></svg>`);
  if (!$("ticker").hidden) return; const seen = new Set(), paid = roles.filter(r => r.x?.pay?.amt && fit(r, UG).v === "open").sort((a, b) => rankOf(b) - rankOf(a)).filter(r => !seen.has(r.c) && seen.add(r.c));
  const run = paid.slice(0, 16).map(r => `<li data-f="${esc(r.f)}">${esc(r.t.slice(0, 44))} <small>${esc(payOf(r))}</small></li>`).join(""); $("ticker").querySelector("ul").innerHTML = run + run; $("ticker").hidden = !run; stillLabel();
  const mix = new Set(); $("scene").innerHTML = paid.filter(r => !mix.has(r.f) && mix.add(r.f)).slice(0, 3).map(r => `<li>${tile(r)}<div><b>${esc(r.t)}</b><small>${esc(payOf(r))}</small></div></li>`).join("");
}
$("q").addEventListener("input", drawListing);
$("visitor").addEventListener("click", e => { const b = e.target.closest("[data-lookf],[data-lookp],#clear"); if (!b) return;
  if (b.id === "clear") look.f = look.p = ""; else if ("lookf" in b.dataset) look.f = b.dataset.lookf; else look.p = b.dataset.lookp;
  if (b.id !== "clear") $("q").value = ""; morph(() => { drawListing(); $("listing").scrollIntoView({ block: "start" }); }); });
typing($("q"), ["marketing", "data intern", "finance mumbai", "software remote", "design"]);

const HUES = ["#ffb700", "#8ec5ff", "#ff9e6d", "#c3b1ff", "#f1e3c6", "#8fdcf0"], hue = r => HUES[parseInt(String(r.id).replace(/\W/g, "").slice(-4), 36) % HUES.length];
/* ---------- members: swipe through the best matches ---------- */
let deck = [];
const payFirst = l => { const top = l.slice(0, 60), paid = r => !!r.x?.pay?.amt; return [...top.filter(paid), ...top.filter(r => !paid(r)), ...l.slice(60)]; };   // among the best matches, posts that say what they pay come first
const nextUp = g => { const skip = new Set([...state.skip, ...state.nope.map(n => n.id), ...state.tracked.map(t => t.id)]), ok = r => !skip.has(r.id), able = new Set([...g.open, ...g.ask]); return [...g.direct.filter(r => able.has(r)), ...payFirst(g.open.filter(r => r.s !== "darwaza")), ...g.ask.filter(r => r.s !== "darwaza")].filter(ok); };
function drawDeck(g) {
  const name = joined()?.form?.name?.trim().split(" ")[0]; $("hi").textContent = `${g.open.length.toLocaleString("en-IN")} ${g.open.length === 1 ? "internship is" : "internships are"} open${name ? `, ${name}` : ""}`;
  $("lead").textContent = g.open.length ? "Swipe right to save, left to skip. These posts say students like you can apply." : "Nothing fits these choices today. Try another field or place below.";
  deck = nextUp(g); const top = deck.slice(0, 3), ids = top.map(r => r.id).join(); $("swb").hidden = !top.length;
  if ($("deck").dataset.ids === ids && ids) return; $("deck").dataset.ids = ids;
  $("deck").innerHTML = top.reverse().map((r, i) => { const last = i === top.length - 1, f = fit(r, state.me), n = r.e ? daysTo(r.e, localDay()) : 99; return `<article class="sw" style="--f:${hue(r)}" data-f="${esc(r.f)}" ${last ? "" : "aria-hidden=\"true\" inert"}><span class="stamp" aria-hidden="true"></span><p><span class="pill">${r.s === "darwaza" ? "Hiring on First Break" : esc(NICK[r.f] || r.f)}</span> ${n <= 3 ? `<span class="pill">${n < 1 ? "Closes today" : n === 1 ? "Closes tomorrow" : `Closes in ${n} days`}</span>` : ""}</p><h2>${esc(r.t)}</h2><p>${esc(r.c)}<br>${esc(placeOf(r))}${r.r ? ", remote" : ""}</p>${r.x?.work?.[0] ? `<p class="does">${esc(r.x.work[0])}</p>` : ""}<p class="money">${esc(payOf(r) || "Pay not given")}</p><p>${esc([r.x?.duration?.v, f.why[0]?.t].filter(Boolean).join(" · "))}</p><button class="go" data-role="${esc(r.id)}">See details and apply</button></article>`; }).join("")
    || `<div class="none"><h2>You've seen them all</h2><p>New internships arrive every morning.</p>${state.skip.length ? `<button class="go" id="again">Show the ones I skipped</button>` : ""}</div>`;
  $("deck").querySelectorAll(".sw").forEach(c => { const over = () => c.scrollHeight > c.clientHeight + 1; if (over()) c.querySelector(".does")?.remove(); if (over()) c.classList.add("long"); }); // the title matters more than the extra lines
}
let flying = false;
function swipe(right) {
  const r = deck[0], el = $("deck").querySelector(".sw:last-child"); if (!r || !el || flying) return; flying = true; if (!calm() && navigator.userActivation?.hasBeenActive) navigator.vibrate?.(12);
  const s = el.querySelector(".stamp"); s.textContent = right ? "Saved" : "Skipped"; s.style.opacity = 1; el.classList.remove("drag"); el.style.transform = `translateX(${right ? 130 : -130}%) rotate(${right ? 16 : -16}deg)`; el.style.opacity = 0;
  setTimeout(() => { flying = false;
    if (right) { track(r, "Saved"); toast("Saved to Applications"); }
    else { state.skip = [...state.skip, r.id].slice(-800); save(); draw(); toast("Skipped", () => { state.skip = state.skip.filter(i => i !== r.id); save(); draw(); }); } }, calm() ? 0 : 230);
}
$("skip").onclick = () => swipe(false); $("keep").onclick = () => swipe(true);
{ let x0, y0, el, dx = 0; const box = $("deck");
  box.addEventListener("click", e => { if (e.target.id === "again") { state.skip = []; save(); draw(); } });
  box.addEventListener("pointerdown", e => { el = e.target.closest(".sw:last-child"); if (!el || flying || e.target.closest("button")) return el = null; x0 = e.clientX; y0 = e.clientY; dx = 0; el.setPointerCapture(e.pointerId); el.classList.add("drag"); });
  box.addEventListener("pointermove", e => { if (!el) return; dx = e.clientX - x0; el.style.transform = `translate(${dx}px,${Math.abs(dx) / -14}px) rotate(${dx / 16}deg)`; const s = el.querySelector(".stamp"); s.textContent = dx > 0 ? "Save" : "Skip"; s.style.opacity = Math.min(1, Math.abs(dx) / 90); });
  const end = e => { if (!el) return; const was = el; el = null; was.classList.remove("drag"); if (e.type === "pointerup" && Math.abs(dx) > 90) return swipe(dx > 0); was.style.transform = ""; was.querySelector(".stamp").style.opacity = 0; };
  box.addEventListener("pointerup", end); box.addEventListener("pointercancel", end); }

/* ---------- internships companies posted here: their own page, and a banner on Find ---------- */
let directOk = true;
function drawDirect(list) {
  const n = list.length, names = [...new Set(list.map(r => r.c))];
  $("here").hidden = !n; if (n) { $("here-t").textContent = n === 1 ? "1 internship you can apply to right here" : `${n} internships you can apply to right here`; $("here-p").textContent = `Posted on First Break by ${names.slice(0, 2).join(" and ")}${names.length > 2 ? " and others" : ""}. We introduce you to the company.`; }
  $("direct").innerHTML = list.map(r => card(r, null, true)).join("") || `<li><h3>${directOk ? "Nothing is open here today" : "These didn't load"}</h3><p>${directOk ? "New companies are joining. Until then, look through every other internship we've found." : "Please refresh the page to try again."}</p><div class="acts"><a class="btn" href="#find">Find other internships</a></div></li>`;
}

/* ---------- AI picks: only the picks, five at a time ---------- */
let picking = false;
const about = () => ({ ...state.me, about: (state.me.about || "").slice(0, 3500) });
const profileKey = () => JSON.stringify(INPUTS.filter(k => k !== "name").map(k => state.me[k] || ""));
const savedPicks = () => (state.picks?.list || []).map(p => ({ ...p, r: roles.find(r => r.id === p.id) })).filter(p => p.r);
const pool = () => roles.filter(r => inPlace(r) && inField(r) && found(r));
function left() { const skip = new Set([...(state.picks?.list || []).map(p => p.id), ...state.tracked.map(t => t.id)]); const like = taste(state.nope, state.tracked.map(t => t.o)); return max => candidates(pool(), state.me, { skip, today: localDay(), max, taste: like }); }
async function pickFive(more) {
  if (picking) return;
  if (!more) { state.picks = null; }
  const options = left()(12), want = Math.min(5, options.length), key = profileKey();
  if (!want) { save(); drawPicks(); return; }
  const request = pickRequest(options, state.me, state.nope);
  $("toast").hidden = true; picking = true; if (location.hash !== "#picks") location.hash = "picks"; drawPicks({ loading: options.length, more });
  let got = [], error = "";
  try {
    got = readPicks(await ai("picks", request), options, state.me, request, want);
    if (!got.length) throw new Error("no picks");
  } catch (e) { error = e.busy ? AI_BUSY : "AI is not working right now."; }
  picking = false;
  if (error && more) return drawPicks({ error: error + (savedPicks().length ? " Your earlier picks are still here." : "") });
  // The AI sometimes returns fewer than asked. Our own best matches fill the gap, without an AI reason.
  for (const r of options) if (got.length < want && !got.some(g => g.id === r.id)) got.push({ id: r.id, own: true, why: ownWhy(r, state.me) });
  const set = (state.picks?.sets || 0) + 1;
  state.picks = { key, sets: set, list: [...(state.picks?.list || []), ...got.map(p => ({ ...p, set }))] };
  save(); draw(); drawPicks({ error, focus: more && set });
}
function drawPicks({ loading, more, error, focus } = {}) {
  if (!loaded) return;
  const all = savedPicks(), n = all.length, next = Math.min(5, left()(5).length), stale = state.picks && state.picks.key !== profileKey(), ai = all.some(p => p.ai || (p.why && !p.own)), denied = state.picks?.list.length === 0, me = state.me;
  const thin = !(me.skills || me.course || me.about), set = k => all.filter(p => p.set === k), ghosts = `<ul class="list" aria-hidden="true">${`<li class="ghost"></li>`.repeat(5)}</ul>`;
  const sets = [...new Set(all.map(p => p.set))], total = pool().length;
  $("v-picks").innerHTML = `<div><button class="link" data-go="find">← All internships</button></div>
  <h2 tabindex="-1" id="ph">${loading && !more ? "Finding your 5 best matches" : denied && next ? "None of those suited you" : !n ? "No matches to pick from today" : ai ? `Your ${n} AI ${n === 1 ? "pick" : "picks"}` : `${n} ${n === 1 ? "match" : "matches"} from our own rules`}</h2>
  <p class="soft" role="status">${loading ? `Comparing your details with ${loading} posts…` : denied && next ? "The next picks will avoid what you turned down." : !n ? "Try another field or place." : ai ? "Chosen from the posts that fit your answers. Read each post before you apply." : "These fit your answers, but AI has not checked them."}</p>
  ${error ? `<div class="panel bar"><p>${esc(error)}</p><button data-pick="${ai ? "more" : "new"}">Try AI again</button></div>` : ""}
  ${stale && !loading ? `<div class="panel bar"><p>You changed your details after these picks.</p><button class="sun" data-pick="new">Pick again</button></div>` : ""}
  ${loading && !more ? ghosts : sets.map((k, i) => `${i ? `<h3 tabindex="-1" id="set-${k}">${set(k).length} more</h3>` : ""}<ul class="list">${set(k).map(p => card(p.r, p)).join("")}</ul>`).join("")}
  ${loading && more ? ghosts : ""}
  ${n && thin && !loading ? `<div class="panel bar"><p>AI only knows your level, field and place. Add your skills or resume for better picks.</p><button data-go="details">Add skills or resume</button></div>` : ""}
  ${loading ? "" : `<div class="next">${(n || denied) && next && !stale ? `<button class="big" data-pick="more">Get ${next} ${n ? "more" : "new picks"}</button>` : n && !next ? `<p class="soft">That's everything that fits you well today. New posts arrive daily.</p>` : ""}
  <button class="link" data-go="find">See all ${total.toLocaleString("en-IN")} internships</button><button class="link" data-go="change">Change my details</button>${state.nope.length ? `<button class="link" data-forget>Forget the ${state.nope.length} I turned down</button>` : ""}</div>`}`;
  if (focus) $("set-" + focus)?.focus({ preventScroll: true }), $("set-" + focus)?.scrollIntoView({ block: "start" });
}
document.addEventListener("click", e => {
  const b = e.target.closest("button"), { pick, go } = b?.dataset || {};
  if (pick) pickFive(pick === "more");
  if (b?.dataset.nope) { // ask what was wrong, so the next picks can avoid it
    const li = b.closest("li"), was = li.querySelector(".nope"); b.setAttribute("aria-expanded", !was); if (was) return was.remove();
    li.insertAdjacentHTML("beforeend", `<div class="nope" role="group" aria-label="What was wrong?"><p><b>What was wrong?</b></p><div class="acts">${Object.entries(NOPES).map(([k, v]) => `<button data-reason="${k}" data-id="${esc(b.dataset.nope)}">${v}</button>`).join("")}</div></div>`); li.querySelector(".nope button").focus();
  }
  if (b?.dataset.reason) {
    const r = find(b.dataset.id), before = [state.nope, state.picks]; if (!r) return;
    state.nope = [...state.nope.filter(n => n.id !== r.id), { id: r.id, t: r.t, c: r.c, city: r.city, n: r.n, why: b.dataset.reason }].slice(-60);
    state.picks = { ...state.picks, list: state.picks.list.filter(p => p.id !== r.id) }; save(); drawPicks(); $("ph").focus({ preventScroll: true });
    toast("Removed. Your next picks will take this into account.", () => { [state.nope, state.picks] = before; save(); drawPicks(); });
  }
  if (b && "forget" in b.dataset) { const was = state.nope; state.nope = []; save(); drawPicks(); toast("Forgotten", () => { state.nope = was; save(); drawPicks(); }); }
  if (go) { location.hash = "find"; route(); if (go === "details" || go === "change") { $("tune").open = true; $("tune").scrollIntoView(); } if (go === "details") { $("more-me").open = true; $("skills").focus(); } if (go === "find") $("count").scrollIntoView({ block: "start" }); }
});
const find = id => roles.find(r => r.id === id) || pitches.find(r => r.id === id) || state.tracked.find(t => t.id === id)?.o;

/* ---------- one role: facts, message, sample ---------- */
const shareUrl = r => claudeAI ? r.u : `${location.origin}${location.pathname}#role-${r.id}`;
const shareText = r => r.pitch ? `${r.c}, ${placeOf(r)}, has a job open to beginners. No internship is advertised, but you can ask: ${shareUrl(r)}`
  : [`*${r.t}* at ${r.c}, ${placeOf(r)}`, [payOf(r), r.x?.duration?.v].filter(Boolean).join(" · "), r.e && `Apply by ${short(r.e)}`, `See if you can apply: ${shareUrl(r)}`].filter(Boolean).join("\n");
function plainKit(r, proof) {
  const me = state.me, x = r.x || {};
  return { basic: true,
    message: `Hello,\n\n${me.name ? `I'm ${me.name}` : "I'm a student"}${me.course ? `, studying ${me.course}` : ""}${me.grad ? `, graduating in ${me.grad}` : ""}. ${proof ? `I made this, which is close to the work in your ${r.t} role: ${proof}\n\n` : ""}${r.pitch ? `I saw your ${r.t} opening, which welcomes beginners. Would the team consider an intern?` : `I'd like to apply for the ${r.t} role in ${placeOf(r)}.`}${me.skills ? ` I can work with ${me.skills}.` : ""}${!r.pitch && r.n !== "India" && (me.home || "india") === "india" ? " Do you arrange the visa for this internship?" : ""}\n\nThank you,\n${me.name || "[Your name]"}`,
    project: { title: `A small ${r.f.toLowerCase()} sample`, steps: ["Read the post and pick one task it names.", `Do a small version of it with public information${x.skills?.length ? `, using ${x.skills[0]}` : ""}.`, "Put it on one page or in one link, with a line on what you'd improve."] },
    questions: [`Why ${r.c}?`, "Tell me about something you made or organised.", "What hours can you work, and from when?"],
    gap: "If you have little experience, one finished sample is stronger than a longer resume." };
}
// AI messages come with a paid package. The server checks too.
const canWrite = () => !!claudeAI || (state.ai || "") > new Date().toISOString();
function drawRole(r, kit) {
  const f = !r.pitch && fit(r, state.me), t = state.tracked.find(t => t.id === r.id), here = r.s === "darwaza", mem = member(), sent = here && t?.token, wa = `https://wa.me/?text=${encodeURIComponent(shareText(r))}`;
  $("kt").textContent = r.t; $("ks").textContent = `${r.c}, ${placeOf(r)}`;
  $("kb").innerHTML = `<div class="stack">${f ? `<p class="chips">${chip(f.v)}</p>${f.why.map(say).join("")}${payRow(r)}${dateRow(r, true)}` : `<h3>Ask for an internship</h3><p>No internship is advertised. You're asking if they would take an intern.</p>${r.q ? say({ t: "Beginners welcome", q: r.q }) : ""}`}
   <div class="acts">${!mem ? `<a class="btn go big" href="${joinLink(r)}">Join free to apply</a>` : here ? `<button class="go" id="toapply" ${sent ? "disabled" : ""}>${sent ? "You applied" : "Apply here"}</button><a class="btn" href="${link(r.u)}" target="_blank" rel="noopener">Company website</a>` : `<a class="btn go" href="${link(r.u)}" target="_blank" rel="noopener">Read the employer's post</a>`}<a class="btn" href="${esc(wa)}" target="_blank" rel="noopener">Share on WhatsApp</a><button id="share">Copy to share</button></div><p class="soft small">Never pay a fee to apply or to get hired.</p>${r.x?.work?.length ? `<h3>What you'd do</h3><ul class="plain">${r.x.work.map(w => `<li>${esc(w)}</li>`).join("")}</ul><p class="soft small">In the employer's words.</p>` : ""}</div>
  ${mem && canWrite() ? `<div class="panel stack"><h3>Show, don't tell</h3><label>Link to something you've finished, and what it is (optional)<input id="proof" placeholder="https://… A dashboard I built with public cricket data" value="${esc(t?.proof || "")}"></label><button class="go" id="write">${kit ? "Write it again" : "Write my message with AI"}</button>${kit ? "" : `<p class="small">No sample yet? AI will suggest one you can finish in an afternoon.</p>`}</div>` : mem && r.pitch ? `<p class="soft">Want AI to write your message? It comes with both <a href="#get-ready" data-shut>packages</a>.</p>` : ""}
  ${kit ? `<div class="stack"><h3>Your message</h3>${kit.basic ? "<p>AI is not working right now, so this is a basic draft.</p>" : ""}<textarea id="msg" aria-label="Your message"></textarea><div id="doubts" role="status"></div><div class="acts"><button class="go" id="copy">Copy message</button>${r.pitch ? `<a class="btn" target="_blank" rel="noopener" href="https://www.linkedin.com/search/results/people/?keywords=${encodeURIComponent(`${r.c} ${r.f} ${r.city || r.n}`)}">Find who to send it to</a>` : here ? sent ? "" : `<button id="usemsg">Use this in my application</button>` : `<a class="btn" target="_blank" rel="noopener" href="${link(r.u)}">Open the application</a>`}${here ? "" : `<button id="done">I sent it</button>`}</div></div>
  <details><summary>A sample to make first, your weak spot, and practice questions</summary><div class="stack"><h3>Make this first: ${esc(kit.project?.title)}</h3><ol>${(kit.project?.steps || []).map(s => `<li>${esc(s)}</li>`).join("")}</ol><p>Finish it, paste the link above, and write the message again.</p></div>
  <div class="stack"><h3>Your weak spot</h3><p>${esc(kit.gap)}</p></div>
  <div class="stack"><h3>Practise these questions</h3><ul class="plain">${(kit.questions || []).map(s => `<li>${esc(s)}</li>`).join("")}</ul></div></details>` : ""}
  ${here && mem && !sent ? applyForm(r) : ""}${f && f.v !== "no" && r.n === "India" && joined()?.token ? helpBox(r) : ""}`;
  if ($("ask-help")) $("ask-help").onclick = () => askHelp(r);
  if ($("no-help")) $("no-help").onclick = () => noHelp(r);
  if (here && mem && !sent) wireApply(r);
  $("share").onclick = () => copy(shareText(r), "Copied. Send it to a friend.");
  if (!mem) return;
  if ($("write")) $("write").onclick = () => write(r);
  if (!kit) return;
  $("msg").value = kit.message;
  const checkMsg = () => { const d = doubts($("msg").value, state.me, r, $("proof")?.value.trim() || t?.proof || ""); $("doubts").innerHTML = d.length ? `<div class="panel"><p><b>Check before you send</b></p>${listOf(d)}</div>` : ""; }; checkMsg();
  $("msg").oninput = () => { kit.message = $("msg").value; checkMsg(); const t = state.tracked.find(t => t.id === r.id); if (t) { t.kit = kit; save(); } };
  $("copy").onclick = () => copy($("msg").value, "Message copied");
  if ($("usemsg")) $("usemsg").onclick = () => { if (!$("apply").elements) return $("apply").scrollIntoView(); $("apply").elements.note.value = $("msg").value.slice(0, 1500); $("apply").oninput(); $("apply").scrollIntoView(); $("apply").elements.note.focus({ preventScroll: true }); };
  if ($("done")) $("done").onclick = () => { track(r, "Applied", { kit, proof: $("proof")?.value.trim() || t?.proof || "" }); $("kit").close(); toast("Added to My applications"); };
}
/* ---------- optional paid help with one internship. Nothing is paid here: we email first ---------- */
const isFor = (h, r) => h && h.pack === "ready" && h.t === r.t.slice(0, 90) && h.c === r.c.slice(0, 80);
function helpBox(r) {
  const h = state.help, on = h && h.status !== "done"; if (on && !isFor(h, r)) return "";
  if (on) return h.status === "paid" ? `<div class="panel stack help"><h3>We're helping you with this one</h3><p>We'll email you when your CV is ready. You can write messages with AI in the meantime.</p></div>`
    : `<div class="panel stack help"><h3>You asked for help with this one</h3><p>We'll email ${esc(joined().form?.email || "you")} to confirm. You haven't paid anything.</p><p class="tag" id="herr" role="alert"></p><div class="acts"><button id="no-help">Cancel my request</button></div></div>`;
  return `<details class="panel help"><summary>Want help winning this one? ${rupees(PACKS.ready.price)}, optional</summary><div class="stack"><ul class="plain"><li>Your CV rewritten for this internship</li><li>What to fix on your LinkedIn profile</li><li>All internships paying ₹10,000+ a month, for 30 days</li><li>Messages written by AI for any internship, for 30 days</li><li>5 likely interview questions, with written feedback on your answers</li></ul>
   <p><b>Pay nothing now.</b> We email you first, and you pay by UPI if you still want it. If you're not happy with your CV, you get your money back.</p><p class="tag" id="herr" role="alert"></p><button class="sun big" id="ask-help">Ask for help</button>
   <p>Short on time? <a href="#get-ready" data-shut>We can apply to 10 a week for you</a>.</p>
   <p class="soft small">Applying yourself is always free. Paying doesn't change your chances with a company, and we can't promise an interview. We'll use the details and any CV you joined with.</p></div></details>`;
}
async function askHelp(r) {
  $("herr").textContent = ""; let res; await busy($("ask-help"), "Sending…", async () => { res = await trial("help", { token: joined()?.token, pack: "ready", title: r.t, company: r.c, link: r.u }); });
  if (res.join) { remember(null); location.href = joinLink(r); return; }
  if (!res.ok) return $("herr") && ($("herr").textContent = res.error || "Please try again.");
  state.help = { pack: "ready", status: "new", t: r.t.slice(0, 90), c: r.c.slice(0, 80), u: r.u }; save(); drawApply(); $("kit").close(); toast("Request sent. We'll email you before you pay anything.");
}
async function noHelp(r) {
  $("herr").textContent = ""; let res; await busy($("no-help"), "Cancelling…", async () => { res = await trial("nohelp", { token: joined()?.token }); });
  if (!res.ok && !res.join) return $("herr").textContent = res.error || "Please try again.";
  state.help = null; save(); drawApply(); $("kit").close(); toast("Cancelled. You don't owe anything.");
}

/* ---------- applying on First Break, for internships companies posted here ---------- */
const drafts = {};
function applyForm(r) { // who they are comes from the details they joined with, so this only asks for a message
  const j = joined(), p = j?.form || {};
  if (!j?.token) return `<div class="panel stack" id="apply"><h3>Open your private link to apply</h3><p>You joined in another browser. Open First Break there, select “Change my details”, and send yourself the private link. Open it here and you can apply.</p></div>`;
  return `<form class="panel stack" id="apply" novalidate style="grid-template-columns:minmax(0,1fr)"><h3>Apply to ${esc(r.c)}</h3><p><b>${esc(p.name)}</b><br>${esc([p.course, p.college].filter(Boolean).join(", "))}, graduating in ${esc(p.grad)}<br>${esc([p.email, p.phone].filter(Boolean).join(" · "))}<br>${j.cv ? "Your CV will be included." : "No CV added yet."} <a href="${joinLink(r)}">${j.cv ? "Change my details" : "Add a CV or change my details"}</a></p>
   <label>Your message to the company<textarea name="note" maxlength="1500" placeholder="Why you want this internship, and something you've done that's close to it">${esc(drafts[r.id])}</textarea></label><label class="fax" aria-hidden="true">Fax<input name="fax" tabindex="-1" autocomplete="off"></label>
   <p class="tag" id="aerr" role="alert"></p><button class="go big">Agree and apply</button><p class="soft small">This shares your details${j.cv ? ", CV" : ""} and message with ${esc(r.c)} for this internship. You can withdraw from Applications. We delete applications after about 90 days.</p></form>`;
}
function wireApply(r) {
  const f = $("apply"); $("toapply").onclick = () => { f.scrollIntoView(); f.elements?.note.focus({ preventScroll: true }); }; if (!f.elements) return;
  f.oninput = () => { drafts[r.id] = f.elements.note.value; };
  f.onsubmit = async e => { e.preventDefault(); $("aerr").textContent = ""; let res;
    await busy(f.querySelector("button"), "Sending…", async () => { res = await trial("apply", { token: joined()?.token, note: f.elements.note.value, fax: f.elements.fax.value, agree: true, post: r.id }); });
    if (res.join) { remember(null); location.href = joinLink(r); return; }
    if (!res.ok) return $("aerr").textContent = res.error || "Please try again.";
    delete drafts[r.id]; track(r, "Applied", { token: res.token }); $("kit").close(); toast(joined()?.cv && !res.cv ? "Sent, but without your CV. We'll ask you for it if the company wants it." : `Sent. If ${r.c} is interested, we'll introduce you by email.`); };
}
let run = 0;
async function write(r) {
  const mine = ++run, proof = $("proof").value.trim(), x = r.x || {};
  let kit;
  await busy($("write"), "Writing…", async () => {
    try {
      kit = await ai("kit", { student: about(), company: r.c, place: placeOf(r), pitch: !!r.pitch, role: r.t, proof, facts: [r.q, x.work?.length ? "The intern would: " + x.work.join("; ") : "", ...["student", "fresher", "exp", "level", "grad", "duration", "visa"].map(k => x[k]?.q), x.skills?.length ? "Skills: " + x.skills.join(", ") : ""].filter(Boolean).join(" | ") });
      if (typeof kit?.message !== "string" || !Array.isArray(kit.project?.steps) || !Array.isArray(kit.questions)) throw new Error("incomplete");
    } catch (e) { kit = e.locked ? null : plainKit(r, proof); }
  });
  if (!kit) { state.ai = ""; save(); gate(); draw(); if (mine === run) { drawRole(r, state.tracked.find(t => t.id === r.id)?.kit); toast("AI messages come with a package."); } return; }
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
  save(); draw(); drawTracked(); if (location.hash === "#picks" && !picking) drawPicks();
}
const results = () => { const sent = state.tracked.filter(t => t.status !== "Saved"), back = sent.filter(t => REPLIED.includes(t.status)); return { sent: sent.length, back: back.length, talks: sent.filter(t => ["Interview", "Offer"].includes(t.status)).length }; };
function drawTracked() {
  const s = results(); $("rate").textContent = s.sent ? `${s.back} of ${s.sent} employers replied.` : "Mark an application as applied to start counting replies."; $("copyrate").hidden = !s.sent;
  $("tracked").innerHTML = state.tracked.map(t => `<li><div><h3>${esc(t.o.pitch ? `Pitch: ${t.o.t}` : t.o.t)}</h3><p>${esc(t.o.c)}, ${esc(placeOf(t.o))}</p>${t.status === "Applied" && t.follow ? `<p class="${t.follow <= localDay() ? "tag" : "soft"}">Follow up ${t.follow <= localDay() ? "now" : "on " + day(t.follow)}</p>` : ""}${loaded && !t.o.pitch && t.status === "Saved" && !roles.some(r => r.id === t.id) ? `<p class="tag">No longer in our listings. Check the post is still open.</p>` : ""}</div>
  <div class="acts"><select data-status="${esc(t.id)}" aria-label="Status" style="width:auto">${STATUS.map(s => `<option${s === t.status ? " selected" : ""}>${s}</option>`).join("")}</select><button data-role="${esc(t.id)}">Open</button>${t.token ? `<button data-withdraw="${esc(t.id)}">Withdraw</button>` : `<button data-drop="${esc(t.id)}">Remove</button>`}</div></li>`).join("") || `<li><div><h3>No applications yet</h3><p>Save an internship and it will appear here.</p></div></li>`;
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
  if (b.dataset.withdraw) { const t = state.tracked.find(t => t.id === b.dataset.withdraw); if (!b.dataset.sure) { b.dataset.sure = 1; b.textContent = "Delete my application?"; return; }
    busy(b, "Deleting…", () => trial("withdraw", { token: t.token })).then(res => { if (!res.ok) return toast(res.error); state.tracked = state.tracked.filter(x => x !== t); save(); draw(); drawTracked(); toast("Withdrawn. We deleted your details. If we already introduced you, the company may still have them."); }); }
  if (drop) { const i = state.tracked.findIndex(t => t.id === drop), [t] = state.tracked.splice(i, 1), redo = () => { save(); draw(); drawTracked(); }; redo(); toast("Removed", () => { state.tracked.splice(i, 0, t); redo(); }); }
});
document.addEventListener("change", e => { const id = e.target.dataset?.status; if (id) track(state.tracked.find(t => t.id === id).o, e.target.value); });
const year = new Date().getFullYear();
$("grad").innerHTML = `<option value="">Choose year</option>` + Array.from({ length: 8 }, (_, i) => `<option>${year - 2 + i}</option>`).join("");
$("field").innerHTML = FIELDS.map(f => `<option>${esc(f)}</option>`).join(""); $("where").innerHTML = PLACES.map(f => `<option>${esc(f)}</option>`).join("");
for (const id of INPUTS) { if (state.me[id]) $(id).value = state.me[id]; $(id).addEventListener("input", () => { state.me[id] = $(id).value; shown = 20; save(); draw(); }); }
for (const t of TABS) $("t-" + t).onclick = () => { state.tab = t; shown = 20; save(); draw(); };
for (const id of ["find-text", "paid-only", "high-only"]) $(id).addEventListener("input", () => { shown = 20; draw(); });
$("more").onclick = () => { shown += 20; draw(); };
$("kx").onclick = () => $("kit").close(); $("kb").addEventListener("click", e => { if (e.target.closest("[data-shut]")) $("kit").close(); }); $("kit").addEventListener("close", () => { run++; if (location.hash.startsWith("#role-")) history.replaceState(null, "", location.hash.startsWith("#role-dw") ? "#apply-here" : "#find"); });
$("copyrate").onclick = () => { const s = results(); copy(`First Break results: ${s.sent} sent, ${s.back} replies, ${s.talks} interviews or offers.`, "Results copied"); };
$("offer").oninput = () => drawFlags();
$("profile").onsubmit = e => { e.preventDefault(); if (!loaded) return;
  if (inputsEmpty()) { $("tune").open = true; $("field").focus(); return toast("Choose a field first, so AI knows what to look for."); }
  pickFive(false); };
const inputsEmpty = () => (!state.me.field || state.me.field === FIELDS[0]) && !["skills", "course", "about"].some(k => (state.me[k] || "").trim());
$("home").parentElement.hidden = !GULF_ON;
$("last").onclick = () => { location.hash = "picks"; };
$("tell").href = `https://wa.me/?text=${encodeURIComponent(`First Break shows internships in India, and which ones you can apply for. It reads employers' posts and shows the line that matters. Free, no account needed: ${location.origin}${location.pathname}`)}`; $("tell").hidden = !!claudeAI;
$("tell-here").href = `https://wa.me/?text=${encodeURIComponent(`Internships you can apply to directly on First Break. Join free, send one message, and we introduce you to the company. Free for students: ${new URL("apply", location.href)}`)}`; $("tell-here").hidden = !!claudeAI;
$("fill").onclick = () => { const resume = $("about").value.trim(); if (resume.length < 40) return toast("Paste your resume text first"); busy($("fill"), "Reading your resume…", async () => {
  try { const r = await ai("resume", { resume: resume.slice(0, 8000) }), keys = ["name", "course", "skills", "about"], before = { ...state.me };
    const put = m => { for (const k of keys) $(k).value = state.me[k] = m[k] || ""; save(); draw(); };
    put(Object.fromEntries(keys.map(k => [k, typeof r[k] === "string" && r[k] ? r[k] : before[k]]))); toast("Details filled in. Please check them.", () => put(before));
  } catch (e) { toast(e.busy ? AI_BUSY : "AI is not working right now. You can type your details instead."); } }); };
$("check").onclick = () => { const offer = $("offer").value.trim(); if (!offer) return toast("Paste an offer first"); busy($("check"), "Checking…", async () => {
  try { const r = await ai("scam", { offer: offer.slice(0, 5000) }); if ($("offer").value.trim() !== offer) return;
    const f = flags(offer), v = ["Likely scam", "Be careful", "No obvious red flags"].includes(r.verdict) ? r.verdict : "Be careful";
    drawFlags(`<h3>${f.length && v === "No obvious red flags" ? "Be careful" : v}</h3>${listOf(Array.isArray(r.reasons) ? r.reasons : [])}<p><b>Ask them:</b> ${esc(r.reply)}</p>${f.length ? "<p><b>Also spotted by our rules:</b></p>" : ""}`);
  } catch (e) { drawFlags(); toast(e.busy ? AI_BUSY : "AI is not working right now, so only the basic check ran."); } }); };
function route() {
  let h = location.hash.slice(1); if (h === "picks" && !member()) { history.replaceState(null, "", "#find"); h = "find"; } if (h === "picks" && loaded && !picking && !savedPicks().length && state.picks?.list.length !== 0) { history.replaceState(null, "", "#find"); h = "find"; }
  const v = VIEWS.includes(h) ? h : /^role-dw\d/.test(h) ? "apply-here" : "find";
  for (const s of VIEWS) { $("v-" + s).hidden = s !== v; const a = document.querySelector(`nav a[href="#${s}"]`); if (a) (v === "picks" ? s === "find" : s === v) ? a.setAttribute("aria-current", "page") : a.removeAttribute("aria-current"); }
  if (h.startsWith("role-")) { if (!loaded) return; const r = find(h.slice(5)); if (!r && everything.some(r => r.id === h.slice(5) && locked(r))) { location.hash = "get-ready"; return toast("That one pays ₹10,000+ a month, so it comes with a package."); } r ? openRole(r) : toast("That internship is no longer listed. Here are today's."); }
  else scrollTo(0, 0);
  if (v === "picks" && !picking) drawPicks();
}
function drawJoin() {
  const j = joined(), first = esc(j?.form?.name?.trim().split(" ")[0]); $("visitor").hidden = member(); $("member").hidden = !member();
  for (const el of document.querySelectorAll("[data-join]")) { el.hidden = !!claudeAI; el.classList.toggle("in", !!j); el.innerHTML = j ? `<p>You've joined${first ? `, ${first}` : ""}. We'll contact you when something fits. <a href="join.html">Change my details</a></p>` : `<div><h2>Join to apply</h2><p>It takes about a minute. We'll also tell you when a company needs someone like you.</p></div><a class="btn go" href="join.html">Join free</a>`; }
  $("join-top").textContent = j ? "My details" : "Join free"; $("join-top").hidden = !!claudeAI;
  if (j?.form && (j.at || 1) !== state.synced) { // the details they joined with decide what they see
    const f = j.form, from = { name: f.name, grad: f.grad, field: f.field, level: f.level, where: f.place === "gulf" ? PLACES[0] : f.place ? "India" : "", skills: f.skills, course: [f.course, f.college].filter(Boolean).join(", ") }; for (const k in from) if (from[k]) $(k).value = state.me[k] = from[k]; state.synced = j.at || 1; save(); }
  mine(j ? j.form?.field || state.me.field : ""); if (!member() && !loaded) drawVisitor();
}
async function plan() { // the server knows what they asked for and whether it's paid
  const j = joined(); if (claudeAI) return; if (!j?.token) { if (state.help || state.ai) { state.help = null; state.ai = ""; save(); } return drawApply(); }
  const r = await trial("plan", { token: j.token }); if (r.ok) { state.help = r.help; state.ai = r.ai; save(); if (loaded) { gate(); draw(); route(); } } drawApply();
}
function drawApply() { // the buttons on the Get ready page
  const h = state.help, on = h && h.status !== "done";
  for (const pack of ["ready", "apply"]) $("ask-" + pack).innerHTML = !joined()?.token ? `<a class="btn go" href="join.html">Join free to ask</a>` : !on ? `<button class="go" data-ask="${pack}">Ask for this pack</button>` : h.pack !== pack ? `<p>You've asked for the ${rupees(PACKS[h.pack].price)} pack. Reply to our email if you want this one instead.</p>` : h.status === "paid" ? "<p><b>You're in. We're working on it.</b></p>" : `<p><b>Request sent. We'll email you before you pay anything.</b></p><button data-cancel>Cancel my request</button>`;
}
$("v-get-ready").addEventListener("click", async e => {
  const b = e.target.closest("[data-ask],[data-cancel]"); if (!b) return; $("gerr").textContent = ""; let r; const pack = b.dataset.ask;
  await busy(b, pack ? "Sending…" : "Cancelling…", async () => { r = await trial(pack ? "help" : "nohelp", { token: joined()?.token, pack }); });
  if (r.join) { remember(null); location.href = "join.html"; return; } if (!r.ok) return $("gerr").textContent = r.error || "Please try again.";
  state.help = pack ? { pack, status: "new", t: "", c: "", u: "" } : null; save(); drawApply(); toast(pack ? "Request sent. We'll email you before you pay anything." : "Cancelled. You don't owe anything.");
});
drawJoin(); plan(); addEventListener("pageshow", e => { if (e.persisted) drawJoin(); });
for (const a of $("menu").children) a.addEventListener("click", () => $("menu").hidePopover?.()); addEventListener("hashchange", () => morph(route)); route(); drawTracked();
addEventListener("claude:export", e => { const g = groups(); e.detail.setRows("#results", ["open", "ask", "no"].flatMap(k => g[k].map(r => ({ Verdict: LABEL[k], Role: r.t, Company: r.c, Place: placeOf(r), Why: fit(r, state.me).why.map(w => w.t).join("; "), Link: r.u })))); });

try {
  const direct = claudeAI ? [] : fetch("api/trial", { signal: AbortSignal.timeout(4000) }).then(r => { if (!r.ok) throw 0; return r.json(); }).then(d => d.posts.slice()).catch(() => { directOk = false; return []; });
  const res = await fetch("jobs.json"); if (!res.ok) throw new Error(res.status);
  const d = await res.json(), here = r => GULF_ON || r.n === "India"; everything = [...await direct, ...d.internships.filter(r => here(r) && (!r.e || r.e >= localDay()))]; pitches = d.pitches.filter(here).map(r => ({ ...r, pitch: true })); loaded = true; gate();
  if (state.seen) { const was = new Set(state.seen); fresh = new Set(roles.filter(r => !was.has(r.id)).map(r => r.id)); if (fresh.size) toast(`${fresh.size} new internship${fresh.size === 1 ? "" : "s"} since your last visit`); }
  state.seen = roles.map(r => r.id); save(); draw(); drawTracked(); route();
} catch (e) { console.error(e); $("lead").textContent = $("v-count").textContent = "Today's internships didn't load. Please refresh the page."; }
