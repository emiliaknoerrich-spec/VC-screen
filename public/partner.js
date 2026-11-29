// Partner page: lists screenings, shows one in a side drawer, and saves the partner's decision.
// renderMemo() comes from memo.js.
let screenings = [];
let filter = "all";
let selectedId = null;
let lastFocus = null; // element to focus again when the drawer closes

const LABELS = { ADVANCE: "ADVANCE", NEEDS_INFO: "NEEDS INFO", PASS: "PASS" };

// Small fixed icons (constant SVG, never built from data).
const ICONS = {
  close: '<svg viewBox="0 0 16 16" aria-hidden="true"><path fill="currentColor" d="M3.5 2.4 8 6.9l4.5-4.5 1.1 1.1L9.1 8l4.5 4.5-1.1 1.1L8 9.1l-4.5 4.5-1.1-1.1L6.9 8 2.4 3.5z"/></svg>',
  model: '<svg viewBox="0 0 16 16" aria-hidden="true"><path fill="currentColor" d="M8 1.5 9.6 6.4 14.5 8 9.6 9.6 8 14.5 6.4 9.6 1.5 8l4.9-1.6z"/></svg>',
  tool: '<svg viewBox="0 0 16 16" aria-hidden="true"><path fill="currentColor" d="M10.8 1.6a4 4 0 0 0-4.4 5.3L1.8 11.5a1.4 1.4 0 0 0 2 2l4.6-4.6a4 4 0 0 0 5.3-4.4l-2.3 2.3-2-.4-.4-2z"/></svg>',
  final: '<svg viewBox="0 0 16 16" aria-hidden="true"><path fill="currentColor" d="M3 1.5h6.5L13 5v9.5H3zM9 2.8V5.5h2.7zM5 8h6v1.3H5zm0 2.6h6v1.3H5z"/></svg>',
  note: '<svg viewBox="0 0 16 16" aria-hidden="true"><path fill="currentColor" d="M8 1.5 15 14H1zm-.7 4.5v4h1.4V6zm0 5v1.5h1.4V11z"/></svg>',
};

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

// Returns a recommendation pill.
function pill(recommendation) {
  return el("span", `pill ${recommendation}`, LABELS[recommendation] || recommendation);
}

// Returns the priority with an amber dot for HIGH.
function priority(value) {
  return el("span", `priority ${value}`, value);
}

// Returns the partner decision, or "waiting".
function decision(value) {
  return el("span", `decision ${value || "waiting"}`, value ? value.charAt(0) + value.slice(1).toLowerCase() : "waiting");
}

// Returns the screenings that match the current filter.
function visibleScreenings() {
  if (filter === "high") return screenings.filter((s) => s.priority === "HIGH");
  if (filter === "waiting") return screenings.filter((s) => !s.partner_decision);
  return screenings;
}

// Fills the three stat cards from the loaded screenings.
function renderStats() {
  const waiting = screenings.filter((s) => !s.partner_decision).length;
  const high = screenings.filter((s) => s.priority === "HIGH").length;
  const avg = screenings.length
    ? screenings.reduce((sum, s) => sum + Number(s.cost_eur || 0), 0) / screenings.length
    : 0;
  document.getElementById("stat-waiting").textContent = waiting;
  document.getElementById("stat-high").textContent = high;
  document.getElementById("stat-cost").textContent = `EUR ${avg.toFixed(4)}`;
}

// Adds a table cell holding a node or text. The label is shown above the value on a phone.
function cell(tr, content, className, label) {
  const td = el("td", className);
  if (label) td.dataset.label = label;
  if (content instanceof Node) td.append(content);
  else td.textContent = content ?? "";
  tr.append(td);
  return td;
}

// Draws the table rows.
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
    cell(tr, formatTime(s.time), "col-time nowrap num", "Time");
    cell(tr, open, "col-startup");
    cell(tr, pill(s.recommendation), "col-rec nowrap");
    cell(tr, s.thesis_fit, "col-fit nowrap", "Fit");
    cell(tr, priority(s.priority), "col-priority nowrap", "Priority");
    cell(tr, el("span", null, s.summary), "col-summary summary");
    cell(tr, decision(s.partner_decision), "col-decision nowrap", "Partner decision");
    cell(tr, Number(s.cost_eur || 0).toFixed(4), "col-cost nowrap right num", "Cost (EUR)");
    tr.addEventListener("click", () => openDrawer(s.id, open));
    tbody.append(tr);
  }
}

