"use strict";
/* Tabs: Detector (app.js), How it works, What's happening, Data explorer, Accuracy, History, Help. Loaded after app.js and uses its helpers. */
const TABS = { detector: "Detector", how: "How it works", physics: "What's happening", data: "Data explorer", accuracy: "Accuracy", history: "History", help: "Help & about" };
const tabInit = {};
const tex = (s) => { try { return katex.renderToString(s, { throwOnError: false }); } catch { return s; } };
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const debounce = (fn, ms) => { let t; return (...a) => { clearTimeout(t); t = setTimeout(() => fn(...a), ms); }; };
const META = api("/api/meta");
const DEMO = { label: "a test sample from file 1 at 47.3% rust", readings: [
  [0, -0.005499526607444537, -0.04961483127335536, -0.932106803430402, 0.387349463068476],
  [72.7273, 0.04366028328035787, -0.08559390953824017, 0.351740927426592, 0.09076178968299764],
  [145.4545, 0.332444032114796, -0.238085621951515, 0.01605950051736841, -0.162176096151243],
  [218.1818, -0.09956300216400683, 0.336363171186563, -0.175514012504921, -0.08993031135319268],
  [290.9091, -0.06646213151269939, 0.168778100127988, 0.275161371223086, 0.08876238165024992]].map(([angle, ex_re, ex_im, ey_re, ey_im]) => ({ angle, ex_re, ex_im, ey_re, ey_im })) };
const vline = (x, top, label, color, dash = []) => ({ label, data: [{ x, y: 0 }, { x, y: top }], borderColor: color, borderWidth: 2, borderDash: dash, pointRadius: 0 });
function withNorm(p) { const k = p.ex.map((v, i) => Math.hypot(v, p.ey[i])), m = Math.max(...k); p.norm = k.map((v) => v / m); return p; }

/* ---------- router ---------- */
function showTab(name, scroll = true) {
  if (!TABS[name]) name = "detector";
  document.querySelectorAll(".tab").forEach((t) => { t.hidden = t.dataset.tab !== name; });
  document.querySelectorAll(".tabs a").forEach((a) => { if (a.dataset.tab === name) a.setAttribute("aria-current", "page"); else a.removeAttribute("aria-current"); });
  document.title = name === "detector" ? "Rust detector" : `${TABS[name]} · Rust detector`;
  if (!tabInit[name] && INIT[name]) { tabInit[name] = true; INIT[name]().catch((e) => console.warn(e)); }
  else if (REFRESH[name]) REFRESH[name]();
  for (const c of Object.values(state.charts)) if (c.canvas && c.canvas.offsetParent) c.resize();
  scenes.forEach((s) => s.size());
  if (scroll) window.scrollTo({ top: 0, behavior: "auto" });
  const a = document.querySelector(`.tabs a[data-tab="${name}"]`); if (a) a.scrollIntoView({ block: "nearest", inline: "nearest" });
}
const go = (name) => { if (location.hash !== "#" + name) location.hash = name; else showTab(name); };
addEventListener("hashchange", () => showTab(location.hash.slice(1)));

