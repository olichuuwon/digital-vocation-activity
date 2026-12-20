# Design and implementation decisions

How the game is built and why, where the spec (`docs/GAME_SPEC.md`) left room for choice. This describes the **current** game; a short change history is at the end.

---

## 1. The run

- **One run length** (≈ 16 min of play). The first play-through plays the core levels only. Levels flagged `bonus: true` in `src/content/stages.json` unlock on **replays**.
- **Replays (free play).** After the debrief, any stage can be replayed (`run.replays > 0`), with every level, bonus ones included. A replay is **one stage**: when it ends (`run.replaying`), the run goes straight back to its debrief, keeping the other scores and the families. Replays are never submitted to the leaderboard. The debrief shows "There's more" (unlock icon), and the shared picker (`src/components/ReplayPicker.tsx`, used on Home and the debrief) tags each stage with "+N bonus levels". Bonus level names start with "Bonus: ".
- **Saved progress.** The run is saved to `localStorage` after every level and validated with zod on load (`src/state/schema.ts`). A bad run is dropped, bad settings fall back to defaults, and `levelIndex` is clamped. Reopening lands on Home with **Resume run** (never auto-resumes). A finished run isn't resumed. Each stage also saves its end step (Reality Check, stars…), so a reload resumes there and stars can't be re-rolled.
- **Hints.** A hint after 2 wrong answers, the answer after 3, at reduced score (Stage 3 is gentler: below). No dead ends.
- **Key learning points can't be skipped.** Reality Check cards have no Skip and don't advance on a stray tap; each card's Next unlocks after `READ_MS` (1.2 s, ×1.5 relaxed). Stage 4's "Meet Kubernetes" cards are labelled *How it works*.
- **Flow.** Every stage's briefing goes straight into its tutorial (no extra intro screen). Stage 4's Configure and Replay start without intro screens, and the manual storm ends with a "Storm over. Uptime N%" line. Toasts left over from a previous screen are cleared when a new screen appears (one that has just appeared is kept). Stars appear at once under reduced motion. The finale's reveal also explains Live Ops, so one tap (**Start shift**) starts it. Stage 2's tutorial tip is a compact one-line hint (it used to hide behind the sticky answer buttons). The progress strip is the supply route: one line through four stops (done = filled stop with a tick, current = ringed stop with a bold underlined name, upcoming = hollow stop), each stage name on one line.
- **Timers.** Relaxed mode gives ×1.5 time. From 20 s left, a free "+30 seconds" button appears (up to 10 times), for WCAG 2.2.1. Timers pause while Settings, the Rulebook or the Field guide is open, and while the tab is hidden.
- **Debug params.** `?debug=1` shows a stage-jump panel; `?stage=N` only works together with `?debug=1`. `?simSpeed=N` speeds up Stage 4 storms (debug only). `?relaxed=1` applies for one page load only, so a shared phone doesn't stay relaxed.
- **Debug runs are never ranked.** A phone opened with `?debug=1` marks every run it touches (`run.debug`). A run with that mark is not sent to the leaderboard; the debrief shows "Test run (debug mode): not added to the board." (debug can jump stages, which counts a skipped Stage 3 as a perfect logic score). e2e and screenshot builds set `VITE_ALLOW_DEBUG_SUBMIT=1` to test the real submit path.
- **Solo only, nickname first (owner decision, 2 Dec 2026).** Playtests showed handing off between phones was too hard at a booth, so team play was removed. Home leads with **Play**, which opens the nickname screen (`src/app/screens/Nickname.tsx`): one field, **Suggest a name**, and the hint "Don't use your real name. Your nickname goes on the public leaderboard." (a schema check in `src/content/schemas.ts` keeps that warning in the copy). The nickname and a per-run token are saved in the run (`run.nickname`, `run.token`); **New run** offers the last nickname again. Runs saved before this change have no nickname and say "No nickname, so this run is not on the board."

