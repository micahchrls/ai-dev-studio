
## Commands

- Dev server: `npm run dev`
- Type-check: `npx tsc --noEmit`
- Lint: `npm run lint`
- Tests: `npm test` (add Vitest with the first test; Playwright for end-to-end)
- Production build: `npm run build`
- TypeScript is strict; never use `any` to silence an error. Fix the type or ask.
- Next.js 16.2+ bundles version-matched docs and an `AGENTS.md` with the package: read them before using an API you are unsure of.

## Verifying your work

- Type-check: `npx tsc --noEmit` (healthy: no output, exit 0)
- Lint: `npm run lint` (healthy: no output, exit 0)
- Tests: `npm test` (healthy: Vitest ends with `Test Files  N passed`; until the first test exists, say so instead)
- Build: `npm run build` (healthy: `✓ Compiled successfully` and the route table)

Run all of them before reporting any task complete, and paste the output. If a test fails, fix the code, not the test.
