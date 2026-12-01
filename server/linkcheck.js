// Link guardrail: after the agent finishes, every URL in the memo must come from this pitch's
// search_web results. Any other URL is removed from the memo, noted in the trace, and flagged.
const { screenPitch } = require("./agent");
const { appendScreening } = require("./store");

const RED_FLAG = "Memo contained an unverified source (removed automatically)";
const REMOVED_MARK = "[unverified link removed]";

// Makes two URLs comparable: no http/https, no "www.", lower-case host, no trailing slashes.
function normaliseUrl(url) {
  let s = String(url || "").trim().replace(/^https?:\/\//i, "").replace(/^www\./i, "");
  const slash = s.indexOf("/");
  const host = (slash === -1 ? s : s.slice(0, slash)).toLowerCase();
  const rest = slash === -1 ? "" : s.slice(slash);
  return (host + rest).replace(/\/+$/, "");
}

// Collects the normalised URLs of every search_web result for this pitch.
function searchUrls(toolResults) {
  const urls = new Set();
  for (const call of toolResults || []) {
    if (call.name !== "search_web") continue;
    for (const r of (call.result && call.result.results) || []) {
      if (r.url) urls.add(normaliseUrl(r.url));
    }
  }
  return urls;
}

// Removes URLs that no search result returned. Returns the new memo and the removed URLs.
// Markdown links [label](url) keep their label; bare URLs are replaced by a short marker.
function removeUnverifiedLinks(memo, allowed) {
  const removed = [];
  const isAllowed = (url) => allowed.has(normaliseUrl(url));

  // 1. Markdown links: [label](url)
  let text = String(memo || "").replace(/\[([^\]]+)\]\((https?:\/\/[^\s)]+)\)/g, (match, label, url) => {
    if (isAllowed(url)) return match;
    removed.push(url);
    return `${label} ${REMOVED_MARK}`;
  });

  // 2. Bare URLs (a trailing . , ; : or ) is punctuation, not part of the URL)
  text = text.replace(/https?:\/\/[^\s<>()\[\]"']+/g, (match) => {
    const url = match.replace(/[.,;:]+$/, "");
    const tail = match.slice(url.length);
    if (isAllowed(url)) return match;
    removed.push(url);
    return REMOVED_MARK + tail;
  });

  return { memo: text, removed };
}

// Applies the guardrail to a finished record (changes it in place) and returns the removed URLs.
function applyLinkCheck(record, toolResults) {
  const { memo, removed } = removeUnverifiedLinks(record.memo, searchUrls(toolResults));
  if (removed.length === 0) return removed;
  record.memo = memo;
  for (const url of removed) {
    record.trace.push({ type: "guardrail", note: `unverified link removed: ${url}` });
  }
  record.red_flags = [...(record.red_flags || []), RED_FLAG];
  return removed;
}

// Runs the agent unchanged (without saving), applies the link check, then saves the checked record.
// Takes the same options as screenPitch (save, searchWeb, stubLog, onStep).
async function screenWithLinkCheck(input, options = {}) {
  const { record, toolResults } = await screenPitch(input, { ...options, save: false });
  const removedLinks = applyLinkCheck(record, toolResults);
  if (options.save !== false) await appendScreening(record);
  return { record, toolResults, removedLinks };
}

module.exports = { screenWithLinkCheck, applyLinkCheck, removeUnverifiedLinks, normaliseUrl, RED_FLAG };
