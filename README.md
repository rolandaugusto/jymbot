# Gym Log Telegram Bot

Logs your gym trainings (muscle group + date) to a local SQLite database.

## Setup

1. Get a bot token from [@BotFather](https://t.me/BotFather) on Telegram (`/newbot`).

2. Install dependencies:
   ```
   npm install
   ```

3. Set your token as an environment variable and run:
   ```
   BOT_TOKEN=your_token_here node index.js
   ```

   Or create a `.env` file and use `dotenv` if you prefer — not wired up by default to keep this minimal.

## Commands

- `/start` — welcome message + command list
- `/log` — shows muscle group buttons, tap one to log it with today's date
- `/history` — last 10 logged trainings, with each entry's id
- `/stats` — total count per muscle group
- `/suggest` — ranks muscle groups by how long ago you trained them, longest ago (or never) first. Session counts cover the last 30 days if you had no break longer than 3 days, otherwise your last 14 logs. Cardio and Full Body are never suggested, but count as training days when looking for breaks
- `/delete` — deletes your most recent entry (undo)
- `/export` — downloads your training history as a CSV file, capped at the last 365 days (about a year) to keep the file bounded in size

## Data

Stored in `gym.db` (SQLite file, created automatically in the project folder).
Table: `trainings (id, user_id, muscle_group, note, trained_at)`.

`user_id` means multiple people can use the same bot and each gets their own log.

Only one entry per user per day: logging again on a day that already has an entry overwrites it (unique index on `user_id, trained_at`).

## Tests

`npm test` runs the unit tests for the suggestion logic (`suggest.js`).

## Customizing muscle groups

Edit the `MUSCLE_GROUPS` array at the top of `index.js`.

## sqlite3 version is pinned

`sqlite3` is pinned to `5.1.7` (not a caret range) instead of the newer `6.0.1`.
`6.0.1`'s prebuilt binary is linked against `GLIBC_2.38`, which is newer than
what most deploy runtimes (including Railway's) provide — it fails at
startup with `version 'GLIBC_2.38' not found`. `5.1.7` predates that
toolchain bump and works on all common deploy targets. Don't bump this
past `5.x` without first checking that the platform's prebuilt binary
matches the runtime's glibc.

## Deploying to Railway

1. Push this folder to a GitHub repo (Railway deploys from GitHub).

2. On [railway.app](https://railway.app), create a **New Project** → **Deploy from GitHub repo** → select this repo.

3. Add environment variables in the Railway dashboard (Variables tab):
   - `BOT_TOKEN` = your token from BotFather
   - `DB_PATH` = `/data/gym.db` (see volume step below)

4. **Add a persistent volume** (important — without this, `gym.db` gets wiped on every redeploy):
   - In the service settings, go to **Volumes** → **Add Volume**
   - Mount path: `/data`
   - This gives you a persistent disk that survives deploys/restarts.

5. Railway auto-detects Node.js and uses `npm start` (the `Procfile` is also there as a fallback for some builders). No web server/port needed — this is a worker process using long polling, not a web service, so you can ignore any "no PORT detected" warnings.

6. Deploy. Check the **Deployments → Logs** tab for `Gym bot is running...` to confirm it started.

### Notes
- Since it uses long polling (`bot.launch()`), there's nothing to expose publicly — no domain/port config needed.
- If you ever want zero-downtime redeploys, Railway restarts the process automatically on crash; Telegraf's polling will just reconnect.
- To update the bot, just push to your GitHub branch — Railway redeploys automatically (the volume persists your data across this).

## Deploying elsewhere

For a VPS instead, run with a process manager like `pm2` (`pm2 start index.js --name gym-bot`) instead of `node index.js`.
