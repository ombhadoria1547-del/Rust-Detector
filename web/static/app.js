"use strict";
const $ = (s, el = document) => el.querySelector(s);
const css = (v) => getComputedStyle(document.documentElement).getPropertyValue(v).trim();
const C = { ink: css("--ink"), muted: css("--muted"), rule: css("--rule"), oxide: css("--oxide"), oxideHi: css("--oxide-hi"), fx: css("--fx"), fy: css("--fy"), steel: css("--steel"), plate: css("--plate") };
const fmt = (v, d = 1) => Number(v).toFixed(d);
const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]));
const NS = "http://www.w3.org/2000/svg";
const state = { angle: 0, readings: [], truth: null, result: null, calib: null, charts: {}, sceneRust: 0, pattern: null };
const reduced = matchMedia("(prefers-reduced-motion: reduce)").matches;

async function api(path, body) {
  let r;
  try { r = await fetch(path, body ? { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) } : {}); }
  catch { throw new Error("Can't reach the rust detector server. Check that it is still running (run_website.bat), then try again."); }
  let j = null; try { j = await r.json(); } catch { /* not JSON */ }
  if (!r.ok || !j) throw new Error((j && j.error) || `The server could not handle that request (status ${r.status}).`);
  return j;
}

/* ---------- forgiving number input ---------- */
const NUM = String.raw`(?:\d+\.?\d*|\.\d+)(?:[eE][+-]?\d+)?`;
const RE_NUM = new RegExp(`^[+-]?${NUM}$`), RE_CPLX = new RegExp(`^([+-]?${NUM})([+-])(${NUM})?\\*?[ij]$`), RE_IMAG = new RegExp(`^([+-]?${NUM})?\\*?[ij]$`);
function clean(s) {
  return String(s).replace(/[−‒–—‐‑﹣－]/g, "-").replace(/[\s   ']/g, "").replace(/^\((.*)\)$/, "$1");
}
/* "−0,123", "1.2E-05", " 0.5 " -> number; anything else -> NaN */
function parseNum(s) {
  let t = clean(s); if (!t) return NaN;
  if (t.includes(",") && !t.includes(".")) t = t.replace(",", ".");
  return RE_NUM.test(t) ? Number(t) : NaN;
}
/* "0.12-0.34i", "(0.1+2e-3j)" -> [re, im]; else null */
function parseComplex(s) {
  let t = clean(s); if (t.includes(",") && !t.includes(".")) t = t.replace(/,/g, ".");
  let m = t.match(RE_CPLX); if (m) return [Number(m[1]), Number(m[2] + (m[3] ?? "1"))];
  m = t.match(RE_IMAG); if (m) return [0, Number(m[1] ?? "1")];
  return null;
}
/* a pasted row: tab, newline, semicolon or ", " separated; commas are separators when dots are present */
function splitRow(s) {
  const t = String(s).trim();
  const sep = /[\t\r\n;]/.test(t) ? /[\t\r\n;]+/ : t.includes(".") && t.includes(",") ? /[,\s]+/ : /,\s+|\s+/;
  return t.split(sep).map((x) => x.trim()).filter(Boolean);
}

/* ---------- receiver ring and the iron sample ---------- */
const R = 160, svg = $("#ring"), ring = {};
function el(tag, attrs, parent = svg) { const e = document.createElementNS(NS, tag); for (const k in attrs) e.setAttribute(k, attrs[k]); parent.appendChild(e); return e; }
const pt = (deg, r) => { const a = deg * Math.PI / 180; return [r * Math.cos(a), -r * Math.sin(a)]; };
const recv = (a) => Math.round((((a % 360) + 360) % 360) / (360 / 99)) % 99;
const BAR = { w: 76, h: 30 };
function rand(seed) { return () => { seed = (seed * 16807) % 2147483647; return (seed - 1) / 2147483646; }; }
function buildRing() {
  svg.innerHTML = "";
  const defs = el("defs", {});
  const g1 = el("linearGradient", { id: "steel", x1: 0, y1: 0, x2: 0, y2: 1 }, defs);
  el("stop", { offset: "0", "stop-color": "#B9C3CB" }, g1); el("stop", { offset: "0.5", "stop-color": "#7E8A95" }, g1); el("stop", { offset: "1", "stop-color": "#5B6670" }, g1);
  const g2 = el("radialGradient", { id: "oxide", cx: "50%", cy: "45%", r: "70%" }, defs);
  el("stop", { offset: "0", "stop-color": "#B4532A" }, g2); el("stop", { offset: "0.7", "stop-color": "#8A3A1C" }, g2); el("stop", { offset: "1", "stop-color": "#5E2712" }, g2);
  const cp = el("clipPath", { id: "barclip" }, defs); el("rect", { x: -BAR.w / 2, y: -BAR.h / 2, width: BAR.w, height: BAR.h, rx: 4 }, cp);

  el("circle", { class: "track", r: R });
  ring.patG = el("g", {});
  ring.dots = [];
  for (let i = 0; i < 99; i++) { const [x, y] = pt(i * 360 / 99, R); ring.dots.push(el("circle", { class: "rx", cx: x, cy: y, r: 3 })); }
  for (const d of [0, 90, 180, 270]) { const [x, y] = pt(d, R + 22); el("text", { class: "deg", x, y: d === 180 ? y - 16 : y + 4, "text-anchor": "middle" }).textContent = d + "°"; }
  // transmitter on the left, outside the ring
  const tx = el("g", { transform: "translate(-192 0)" });
  el("rect", { class: "tx", x: -6, y: -9, width: 7, height: 18, rx: 2 }, tx);
  el("path", { class: "tx", d: "M1 -5 L7 0 L1 5 Z" }, tx);
  el("text", { class: "tx-label", x: -2, y: 22, "text-anchor": "middle" }, tx).textContent = "Tx";
  ring.beam = el("line", { class: "beam", x1: 0, y1: 0 });

  // iron bar: steel, oxide layer and pits that appear as rust rises
  const bar = el("g", { "clip-path": "url(#barclip)" });
  el("rect", { x: -BAR.w / 2, y: -BAR.h / 2, width: BAR.w, height: BAR.h, fill: "url(#steel)" }, bar);
  for (let i = 0; i < 5; i++) el("line", { x1: -BAR.w / 2, x2: BAR.w / 2, y1: -10 + i * 5, y2: -10 + i * 5, stroke: "#ffffff", "stroke-opacity": 0.07 }, bar);
  ring.oxide = el("rect", { class: "iron-rust", x: -BAR.w / 2, y: -BAR.h / 2, width: BAR.w, height: BAR.h, fill: "url(#oxide)", opacity: 0 }, bar);
  const rnd = rand(7); ring.pits = [];
  for (let i = 0; i < 46; i++) {
    const at = rnd() * 100, cx = (rnd() - 0.5) * BAR.w, cy = (rnd() - 0.5) * BAR.h, r = 0.8 + rnd() * 2.6;
    const c = el("circle", { class: "pit", cx: cx.toFixed(1), cy: cy.toFixed(1), r: r.toFixed(1), fill: rnd() < 0.5 ? "#3A1A0D" : "#D9773F", opacity: 0 }, bar);
    ring.pits.push([at, c]);
  }
  el("rect", { x: -BAR.w / 2 + 0.5, y: -BAR.h / 2 + 0.5, width: BAR.w - 1, height: BAR.h - 1, rx: 4, fill: "none", stroke: "#0E1316", "stroke-opacity": 0.6 });

  ring.handle = el("circle", { class: "handle", r: 10, tabindex: 0, role: "slider", "aria-label": "Angle of the reading being entered", "aria-valuemin": 0, "aria-valuemax": 360 });
  ring.label = el("text", { class: "angle-text", "text-anchor": "middle" });
  setAngle(0);
}
function markUsed() { const used = new Set(state.readings.map((r) => recv(r.angle))); ring.dots.forEach((d, i) => d.classList.toggle("used", used.has(i))); }
function ping(angle) {
  if (reduced) return;
  const [x, y] = pt(recv(angle) * 360 / 99, R);
  const c = el("circle", { class: "ping", cx: x, cy: y, r: 4 }); setTimeout(() => c.remove(), 950);
}
function setAngle(a, fromInput) {
  a = ((a % 360) + 360) % 360; state.angle = a;
  const [x, y] = pt(a, R); ring.handle.setAttribute("cx", x); ring.handle.setAttribute("cy", y); ring.handle.setAttribute("aria-valuenow", a.toFixed(1));
  ring.beam.setAttribute("x2", x); ring.beam.setAttribute("y2", y);
  const [lx, ly] = pt(a, R - 30); ring.label.setAttribute("x", lx); ring.label.setAttribute("y", ly + 5); ring.label.textContent = a.toFixed(1) + "°";
  ring.dots.forEach((d, i) => d.classList.toggle("on", i === recv(a)));
  if (!fromInput) { form.angle.value = +a.toFixed(4); fieldMsg("angle"); }
}
function setRust(r) {
  r = Math.max(0, Math.min(100, r ?? 0)); state.sceneRust = r;
  ring.oxide.setAttribute("opacity", (0.08 + 0.85 * r / 100).toFixed(3));
  ring.pits.forEach(([at, c]) => c.setAttribute("opacity", r > at ? 0.85 : 0));
  if (reduced) drawScene();
}
function drawPattern(p) {
  state.pattern = p;
  ring.patG.innerHTML = "";
  const max = Math.max(...p.ex, ...p.ey, ...p.ex0, ...p.ey0);
  const path = (vals) => vals.map((v, i) => { const [x, y] = pt(p.angle[i], 48 + 98 * v / max); return (i ? "L" : "M") + x.toFixed(1) + " " + y.toFixed(1); }).join(" ") + "Z";
  el("path", { class: "pat x ref", d: path(p.ex0) }, ring.patG); el("path", { class: "pat y ref", d: path(p.ey0) }, ring.patG);
  el("path", { class: "pat x", d: path(p.ex) }, ring.patG); el("path", { class: "pat y", d: path(p.ey) }, ring.patG);
}
function angleFromEvent(e) { const b = svg.getBoundingClientRect(); const x = (e.clientX - b.left) / b.width * 400 - 200, y = (e.clientY - b.top) / b.height * 400 - 200; return Math.atan2(-y, x) * 180 / Math.PI; }
let dragging = false;
svg.addEventListener("pointerdown", (e) => { dragging = true; svg.setPointerCapture(e.pointerId); setAngle(angleFromEvent(e)); });
svg.addEventListener("pointermove", (e) => { if (dragging) setAngle(angleFromEvent(e)); });
svg.addEventListener("pointerup", () => { dragging = false; });
svg.addEventListener("pointercancel", () => { dragging = false; });
svg.addEventListener("keydown", (e) => {
  const step = (e.shiftKey ? 5 : 1) * 360 / 99;
  if (["ArrowLeft", "ArrowDown"].includes(e.key)) { setAngle(state.angle - step); e.preventDefault(); }
  if (["ArrowRight", "ArrowUp"].includes(e.key)) { setAngle(state.angle + step); e.preventDefault(); }
});

/* ---------- live scene: incident wave from the transmitter, scattered wave from the bar ---------- */
/* makeScene draws on one canvas in ring units (-200..200). opts: rust() 0-100, pattern() {angle, norm} or null,
   lit() receiver indices to glow, full: also draw the ring, transmitter, bar and field outlines (used where there is no SVG on top) */
const TX = -192, SPACING = 26, SPEED = 34;
function rgba(hex, a) { const n = parseInt(hex.slice(1), 16); return `rgba(${n >> 16},${(n >> 8) & 255},${n & 255},${Math.max(0, Math.min(1, a)).toFixed(3)})`; }
function mix(h1, h2, t) { const a = parseInt(h1.slice(1), 16), b = parseInt(h2.slice(1), 16); const c = (s) => Math.round(((a >> s) & 255) * (1 - t) + ((b >> s) & 255) * t); return "#" + ((c(16) << 16) | (c(8) << 8) | c(0)).toString(16).padStart(6, "0"); }
const PITS = (() => { const rnd = rand(7), out = []; for (let i = 0; i < 46; i++) out.push({ at: rnd() * 100, x: (rnd() - 0.5) * BAR.w, y: (rnd() - 0.5) * BAR.h, r: 0.8 + rnd() * 2.6, dark: rnd() < 0.5 }); return out; })();
const scenes = [];
function makeScene(canvas, opts) {
  const ctx = canvas.getContext("2d"), sc = { canvas, opts, scale: 1, visible: true, phase: SPACING / 2 };
  sc.size = () => {
    const dpr = Math.min(window.devicePixelRatio || 1, 2), w = canvas.clientWidth; if (!w) return;
    canvas.width = Math.round(w * dpr); canvas.height = Math.round(w * dpr); sc.scale = w * dpr / 400; sc.draw(0);
  };
  const patternAt = (deg) => { const p = opts.pattern(); if (!p || !p.norm) return 1; const i = Math.round((((deg % 360) + 360) % 360) / (360 / p.angle.length)) % p.angle.length; return p.norm[i]; };
  function statics(rust) {
    ctx.strokeStyle = C.rule; ctx.lineWidth = 1; ctx.beginPath(); ctx.arc(0, 0, R, 0, 2 * Math.PI); ctx.stroke();
    for (let i = 0; i < 99; i++) { const [x, y] = pt(i * 360 / 99, R); ctx.fillStyle = "#3B4853"; ctx.beginPath(); ctx.arc(x, y, 2.6, 0, 2 * Math.PI); ctx.fill(); }
    const p = opts.pattern();
    if (p && p.ex) {
      const max = Math.max(...p.ex, ...p.ey, ...p.ex0, ...p.ey0);
      const line = (vals, col, dash, w) => { ctx.strokeStyle = col; ctx.setLineDash(dash); ctx.lineWidth = w; ctx.beginPath(); vals.forEach((v, i) => { const [x, y] = pt(p.angle[i], 48 + 98 * v / max); i ? ctx.lineTo(x, y) : ctx.moveTo(x, y); }); ctx.closePath(); ctx.stroke(); ctx.setLineDash([]); };
      line(p.ex0, rgba(C.fx, 0.5), [4, 4], 1.1); line(p.ey0, rgba(C.fy, 0.5), [4, 4], 1.1); line(p.ex, C.fx, [], 2); line(p.ey, C.fy, [], 2);
    }
    ctx.fillStyle = C.oxideHi; ctx.fillRect(TX - 6, -9, 7, 18); ctx.beginPath(); ctx.moveTo(TX + 1, -5); ctx.lineTo(TX + 7, 0); ctx.lineTo(TX + 1, 5); ctx.fill();
    const g = ctx.createLinearGradient(0, -BAR.h / 2, 0, BAR.h / 2); g.addColorStop(0, "#B9C3CB"); g.addColorStop(0.5, "#7E8A95"); g.addColorStop(1, "#5B6670");
    ctx.save(); ctx.beginPath(); ctx.roundRect(-BAR.w / 2, -BAR.h / 2, BAR.w, BAR.h, 4); ctx.clip();
    ctx.fillStyle = g; ctx.fillRect(-BAR.w / 2, -BAR.h / 2, BAR.w, BAR.h);
    ctx.fillStyle = rgba("#9A4220", 0.08 + 0.85 * rust); ctx.fillRect(-BAR.w / 2, -BAR.h / 2, BAR.w, BAR.h);
    for (const q of PITS) if (rust * 100 > q.at) { ctx.fillStyle = q.dark ? "rgba(58,26,13,.85)" : "rgba(217,119,63,.85)"; ctx.beginPath(); ctx.arc(q.x, q.y, q.r, 0, 2 * Math.PI); ctx.fill(); }
    ctx.restore();
  }
  sc.draw = (dt) => {
    sc.phase = (sc.phase + dt * SPEED) % SPACING;
    const rust = opts.rust() / 100, phase = sc.phase;
    ctx.setTransform(1, 0, 0, 1, 0, 0); ctx.clearRect(0, 0, canvas.width, canvas.height);
    ctx.setTransform(sc.scale, 0, 0, sc.scale, canvas.width / 2, canvas.height / 2);
    ctx.lineCap = "round";
    if (opts.full) statics(rust);
    const reach = -BAR.w / 2 - TX;
    for (let r = phase; r < reach; r += SPACING) {
      const a = 0.18 + 0.5 * (r / reach);
      ctx.strokeStyle = rgba(C.ink, 0.35 * Math.sin(Math.PI * Math.min(1, r / reach)) + 0.08);
      ctx.lineWidth = 1.4; ctx.beginPath(); ctx.arc(TX, 0, r, -a * 0.45, a * 0.45); ctx.stroke();
    }
    const col = mix(C.fx, C.oxideHi, rust), strength = 1 - 0.55 * rust, SEG = 48, lit = opts.lit();
    for (let r = BAR.w / 2 + phase; r < 205; r += SPACING) {
      const fade = 1 - (r - BAR.w / 2) / (205 - BAR.w / 2);
      for (let s = 0; s < SEG; s++) {
        const d0 = s * 360 / SEG, d1 = (s + 1) * 360 / SEG, k = patternAt((d0 + d1) / 2);
        ctx.strokeStyle = rgba(col, 0.55 * fade * strength * (0.25 + 0.75 * k)); ctx.lineWidth = 1 + 1.6 * k * fade;
        ctx.beginPath(); ctx.arc(0, 0, r, -d1 * Math.PI / 180, -d0 * Math.PI / 180); ctx.stroke();
      }
      const near = 1 - Math.abs(r - R) / 9;
      if (near > 0) for (const i of lit) {
        const [x, y] = pt(i * 360 / 99, R), g = ctx.createRadialGradient(x, y, 0, x, y, 14);
        g.addColorStop(0, rgba(C.fx, 0.75 * near)); g.addColorStop(1, rgba(C.fx, 0));
        ctx.fillStyle = g; ctx.beginPath(); ctx.arc(x, y, 14, 0, 2 * Math.PI); ctx.fill();
      }
    }
    const g = ctx.createRadialGradient(0, 0, 10, 0, 0, 70);
    g.addColorStop(0, rgba(C.oxideHi, 0.05 + 0.22 * rust)); g.addColorStop(1, rgba(C.oxideHi, 0));
    ctx.fillStyle = g; ctx.beginPath(); ctx.arc(0, 0, 70, 0, 2 * Math.PI); ctx.fill();
  };
  new ResizeObserver(sc.size).observe(canvas);
  if (!reduced) new IntersectionObserver((es) => { sc.visible = es[0].isIntersecting; }).observe(canvas);
  scenes.push(sc); sc.size(); return sc;
}
let lastT = 0;
function loop(t) {
  const dt = lastT ? Math.min((t - lastT) / 1000, 0.1) : 0; lastT = t;
  if (!document.hidden) for (const sc of scenes) if (sc.visible && sc.canvas.clientWidth) sc.draw(dt);
  requestAnimationFrame(loop);
}
function drawScene() { for (const sc of scenes) sc.draw(0); }   // one still frame (reduced motion, or after a change)
let mainScene = null;
function startScene() {
  mainScene = makeScene($("#scene"), {
    rust: () => state.sceneRust, pattern: () => state.pattern,
    lit: () => { const s = new Set(state.readings.map((x) => recv(x.angle))); s.add(recv(state.angle)); return s; },
  });
  if (!reduced) requestAnimationFrame(loop);
}

/* ---------- readings ---------- */
const form = $("#reading"), FIELDS = ["ex_re", "ex_im", "ey_re", "ey_im", "angle"], VALS = ["ex_re", "ex_im", "ey_re", "ey_im"];
const PAIR = { ex_re: ["ex_re", "ex_im"], ex_im: ["ex_re", "ex_im"], ey_re: ["ey_re", "ey_im"], ey_im: ["ey_re", "ey_im"] };
state.editing = null; state.active = [];
try { state.past = JSON.parse(localStorage.getItem("rust-past") || "[]"); if (!Array.isArray(state.past)) state.past = []; } catch { state.past = []; }
function savePast() { try { localStorage.setItem("rust-past", JSON.stringify(state.past)); } catch { /* storage full or blocked */ } }
function showNotice(msg) { const e = $("#notice"); e.textContent = msg; e.hidden = !msg; }
function showError(msg) { const e = $("#form-error"); e.textContent = msg; e.hidden = !msg; }
const val = (n) => n === "angle" ? parseNum(form.angle.value) : parseNum(form[n].value);
/* inline message under one box; strict marks empty boxes too */
function fieldMsg(n, strict = false) {
  const box = form[n], m = $("#m-" + n), raw = box.value.trim(), v = val(n);
  let msg = "", bad = false, ok = false;
  if (!raw) { if (strict) { msg = "Required"; bad = true; } }
  else if (!isFinite(v)) { msg = parseComplex(raw) ? "Complex value: paste it into Real to split it" : "Not a number"; bad = true; }
  else if (n === "angle" && (v < 0 || v >= 360)) { msg = `Read as ${fmt(((v % 360) + 360) % 360, 2)}°`; ok = true; }
  else if (n !== "angle" && Math.abs(v) > 3) { msg = "Far larger than any recorded field (up to about 1.25). Check the decimal point."; ok = false; }
  m.textContent = msg; m.classList.toggle("ok", ok);
  if (bad) box.setAttribute("aria-invalid", "true"); else box.removeAttribute("aria-invalid");
  return !bad;
}
function readForm(mark = true) {
  const out = {}, bad = [];
  for (const n of FIELDS) { const v = val(n); if (!isFinite(v)) bad.push(n); else out[n] = n === "angle" ? ((v % 360) + 360) % 360 : v; }
  if (mark) FIELDS.forEach((n) => fieldMsg(n, true));
  return { out, bad };
}
const formEmpty = () => VALS.every((n) => form[n].value.trim() === "");
const formComplete = () => readForm(false).bad.length === 0;
function clearForm() { VALS.forEach((n) => { form[n].value = ""; form[n].removeAttribute("aria-invalid"); $("#m-" + n).textContent = ""; }); }
function setEditing(i) {
  state.editing = i;
  $("#edit-title").textContent = i === null ? "Current reading" : `Editing saved reading ${i + 1} (${fmt(state.readings[i].angle)}°)`;
  $("#edit-title").classList.toggle("editing", i !== null);
  $("#save").textContent = i === null ? "Save & next reading" : "Update reading";
  $("#cancel-edit").hidden = i === null;
}
/* paste: a whole row, a complex value, or a single number in any notation */
function handlePaste(e, n) {
  const text = (e.clipboardData || window.clipboardData).getData("text"); if (!text) return;
  if (PAIR[n]) { const c = parseComplex(text.trim()); if (c) { e.preventDefault(); const [re, im] = PAIR[n]; form[re].value = c[0]; form[im].value = c[1]; fieldMsg(re); fieldMsg(im); liveUpdate(); return; } }
  const parts = splitRow(text);
  const nums = parts.map(parseNum);
  if (parts.length >= 4 && nums.every(isFinite)) {
    e.preventDefault();
    const order = parts.length >= 5 ? ["angle", ...VALS] : VALS;
    order.forEach((f, i) => { form[f].value = nums[i]; fieldMsg(f); });
    if (parts.length >= 5) setAngle(nums[0], true);
    showNotice(parts.length >= 5 ? "Row pasted: angle, Ex real, Ex imaginary, Ey real, Ey imaginary." : "Row pasted into the four field boxes.");
    liveUpdate(); return;
  }
  if (parts.length === 1 && isFinite(nums[0])) { e.preventDefault(); form[n].value = nums[0]; fieldMsg(n); if (n === "angle") setAngle(nums[0], true); liveUpdate(); }
}
/* tidy a typed value when leaving the box: unicode minus, decimal comma, a typed complex value */
function tidy(n) {
  const raw = form[n].value.trim(); if (!raw) { fieldMsg(n); return; }
  const v = parseNum(raw);
  if (isFinite(v)) { if (String(v) !== raw) form[n].value = v; }
  else if (PAIR[n]) { const c = parseComplex(raw); if (c) { const [re, im] = PAIR[n]; form[re].value = c[0]; form[im].value = c[1]; fieldMsg(re); fieldMsg(im); liveUpdate(); return; } }
  fieldMsg(n);
}
/* the readings used for an estimate: saved ones, with the form standing in for the one being edited, or added as the current reading */
function activeList() {
  const cur = formComplete() ? readForm(false).out : null, list = state.readings.map((r) => ({ ...r, kind: "saved" }));
  if (state.editing !== null) { if (cur) list[state.editing] = { ...cur, kind: "editing" }; }
  else if (cur) list.push({ ...cur, kind: "current" });
  return list;
}
const DISAGREE = 30;   // 95% of genuine readings on their own land within this of the combined estimate (held-out test)
const short = (r) => `Ex ${fmt(r.ex_re, 4)}${r.ex_im < 0 ? "−" : "+"}${fmt(Math.abs(r.ex_im), 4)}i, Ey ${fmt(r.ey_re, 4)}${r.ey_im < 0 ? "−" : "+"}${fmt(Math.abs(r.ey_im), 4)}i`;
function renderList(res) {
  const ol = $("#list"); ol.innerHTML = "";
  const list = res ? state.active : activeList();
  list.forEach((r, i) => {
    const li = document.createElement("li"); li.className = "row " + (r.kind === "current" ? "current" : r.kind === "editing" ? "editing" : "");
    const own = res && res.per_reading.length === list.length ? res.per_reading[i] : null;
    const off = own !== null && list.length > 1 && Math.abs(own - res.rust) > DISAGREE;
    const far = res && res.checks && res.checks[i] && res.checks[i].distance >= 0.25;
    if (off || far) li.classList.add("bad");
    const tag = own === null ? "" : `<em title="What this reading gives on its own">${off ? "disagrees: " : "alone "}${fmt(own, 0)}%</em>`;
    const label = r.kind === "current" ? "Current, not saved" : short(r);
    li.innerHTML = `<b>${fmt(r.angle)}°</b><span>${label}</span>${tag}` + (r.kind === "current" ? "<i></i>" : `<button type="button" aria-label="Delete reading at ${fmt(r.angle)}°">×</button>`);
    if (r.kind !== "current") {
      const idx = i;
      li.addEventListener("click", (e) => {
        if (e.target.closest("button")) return;
        const x = state.readings[idx]; FIELDS.forEach((n) => { form[n].value = x[n]; fieldMsg(n); });
        setAngle(x.angle, true); setEditing(idx); showNotice(""); showError("");
        form.ex_re.focus();
      });
      li.querySelector("button").addEventListener("click", () => {
        state.readings.splice(idx, 1); if (state.editing === idx) { setEditing(null); clearForm(); } else if (state.editing > idx) setEditing(state.editing - 1);
        state.truth = null; afterChange();
      });
      li.tabIndex = 0; li.addEventListener("keydown", (e) => { if (e.key === "Enter" && e.target === li) li.click(); });
    }
    ol.appendChild(li);
  });
  const n = state.readings.length;
  $("#list-title").textContent = !n ? "No saved readings" : state.truth ? `Dataset sample: file ${state.truth.file}, ${n} reading${n > 1 ? "s" : ""}` : `${n} saved reading${n > 1 ? "s" : ""} of this sample`;
  $("#sample-actions").hidden = !n && !formComplete(); $("#list-empty").hidden = !!n || list.length > 0; markUsed();
}
const sameReading = (a, b) => VALS.every((k) => a[k] === b[k]) && Math.abs(a.angle - b.angle) < 1e-6;
function saveReading() {
  const { out, bad } = readForm();
  if (bad.length) { showError("Fix the highlighted boxes: each needs a number, such as -0.0123 or 1.2E-03."); form[bad[0]].focus(); return false; }
  showError("");
  const dup = state.readings.findIndex((r, i) => i !== state.editing && sameReading(r, out));
  if (dup >= 0) { showError(`This reading is already saved (reading ${dup + 1}). Saving it twice would count it double.`); return false; }
  if (state.editing !== null) { state.readings[state.editing] = out; state.truth = null; showNotice(`Reading ${state.editing + 1} updated.`); setEditing(null); }
  else {
    if (state.truth) { state.readings = []; state.truth = null; showNotice("Started a new sample: the dataset readings that were loaded have been cleared."); }
    else showNotice(`Saved. Enter the next receiver of the same sample.`);
    state.readings.push(out);
  }
  ping(out.angle);
  clearForm(); form.ex_re.focus(); afterChange(); return true;
}
function afterChange() { renderList(); if (activeList().length) run(); else resetResult(); }
function resetResult() { state.result = null; $("#result").hidden = true; $("#result-empty").hidden = false; setRust(0); }
$("#save").addEventListener("click", saveReading);
$("#cancel-edit").addEventListener("click", () => { setEditing(null); clearForm(); afterChange(); });
$("#clear").addEventListener("click", () => { state.readings = []; state.truth = null; setEditing(null); clearForm(); showNotice("Sample discarded."); renderList(); resetResult(); });
$("#finish").addEventListener("click", async () => {
  if (!formEmpty() && !formComplete()) { const { bad } = readForm(); showError("Fix the highlighted boxes or clear them before finishing the sample."); form[bad[0]].focus(); return; }
  if (formComplete() && state.editing === null) state.readings.push(readForm(false).out);
  else if (formComplete() && state.editing !== null) state.readings[state.editing] = readForm(false).out;
  if (!state.readings.length) { showError("Save at least one reading first."); return; }
  setEditing(null); clearForm(); await run();
  const r = state.result; if (!r) return;
  state.past.unshift({ time: new Date().toLocaleString(), readings: state.readings, rust: r.rust, low: r.low, high: r.high, group: r.group, truth: state.truth });
  state.past = state.past.slice(0, 30); savePast();
  state.readings = []; state.truth = null; renderList(); renderPast(); resetResult();
  showNotice(`Sample saved to Past samples (${fmt(r.rust)}% rust). Enter the first receiver of the next sample.`);
});
function renderPast() {
  const ol = $("#past"); ol.innerHTML = ""; $("#past-box").hidden = !state.past.length;
  state.past.forEach((p, i) => {
    if (!p || !Array.isArray(p.readings) || !p.readings.length) return;
    const li = document.createElement("li"); li.tabIndex = 0;
    li.innerHTML = `<span><b>${fmt(p.rust)}%</b> from ${p.readings.length} reading${p.readings.length > 1 ? "s" : ""}, group ${esc(p.group)}${p.truth ? `, dataset file ${p.truth.file}` : ""}</span><em>${esc(p.time)}</em><button type="button" aria-label="Delete this past sample">×</button>`;
    li.addEventListener("click", (e) => {
      if (e.target.closest("button")) { state.past.splice(i, 1); savePast(); renderPast(); return; }
      state.readings = p.readings.map((r) => ({ ...r })); state.truth = p.truth || null; state.truthLogged = true; setEditing(null); clearForm();
      setAngle(state.readings[0].angle, true); showNotice(`Loaded the sample from ${p.time}. Click a reading to check or edit it.`); afterChange();
      window.scrollTo({ top: 0, behavior: reduced ? "auto" : "smooth" });
    });
    li.addEventListener("keydown", (e) => { if (e.key === "Enter") li.click(); });
    ol.appendChild(li);
  });
}
$("#past-clear").addEventListener("click", () => { state.past = []; try { localStorage.removeItem("rust-past"); } catch { /* blocked */ } renderPast(); });
form.addEventListener("submit", (e) => {
  e.preventDefault();
  if (!formEmpty() && !formComplete()) { const { bad } = readForm(); showError("Fix the highlighted boxes: each needs a number, such as -0.0123 or 1.2E-03."); form[bad[0]].focus(); return; }
  if (!activeList().length) { readForm(); showError("Enter a reading first: the four field values and the angle."); form.ex_re.focus(); return; }
  run();
});
/* live update: changing the angle or a value re-estimates once a result is showing */
let liveTimer = null;
function liveUpdate() { renderList(); if (!state.result || !formComplete()) return; clearTimeout(liveTimer); liveTimer = setTimeout(run, 180); }
form.angle.addEventListener("input", () => { const v = parseNum(form.angle.value); if (isFinite(v)) setAngle(v, true); });
FIELDS.forEach((n) => {
  form[n].addEventListener("input", () => { if (form[n].getAttribute("aria-invalid") || $("#m-" + n).textContent) fieldMsg(n); liveUpdate(); });
  form[n].addEventListener("blur", () => tidy(n));
  form[n].addEventListener("paste", (e) => handlePaste(e, n));
});
const _setAngle = setAngle;
setAngle = function (a, fromInput) { _setAngle(a, fromInput); if (state.result) liveUpdate(); };

let runSeq = 0, busyTimer = null;
function setBusy(on) {
  clearTimeout(busyTimer);
  if (on) busyTimer = setTimeout(() => { $("#busy").hidden = false; }, 160); else $("#busy").hidden = true;
  $("#estimate").disabled = on; $("#result").setAttribute("aria-busy", on);
}
async function run() {
  showError("");
  const list = activeList(); if (!list.length) return;
  const seq = ++runSeq; setBusy(true);
  try {
    const body = { readings: list.map(({ kind, ...r }) => r) };
    const r = await api("/api/predict", body);
    let held = null;
    if (state.truth) held = await api("/api/predict", { ...body, holdout: { file: state.truth.file, rust: state.truth.rust } });
    if (seq !== runSeq) return;   // a newer request superseded this one
    state.result = r; state.active = list;
    renderList(held ? { ...held, checks: r.checks } : r); renderResult(r, held);
    const first = list[list.length - 1];
    const [pat, curve] = await Promise.all([api(`/api/pattern?group=${r.group}&rust=${r.rust}`), api(`/api/curve?group=${r.group}&angle=${first.angle}`)]);
    if (seq !== runSeq) return;
    const m = Math.max(...pat.ex.map((v, i) => Math.hypot(v, pat.ey[i])));
    pat.norm = pat.ex.map((v, i) => Math.hypot(v, pat.ey[i]) / m);
    drawPattern(pat); setRust(r.rust);
    renderStats(r); consistChart(held || r, !!held); nChart(r); curveChart(curve, first, r);
    if (state.truth && !state.truthLogged) { addHistory(state.truth, r, held); state.truthLogged = true; }
  } catch (err) { if (seq === runSeq) showError(err.message); }
  finally { if (seq === runSeq) setBusy(false); }
}

function renderResult(r, held) {
  $("#result-empty").hidden = true; $("#result").hidden = false;
  const worst = Math.max(...r.checks.map((c) => c.distance)), doubtful = worst >= 0.25;
  $("#result").classList.toggle("doubtful", doubtful);
  $("#r-label").textContent = doubtful ? "No reliable estimate" : "Estimated rust";
  countTo($("#r-value"), r.rust);
  $("#r-mark").style.left = r.rust + "%";
  $("#r-band").style.left = r.low + "%"; $("#r-band").style.width = Math.max(r.high - r.low, 0.5) + "%";
  $("#r-range").textContent = `Likely between ${fmt(r.low, 0)}% and ${fmt(r.high, 0)}% (80% range)`;
  $("#r-n").textContent = `${r.n_readings} reading${r.n_readings > 1 ? "s" : ""} matched together`;
  $("#r-err").textContent = doubtful ? "Not known for readings outside the dataset" : `± ${fmt(r.typical_error)} rust % points`;
  $("#r-group").textContent = `Group ${r.group} (files ${r.files.join(", ")})`;
  const msgs = [];
  r.checks.forEach((c, i) => {
    const where = r.n_readings > 1 ? `Reading at ${fmt(r.angles[i])}°: ` : "";
    if (c.suspect) msgs.push(`<strong>${where}check ${esc(c.suspect.field)}.</strong> The other three values match file ${c.suspect.file} at ${fmt(c.suspect.rust)}% rust, where ${esc(c.suspect.field)} is ${c.suspect.expected.toPrecision(8)}. You entered ${c.suspect.entered.toPrecision(8)}.`);
    else if (c.distance >= 0.25) msgs.push(`<strong>${where}this reading doesn't match any recorded field at its angle.</strong> Check that each value is in the right box and the angle is right.`);
  });
  state.active.forEach((x) => {
    const v = [x.ex_re, x.ex_im, x.ey_re, x.ey_im]; let dup = false;
    for (let a = 0; a < 4; a++) for (let b = a + 1; b < 4; b++) if (v[a] === v[b] && v[a] !== 0) dup = true;
    if (dup) msgs.push(`Reading at ${fmt(x.angle)}°: two of its values are identical, which usually means one was pasted twice.`);
  });
  const src = held || r;
  const dis = r.n_readings > 1 ? src.per_reading.map((p, i) => [p, i]).filter(([p]) => Math.abs(p - src.rust) > DISAGREE) : [];
  if (dis.length) msgs.push(`<strong>${dis.length === 1 ? "One reading points" : dis.length + " readings point"} to a very different rust level</strong> (${dis.map(([p, i]) => `${fmt(r.angles[i])}° alone gives ${fmt(p, 0)}%`).join(", ")}). Check it belongs to this sample and was typed correctly.`);
  if (r.n_readings > 1 && dis.length) msgs.push("Only save readings from the same sample. A reading from another sample can shift the answer; small mix-ups can't be detected.");
  if (!doubtful && worst >= 0.12) msgs.push("Some readings sit a little outside the dataset, so the estimate may be less accurate than shown.");
  if (r.group === "B" && !doubtful) msgs.push("Group B readings barely change with rust (about 2% from clean to fully rusted), so even many receivers leave about ±10 points of error.");
  if (r.n_readings === 1 && !doubtful) msgs.push("Save this reading and add a few more receivers of the same sample to narrow this down: 3 receivers cut the error on group A from about 5.5 to 3.4 points.");
  const w = $("#r-warn"); w.innerHTML = msgs.map((m) => `<p>${m}</p>`).join(""); w.hidden = !msgs.length; w.classList.toggle("alert", doubtful);
  const t = $("#truth");
  if (state.truth) {
    t.innerHTML = `<span>Dataset sample: file ${state.truth.file}, ${r.n_readings} receiver${r.n_readings > 1 ? "s" : ""}</span><span>True rust <b>${fmt(state.truth.rust)}%</b></span>` +
      `<span>Live estimate off by <b>${fmt(Math.abs(r.rust - state.truth.rust))}</b> points</span>` +
      (held ? `<span>Held-out estimate <b>${fmt(held.rust)}%</b>, off by <b>${fmt(Math.abs(held.rust - state.truth.rust))}</b> points</span>` : "");
    t.hidden = false;
  } else t.hidden = true;
}
/* the big number rolls to its new value; the final text is always the exact estimate */
function countTo(node, target) {
  const from = parseFloat(node.textContent) || 0; node.dataset.target = target;
  if (reduced || Math.abs(target - from) < 0.05) { node.textContent = fmt(target); return; }
  const t0 = performance.now(), dur = 450;
  const step = (t) => {
    if (+node.dataset.target !== target) return;
    const k = Math.min(1, (t - t0) / dur), e = 1 - Math.pow(1 - k, 3);
    node.textContent = fmt(from + (target - from) * e);
    if (k < 1) requestAnimationFrame(step); else node.textContent = fmt(target);
  };
  requestAnimationFrame(step);
}

/* ---------- dataset check ---------- */
$("#example").addEventListener("click", () => loadSample({ file: 1, rust: 35, n: 3, start: 20 }));
const pick = $("#pick");
function syncPick() { $("#pick-rust-out").textContent = fmt(pick.rust.value) + "%"; }
pick.rust.addEventListener("input", syncPick);
pick.addEventListener("submit", (e) => { e.preventDefault(); loadSample({ file: pick.file.value, rust: pick.rust.value, n: pick.n.value }); window.scrollTo({ top: 0, behavior: reduced ? "auto" : "smooth" }); });
async function loadSample(q) {
  try {
    const s = await api("/api/sample?" + new URLSearchParams(q));
    state.readings = s.readings.map((r) => ({ ...r }));
    state.truth = { file: s.file, rust: s.rust }; state.truthLogged = false;
    setEditing(null); clearForm(); showNotice(""); showError("");
    _setAngle(s.readings[0].angle); renderList(); await run();
  } catch (err) { showError(err.message); }
}
function addHistory(t, r, h) {
  const tb = $("#history tbody"), tr = document.createElement("tr");
  tr.innerHTML = `<td>${t.file}</td><td>${r.n_readings}</td><td>${fmt(t.rust)}%</td><td>${fmt(r.rust)}%</td><td>${h ? fmt(h.rust) + "%" : "–"}</td><td>${h ? fmt(Math.abs(h.rust - t.rust)) : "–"}</td>`;
  tb.prepend(tr); while (tb.children.length > 12) tb.lastChild.remove();
}

/* ---------- trust charts ---------- */
const chartsReady = typeof Chart !== "undefined";
if (chartsReady) {
  Chart.defaults.font.family = css("--sans"); Chart.defaults.color = C.muted; Chart.defaults.borderColor = C.rule;
  Chart.defaults.animation.duration = reduced ? 0 : 400;
}
function alpha(hex, a) { const n = parseInt(hex.slice(1), 16); return `rgba(${n >> 16},${(n >> 8) & 255},${n & 255},${a})`; }
function calibFor(g, n) { const rows = state.calib[g], ms = Object.keys(rows).map(Number).sort((a, b) => a - b); const use = Math.max(...ms.filter((m) => m <= n).concat(ms[0])); return rows[use]; }
function renderStats(r) {
  if (!state.calib) return;
  const s = calibFor(r.group, r.n_readings);
  $("#trust-group").textContent = `group ${r.group}, ${r.n_readings} reading${r.n_readings > 1 ? "s" : ""}`;
  $("#stats").innerHTML = [
    [fmt(s.mae), "average error, rust % points"], [fmt(s.median), "median error"],
    [fmt(s.within5 * 100, 0) + "%", "of estimates within ±5 points"], [fmt(s.within10 * 100, 0) + "%", "of estimates within ±10 points"],
  ].map(([b, t]) => `<div class="stat"><b>${b}</b><span>${t}</span></div>`).join("");
}
function base(scales, plugins = {}) {
  return { responsive: true, maintainAspectRatio: false, scales, interaction: { mode: "nearest", intersect: false },
    plugins: Object.assign({ legend: { display: true, position: "bottom", labels: { boxHeight: 2, boxWidth: 18 } }, tooltip: { callbacks: { label: (c) => `${c.dataset.label}: ${fmt(c.parsed.y, 2)}` } } }, plugins) };
}
function upsert(id, cfg) { if (!chartsReady) return; if (state.charts[id]) state.charts[id].destroy(); state.charts[id] = new Chart(document.getElementById(id), cfg); }
function consistChart(r, isHeld) {
  $("#consist-note").textContent = isHeld ? " Dataset samples are shown held-out, as if the model had never seen them." : "";
  const ds = [
    { type: "scatter", label: isHeld ? "Single reading alone (held-out)" : "Single reading alone", data: r.angles.map((a, i) => ({ x: a, y: r.per_reading[i] })), pointRadius: r.n_readings > 30 ? 2.5 : 5, backgroundColor: alpha(C.fx, 0.7), borderWidth: 0 },
    { type: "line", label: isHeld ? "Combined estimate (held-out)" : "Combined estimate", data: [{ x: 0, y: r.rust }, { x: 360, y: r.rust }], borderColor: C.oxideHi, borderWidth: 2.5, pointRadius: 0 },
  ];
  if (state.truth) ds.push({ type: "line", label: "True rust", data: [{ x: 0, y: state.truth.rust }, { x: 360, y: state.truth.rust }], borderColor: C.ink, borderDash: [6, 5], borderWidth: 1.5, pointRadius: 0 });
  upsert("c-consist", { data: { datasets: ds }, options: base({ x: { type: "linear", min: 0, max: 360, ticks: { stepSize: 45 }, title: { display: true, text: "Receiver angle (°)" } }, y: { min: 0, max: 100, title: { display: true, text: "Rust %" } } }) });
}
function nChart(r) {
  if (!state.calib) return;
  const col = { A: C.fx, B: C.oxideHi };
  const ds = ["A", "B"].map((g) => ({ type: "line", label: g === "A" ? "Group A (files 1, 2, 3, 4, 6, 10)" : "Group B (files 5, 7, 8, 9)", data: Object.entries(state.calib[g]).map(([m, s]) => ({ x: +m, y: s.mae })), borderColor: col[g], backgroundColor: col[g], borderWidth: 2, pointRadius: 3 }));
  const cur = calibFor(r.group, r.n_readings);
  ds.push({ type: "scatter", label: "Your readings", data: [{ x: Math.min(r.n_readings, 99), y: cur.mae }], pointRadius: 9, backgroundColor: "rgba(0,0,0,0)", borderColor: C.ink, borderWidth: 2.5 });
  upsert("c-n", { data: { datasets: ds }, options: base({ x: { type: "logarithmic", min: 1, max: 99, title: { display: true, text: "Number of receivers used" }, ticks: { callback: (v) => [1, 2, 3, 5, 10, 25, 50, 99].includes(v) ? v : "" } }, y: { beginAtZero: true, title: { display: true, text: "Average error (points)" } } }) });
}
function curveChart(curve, reading, r) {
  const xs = curve.rust, line = (arr) => arr.map((y, i) => ({ x: xs[i], y }));
  const exm = Math.hypot(reading.ex_re, reading.ex_im), eym = Math.hypot(reading.ey_re, reading.ey_im);
  const top = Math.max(...curve.ex.hi, ...curve.ey.hi, exm, eym) * 1.08;
  const ds = [
    { label: "spread x1", data: line(curve.ex.lo), borderWidth: 0, pointRadius: 0 },
    { label: "spread x2", data: line(curve.ex.hi), borderWidth: 0, pointRadius: 0, fill: "-1", backgroundColor: alpha(C.fx, 0.18) },
    { label: "|Ex| dataset", data: line(curve.ex.mean), borderColor: C.fx, borderWidth: 2, pointRadius: 0 },
    { label: "spread y1", data: line(curve.ey.lo), borderWidth: 0, pointRadius: 0 },
    { label: "spread y2", data: line(curve.ey.hi), borderWidth: 0, pointRadius: 0, fill: "-1", backgroundColor: alpha(C.fy, 0.18) },
    { label: "|Ey| dataset", data: line(curve.ey.mean), borderColor: C.fy, borderWidth: 2, pointRadius: 0 },
    { label: "Your |Ex|", data: [{ x: 0, y: exm }, { x: 100, y: exm }], borderColor: C.fx, borderDash: [6, 5], borderWidth: 1.5, pointRadius: 0 },
    { label: "Your |Ey|", data: [{ x: 0, y: eym }, { x: 100, y: eym }], borderColor: C.fy, borderDash: [6, 5], borderWidth: 1.5, pointRadius: 0 },
    { label: "Estimate", data: [{ x: r.rust, y: 0 }, { x: r.rust, y: top }], borderColor: C.oxideHi, borderWidth: 2.5, pointRadius: 0 },
  ];
  $("#c1-angle").textContent = fmt(reading.angle) + "°";
  upsert("c-curve", { type: "line", data: { datasets: ds }, options: base({ x: { type: "linear", min: 0, max: 100, title: { display: true, text: "Rust %" } }, y: { min: 0, max: top, title: { display: true, text: "Field magnitude |E|" } } },
    { legend: { display: true, position: "bottom", labels: { filter: (i) => !i.text.startsWith("spread"), boxHeight: 2, boxWidth: 18 } } }) });
}

/* ---------- init ---------- */
(async function init() {
  buildRing(); startScene(); setRust(0); renderList(); renderPast();
  document.querySelectorAll(".math").forEach((m) => { try { katex.render(m.dataset.tex, m, { displayMode: true, throwOnError: false }); } catch { m.textContent = m.dataset.tex; } });
  if (!chartsReady) showNotice("Charts could not load (no internet connection?). Estimates still work.");
  try {
    const meta = await api("/api/meta");
    pick.file.innerHTML = meta.files.map((f) => `<option value="${f}">File ${f} (group ${meta.groups.B.includes(f) ? "B" : "A"})</option>`).join("");
    syncPick();
    state.calib = await api("/api/calibration");
  } catch (err) { showError(err.message); }
})();
