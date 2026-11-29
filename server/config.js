// Settings shared by the server, the agent and the eval.

module.exports = {
  PORT: 3000,
  MODEL: "claude-sonnet-5-5",
  MAX_TOKENS: 2000,
  MAX_STEPS: 8, // model calls per pitch
  MAX_SEARCHES: 3, // search_web calls per pitch

  // Prices in EUR.
  PRICE_INPUT_PER_MTOK: 1.72, // EUR per million input tokens
  PRICE_OUTPUT_PER_MTOK: 8.6, // EUR per million output tokens
  PRICE_PER_SEARCH: 0.007, // EUR per Tavily search
};
