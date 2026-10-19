# CU on the Loo

Mobile web mock of a Columbia bathroom finder and rating app, built for the COMS W4170 Checkpoint 3 smoke-and-mirrors evaluation.

## Adding or fixing bathrooms (no coding)

All bathroom data lives in **`bathrooms.csv`**.

1. Open `bathrooms.csv` in Excel or Google Sheets (File → Import).
2. Add a row per bathroom you scout, or fix an existing one. Leave `id` blank for new rows; the app makes one.
3. Save/download as **CSV**, keeping the name `bathrooms.csv`.
4. On GitHub, open the repo → **Add file → Upload files** → drop the CSV → **Commit changes**.
5. Vercel redeploys automatically in about a minute.

Don't change an existing row's `id`: ratings are attached to it.

| Column | What to put |
|---|---|
| `id` | Leave blank for new rows. Never change an existing one. |
| `building` | e.g. `Lerner Hall` |
| `floor` | `1`, `2`, … or `B` for basement |
| `where` | Short directions: `Next to the elevator` |
| `gender` | `all-gender`, `women`, `men`, or `unknown` |
| `stalls` | `single`, `multi`, or blank |
| `access` | Blank if anyone can enter; otherwise e.g. `CUID swipe`, `Hartley residents` |
| `lat`, `lng` | Coordinates. In Google Maps, right-click the building and click the numbers to copy them. |
| `notes` | Anything useful. Quote sources. |
| `source` | Where the info came from: `GN map`, `Bwog 2018`, `Scouted` |
| `scouted` | Date your team checked it in person, e.g. `2026-10-20` |

Starting data comes from Columbia's *Gender-Neutral Restrooms: Morningside Campus* map (`GN map`) and Bwog's 2018 "Poopin' in Pupin" article (`Bwog 2018`). Coordinates are approximate (building level), and gender is `unknown` for most Bwog rows. Fix both while scouting.

## Running the study

- Give each participant a personal link: `https://<your-site>/?p=P1`, `?p=P2`, … The code is saved on their phone and attached to their ratings. Never use real names.
- **Download all study data** (every rating, report and "Take me there" tap, with time and participant code): `https://<your-site>/api/ratings?csv=1`

## How it works

- `index.html`, `app.js`: the app (plain HTML/JS, no build step). Map: Leaflet + OpenStreetMap.
- `lib.js`: shared helpers (CSV parsing, rating summaries, input validation).
- `api/ratings.js`: Vercel function that stores events in Upstash Redis (connected through Vercel → Storage).
- Tests: `npm test`