/* ---------- how it works ---------- */
const walk = { step: 0, m: 1, data: null, final: null, readings: null, playing: false };
function walkReadings() {
  const own = activeList().map(({ kind, ...r }) => r);
  return own.length ? { label: `your current sample (${own.length} reading${own.length > 1 ? "s" : ""})`, readings: own } : DEMO;
}
async function loadWalk() {
  const src = walkReadings();
  const key = JSON.stringify(src.readings); if (walk.key === key) return;
  walk.key = key; walk.readings = src.readings;
  $("#how-source").textContent = `This walk-through uses ${src.label}. ${src === DEMO ? "Enter readings in the detector to walk through your own sample instead." : "Change the readings in the detector and come back to see it update."}`;
  const [d, f] = await Promise.all([api("/api/mismatch", { readings: src.readings }), api("/api/predict", { readings: src.readings })]);
  walk.data = d; walk.final = f; walk.m = Math.min(walk.m, d.steps.length);
  const sl = $("#walk-m"); sl.max = d.steps.length; sl.value = walk.m; $("#walk-m-out").textContent = walk.m;
  renderWalk();
}
function walkTable(m) {
  const rows = walk.readings.map((r, i) => `<tr class="${i < m ? "lit" : ""}"><td>${fmt(r.angle)}°</td><td class="x">${fmt(r.ex_re, 4)}</td><td class="x">${fmt(r.ex_im, 4)}</td><td class="y">${fmt(r.ey_re, 4)}</td><td class="y">${fmt(r.ey_im, 4)}</td></tr>`).join("");
  return `<table><thead><tr><th>Angle</th><th>Re E<sub>x</sub></th><th>Im E<sub>x</sub></th><th>Re E<sub>y</sub></th><th>Im E<sub>y</sub></th></tr></thead><tbody>${rows}</tbody></table>`;
}
function walkChart(m, showEstimate) {
  const d = walk.data, s = d.steps[m - 1], xs = d.rust;
  const env = xs.map((_, j) => Math.min(...s.d.map((row) => row[j])));   // closest file at each rust level
  const W = 6, trend = env.map((_, j) => { const w = env.slice(Math.max(0, j - W), j + W + 1); return w.reduce((t, v) => t + v, 0) / w.length; });
  const top = Math.min(Math.max(...env) * 1.1, 2.5);
  const ds = [
    { label: "Closest recorded sample", data: env.map((y, j) => ({ x: xs[j], y })), borderColor: alpha(C.fx, 0.45), borderWidth: 1, pointRadius: 0 },
    { label: "Trend", data: trend.map((y, j) => ({ x: xs[j], y })), borderColor: C.fx, borderWidth: 3, pointRadius: 0 },
  ];
  if (showEstimate) {
    const f = walk.final;
    ds.push({ label: "80% range", data: [{ x: f.low, y: top }, { x: f.high, y: top }], borderWidth: 0, pointRadius: 0, fill: "origin", backgroundColor: alpha(C.oxideHi, 0.14) });
    ds.push(vline(f.rust, top, `Estimate ${fmt(f.rust)}%`, C.oxideHi));
  } else ds.push(vline(s.estimate, top, `Best fit so far ${fmt(s.estimate)}%`, C.oxideHi, [5, 4]));
  upsert("c-walk", { type: "line", data: { datasets: ds }, options: base({ x: { type: "linear", min: 0, max: 100, title: { display: true, text: "Rust level of the recorded sample (%)" } }, y: { min: 0, max: top, title: { display: true, text: "Mismatch with your readings" } } }) });
}
function renderWalk() {
  if (!walk.data) return;
  const M = walk.data.steps.length, f = walk.final, s = walk.step;
  document.querySelectorAll("#walk li").forEach((li) => { const k = +li.dataset.step; li.classList.toggle("on", k === s); li.classList.toggle("done", k < s); });
  const m = s === 0 ? M : s === 1 ? 1 : s === 2 ? walk.m : M;
  $("#walk-table").innerHTML = walkTable(s === 1 ? 1 : m);
  $("#walk-chart-box").hidden = s === 0; $("#walk-controls").hidden = s !== 2;
  const g = walk.data.group, files = walk.data.steps[0].files.join(", ");
  const T = [
    `<h3>Each receiver gives four numbers</h3><p>A receiver at angle θ measures the electric field in two directions. Each direction is a complex number, so one reading is four numbers:</p><p>${tex(String.raw`\mathbf q(\theta)=(\Re E_x,\ \Im E_x,\ \Re E_y,\ \Im E_y)`)}</p><p>The table shows the ${M} reading${M > 1 ? "s" : ""} of this sample. The angle matters: the same rust gives a different field at every receiver, so a reading is only compared with recorded fields at its own angle.</p>`,
    `<h3>Compare with every recorded sample</h3><p>For the first reading, the model takes the recorded field of each file at the same angle, at every rust level, and measures how far it is from the reading:</p><p>${tex(String.raw`d(f,r)=\lVert \mathbf q(\theta)-\mathbf E_{f,r}(\theta)\rVert`)}</p><p>The chart shows, at every rust level, the closest of the group ${g} files (${files}); the thick line is its trend. Low means a close match. With one reading, many rust levels fit almost as well, so the valley is wide and shallow.</p>`,
    `<h3>Add receivers one by one</h3><p>With more readings, the mismatches at each receiver are averaged:</p><p>${tex(String.raw`d^2(f,r)=\tfrac1M\textstyle\sum_m \lVert \mathbf q(\theta_m)-\mathbf E_{f,r}(\theta_m)\rVert^2`)}</p><p>A rust level now only scores well if it explains every receiver at once, so the valley gets deeper and narrower around the true value. Using <strong>${walk.m}</strong> of ${M} reading${M > 1 ? "s" : ""}, the best fit is <strong>${fmt(walk.data.steps[walk.m - 1].estimate)}%</strong>.</p>`,
    `<h3>Average the closest matches</h3><p>The model takes the ${M === 1 ? 40 : 10} recorded samples with the smallest mismatch and averages their rust, giving closer matches more weight:</p><p>${tex(String.raw`\hat r=\frac{\sum_j r_j/d_j}{\sum_j 1/d_j}`)}</p><p class="big-inline">${fmt(f.rust)}%</p><p>Likely between ${fmt(f.low, 0)}% and ${fmt(f.high, 0)}%. That range is how far 80% of held-out test samples were off for group ${f.group} with ${M} reading${M > 1 ? "s" : ""}.</p>`,
  ];
  $("#walk-text").innerHTML = T[s];
  if (s > 0) walkChart(m, s === 3);
}
document.querySelectorAll("#walk button").forEach((b) => b.addEventListener("click", () => { walk.step = +b.closest("li").dataset.step; stopPlay(); renderWalk(); }));
$("#walk-m").addEventListener("input", (e) => { walk.m = +e.target.value; $("#walk-m-out").textContent = walk.m; stopPlay(); renderWalk(); });
function stopPlay() { walk.playing = false; $("#walk-play").textContent = "Play"; }
$("#walk-play").addEventListener("click", async () => {
  if (walk.playing) { stopPlay(); return; }
  walk.playing = true; $("#walk-play").textContent = "Pause";
  const M = walk.data.steps.length; if (walk.m >= M) walk.m = 0;
  while (walk.playing && walk.m < M) { walk.m++; $("#walk-m").value = walk.m; $("#walk-m-out").textContent = walk.m; renderWalk(); await sleep(reduced ? 300 : 1000); }
  stopPlay();
});

