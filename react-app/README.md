# CU on the Loo (React + Firebase)

Final implementation for COMS W4170 Checkpoint 5. CU on the Loo helps Columbia students find a nearby bathroom that is clean, has no line and has toilet paper, using ratings other students posted in the last 3 hours.

## Links

- StackBlitz project: https://stackblitz.com/github/LuluLizzy8/CUontheLoo/tree/final/react-app
- Working preview: https://stackblitz.com/github/LuluLizzy8/CUontheLoo/tree/final/react-app?view=preview (takes about 30 s to install and start; the app shows in the right-hand pane)

## Open and run

**StackBlitz (supported path):** open the StackBlitz link above. It installs and starts the app on its own, and the preview shows on the right.

**Local (optional):**

```
cd react-app
npm install
npm run dev
```

`npm test` runs the logic tests and `npm run build` makes a production build.

The Firebase web config is in `src/firebase.js`. It isn't a secret: Firebase web keys are public by design, and `firestore.rules` controls what anyone can read or write. If Firestore can't be reached, the app still shows the map and the bathroom list, with a "Ratings are offline" notice.

## Core screens

1. **Home:** "Where are you?" (building and floor, with a suggestion from GPS), the best pick near you, filters (no line, all-gender, single stall, no swipe needed), a map and a ranked list.
2. **Bathroom detail:** where it is, the current clean / line / toilet paper status from the last 3 hours, recent ratings, Take me there, and Report: out of toilet paper.
3. **Rate:** three one-tap questions (how clean, any line, toilet paper), then Post rating.

Each screen tells the user what the data is doing:

- **Loading:** "Loading bathrooms…" before the list arrives, and "Loading live ratings…" until Firestore answers.
- **Saving:** the Post rating and Report buttons switch to "Posting…" / "Sending…" and turn off, so a tap can't be sent twice.
- **Success:** "Thanks for rating" / "Reported. Thanks!" toasts. A new rating shows up on every open phone right away, through a live Firestore listener.
- **Failure:** "Couldn't load bathrooms…", "Ratings are offline. Showing locations only." and "Couldn't send. Check your connection and try again." Your answers are kept, so you can try again.

## Backend

- **Firestore** (team-owned Firebase project, no billing set up) holds one `events` collection: `go` (Take me there), `rate` and `report` events. The summary on each screen is worked out from the events of the last 3 hours.
- **Firebase project:** `cu-on-the-loo-ed2e7`, on the Spark plan (no billing). Database: Firestore, `(default)`, location nam5 (US).
- **`firestore.rules`** lets anyone read and add events, and nobody edit or delete them. Each new event is checked for shape and allowed values and must carry the server timestamp. These rules are published in Firebase console → Firestore → Rules. They're production rules, so they don't expire the way test-mode rules do after 30 days.
- No Authentication: ratings are anonymous by design, so students rate in one tap. Study links like `?p=P3` attach a participant code and never a name.
- **Bathroom data** is `public/bathrooms.csv`, which the team keeps up to date in a spreadsheet (see the root README for how).

## Tools

React 18, Vite 5, Firebase JS SDK 10 (Firestore), Leaflet 1.9 with OpenStreetMap tiles, StackBlitz, and Node's built-in test runner.

## Acknowledgments

- Bathroom locations: Columbia University's *Gender-Neutral Restrooms: Morningside Campus* map, and Bwog's 2018 article "Poopin' in Pupin". The team checks entries in person.
- Map tiles © OpenStreetMap contributors (ODbL). Map library: [Leaflet](https://leafletjs.com) (BSD-2).
- [React](https://react.dev) (MIT), [Vite](https://vitejs.dev) (MIT), [Firebase](https://firebase.google.com) (Apache-2.0).
- AI assistance: see `../docs/ai-process-note.md`.
