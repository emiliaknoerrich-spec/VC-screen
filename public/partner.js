// Partner page: stats, filter tabs, the list of screenings, a side drawer, and the partner's decision.
// renderMemo(), renderTrace(), countUp() and setAgentStatus() come from memo.js.
let screenings = [];
let filter = "all";
let selectedId = null;
let lastOpenerId = null; // row to focus again when the drawer closes
let footMode = "view"; // "view": show the decision; "edit": show the controls to (re)decide
let overrideOpen = false; // the override form is showing
const SIDE_BY_SIDE = window.matchMedia("(min-width: 1100px)"); // wide screens: drawer beside the list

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

// Returns the partner decision for a screening: "waiting", "✓ Approved" or "↺ Overridden → <pill>".
function decision(s) {
  const value = s.partner_decision;
  const box = el("span", `decision ${value || "waiting"}`);
  if (value === "APPROVED") box.textContent = "✓ Approved";
  else if (value === "OVERRIDDEN") {
    box.append(el("span", null, "↺ Overridden"));
    if (s.partner_recommendation) box.append(el("span", "arrow", " → "), statusPill(s.partner_recommendation));
  } else box.textContent = "waiting";
  return box;
}

// Returns one line describing a decision-history entry.
function historyTitle(entry) {
  if (entry.action === "APPROVED") return "Approved";
  if (entry.action === "OVERRIDDEN") return `Overridden → ${LABELS[entry.recommendation] || "another recommendation"}`;
  if (entry.action === "REOPENED") return "Reopened (back to waiting)";
  return entry.action;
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
    cell(tr, decision(s), "col-decision nowrap", "Decision");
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

  const history = el("div");
  history.id = "decision-history";
  body.append(history);

  body.append(el("p", "eyebrow", `Trace · ${(s.trace || []).length} entries`));
  body.append(renderTrace(s.trace));

  const foot = el("div", "drawer-foot");
  foot.id = "drawer-foot";
  box.append(head, body, foot);
  renderHistory(s);
  renderFoot(s);
}

// Draws the decision history (every approve, override and reopen, newest last).
function renderHistory(s) {
  const box = document.getElementById("decision-history");
  box.replaceChildren(el("p", "eyebrow", "Decision history"));
  let entries = Array.isArray(s.partner_history) ? s.partner_history : [];
  if (!entries.length && s.partner_decision) {
    // A decision saved before the history existed.
    entries = [{ action: s.partner_decision, recommendation: s.partner_recommendation, note: s.partner_note, at: s.partner_decided_at }];
  }
  if (!entries.length) {
    box.append(el("p", "history-empty", "No decision yet."));
    return;
  }
  const list = el("ol", "timeline");
  for (const entry of entries) {
    const li = el("li", entry.action === "REOPENED" ? "" : "model");
    li.append(el("div", "t-title", historyTitle(entry)));
    li.append(el("div", "t-meta", [formatTime(entry.at), entry.note].filter(Boolean).join(" · ")));
    list.append(li);
  }
  box.append(list);
}

// Makes a button.
function button(text, className, onClick) {
  const b = el("button", className, text);
  b.type = "button";
  b.addEventListener("click", onClick);
  return b;
}

// Draws the drawer footer: either the saved decision (with Change / Reopen) or the controls to decide.
function renderFoot(s) {
  const foot = document.getElementById("drawer-foot");
  foot.replaceChildren();
  const message = el("p", "message");
  message.id = "decision-message";
  message.setAttribute("aria-live", "polite");

  // Decided, and not being changed: show the decision and the ways to change it.
  if (s.partner_decision && footMode === "view") {
    foot.append(el("p", "foot-label", "Partner decision"));
    const summary = el("p", "current");
    summary.append(decision(s), ` · ${formatTime(s.partner_decided_at)}`);
    foot.append(summary);
    if (s.partner_note) foot.append(el("p", "current-note", s.partner_note));
    const actions = el("div", "actions");
    actions.append(
      button("Change decision", "btn btn-outline", () => { footMode = "edit"; overrideOpen = false; renderFoot(s); focusFoot(); }),
      button("Reopen (back to waiting)", "btn btn-outline", () => reopenDecision(s.id))
    );
    foot.append(actions, message);
    return;
  }

  // Waiting, or changing an earlier decision: show the controls.
  if (s.partner_decision) {
    const now = el("p", "current");
    now.append("Currently: ", decision(s));
    foot.append(now);
  }
  const label = el("label", null, overrideOpen ? "Why do you override? (required)" : "Note (optional)");
  label.htmlFor = "decision-note";
  const note = el("textarea");
  note.id = "decision-note";
  // Pre-fill the note only when it belongs to the same kind of decision (an override's reason must not
  // turn into an approval note, or the other way round).
  const sameKind = overrideOpen ? s.partner_decision === "OVERRIDDEN" : s.partner_decision === "APPROVED";
  note.value = footMode === "edit" && sameKind ? s.partner_note || "" : "";
  note.addEventListener("input", () => note.removeAttribute("aria-invalid"));
  foot.append(label, note);

  const actions = el("div", "actions");
  if (!overrideOpen) {
    actions.append(
      button(`Approve ${LABELS[s.recommendation] || "recommendation"}`, "btn btn-primary", () =>
        sendDecision(s.id, { decision: "APPROVED", note: note.value })),
      button("Override…", "btn btn-outline", () => { overrideOpen = true; renderFoot(s); focusFoot(); })
    );
  } else {
    // The partner picks their own recommendation (any but the agent's).
    const choice = el("fieldset", "override-choice");
    choice.append(el("legend", null, `Your recommendation (the agent said ${LABELS[s.recommendation] || s.recommendation})`));
    for (const rec of ["ADVANCE", "NEEDS_INFO", "PASS"].filter((r) => r !== s.recommendation)) {
      const option = el("label", "choice");
      const radio = el("input");
      radio.type = "radio";
      radio.name = "partner-recommendation";
      radio.value = rec;
      if (s.partner_recommendation === rec) radio.checked = true;
      option.append(radio, statusPill(rec));
      choice.append(option);
    }
    foot.insertBefore(choice, label);
    actions.append(
      button("Confirm override", "btn btn-primary", () => {
        const picked = foot.querySelector('input[name="partner-recommendation"]:checked');
        if (!picked) return showMessage("Choose your own recommendation first.", true);
        if (!note.value.trim()) {
          note.setAttribute("aria-invalid", "true");
          note.focus();
          return showMessage("Please add a note explaining the override.", true);
        }
        sendDecision(s.id, { decision: "OVERRIDDEN", recommendation: picked.value, note: note.value });
      }),
      button("Back", "btn btn-outline", () => { overrideOpen = false; renderFoot(s); focusFoot(); })
    );
  }
  if (s.partner_decision) {
    actions.append(button("Cancel", "btn btn-text", () => { footMode = "view"; overrideOpen = false; renderFoot(s); focusFoot(); }));
  }
  foot.append(actions, message);
}

