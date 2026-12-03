// Reads and writes data/screenings.json, the log of every memo.
const fs = require("fs");
const path = require("path");

const SCREENINGS_PATH = path.join(__dirname, "..", "data", "screenings.json");

// All writes wait for the previous one, so two requests never overwrite each other.
let writeQueue = Promise.resolve();

// Returns every screening as an array (empty if the file does not exist yet).
function readScreenings() {
  if (!fs.existsSync(SCREENINGS_PATH)) return [];
  const text = fs.readFileSync(SCREENINGS_PATH, "utf8").trim();
  return text ? JSON.parse(text) : [];
}

// Saves the whole array back to the file.
function writeScreenings(list) {
  fs.writeFileSync(SCREENINGS_PATH, JSON.stringify(list, null, 2) + "\n");
}

// Runs a change to the file after all earlier changes have finished.
function queued(change) {
  const next = writeQueue.then(change);
  writeQueue = next.catch(() => {});
  return next;
}

// Appends one screening record.
function appendScreening(record) {
  return queued(() => {
    const list = readScreenings();
    list.push(record);
    writeScreenings(list);
    return record;
  });
}

// Adds one entry to a record's decision history (older records may not have one yet).
function addHistory(record, entry) {
  if (!Array.isArray(record.partner_history)) record.partner_history = [];
  record.partner_history.push({ ...entry, at: new Date().toISOString() });
}

// Saves a partner's decision on one screening; returns the updated record or null if not found.
// decision is APPROVED or OVERRIDDEN; recommendation is the partner's own call for an override.
function saveDecision(id, decision, note, recommendation) {
  return queued(() => {
    const list = readScreenings();
    const record = list.find((r) => r.id === id);
    if (!record) return null;
    record.partner_decision = decision;
    record.partner_recommendation = decision === "OVERRIDDEN" ? recommendation : null;
    record.partner_note = note || null;
    record.partner_decided_at = new Date().toISOString();
    addHistory(record, { action: decision, recommendation: record.partner_recommendation, note: record.partner_note });
    writeScreenings(list);
    return record;
  });
}

// Takes a decision back: the screening is waiting for a partner again. The history keeps the old decision.
function clearDecision(id) {
  return queued(() => {
    const list = readScreenings();
    const record = list.find((r) => r.id === id);
    if (!record) return null;
    addHistory(record, { action: "REOPENED", recommendation: null, note: null });
    record.partner_decision = null;
    record.partner_recommendation = null;
    record.partner_note = null;
    record.partner_decided_at = null;
    writeScreenings(list);
    return record;
  });
}

module.exports = { readScreenings, appendScreening, saveDecision, clearDecision };
