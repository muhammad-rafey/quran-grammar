# App Store and Google Play release

Checked against both stores' published rules on 2026-12-23. Rules change: recheck the linked pages before submitting.

## Do not submit until these are settled

1. **Public addresses.** The website is live at `https://quran-grammar.659.duckdns.org`. Its `/privacy` and `/support` pages must stay online while the app is on sale. If the address changes, update both store listings and `apiUrl` in `apps/mobile/src/state/error-reports.ts`; installed copies keep sending error reports to the old address.
2. **Contact.** `supportUrl` in `packages/core/src/legal.ts` points at this repository's public issues page. Replace it with an email or contact page if the repository becomes private.
3. **Real devices.** Test a release build on at least one iPhone, one iPad and one Android phone.

## Quran.com content

Owner decision, 2026-12-23: keep the bundled Quran.com text and translations as they are. The owner states that the translations' publishers allow free use. No written permission is on file. Syncing with Quran.com may be added later.

The [Quran Foundation developer terms](https://api-docs.quran.foundation/legal/developer-terms/) are separate from the publishers' permission: they limit stored content to one week unless it is kept current through Content Sync. Apple can ask for proof of permission ([5.2.2](https://developer.apple.com/app-store/review/guidelines/)), so keep links or messages that show it.

## Fonts

Al Qalam Quran Majeed and Jameel Noori Nastaleeq: the owner stated on 2026-12-23 that permission for both was received by email. Keep those emails, because either store can ask for them. The emails are not in this repository.

## Build and submit

Expo's build service signs both apps and builds iOS without a local Xcode. From `apps/mobile`, signed in to an Expo account:

```sh
npx eas-cli@latest init                                      # once: links the Expo project
npx eas-cli@latest build --profile preview --platform android  # APK for testing on a phone
npx eas-cli@latest build --profile production --platform all   # .ipa and .aab for the stores
npx eas-cli@latest submit --profile production --platform ios      # App Store Connect / TestFlight
npx eas-cli@latest submit --profile production --platform android  # Play internal testing, as a draft
```

`eas init` adds the project ID to `app.json`; commit it. Build numbers are kept by Expo and increase on every production build. Raise `expo.version` for each public release. The content database is unpacked during the build by the `eas-build-post-install` script. Google requires the very first Android upload to be made by hand in Play Console.

The identifier `org.qurangrammar.app` can never change after the first upload on either store.

## Form answers

These describe the app as it is now: no accounts, ads, analytics or purchases. Its only network request is an error report without personal data (`packages/core/src/error-report.ts`). Update these answers, `packages/core/src/legal.ts` and `ios.privacyManifests` in `apps/mobile/app.json` before adding any.

| Question | Answer |
| --- | --- |
| Privacy policy | `https://quran-grammar.659.duckdns.org/privacy` |
| Support address (Apple) | `https://quran-grammar.659.duckdns.org/support` |
| App Privacy (Apple) | Data collected: Diagnostics → Crash Data and Other Diagnostic Data. Purpose: App Functionality. Not linked to the user. Not used for tracking |
| Tracking (Apple) | No |
| Data safety (Google) | Collected: App info and performance → Crash logs and Diagnostics. Not shared. Purpose: App functionality. Encrypted in transit. Required (no switch in the app). Reports hold nothing that identifies a person, so there is no deletion request to offer; they are deleted after 90 days |
| Encryption (Apple) | None beyond the operating system's; already declared in the app |
| Sign-in needed for review | No |
| Ads / in-app purchases | None / none |
| Age rating | Answer "None" or "No" throughout; expected result 4+ and Everyone |
| Target audience (Google) | 13 and over. Including younger ages brings in Google's Families policy |
| Category | Education |
| Third-party content rights (Apple) | Contains third-party content. The publisher confirms the rights personally |
| Trader status (EU) | The publisher must declare this personally |

## Listing text

**Name** (30 characters at most; must be free on the App Store): Quran Grammar in Urdu

**Subtitle** (Apple, 30): Word-by-word Quran study

**Short description** (Google, 80): Study Quran grammar word by word in Urdu: roots, verb forms, topics and practice

**Keywords** (Apple, 100): arabic,nahw,sarf,irab,morphology,root,surah,ayah,juz,tarjuma,islam,learn,verb,noun,quiz

**Description**

> Understand the Quran one word at a time.
>
> Tap any word to see its Urdu meaning, its root, how it is formed and its role in the sentence. All 114 Surahs are included and work without the internet.
>
> • Urdu meaning and word type for each word
> • Roots, verb forms and words that share a root
> • Grammar topics with examples from the Quran
> • Multiple-choice practice with explanations
> • Urdu translations of each ayah
> • A choice of Quran and Urdu fonts, adjustable text size, light and dark
> • Buttons and menus in English or Urdu
>
> No account, no ads and no tracking.
>
> Grammar data: Quranic Arabic Corpus. Text and translations: Quran.com.

**Review notes** (Apple): The app needs no sign-in and works offline. Study content is in Arabic and Urdu; the menus are in English. Tap a word on the Study tab to open its grammar, or open the Grammar tab for topics and practice.

## Pictures

| Store | Needed |
| --- | --- |
| Apple | iPhone screenshots at 1206 × 2622 and 13-inch iPad screenshots at 2064 × 2752, at least one of each ([sizes](https://developer.apple.com/help/app-store-connect/reference/app-information/screenshot-specifications/)). The iPad set is required because the app supports iPad |
| Google | 512 × 512 icon, 1024 × 500 feature graphic, at least two phone screenshots; four for tablets ([sizes](https://support.google.com/googleplay/android-developer/answer/9866151)) |

Take screenshots from the phone app itself, not the website.
