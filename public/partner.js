// Partner page: lists screenings, shows one in detail, and saves the partner's decision.
let screenings = [];
let filter = "all";
let selectedId = null;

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

// Returns the screenings that match the current filter.
function visibleScreenings() {
  if (filter === "high") return screenings.filter((s) => s.priority === "HIGH");
  if (filter === "waiting") return screenings.filter((s) => !s.partner_decision);
  return screenings;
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
    tr.append(
      el("td", "nowrap", formatTime(s.time)),
      el("td", null, s.startup),
      el("td", "nowrap", s.recommendation),
      el("td", "nowrap", s.thesis_fit),
      el("td", "nowrap", s.priority),
      el("td", null, s.summary),
      el("td", "nowrap", s.partner_decision || "waiting"),
      el("td", "nowrap", Number(s.cost_eur || 0).toFixed(4))
    );
    tr.addEventListener("click", () => showDetail(s.id));
    tbody.append(tr);
  }
}

// Turns one trace entry into a single readable line.
function traceLine(entry) {
  if (entry.type === "model") {
    return `step ${entry.step}: model, stop_reason=${entry.stop_reason}, tools=[${(entry.tools || []).join(", ")}]`;
  }
  if (entry.type === "tool") {
    return `  tool ${entry.name} ${JSON.stringify(entry.input || {})} -> ${entry.result}`;
  }
  if (entry.type === "final") return `final: ${String(entry.text || "").replace(/\s+/g, " ")}`;
  return `${entry.type}: ${entry.note || ""}`;
}

// Shows pitch, memo, trace and the decision buttons for one screening.
function showDetail(id) {
  selectedId = id;
  renderTable();
  const s = screenings.find((x) => x.id === id);
  const box = document.getElementById("detail");
  box.hidden = false;
  box.replaceChildren();

  box.append(el("strong", null, `${s.startup} (${s.email})`));
  box.append(el("div", "meta",
    `${s.recommendation} / fit ${s.thesis_fit} / priority ${s.priority} / ${s.input_tokens} in, ${s.output_tokens} out tokens / ${s.searches} searches`));
  box.append(el("h2", null, "Red flags"));
  box.append(el("pre", null, (s.red_flags || []).map((f) => "- " + f).join("\n") || "None logged."));
  box.append(el("h2", null, "Pitch"));
  box.append(el("pre", null, s.pitch));
  box.append(el("h2", null, "Memo"));
  box.append(el("pre", null, s.memo));
  box.append(el("h2", null, "Trace"));
  box.append(el("pre", null, (s.trace || []).map(traceLine).join("\n")));

  box.append(el("h2", null, "Partner decision"));
  if (s.partner_decision) {
    box.append(el("p", null,
      `${s.partner_decision} on ${formatTime(s.partner_decided_at)}${s.partner_note ? ": " + s.partner_note : ""}`));
  }
  const note = el("textarea");
  note.placeholder = "Note (required for an override)";
  note.value = s.partner_note || "";
  const approve = el("button", null, "Approve recommendation");
  const override = el("button", "secondary", "Override");
  const message = el("span", "meta");
  approve.addEventListener("click", () => saveDecision(s.id, "APPROVED", note.value, message));
  override.addEventListener("click", () => saveDecision(s.id, "OVERRIDDEN", note.value, message));
  const actions = el("div", "actions");
  actions.append(approve, override, message);
  box.append(note, actions);
}

// Sends the decision to the server and refreshes the page data.
async function saveDecision(id, decision, note, message) {
  message.textContent = "Saving...";
  try {
    const res = await fetch(`/api/screenings/${encodeURIComponent(id)}/decision`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ decision, note }),
    });
    const json = await res.json();
    if (!res.ok) {
      message.textContent = json.error || "The decision could not be saved.";
      return;
    }
    await loadScreenings();
    showDetail(id);
  } catch (err) {
    message.textContent = "The decision could not be saved.";
  }
}

// Loads all screenings from the server.
async function loadScreenings() {
  const res = await fetch("/api/screenings");
  screenings = await res.json();
  renderTable();
}

// Wires up the filter buttons.
document.querySelectorAll(".filters button").forEach((button) => {
  button.addEventListener("click", () => {
    filter = button.dataset.filter;
    document.querySelectorAll(".filters button").forEach((b) => b.classList.toggle("active", b === button));
    renderTable();
  });
});

loadScreenings();