## 2. Stages

### Stage 1: Clean the Data
- **Levels.** Tutorial: 3 cards, untimed, rule 1. It starts straight from the briefing and opens on a clean card. **Level 1:** 8 cards in 60 s, rules 1–2. **Level 2:** 8 cards in 90 s, rules 1, 2 and 4: it adds only **Fix**. **Bonus Spot the Outlier** (replays): 3 charts in 45 s, rules 2 and 5.
- **Rule strip.** The rules in play show as short chips above the card ("Blank field → Trash", "People 1–15, water 5–200 L", "Typo → Fix", "ml → L", "Lowercase → Fix"). A rule with several kinds of slip gets one chip each (owner request, 2 Dec 2026). The Rulebook sheet has the full text and examples.
- **Rules not dealt in the core run.** Rule 3 (duplicates) stays in `rulebook.json` but isn't dealt (the schema expects 5 rules). Rule 5 (outliers) is introduced in the bonus level. Unusual-but-legal values are 13–15 people, or water ≤ 5 L or ≥ 190 L.
- **People reached.** The household sizes of records correctly kept or fixed. Shown on the card screen and the stars screen.
- **Scoring.** Only Levels 1–2 count. Per card: right 1, right after a hint 0.75, right with the answer shown 0.5, wrong fix 0.5, unanswered 0. Accuracy = points ÷ cards dealt. Stage score = min(1, 0.9·accuracy + 0.1·automate, + 0.05·outlier on replays). Stars at 0.30 / 0.65 / 0.88.
- **Automate question** (after the Reality Check): "Which rule would you turn into code first?" ✅ *Trash any record with a blank field* (a blank can never be guessed); ❌ *households over 12 people* (big households are real); ❌ *every typo* (typos can be fixed).
- **Records.** 59 hand-made records in `records.json`, checked against the rules by unit tests. Sectors are letters A–F.

### Stage 2: Teach the Machine to See
- **Pictures.** 64 SVG scenes drawn in code from `aiImages.json`: 7 daytime pictures per class plus 8 night roads. No people or faces. The item fills its `box`, so boxes are exact. Night pictures never appear in training levels, so "your model never saw night photos" is literally true.
- **Levels.** Tutorial: 2 pictures. **Build the Training Set:** 12 pictures in 30 s. **Covered Up:** 8 pictures in 60 s, a tile every 0.6 s, 2 tiles shown at the start, 2 Reveal charges; at most 1 of the 4 centre tiles is among the first 3 revealed. **Audit the AI:** 8 items in 40 s, 3 wrong, including a low-confidence right answer and a high-confidence wrong one. **Bonus Draw the Box** (replays): 5 boxes in 45 s, IoU good ≥ 0.5, perfect ≥ 0.75.
- **Scoring.** 0.55·labels + 0.15·early-guess bonus + 0.30·audit (+ 0.05·box on replays). Stars at 0.30 / 0.62 / 0.87. Model accuracy follows spec §3.2, using Stage 1's data accuracy.
- **Accessibility.** Each picture's accessible name is "Picture n of N" plus the field-guide clue, not the answer.

