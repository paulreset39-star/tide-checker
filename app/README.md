# Tides iPhone app

The iPhone app is the same page as the website (`../index.html`, `../css`, `../js`), packaged with Capacitor, plus native parts in `ios/App`:

- `App/TideNative.swift`: haptics, location, alerts, and passing saved spots to the widgets
- `App/MapScreen.swift`: the station map
- `TideWidget/`: Home Screen and Lock Screen widgets (iOS 17 or later; the app itself runs on iOS 16)
- `Shared/`: the data format both use, and the privacy manifest

Tests: `npm test` (offline) and `npm run test:live` (compares with NOAA).

## On your Mac (first time)
1. Install Xcode from the Mac App Store and open it once.
2. Install Node.js 24 or newer from https://nodejs.org
3. In Terminal:
   ```
   git clone https://github.com/paulreset39-star/tide-checker
   cd tide-checker/app
   npm install
   npm run sync
   npm run open
   ```
4. In Xcode, click **App** in the left sidebar → **Signing & Capabilities** → pick your Team (your Apple ID).
   If Xcode says the bundle ID is taken, change `com.paulreset39.tides` to something unique.
5. Choose an iPhone simulator at the top and press ▶ to try it.

## TestFlight (needs the $99/year Apple Developer Program)
1. Create the app at https://appstoreconnect.apple.com → Apps → + with the same bundle ID.
2. In Xcode, pick **Any iOS Device**, then **Product → Archive** → **Distribute App** → **TestFlight & App Store**.
3. In App Store Connect → TestFlight, add your friend as a tester by email. He installs the TestFlight app and accepts the invite.

## After changing the website
Run `npm run sync` again, raise the build number on both the App and TideWidget targets, then archive a new build in Xcode.
