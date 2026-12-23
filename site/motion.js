// Light and movement shared by the main site and the join page. Everything here is decoration: the site works without it.
const root = document.documentElement, slow = matchMedia("(prefers-reduced-motion:reduce)");
try { if (localStorage.getItem("darwaza-still")) root.classList.add("still"); } catch {}
export const calm = () => slow.matches || root.classList.contains("still");
export function still(on) { root.classList.toggle("still", on); try { on ? localStorage.setItem("darwaza-still", "1") : localStorage.removeItem("darwaza-still"); } catch {} }
export const mine = field => { field ? root.dataset.f = field : delete root.dataset.f; };   // after joining, the site is lit in the colour of the student's own door
const colour = el => getComputedStyle(el).getPropertyValue("--f");
export function shine(aura, el, tint) { // moves the big soft light behind an element
  if (!aura || !el) return; const a = aura.parentElement.getBoundingClientRect(), b = el.getBoundingClientRect(); if (!b.width) return;
  aura.style.transform = `translate(${b.left - a.left + b.width / 2}px,${b.top - a.top + b.height * .6}px) scale(var(--big,4.6))`;
  if (!aura.children.length) aura.append(document.createElement("b"), document.createElement("b")); // two layers fade into each other, which stays smooth on cheap phones
  const now = aura.querySelector(".on"), next = now === aura.firstChild ? aura.lastChild : aura.firstChild, c = tint || colour(el);
  if (now?.dataset.c !== c) { next.dataset.c = next.style.color = c; now?.classList.remove("on"); next.classList.add("on"); }
}
export function street(ul, aura) { // the doors open one after another, and follow the visitor's pointer
  let at = -1, held = false, seen = true; const doors = () => [...ul.querySelectorAll(".door")];
  const light = d => { for (const x of doors()) x.classList.toggle("lit", x === d); shine(aura, d); ul.parentElement.style.setProperty("--lit", colour(d)); };
  const tick = () => { const all = doors(); if (calm()) return all.forEach(d => { d.classList.add("open"); d.classList.remove("lit"); }); if (held || !seen || document.hidden || !all.length) return; at = (at + 1) % all.length; light(all[at]); };
  new IntersectionObserver(e => seen = e[0].isIntersecting).observe(ul);
  ul.addEventListener("pointerover", e => { const d = e.target.closest(".door"); if (d && e.pointerType === "mouse" && !calm()) { held = true; at = doors().indexOf(d); light(d); } });
  ul.addEventListener("focusin", e => { const d = e.target.closest(".door"); if (d && !calm()) { held = true; light(d); } }); ul.addEventListener("focusout", () => held = false);
  ul.addEventListener("pointerleave", () => { held = false; ul.style.setProperty("--mx", 0); });
  ul.addEventListener("pointermove", e => { if (e.pointerType !== "mouse" || calm()) return; const b = ul.getBoundingClientRect(); ul.style.setProperty("--mx", ((e.clientX - b.left) / b.width * 2 - 1).toFixed(2)); });
  ul.addEventListener("click", e => { const d = e.target.closest("a.door"); if (!d || calm() || e.metaKey || e.ctrlKey || e.shiftKey || e.button) return; e.preventDefault(); held = true; light(d); through(d, () => location.href = d.href); });
  doors().forEach((d, i) => setTimeout(() => d.classList.add("open"), calm() ? 0 : 650 + i * 140)); setTimeout(() => { tick(); setInterval(tick, 1600); }, calm() ? 0 : 2300); return tick;
}
export function through(door, then) { // walking through a door: its light fills the screen
  if (calm()) return then(); const b = door.querySelector(".arch").getBoundingClientRect(), x = b.left + b.width / 2, y = b.top + b.height * .6, el = document.createElement("i");
  el.className = "burst"; el.style.cssText = `left:${x}px;top:${y}px;background:${colour(door)}`; document.body.append(el);
  const main = document.querySelector("main"), m = main.getBoundingClientRect(); main.style.transformOrigin = `${x - m.left}px ${y - m.top}px`; main.classList.add("walk");
  setTimeout(() => { then(); setTimeout(() => { el.classList.add("gone"); main.classList.remove("walk"); setTimeout(() => el.remove(), 500); }, 60); }, 520);
}
addEventListener("pageshow", e => { if (e.persisted) { document.querySelectorAll(".burst").forEach(b => b.remove()); document.querySelector("main")?.classList.remove("walk"); } });
addEventListener("pointermove", e => { if (e.pointerType !== "mouse") return; const li = e.target.closest?.(".list>li"); if (!li) return; const b = li.getBoundingClientRect(); li.style.setProperty("--px", e.clientX - b.left + "px"); li.style.setProperty("--py", e.clientY - b.top + "px"); }, { passive: true });
