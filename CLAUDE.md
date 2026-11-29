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
- Direction: a serious, modern tech product. Dark, minimal, type-led, precise. No illustrations,
  no drop shadows, no emoji. Generous whitespace; a 12-column grid, max width 1200px.
- Colours (CSS variables at the top of public/style.css, nowhere else): background #0A0A0B,
  panels #111113, raised #18181B, hairlines #26262B, input and button edges #63636E (3:1),
  text #F4F4F5, muted text #A1A1AA. One accent, signal amber #FFB020, only for: the primary
  button, focus outlines, the active nav/tab underline, the logo stroke, live indicators and memo
  section numbers. Status colours only for recommendations: ADVANCE #3DDC84, NEEDS_INFO #FFB020,
  PASS #A1A1AA, always as an outline pill with a dot and the word (never colour alone).
- Type: Inter Tight for all text; JetBrains Mono for labels, numbers, costs, the trace and small
  uppercase section labels ("02 — PITCH"). Headlines clamp(2.5rem, 5vw, 4.5rem), weight 500,
  letter-spacing -0.03em. Body 16px, line-height 1.6. Tabular numbers for costs and counts.
- Geometry: radius 4px at most, 1px hairlines.
- Logo: the wordmark "FARO" (Inter Tight 600, uppercase, letter-spacing 0.18em) with one thin amber
  diagonal stroke (about 20 degrees) after the "O", then "/ DealScreen" in muted mono. Favicon: an
  "F" with the same amber stroke.
- Analyst page: nav (Screen, Partner review, "Agent online" status), hero headline, live stats strip,
  then "02 — PITCH" (form, amber "Screen pitch →") and "03 — MEMO" ("Awaiting pitch_" empty state,
  the live agent log while screening, then the memo: badge row, the "Draft for partner review" notice
  with a lock icon, numbered mono section headings, red flags with an amber left border, source links
  with ↗, and the trace collapsible underneath).
- Partner page: "Decisions waiting" headline, stat row, tabs with a sliding amber underline, a list
  with hairline dividers (no zebra), mono time and cost, hover arrow →, cards below 900px, and a right
  drawer with pitch, memo and the trace as a mono timeline; Approve (amber) / Override (outline) fixed
  at the bottom.
- Motion: subtle and CSS-first: fade-up on load (opacity and 8px), 150ms hovers, the sliding
  underline, count-up numbers, the live log. Everything off under prefers-reduced-motion.
- Accessibility: WCAG AA contrast, a visible 2px amber focus outline, labels tied to inputs.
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
