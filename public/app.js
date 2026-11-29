// Analyst page: sends the pitch to the server and shows the badge and memo.
// renderMemo() comes from memo.js.

const LABELS = { ADVANCE: "ADVANCE", NEEDS_INFO: "NEEDS INFO", PASS: "PASS" };
const LOADING_LINE = "Checking pipeline, searching the web, applying the thesis";
const EMPTY_TITLE = document.getElementById("empty-title").innerHTML;
const EMPTY_TEXT = document.getElementById("empty-text").textContent;

// Adds one "label: value" pair to the facts list in the memo band.
function addFact(list, label, value) {
  const row = document.createElement("div");
  const dt = document.createElement("dt");
  const dd = document.createElement("dd");
  dt.textContent = label;
  dd.textContent = value;
  row.append(dt, dd);
  list.append(row);
}

// Shows a screening record: badge, thesis fit, priority, cost and the memo.
function showResult(record) {
  const badge = document.getElementById("badge");
  badge.className = "badge " + record.recommendation;
  badge.textContent = LABELS[record.recommendation] || record.recommendation;

  const meta = document.getElementById("meta");
  meta.replaceChildren();
  addFact(meta, "Thesis fit", record.thesis_fit);
  addFact(meta, "Priority", record.priority);
  addFact(meta, "Cost", `EUR ${Number(record.cost_eur || 0).toFixed(4)}`);
  meta.lastChild.querySelector("dd").classList.add("num");

  document.getElementById("memo").innerHTML = renderMemo(record.memo || "No memo was written.");
  document.getElementById("empty-state").hidden = true;
  const result = document.getElementById("result");
  result.hidden = false;
  // On a phone the memo is below the form: bring it into view.
  if (window.matchMedia("(max-width: 959px)").matches) result.scrollIntoView({ block: "start" });
}

// Switches the button and status line between the normal and the loading state.
function setLoading(isLoading) {
  const button = document.getElementById("screen-button");
  button.disabled = isLoading;
  button.classList.toggle("is-loading", isLoading);
  document.getElementById("button-label").textContent = isLoading ? "Screening..." : "Screen pitch";
  document.getElementById("status").textContent = isLoading ? LOADING_LINE : "";

  // The empty state (before the first memo) follows the same state.
  const empty = document.getElementById("empty-state");
  empty.classList.toggle("is-loading", isLoading);
  if (isLoading) document.getElementById("empty-title").textContent = "Screening the pitch";
  else document.getElementById("empty-title").innerHTML = EMPTY_TITLE;
  document.getElementById("empty-text").textContent = isLoading
    ? "This usually takes 20 to 40 seconds. The memo will appear here."
    : EMPTY_TEXT;
}

// Sends the form to POST /api/screen and shows the result or an error.
async function onSubmit(event) {
  event.preventDefault();
  const error = document.getElementById("error");
  setLoading(true);
  error.hidden = true;

  try {
    const res = await fetch("/api/screen", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(Object.fromEntries(new FormData(event.target))),
    });
    const json = await res.json();
    if (!res.ok) throw new Error(json.error || "The screening could not be completed.");
    showResult(json);
  } catch (err) {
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
