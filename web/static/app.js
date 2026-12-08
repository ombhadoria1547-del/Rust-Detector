"use strict";
const $ = (s, el = document) => el.querySelector(s);
const css = (v) => getComputedStyle(document.documentElement).getPropertyValue(v).trim();
const C = { ink: css("--ink"), muted: css("--muted"), rule: css("--rule"), oxide: css("--oxide"), oxideSoft: css("--oxide-soft"), fx: css("--fx"), fy: css("--fy") };
const fmt = (v, d = 1) => Number(v).toFixed(d);
const NS = "http://www.w3.org/2000/svg";
const state = { angle: 0, rust: null, group: "A", groupId: 0, validation: null, truth: null, lastReading: null, charts: {} };

async function api(path, body) {
  const r = await fetch(path, body ? { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) } : {});
  const j = await r.json();
  if (!r.ok) throw new Error(j.error || "The server could not handle that request.");
  return j;
}

/* ---------- receiver ring ---------- */
const R = 160, svg = $("#ring");
function el(tag, attrs, parent = svg) { const e = document.createElementNS(NS, tag); for (const k in attrs) e.setAttribute(k, attrs[k]); parent.appendChild(e); return e; }
const pt = (deg, r) => { const a = deg * Math.PI / 180; return [r * Math.cos(a), -r * Math.sin(a)]; };
let ring = {};
function buildRing() {
  svg.innerHTML = "";
  el("circle", { class: "track", r: R });
  ring.patG = el("g", {});
  ring.dots = [];
  for (let i = 0; i < 99; i++) { const [x, y] = pt(i * 360 / 99, R); ring.dots.push(el("circle", { class: "rx", cx: x, cy: y, r: 3 })); }
  for (const d of [0, 90, 180, 270]) { const [x, y] = pt(d, R + 22); el("text", { class: "deg", x, y: y + 4, "text-anchor": "middle" }).textContent = d + "°"; }
  ring.beam = el("line", { class: "beam", x1: 0, y1: 0 });
  ring.rust = el("circle", { class: "rustlayer", r: 30 });
  ring.metal = el("circle", { class: "metal", r: 30 });
  ring.handle = el("circle", { class: "handle", r: 10, tabindex: 0, role: "slider", "aria-label": "Receiver angle", "aria-valuemin": 0, "aria-valuemax": 360 });
  ring.label = el("text", { class: "angle-text", "text-anchor": "middle" });
  setAngle(state.angle, false);
}
function setAngle(a, fromInput) {
  a = ((a % 360) + 360) % 360; state.angle = a;
  const [x, y] = pt(a, R); ring.handle.setAttribute("cx", x); ring.handle.setAttribute("cy", y);
  ring.handle.setAttribute("aria-valuenow", a.toFixed(1));
  ring.beam.setAttribute("x2", x); ring.beam.setAttribute("y2", y);
  const [lx, ly] = pt(a, R - 30); ring.label.setAttribute("x", lx); ring.label.setAttribute("y", ly + 5); ring.label.textContent = a.toFixed(1) + "°";
  const near = Math.round(a / (360 / 99)) % 99;
  ring.dots.forEach((d, i) => d.classList.toggle("on", i === near));
  if (!fromInput) $("input[name=angle]").value = +a.toFixed(2);
}
function setRustLayer(r) { ring.metal.setAttribute("r", 30 * (1 - 0.55 * (r ?? 0) / 100)); }
function drawPattern(p) {
  ring.patG.innerHTML = "";
  const max = Math.max(...p.ex, ...p.ey, ...p.ex0, ...p.ey0);
  const path = (vals) => vals.map((v, i) => { const [x, y] = pt(p.angle[i], 48 + 98 * v / max); return (i ? "L" : "M") + x.toFixed(1) + " " + y.toFixed(1); }).join(" ") + "Z";
  el("path", { class: "pat x ref", d: path(p.ex0) }, ring.patG);
  el("path", { class: "pat y ref", d: path(p.ey0) }, ring.patG);
  el("path", { class: "pat x", d: path(p.ex) }, ring.patG);
  el("path", { class: "pat y", d: path(p.ey) }, ring.patG);
}
function angleFromEvent(e) { const b = svg.getBoundingClientRect(); const x = (e.clientX - b.left) / b.width * 400 - 200, y = (e.clientY - b.top) / b.height * 400 - 200; return Math.atan2(-y, x) * 180 / Math.PI; }
let dragging = false;
svg.addEventListener("pointerdown", (e) => { dragging = true; svg.setPointerCapture(e.pointerId); setAngle(angleFromEvent(e)); clearTruth(); });
svg.addEventListener("pointermove", (e) => { if (dragging) setAngle(angleFromEvent(e)); });
svg.addEventListener("pointerup", () => { if (!dragging) return; dragging = false; if (state.rust !== null) run(); });
svg.addEventListener("keydown", (e) => {
  const step = e.shiftKey ? 360 / 99 * 5 : 360 / 99;
  if (["ArrowLeft", "ArrowDown"].includes(e.key)) { setAngle(state.angle - step); clearTruth(); e.preventDefault(); }
  if (["ArrowRight", "ArrowUp"].includes(e.key)) { setAngle(state.angle + step); clearTruth(); e.preventDefault(); }
});
svg.addEventListener("keyup", (e) => { if (e.key.startsWith("Arrow") && state.rust !== null) run(); });

