"use strict";
const $ = (s, el = document) => el.querySelector(s);
const css = (v) => getComputedStyle(document.documentElement).getPropertyValue(v).trim();
const C = { ink: css("--ink"), muted: css("--muted"), rule: css("--rule"), oxide: css("--oxide"), fx: css("--fx"), fy: css("--fy") };
const fmt = (v, d = 1) => Number(v).toFixed(d);
const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]));
const NS = "http://www.w3.org/2000/svg";
const state = { angle: 0, readings: [], truth: null, result: null, calib: null, charts: {} };
const reduced = matchMedia("(prefers-reduced-motion: reduce)").matches;

async function api(path, body) {
  const r = await fetch(path, body ? { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) } : {});
  const j = await r.json();
  if (!r.ok) throw new Error(j.error || "The server could not handle that request.");
  return j;
}

/* ---------- receiver ring ---------- */
const R = 160, svg = $("#ring"), ring = {};
function el(tag, attrs, parent = svg) { const e = document.createElementNS(NS, tag); for (const k in attrs) e.setAttribute(k, attrs[k]); parent.appendChild(e); return e; }
const pt = (deg, r) => { const a = deg * Math.PI / 180; return [r * Math.cos(a), -r * Math.sin(a)]; };
const recv = (a) => Math.round((((a % 360) + 360) % 360) / (360 / 99)) % 99;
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
  ring.handle = el("circle", { class: "handle", r: 10, tabindex: 0, role: "slider", "aria-label": "Angle of the reading being entered", "aria-valuemin": 0, "aria-valuemax": 360 });
  ring.label = el("text", { class: "angle-text", "text-anchor": "middle" });
  setAngle(0);
}
function markUsed() { const used = new Set(state.readings.map((r) => recv(r.angle))); ring.dots.forEach((d, i) => d.classList.toggle("used", used.has(i))); }
function setAngle(a, fromInput) {
  a = ((a % 360) + 360) % 360; state.angle = a;
  const [x, y] = pt(a, R); ring.handle.setAttribute("cx", x); ring.handle.setAttribute("cy", y); ring.handle.setAttribute("aria-valuenow", a.toFixed(1));
  ring.beam.setAttribute("x2", x); ring.beam.setAttribute("y2", y);
  const [lx, ly] = pt(a, R - 30); ring.label.setAttribute("x", lx); ring.label.setAttribute("y", ly + 5); ring.label.textContent = a.toFixed(1) + "°";
  ring.dots.forEach((d, i) => d.classList.toggle("on", i === recv(a)));
  if (!fromInput) $("input[name=angle]").value = +a.toFixed(2);
}
function setRustLayer(r) { ring.metal.setAttribute("r", 30 * (1 - 0.55 * (r ?? 0) / 100)); }
function drawPattern(p) {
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
svg.addEventListener("keydown", (e) => {
  const step = (e.shiftKey ? 5 : 1) * 360 / 99;
  if (["ArrowLeft", "ArrowDown"].includes(e.key)) { setAngle(state.angle - step); e.preventDefault(); }
  if (["ArrowRight", "ArrowUp"].includes(e.key)) { setAngle(state.angle + step); e.preventDefault(); }
});

/* ---------- readings ---------- */
const form = $("#reading"), FIELDS = ["ex_re", "ex_im", "ey_re", "ey_im", "angle"], VALS = ["ex_re", "ex_im", "ey_re", "ey_im"];
state.editing = null; state.active = []; state.past = JSON.parse(localStorage.getItem("rust-past") || "[]");
function showNotice(msg) { const e = $("#notice"); e.textContent = msg; e.hidden = !msg; }
function showError(msg) { const e = $("#form-error"); e.textContent = msg; e.hidden = !msg; }
function readForm(mark = true) {
  const out = {}, bad = [];
  for (const n of FIELDS) { const v = parseFloat(String(form[n].value).replace(",", ".")); if (!isFinite(v)) { bad.push(n); if (mark) form[n].setAttribute("aria-invalid", "true"); } else out[n] = v; }
  return { out, bad };
}
const formEmpty = () => VALS.every((n) => form[n].value.trim() === "");
const formComplete = () => readForm(false).bad.length === 0;
function clearForm() { VALS.forEach((n) => { form[n].value = ""; form[n].removeAttribute("aria-invalid"); }); }
function setEditing(i) {
  state.editing = i;
  $("#edit-title").textContent = i === null ? "Current reading" : `Editing saved reading ${i + 1} (${fmt(state.readings[i].angle)}°)`;
  $("#edit-title").classList.toggle("editing", i !== null);
  $("#save").textContent = i === null ? "Save & next reading" : "Update reading";
  $("#cancel-edit").hidden = i === null;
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
        const x = state.readings[idx]; FIELDS.forEach((n) => { form[n].value = x[n]; form[n].removeAttribute("aria-invalid"); });
        setAngle(x.angle, true); setEditing(idx); showNotice("");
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
function saveReading() {
  const { out, bad } = readForm();
  if (bad.length) { showError("Enter a number in each highlighted box. Use a dot or comma for decimals."); form[bad[0]].focus(); return false; }
  showError("");
  if (state.editing !== null) { state.readings[state.editing] = out; state.truth = null; showNotice(`Reading ${state.editing + 1} updated.`); setEditing(null); }
  else {
    if (state.truth) { state.readings = []; state.truth = null; showNotice("Started a new sample: the dataset readings that were loaded have been cleared."); }
    else showNotice(`Saved. Enter the next receiver of the same sample.`);
    state.readings.push(out);
  }
  clearForm(); form.ex_re.focus(); afterChange(); return true;
}
function afterChange() { renderList(); if (activeList().length) run(); else resetResult(); }
function resetResult() { state.result = null; $("#result").hidden = true; $("#result-empty").hidden = false; }
$("#save").addEventListener("click", saveReading);
$("#cancel-edit").addEventListener("click", () => { setEditing(null); clearForm(); afterChange(); });
$("#clear").addEventListener("click", () => { state.readings = []; state.truth = null; setEditing(null); clearForm(); showNotice("Sample discarded."); renderList(); resetResult(); });
$("#finish").addEventListener("click", async () => {
  if (formComplete() && state.editing === null) state.readings.push(readForm(false).out);
  else if (formComplete() && state.editing !== null) state.readings[state.editing] = readForm(false).out;
  if (!state.readings.length) { showError("Save at least one reading first."); return; }
  setEditing(null); clearForm(); await run();
  const r = state.result;
  state.past.unshift({ time: new Date().toLocaleString(), readings: state.readings, rust: r.rust, low: r.low, high: r.high, group: r.group, truth: state.truth });
  state.past = state.past.slice(0, 30); localStorage.setItem("rust-past", JSON.stringify(state.past));
  state.readings = []; state.truth = null; renderList(); renderPast(); resetResult();
  showNotice(`Sample saved to Past samples (${fmt(r.rust)}% rust). Enter the first receiver of the next sample.`);
});
function renderPast() {
  const ol = $("#past"); ol.innerHTML = ""; $("#past-box").hidden = !state.past.length;
  state.past.forEach((p, i) => {
    const li = document.createElement("li"); li.tabIndex = 0;
    li.innerHTML = `<span><b>${fmt(p.rust)}%</b> from ${p.readings.length} reading${p.readings.length > 1 ? "s" : ""}, group ${esc(p.group)}${p.truth ? `, dataset file ${p.truth.file}` : ""}</span><em>${esc(p.time)}</em><button type="button" aria-label="Delete this past sample">×</button>`;
    li.addEventListener("click", (e) => {
      if (e.target.closest("button")) { state.past.splice(i, 1); localStorage.setItem("rust-past", JSON.stringify(state.past)); renderPast(); return; }
      state.readings = p.readings.map((r) => ({ ...r })); state.truth = p.truth || null; setEditing(null); clearForm();
      setAngle(state.readings[0].angle); showNotice(`Loaded the sample from ${p.time}. Click a reading to check or edit it.`); afterChange();
      window.scrollTo({ top: 0, behavior: reduced ? "auto" : "smooth" });
    });
    li.addEventListener("keydown", (e) => { if (e.key === "Enter") li.click(); });
    ol.appendChild(li);
  });
}
$("#past-clear").addEventListener("click", () => { state.past = []; localStorage.removeItem("rust-past"); renderPast(); });
form.addEventListener("submit", (e) => {
  e.preventDefault();
  if (!formEmpty() && !formComplete()) { const { bad } = readForm(); showError("Enter a number in each highlighted box. Use a dot or comma for decimals."); form[bad[0]].focus(); return; }
  if (!activeList().length) { showError("Enter a reading first: the four field values and the angle."); return; }
  run();
});
/* live update: changing the angle or a value re-estimates once a result is showing */
let liveTimer = null;
function liveUpdate() { renderList(); if (!state.result || !formComplete()) return; clearTimeout(liveTimer); liveTimer = setTimeout(run, 180); }
form.angle.addEventListener("input", () => { const v = parseFloat(form.angle.value); if (!isNaN(v)) setAngle(v, true); });
FIELDS.forEach((n) => form[n].addEventListener("input", () => { form[n].removeAttribute("aria-invalid"); liveUpdate(); }));
const _setAngle = setAngle;
setAngle = function (a, fromInput) { _setAngle(a, fromInput); if (!fromInput && state.result) liveUpdate(); };

let runSeq = 0;
async function run() {
  showError("");
  const list = activeList(); if (!list.length) return;
  const seq = ++runSeq;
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
    drawPattern(pat); setRustLayer(r.rust);
    renderStats(r); consistChart(held || r, !!held); nChart(r); curveChart(curve, first, r);
    if (state.truth && !state.truthLogged) { addHistory(state.truth, r, held); state.truthLogged = true; }
  } catch (err) { showError(err.message); }
}

function renderResult(r, held) {
  $("#result-empty").hidden = true; $("#result").hidden = false;
  const worst = Math.max(...r.checks.map((c) => c.distance)), doubtful = worst >= 0.25;
  $("#result").classList.toggle("doubtful", doubtful);
  $(".result-label").textContent = doubtful ? "No reliable estimate" : "Estimated rust";
  $("#r-value").textContent = fmt(r.rust);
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
    setEditing(null); clearForm(); showNotice("");
    _setAngle(s.readings[0].angle); renderList(); await run();
  } catch (err) { showError(err.message); }
}
function addHistory(t, r, h) {
  const tb = $("#history tbody"), tr = document.createElement("tr");
  tr.innerHTML = `<td>${t.file}</td><td>${r.n_readings}</td><td>${fmt(t.rust)}%</td><td>${fmt(r.rust)}%</td><td>${h ? fmt(h.rust) + "%" : "–"}</td><td>${h ? fmt(Math.abs(h.rust - t.rust)) : "–"}</td>`;
  tb.prepend(tr); while (tb.children.length > 12) tb.lastChild.remove();
}

