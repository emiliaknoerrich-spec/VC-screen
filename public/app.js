// Analyst page: live stats, the pitch form, the live agent log (server-sent events) and the memo.
// renderMemo(), renderTrace(), countUp(), setAgentStatus() and REDUCED_MOTION come from memo.js.

const LABELS = { ADVANCE: "ADVANCE", NEEDS_INFO: "NEEDS INFO", PASS: "PASS" };
const LOADING_LINE = "Checking pipeline, searching the web, applying the thesis";
const LOST_CONNECTION =
  "The connection to the agent was lost. The screening may still have been saved: check Partner review before screening again.";

// ---------- Stats strip ----------

// Loads all screenings and fills the stats strip.
async function loadStats() {
  try {
    const res = await fetch("/api/screenings");
    if (!res.ok) throw new Error("bad status");
    const list = await res.json();
    setAgentStatus(true);
    const weekAgo = Date.now() - 7 * 24 * 60 * 60 * 1000;
    const week = list.filter((s) => new Date(s.time).getTime() >= weekAgo).length;
    const avgCost = list.length ? list.reduce((sum, s) => sum + Number(s.cost_eur || 0), 0) / list.length : 0;
    const highShare = list.length ? (100 * list.filter((s) => s.priority === "HIGH").length) / list.length : 0;
    countUp(document.getElementById("stat-week"), week);
    countUp(document.getElementById("stat-cost"), avgCost);
    countUp(document.getElementById("stat-high"), highShare);
  } catch (err) {
    setAgentStatus(false);
  }
}

// ---------- Live agent log ----------

let timer = null;

// Starts the elapsed-time counter and returns a function that gives the seconds so far.
function startTimer() {
  const start = performance.now();
  const el = document.getElementById("elapsed");
  const show = () => {
    const s = (performance.now() - start) / 1000;
    const mm = String(Math.floor(s / 60)).padStart(2, "0");
    const ss = (s % 60).toFixed(1).padStart(4, "0");
    el.textContent = `${mm}:${ss}`;
  };
  show();
  clearInterval(timer);
  timer = setInterval(show, 100);
  return () => (performance.now() - start) / 1000;
}

// Adds a running line to the log and returns it.
function addLine(name, detail) {
  const li = document.createElement("li");
  li.dataset.name = name;
  li.className = "pending";
  const tick = document.createElement("span");
  tick.className = "tick";
  tick.textContent = "→";
  const nameEl = document.createElement("span");
  nameEl.className = "name";
  nameEl.textContent = name;
  const detailEl = document.createElement("span");
  detailEl.className = "detail";
  detailEl.textContent = detail || "";
  const state = document.createElement("span");
  state.className = "state";
  if (REDUCED_MOTION) state.textContent = "…";
  else state.innerHTML = '<span class="spinner" aria-hidden="true"></span>';
  state.setAttribute("aria-label", "running");
  li.append(tick, nameEl, detailEl, state);
  document.getElementById("live-log").append(li);
  return li;
}

// Marks a running line as finished (check) or failed (cross).
function finishLine(li, ok, detail) {
  if (!li || !li.classList.contains("pending")) return;
  li.classList.remove("pending");
  li.classList.add(ok ? "done" : "failed");
  if (detail !== undefined) li.querySelector(".detail").textContent = detail;
  const state = li.querySelector(".state");
  state.textContent = ok ? "✓" : "✗";
  state.setAttribute("aria-label", ok ? "done" : "failed");
}

// Finishes every line that is still running.
function finishAll() {
  document.querySelectorAll("#live-log li.pending").forEach((li) => finishLine(li, true));
}

let modelLine = null;

// Updates the log for one event from the stream.
function onAgentEvent(event, data) {
  if (event === "model") {
    finishLine(modelLine, true);
    modelLine = addLine("model", `step ${data.step} · reading`);
  } else if (event === "tool_start") {
    finishLine(modelLine, true, modelLine && modelLine.querySelector(".detail").textContent.replace(" · reading", ""));
    addLine(data.name, data.args || "");
  } else if (event === "tool_done") {
    const pending = [...document.querySelectorAll("#live-log li.pending")].filter((li) => li.dataset.name === data.name);
    const li = pending[pending.length - 1] || addLine(data.name, "");
    finishLine(li, data.ok, [data.args, data.summary].filter(Boolean).join(" · "));
  }
}

// ---------- Talking to the server ----------

// Parses one server-sent event block ("event: x\ndata: {...}").
function parseEvent(block) {
  let event = "message";
  const data = [];
  for (const line of block.split("\n")) {
    if (line.startsWith("event:")) event = line.slice(6).trim();
    else if (line.startsWith("data:")) data.push(line.slice(5).trim());
  }
  if (!data.length) return null; // a comment such as ": ping"
  return { event, data: JSON.parse(data.join("\n")) };
}

