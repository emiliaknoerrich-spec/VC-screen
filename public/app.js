// Analyst page: sends the pitch to the server and shows the badge and memo.

const LABELS = { ADVANCE: "ADVANCE", NEEDS_INFO: "NEEDS INFO", PASS: "PASS" };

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
  return escaped
    .replace(/\*\*(.+?)\*\*/g, "<strong>$1</strong>")
    .replace(/\[([^\]]+)\]\((https?:\/\/[^\s)]+)\)/g, '<a href="$2" target="_blank" rel="noopener noreferrer">$1</a>')
    .replace(/(^|[\s(])(https?:\/\/[^\s<)]+)/g, '$1<a href="$2" target="_blank" rel="noopener noreferrer">$2</a>');
}

// Turns the memo (simple Markdown) into HTML. All text is escaped first, so the pitch cannot inject HTML.
function renderMemo(markdown) {
  const lines = escapeHtml(markdown).split("\n");
  let html = "";
  let list = null; // "ul" or "ol" while inside a list

  // Closes an open list.
  function closeList() {
    if (list) html += `</${list}>`;
    list = null;
  }

  for (const raw of lines) {
    const line = raw.trim();
    let match;
    if (!line) {
      closeList();
    } else if ((match = line.match(/^#{1,6}\s+(.*)$/))) {
      closeList();
      html += `<h2>${formatInline(match[1])}</h2>`;
    } else if ((match = line.match(/^\*\*([^*]+)\*\*:?$/))) {
      closeList(); // a line that is only bold text is a heading
      html += `<h2>${formatInline(match[1])}</h2>`;
    } else if ((match = line.match(/^[-*]\s+(.*)$/))) {
      if (list !== "ul") { closeList(); html += "<ul>"; list = "ul"; }
      html += `<li>${formatInline(match[1])}</li>`;
    } else if ((match = line.match(/^\d+[.)]\s+(.*)$/))) {
      if (list !== "ol") { closeList(); html += "<ol>"; list = "ol"; }
      html += `<li>${formatInline(match[1])}</li>`;
    } else {
      closeList();
      html += `<p>${formatInline(line)}</p>`;
    }
  }
  closeList();
  return html;
}

// Shows a screening record: badge, fit and priority, and the memo.
function showResult(record) {
  const badge = document.getElementById("badge");
  badge.className = "badge " + record.recommendation;
  badge.textContent = LABELS[record.recommendation] || record.recommendation;
  document.getElementById("meta").textContent =
    `Thesis fit ${record.thesis_fit} · Priority ${record.priority}`;
  document.getElementById("memo").innerHTML = renderMemo(record.memo || "No memo was written.");
  document.getElementById("result").hidden = false;
}

// Sends the form to POST /api/screen and handles the waiting state.
async function onSubmit(event) {
  event.preventDefault();
  const form = event.target;
  const button = document.getElementById("screen-button");
  const status = document.getElementById("status");
  const error = document.getElementById("error");

  button.disabled = true;
  status.textContent = "Screening...";
  error.hidden = true;
  document.getElementById("result").hidden = true;

  try {
    const res = await fetch("/api/screen", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(Object.fromEntries(new FormData(form))),
    });
    const json = await res.json();
    if (!res.ok) throw new Error(json.error || "The screening could not be completed.");
    showResult(json);
  } catch (err) {
    error.textContent = err.message || "The screening could not be completed. Please try again.";
    error.hidden = false;
  } finally {
    button.disabled = false;
    status.textContent = "";
  }
}

document.getElementById("screen-form").addEventListener("submit", onSubmit);