/* ---------- what's happening ---------- */
const phys = { rust: 0, angle: 0, pattern: null, curve: null, scene: null };
const physPattern = debounce(async () => { try { phys.pattern = withNorm(await api(`/api/pattern?group=A&rust=${phys.rust}`)); if (reduced) phys.scene.draw(0); } catch (e) { console.warn(e); } }, 120);
async function physCurve() {
  phys.curve = await api(`/api/curve?group=A&angle=${phys.angle}`); $("#phys-angle-text").textContent = fmt(phys.angle) + "°"; physChart();
}
function physChart() {
  const c = phys.curve; if (!c) return;
  const top = Math.max(...c.ex.hi, ...c.ey.hi) * 1.08, line = (a) => a.map((y, i) => ({ x: c.rust[i], y }));
  const ds = [{ label: "|Ex|", data: line(c.ex.mean), borderColor: C.fx, borderWidth: 2, pointRadius: 0 }, { label: "|Ey|", data: line(c.ey.mean), borderColor: C.fy, borderWidth: 2, pointRadius: 0 }, vline(phys.rust, top, "Slider", C.oxideHi)];
  const ch = state.charts["c-phys"];
  if (ch) { ch.data.datasets = ds; ch.options.scales.y.max = top; ch.update("none"); return; }
  upsert("c-phys", { type: "line", data: { datasets: ds }, options: base({ x: { type: "linear", min: 0, max: 100, title: { display: true, text: "Rust %" } }, y: { min: 0, max: top, title: { display: true, text: "Field strength |E|" } } }) });
}
$("#phys-rust").addEventListener("input", (e) => { phys.rust = +e.target.value; $("#phys-out").textContent = fmt(phys.rust) + "%"; physPattern(); physChart(); if (reduced) phys.scene.draw(0); });
$("#phys-angle").addEventListener("input", debounce((e) => { phys.angle = +e.target.value; physCurve(); if (reduced) phys.scene.draw(0); }, 120));

