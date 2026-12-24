# Local Android APK and simulator commands

Use Node.js 24 and run `npm ci` from the repository root first. These commands do not require an Expo account, EAS cloud build or store account.

## Build an installable test APK

Install Android Studio, JDK 17 or newer, Android SDK Platform 36, Android Build-Tools 36 and Android Platform-Tools. Accept the Android SDK licenses through SDK Manager. Set `ANDROID_HOME` and `JAVA_HOME` if they are not detected automatically. The helper checks common Android Studio and Homebrew installation locations without changing system settings.

```sh
npm run build:android:apk
```

The result is `build/quran-grammar.apk`, with a SHA-256 checksum and build metadata beside it. `build/` is ignored by Git and Docker. Install it on a connected Android device or emulator:

```sh
adb install -r build/quran-grammar.apk
```

This is a release-variant APK with bundled JavaScript and assets, signed with Expo's debug key for local testing. It works without Metro or Expo Go. It is not configured or signed for Play Store distribution. Its default ABIs are `arm64-v8a` and `x86_64`, covering modern Android phones and 64-bit emulators. The first native build can take several minutes and download Gradle, Maven artifacts or Android native tools; later builds reuse caches.

The command synchronizes `apps/mobile/android/` with Expo Prebuild before each build, including changes to the launcher icons and app config. It explicitly passes `--no-clean` (SDK 57 otherwise cleans by default), retaining the native directory and build caches. Existing incomplete projects or custom release-signing configurations are rejected before synchronization. Keep native customizations in app config/config plugins; native directories stay ignored.

Expo SDK 57 requires Reanimated 4.5.1 with Worklets 0.10.1. The root override keeps Expo Router's transitive Reanimated dependency on that same version: allowing a second Reanimated 4.7.x copy selects an incompatible Worklets requirement and fails native compilation. Preserve this SDK-compatible pair until deliberately upgrading the Expo SDK, and check the dependency tree with `npm ls react-native-reanimated react-native-worklets` after dependency updates.

## API configuration

All content is bundled in the APK. It uses the API only to send error reports, by default to the public website, so a test APK writes into the real log. To send them elsewhere, set the origin (HTTPS, because Android blocks cleartext HTTP in a standalone APK):

```sh
EXPO_PUBLIC_API_URL=https://test.example npm run build:android:apk
```

The build also reads Expo's production `.env` files in `apps/mobile/`; an existing shell value takes precedence. Public client environment values are bundled into the APK and must not contain credentials.

## Development

```sh
npm run dev:web
npm run dev:android
npm run dev:ios
```

Run the command for the platform you want. Web starts Vite and the API. The mobile commands start Metro in Expo Go mode and launch the selected emulator/simulator, reusing an existing healthy Quran Grammar API or starting one. A different service on the API port causes a clear error rather than being stopped. Ctrl+C closes the Metro/API processes started by that command; reused services remain running.

A development build sends error reports only when `apps/mobile/.env` or a shell environment value sets `EXPO_PUBLIC_API_URL`. From the Android emulator the host computer is `http://10.0.2.2:4000`, from the iPhone simulator `http://127.0.0.1:4000`; physical phones need a reachable LAN or HTTPS origin. Set `PORT` to change the API port.

Expo Go has every native module of the app except `modules/text-drawing`, which corrects Nastaliq text on iOS, and gives fast development iteration. It is separate from the standalone test APK. Testing project-specific native behavior requires a real build.

Extra Expo CLI arguments can follow `--`, for example `npm run dev:android -- --port 8091` when another project already uses Metro's default port.

## Optional build controls

```sh
npm run build:android:apk -- --check
npm run build:android:apk -- --prepare
APK_ABIS=arm64-v8a APK_GRADLE_WORKERS=2 npm run build:android:apk
```

`--check` validates installed tooling without changing a native project. `--prepare` synchronizes Android config and launcher icons but does not compile an APK. `APK_ABIS` selects architectures; `APK_GRADLE_WORKERS` limits parallel Gradle workers. If a build fails, no old APK is reported as a new success and the previous successful output remains available.

Workflow references: [Expo SDK 57](https://docs.expo.dev/versions/v57.0.0/), [local development builds](https://docs.expo.dev/guides/local-app-development/), and [local release builds and store signing](https://docs.expo.dev/guides/local-app-production/).