### Stage 3: Build the Logic
- **Maps.** Text grids in `stage3.json`. Driving off the road is a crash, driving into water gets you stuck, and a drop where there's no house fails. Every block counts as 1, containers included.
- **Levels.** Tutorial: 4 blocks, **step by step** (the next block is highlighted with "Step n of 4: tap …", then Run). **Order the Steps:** par 7, limit 8, 90 s. **Say It Shorter:** 5/5, 105 s, needs Repeat. **Choose the Road:** par 8, limit 9, 120 s, needs If; the If block **starts in place** (`starter` in `stage3.json`) and new blocks go inside it. **Bonus Debug It** (replays): a 9-block program with 2 bugs, 2 swaps, 105 s. **Bonus Ask the AI** (replays): uses the Stage 2 model, so a weaker model makes wrong drops, 105 s.
- **Guided help (levels: replaced Dec 2026, see below; the tutorial still uses it).** After **1** failed run: the level hint plus a dashed **💡 ghost** in the program, the one next change towards the level's solution (`nextStep` in `src/stages/logic/program.ts`: add a block, change one, set a Repeat count, or remove one). One tap applies it. After 3 failed runs, **Show me** loads the solution. Unit tests prove following the ghost reaches the solution from any start.
- **Luck doesn't count.** In Choose the Road the flood is hidden until Run. A program that only works on this run's flood counts as a failed run.
- **Scoring.** (solved ÷ dealt) × (0.95 + 0.05·efficiency) × max(0.4, 1 − 0.12·hints). A hint counts when the text hint appears after 2 failed runs (Show me counts 2); until Dec 2026 it counted only when the ghost was tapped. Stars at 0.2 / 0.6 / **0.8**: one hint still earns 3★.
- **Proofs.** `src/sim/grid.content.test.ts` proves every puzzle is solvable within its block limit, and that each level needs the block it teaches.

### Stage 4: Keep It Alive
- **Simulation** (`src/sim/cluster.ts`, deterministic). 100 ms ticks; 45 s storms with the same seed for the manual and Kubernetes phases; 100 req/s per pod. A pod crashes after > 1.5 s overloaded. Self-healing restarts it in 3 s (without it: 15 s or a Restart tap). The autoscaler checks every 2 s, with a 4 s cold start and a 2 s warm-up. A bad update lands at 16 s and a hardware fault at 32 s.
- **App quality.** Storm size is 0.85–1.15× the mean of data accuracy, label accuracy and Stage 3 puzzles solved; the budget scales with it.
- **Flow.** Manual storm → Meet Kubernetes → Configure (45 s, live cost meter) → Replay (with ×3 fast-forward) → diagnosis → up to 2 tweak round-trips → "This is a real job" → stars.
- **Scoring.** 3★ means ≥ 99% uptime and under budget. A 60–70% scale-up threshold is the sweet spot, and the hint says so. The score falls to 0 at 80% uptime.

### Finale
- **Pipeline reveal**, then **Live Ops:** 8 of 16 incidents (at least 1 per team), 8 s each, +15 families right and −12 wrong or time-out. Families are clamped to 0–1200. After each answer the "why" shows with a **Next incident** button (the pause also ends on its own).
- **Ranks:** Relief rookie 0, Rapid responder 500, Supply coordinator 700, Ops commander 900, Mission lead 1100.
- **Debrief:** a screenshot card that fits 360×740, the C4X match, what you learned, and why digital matters. The big number isn't repeated in its caption (screen readers still hear it). Buttons: **Replay with bonus levels** (main) and **New run**. Stages skipped by a debug jump say "You skipped this stage" rather than inventing numbers. The debrief also shows the nickname and the rank (`src/stages/finale/RunRank.tsx`).

## 3. Team play (removed Dec 2026)

Team play (2–4 phones taking turns, with lobby, QR codes, rotation, a Waiting screen, signed sync messages and drop takeover) was removed on 2 Dec 2026 after playtests: handing off between people was too hard. The code is in git history before that date (`src/net/group/`). The hand-off step between stages remains as a no-op (`src/components/HandOff.tsx`) so runs saved at that step still move on.

## 4. Leaderboard, privacy and security

