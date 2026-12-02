# Live checks and screenshots

Real browsers or real calls against the deployed site (the `e2e/` suite uses a mocked Supabase instead). Run before an event, after deploying. Not part of CI.

```
npm run live:security   # security headers, and migrations 0005–0007 applied (read-only)
node e2e-live/keepalive.mjs   # one read-only call so free-tier Supabase doesn't pause
node e2e-live/capture-flows.mjs [solo|replay|board]   # screenshots for docs/GAME_FLOWS.md
```

- Screenshot runs intercept score submission, so nothing is written to the real leaderboard.
- By default these run against the deployed site. The phones play with `?debug=1`, and debug runs are never ranked, so the deployed site checks that nothing is submitted and the debrief says "Test run".
- To check the real submit path and the "Score saved" message, use a local build made with `VITE_ALLOW_DEBUG_SUBMIT=1` (it reads `.env.local`). Use two terminal tabs: a server started with `&` gets paused by the shell and stops answering.
  ```
  # Tab 1 (leave it running)
  VITE_ALLOW_DEBUG_SUBMIT=1 npm run build && npx vite preview --port 4173
  # Tab 2
  VITE_ALLOW_DEBUG_SUBMIT=1 LIVE_URL=http://localhost:4173 node e2e-live/capture-flows.mjs solo
  ```
- The leaderboard needs Supabase awake. If it says "unavailable", check the project isn't paused (Supabase dashboard).
- Check screenshots land in `test-results/`; flow screenshots in `docs/flows/`.
