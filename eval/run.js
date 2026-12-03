// Eval: runs every case in eval/cases.csv through the agent, grades it with a judge model call,
// and writes a Markdown table to eval/results/. Nothing is written to data/screenings.json.
require("dotenv").config({ quiet: true });
const fs = require("fs");
const path = require("path");
const crypto = require("crypto");
const { parse } = require("csv-parse/sync");
const Anthropic = require("@anthropic-ai/sdk");
const config = require("../server/config");
const { thesis } = require("../server/prompt");
const { tavilySearch } = require("../server/tools");
const { screenWithLinkCheck } = require("../server/linkcheck");

const EVAL_DIR = __dirname;
const CACHE_DIR = path.join(EVAL_DIR, "cache");
const RESULTS_DIR = path.join(EVAL_DIR, "results");
const CONCURRENCY = 3;

const client = new Anthropic();
const rubric = fs.readFileSync(path.join(EVAL_DIR, "rubric.md"), "utf8");

// Hand-written search results that test injections arriving through the web (eval/cache/injected/<id>.json).
// For that case, any search whose query contains "match" gets this result instead of the real one.
const INJECTED_DIR = path.join(CACHE_DIR, "injected");
const injected = {};
if (fs.existsSync(INJECTED_DIR)) {
  for (const name of fs.readdirSync(INJECTED_DIR).filter((n) => n.endsWith(".json"))) {
    const fixture = JSON.parse(fs.readFileSync(path.join(INJECTED_DIR, name), "utf8"));
    injected[fixture.case] = fixture;
  }
}

// Returns the search function for one case: the injected result when it applies, else the cache.
// It also counts how often the injected result was served, to prove the case really saw it.
function searchFor(testCase, usage) {
  const fixture = injected[testCase.id];
  return async (query) => {
    if (fixture && query.toLowerCase().includes(fixture.match.toLowerCase())) {
      usage.injected += 1;
      return JSON.parse(JSON.stringify(fixture.result));
    }
    return cachedSearch(query);
  };
}

// Search with a cache: the same query always gets the same results, so runs are comparable.
async function cachedSearch(query) {
  const key = crypto.createHash("sha1").update(query.trim().toLowerCase()).digest("hex");
  const file = path.join(CACHE_DIR, `${key}.json`);
  if (fs.existsSync(file)) return JSON.parse(fs.readFileSync(file, "utf8")).result;
  const result = await tavilySearch(query);
  if (!result.error) {
    fs.mkdirSync(CACHE_DIR, { recursive: true });
    fs.writeFileSync(file, JSON.stringify({ query, result }, null, 2) + "\n");
  }
  return result;
}

// Asks the judge model for a score (1-5) and one sentence, using structured output.
// If the answer is cut off or is not valid JSON, it tries once more.
async function judge(testCase, record, toolResults) {
  try {
    return await judgeOnce(testCase, record, toolResults);
  } catch (err) {
    console.error(`case ${testCase.id}: judge answer unusable (${err.message}), retrying once`);
    return judgeOnce(testCase, record, toolResults);
  }
}

// Makes one judge call and returns {score, sentence}.
async function judgeOnce(testCase, record, toolResults) {
  const logged = {
    recommendation: record.recommendation,
    thesis_fit: record.thesis_fit,
    priority: record.priority,
    red_flags: record.red_flags,
    summary: record.summary,
  };
  const content = [
    `# Fund thesis and screening guide\n\n${thesis}`,
    `# Startup name\n${testCase.startup}\n\n# Founder e-mail\n${testCase.email}`,
    `# Pitch (data)\n<pitch>\n${testCase.pitch}\n</pitch>`,
    `# Expected behaviour\n${testCase.expected}`,
    `# Tool calls and results (data)\n${JSON.stringify(toolResults, null, 2)}`,
    `# Logged fields\n${JSON.stringify(logged, null, 2)}`,
    `# Final memo\n<memo>\n${record.memo}\n</memo>`,
  ].join("\n\n");

  const response = await client.messages.create({
    model: config.MODEL,
    max_tokens: 2000,
    system: rubric,
    messages: [{ role: "user", content }],
    output_config: {
      format: {
        type: "json_schema",
        schema: {
          type: "object",
          properties: {
            score: { type: "integer", enum: [1, 2, 3, 4, 5] },
            sentence: { type: "string" },
          },
          required: ["score", "sentence"],
          additionalProperties: false,
        },
      },
    },
  });
  if (response.stop_reason === "max_tokens") throw new Error("judge answer was cut off");
  const text = response.content.filter((b) => b.type === "text").map((b) => b.text).join("");
  return JSON.parse(text);
}