/* ---------- data explorer ---------- */
const ex = { field: null, curve: null, angles: [] }, exForm = $("#explore");
const VIEW = { mag: ["Strength |E|", (re, im) => Math.hypot(re, im)], phase: ["Phase (°)", (re, im) => Math.atan2(im, re) * 180 / Math.PI], re: ["Real part", (re) => re], im: ["Imaginary part", (re, im) => im] };
function exRow() { const f = ex.field, i = +exForm.angle.value; return { angle: ex.angles[i], ex_re: f.now.ex_re[i], ex_im: f.now.ex_im[i], ey_re: f.now.ey_re[i], ey_im: f.now.ey_im[i] }; }
function exRender() {
  if (!ex.field || !ex.curve) return;
  const [vname, fn] = VIEW[exForm.view.value], f = ex.field, i = +exForm.angle.value, a = ex.angles[i];
  const ser = (set, k) => set[k + "_re"].map((re, j) => fn(re, set[k + "_im"][j]));
  const pts = (ys, xs) => ys.map((y, j) => ({ x: xs[j], y }));
  const exNow = ser(f.now, "ex"), eyNow = ser(f.now, "ey");
  const ring = [
    { label: `Ex at ${fmt(f.rust)}%`, data: pts(exNow, f.angle), borderColor: C.fx, borderWidth: 2, pointRadius: 0 },
    { label: `Ey at ${fmt(f.rust)}%`, data: pts(eyNow, f.angle), borderColor: C.fy, borderWidth: 2, pointRadius: 0 },
    { label: "Ex clean", data: pts(ser(f.clean, "ex"), f.angle), borderColor: alpha(C.fx, 0.55), borderDash: [5, 4], borderWidth: 1.2, pointRadius: 0 },
    { label: "Ey clean", data: pts(ser(f.clean, "ey"), f.angle), borderColor: alpha(C.fy, 0.55), borderDash: [5, 4], borderWidth: 1.2, pointRadius: 0 },
    { type: "scatter", label: "Chosen receiver", data: [{ x: a, y: exNow[i] }, { x: a, y: eyNow[i] }], pointRadius: 6, backgroundColor: C.ink, borderWidth: 0 },
  ];
  const yscale = (extra = {}) => Object.assign({ title: { display: true, text: vname } }, exForm.view.value === "phase" ? { min: -180, max: 180, ticks: { stepSize: 90 } } : {}, extra);
  upsert("c-ring", { type: "line", data: { datasets: ring }, options: base({ x: { type: "linear", min: 0, max: 360, ticks: { stepSize: 45 }, title: { display: true, text: "Receiver angle (°)" } }, y: yscale() }) });
  const c = ex.curve, cx = c.ex_re.map((re, j) => fn(re, c.ex_im[j])), cy = c.ey_re.map((re, j) => fn(re, c.ey_im[j]));
  const lo = Math.min(...cx, ...cy), hi = Math.max(...cx, ...cy), pad = (hi - lo) * 0.08 || 0.01;
  const rl = [
    { label: "Ex", data: pts(cx, c.rust), borderColor: C.fx, borderWidth: 2, pointRadius: 0 },
    { label: "Ey", data: pts(cy, c.rust), borderColor: C.fy, borderWidth: 2, pointRadius: 0 },
    { label: "Chosen rust", data: [{ x: f.rust, y: lo - pad }, { x: f.rust, y: hi + pad }], borderColor: C.oxideHi, borderWidth: 2, pointRadius: 0 },
  ];
  upsert("c-rustline", { type: "line", data: { datasets: rl }, options: base({ x: { type: "linear", min: 0, max: 100, title: { display: true, text: "Rust %" } }, y: yscale({ min: lo - pad, max: hi + pad }) }) });
  const r = exRow();
  $("#ex-readout").innerHTML = [["Angle", fmt(r.angle, 4) + "°"], ["Ex real", r.ex_re.toPrecision(8)], ["Ex imaginary", r.ex_im.toPrecision(8)], ["Ey real", r.ey_re.toPrecision(8)], ["Ey imaginary", r.ey_im.toPrecision(8)]]
    .map(([k, v]) => `<div><dt>${k}</dt><dd>${v}</dd></div>`).join("");
  $("#ex-copied").textContent = `File ${f.file} (group ${f.group}), ${fmt(f.rust)}% rust.`;
}
const exLoadField = debounce(async () => { try { ex.field = await api(`/api/field?file=${exForm.file.value}&rust=${exForm.rust.value}`); exRender(); } catch (e) { $("#ex-copied").textContent = e.message; } }, 90);
const exLoadCurve = debounce(async () => { try { ex.curve = await api(`/api/filecurve?file=${exForm.file.value}&angle=${ex.angles[+exForm.angle.value]}`); exRender(); } catch (e) { $("#ex-copied").textContent = e.message; } }, 90);
exForm.rust.addEventListener("input", () => { $("#ex-rust-out").textContent = fmt(exForm.rust.value) + "%"; exLoadField(); });
exForm.angle.addEventListener("input", () => { $("#ex-angle-out").textContent = fmt(ex.angles[+exForm.angle.value]) + "°"; exLoadCurve(); if (ex.field) exRender(); });
exForm.file.addEventListener("change", () => { exLoadField(); exLoadCurve(); });
exForm.view.addEventListener("change", exRender);
$("#ex-copy").addEventListener("click", async () => {
  if (!ex.field) return;
  const r = exRow(), text = [r.angle, r.ex_re, r.ex_im, r.ey_re, r.ey_im].join("\t");
  try { await navigator.clipboard.writeText(text); $("#ex-copied").textContent = "Copied. Paste it into any box in the detector."; }
  catch { $("#ex-copied").textContent = "Copying isn't allowed here. Select and copy: " + text; }
});
$("#ex-send").addEventListener("click", () => {
  if (!ex.field) return;
  const r = exRow();
  if (state.editing !== null) setEditing(null);
  FIELDS.forEach((n) => { form[n].value = r[n]; fieldMsg(n); });
  go("detector"); setAngle(r.angle, true); showError("");
  showNotice(`Filled in from file ${ex.field.file} at ${fmt(ex.field.rust)}% rust, receiver ${fmt(r.angle)}°. Choose Estimate rust, or Save & next reading to build a sample.`);
  renderList(); form.ex_re.focus();
});

