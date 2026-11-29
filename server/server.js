// DealScreen web server: serves the pages and the JSON API.
require("dotenv").config({ quiet: true });
const path = require("path");
const express = require("express");
const config = require("./config");
const { screenPitch } = require("./agent");
const { readScreenings, saveDecision } = require("./store");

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
    const { record } = await screenPitch({ startup, email, pitch });
    res.json(record);
  } catch (err) {
    console.error("Screening failed:", err.message);
    res.status(500).json({ error: "The screening could not be completed. Please try again." });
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

// Saves a partner's decision: APPROVED or OVERRIDDEN, with an optional note.
app.post("/api/screenings/:id/decision", async (req, res) => {
  const decision = req.body?.decision;
  const note = String(req.body?.note || "").trim();
  if (!["APPROVED", "OVERRIDDEN"].includes(decision)) {
    return res.status(400).json({ error: "Decision must be APPROVED or OVERRIDDEN." });
  }
  if (decision === "OVERRIDDEN" && !note) {
    return res.status(400).json({ error: "Please add a note explaining the override." });
  }
  try {
    const record = await saveDecision(req.params.id, decision, note);
    if (!record) return res.status(404).json({ error: "Screening not found." });
    res.json(record);
  } catch (err) {
    console.error("Could not save decision:", err.message);
    res.status(500).json({ error: "The decision could not be saved." });
  }
});

// Bound to localhost only: the partner page has no login yet.
app.listen(config.PORT, "127.0.0.1", () => {
  console.log(`DealScreen running at http://localhost:${config.PORT}`);
});
