
## Commands

- Dev server: `npx expo start` (iOS simulator: press `i`)
- Type-check: `npx tsc --noEmit`
- Lint: `npx expo lint`
- Tests: `npm test` (add `jest-expo` + React Native Testing Library with the first test; Maestro for end-to-end)
- Health check after upgrades: `npx expo-doctor`
- Use Expo SDK APIs and Expo Router before reaching for bare React Native libraries.
- If the app ships to iPhone: run `/studio:app-store-check` on the spec before its planning PR, and on the whole app before each TestFlight or App Store release.

## Verifying your work

- Type-check: `npx tsc --noEmit` (healthy: no output, exit 0)
- Lint: `npm run lint` (healthy: no errors reported, exit 0)
- Tests: `npm test` (healthy: Jest ends with `Tests: N passed, N total`; until the first test exists, say so instead)

Run all of them before reporting any task complete, and paste the output. If a test fails, fix the code, not the test.