- **Stored.** One row per run: nickname, families, duration, finish time, board date, hidden flag, plus a private retry token. Device data and IPs are never stored. The nickname is the only player-typed text; players are told not to use their real name. Columns keep their team-era names (`group_name` holds the nickname; `group_size` is always 1, `mode` always `booth`) so the RPCs and grants didn't change.
- **Fresh board (migration `0007`, owner approved).** The first run of `0007_solo_board.sql` deletes every team row; a marker in `private.settings` (`solo_board_since`) makes re-running it safe. It also limits `group_size` to 1. Apply it **before** deploying the solo app, or solo runs are refused until it's in. The live security check reports whether it's applied.
- **Writes** go only through `submit_run()`: validated, one row per token, server-set finish time. The token is created on the phone when the run starts and is only ever sent in that call. Anonymous clients can't insert, update or delete directly, and can't read the token, duration or hidden columns.
- **Anti-cheat.** Families 0–1200; duration **3–60 min** (`supabase/migrations/0002_min_duration.sql`; it was 8 min, which rejected quick genuine runs).
- **Rejected runs say why.** The debrief shows "Too quick for the board…" or "That nickname can't go on the board" instead of a generic message (`rejectReason` in `src/net/soloSubmit.ts`).
- **Rate limit.** 30 new runs per 60 s, globally (no per-device data, for privacy). The facilitator hide is the backstop.
- **Facilitator passphrase.** 12–64 characters, anything allowed (letters, numbers, spaces), no spaces at either end; bcrypt-hashed (cost 10). Lockout after 20 wrong tries in 10 min (global). Set with `select private.set_facilitator_pin('…')` (`0004_passphrase.sql`; the function keeps its old name). An older 6–8 digit PIN keeps working until a passphrase is set, and `/host` accepts either. Apply steps: `supabase/README.md`.
- **Submission.** The debrief queues the run (`src/net/soloSubmit.ts`) with retries (2 s → 60 s, dropped after 24 h) and asks again on every visit: the server answers a known token with the same row, so the rank shows again after a reload and a replay never adds a second row. The board highlights the phone's own runs ("You").
- **Board.** Today (top 20, resets at 00:00 SGT) and View all (top 50, with a date filter). `/host` polls every 10 s.
- **Secrets.** The Supabase URL and publishable key come from env vars (`.env.local` locally, Vercel env in production). Nothing secret is committed.

## 5. Accessibility, performance and platform

- **WCAG 2.2 AA.** axe is clean on every screen type in light and dark (`e2e/a11y.spec.ts`). Every gesture has a button; tap targets are ≥ 48 px; layouts work at 200% text and 360 px wide; there's one shared polite live region; focus moves to each new screen's heading.
- **Motion and sound.** Reduced motion is respected. Sound is off by default: two soft synthesised cues, no files. Haptics fire with the same events.
- **Performance.** Everything past Home is lazy-loaded (Stage 1 prefetched while Home is idle). Framer Motion loads after first paint. Entry JS ≈ 89 KB gzipped. Lighthouse mobile: performance 92–96, 100 for the rest.
- **Offline-ish.** A service worker precaches the build, so later stages open on flaky venue Wi-Fi; a failed lazy load shows "Reload". Supabase requests are never cached.
- **Fonts and colours.** Headings use Bricolage Grotesque (variable, self-hosted via `@fontsource-variable/bricolage-grotesque`, precached for offline, spec §9 "one display font"); body text stays on the system stack. Discipline colours from spec §9, with darker "-ink" variants for 4.5:1 text contrast.
- **Visual system (Nov 2026 unslop pass).** Direction: *urgent, hands-on, a little cheeky*; world: a flood-response ops room. Chrome stays neutral (ink primary button, cool grey ramp); colour lives in the four specialisation colours and two moments: the **Home city map** (`src/app/screens/CityMap.tsx`, flooded city with the supply route through the four specialisation stops) and the **debrief families gauge**. Signature: the **supply route line**, shared by the Home map and the stage strip.
  - **Icons:** one set (lucide, `src/components/icons.ts`), 18 px default, stroke 1.75 (a little heavier than 1.5 for small phone screens), always `aria-hidden` next to a text label. No emoji anywhere in the UI; content JSON stores icon *names* (zod-validated). Stage 3's map draws its need marks as SVG paths.
  - **Type:** weights 400 / 500 / 600 only (headings and key figures 600, controls 500). Hierarchy from size.
  - **Borders and radii:** controls keep a 1 px `--border` (≥ 3:1, WCAG 1.4.11); non-interactive cards use a 10% `--hairline`. Radii: cards 16, controls 12, tags 6.
  - **Copy:** no exclamation marks in player-facing text; short labels and headings have no trailing period.
  - **Motion:** one easing curve (`--ease`), a 0.98 press scale on buttons, no springs.
