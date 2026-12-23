// "Can I actually get this?" Compares one internship's facts with one student. No AI, so it is instant and explainable.
const text = m => m % 12 || !m ? `${m} month${m === 1 ? "" : "s"}` : `${m / 12} year${m === 12 ? "" : "s"}`;
// A student in their final year in December 2026 graduates in 2027: the academic year turns over in July.
const finalYear = (d = new Date()) => d.getFullYear() + (d.getMonth() >= 6 ? 1 : 0);
// Industrial training and articleship are stages of the chartered accountancy (CA) course, so other students can't take them.
const CA_ONLY = /\bCA\b.{0,20}(industrial|trainee|intern)|industrial trainee \(CA\)|^article (trainee|assistant)|management trainee\W+chartered accountant/i, CA_QUOTE = /\bcleared CA\b|pursuing (the )?CA\b|^a CA student/i;
const isCA = me => /\b(CA|ICAI|chartered|articleship)\b/i.test([me.course, me.skills, me.about].filter(Boolean).join(", "));
export function fit(r, me, today) {
  const x = r.x || {}, no = [], ask = [], yes = [], gulf = r.n !== "India", home = me.home || "india", level = me.level || "ug", exp = +me.exp || 0, grad = +me.grad || 0;
  if (x.national && home !== "national") no.push({ t: "Only for citizens of that country", q: x.national.q });
  if (x.exp?.v > exp) (x.exp.soft ? ask : no).push({ t: `${x.exp.soft ? "Prefers" : "Asks for"} ${text(x.exp.v)} of experience`, q: x.exp.q });
  if (!isCA(me)) {
    if (CA_ONLY.test(r.t || "") || CA_QUOTE.test(x.student?.q || "")) no.push({ t: "For chartered accountancy (CA) students. If that's you, add CA to your course", q: x.student?.q });
    else if (/industrial trainee/i.test(r.t || "")) ask.push({ t: "Industrial training is usually for chartered accountancy (CA) students" });
  }
  if (x.level?.v === "phd" && level !== "phd") no.push({ t: "For PhD students", q: x.level.q });
  if (x.level?.v === "pg" && level === "ug") no.push({ t: "For master's students or postgraduates", q: x.level.q });
  if (x.grad && grad) { const [a, b] = x.grad.v; if (grad < a || grad > b) no.push({ t: `For students graduating ${a === b ? "in " + a : b === 2099 ? "in " + a + " or later" : "in " + a + " to " + b}`, q: x.grad.q }); else yes.push({ t: "Your graduation year fits", q: x.grad.q }); }
  if (x.student && level !== "grad") {
    const q = x.student.q || "", last = /\bfinal[- ]?year/i.test(q), before = /pre-?final|penultimate/i.test(q), soft = /prefer/i.test(q), away = grad - finalYear(today);
    const only = last || before ? (last && before ? "final or second-last year" : before ? "second-last year" : "final-year") : "";
    const fits = !only || !grad || (last && away === 0) || (before && away === 1);
    if (fits) yes.push({ t: only ? `For ${only} students` : "Students can apply", q });
    else (soft ? ask : no).push({ t: `${soft ? "Prefers" : "For"} ${only} students`, q });
  }
  if (x.student && level === "grad" && !x.fresher) ask.push({ t: "Asks for current students", q: x.student.q });
  if (x.fresher) yes.push({ t: "Beginners can apply", q: x.fresher.q });
  if (x.exp?.v === 0) yes.push({ t: "No experience needed", q: x.exp.q });
  if (x.pay?.v === "commission") ask.push({ t: "Pays commission only, with no fixed pay", q: x.pay.q });
  if (x.pay?.not) ask.push({ t: "Listed as paid, but the post mentions unpaid time", q: x.pay.not });
  if (x.promo) ask.push({ t: "This is promotion work, not a regular internship" });
  if (!no.length && !yes.length) ask.push({ t: "Post doesn't say if students can apply" });
  if (gulf && home === "india") ask.push(x.visa ? { t: "You may need your own visa or work permission", q: x.visa.q } : { t: "Post doesn't say if they arrange a visa" });
 if (r.n === "Saudi Arabia" && home === "india" && /co-?op|cooperative/i.test(r.t)) ask.unshift({ t: "Co-op training in Saudi Arabia is usually for students at Saudi universities" });
  const v = no.length ? "no" : ask.length ? "ask" : "open";
  return { v, why: v === "no" ? no : [...ask, ...yes] };
}
export const LABEL = { open: "Open to you", ask: "Ask first", no: "Not for you" };
