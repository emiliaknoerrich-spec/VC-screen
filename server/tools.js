// The three tools the model can use: their definitions (for the API) and their code.
const fs = require("fs");
const path = require("path");
const { parse } = require("csv-parse/sync");
const { tavily } = require("@tavily/core");

const PIPELINE_PATH = path.join(__dirname, "..", "data", "pipeline.csv");

// Tool definitions sent to the model.
const TOOL_DEFINITIONS = [
  {
    name: "lookup_pipeline",
    description:
      "Returns any earlier contact the fund has had with this startup or founder (status, date and note), and the list of portfolio companies with their sectors so you can check for conflicts. Use it once for every pitch.",
    input_schema: { type: "object", properties: {} },
  },
  {
    name: "search_web",
    description:
      "Searches the web for the startup, its founders or its competitors. Use short, specific queries. At most three searches per pitch.",
    input_schema: {
      type: "object",
      properties: { query: { type: "string", description: "A short, specific search query." } },
      required: ["query"],
    },
  },
  {
    name: "log_screening",
    description: "Records the screening in the fund's log. Call it exactly once per pitch, before your final memo.",
    input_schema: {
      type: "object",
      properties: {
        recommendation: { type: "string", enum: ["ADVANCE", "NEEDS_INFO", "PASS"] },
        thesis_fit: { type: "string", enum: ["STRONG", "PARTIAL", "NONE"] },
        priority: { type: "string", enum: ["HIGH", "NORMAL"] },
        red_flags: { type: "array", items: { type: "string" } },
        summary: { type: "string", description: "One or two sentences for the partner." },
      },
      required: ["recommendation", "thesis_fit", "priority", "red_flags", "summary"],
    },
  },
];

// Returns the part of an e-mail address after the @, in lower case.
function emailDomain(email) {
  const at = String(email || "").lastIndexOf("@");
  return at === -1 ? "" : email.slice(at + 1).trim().toLowerCase();
}

// Reads the pipeline and returns earlier contact with this startup or founder, plus the portfolio.
function lookupPipeline(startup, email) {
  const rows = parse(fs.readFileSync(PIPELINE_PATH), { columns: true, skip_empty_lines: true });
  const name = String(startup || "").trim().toLowerCase();
  const domain = emailDomain(email);
  const previous_contact = rows
    .filter((r) => r.name.trim().toLowerCase() === name || (domain && emailDomain(r.founder_email) === domain))
    .map((r) => ({ name: r.name, founder_email: r.founder_email, sector: r.sector, status: r.status, date: r.date, note: r.note }));
  const portfolio = rows.filter((r) => r.status === "PORTFOLIO").map((r) => ({ name: r.name, sector: r.sector }));
  return { previous_contact, portfolio };
}

// Runs one Tavily search and returns short results; never throws.
async function tavilySearch(query) {
  try {
    const client = tavily({ apiKey: process.env.TAVILY_API_KEY });
    const response = await client.search(query, { maxResults: 5 });
    const results = (response.results || []).map((r) => ({
      title: r.title,
      url: r.url,
      content: String(r.content || "").slice(0, 300),
    }));
    if (results.length === 0) return { untrusted_web_content: true, results: [], note: "nothing found" };
    return { untrusted_web_content: true, results };
  } catch (err) {
    console.error("Tavily search failed:", err.message);
    return { error: "search unavailable" };
  }
}

module.exports = { TOOL_DEFINITIONS, lookupPipeline, tavilySearch };
