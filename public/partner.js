// Partner page: stats, filter tabs, the list of screenings, a side drawer, and the partner's decision.
// renderMemo(), renderTrace(), countUp() and setAgentStatus() come from memo.js.
let screenings = [];
let filter = "all";
let selectedId = null;
let lastOpenerId = null; // row to focus again when the drawer closes

const LABELS = { ADVANCE: "ADVANCE", NEEDS_INFO: "NEEDS INFO", PASS: "PASS" };
const CLOSE_ICON =
  '<svg viewBox="0 0 16 16" aria-hidden="true"><path fill="currentColor" d="M3.5 2.4 8 6.9l4.5-4.5 1.1 1.1L9.1 8l4.5 4.5-1.1 1.1L8 9.1l-4.5 4.5-1.1-1.1L6.9 8 2.4 3.5z"/></svg>';
const WEEK_MS = 7 * 24 * 60 * 60 * 1000;

// Creates an element with optional class and text (text is never parsed as HTML).
function el(tag, className, text) {
  const node = document.createElement(tag);
  if (className) node.className = className;
  if (text !== undefined && text !== null) node.textContent = String(text);
  return node;
}

// Formats an ISO time as "YYYY-MM-DD HH:MM" in local time.
function formatTime(iso) {
  if (!iso) return "";
  const d = new Date(iso);
  const pad = (n) => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())} ${pad(d.getHours())}:${pad(d.getMinutes())}`;
}

// Returns a recommendation pill (outline, dot and text).
function statusPill(recommendation) {
  return el("span", `status ${recommendation}`, LABELS[recommendation] || recommendation);
}

// Returns the partner decision, or "waiting".
function decision(value) {
  const text = value === "APPROVED" ? "✓ Approved" : value === "OVERRIDDEN" ? "↺ Overridden" : "waiting";
  return el("span", `decision ${value || "waiting"}`, text);
}

// Returns the screenings that match the current filter.
function visibleScreenings() {
  if (filter === "high") return screenings.filter((s) => s.priority === "HIGH");
  if (filter === "waiting") return screenings.filter((s) => !s.partner_decision);
  return screenings;
}

// Fills the four stats.
function renderStats(animate) {
  const now = Date.now();
  const values = {
    "stat-waiting": screenings.filter((s) => !s.partner_decision).length,
    "stat-high": screenings.filter((s) => s.priority === "HIGH").length,
    "stat-approved": screenings.filter(
      (s) => s.partner_decision === "APPROVED" && now - new Date(s.partner_decided_at).getTime() < WEEK_MS
    ).length,
    "stat-cost": screenings.length
      ? screenings.reduce((sum, s) => sum + Number(s.cost_eur || 0), 0) / screenings.length
      : 0,
  };
  for (const [id, value] of Object.entries(values)) {
    const node = document.getElementById(id);
    if (animate) countUp(node, value);
    else node.textContent = formatStat(value, node.dataset.format);
  }
}

// Adds a table cell holding a node or text. The label is shown above the value on small screens.
function cell(tr, content, className, label) {
  const td = el("td", className);
  if (label) td.dataset.label = label;
  if (content instanceof Node) td.append(content);
  else td.textContent = content ?? "";
  tr.append(td);
  return td;
}

// Draws the list rows.
function renderTable() {
  const tbody = document.getElementById("rows");
  tbody.replaceChildren();
  const list = visibleScreenings();
  document.getElementById("empty").hidden = list.length > 0;
  for (const s of list) {
    const tr = el("tr");
    if (s.id === selectedId) tr.classList.add("selected");
    const open = el("button", "row-open", s.startup);
    open.type = "button";
    open.dataset.id = s.id;
    open.setAttribute("aria-label", `Open screening of ${s.startup}`);
    cell(tr, formatTime(s.time), "col-time nowrap mono-cell", "Time");
    cell(tr, open, "col-startup");
    cell(tr, statusPill(s.recommendation), "col-status nowrap");
    cell(tr, s.thesis_fit, "col-fit nowrap mono-cell", "Fit");
    cell(tr, el("span", `prio-${s.priority}`, s.priority), "col-priority nowrap", "Priority");
    cell(tr, el("span", null, s.summary), "col-summary summary");
    cell(tr, decision(s.partner_decision), "col-decision nowrap", "Decision");
    cell(tr, Number(s.cost_eur || 0).toFixed(4), "col-cost nowrap right mono-cell", "Cost (EUR)");
    const go = cell(tr, "→", "col-go go");
    go.setAttribute("aria-hidden", "true");
    tr.addEventListener("click", () => openDrawer(s.id, s.id));
    tbody.append(tr);
  }
}

// Moves the amber underline under the active tab.
function moveUnderline() {
  const active = document.querySelector('.tabs button[aria-pressed="true"]');
  const line = document.getElementById("tab-underline");
  if (!active) return;
  line.style.width = `${active.offsetWidth}px`;
  line.style.transform = `translateX(${active.offsetLeft}px)`;
}

// Builds the drawer content for one screening.
function renderDrawer(s) {
  const box = document.getElementById("detail");
  box.replaceChildren();

  // Head: name, e-mail and time, close button.
  const head = el("div", "drawer-head");
  const titles = el("div");
  const title = el("h2", null, s.startup);
  title.id = "drawer-title";
  titles.append(title, el("div", "sub", `${s.email} · ${formatTime(s.time)}`));
  const close = el("button", "icon-btn");
  close.type = "button";
  close.id = "drawer-close";
  close.setAttribute("aria-label", "Close");
  close.innerHTML = CLOSE_ICON;
  close.addEventListener("click", closeDrawer);
  head.append(titles, close);

  // Body: pitch, memo, trace.
  const body = el("div", "drawer-body");
  body.append(el("p", "eyebrow", "Pitch"));
  body.append(el("p", "pitch-text", s.pitch));

  body.append(el("p", "eyebrow", "Memo"));
  const paper = el("article", "panel");
  const band = el("div", "memo-band");
  const facts = el("dl", "facts");
  for (const [label, value] of [
    ["Fit", s.thesis_fit],
    ["Priority", s.priority],
    ["Cost", `EUR ${Number(s.cost_eur || 0).toFixed(4)}`],
    ["Tokens", `${s.input_tokens} / ${s.output_tokens}`],
    ["Searches", s.searches],
  ]) {
    const row = el("div");
    row.append(el("dt", null, label), el("dd", null, value));
    facts.append(row);
  }
  band.append(statusPill(s.recommendation), facts);
  const memo = el("div", "memo");
  memo.innerHTML = renderMemo(s.memo || "No memo was written.");
  paper.append(band, memo);
  body.append(paper);

  body.append(el("p", "eyebrow", `Trace · ${(s.trace || []).length} entries`));
  body.append(renderTrace(s.trace));

  // Foot: current decision, note, Approve / Override.
  const foot = el("div", "drawer-foot");
  if (s.partner_decision) {
    foot.append(el("p", "current",
      `${s.partner_decision} · ${formatTime(s.partner_decided_at)}${s.partner_note ? " · " + s.partner_note : ""}`));
  }
  const label = el("label", null, "Note (required for an override)");
  label.htmlFor = "decision-note";
  const note = el("textarea");
  note.id = "decision-note";
  note.value = s.partner_note || "";
  const approve = el("button", "btn btn-primary", "Approve recommendation");
  approve.type = "button";
  const override = el("button", "btn btn-outline", "Override");
  override.type = "button";
  const message = el("span", "message");
  message.setAttribute("aria-live", "polite");
  approve.addEventListener("click", () => saveDecision(s.id, "APPROVED", note.value, message));
  override.addEventListener("click", () => saveDecision(s.id, "OVERRIDDEN", note.value, message));
  const actions = el("div", "actions");
  actions.append(approve, override, message);
  foot.append(label, note, actions);

  box.append(head, body, foot);
}

// Opens the drawer for one screening.
function openDrawer(id, openerId) {
  const s = screenings.find((x) => x.id === id);
  if (!s) return;
  selectedId = id;
  if (openerId) lastOpenerId = openerId;
  renderTable();
  renderDrawer(s);
  const box = document.getElementById("detail");
  const backdrop = document.getElementById("backdrop");
  const wasOpen = !box.hidden;
  box.hidden = false;
  backdrop.hidden = false;
  document.body.classList.add("drawer-open");
  requestAnimationFrame(() => {
    box.classList.add("open");
    backdrop.classList.add("open");
  });
  if (!wasOpen) document.getElementById("drawer-close").focus();
}

// Closes the drawer and returns focus to the row that opened it.
function closeDrawer() {
  const box = document.getElementById("detail");
  const backdrop = document.getElementById("backdrop");
  if (box.hidden) return;
  box.classList.remove("open");
  backdrop.classList.remove("open");
  document.body.classList.remove("drawer-open");
  setTimeout(() => {
    box.hidden = true;
    backdrop.hidden = true;
  }, REDUCED_MOTION ? 0 : 260);
  selectedId = null;
  renderTable();
  const again = lastOpenerId && document.querySelector(`.row-open[data-id="${CSS.escape(lastOpenerId)}"]`);
  if (again) again.focus();
}

// Keeps keyboard focus inside the open drawer (Tab and Shift+Tab wrap around).
function trapFocus(event) {
  const box = document.getElementById("detail");
  if (box.hidden || event.key !== "Tab") return;
  const items = box.querySelectorAll("button, textarea, a[href]");
  if (!items.length) return;
  const first = items[0];
  const last = items[items.length - 1];
  if (event.shiftKey && document.activeElement === first) {
    event.preventDefault();
    last.focus();
  } else if (!event.shiftKey && document.activeElement === last) {
    event.preventDefault();
    first.focus();
  }
}

// Sends the decision to the server and refreshes the page data.
async function saveDecision(id, decisionValue, note, message) {
  message.className = "message";
  message.textContent = "Saving…";
  try {
    const res = await fetch(`/api/screenings/${encodeURIComponent(id)}/decision`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ decision: decisionValue, note }),
    });
    const json = await res.json();
    if (!res.ok) {
      message.className = "message is-error";
      message.textContent = json.error || "The decision could not be saved.";
      return;
    }
    await loadScreenings(false);
    openDrawer(id);
    const saved = document.querySelector("#detail .message");
    if (saved) saved.textContent = "Saved.";
  } catch (err) {
    message.className = "message is-error";
    message.textContent = "The decision could not be saved.";
  }
}

// Loads all screenings from the server.
async function loadScreenings(animate) {
  try {
    const res = await fetch("/api/screenings");
    if (!res.ok) throw new Error("bad status");
    screenings = await res.json();
    setAgentStatus(true);
  } catch (err) {
    setAgentStatus(false);
    screenings = [];
  }
  renderStats(animate);
  renderTable();
}

// Wires up the filter tabs.
document.querySelectorAll(".tabs button").forEach((button) => {
  button.addEventListener("click", () => {
    filter = button.dataset.filter;
    document.querySelectorAll(".tabs button").forEach((b) => b.setAttribute("aria-pressed", String(b === button)));
    moveUnderline();
    renderTable();
  });
});

document.getElementById("backdrop").addEventListener("click", closeDrawer);
document.addEventListener("keydown", (event) => {
  if (event.key === "Escape") closeDrawer();
  trapFocus(event);
});
window.addEventListener("resize", moveUnderline);
if (document.fonts) document.fonts.ready.then(moveUnderline);
moveUnderline();
loadScreenings(true);