/* ---------- form + prediction ---------- */
const form = $("#reading");
const FIELDS = ["ex_re", "ex_im", "ey_re", "ey_im", "angle"];
form.angle.addEventListener("input", () => { const v = parseFloat(form.angle.value); if (!isNaN(v)) setAngle(v, true); });
FIELDS.forEach((n) => form[n].addEventListener("input", () => { form[n].removeAttribute("aria-invalid"); if (n !== "angle" || true) clearTruth(); }));
form.addEventListener("submit", (e) => { e.preventDefault(); run(); });
$("#random").addEventListener("click", () => loadSample({}));

function readForm() {
  const out = {}; let bad = [];
  for (const n of FIELDS) { const v = parseFloat(String(form[n].value).replace(",", ".")); if (!isFinite(v)) { bad.push(n); form[n].setAttribute("aria-invalid", "true"); } else out[n] = v; }
  return { out, bad };
}
function showError(msg) { const e = $("#form-error"); e.textContent = msg; e.hidden = !msg; }

async function run() {
  const { out, bad } = readForm();
  if (bad.length) { showError("Enter a number in each highlighted box. Use a dot or comma for decimals."); form[bad[0]].focus(); return; }
  showError("");
  try {
    const r = await api("/api/predict", out);
    state.rust = r.rust; state.group = r.group; state.groupId = r.group_id; state.lastReading = out;
    renderResult(r);
    const [pat, curve] = await Promise.all([api(`/api/pattern?group=${r.group_id}&rust=${r.rust}`), api(`/api/curve?group=${r.group_id}&angle=${out.angle}`)]);
    drawPattern(pat); setRustLayer(r.rust);
    renderTrust(r, curve, out);
  } catch (err) { showError(err.message); }
}

