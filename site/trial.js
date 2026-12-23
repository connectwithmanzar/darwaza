// Internships companies post on Darwaza itself, and the students who apply. These checks run on the server; the pages share the lists.
import { flags } from "./scam.js";
export const FIELDS = ["Software", "Data & AI", "Marketing", "Finance", "Design", "People & HR", "Sales", "Operations", "Product", "Core engineering & science", "Hospitality", "Law & policy"];
export const APPLICANT = { new: "New", introduced: "Introduced", interview: "Interview", selected: "Selected", declined: "Not selected" };
export const POST = { pending: "Waiting for you", live: "Live", closed: "Closed" };
export const KEEP_DAYS = 90;
const DAY = 864e5, addDays = (d, n) => new Date(Date.parse(d) + n * DAY).toISOString().slice(0, 10);
export const todayInIndia = (now = Date.now()) => new Date(now + 5.5 * 36e5).toISOString().slice(0, 10);
const one = (v, n) => (typeof v === "string" ? v : "").replace(/[\u0000-\u001f\u007f]+/g, " ").replace(/\s+/g, " ").trim().slice(0, n);
const many = (v, n) => (typeof v === "string" ? v : "").replace(/\r/g, "").replace(/[\u0000-\u0009\u000b-\u001f\u007f]/g, " ").trim().slice(0, n);
const email = v => { const s = one(v, 120).toLowerCase(); return /^[a-z0-9._%+-]+@[a-z0-9-]+(\.[a-z0-9-]+)*\.[a-z]{2,}$/.test(s) ? s : ""; };
export const web = v => { try { const u = new URL(/^https?:\/\//i.test(one(v, 300)) ? one(v, 300) : "https://" + one(v, 300)); u.protocol = "https:"; return /\.[a-z]{2,}$/i.test(u.hostname) && !u.username ? u.href : ""; } catch { return ""; } };

// Both return { value } or { error }, where error is a sentence the person can act on.
export function readPost(d, today) {
  const v = { company: one(d.company, 80), website: web(d.website), title: one(d.title, 90), field: d.field, city: one(d.city, 40), remote: d.remote ? 1 : 0, stipend: Math.round(+d.stipend), months: Math.round(+d.months), openings: Math.round(+d.openings), closes: one(d.closes, 10),
    work: many(d.work, 600).split("\n").map(l => l.replace(/^[\s\-*•\d.)]+/, "").trim().slice(0, 140)).filter(l => l.length > 7).slice(0, 5).join("\n"), who: one(d.who, 200), skills: one(d.skills, 160), contact: one(d.contact, 80), email: email(d.email) };
  const error = !v.company ? "Add the company name." : !v.website ? "Add the company website." : v.title.length < 4 ? "Add the internship title." : !FIELDS.includes(v.field) ? "Choose a field." : !v.city && !v.remote ? "Add a city, or mark it as remote."
    : !(d.stipend !== "" && v.stipend >= 0 && v.stipend <= 500000) ? "Add the monthly stipend. Use 0 if it is unpaid." : !(v.months >= 1 && v.months <= 12) ? "Length must be 1 to 12 months." : !(v.openings >= 1 && v.openings <= 100) ? "Add how many interns you need."
    : v.work.split("\n").length < 2 ? "Write at least two things the intern will do, one on each line." : v.who.length < 5 ? "Say who can apply." : !/^\d{4}-\d\d-\d\d$/.test(v.closes) || v.closes <= today || v.closes > addDays(today, 60) ? "Choose a last date within the next 60 days."
    : !v.contact ? "Add a contact name." : !v.email ? "Check the contact email." : d.nofee !== true ? "Please confirm that students will never be charged." : "";
  return error ? { error } : { value: v };
}
export function readApplication(d) {
  const digits = one(d.phone, 25).replace(/[^\d+]/g, "").replace(/(?!^)\+/g, ""), phone = /^\d{10}$/.test(digits) ? "+91" + digits : digits;
  const v = { name: one(d.name, 80), email: email(d.email), phone, course: one(d.course, 160), grad: one(d.grad, 4), link: one(d.link, 300) ? web(d.link) : "", note: many(d.note, 1500) };
  const error = v.name.length < 2 ? "Add your name." : !v.email ? "Check your email address." : phone && !/^\+?\d{10,15}$/.test(phone) ? "Check your phone number, or leave it empty." : v.course.length < 3 ? "Add your college and course." : !/^20\d\d$/.test(v.grad) ? "Choose your graduation year."
    : one(d.link, 300) && !v.link ? "Check the link to your work, or leave it empty." : v.note.length < 20 ? "Write a short message to the company." : d.agree !== true ? "Please tick the box so we can share your details with this company." : "";
  return error ? { error } : { value: v };
}
// The public version of a post, in the same shape as every other internship. It never contains the contact's name or email.
export const toRole = p => ({ id: "dw" + p.id, s: "darwaza", c: p.company, t: p.title, city: p.city, n: "India", f: p.field, u: p.website, d: p.created.slice(0, 10), e: p.closes, r: !!p.remote,
  x: { student: { v: true, q: p.who }, pay: p.stipend > 0 ? { v: "paid", amt: `₹${p.stipend.toLocaleString("en-IN")} a month` } : { v: "unpaid" }, duration: { v: `${p.months} month${p.months === 1 ? "" : "s"}` }, skills: p.skills.split(",").map(s => s.trim()).filter(Boolean).slice(0, 7), work: p.work.split("\n") } });
export function warnings(p) { // shown to the person who approves the post
  const host = s => s.toLowerCase().replace(/^www\./, ""), site = host(new URL(p.website).hostname), mail = host(p.email.split("@")[1]);
  const text = [p.title, p.work, p.who, p.skills].join(". "), out = flags(text);
  if (site !== mail && !site.endsWith("." + mail) && !mail.endsWith("." + site)) out.push(`The email (${mail}) does not match the website (${site}).`);
  if (!p.stipend) out.push("This internship is unpaid."); if (/\b(commission|target|incentive)s?\b/i.test(text)) out.push("Mentions commission or targets. Ask if the stipend is fixed.");
  return out;
}