/* ---------- trust charts ---------- */
Chart.defaults.font.family = css("--sans"); Chart.defaults.color = C.muted; Chart.defaults.borderColor = C.rule;
Chart.defaults.animation.duration = reduced ? 0 : 400;
function alpha(hex, a) { const n = parseInt(hex.slice(1), 16); return `rgba(${n >> 16},${(n >> 8) & 255},${n & 255},${a})`; }
function calibFor(g, n) { const rows = state.calib[g], ms = Object.keys(rows).map(Number).sort((a, b) => a - b); const use = Math.max(...ms.filter((m) => m <= n).concat(ms[0])); return rows[use]; }
function renderStats(r) {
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
function upsert(id, cfg) { if (state.charts[id]) state.charts[id].destroy(); state.charts[id] = new Chart(document.getElementById(id), cfg); }
function consistChart(r, isHeld) {
  $("#consist-note").textContent = isHeld ? " Dataset samples are shown held-out, as if the model had never seen them." : "";
  const ds = [
    { type: "scatter", label: isHeld ? "Single reading alone (held-out)" : "Single reading alone", data: r.angles.map((a, i) => ({ x: a, y: r.per_reading[i] })), pointRadius: r.n_readings > 30 ? 2.5 : 5, backgroundColor: alpha(C.fx, 0.55), borderWidth: 0 },
    { type: "line", label: isHeld ? "Combined estimate (held-out)" : "Combined estimate", data: [{ x: 0, y: r.rust }, { x: 360, y: r.rust }], borderColor: C.oxide, borderWidth: 2.5, pointRadius: 0 },
  ];
  if (state.truth) ds.push({ type: "line", label: "True rust", data: [{ x: 0, y: state.truth.rust }, { x: 360, y: state.truth.rust }], borderColor: C.ink, borderDash: [6, 5], borderWidth: 1.5, pointRadius: 0 });
  upsert("c-consist", { data: { datasets: ds }, options: base({ x: { type: "linear", min: 0, max: 360, ticks: { stepSize: 45 }, title: { display: true, text: "Receiver angle (°)" } }, y: { min: 0, max: 100, title: { display: true, text: "Rust %" } } }) });
}
function nChart(r) {
  const col = { A: C.fx, B: C.oxide };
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
    { label: "spread x2", data: line(curve.ex.hi), borderWidth: 0, pointRadius: 0, fill: "-1", backgroundColor: alpha(C.fx, 0.15) },
    { label: "|Ex| dataset", data: line(curve.ex.mean), borderColor: C.fx, borderWidth: 2, pointRadius: 0 },
    { label: "spread y1", data: line(curve.ey.lo), borderWidth: 0, pointRadius: 0 },
    { label: "spread y2", data: line(curve.ey.hi), borderWidth: 0, pointRadius: 0, fill: "-1", backgroundColor: alpha(C.fy, 0.15) },
    { label: "|Ey| dataset", data: line(curve.ey.mean), borderColor: C.fy, borderWidth: 2, pointRadius: 0 },
    { label: "Your |Ex|", data: [{ x: 0, y: exm }, { x: 100, y: exm }], borderColor: C.fx, borderDash: [6, 5], borderWidth: 1.5, pointRadius: 0 },
    { label: "Your |Ey|", data: [{ x: 0, y: eym }, { x: 100, y: eym }], borderColor: C.fy, borderDash: [6, 5], borderWidth: 1.5, pointRadius: 0 },
    { label: "Estimate", data: [{ x: r.rust, y: 0 }, { x: r.rust, y: top }], borderColor: C.oxide, borderWidth: 2.5, pointRadius: 0 },
  ];
  $("#c1-angle").textContent = fmt(reading.angle) + "°";
  upsert("c-curve", { type: "line", data: { datasets: ds }, options: base({ x: { type: "linear", min: 0, max: 100, title: { display: true, text: "Rust %" } }, y: { min: 0, max: top, title: { display: true, text: "Field magnitude |E|" } } },
    { legend: { display: true, position: "bottom", labels: { filter: (i) => !i.text.startsWith("spread"), boxHeight: 2, boxWidth: 18 } } }) });
}

/* ---------- init ---------- */
(async function init() {
  buildRing(); renderList(); renderPast();
  document.querySelectorAll(".math").forEach((m) => { try { katex.render(m.dataset.tex, m, { displayMode: true, throwOnError: false }); } catch { m.textContent = m.dataset.tex; } });
  const meta = await api("/api/meta");
  pick.file.innerHTML = meta.files.map((f) => `<option value="${f}">File ${f} (group ${meta.groups.B.includes(f) ? "B" : "A"})</option>`).join("");
  syncPick();
  state.calib = await api("/api/calibration");
})();