function renderResult(r) {
  $("#result-empty").hidden = true; $("#result").hidden = false;
  $("#r-value").textContent = fmt(r.rust);
  $("#r-mark").style.left = r.rust + "%";
  $("#r-band").style.left = r.low + "%"; $("#r-band").style.width = Math.max(r.high - r.low, 0.5) + "%";
  $("#r-range").textContent = `Likely between ${fmt(r.low, 0)}% and ${fmt(r.high, 0)}% (80% range)`;
  $("#r-err").textContent = r.distance >= 0.25 ? "Not known for readings outside the dataset" : `± ${fmt(r.typical_error)} rust % points`;
  $("#r-group").textContent = `Group ${r.group} (files ${r.files.join(", ")})`;
  const doubtful = r.distance >= 0.25, unusual = r.distance >= 0.12 && !doubtful;
  $("#result").classList.toggle("doubtful", doubtful);
  $(".result-label").textContent = doubtful ? "No reliable estimate" : "Estimated rust";
  $("#r-near").textContent = r.distance < 0.12 ? `Close to dataset readings near ${fmt(r.nearest_rust)}% rust` : `Far from every dataset reading (${fmt(r.distance * 100, 0)}% of a typical field away)`;
  const w = $("#r-warn"), msgs = [];
  if (r.suspect) {
    const s = r.suspect;
    msgs.push(`<strong>Check ${s.field}.</strong> The other three values match file ${s.file} at ${fmt(s.rust)}% rust and ${fmt(s.angle)}°, where ${s.field} is ${s.expected.toPrecision(8)}. You entered ${s.entered.toPrecision(8)}.`);
  } else if (doubtful) {
    msgs.push("<strong>This reading doesn't match any recorded field at this angle.</strong> The number above is the model guessing outside its data, so don't rely on it. Check that each value is in the right box and that the angle is right.");
  }
  const { out } = readForm(), vals = [out.ex_re, out.ex_im, out.ey_re, out.ey_im], labels = ["Ex real", "Ex imaginary", "Ey real", "Ey imaginary"];
  for (let i = 0; i < 4; i++) for (let k = i + 1; k < 4; k++) if (vals[i] === vals[k] && vals[i] !== 0) msgs.push(`${labels[i]} and ${labels[k]} have the same value, which usually means one was pasted twice.`);
  if (unusual && !r.suspect) msgs.push("This reading is a little outside the dataset, so the estimate may be less accurate than the figures below suggest.");
  if (r.group_id === 1 && !doubtful) msgs.push("Group B readings barely change with rust (about 2% from clean to fully rusted), so treat this estimate as rough.");
  w.innerHTML = msgs.map((m) => `<p>${m}</p>`).join(""); w.hidden = !msgs.length;
  w.classList.toggle("alert", doubtful);
  const t = $("#truth");
  if (state.truth) {
    const h = state.truth.heldout;
    t.innerHTML = `<span>Dataset reading: file ${state.truth.file}, ${fmt(state.truth.angle)}°</span><span>True rust <b>${fmt(state.truth.rust)}%</b></span><span>Live estimate off by <b>${fmt(Math.abs(r.rust - state.truth.rust))}</b> points</span>` +
      (h ? `<span>Held-out estimate <b>${fmt(h.pred)}%</b>, off by <b>${fmt(Math.abs(h.pred - state.truth.rust))}</b> points</span>` : "");
    t.hidden = false; addHistory(state.truth, r.rust);
  } else t.hidden = true;
}
function clearTruth() { state.truth = null; }

/* ---------- dataset check ---------- */
async function loadSample(q) {
  try {
    const s = await api("/api/sample?" + new URLSearchParams(q));
    for (const n of ["ex_re", "ex_im", "ey_re", "ey_im"]) { form[n].value = s[n].toPrecision(8); form[n].removeAttribute("aria-invalid"); }
    form.angle.value = +s.angle.toFixed(4); setAngle(s.angle, true);
    state.truth = s; await run();
  } catch (err) { showError(err.message); }
}
function addHistory(t, live) {
  const tb = $("#history tbody"), tr = document.createElement("tr"), h = t.heldout;
  tr.innerHTML = `<td>${t.file}</td><td>${fmt(t.angle)}°</td><td>${fmt(t.rust)}%</td><td>${fmt(live)}%</td><td>${h ? fmt(h.pred) + "%" : "–"}</td><td>${h ? fmt(Math.abs(h.pred - t.rust)) : "–"}</td>`;
  tb.prepend(tr); while (tb.children.length > 12) tb.lastChild.remove();
}
const pick = $("#pick");
function syncPick() { $("#pick-rust-out").textContent = fmt(pick.rust.value) + "%"; $("#pick-angle-out").textContent = fmt(pick.angle_index.value * 360 / 99) + "°"; }
pick.rust.addEventListener("input", syncPick); pick.angle_index.addEventListener("input", syncPick);
pick.addEventListener("submit", (e) => { e.preventDefault(); loadSample({ file: pick.file.value, rust: pick.rust.value, angle_index: pick.angle_index.value }); window.scrollTo({ top: 0, behavior: matchMedia("(prefers-reduced-motion: reduce)").matches ? "auto" : "smooth" }); });

