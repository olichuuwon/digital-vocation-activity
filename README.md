# Let's Ship It

**Floods hit the city. Four digital skills, one system. Get supplies to 1,200 families.**

Let's Ship It is a short mobile web game about how the four **C4X Digital** specialisations in the Digital and Intelligence Service (DIS) work together:

| | Specialisation | In the game you… |
|---|---|---|
| 📊 | **Data Science** | clean messy relief requests so they can be trusted |
| 🧠 | **Artificial Intelligence Engineering** | teach an AI to recognise supplies, then check its mistakes |
| 🧩 | **Software Development** | program a supply truck with simple blocks |
| ☁️ | **Cloud Engineering** | keep the relief app online when everyone uses it at once |

Each stage feeds the next. Clean data makes a better AI, a better AI makes smarter trucks, and a reliable app gets help to more families. At the end you see how many families you reached.

No coding knowledge needed. No account, no app to install, and no personal data collected.

▶️ **Play now:** https://digital-vocation-activity.vercel.app

---

## How to play

1. Open the link (or scan the QR code at the booth) on your phone. Hold it upright.
2. Tap **Play** and pick a nickname for the leaderboard (**don't use your real name**), or tap **Suggest a name**. A run takes about 16 minutes.
3. Each stage follows the same pattern: a short briefing, a quick tutorial, two or three timed levels, then a **Reality Check** that shows how professionals do the same job, and finally your stars (0–3).
4. **There's more!** After the debrief, tap **Replay with bonus levels** to replay any one stage with bonus levels you haven't seen, then come back to your results. Replays aren't ranked.

**Stuck?** You can't get stuck for long. After 2 wrong answers the game gives you a hint, and after 3 it shows you the answer.

**Leaving mid-run?** Your progress is saved on your phone. Open the game again and tap **Resume run**.

### The stages

**📊 Stage 1: Clean the Data.** Swipe each relief request: right to keep, left to trash, up to fix. Swiping is optional, because every swipe also has a button. Every good card adds to your 💧 *people reached* counter. The rules in play show as small reminders above each card, and the 📘 Rulebook has the full details. *Bonus on replay: Spot the Outlier.*

**🧠 Stage 2: Teach the Machine to See.** Label pictures of relief supplies to train your AI. Then guess pictures hidden under tiles (guess early for more points) and audit your AI's answers. Being *sure* isn't the same as being *right*! The 📖 Field guide shows what each item looks like. *Bonus on replay: Draw the Box.*

**🧩 Stage 3: Build the Logic.** Tap blocks (Move forward, Turn, Drop supplies, Repeat, If the road ahead is flooded…) to program a supply truck, then press Run and watch it go. Step runs one block at a time. The tutorial walks you through it block by block. In the levels, two failed runs bring a hint and three bring **Show me**. At the end you see your blocks turned into real Python. *Bonus on replay: Debug It (fix a broken program) and Ask the AI (your Stage 2 AI works out what each house needs).*

**☁️ Stage 4: Keep It Alive.** Keep three servers alive by hand through a traffic storm: boost, restart, roll back a bad update. Then meet Kubernetes, choose its settings within a budget, and watch it handle the same storm.

**🚚 Finale: Mission Live.** See how your data, AI, logic and uptime add up to families reached, then route live incidents to the right team. The debrief shows your C4X Digital match and what you learned, with a card that's easy to screenshot. Then replay any stage with its bonus levels.

### The leaderboard

Every full run goes on the daily **leaderboard** under your nickname. It resets at midnight Singapore time. Play side by side with friends and compare ranks. Replays don't count.

**Your score** is families reached. Your four stages chain together for up to 1,080 families, and routing the finale's incidents adds up to 120 more (1,200 max). Hints and shown answers cost a little, so a perfect 1,200 is rare. On a tie, the faster run ranks higher; each leaderboard row shows its run time.

---

## Settings and accessibility

Tap ⚙️ (top right) for:

- **Theme**: match your phone, light or dark
- **Relaxed timers**: 1.5× time on every level
- **Sound**: off by default
- **Quit run**

The game also supports:

- **Buttons for every gesture.** You never have to swipe or drag.
- **Screen readers**: labelled controls and spoken results
- **Reduced motion**: follows your phone's setting
- **Large text**: works at up to 200% text size
- **"+30 seconds"**: appears when a timer runs low

## For facilitators

- **Booth screen:** open `/host` on a laptop or TV (for example https://digital-vocation-activity.vercel.app/host). It shows a QR code to the game and the live leaderboard. Hiding a nickname needs the facilitator passphrase.
- **Relaxed timers for a session:** add `?relaxed=1`. This lasts for one page load only, so a shared phone doesn't stay relaxed for the next player.
- **Timing:** a run is designed for a 20-minute rotation, with about 2 minutes to start and 2 minutes to debrief.

## Privacy

Many players are under 18, so the game collects as little as possible:

- There are no accounts, cookies, ads or trackers.
- Your progress and settings stay **on your phone** (browser storage).
- The game asks for a **nickname, not your real name**, and filters rude ones.
- The only thing stored online is your leaderboard entry: nickname, families reached, finishing time and date. Replays are never uploaded.

## Credits

Stage 2 pictures are simple drawings made for this game. Real AI teams train on large collections of labelled photos.

---

<details>
<summary><strong>For developers</strong></summary>

Vite + React + TypeScript, Zustand, Framer Motion, Supabase (leaderboard), Vitest and Playwright.

| Doc | What's in it |
|---|---|
| `docs/GAME_SPEC.md` | How the game works and why |
| `docs/GAME_FLOWS.md` | Picture walkthrough of every flow (a run, replays, the leaderboard, edge cases) and what each test checks |
| `docs/DECISIONS.md` | Implementation decisions, content awaiting approval, open questions |
| `docs/PLAYTEST_NOTES.md` | How to run a playtest and record it |
| `e2e-live/README.md` | Live checks and screenshot capture against a real build |
| `supabase/README.md` | Database migrations and how to apply them |

```bash
npm ci
cp .env.example .env.local   # add the Supabase URL and publishable key (optional; the game runs without them)
npm run dev                  # http://localhost:5173 · add ?debug=1 to skip stages
npm run lint && npm run typecheck && npm run test && npm run e2e
npm run build
```

All game text and level data live in `src/content/` (JSON, checked by zod), so you can edit them without touching components.

Where things live:

| Folder | What's in it |
|---|---|
| `src/content/` | All text, levels, records, puzzles (JSON + zod schemas) |
| `src/stages/` | One folder per stage (`data`, `ai`, `logic`, `cloud`, `finale`): the screen plus its pure logic |
| `src/sim/` | Pure simulations: truck grid, cluster, image reveal, IoU |
| `src/state/` | The run (`GameState`), saving, scoring formulas |
| `src/net/` | Leaderboard client, score queue (`soloSubmit.ts`), nickname filter (`moderation.ts`) |
| `src/net/leaderboard.ts` | The only server calls (Supabase RPCs) |
| `src/app/` | App shell, Home, nickname screen, leaderboard, `/host` |
| `e2e/` | Playwright tests (mocked Supabase) |
| `e2e-live/` | Checks and screenshot capture against a real build and Supabase |
</details>
