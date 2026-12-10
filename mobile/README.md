# Ledgerly for Android

The Ledgerly web app (`../public/`) packed into an Android app with
[Capacitor](https://capacitorjs.com/). The app's screens are inside the APK;
every `/api/` request goes to the deployed Ledgerly server set in
`ledgerly.config.json`, so accounts, records and the database are the same
as on the website.

## What differs from the website

`native.js` is added before `app.js` in the APK only. It:

- sends `/api/` requests to `apiBase` through Capacitor's native HTTP, which
  keeps the sign-in cookie on the phone (no server change, no CORS);
- answers like `public/service-worker.js` when there is no connection, so the
  offline queue works the same;
- turns off the service worker and the install prompt;
- opens the wallet apps by Android package name, saves exports with the share
  screen, and prints through Android's print screen (`LedgerlyPrintPlugin.java`);
- opens Terms and Privacy in the phone's browser.

`app.js` only calls these when `window.LedgerlyNative` exists, so the website
behaves as before.

Not in the app yet: sharing a screenshot from a wallet app straight into
Ledgerly (the website's share target). Pick the screenshot from inside Ledgerly
instead.

## Build the APK

Needs Node, Java 21 and the Android SDK (platform 37, build-tools 37). On this
computer they are portable installs in `D:\Android\jdk21` and `D:\Android\sdk`;
set `JAVA_HOME` and `ANDROID_HOME` to use others.

```bash
cd mobile
npm install
npm run apk
```

The APK is `android/app/build/outputs/apk/debug/app-debug.apk`. The version
comes from `APP_VERSION` in `public/app.js`, so bump that as usual.

`npm run sync` rebuilds `www/` and copies it into the Android project without
building, for opening `android/` in Android Studio.

## Install on a phone

Copy the APK to the phone, open it, and allow installing from that source when
Android asks. To update, install the newer APK over the old one.

The debug APK is signed with this computer's debug key
(`%USERPROFILE%\.android\debug.keystore`). An update only installs over the old
app if it is signed with the same key, so keep a copy of that file. Building on
another computer means uninstalling the old app first.

## Pointing at another server

Change `apiBase` in `ledgerly.config.json` to the server's address, with no
trailing slash, then `npm run apk`. It names the Netlify address (see the main
README). An APK built before the move still talks to the old Cloudflare server
until a new one is installed over it.
