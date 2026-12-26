# FLP Staff

Android app for the teachers, staff and admins of the schools and coachings in the FLP LMS
(`FLP-LMS-API`). React Native CLI 0.88, like the student app next to it.

- **Staff**: log in with email and password or with a code sent on WhatsApp, mark attendance and check out at the office, see their
  history, edit their profile, change their password.
- **Admins**: check who marked attendance and from where, confirm it or mark it as fake; change the
  attendance settings and the email and WhatsApp accounts.

Who sees what comes from the access rules the API sends with `/me`. The API decides whether
somebody is at the office. The app sends the position, and whether a fake location app is in use
(`LocationModule.kt`).

## Develop

```sh
npm install
npm test && npm run typecheck && npm run lint
npm start
npx react-native run-android --extra-params "-PreactNativeArchitectures=x86_64"   # emulator
```

A development build uses the API on your computer (`http://10.0.2.2:8000/api`), a release build the
live one. Both are in `src/config.ts`.

## Build an APK

1. Raise `versionCode` and `versionName` in `android/app/build.gradle`, and `version` in `package.json`.
2. Point `~/.gradle/gradle.properties` at the release key (once per computer):
   `FLP_STAFF_SIGNING_PROPERTIES=/path/to/keystore.properties`
3. `cd android && ./gradlew assembleRelease`

The APK is `android/app/build/outputs/apk/release/app-release.apk`.

**Keep the release key safe, and out of this repository, which is public.** Phones only install an
update that is signed with the same key. Without it everybody has to remove the app first.
