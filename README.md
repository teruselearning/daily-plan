# Daily Plan

Tells you what to do each day; you tap **Done** or **Couldn't**. No server and no database.

- `npm start` builds and opens the app at http://localhost:5180. In Chrome or Edge, use the install icon in the address bar to get a normal Windows app that also opens offline.
- `npm test` checks the plan logic.
- Always use the same browser and address: the data belongs to them.

## Data

CSV files in the browser's private storage, one set per device: `ticks`, `food`, `weight`, `settings`.
Settings > Your data downloads or loads them. Rows are merged by newest `updated_at`.

With Google Drive connected, the files are copied to a `Daily Plan` folder. Each device writes
its own files and reads the others'. The app only has access to files it created (`drive.file`).
The Google client ID goes in `src/config.js`; it is a public identifier, not a secret.

The OpenRouter API key, used for meal calorie and protein estimates (`src/estimate.js`), is kept separately in the browser and is never in the CSV files.

## Publishing

Pushing to `main` tests, builds and publishes to GitHub Pages (`.github/workflows/pages.yml`).

## Changing the plan

- `src/exercises.js`: exercises, videos, plates, workouts and starting loads.
- `src/plan.js`: days, calorie and protein targets, and how targets go up and down.

Targets are recalculated from the ticks, so changing these rules also changes current targets.

Dumbbell routine adapted from
[Muscle & Strength's 5 Day Dumbbell Workout Split](https://www.muscleandstrength.com/workouts/5-day-dumbbell-only-workout-split).