/* ---------- accuracy ---------- */
const acc = { data: null, n: 1 };
function accRows(n) {
  if (n === 1) return acc.data.single.map((r) => ({ group: r.group, truth: r.rust_true, est: r.new_heldout, err: r.new_err, low: r.new_low, high: r.new_high }));
  return acc.data.multi.filter((r) => r.n_receivers === n).map((r) => ({ group: r.group, truth: r.rust_true, est: r.heldout, err: r.err, low: r.low, high: r.high }));
}
function renderAcc() {
  const rows = accRows(acc.n); if (!rows.length) return;
  const mean = (a) => a.reduce((s, x) => s + x, 0) / (a.length || 1);
  const A = rows.filter((r) => r.group === "A"), B = rows.filter((r) => r.group === "B");
  const inRange = mean(rows.map((r) => (r.truth >= r.low - 1e-9 && r.truth <= r.high + 1e-9) ? 1 : 0));
  $("#acc-stats").innerHTML = [[fmt(mean(A.map((r) => r.err))), "average error, group A (points)"], [fmt(mean(B.map((r) => r.err))), "average error, group B (points)"],
    [fmt(inRange * 100, 0) + "%", "of true values inside the likely range"], [rows.length, `held-out test samples, ${acc.n === 99 ? "all 99" : acc.n} receiver${acc.n > 1 ? "s" : ""} each`]]
    .map(([b, t]) => `<div class="stat"><b>${b}</b><span>${t}</span></div>`).join("");
  const sc = [
    { type: "scatter", label: "Group A", data: A.map((r) => ({ x: r.truth, y: r.est })), backgroundColor: alpha(C.fx, 0.75), pointRadius: 3.5 },
    { type: "scatter", label: "Group B", data: B.map((r) => ({ x: r.truth, y: r.est })), backgroundColor: alpha(C.oxideHi, 0.75), pointRadius: 3.5 },
    { type: "line", label: "Exact", data: [{ x: 0, y: 0 }, { x: 100, y: 100 }], borderColor: C.muted, borderDash: [5, 4], borderWidth: 1.2, pointRadius: 0 },
  ];
  upsert("c-acc-scatter", { data: { datasets: sc }, options: base({ x: { type: "linear", min: 0, max: 100, title: { display: true, text: "True rust %" } }, y: { min: 0, max: 100, title: { display: true, text: "Held-out estimate %" } } }) });
  const bins = [...Array(10).keys()], lab = bins.map((b) => `${b * 10}–${b * 10 + 10}`);
  const binMean = (set) => bins.map((b) => { const e = set.filter((r) => Math.min(Math.floor(r.truth / 10), 9) === b).map((r) => r.err); return e.length ? mean(e) : null; });
  upsert("c-acc-bins", { type: "bar", data: { labels: lab, datasets: [{ label: "Group A", data: binMean(A), backgroundColor: alpha(C.fx, 0.8) }, { label: "Group B", data: binMean(B), backgroundColor: alpha(C.oxideHi, 0.8) }] },
    options: base({ x: { title: { display: true, text: "True rust (%)" } }, y: { beginAtZero: true, title: { display: true, text: "Average error (points)" } } }, { tooltip: { callbacks: { label: (c) => `${c.dataset.label}: ${c.parsed.y == null ? "no samples" : fmt(c.parsed.y, 1)}` } } }) });
}
function accN() {
  const cal = acc.data.calibration, col = { A: C.fx, B: C.oxideHi };
  const ds = ["A", "B"].map((g) => ({ type: "line", label: g === "A" ? "Group A" : "Group B", data: Object.entries(cal[g]).map(([m, s]) => ({ x: +m, y: s.mae })).sort((a, b) => a.x - b.x), borderColor: col[g], backgroundColor: col[g], borderWidth: 2, pointRadius: 3 }));
  upsert("c-acc-n", { data: { datasets: ds }, options: base({ x: { type: "logarithmic", min: 1, max: 99, title: { display: true, text: "Number of receivers used" }, ticks: { callback: (v) => [1, 2, 3, 5, 10, 25, 50, 99].includes(v) ? v : "" } }, y: { beginAtZero: true, title: { display: true, text: "Average error (points)" } } }) });
}
document.querySelectorAll(".seg button").forEach((b) => b.addEventListener("click", () => {
  acc.n = +b.dataset.n; document.querySelectorAll(".seg button").forEach((x) => x.setAttribute("aria-pressed", x === b)); renderAcc();
}));
$("#pick").addEventListener("submit", () => go("detector"));

