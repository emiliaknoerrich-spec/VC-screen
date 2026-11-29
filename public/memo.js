// Shared by both pages: turns a memo written in simple Markdown into safe HTML.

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
  const link = (href, label) => `<a class="ext" href="${href}" target="_blank" rel="noopener noreferrer">${label}<span class="visually-hidden"> (opens in a new tab)</span></a>`;
  return escaped
    .replace(/\*\*(.+?)\*\*/g, "<strong>$1</strong>")
    .replace(/\[([^\]]+)\]\((https?:\/\/[^\s)]+)\)/g, (m, label, href) => link(href, label))
    .replace(/(^|[\s(])(https?:\/\/[^\s<)]+?)([.,;:]?)(?=$|[\s<)])/g, (m, before, href, end) => before + link(href, href) + end);
}

// Returns the CSS class for a memo section, based on its heading.
function sectionClass(heading) {
  const h = heading.replace(/<[^>]+>/g, "").trim().toLowerCase();
  if (h.startsWith("red flags")) return "flags";
  if (h.startsWith("questions")) return "questions";
  return "";
}

// Turns the memo into HTML. All text is escaped first, so a pitch cannot inject HTML.
// Each heading starts a section; "Red flags" gets a warning panel and the questions become a numbered list.
function renderMemo(markdown) {
  const lines = escapeHtml(markdown).split("\n");
  let html = "";
  let list = null; // "ul" or "ol" while inside a list
  let section = ""; // class of the current section
  let inSection = false;

  // Closes an open list.
  function closeList() {
    if (list) html += `</${list}>`;
    list = null;
  }

  // Starts a new section with a heading.
  function startSection(headingHtml) {
    closeList();
    if (inSection) html += "</section>";
    section = sectionClass(headingHtml);
    html += `<section class="memo-section ${section}"><h2>${headingHtml}</h2>`;
    inSection = true;
  }

  // Opens a list of the right kind (questions are always numbered).
  function openList(kind) {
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
      startSection(formatInline(match[1].replace(/\*\*/g, "")));
    } else if ((match = line.match(/^\*\*([^*]+)\*\*:?$/))) {
      startSection(formatInline(match[1])); // a line that is only bold text is a heading
    } else if ((match = line.match(/^[-*]\s+(.*)$/))) {
      openList("ul");
      html += `<li>${formatInline(match[1])}</li>`;
    } else if ((match = line.match(/^\d+[.)]\s+(.*)$/))) {
      openList("ol");
      html += `<li>${formatInline(match[1])}</li>`;
    } else {
      closeList();
      html += `<p>${formatInline(line)}</p>`;
    }
  }
  closeList();
  if (inSection) html += "</section>";
  return html;
}
