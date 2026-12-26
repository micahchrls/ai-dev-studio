
## Commands

- Run the app: open the `.xcodeproj` in Xcode and press Run, or use Claude's iOS Simulator tools
- Build (this is the type-check): `scripts/ios.sh build`
- Lint: `scripts/ios.sh lint`; fix formatting with `scripts/ios.sh format`
- Tests: `scripts/ios.sh test` (Swift Testing for logic, XCUITest for screens)
- Xcode adds new files to a target by folder, so create files on disk; don't hand-edit `project.pbxproj` for them.
- The simulator can't prove everything: Siri, Lock Screen, HealthKit background delivery and signing need a check on a real iPhone. Say what you couldn't check.
- Look up Apple APIs in the current docs before using them: append `.md` to a `developer.apple.com/documentation/...` URL to read it as text.
- App Store rules: run `/studio:app-store-check` on the spec before its planning PR, and on the whole app before each TestFlight or App Store release.

## Verifying your work

- Build: `scripts/ios.sh build` (healthy: no errors, exit 0)
- Lint: `scripts/ios.sh lint` (healthy: no output, exit 0)
- Tests: `scripts/ios.sh test` (healthy: ends with `** TEST SUCCEEDED **`)

Run all of them before reporting any task complete, and paste the output. If a test fails, fix the code, not the test.
