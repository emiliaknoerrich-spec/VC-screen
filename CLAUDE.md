# CLAUDE.md: DealScreen, the first-pass screening assistant of Faro Ventures

## Project
Faro Ventures is a (fictional) pre-seed and seed VC fund in Barcelona. It receives hundreds of
startup pitches a month; an analyst spends about 30 minutes on each one before a partner decides.

DealScreen is a web page where an analyst pastes a pitch (startup name, founder e-mail, and the pitch
e-mail or deck text) and gets back, at once, a one-page screening memo: thesis fit, what could be
verified on the web (with sources), red flags, a recommendation (ADVANCE, PASS or NEEDS_INFO) and
questions for the founders. The AI agent checks the fund's own pipeline (have we seen this startup?
do we have a competing portfolio company?) and searches the web for the startup, founders and competitors.

Nothing leaves the fund automatically: every memo goes to a partner page, where a partner approves the
recommendation or overrides it. The agent never contacts founders and never promises investment.

## Stack
- Plain HTML/CSS/JS frontend in public/. Node backend (Express). No frameworks, no build step.
- Model: "claude-sonnet-5-5" through @anthropic-ai/sdk.
- Web search: Tavily through @tavily/core.
- Keys live in .env (ANTHROPIC_API_KEY, TAVILY_API_KEY): never in the browser, never in git.
- Knowledge: knowledge/fund-thesis.md is appended to the system prompt at startup (context, not a tool).
- Data: data/pipeline.csv (startups the fund has seen and its portfolio), data/screenings.json (log of every memo).

## Style
- Analyst page: looks like a calm internal tool of a small fund. White background, dark navy text
  (#0F1B2D), one accent (#0E7C66) for buttons and links, the system font, generous spacing.
  Recommendation badge: ADVANCE green (#15803D), NEEDS_INFO amber (#B45309), PASS grey (#4B5563).
  Works on a laptop and on a phone (375px wide).
- Page text: plain, professional English; no emoji, no exclamation marks.
- Partner page: functional, a dense table; no decoration.
- Code: small and plain; a beginner should be able to read it. A comment on every function.

## Rules
- Plan first. Don't write code until I say "go".
- Build in the phases of the approved plan. After each phase, run its check yourself, fix what fails,
  and give me a one-line result. At the end, list the files you created and why.
- Keep the app running after every change.
- Only install the packages in the approved plan; ask before any other package.
- Don't edit the system prompt text, knowledge/fund-thesis.md or the data and eval files unless I ask.
- If you send test pitches, use the startup name TEST, and afterwards remove those rows from data/screenings.json.
- Don't read .env; never put a key anywhere else.
- Don't commit or push until I say so.
- After two failed fixes, stop and tell me what you tried.
