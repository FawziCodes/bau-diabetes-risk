import { initBody } from "./body3d.js";

const $ = (s, el = document) => el.querySelector(s);
const $$ = (s, el = document) => [...el.querySelectorAll(s)];

// ---------- 3D ----------
const body = initBody($("#body3d"), { callout: $("#callout"), calloutText: $("#callout-text"), readout: $("#scan-y"), modelUrl: $("#body3d").dataset.model });

// ---------- build Yes/No controls ----------
for (const row of $$(".yn")) {
  const name = row.dataset.name, def = row.dataset.default ?? "0";
  const seg = document.createElement("div");
  seg.className = "seg"; seg.setAttribute("role", "radiogroup");
  seg.setAttribute("aria-label", row.querySelector("p").textContent.trim());
  seg.innerHTML = ["1", "0"].map(val =>
    `<label><input type="radio" name="${name}" value="${val}" ${val === def ? "checked" : ""}><span>${val === "1" ? "Yes" : "No"}</span></label>`).join("");
  row.append(seg);
}

// ---------- BMI ----------
const form = $("#risk-form");
function bmi() {
  const h = parseFloat($("#height").value) / 100, w = parseFloat($("#weight").value);
  if (!(h > 0.5 && w > 10)) return null;
  return w / (h * h);
}
function showBmi() {
  const b = bmi();
  $("#bmi-value").textContent = b ? b.toFixed(1) : "–";
  $("#bmi-class").textContent = !b ? "enter height and weight" : b < 18.5 ? "underweight" : b < 25 ? "healthy range" : b < 30 ? "overweight" : "obesity range";
}
$("#height").addEventListener("input", showBmi);
$("#weight").addEventListener("input", showBmi);
showBmi();

// ---------- sliders ----------
for (const r of $$("input[type=range]")) {
  const out = $(`output[data-for="${r.name}"]`);
  const sync = () => (out.textContent = r.value);
  r.addEventListener("input", sync); sync();
}

// ---------- sample profiles ----------
const SAMPLES = {
  low: { height: 168, weight: 62, Sex: 0, Age: 4, HighBP: 0, HighChol: 0, CholCheck: 1, Stroke: 0, HeartDiseaseorAttack: 0, DiffWalk: 0,
    PhysActivity: 1, Fruits: 1, Veggies: 1, Smoker: 0, HvyAlcoholConsump: 0, GenHlth: 2, MentHlth: 2, PhysHlth: 0,
    AnyHealthcare: 1, NoDocbcCost: 0, Education: 6, Income: 7 },
  high: { height: 172, weight: 98, Sex: 1, Age: 10, HighBP: 1, HighChol: 1, CholCheck: 1, Stroke: 0, HeartDiseaseorAttack: 1, DiffWalk: 1,
    PhysActivity: 0, Fruits: 0, Veggies: 1, Smoker: 1, HvyAlcoholConsump: 0, GenHlth: 4, MentHlth: 5, PhysHlth: 15,
    AnyHealthcare: 1, NoDocbcCost: 0, Education: 4, Income: 4 },
};
function fill(s) {
  $("#height").value = s.height; $("#weight").value = s.weight; showBmi();
  for (const [k, val] of Object.entries(s)) {
    const radio = form.querySelector(`input[type=radio][name="${k}"][value="${val}"]`);
    if (radio) { radio.checked = true; continue; }
    const el = form.elements[k];
    if (el && el.tagName) { el.value = val; el.dispatchEvent(new Event("input")); }
  }
}
for (const b of $$("[data-sample]")) b.addEventListener("click", () => { fill(SAMPLES[b.dataset.sample]); form.requestSubmit(); });

// ---------- predict ----------
function collect() {
  const data = {};
  const b = bmi();
  if (!b) throw new Error("Please enter your height and weight.");
  data.BMI = Math.min(98, Math.max(12, Math.round(b * 10) / 10));
  for (const el of form.elements) {
    if (!el.name) continue;
    if (el.type === "radio") { if (el.checked) data[el.name] = Number(el.value); }
    else data[el.name] = Number(el.value);
  }
  return data;
}

const pct = p => Math.round(p * 100);
function render(res) {
  const p = res.probability, high = res.prediction === 1;
  const color = high ? "var(--risk-hi)" : "var(--risk-lo)";
  $("#result-empty").hidden = true;
  const card = $("#result"); card.hidden = false; card.style.setProperty("--c", color);
  $("#prob-value").textContent = pct(p);
  $("#verdict").textContent = high ? "Model prediction: higher risk" : "Model prediction: lower risk";
  $("#meter-fill").style.width = `${pct(p)}%`;
  $("#verdict-note").textContent = high
    ? `People who answered like you had diabetes or prediabetes more often than not in the survey data. Above 50%, the model says "higher risk".`
    : `People who answered like you mostly did not have diabetes or prediabetes in the survey data. Below 50%, the model says "lower risk".`;

  const list = $("#what-if-list"); list.innerHTML = "";
  for (const w of res.what_if) {
    const li = document.createElement("li");
    const drop = Math.max(0, -w.delta);
    li.innerHTML = `<span>${w.change}</span><span class="to">${pct(p)}% → ${pct(w.new_probability)}%</span><span class="bar"><i style="width:${Math.min(100, drop / 0.3 * 100)}%"></i></span>`;
    list.append(li);
  }
  $("#what-if-empty").hidden = res.what_if.length > 0;
  body.setRisk(p);
  if (window.innerWidth < 1000) card.scrollIntoView({ behavior: "smooth", block: "start" });
}

form.addEventListener("submit", async e => {
  e.preventDefault();
  const err = $("#form-error"), btn = $("#predict-btn");
  err.hidden = true;
  let data;
  try { data = collect(); } catch (x) { err.textContent = x.message; err.hidden = false; return; }
  btn.disabled = true; btn.textContent = "Predicting…";
  try {
    const r = await fetch("/api/predict", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(data) });
    const res = await r.json();
    if (!r.ok) throw new Error((res.errors || ["Something went wrong."]).join(" · "));
    render(res);
  } catch (x) {
    err.textContent = x.message.includes("fetch") ? "Can't reach the model server. Is app.py running?" : x.message;
    err.hidden = false;
  } finally {
    btn.disabled = false; btn.textContent = "Predict my risk";
  }
});