// Moves keyboard focus to the first control of the footer after it was redrawn.
function focusFoot() {
  const first = document.querySelector("#drawer-foot input, #drawer-foot textarea, #drawer-foot button");
  if (first) first.focus();
}

// Shows a message in the footer (red when it is an error).
function showMessage(text, isError) {
  const message = document.getElementById("decision-message");
  if (!message) return;
  message.className = isError ? "message is-error" : "message";
  message.textContent = text;
}

// Opens the drawer for one screening.
function openDrawer(id, openerId) {
  const s = screenings.find((x) => x.id === id);
  if (!s) return;
  if (id !== selectedId) {
    footMode = "view";
    overrideOpen = false;
  }
  selectedId = id;
  if (openerId) lastOpenerId = openerId;
  renderTable();
  renderDrawer(s);
  const box = document.getElementById("detail");
  const wasOpen = !box.hidden;
  box.hidden = false;
  applyDrawerMode();
  requestAnimationFrame(() => {
    box.classList.add("open");
    document.getElementById("backdrop").classList.add("open");
  });
  if (!wasOpen) document.getElementById("drawer-close").focus();
}

// Wide screens: the drawer sits beside the list, so the Decision column stays visible.
// Small screens: it covers the page like a dialog (backdrop, scroll lock, focus kept inside).
function applyDrawerMode() {
  const box = document.getElementById("detail");
  const backdrop = document.getElementById("backdrop");
  const open = selectedId !== null; // not box.hidden: that only changes after the closing animation
  const side = SIDE_BY_SIDE.matches;
  document.body.classList.toggle("drawer-side", open && side);
  document.body.classList.toggle("drawer-open", open && !side);
  backdrop.hidden = !open || side;
  box.setAttribute("aria-modal", String(!side));
  moveUnderline();
}

// Closes the drawer and returns focus to the row that opened it.
function closeDrawer() {
  const box = document.getElementById("detail");
  const backdrop = document.getElementById("backdrop");
  if (box.hidden) return;
  selectedId = null;
  box.classList.remove("open");
  backdrop.classList.remove("open");
  document.body.classList.remove("drawer-open", "drawer-side");
  moveUnderline();
  setTimeout(() => {
    box.hidden = true;
    backdrop.hidden = true;
  }, REDUCED_MOTION ? 0 : 260);
  renderTable();
  const again = lastOpenerId && document.querySelector(`.row-open[data-id="${CSS.escape(lastOpenerId)}"]`);
  if (again) again.focus();
}

// Keeps keyboard focus inside the open drawer (Tab and Shift+Tab wrap around).
function trapFocus(event) {
  const box = document.getElementById("detail");
  if (box.hidden || event.key !== "Tab" || !document.body.classList.contains("drawer-open")) return;
  const items = box.querySelectorAll("button, textarea, input, a[href]");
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

// Sends a decision (approve or override) to the server, then shows it.
async function sendDecision(id, payload) {
  showMessage("Saving…", false);
  try {
    const res = await fetch(`/api/screenings/${encodeURIComponent(id)}/decision`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(payload),
    });
    const json = await res.json();
    if (!res.ok) return showMessage(json.error || "The decision could not be saved.", true);
    footMode = "view";
    overrideOpen = false;
    await refreshDrawer(id, "Saved.");
  } catch (err) {
    showMessage("The decision could not be saved.", true);
  }
}

// Takes a decision back so the screening waits for a partner again.
async function reopenDecision(id) {
  showMessage("Reopening…", false);
  try {
    const res = await fetch(`/api/screenings/${encodeURIComponent(id)}/decision`, { method: "DELETE" });
    const json = await res.json();
    if (!res.ok) return showMessage(json.error || "The decision could not be reopened.", true);
    footMode = "view";
    overrideOpen = false;
    await refreshDrawer(id, "Reopened: this screening is waiting for a partner again.");
  } catch (err) {
    showMessage("The decision could not be reopened.", true);
  }
}

// Reloads the data, then redraws the list, stats, history and footer (the drawer keeps its scroll position).
async function refreshDrawer(id, text) {
  await loadScreenings(false);
  const s = screenings.find((x) => x.id === id);
  if (!s) return closeDrawer();
  renderHistory(s);
  renderFoot(s);
  showMessage(text, false);
  focusFoot();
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
SIDE_BY_SIDE.addEventListener("change", applyDrawerMode);
if (document.fonts) document.fonts.ready.then(moveUnderline);
moveUnderline();
loadScreenings(true);
