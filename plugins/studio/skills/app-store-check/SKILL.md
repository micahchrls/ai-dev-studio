---
name: app-store-check
description: "Use when an iPhone or iPad app's intent or spec is being written or reviewed, before a TestFlight or App Store release, or when the user says \"App Store check\" or asks whether an iOS feature is allowed or could be rejected. Only for apps shipped through Apple's App Store: Swift, or Expo with an iOS build. Not for web apps (Laravel, Next.js), even when opened on a phone."
---

# App Store check

Find what Apple would reject while it is cheap to change: in the spec first, and again before release.

This skill reports. It changes no files, uploads nothing and submits nothing.

## 1. Is this an App Store app?

Settle this before you open any Apple page. Read the `Stack:` line in the project's `CLAUDE.md` and look for an `.xcodeproj`, or an Expo config (`app.json`, `app.config.*`) that builds for iOS.

If there is neither, say "This isn't an App Store app, so Apple's review rules don't apply" and stop. The one exception: the user says they plan to ship it to the App Store. Then check the plan, starting with 4.2 (a repackaged website is rejected).

## 2. Which check?

| | Spec check | Release check |
|---|---|---|
| **When** | Before the planning PR, or for one feature idea | Before the first TestFlight build, and before each App Store submission |
| **Read** | `intent/<slug>/` in full, `docs/adr/`, `docs/architecture.md` | The same, plus the code, the Xcode or Expo config and every dependency |
| **A rule passes when** | A requirement covers it: cite its R-number | You saw it in the code or config: cite `file:line` |

## 3. Read the rules from Apple, today

Take every rule from Apple's current page, not from memory and not from this file: the numbers below only say where to look.

WebFetch cuts the guidelines off before section 5. Get the whole page as text and search it by number:

```bash
curl -sL https://developer.apple.com/app-store/review/guidelines/ | sed 's/<[^>]*>/ /g; s/&nbsp;/ /g' | grep -v '^[[:space:]]*$' > <scratchpad>/guidelines.txt
grep -n -A12 -F '5.1.1 Data' <scratchpad>/guidelines.txt
```

| Page | For |
|---|---|
| [Submitting](https://developer.apple.com/app-store/submitting/) and [upcoming requirements](https://developer.apple.com/news/upcoming-requirements/) | SDK and iOS version minimums, dated changes, EU trader status |
| [Privacy details](https://developer.apple.com/app-store/app-privacy-details/) | The App Store privacy answers |
| [Required reason APIs](https://developer.apple.com/documentation/bundleresources/describing-use-of-required-reason-api.md), [third-party SDKs](https://developer.apple.com/support/third-party-SDK-requirements/) | `PrivacyInfo.xcprivacy` |

Add `.md` to a `developer.apple.com/documentation/...` address to read it as text. If you couldn't read a page, mark its rules "needs verification". Never invent a guideline number, API or requirement.

## 4. Check

**First, may this developer publish it?** An individual developer can't fix this in code, so it comes before everything else:

- Highly regulated services (banking, healthcare, gambling, crypto exchanges): 5.1.1(ix) asks for the legal entity that provides them. Also 3.2.1(viii) for trading and 5.3 for gambling.
- VPN apps: 5.4 requires an organization account.

**Every app:**

- Privacy policy link in the app and in App Store Connect, even when nothing is collected (5.1.1(i))
- A way to contact the developer, and a Support URL (1.5)
- Privacy manifest: required reason APIs, `UserDefaults` included, and third-party SDKs
- Permissions asked when needed, with a specific purpose string, and the app still works after a "no" (5.1.1)
- Only the data a feature needs, and the privacy answers match what the app does
- More than a repackaged website (4.2); no downloaded code that changes features (2.5.2)
- Name, icon, artwork, fonts and content are original or licensed (5.2); name of 30 characters or fewer (2.3.7)
- SDK and deployment target meet today's minimum and the next announced one; scene-based life cycle

**Only if the app has it:**

| The app has | Look up |
|---|---|
| Accounts | Deletion inside the app, no forced login (5.1.1(v)); social login (4.8) |
| Digital purchases, subscriptions | 3.1.1 with restore, 3.1.2; external links differ per storefront (3.1.1(a)) |
| Physical goods, real-world services | 3.1.3(e): not In-App Purchase |
| Content from users, or made by AI for them | Filter, report, block, contact (1.2) |
| Data sent to any third party, AI included | Disclose and get explicit permission (5.1.2(i)) |
| Tracking or ads | App Tracking Transparency (5.1.2(i)) |
| Notifications | 4.5.4 |
| Health or fitness data | 5.1.3, 1.4.1 |
| Children as its audience | 1.3, 5.1.4 |
| Mini apps, chatbots, plug-ins | 4.7 |
| Distribution in the EU | Trader status |

**Release check only:**

- No crashes, placeholder content, dead links or unfinished features (2.1)
- No secret keys in the app; tokens in Keychain; HTTPS; no personal data in logs. These are the studio's own rules
- Demo account and live backend if there is a login; review notes that explain anything a reviewer wouldn't find alone (2.1, 2.3.1)
- Screenshots of the app in use, an accurate description, the age rating answers (2.3)
- Tested on a real iPhone, then in TestFlight

## 5. Report

Two lines first: how many blockers, and the worst one; then whether an individual developer may publish this app, and why. Then this table, blockers first:

| Rule | Status | Evidence | Fix |
|---|---|---|---|
| 5.1.1(i) Privacy policy link | FIX (blocker) | `spec.md` never mentions a policy | Requirement: "Settings has a Privacy Policy row that opens a live page" |

- **PASS:** you saw the evidence, and it is in the row.
- **FIX:** a problem and the change that solves it. For a spec check, word the fix as a requirement ready to paste. Add "(blocker)" when Apple would reject the app or refuse the upload.
- **MANUAL:** only the user can do or confirm it (App Store Connect, trademark search, a real iPhone).

After the table:

1. **Doesn't apply:** the skipped rows of "Only if the app has it", in one line, each with its reason.
2. **Advice, not rejection risks:** Human Interface Guidelines and studio standards, such as 44 pt targets or offline states. Leave this out if the project's own design rules cover them.
3. **Checked:** the pages you read, with today's date and the guidelines' own "Last Updated" date, and what needs verification.

Never promise that Apple will approve the app.

Then ask which fixes to make. In a spec check they become requirements in `spec.md`; after `/studio:to-tickets` has run, they also need an issue.