// Turns one trace entry into a timeline item with an icon.
function timelineItem(entry) {
  const li = el("li", entry.type);
  const icon = el("span", "t-icon");
  const body = el("div", "t-body");
  if (entry.type === "model") {
    icon.innerHTML = ICONS.model;
    body.append(el("div", "t-title", `Model step ${entry.step}`));
    const tools = (entry.tools || []).length ? `asked for ${entry.tools.join(", ")}` : "no tools";
    body.append(el("div", "t-meta", `${entry.stop_reason} · ${tools}`));
  } else if (entry.type === "tool") {
    icon.innerHTML = ICONS.tool;
    body.append(el("div", "t-title", entry.name));
    body.append(el("code", null, `in:  ${JSON.stringify(entry.input || {})}`));
    body.append(el("code", null, `out: ${entry.result}`));
  } else if (entry.type === "final") {
    icon.innerHTML = ICONS.final;
    body.append(el("div", "t-title", "Final answer"));
    body.append(el("div", "t-meta", String(entry.text || "").replace(/\s+/g, " ")));
  } else {
    icon.innerHTML = ICONS.note;
    body.append(el("div", "t-title", entry.type));
    body.append(el("div", "t-meta", entry.note || ""));
  }
  li.append(icon, body);
  return li;
}

// Builds the drawer content for one screening.
function renderDrawer(s) {
  const box = document.getElementById("detail");
  box.replaceChildren();

  // Head: name, e-mail, close button.
  const head = el("div", "drawer-head");
  const titles = el("div");
  const title = el("h2", null, s.startup);
  title.id = "drawer-title";
  titles.append(title, el("div", "sub", `${s.email} · ${formatTime(s.time)}`));
  const close = el("button", "icon-btn");
  close.type = "button";
  close.id = "drawer-close";
  close.setAttribute("aria-label", "Close");
  close.innerHTML = ICONS.close;
  close.addEventListener("click", closeDrawer);
  head.append(titles, close);
  const beam = el("div", "beam");
  beam.setAttribute("aria-hidden", "true");

  // Body: pitch, memo, trace.
  const body = el("div", "drawer-body");
  body.append(el("h3", null, "Pitch"));
  body.append(el("p", "pitch-text", s.pitch));

  body.append(el("h3", null, "Memo"));
  const paper = el("div", "card memo-paper");
  const band = el("div", "memo-band");
  const facts = el("dl", "facts");
  for (const [label, value] of [
    ["Thesis fit", s.thesis_fit],
    ["Priority", s.priority],
    ["Cost", `EUR ${Number(s.cost_eur || 0).toFixed(4)}`],
    ["Tokens", `${s.input_tokens} in / ${s.output_tokens} out`],
    ["Searches", s.searches],
  ]) {
    const row = el("div");
    row.append(el("dt", null, label), el("dd", "num", value));
    facts.append(row);
  }
  band.append(el("span", `badge ${s.recommendation}`, LABELS[s.recommendation] || s.recommendation), facts);
  const memo = el("div", "memo");
  memo.innerHTML = renderMemo(s.memo || "No memo was written.");
  paper.append(band, memo);
  body.append(paper);

  body.append(el("h3", null, "Trace"));
  const timeline = el("ol", "timeline");
  for (const entry of s.trace || []) timeline.append(timelineItem(entry));
  body.append(timeline);

  // Foot: current decision, note, Approve / Override.
  const foot = el("div", "drawer-foot");
  if (s.partner_decision) {
    const current = el("p", "current");
    current.append(decision(s.partner_decision));
    current.append(` on ${formatTime(s.partner_decided_at)}${s.partner_note ? ": " + s.partner_note : ""}`);
    foot.append(current);
  }
  const label = el("label", null, "Note (required for an override)");
  label.htmlFor = "decision-note";
  const note = el("textarea");
  note.id = "decision-note";
  note.value = s.partner_note || "";
  const approve = el("button", "btn btn-approve", "Approve recommendation");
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

  box.append(head, beam, body, foot);
}

// Opens the drawer for one screening.
function openDrawer(id, opener) {
  const s = screenings.find((x) => x.id === id);
  if (!s) return;
  selectedId = id;
  if (opener) lastFocus = opener;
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
  const reduce = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  setTimeout(() => {
    box.hidden = true;
    backdrop.hidden = true;
  }, reduce ? 0 : 250);
  selectedId = null;
  renderTable();
  const again = lastFocus && document.querySelector(`.row-open[data-id="${CSS.escape(lastFocus.dataset.id)}"]`);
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
  message.textContent = "Saving...";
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
    await loadScreenings();
    openDrawer(id);
    const saved = document.querySelector("#detail .message");
    if (saved) saved.textContent = "Saved.";
  } catch (err) {
    message.className = "message is-error";
    message.textContent = "The decision could not be saved.";
  }
}

// Loads all screenings from the server.
async function loadScreenings() {
  const res = await fetch("/api/screenings");
  screenings = await res.json();
  renderStats();
  renderTable();
}

// Wires up the filter buttons.
document.querySelectorAll(".filters button").forEach((button) => {
  button.addEventListener("click", () => {
    filter = button.dataset.filter;
    document.querySelectorAll(".filters button").forEach((b) => b.setAttribute("aria-pressed", String(b === button)));
    renderTable();
  });
});

document.getElementById("backdrop").addEventListener("click", closeDrawer);
document.addEventListener("keydown", (event) => {
  if (event.key === "Escape") closeDrawer();
  trapFocus(event);
});

loadScreenings();
