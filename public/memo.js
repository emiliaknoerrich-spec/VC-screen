// Shared by both pages: turns a memo written in simple Markdown into safe HTML,
// draws the agent trace as a timeline, and holds small helpers (count-up numbers, agent status).

const REDUCED_MOTION = window.matchMedia("(prefers-reduced-motion: reduce)").matches;

// Escapes text so it can be placed safely inside HTML.
function escapeHtml(text) {
  return String(text)
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

// Formats one line of already-escaped text: **bold**, [text](url) and bare http(s) links.
function formatInline(escaped) {
  const link = (href, label) =>
    `<a class="ext" href="${href}" target="_blank" rel="noopener noreferrer">${label}<span class="visually-hidden"> (opens in a new tab)</span></a>`;
  return escaped
    .replace(/\*\*(.+?)\*\*/g, "<strong>$1</strong>")
    .replace(/\[([^\]]+)\]\((https?:\/\/[^\s)]+)\)/g, (m, label, href) => link(href, label))
    .replace(/(^|[\s(])(https?:\/\/[^\s<)]+?)([.,;:]?)(?=$|[\s<)])/g, (m, before, href, end) => before + link(href, href) + end);
}

// Returns the CSS class for a memo section, based on its heading.
function sectionClass(headingText) {
  const h = headingText.trim().toLowerCase();
  if (h.startsWith("red flags")) return "flags";
  if (h.startsWith("questions")) return "questions";
  return "";
}

// Turns the memo into HTML. All text is escaped first, so a pitch cannot inject HTML.
// Each heading starts a numbered section ("01 SNAPSHOT"); red flags get an amber border,
// founder questions become a numbered list. Each section gets --i for its fade-in delay.
function renderMemo(markdown) {
  const lines = escapeHtml(markdown).split("\n");
  let html = "";
  let list = null; // "ul" or "ol" while inside a list
  let section = ""; // class of the current section
  let count = 0; // number of sections so far

  // Closes an open list.
  function closeList() {
    if (list) html += `</${list}>`;
    list = null;
  }

  // Starts a new numbered section with a heading.
  function startSection(headingText) {
    closeList();
    if (count > 0) html += "</section>";
    section = sectionClass(headingText);
    const n = String(count + 1).padStart(2, "0");
    html += `<section class="memo-section ${section}" style="--i:${count}"><h2><span class="n">${n}</span><span class="t">${headingText}</span></h2>`;
    count += 1;
  }

  // Opens a list of the right kind (founder questions are always numbered).
  function openList(kind) {
    if (count === 0) startSection("Memo");
    const wanted = section === "questions" ? "ol" : kind;
    if (list !== wanted) {
      closeList();
      html += `<${wanted}>`;
      list = wanted;
    }
  }

  for (const raw of lines) {
    const line = raw.trim();
    let match;
    if (!line) {
      closeList();
    } else if ((match = line.match(/^#{1,6}\s+(.*)$/))) {
      startSection(match[1].replace(/\*\*/g, ""));
    } else if ((match = line.match(/^\*\*([^*]+)\*\*:?$/))) {
      startSection(match[1]); // a line that is only bold text is a heading
    } else if ((match = line.match(/^[-*]\s+(.*)$/))) {
      openList("ul");
      html += `<li>${formatInline(match[1])}</li>`;
    } else if ((match = line.match(/^\d+[.)]\s+(.*)$/))) {
      openList("ol");
      html += `<li>${formatInline(match[1])}</li>`;
    } else {
      if (count === 0) startSection("Memo");
      closeList();
      html += `<p>${formatInline(line)}</p>`;
    }
  }
  closeList();
  if (count > 0) html += "</section>";
  return html;
}

// Builds the trace as an <ol class="timeline"> (text only, never parsed as HTML).
function renderTrace(trace) {
  const ol = document.createElement("ol");
  ol.className = "timeline";
  for (const entry of trace || []) {
    const li = document.createElement("li");
    li.className = entry.type;
    const title = document.createElement("div");
    title.className = "t-title";
    const meta = document.createElement("div");
    meta.className = "t-meta";
    if (entry.type === "model") {
      title.textContent = `model · step ${entry.step}`;
      const tools = (entry.tools || []).length ? entry.tools.join(", ") : "no tools";
      meta.textContent = `${entry.stop_reason} → ${tools}`;
    } else if (entry.type === "tool") {
      title.textContent = entry.name;
      meta.textContent = `in  ${JSON.stringify(entry.input || {})}\nout ${entry.result}`;
    } else if (entry.type === "final") {
      title.textContent = "final answer";
      meta.textContent = String(entry.text || "").replace(/\s+/g, " ");
    } else {
      title.textContent = entry.type;
      meta.textContent = entry.note || "";
    }
    li.append(title, meta);
    ol.append(li);
  }
  return ol;
}

// ---------- Small page helpers ----------

// Formats a stat value for display.
function formatStat(value, format) {
  if (format === "eur") return `EUR ${value.toFixed(3)}`;
  if (format === "pct") return `${Math.round(value)}%`;
  return String(Math.round(value));
}

// Counts a number up from 0 to its value (or shows it at once when motion is reduced).
function countUp(el, value) {
  const format = el.dataset.format;
  if (REDUCED_MOTION || !value) {
    el.textContent = formatStat(value, format);
    return;
  }
  const start = performance.now();
  const duration = 800;
  function frame(now) {
    const t = Math.min(1, (now - start) / duration);
    const eased = 1 - Math.pow(1 - t, 3);
    el.textContent = formatStat(value * eased, format);
    if (t < 1) requestAnimationFrame(frame);
  }
  requestAnimationFrame(frame);
}

// Shows whether the backend answers ("Agent online") or not.
function setAgentStatus(online) {
  const box = document.getElementById("agent-status");
  box.classList.toggle("online", online);
  document.getElementById("agent-status-text").textContent = online ? "Agent online" : "Agent offline";
}
