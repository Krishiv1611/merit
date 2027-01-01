<!-- BEGIN:nextjs-agent-rules -->

## This is NOT the Next.js you know

This version has breaking changes — APIs, conventions, and file structure may all differ from your training data. Read the relevant guide in `node_modules/next/dist/docs/` (resolved from this file's directory; in monorepos the `next` package may not be visible from the repo root) before writing any code. Heed deprecation notices.

This block is written and re-added by `next dev` — verify at `node_modules/next/dist/server/lib/generate-agent-files.js`. Removing it from a diff only re-creates the uncommitted change; committing it with your work keeps the tree clean.

<!-- END:nextjs-agent-rules -->

<!-- BEGIN:nextjs-agent-upgrade -->

## Next.js upgrade reminders

Upgrade reminders emitted by this project's installed Next.js CLI during `next dev` or `next build` are part of the `experimental.agentUpgrade` workflow. Follow these reminders' instructions while respecting user instructions declining upgrades.

<!-- END:nextjs-agent-upgrade -->

# Working on Merit

- **The product is one file,** `public/merit.mjs`, without dependencies. How it works: `docs/HOW-IT-WORKS.md`. What is proven: `docs/EVIDENCE.md`.
- **Two parts of it are copies.** Edit `public/sources.mjs` or `public/claims.mjs`, then run `node scripts/catalogue.mjs`. A test fails when they differ.
- **Before a commit:** `pnpm typecheck`, `pnpm test` and `node scripts/evidence.mjs`. None of them needs a key.
- **What may leave** is decided by `asksOnly`, `READS` and `ASKS`. What isn't surely a lookup is held. A new route or field needs a test that it can't send, pay or change anything.
- **Never say "safe".** Say which service said what. If a service gave no proper answer, say that it couldn't be asked.
- **A number in the docs** comes from a file in this repository. Rules of a measurement are committed before its first run, and every result is kept.
- **Keys** belong in `.env.local`, never in code, output or a commit.
