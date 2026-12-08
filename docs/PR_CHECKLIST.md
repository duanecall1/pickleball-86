# Pickleball '86 — Pull Request Checklist (`PRD.md` v0.7)

Use this checklist before opening or merging a pull request in `duanecall1/pickleball-86`.

## Branch, Scope & Secrets
- [ ] Created from `main` on a focused branch (not pushed directly to `main`).
- [ ] Kept changes scoped to the task and avoided editing `legacy/index.html` unless explicitly requested.
- [ ] Confirmed no API keys, tokens, or `.env.local` secrets are committed; secrets remain in `.env.local`.
- [ ] Database changes (if any) are added as a new migration file in `supabase/migrations/` rather than altering already-applied migrations.

## Singles Scoring & Rules (`docs/PRD.md`)
- [ ] Server-only scoring; winning a rally while receiving triggers a side-out without adding a point.
- [ ] Plays to 11 and wins by two (`11–10` continues; `12–10` wins).
- [ ] `You` and `CPU` scores remain in fixed columns; serve indicator calls server score first; `New game` resets to `0–0` with you serving.
- [ ] Serves go diagonally from right/even or left/odd based on server score; kitchen line on serve is a fault while other boundary lines are in.
- [ ] Receiver lets serve bounce and server lets return bounce before volleys outside the kitchen; feet touching the kitchen line count as in the kitchen.
- [ ] Continuing toward the kitchen after a volley can fault even after the ball dies, resolving when follow-through completes.
- [ ] Net cords that cross and land legally stay live (including serves); low-net rebounds lose the rally if they fail to land in the opponent's court.

## Assistance Presets, Modes & UI
- [ ] `Friendly`, `Club`, and `Competitive` match contact area, height assistance, and net-clearance rules (`Competitive` adds no extra clearance help).
- [ ] Changing assistance presets or game modes resets/clears active state and pauses; camera changes do not reset gameplay.
- [ ] `Warm-up / no rules` tracks contacts/rallies/best without faults or points and re-feeds stopped, out-of-bounds, or 12-second balls.
- [ ] `Ball machine / target practice` honors `3–7 m/s` pace, `2–6 s` minimum interval (one active ball until finished), and `Repeat easy feed` (`4 m/s`, `3.5 s` interval, centered flat, keeping assistance).
- [ ] Portrait layout (`390×740` and `360×600`) keeps court, pause/resume, and both thumb pads accessible without horizontal overflow.

## Tests & Honest Limitations
- [ ] Relevant `node --test` suites and `node tests/test.cjs` pass.
- [ ] PR notes any out-of-scope or real-device items (human multiplayer, login/accounts, physical phone thumb comfort, sound, and haptics).
