---
name: run-eval
description: Evaluate the DealScreen app. Use when the user asks to evaluate the app, run the eval, or check how the screening quality changed.
---

# Run the DealScreen eval

Follow these four steps in order.

1. **Run the eval.** Run `npm run eval` from the project root (it takes a few minutes; use a timeout of
   10 minutes). It screens the 12 cases in `eval/cases.csv`, grades each one and writes a new file to
   `eval/results/`. If it fails, stop and show the error.

2. **Compare with the previous run.** List `eval/results/` and open the newest file (the one just written)
   and the one before it. If there is no earlier file, say so and skip step 3.

3. **List the changes.** Show every case whose score changed, as a short table:
   id, startup, old score, new score, and the judge's new sentence. Then give both average scores and both
   average costs per screening. If no score changed, say so.

4. **Suggest one change to the system prompt.** Look at the lowest-scoring cases and the judge's sentences, and
   suggest exactly one concrete change to the system prompt text in `server/prompt.js` that would most likely
   fix them. Quote the line to change and the new wording. **Do not make the change**: the user decides.

Notes:
- Do not edit the system prompt, `knowledge/fund-thesis.md`, `eval/cases.csv` or `eval/rubric.md`.
- Search results are cached in `eval/cache/`; do not delete the cache unless the user asks, or the runs stop
  being comparable.
