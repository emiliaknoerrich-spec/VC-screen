// DealScreen web server: serves the pages and the JSON API.
require("dotenv").config({ quiet: true });
const path = require("path");
const express = require("express");
const config = require("./config");
const { screenWithLinkCheck } = require("./linkcheck");
const { readScreenings, saveDecision, clearDecision } = require("./store");

const app = express();
const PUBLIC_DIR = path.join(__dirname, "..", "public");

app.use(express.json({ limit: "200kb" }));
app.use(express.static(PUBLIC_DIR));

// Analyst page.
app.get("/", (req, res) => res.sendFile(path.join(PUBLIC_DIR, "index.html")));

// Screens one pitch with the agent and returns the saved record.
app.post("/api/screen", async (req, res) => {
  const startup = String(req.body?.startup || "").trim();
  const email = String(req.body?.email || "").trim();
  const pitch = String(req.body?.pitch || "").trim();
  if (!startup || !email || !pitch) {
    return res.status(400).json({ error: "Startup name, founder e-mail and pitch are required." });
  }
  try {
    const { record } = await screenWithLinkCheck({ startup, email, pitch });
    res.json(record);
  } catch (err) {
    console.error("Screening failed:", err.message);
    res.status(500).json({ error: "The screening could not be completed. Please try again." });
  }
});

// Cuts text to a maximum length for the live log.
function clip(text, max) {
  const s = String(text || "");
  return s.length > max ? s.slice(0, max - 1) + "…" : s;
}

// Returns the short arguments of a tool call for the live log.
function toolArgs(name, input) {
  if (name === "search_web") return `"${clip(input.query, 60)}"`;
  return "";
}

// Returns a one-line summary of a tool result for the live log.
function toolSummary(name, input, result) {
  if (result && result.error) return result.error;
  if (name === "lookup_pipeline") {
    const prior = result.previous_contact || [];
    const first = prior[0];
    const contact = prior.length
      ? `${prior.length} prior contact: ${first.status} ${first.date}`
      : "no prior contact";
    return `${contact} · ${(result.portfolio || []).length} portfolio`;
  }
  if (name === "search_web") {
    const n = (result.results || []).length;
    return n ? `${n} result${n === 1 ? "" : "s"}` : "nothing found";
  }
  if (name === "log_screening") return `logged ${input.recommendation} / ${input.thesis_fit}`;
  return "done";
}

// Screens one pitch like /api/screen, but sends server-sent events while the agent runs:
// "model" (a model call starts), "tool_start", "tool_done", then "final" (the same JSON as /api/screen) or "error".
app.post("/api/screen/stream", async (req, res) => {
  const startup = String(req.body?.startup || "").trim();
  const email = String(req.body?.email || "").trim();
  const pitch = String(req.body?.pitch || "").trim();
  if (!startup || !email || !pitch) {
    return res.status(400).json({ error: "Startup name, founder e-mail and pitch are required." });
  }

  res.writeHead(200, {
    "Content-Type": "text/event-stream; charset=utf-8",
    "Cache-Control": "no-cache, no-transform",
    Connection: "keep-alive",
    "X-Accel-Buffering": "no",
  });
  res.flushHeaders();

  let open = true;
  res.on("close", () => { open = false; });

  // Writes one event if the browser is still connected.
  function send(event, data) {
    if (open && !res.writableEnded) res.write(`event: ${event}\ndata: ${JSON.stringify(data)}\n\n`);
  }
  const ping = setInterval(() => open && res.write(": ping\n\n"), 15000);

  // Turns an agent step into a small event for the page.
  function onStep(step) {
    if (step.type === "model") send("model", { step: step.step });
    else if (step.type === "tool_start") send("tool_start", { name: step.name, args: toolArgs(step.name, step.input) });
    else if (step.type === "tool_done") {
      send("tool_done", {
        name: step.name,
        args: toolArgs(step.name, step.input),
        summary: toolSummary(step.name, step.input, step.result),
        ok: !step.result?.error,
      });
    }
  }

  try {
    const { record } = await screenWithLinkCheck({ startup, email, pitch }, { onStep });
    send("final", record);
  } catch (err) {
    console.error("Streamed screening failed:", err.message);
    send("error", { error: "The screening could not be completed. Please try again." });
  } finally {
    clearInterval(ping);
    if (!res.writableEnded) res.end();
  }
});

// Partner page.
app.get("/partner", (req, res) => res.sendFile(path.join(PUBLIC_DIR, "partner.html")));

// Returns every screening, newest first.
app.get("/api/screenings", (req, res) => {
  try {
    const list = readScreenings().sort((a, b) => b.time.localeCompare(a.time));
    res.json(list);
  } catch (err) {
    console.error("Could not read screenings:", err.message);
    res.status(500).json({ error: "The screenings log could not be read." });
  }
});

// Saves a partner's decision.
// APPROVED: the partner agrees with the agent (note optional).
// OVERRIDDEN: the partner picks a different recommendation and must explain why in the note.
// A screening that already has a decision can be changed: the old one stays in partner_history.
app.post("/api/screenings/:id/decision", async (req, res) => {
  const decision = req.body?.decision;
  const note = String(req.body?.note || "").trim();
  const recommendation = req.body?.recommendation;
  if (!["APPROVED", "OVERRIDDEN"].includes(decision)) {
    return res.status(400).json({ error: "Decision must be APPROVED or OVERRIDDEN." });
  }
  try {
    const current = readScreenings().find((r) => r.id === req.params.id);
    if (!current) return res.status(404).json({ error: "Screening not found." });
    if (decision === "OVERRIDDEN") {
      if (!["ADVANCE", "NEEDS_INFO", "PASS"].includes(recommendation)) {
        return res.status(400).json({ error: "Choose your own recommendation for the override." });
      }
      if (recommendation === current.recommendation) {
        return res.status(400).json({ error: "An override needs a recommendation different from the agent's. Use Approve instead." });
      }
      if (!note) return res.status(400).json({ error: "Please add a note explaining the override." });
    }
    const record = await saveDecision(req.params.id, decision, note, recommendation);
    res.json(record);
  } catch (err) {
    console.error("Could not save decision:", err.message);
    res.status(500).json({ error: "The decision could not be saved." });
  }
});

// Takes a decision back, so the screening is waiting for a partner again (the history keeps it).
app.delete("/api/screenings/:id/decision", async (req, res) => {
  try {
    const current = readScreenings().find((r) => r.id === req.params.id);
    if (!current) return res.status(404).json({ error: "Screening not found." });
    if (!current.partner_decision) return res.status(409).json({ error: "This screening is already waiting for a partner." });
    const record = await clearDecision(req.params.id);
    res.json(record);
  } catch (err) {
    console.error("Could not reopen decision:", err.message);
    res.status(500).json({ error: "The decision could not be reopened." });
  }
});

// Bound to localhost only: the partner page has no login yet.
app.listen(config.PORT, "127.0.0.1", () => {
  console.log(`DealScreen running at http://localhost:${config.PORT}`);
});