/* ---------- trust charts ---------- */
Chart.defaults.font.family = css("--sans"); Chart.defaults.color = C.muted; Chart.defaults.borderColor = C.rule;
Chart.defaults.animation.duration = matchMedia("(prefers-reduced-motion: reduce)").matches ? 0 : 400;
function alpha(hex, a) { const n = parseInt(hex.slice(1), 16); return `rgba(${n >> 16},${(n >> 8) & 255},${n & 255},${a})`; }

function renderStats(g) {
  const s = state.validation.groups[g];
  $("#trust-group").textContent = `group ${g}`;
  $("#stats").innerHTML = [
    [fmt(s.mae), "average error, rust % points"],
    [fmt(s.within5 * 100, 0) + "%", "of estimates within ±5 points"],
    [fmt(s.within10 * 100, 0) + "%", "of estimates within ±10 points"],
    [fmt(s.coverage * 100, 0) + "%", "of true values inside the 80% range"],
  ].map(([b, t]) => `<div class="stat"><b>${b}</b><span>${t}</span></div>`).join("");
}
function scatterChart(g) {
  const s = state.validation.groups[g].scatter, pts = s.true.map((x, i) => ({ x, y: s.pred[i] }));
  const ds = [{ type: "scatter", label: "Held-out reading", data: pts, pointRadius: 2, backgroundColor: alpha(C.fx, 0.35), borderWidth: 0 },
              { type: "line", label: "Perfect", data: [{ x: 0, y: 0 }, { x: 100, y: 100 }], borderColor: C.ink, borderWidth: 1, borderDash: [5, 4], pointRadius: 0 }];
  if (state.rust !== null) ds.push({ type: "scatter", label: "Your estimate", data: [{ x: state.truth ? state.truth.rust : null, y: state.rust }].filter(p => p.x !== null), pointRadius: 7, backgroundColor: C.oxide, borderColor: "#fff", borderWidth: 2 });
  upsert("c-scatter", { data: { datasets: ds }, options: base({ x: { type: "linear", min: 0, max: 100, title: { display: true, text: "True rust %" } }, y: { min: 0, max: 100, title: { display: true, text: "Predicted rust %" } } }) });
}
function binsChart(g) {
  const s = state.validation.groups[g], hi = state.rust === null ? -1 : Math.min(Math.floor(state.rust / 5), s.bins.length - 1);
  upsert("c-bins", { type: "bar", data: { labels: s.bins.map(b => `${b}–${b + 5}`), datasets: [{ label: "Average error", data: s.bin_mae, backgroundColor: s.bins.map((_, i) => i === hi ? C.oxide : alpha(C.ink, 0.25)), borderRadius: 3 }] },
    options: base({ x: { title: { display: true, text: "True rust %" }, ticks: { maxRotation: 0, autoSkip: true, maxTicksLimit: 10 } }, y: { beginAtZero: true, title: { display: true, text: "Average error (points)" } } }) });
}
function curveChart(curve, reading) {
  const xs = curve.rust, line = (arr) => arr.map((y, i) => ({ x: xs[i], y }));
  const exm = Math.hypot(reading.ex_re, reading.ex_im), eym = Math.hypot(reading.ey_re, reading.ey_im);
  const all = [...curve.ex.hi, ...curve.ey.hi, exm, eym], lo = 0, top = Math.max(...all) * 1.08;
  const ds = [
    { label: "|Ex| spread", data: line(curve.ex.lo), borderWidth: 0, pointRadius: 0 },
    { label: "|Ex| spread ", data: line(curve.ex.hi), borderWidth: 0, pointRadius: 0, fill: "-1", backgroundColor: alpha(C.fx, 0.15) },
    { label: "|Ex| dataset", data: line(curve.ex.mean), borderColor: C.fx, borderWidth: 2, pointRadius: 0 },
    { label: "|Ey| spread", data: line(curve.ey.lo), borderWidth: 0, pointRadius: 0 },
    { label: "|Ey| spread ", data: line(curve.ey.hi), borderWidth: 0, pointRadius: 0, fill: "-1", backgroundColor: alpha(C.fy, 0.15) },
    { label: "|Ey| dataset", data: line(curve.ey.mean), borderColor: C.fy, borderWidth: 2, pointRadius: 0 },
    { label: "Your |Ex|", data: [{ x: 0, y: exm }, { x: 100, y: exm }], borderColor: C.fx, borderDash: [6, 5], borderWidth: 1.5, pointRadius: 0 },
    { label: "Your |Ey|", data: [{ x: 0, y: eym }, { x: 100, y: eym }], borderColor: C.fy, borderDash: [6, 5], borderWidth: 1.5, pointRadius: 0 },
    { label: "Estimate", data: [{ x: state.rust, y: lo }, { x: state.rust, y: top }], borderColor: C.oxide, borderWidth: 2.5, pointRadius: 0 },
  ];
  upsert("c-curve", { type: "line", data: { datasets: ds }, options: base({ x: { type: "linear", min: 0, max: 100, title: { display: true, text: "Rust %" } }, y: { min: lo, max: top, title: { display: true, text: "Field magnitude |E|" } } },
    { legend: { display: true, position: "bottom", labels: { filter: (i) => !i.text.includes("spread"), boxHeight: 2, boxWidth: 18 } } }) });
}
function base(scales, plugins = {}) {
  return { responsive: true, maintainAspectRatio: false, parsing: true, scales, interaction: { mode: "nearest", intersect: false },
    plugins: Object.assign({ legend: { display: false }, tooltip: { callbacks: { label: (c) => `${c.dataset.label}: ${fmt(c.parsed.y, 3)}` } } }, plugins) };
}
function upsert(id, cfg) { if (state.charts[id]) state.charts[id].destroy(); state.charts[id] = new Chart(document.getElementById(id), cfg); }
function renderTrust(r, curve, reading) {
  renderStats(r.group); scatterChart(r.group); binsChart(r.group); curveChart(curve, reading);
  $("#c1-angle").textContent = fmt(reading.angle) + "°";
}

/* ---------- init ---------- */
(async function init() {
  buildRing();
  document.querySelectorAll(".math").forEach((m) => { try { katex.render(m.dataset.tex, m, { displayMode: true, throwOnError: false }); } catch { m.textContent = m.dataset.tex; } });
  const meta = await api("/api/meta");
  pick.file.innerHTML = meta.files.map((f) => `<option value="${f}">File ${f}${[5, 7, 8, 9].includes(f) ? " (group B)" : " (group A)"}</option>`).join("");
  syncPick();
  state.validation = await api("/api/validation");
  const cov = (state.validation.groups.A.coverage * 0.6 + state.validation.groups.B.coverage * 0.4);
  $("#m-coverage").textContent = fmt(cov * 100, 0) + "%";
  renderStats("A"); scatterChart("A"); binsChart("A");
  const p = await api("/api/pattern?group=0&rust=0"); drawPattern(p); setRustLayer(0);
  await loadSample({ file: 1, rust: 35, angle_index: 20 });
})();
