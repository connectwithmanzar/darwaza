// Movement shared by the main site and the join page. Everything here is decoration: the site works without it.
const root = document.documentElement, slow = matchMedia("(prefers-reduced-motion:reduce)");
try { if (localStorage.getItem("darwaza-still")) root.classList.add("still"); } catch {}
export const calm = () => slow.matches || root.classList.contains("still");
export function still(on) { root.classList.toggle("still", on); try { on ? localStorage.setItem("darwaza-still", "1") : localStorage.removeItem("darwaza-still"); } catch {} }
export const mine = field => { field ? root.dataset.f = field : delete root.dataset.f; };
export function morph(change) { // cross-fades the page between two states
  if (calm() || !document.startViewTransition) return change(); const t = document.startViewTransition(change); for (const k of ["ready", "finished"]) t[k].catch(() => {});
}
export function countTo(el, n, text) { // rolls a number up or down to its new value
  const from = +el.dataset.n || 0; el.dataset.n = n; clearInterval(el.roll); if (calm() || from === n) return el.textContent = text(n);
  let i = 0; el.roll = setInterval(() => { i++; el.textContent = text(Math.round(from + (n - from) * (1 - (1 - i / 16) ** 3))); if (i === 16) clearInterval(el.roll); }, 32);
}
export function typing(input, words) { // example searches type themselves until the visitor starts
  const plain = input.placeholder; let w = 0, n = 0, back = false;
  const step = () => { if (calm() || document.activeElement === input || input.value) { input.placeholder = plain; n = 0; back = false; return setTimeout(step, 1200); }
    if (document.hidden || !input.offsetParent) return setTimeout(step, 1500); const t = words[w]; n += back ? -1 : 1; input.placeholder = "Try " + t.slice(0, n) + (n < t.length ? "|" : "");
    if (n === t.length && !back) { back = true; return setTimeout(step, 1900); } if (!n) { back = false; w = (w + 1) % words.length; } setTimeout(step, back ? 32 : 75); };
  setTimeout(step, 1600);
}
export function through(door, then) { // walking through a door: its light fills the screen
  if (calm()) return then(); const b = door.querySelector(".arch").getBoundingClientRect(), x = b.left + b.width / 2, y = b.top + b.height * .6, el = document.createElement("i");
  el.className = "burst"; el.style.cssText = `left:${x}px;top:${y}px;background:${getComputedStyle(door).getPropertyValue("--f")}`; document.body.append(el);
  const main = document.querySelector("main"), m = main.getBoundingClientRect(); main.style.transformOrigin = `${x - m.left}px ${y - m.top}px`; main.classList.add("walk");
  setTimeout(() => { then(); setTimeout(() => { el.classList.add("gone"); main.classList.remove("walk"); setTimeout(() => el.remove(), 500); }, 60); }, 520);
}
addEventListener("pageshow", e => { if (e.persisted) { document.querySelectorAll(".burst").forEach(b => b.remove()); document.querySelector("main")?.classList.remove("walk"); } });
const lift = () => document.querySelector("header")?.classList.toggle("up", scrollY > 24); addEventListener("scroll", lift, { passive: true }); lift();
