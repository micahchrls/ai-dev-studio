
## Commands

- Dev servers (app, queue, logs, Vite): `composer run dev`
- Tests: `php artisan test --compact` (one test: `--filter=TestName`)
- PHP format: `vendor/bin/pint --dirty`
- TypeScript check: `npm run types`
- Frontend lint: `npm run lint`
- Routes: `php artisan route:list --except-vendor`
- Laravel Boost is installed: prefer its documentation search for version-specific Laravel/Inertia APIs.

## Verifying your work

- Tests: `php artisan test --compact` (healthy: ends with `Tests: N passed (M assertions)`, no failures or skips you didn't expect)
- PHP format: `vendor/bin/pint --test --dirty` (healthy: `PASS`, exit 0)
- TypeScript: `npm run types` (healthy: no output, exit 0)
- Frontend lint: `npx eslint .` (healthy: no output, exit 0; `npm run lint` also rewrites files)
- Build: `npm run build` (healthy: Vite ends with `✓ built in …`)

Run all of them before reporting any task complete, and paste the output. If a test fails, fix the code, not the test.
