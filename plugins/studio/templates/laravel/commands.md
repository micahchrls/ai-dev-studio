
## Commands

- Dev servers (app, queue, logs, Vite): `composer run dev`
- Tests: `php artisan test --compact` (one test: `--filter=TestName`)
- PHP format: `vendor/bin/pint --dirty`
- Frontend format and lint (Vite+): `npm run check`; `npm run check:fix` rewrites files
- Everything CI runs: `composer ci:check`
- Routes: `php artisan route:list --except-vendor`
- Laravel Boost is installed: prefer its documentation search for version-specific Laravel/Inertia APIs. It owns the generated guidelines block at the end of this file and rewrites it on `php artisan boost:update`; edit above that block, never inside it.

## Verifying your work

Healthy means exit 0 for each; under Claude Code the PHP tools print a one-line JSON result (`"result":"passed"`).

- Tests: `php artisan test --compact` (no failures or skips you didn't expect)
- PHP format: `vendor/bin/pint --test --dirty`
- PHP static analysis: `composer types:check` (`"errors":0`)
- TypeScript: `npm run types:check` (no output)
- Frontend format and lint: `npm run check` (two `pass:` lines)
- Build: `npm run build` (Vite ends with `✓ built in …`)

Run all of them before reporting any task complete, and paste the output. If a test fails, fix the code, not the test.