- **Hosting.** Vercel, auto-deploying `main`. `vercel.json` adds the SPA rewrite for `/host`, no-cache on `sw.js`, immutable `/assets` and the security headers (CSP, no framing, nosniff, Referrer-Policy, Permissions-Policy); `vite preview` serves the same headers so e2e runs under them.
- **Supabase keep-alive.** Free-tier Supabase pauses after ~7 idle days (it did on 1 Nov 2026, taking the leaderboard down). `.github/workflows/supabase-keepalive.yml` runs `e2e-live/keepalive.mjs` daily: one read-only `leaderboard_today` call (no writes, no rate-limit count), so the game is unaffected. A failed run means Supabase didn't answer: restore it in the dashboard. GitHub stops scheduled workflows after 60 days with no commits; re-enable it from the Actions tab if that happens.

## 6. Content awaiting approval

Career- and DIS-facing text is drafted and needs the project owner's approval before release (marked `NEEDS OWNER APPROVAL` in code). Preview at `/dev/components`.
- **Reality Check cards** (`src/content/realityChecks.json`, `needsApproval: true`):
  - Data, "Clean once, apply everywhere"
  - AI, "Confidence, not certainty"
  - Logic, "That was programming"
  - Cloud, "This is a real job"
- **Finale debrief** (`src/content/finaleCopy.json`):
  - the C4X match one-liners
  - the "Why digital matters to DIS" cards
  - the rank titles

## 7. Open questions

These all have working defaults; they're worth revisiting after playtests.
- **Timing.** Stage 3 runs long for first-timers (~4 min against 3); Stage 2 runs short (~2 min). Tune with real players (`docs/PLAYTEST_NOTES.md`).
- **Look.** Brand colours, a brand font, or logos, if allowed. The default is the spec colours, Bricolage Grotesque headings with system body text, and no logos.
- **Moderation.** Have local facilitators review `blocklist.json` and `nameIdeas.json`. Typed nicknames appear on the board before a facilitator could hide them.
- **Event size.** Is a 30-runs-per-minute rate limit enough for the busiest session?
- **Photos.** Bonus Draw the Box could use licensed open-dataset photos instead of drawings.

## 8. Change history

