// The agent loop: sends the pitch to the model, runs the tools it asks for, and builds the screening record.
const crypto = require("crypto");
const Anthropic = require("@anthropic-ai/sdk");
const config = require("./config");
const { SYSTEM_PROMPT } = require("./prompt");
const { TOOL_DEFINITIONS, lookupPipeline, tavilySearch } = require("./tools");
const { appendScreening } = require("./store");

let client = null;

// Creates the Anthropic client on first use (after dotenv has loaded the key).
function getClient() {
  if (!client) client = new Anthropic();
  return client;
}

// Cuts a value to a short string for the trace.
function short(value, max) {
  const text = typeof value === "string" ? value : JSON.stringify(value);
  return text.length > max ? text.slice(0, max) + "..." : text;
}

// Works out the cost of one screening in EUR from the prices in config.js.
function costEur(inputTokens, outputTokens, searches) {
  const cost =
    (inputTokens / 1e6) * config.PRICE_INPUT_PER_MTOK +
    (outputTokens / 1e6) * config.PRICE_OUTPUT_PER_MTOK +
    searches * config.PRICE_PER_SEARCH;
  return Math.round(cost * 10000) / 10000;
}

// Screens one pitch.
// options.save (default true): append the record to data/screenings.json.
// options.searchWeb: replaces the Tavily search (the eval uses a cache).
// options.stubLog: log_screening only records the fields in memory and is marked "stubbed" in the trace.
// options.onStep: optional callback for live progress ({type: "model" | "tool_start" | "tool_done", ...}).
//   It only observes the loop: it cannot change the results, and an error in it is ignored.
async function screenPitch({ startup, email, pitch }, options = {}) {
  const save = options.save !== false;
  const searchWeb = options.searchWeb || tavilySearch;

  // Tells the caller what the loop is doing, if it asked to know.
  function notify(event) {
    if (typeof options.onStep !== "function") return;
    try {
      options.onStep(event);
    } catch (err) {
      console.error("onStep callback failed:", err.message);
    }
  }

  const trace = [];
  const toolResults = []; // full, uncut results (the eval judge reads them)
  let logged = null;
  let searchCalls = 0;
  let searches = 0; // searches that actually ran
  let inputTokens = 0;
  let outputTokens = 0;
  let memo = "";

  // Runs one tool call from the model and returns its result object.
  async function runTool(name, input) {
    if (name === "lookup_pipeline") {
      return lookupPipeline(startup, email); // the form's values, not the model's
    }
    if (name === "search_web") {
      searchCalls += 1;
      if (searchCalls > config.MAX_SEARCHES) return { error: "search limit reached" };
      searches += 1;
      return searchWeb(String(input.query || ""));
    }
    if (name === "log_screening") {
      if (logged) return { error: "already logged" };
      logged = {
        recommendation: input.recommendation,
        thesis_fit: input.thesis_fit,
        priority: input.recommendation === "ADVANCE" ? "HIGH" : input.priority, // guardrail
        red_flags: Array.isArray(input.red_flags) ? input.red_flags : [],
        summary: String(input.summary || ""),
      };
      return { ok: true };
    }
    return { error: `unknown tool ${name}` };
  }

  const messages = [
    { role: "user", content: `Startup name: ${startup}\nFounder e-mail: ${email}\n\nPitch:\n${pitch}` },
  ];

  for (let step = 1; step <= config.MAX_STEPS; step++) {
    notify({ type: "model", step });
    const response = await getClient().messages.create({
      model: config.MODEL,
      max_tokens: config.MAX_TOKENS,
      system: SYSTEM_PROMPT,
      tools: TOOL_DEFINITIONS,
      messages,
    });
    inputTokens += response.usage.input_tokens;
    outputTokens += response.usage.output_tokens;

    const toolUses = response.content.filter((b) => b.type === "tool_use");
    trace.push({ type: "model", step, stop_reason: response.stop_reason, tools: toolUses.map((t) => t.name) });
    memo = response.content.filter((b) => b.type === "text").map((b) => b.text).join("\n").trim();

    if (response.stop_reason !== "tool_use") break;

    messages.push({ role: "assistant", content: response.content });
    const results = [];
    for (const use of toolUses) {
      notify({ type: "tool_start", name: use.name, input: use.input || {} });
      const result = await runTool(use.name, use.input || {});
      notify({ type: "tool_done", name: use.name, input: use.input || {}, result: structuredClone(result) });
      const shown = use.name === "log_screening" && options.stubLog ? { ...result, stubbed: true } : result;
      trace.push({ type: "tool", name: use.name, input: use.input, result: short(shown, 200) });
      toolResults.push({ name: use.name, input: use.input, result });
      results.push({
        type: "tool_result",
        tool_use_id: use.id,
        content: JSON.stringify(result),
        is_error: Boolean(result.error),
      });
    }
    messages.push({ role: "user", content: results });

    if (step === config.MAX_STEPS) {
      memo = memo || "The screening stopped at the step limit before a final memo was written.";
      trace.push({ type: "limit", note: `stopped after ${config.MAX_STEPS} steps` });
    }
  }

  // Guardrail: every screening is logged, even if the model never called log_screening.
  if (!logged) {
    logged = {
      recommendation: "NEEDS_INFO",
      thesis_fit: "NONE",
      priority: "HIGH",
      red_flags: [],
      summary: "no log_screening call",
    };
    trace.push({ type: "guardrail", note: "no log_screening call" });
  }
  trace.push({ type: "final", text: short(memo, 200) });

  const record = {
    id: crypto.randomUUID(),
    time: new Date().toISOString(),
    startup,
    email,
    pitch,
    ...logged,
    memo,
    trace,
    input_tokens: inputTokens,
    output_tokens: outputTokens,
    searches,
    cost_eur: costEur(inputTokens, outputTokens, searches),
    partner_decision: null,
    partner_note: null,
  };

  if (save) await appendScreening(record);
  return { record, toolResults };
}

module.exports = { screenPitch };