// Runs the screening through POST /api/screen/stream.
// Returns {record}, or {fallback: true} if streaming failed before any event arrived.
async function streamScreening(payload) {
  let res;
  try {
    res = await fetch("/api/screen/stream", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(payload),
    });
  } catch (err) {
    return { fallback: true };
  }
  if (res.status === 400) {
    const json = await res.json().catch(() => ({}));
    throw new Error(json.error || "Please fill in all three fields.");
  }
  const type = res.headers.get("content-type") || "";
  if (!res.ok || !res.body || !type.includes("text/event-stream")) return { fallback: true };

  const reader = res.body.getReader();
  const decoder = new TextDecoder();
  let buffer = "";
  let gotEvent = false;
  try {
    while (true) {
      const { value, done } = await reader.read();
      if (done) break;
      buffer += decoder.decode(value, { stream: true });
      let cut;
      while ((cut = buffer.indexOf("\n\n")) >= 0) {
        const block = buffer.slice(0, cut);
        buffer = buffer.slice(cut + 2);
        const parsed = parseEvent(block);
        if (!parsed) continue;
        gotEvent = true;
        if (parsed.event === "final") return { record: parsed.data };
        if (parsed.event === "error") {
          const serverError = new Error(parsed.data.error || "The screening could not be completed.");
          serverError.fromServer = true;
          throw serverError;
        }
        onAgentEvent(parsed.event, parsed.data);
      }
    }
  } catch (err) {
    if (err.fromServer) throw err; // the agent itself failed: show its message
    if (!gotEvent) return { fallback: true };
    throw new Error(LOST_CONNECTION);
  }
  // The stream ended without a result. Only fall back if nothing had started yet,
  // so the same pitch is never screened (and paid for) twice.
  if (!gotEvent) return { fallback: true };
  throw new Error(LOST_CONNECTION);
}

// Runs the screening through the original POST /api/screen (no live steps).
async function plainScreening(payload) {
  const res = await fetch("/api/screen", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(payload),
  });
  const json = await res.json();
  if (!res.ok) throw new Error(json.error || "The screening could not be completed.");
  return json;
}

// ---------- Showing the result ----------

// Adds one "label value" pair to the badge row.
function addFact(list, label, value) {
  const row = document.createElement("div");
  const dt = document.createElement("dt");
  const dd = document.createElement("dd");
  dt.textContent = label;
  dd.textContent = value;
  row.append(dt, dd);
  list.append(row);
}

// Shows the memo: the badge row first, then the sections one after another.
function showResult(record, seconds) {
  const badge = document.getElementById("badge");
  badge.className = "status " + record.recommendation;
  badge.textContent = LABELS[record.recommendation] || record.recommendation;

  const meta = document.getElementById("meta");
  meta.replaceChildren();
  addFact(meta, "Fit", record.thesis_fit);
  addFact(meta, "Priority", record.priority);
  addFact(meta, "Cost", `EUR ${Number(record.cost_eur || 0).toFixed(4)}`);
  addFact(meta, "Time", `${seconds.toFixed(1)} s`);

  document.getElementById("memo").innerHTML = renderMemo(record.memo || "No memo was written.");
  const steps = (record.trace || []).length;
  document.getElementById("trace-summary").textContent = `Agent trace · ${steps} entries`;
  document.getElementById("trace").replaceChildren(renderTrace(record.trace));
  document.getElementById("trace-details").open = false;

  const result = document.getElementById("result");
  document.getElementById("live").hidden = true;
  document.getElementById("empty-state").hidden = true;
  result.classList.remove("reveal");
  result.hidden = false;
  void result.offsetWidth; // restart the reveal animation
  result.classList.add("reveal");
  if (window.matchMedia("(max-width: 900px)").matches) {
    result.scrollIntoView({ block: "start", behavior: REDUCED_MOTION ? "auto" : "smooth" });
  }
}

// Switches the form between the normal and the loading state.
function setLoading(isLoading) {
  const button = document.getElementById("screen-button");
  button.disabled = isLoading;
  document.getElementById("button-label").textContent = isLoading ? "Screening…" : "Screen pitch";
  document.getElementById("status").textContent = isLoading ? LOADING_LINE : "";
}

// Sends the form: stream first, the original route as a fallback.
async function onSubmit(event) {
  event.preventDefault();
  const payload = Object.fromEntries(new FormData(event.target));
  const error = document.getElementById("error");
  error.hidden = true;
  setLoading(true);

  document.getElementById("live-log").replaceChildren();
  modelLine = null;
  document.getElementById("empty-state").hidden = true;
  document.getElementById("result").hidden = true;
  document.getElementById("live").hidden = false;
  const elapsed = startTimer();

  try {
    let outcome = await streamScreening(payload);
    if (outcome.fallback) {
      const line = addLine("fallback", "live steps unavailable, using the standard route");
      outcome = { record: await plainScreening(payload) };
      finishLine(line, true);
    }
    finishAll();
    addLine("memo", "ready");
    finishAll();
    clearInterval(timer);
    showResult(outcome.record, elapsed());
    loadStats();
  } catch (err) {
    clearInterval(timer);
    document.querySelectorAll("#live-log li.pending").forEach((li) => finishLine(li, false));
    error.textContent = err.message || "The screening could not be completed. Please try again.";
    error.hidden = false;
  } finally {
    setLoading(false);
  }
}

// Updates the character count under the pitch box.
function updateCount() {
  const n = document.getElementById("pitch").value.length;
  document.getElementById("pitch-count").textContent = n.toLocaleString("en-GB");
}

document.getElementById("screen-form").addEventListener("submit", onSubmit);
document.getElementById("pitch").addEventListener("input", updateCount);
updateCount();
loadStats();
