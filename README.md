# Ref Coach Pro

Live referee-assessment logger for match observers. Installable PWA that works offline at the field, with optional Google sign-in to sync matches across devices (Firebase).

Live: https://refcoachpro.github.io/Ref-Coach/

## Install on your phone
- **iPhone (Safari):** open the link → Share → *Add to Home Screen*.
- **Android (Chrome):** open the link → ⋮ → *Install app*.

Open it once while online so it caches itself; after that it works with no signal.

## Voice logging
Tap the green mic on the match screen and say the event, e.g. *"foul home team"*, *"yellow card 16 blue team"*, *"goal white team"*, *"AR1 offside no flag correct"*, *"penalty blue correct difficult note keeper took the legs"*. It logs straight away; tap **Undo** on the banner to remove it.
- Cards: "yellow card", "yellowcard", "caution", "booked"; "red card", "redcard", "send off", "sent off", "straight red"; "second yellow" / "second caution".
- Teams: "home team" / "away team" (also home, away, visitors), the team name, or the jersey colour (the colour name shown under each jersey picker on Setup).
- Optional words: official (ref, AR1, AR2, fourth), player number, correct/incorrect/missed, routine/difficult/impossible, CMI, and "note …" for free text.
- Online, the mic uses **Gemini** (Firebase AI Logic, Agent Platform backend, protected by App Check with reCAPTCHA Enterprise): it records a short clip and Gemini returns the incident fields, knowing the team names and jersey colours. Offline it falls back to the phone's built-in recogniser.
- No mic or no signal? Type the same phrase in the note box and press Save (keyboard dictation works too).

## Project layout
```
index.html               markup for all screens
css/app.css              custom styles
css/tailwind.css         compiled Tailwind (generated — don't edit by hand)
js/app.js                UI + match logic
js/store.js              local storage (IndexedDB + localStorage)
js/sync.js               Firebase Auth + Firestore sync
js/firebase-config.js    Firebase web config (leave apiKey empty for local-only mode)
sw.js                    service worker (offline cache)
manifest.webmanifest     PWA manifest
icons/                   app icons
firestore.rules          Firestore security rules (each user only sees their own data)
```

## Data
- Everything saves to the device first (IndexedDB), on every tap. Reloading or the phone killing the app mid-game does not lose the log; the app reopens on the live match.
- When signed in, matches, the saved preset and the lifetime counter sync to Firestore under `users/{uid}/…`. Offline changes queue and upload when signal returns.
- Firestore layout: `users/{uid}/matches/{matchId}` and `users/{uid}/meta/settings`.

## Making changes
1. Edit the files.
2. If you added or changed Tailwind classes, rebuild CSS: `npm install` once, then `npm run build:css`.
3. Bump `VERSION` in `sw.js` (and `APP_VERSION` in `js/app.js`) so installed copies update.
4. Commit and push to `main`; GitHub Pages redeploys in about a minute. Installed apps pick up the new version the next time they're opened (sometimes the second open).

Local preview: `npm run serve` → http://localhost:8080
