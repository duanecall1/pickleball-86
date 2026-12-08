# AGENTS.md

Read this first. It applies to every AI agent and human working in this repo.

## What this is
Pickleball '86: a browser pickleball game (v0.7 prototype), being rebuilt as a
Next.js app backed by Supabase (project `pickleball-86`).

## Layout
- `docs/PRD.md`: product requirements. The source of truth for what we build.
- `docs/PROTOTYPE_NOTES.md`: currently an exact copy of the PRD.
- `legacy/index.html`: the v0.7 single-file prototype. Reference only; do not extend it.
- `src/app`, `src/components`, `src/game`, `src/party`: the new app (empty for now).
- `supabase/migrations`: SQL migrations, one file per change, never edit an applied one.
- `tests/test.cjs`: Node test suite for the prototype.

## Known issues
- `tests/test.cjs` loads `index.html` from its own folder, but the prototype lives in
  `legacy/`. Fix the path before relying on the tests.

## Rules
1. **Never commit secrets.** Keys live in `.env.local`, which is gitignored. Do not
   paste keys into code, commit messages, PR text, issues or file names.
   `.env.example` lists the variable names with no values.
2. **Branch, don't push to main.** Use `agent-name/short-topic`
   (for example `claude/serve-rules`). Open a pull request for review.
3. **Small, focused changes.** One feature or fix per PR. Say what changed and why.
4. **Stay in your lane.** Before starting, check open PRs and issues so two agents
   don't build the same thing. Leave a comment on the issue you take.
5. **The PRD wins.** If code and PRD disagree, flag it in the PR instead of guessing.
6. **Database changes go through migrations** in `supabase/migrations`, never by hand.