- **Oct 2026, first build.** Milestones M0–M7 (spec §12): scaffold, backend, shared components, Stages 1–4, finale, group play with support cards, polish.
- **8 Oct 2026, owner playtest.** Stage 4 storms shortened to 45 s; player 1 leads; no digits in names; the lobby warns about players still connecting.
- **17 Oct 2026, guided Stage 3 and flow polish.** Stage 3 tutorial step by step, ghost hint after 1 failed run, +30 s per level, pre-placed If, 3★ at 80%. No skipping Reality Checks. Solo hand-off and extra intro screens removed; Live Ops "Next incident"; replays play one stage then return to the results; leaderboard minimum 3 min with clear rejection reasons; copy and layout fixes from a full playthrough audit.
- **17 Oct 2026, simplification.** Booth/full lengths and stage select removed. Team play became turn-taking with a Waiting screen (support cards, split controls and "all hands" calls removed). Bonus levels moved to replays. Stage 1 made easier: rule strip, more time, fewer cards, no duplicates or outliers in the core run, blank-field automate question. Player-facing "group" became "team".
- **23 Oct 2026, security fixes (vulnerability assessment).** Security headers in `vercel.json`, checked by e2e under the real CSP (zod runs `jitless` so it never probes `eval`). CI token limited to `contents: read`; actions pinned to commit SHAs. Migration `0005`: `submit_run` refuses digits and blocklisted names server-side. Team names arriving over Realtime (session, `/host` list) are re-checked against the filter. Still open by design: the global rate limit/lockout can be griefed. (Team channels were public to anyone with the code; signed messages closed that on 1 Nov 2026.)
- **23 Oct 2026, owner check.** Blocklist adds "fk" (and fking, fkin, fkn, fcuk, fuq, mf, mofo); migration `0006` refreshes the server copy. Create team: focus moves in the same render as the name swap (a late focus could pull the nickname into the team name; this was the intermittent "rejoin" e2e failure).
- **23 Oct 2026, leaderboard token kept on the device.** The submit token no longer travels in the shared session (assessment F2: anyone with the code could read it and claim the team's leaderboard slot first). The leader's phone keeps its own (saved with its rejoin data, so retries reuse it); a stand-in submitter makes its own. The session's `token` field stays only so older app versions still accept the session.
- **1 Nov 2026, unslop visual pass.** Emoji replaced by one icon set; heading font; weights capped at 600; quieter borders and radii; exclamation marks removed from copy; Home gets a city map with the supply route; the stage strip became the route line; the debrief gets a families gauge. Gameplay, content order and scoring unchanged.
- **1 Nov 2026, Supabase keep-alive.** Daily read-only ping workflow so the free-tier project stops pausing.
- **1 Nov 2026, audit fixes.** Debug runs never ranked; Solo locked until a team game is finished on the phone; dead `labelStreakActive` removed.
- **1 Nov 2026, signed team messages.** Ed25519 signatures on every team message and entry (protocol 2); outsiders with the code can no longer end a game, steal the main phone or rewrite the run.
- **1 Nov 2026, audit 2.** Solo before a team game needs the typed phrase `play-solo` (replaces the `?debug=1` bypass; works during outages). Live scripts expect debug team runs to stay off the board unless built with `VITE_ALLOW_DEBUG_SUBMIT=1`; README uses two terminal tabs.
- **2 Dec 2026, solo only.** Playtests: liaising between phones was too hard, so team play was removed (lobby, codes, rotation, Waiting screen, Realtime sync, signed messages, `@noble/curves`, the e2e relay and the live team scripts). New nickname screen before each run (filtered on the phone and the server; tells players not to use their real name). Solo runs go on the leaderboard under the nickname. Migration `0007` clears the team board once and limits rows to one player. `/host` drops "Teams playing now"; the CSP drops `wss://`. A live check reports whether `0007` is applied.
- **2 Dec 2026, name ideas and an ASCII-only 0007.** "Suggest a name" now has 50 adjectives and 60 nouns (3,000 usable names, was 900), so repeats on one day's board are rarer. Repeats are allowed: each run is its own row and the player's own row is marked **You**. Migration `0007` writes its hidden-character class as `\u` escapes: pasting it through Windows PowerShell (`Get-Content | Set-Clipboard`) garbled the literal characters, and `submit_run` then failed with "invalid character range". A test keeps `0007` ASCII-only.
- **2 Dec 2026, scoring holes and the top of the board (owner approved, from a `game-designer` review).** With the solo board, careful runs all hit the 1200 clamp and tied (a careful base of ~1076 plus up to +120 from Live Ops). Three changes, no server change:
  - **A.** The stage chain is scaled to 1080 (`BASE_FAMILIES`, `src/state/scoring.ts`) instead of 1200. Live Ops adds up to +120 and the 1200 clamp stays. A perfect run is about 1182, a careful one about 1088. Rank thresholds in `finale.json` are unchanged, so **Mission lead** (1100+) now needs a near-perfect run.
  - **B.** An unsolved Stage 3 core puzzle counts as 2 hints, the same as a shown answer (`pipeline`, `src/stages/finale/logic.ts`). Letting the clock run out used to cost nothing.
  - **C.** Stage 4: once the suggested setup has been shown (after 2 tweaks), scored uptime is capped at 97% (`ANSWER_UPTIME`), which also keeps the stage below 3 stars. Over budget scales scored uptime by `0.8 + 0.2 × costEfficiency` (`scoredUptime`, `src/sim/cluster.ts`), so maxing every setting no longer beats a sensible setup. The result screen still shows the real uptime; the finale's pipeline shows the scored one. Saves gain `scores.cloud.answerShown` (older saves default to false).
  - Timers, pausing, relaxed mode and "+30 seconds" are unchanged: time isn't scored, only the tiebreak, and they're there for accessibility. Look at real event scores before tuning anything else.
- **2 Dec 2026, docs after the solo switch.** README explains the score (1,080 from the stages + up to 120 from Live Ops). `GAME_FLOWS.md`: scoring line, test counts, new leaderboard and `/host` screenshot (no team panel). Playtest notes drop the team checks and add a real-name check.
- **2 Dec 2026, no rank on the debrief (owner).** Prizes are given when the facilitator reveals the leaderboard at the end of the event, so the debrief no longer says "You're #3 today". It shows the nickname, the run time (the same duration the board's tiebreak uses) and "Score saved. The leaderboard comes at the end." The score is still sent at the debrief; the server still returns `rank_today`, which the phone ignores. The Leaderboard button stays on Home and the debrief.
- **2 Dec 2026, View all shows the latest runs (owner).** Migration `0008` changes `leaderboard_all`: the 50 most recent visible runs, newest first (or one day's runs, newest first). The # is each run's place on its own day's board, so it matches what Today showed that day. Today (top 20 by score) is unchanged. Sorting on the phone wasn't enough: the server used to send only the top 50 scores, so recent low scores never arrived.
- **2 Dec 2026, Stage 3 back to the house rule (owner playtest).** The ghost next step gave help too easily ("spoon-feeding"). In the levels, help is now the same as every other stage: nothing after 1 failed run, a text hint after 2, **Show me** after 3 (`nextAssist`). Reaching the hint counts as a hint in the score. The tutorial keeps its step-by-step guide and ghost. Stage 3 may run a little longer than the 3-minute budget; re-time it at the next playtest.
- **2 Dec 2026, View all date picker (owner, phone).** The day picker and **All time** button touched on the owner's phone (iOS date inputs ignore width in a row), so they're stacked.
- **2 Dec 2026, run time on the board (owner).** Ties are broken by the shorter run, so every board row (Today, View all, the pinned row, `/host`) now shows the run time ("14 min 32 s"), and the debrief says "Run time: …". Migration `0009` adds `duration_sec` to `leaderboard_today`, `leaderboard_all` and `run_rank` (drop and recreate; the `runs` table stays unreadable). The app treats the field as optional, so it works before and after `0009`. `0001` now drops those three functions before recreating them, so re-running the whole chain still works.
- **2 Dec 2026, Home tagline (owner).** "Four teams, one system" read like player teams now the game is solo, so it's "Four digital skills, one system". In-game lines like "Which team fixes this?" stay: they mean the professional teams (Data Science, AI, Software, Cloud).
- **20 Dec 2026, practice vs real rounds (Dec MEP feedback, owner approved).** Players asked for clearer instructions and a better split between demo and actual tasks. Tutorials are now named **Practice** and show a dashed "Practice: no timer, doesn't count" tag on the play screen. Scored level intros show a solid "For real: timed, and it counts" tag, and the first one after practice adds "Practice done. From here, the clock runs and every answer counts." Stage 4's Kubernetes replay is tagged "Just watch". Bonus levels get no tag (replays aren't ranked). The prologue's first tip now explains practice rounds. Helper: `roundOf` in `src/content/index.ts`; component: `src/components/RoundTag.tsx`. `GAME_FLOWS.md` screenshots not yet refreshed.