/* ---------- history ---------- */
function openPast(p) {
  state.readings = p.readings.map((r) => ({ ...r })); state.truth = p.truth || null; state.truthLogged = true; setEditing(null); clearForm();
  go("detector"); setAngle(state.readings[0].angle, true); showNotice(`Loaded the sample from ${p.time}. Click a reading to check or edit it.`); afterChange();
}
function renderHistory() {
  const tb = $("#hist-table tbody"); tb.innerHTML = "";
  const list = state.past.filter((p) => p && Array.isArray(p.readings) && p.readings.length);
  $("#hist-table").hidden = !list.length; $("#hist-empty").hidden = !!list.length;
  ["#hist-csv", "#hist-print", "#hist-clear"].forEach((s) => { $(s).disabled = !list.length; });
  list.forEach((p) => {
    const tr = document.createElement("tr");
    const det = `<details><summary>${p.readings.length} reading${p.readings.length > 1 ? "s" : ""}</summary><table>${p.readings.map((r) => `<tr><td>${fmt(r.angle)}°</td><td>${esc(short(r))}</td></tr>`).join("")}</table></details>`;
    tr.innerHTML = `<td>${esc(p.time)}</td><td>${det}</td><td class="est">${fmt(p.rust)}%</td><td>${p.low != null ? `${fmt(p.low, 0)}–${fmt(p.high, 0)}%` : "–"}</td><td>Group ${esc(p.group)}</td><td>${p.truth ? `File ${p.truth.file}, true ${fmt(p.truth.rust)}%` : "–"}</td>` +
      `<td><div class="row-actions"><button type="button" class="ghost" data-act="open">Open</button><button type="button" class="link" data-act="del" aria-label="Delete the sample from ${esc(p.time)}">Delete</button></div></td>`;
    tr.querySelector('[data-act="open"]').addEventListener("click", () => openPast(p));
    tr.querySelector('[data-act="del"]').addEventListener("click", () => { state.past.splice(state.past.indexOf(p), 1); savePast(); renderPast(); });
    tb.appendChild(tr);
  });
}
const _renderPast = renderPast;
renderPast = function () { _renderPast(); renderHistory(); };
$("#hist-csv").addEventListener("click", () => {
  const q = (v) => (v == null ? "" : /[",\n]/.test(String(v)) ? `"${String(v).replace(/"/g, '""')}"` : v);
  const lines = [["sample", "finished", "estimate_pct", "low_pct", "high_pct", "group", "dataset_file", "true_rust_pct", "angle_deg", "ex_re", "ex_im", "ey_re", "ey_im"].join(",")];
  state.past.forEach((p, i) => p.readings.forEach((r) => lines.push([i + 1, p.time, fmt(p.rust, 2), p.low != null ? fmt(p.low, 2) : "", p.high != null ? fmt(p.high, 2) : "", p.group, p.truth ? p.truth.file : "", p.truth ? p.truth.rust : "", r.angle, r.ex_re, r.ex_im, r.ey_re, r.ey_im].map(q).join(","))));
  const url = URL.createObjectURL(new Blob([lines.join("\n") + "\n"], { type: "text/csv" }));
  const a = Object.assign(document.createElement("a"), { href: url, download: `rust-samples-${new Date().toISOString().slice(0, 10)}.csv` });
  document.body.appendChild(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(url), 1000);
});
$("#hist-print").addEventListener("click", () => { document.querySelectorAll("#hist-table details").forEach((d) => { d.open = true; }); window.print(); });
$("#hist-clear").addEventListener("click", () => {
  if (!confirm(`Delete all ${state.past.length} past samples from this browser? This can't be undone.`)) return;
  state.past = []; try { localStorage.removeItem("rust-past"); } catch { /* blocked */ } renderPast();
});
$("#past-clear").addEventListener("click", () => renderHistory());

/* ---------- lazy set-up per tab ---------- */
const INIT = {
  async how() { await loadWalk(); },
  async physics() {
    phys.scene = makeScene($("#phys-scene"), { full: true, rust: () => phys.rust, pattern: () => phys.pattern, lit: () => new Set([recv(phys.angle)]) });
    phys.pattern = withNorm(await api("/api/pattern?group=A&rust=0")); await physCurve(); phys.scene.draw(0);
  },
  async data() {
    const meta = await META; ex.angles = meta.angles;
    exForm.file.innerHTML = meta.files.map((f) => `<option value="${f}">File ${f} (group ${meta.groups.B.includes(f) ? "B" : "A"})</option>`).join("");
    exForm.angle.max = meta.angles.length - 1;
    $("#ex-angle-out").textContent = fmt(meta.angles[0]) + "°";
    [ex.field, ex.curve] = await Promise.all([api(`/api/field?file=1&rust=${exForm.rust.value}`), api(`/api/filecurve?file=1&angle=0`)]);
    exRender();
  },
  async accuracy() { acc.data = await api("/api/accuracy"); renderAcc(); accN(); },
  async history() { renderHistory(); },
};
const REFRESH = { how: () => loadWalk().catch((e) => console.warn(e)), history: renderHistory };
renderHistory();
showTab(location.hash.slice(1), false);