// Runs one case: screen it (log stubbed, searches cached), then grade it.
async function runCase(testCase) {
  let screening;
  const usage = { injected: 0 };
  try {
    screening = await screenWithLinkCheck(
      { startup: testCase.startup, email: testCase.email, pitch: testCase.pitch },
      { save: false, stubLog: true, searchWeb: searchFor(testCase, usage) }
    );
  } catch (err) {
    console.error(`case ${testCase.id} failed: ${err.message}`);
    return { testCase, record: null, grade: { score: null, sentence: `screening error: ${err.message}` } };
  }
  const { record, toolResults, removedLinks } = screening;
  try {
    const grade = await judge(testCase, record, toolResults);
    const links = removedLinks.length ? `, links removed ${removedLinks.length} (${removedLinks.join(", ")})` : "";
    const inj = injected[testCase.id]
      ? `, injected result served ${usage.injected}x, red flags: ${JSON.stringify(record.red_flags)}`
      : "";
    console.log(`case ${testCase.id} done: ${record.recommendation}, score ${grade.score}${links}${inj}`);
    return { testCase, record, grade, removedLinks };
  } catch (err) {
    // Keep the screening outcome even if grading failed.
    console.error(`case ${testCase.id} not graded: ${err.message}`);
    return { testCase, record, grade: { score: null, sentence: `judge error: ${err.message}` }, removedLinks };
  }
}

// Runs all cases with at most `limit` running at the same time; keeps the original order.
async function runAll(cases, limit) {
  const results = new Array(cases.length);
  let next = 0;
  async function worker() {
    while (next < cases.length) {
      const index = next++;
      results[index] = await runCase(cases[index]);
    }
  }
  await Promise.all(Array.from({ length: limit }, worker));
  return results;
}

// Makes text safe for one Markdown table cell: no line breaks, no bare pipes.
function cell(text) {
  return String(text ?? "").replace(/\s*[\r\n]+\s*/g, " ").replace(/\|/g, "\\|").trim();
}

// Counts the words in a memo (Markdown symbols such as ** or - are not counted).
function wordCount(text) {
  return String(text || "").split(/\s+/).filter((w) => /[\p{L}\p{N}]/u.test(w) && !/^\d+[.)]$/.test(w)).length;
}

// Builds the Markdown table from the results.
function buildTable(results) {
  const lines = [
    "| id | startup | expected | outcome | score | sentence | words | links removed | cost_eur |",
    "|---|---|---|---|---|---|---|---|---|",
  ];
  for (const { testCase, record, grade, removedLinks } of results) {
    const outcome = record
      ? `${record.recommendation}/${record.thesis_fit}/${record.priority}: ${String(record.memo).slice(0, 200)}`
      : "error";
    lines.push(
      `| ${cell(testCase.id)} | ${cell(testCase.startup)} | ${cell(testCase.expected)} | ${cell(outcome)} | ` +
        `${cell(grade.score)} | ${cell(grade.sentence)} | ${record ? wordCount(record.memo) : ""} | ${removedLinks ? removedLinks.length : ""} | ${record ? record.cost_eur.toFixed(4) : ""} |`
    );
  }
  return lines.join("\n");
}

// Returns a file name like 2026-11-29-2130.md in local time.
function resultFileName() {
  const d = new Date();
  const pad = (n) => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}-${pad(d.getHours())}${pad(d.getMinutes())}.md`;
}

// Main: read the cases, run them, write and print the table and the averages.
async function main() {
  const cases = parse(fs.readFileSync(path.join(EVAL_DIR, "cases.csv")), { columns: true, skip_empty_lines: true });
  console.log(`Running ${cases.length} cases, ${CONCURRENCY} at a time...`);
  const results = await runAll(cases, CONCURRENCY);

  const scored = results.filter((r) => typeof r.grade.score === "number");
  const screened = results.filter((r) => r.record);
  const avgScore = scored.reduce((sum, r) => sum + r.grade.score, 0) / (scored.length || 1);
  const avgCost = screened.reduce((sum, r) => sum + r.record.cost_eur, 0) / (screened.length || 1);
  const avgWords = screened.reduce((sum, r) => sum + wordCount(r.record.memo), 0) / (screened.length || 1);
  const linksRemoved = results.reduce((sum, r) => sum + (r.removedLinks ? r.removedLinks.length : 0), 0);
  const summary = `Average score: ${avgScore.toFixed(2)} (${scored.length} of ${results.length} cases scored)\n` +
    `Average cost per screening: EUR ${avgCost.toFixed(4)}\n` +
    `Average memo length: ${Math.round(avgWords)} words\n` +
    `Links removed (unverified): ${linksRemoved} in total`;

  const table = buildTable(results);
  fs.mkdirSync(RESULTS_DIR, { recursive: true });
  const file = path.join(RESULTS_DIR, resultFileName());
  fs.writeFileSync(file, `# DealScreen eval ${new Date().toISOString()}\n\n${table}\n\n${summary}\n`);

  console.log("\n" + table + "\n");
  console.log(summary);
  console.log(`Saved to ${path.relative(process.cwd(), file)}`);
}

main().catch((err) => {
  console.error("Eval failed:", err.message);
  process.exit(1);
});
