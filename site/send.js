// What the pages use to talk to the server, and what this browser remembers about a student who joined.
import { CV_BYTES } from "./trial.js";
const JOIN = "darwaza-join";
export const joined = () => { try { return JSON.parse(localStorage.getItem(JOIN)) || null; } catch { return null; } };
export const remember = j => { try { j ? localStorage.setItem(JOIN, JSON.stringify({ ...j, at: Date.now() })) : localStorage.removeItem(JOIN); } catch {} };
export async function trial(act, data) { try { return await (await fetch("api/trial", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ act, data }), signal: AbortSignal.timeout(20000) })).json(); } catch { return { error: "We couldn't reach the server. Please try again." }; } }
export const cvProblem = f => f && (f.size > CV_BYTES || !/\.pdf$/i.test(f.name)) ? "Your CV must be a PDF of 1 MB or less." : "";
export async function sendCv(token, file) {
  try { const text = await new Promise((ok, no) => { const f = new FileReader(); f.onload = () => ok(f.result.split(",")[1] || ""); f.onerror = no; f.readAsDataURL(file); });
    return await (await fetch("api/trial?cv", { method: "POST", headers: { "Content-Type": "text/plain", "X-Token": token }, body: text, signal: AbortSignal.timeout(60000) })).json(); } catch { return { error: "Your CV didn't upload. Please try again." }; }
}
