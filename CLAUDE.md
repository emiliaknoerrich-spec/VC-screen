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
- Brand: "Faro" means lighthouse. Calm, precise, quiet confidence: an editorial investment memo
  meets a modern fintech dashboard. Not startup-flashy.
- Colours (CSS variables at the top of public/style.css, nowhere else): ink #0B1A2E (text, header,
  primary button), paper #F7F5F0 (page background, zebra rows), white cards, hairlines #E4E0D8,
  muted text #5E6470. One accent, lighthouse amber #E0A526, used sparingly and never for text:
  focus halo, the beam, the active filter underline, the HIGH priority dot. Amber text (source links)
  uses #8A5A00 for contrast. Recommendations: ADVANCE #1F7A4D, NEEDS_INFO #A8620E, PASS #5B6573,
  always with their text label.
- Type: Fraunces (Google Fonts, Georgia fallback) for headings, the wordmark and stat numbers;
  Inter (system-ui fallback) for everything else. Tabular numbers for costs and counts.
- Brand marks: the inline SVG lighthouse with "Faro Ventures" in the serif and a small uppercase
  "DealScreen" label; a thin diagonal amber beam line under the navy header.
- Analyst page: form card left, memo right on desktop; one column on a phone. The memo looks like a
  printed investment memo: a top band with badge, fit, priority and cost, the "Draft for partner
  review" notice with a lock icon, serif section headings, about 70 characters per line, red flags in
  a soft amber panel, numbered founder questions, source links with an external-link icon.
- Partner page: stat cards, pill filters, a dense refined table (sticky header, zebra rows,
  recommendation pills, right-aligned costs) and a right-side drawer with the memo, the pitch, the
  trace as a timeline, and Approve (green) / Override (outline) fixed at the bottom.
- Accessibility: WCAG AA contrast, visible focus (navy ring with an amber halo), labels tied to
  inputs, colour never the only signal, motion off under prefers-reduced-motion.
  Works at 375px, 768px and 1280px.
- Page text: plain, professional English; no emoji, no exclamation marks.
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
