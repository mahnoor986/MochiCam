# MochiCam ♡

A kawaii pastel photobooth **website**, starring **mochi** the bunny. Open it in any browser, take single shots
or 4-cut strips, pick a filter and a frame, and keep everything in a cute gallery.

Built with Expo (SDK 58, web only), React Native Web, TypeScript and Expo Router. The approved design lives in
[`design/mochicam.html`](design/mochicam.html).

## Run it on your laptop

You need Node.js 20+.

```bash
npm install
npm run web          # dev server at http://localhost:5173
```

The camera only works on `localhost` or on `https://` pages, so use the localhost address above. Allow the camera
when the browser asks.

On Windows PowerShell, if `npm.ps1 cannot be loaded because running scripts is disabled`, use `npm.cmd run web`.

## Build and check the production site

```bash
npm run build        # static site into dist/
npm run serve        # serves dist/ at http://localhost:8081
npm run typecheck
npm run lint
npm run test:e2e     # Playwright tests (see below)
```

### End-to-end tests

`npm run test:e2e` builds the site, serves it, and drives it in Chrome with a fake webcam: onboarding, camera,
filters, single shots, 4-cut strips, downloads, gallery, storage, privacy, and the phone/laptop layouts at six
window sizes. The tests are in [`e2e/`](e2e/). They use the Chrome installed on your computer; on a machine without
it run `npx playwright install chromium` and set `PW_CHANNEL=` (empty). `npx playwright show-report` opens the
last report.

## Put it online (Vercel)

Import the repo in Vercel. [`vercel.json`](vercel.json) sets the build (`npm run build`), the output folder (`dist`)
and a rewrite so reloading a page like `/gallery` still opens the app. Vercel serves over HTTPS, which the camera
needs. Every push to `main` redeploys.

## How it works in the browser

- **Camera:** `expo-camera` (browser `getUserMedia`). Front camera preview is mirrored like a selfie.
- **Filters:** baked onto a canvas when you take the photo ([`src/lib/bake.ts`](src/lib/bake.ts)).
- **Strips:** the strip view is snapshotted to a jpeg with `html-to-image` ([`src/lib/exportStrip.ts`](src/lib/exportStrip.ts)).
- **Share / save:** phones get the browser share sheet; laptops download a `.jpg` ([`src/lib/share.ts`](src/lib/share.ts)).
- **Storage:** everything stays in the browser's IndexedDB. Nothing is uploaded anywhere. Clearing site data
  (or using another browser or device) means an empty gallery, so download what you want to keep.
- **Responsive:** phones and narrow windows (under 900px) get the single-column phone layout, centered in a 480px column on medium windows. Laptops (900px and up, content up to 1280px) get desktop layouts: home with the hero beside the controls, the camera as a landscape preview with a side panel, the strip editor with the strip beside its controls, and a wider gallery grid. The breakpoint lives in [`src/theme.ts`](src/theme.ts) (`WIDE_MIN`).
- **Haptics:** a small buzz on Android Chrome; silently skipped elsewhere.

**To replay the first visit** (camera + name): clear the site's data in the browser (padlock icon → Site settings).

## Project map

```
src/
  app/                 screens (Expo Router: every file is a route)
    _layout.tsx        fonts, centered column, app state, toast + hearts providers
    index.tsx          splash
    permissions.tsx    camera permission (first visit)
    name.tsx           "what should we call you? ♡" (also ?edit=1 from home)
    home.tsx           greeting, hero, booth mode, start booth, gallery card
    camera.tsx         live camera, filters, countdown, single + 4-cut capture
    strip/[id].tsx     strip result: frames, toggles, caption, auto-save, share/download
    gallery.tsx        grid, full view, delete sheet, empty state
  components/          Mochi, PillButton, IconButton, ModeToggle, FilterChip, ShutterButton,
                       Countdown, FlashOverlay, Toast, FloatingHearts, Card, Badge, Switch,
                       StripFrame, FrameBackground, BottomSheet, Sparkle, Cloud, Blob, …
  lib/                 storage (IndexedDB), filters, frames, bake (canvas), exportStrip (html-to-image),
                       share, haptics, files, dates
  state/AppState.tsx   name, first-launch flag, booth mode, gallery index
  theme.ts             design tokens: colors, type, radii, spacing, layout, shadows, motion
```
