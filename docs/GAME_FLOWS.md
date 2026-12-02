# Let's Ship It: game flows and test walkthrough

A picture guide to what players see in a run (solo, one phone each; team play was removed in Dec 2026), replays with bonus levels, what happens when things go wrong, and what each automated test checks.

Screenshots were taken on 2 Dec 2026 at phone size (360 × 740): the game screens from a local production build, and the leaderboard and `/host` from the live site, showing the real board that night (two owner test runs, with run times). Regenerate them with `node e2e-live/capture-flows.mjs` (see `e2e-live/README.md`).

---

## 1. The whole game at a glance

```
Home ── Play ── Nickname ──┐
                           ▼
Prologue → Stage 1 Data → Stage 2 AI → Stage 3 Software → Stage 4 Cloud → Finale → Debrief (score saved)
                                                                                     │
                                           "There's more" → Replay with bonus levels ◄┘
```

- **One run length:** about 16 minutes of play, which fits a 20-minute booth rotation.
- **Every stage has the same rhythm:** briefing → tutorial → 2–3 timed levels → Reality Check → stars → next stage.
- **No dead ends:** a hint after 2 mistakes, the answer after 3.
- **Each stage feeds the next:** clean data → a better AI → smarter trucks → a reliable app → more families reached.

- **Leaderboard:** every full run, one row under the player's nickname, daily board. Replays and debug runs are never ranked.
- **Score:** families reached. The four stages chain into up to 1,080; the finale's Live Ops adds up to +120 (max 1,200). Ties go to the faster run (each board row shows its run time), then the earlier submission. Hints, shown answers, unsolved puzzles and an over-budget cluster each cost a little; time itself doesn't.

---

## 2. A run

### Start: an action within seconds
Home → **Play** → a nickname ("Don't use your real name", or **Suggest a name**) → the mission → the Stage 1 briefing → the first card. There's no length or stage menu to get through.
![Solo start](flows/solo-start.png)

### Stage 1: Clean the Data (the hook)
The tutorial opens on a clean card, so the first swipe is a win. Level 1 teaches **one** new rule (numbers must make sense). Every good card adds to the **people reached** counter. Level 2 adds just one thing: the **Fix** button. The rules in play always show as chips above the card.
![Stage 1](flows/solo-stage1.png)
After the stars, the player goes straight on to the next stage's briefing. The Reality Check can't be skipped: every card shows, and Next unlocks after a moment.
![Stage 1 end](flows/solo-stage1-end.png)

### Stages 2–4
Every briefing goes straight into its tutorial.
![Stage 2](flows/solo-stage2.png)
![Stage 3](flows/solo-stage3.png)

**Stage 3 tutorial is guided.** The tutorial highlights each block to tap ("Step 1 of 4"), then Run. In the levels, help follows the house rule: a text hint after 2 failed runs, **Show me** after 3. In Choose the Road the If block is already in place. Every level has 30 s more than before, and 3★ needs 80%.
![Stage 3 guided](flows/solo-stage3-guided.png)
![Stage 4](flows/solo-stage4.png)

### Finale and debrief
The pipeline shows your numbers, then you route 8 live incidents to the right team (**Next incident** skips the pause after each answer). The debrief card fits one screen for a screenshot, and shows the nickname, the run time and "Score saved". There's no rank on the phone: the facilitator reveals the leaderboard at the end of the event. Underneath, a **There's more** callout and the main button, **Replay with bonus levels**, invite a replay; **New run** starts over.
![Finale](flows/solo-finale.png)

### Replays unlock the bonus levels
After a finished run, Home and the debrief offer **Replay with bonus levels**. The picker tells players exactly what's new in each stage. A replay is one stage: when it ends, the player is back on their results to pick another. Replays are never ranked.

| Stage | Bonus levels on a replay |
|---|---|
| 📊 Clean the Data | Bonus: Spot the Outlier |
| 🧠 Teach the Machine to See | Bonus: Draw the Box |
| 🧩 Build the Logic | Bonus: Debug It, Bonus: Ask the AI (uses your Stage 2 model) |
| ☁️ Keep It Alive | none |

![Replay](flows/solo-replay.png)

### Leaderboard and booth screen
![Leaderboard and host](flows/leaderboard-host.png)

---

## 3. Team play (removed)

Team play (2–4 phones taking turns) was removed on 2 Dec 2026 after playtests. Its walkthroughs are in git history.

---

## 4. What happens when things go wrong

| Situation | What the game does | Tested by |
|---|---|---|
| Player keeps getting it wrong | Hint after 2 mistakes, answer after 3. They can always move on. | `stage1–4.spec`, unit tests |
| Timer runs out | The level ends, scores what was done, and moves on. A "+30 seconds" button appears from 20 s left. | `stage1.spec`, component tests |
| A Stage 3 puzzle times out unsolved | The stage moves on. In the finale it costs the same as **Show me** (2 hints). | unit tests (`finale/logic.test.ts`) |
| Stage 4 still fails after 2 tweaks | The suggested setup is shown, so nobody is stuck. Using it caps the uptime that scores at 97% (at most 2★). | unit tests (`cluster.test.ts`, `finale/logic.test.ts`) |
| Phone reloads mid-level | Home shows **Resume run**. The level restarts from its intro; earlier levels are kept. | `shell.spec`, `stage1.spec` |
| Reload after a stage's last level | Resumes at the same step (Reality Check, stars…). Stars can't be re-rolled. | `stage1.spec`, `stage4.spec` |
| Weak or no connection | Play continues; at the debrief the score submission retries and says "No connection yet. We'll keep trying." | `offline.spec`, unit tests |
| Rude or numbered nickname | Refused on the phone and again on the server (English, Singlish, Hokkien, Malay; leetspeak ignored). The facilitator can hide one from `/host`. | unit, SQL tests, `shell.spec`, `host.spec` |
| Someone tries to cheat the board | The server rejects >1,200 families, runs under 3 minutes, direct edits and floods. Replays are never sent. | SQL tests (PGlite) |
| A run is rejected | The debrief says why ("Too quick for the board…", "That nickname can't go on the board"). | unit tests |

---

## 5. What the tests do

| Suite | Command | What it covers |
|---|---|---|
| **Unit** (489 tests) | `npm run test` | Scoring formulas, the Stage 3 puzzle solver, the Stage 4 cluster sim, deck building, hints, timers, bonus levels on replays, the nickname filter and score queue, content checks, and the SQL security rules (in-memory Postgres) |
| **End-to-end** (110 runs, iPhone 12 + Pixel 5) | `npm run e2e` | Each stage played well and badly, bonus levels on replays, resume, finale and the "There's more" replay, the nickname screen and the saved score on the debrief, leaderboard, `/host`, offline, privacy, and an axe accessibility scan in light and dark |
| **Live security** | `npm run live:security` | The deployed site's security headers, and migrations 0005–0007 applied (read-only) |
| **Screenshots** | `node e2e-live/capture-flows.mjs` | Regenerates every image in this file |
