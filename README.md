# ChronoLens Android

Native-powered obsidian-glass Android companion & time tracker for **[ChronoLens](https://github.com/Kanoel7/ChronoLens)**.

## Features
- **Automatic Android App Tracking (`UsageStatsManager`)** — passively records foreground app sessions with a 7-day automatic backfill upon granting Usage Access, plus 15-minute `WorkManager` background harvesting.
- **Native SQLite Storage (`chronolens.db`)** — fast local storage for both your Android activity and synced Windows PC history.
- **Unified Device Switcher (`Все | ПК | Android`)** — switch seamlessly between combined PC+Phone activity, PC-only, or Android-only across all views.
- **5-Tab Obsidian Glass Mobile UI** with smooth spring animations and haptic feedback:
  1. **Сегодня** — Focus Pulse balance bar (PC vs Android), dominant-on-top hourly stacked bars (`Tags / Apps`), AI Auto-Tag, and Top Apps.
  2. **Timeline** — Vertical Flow calendar timeline by tags with side-by-side PC & Android columns + Quick Tag `+` sheet.
  3. **Stats** — Desktop-parity `7d / 30d / 90d / 1Y / All`, `Tags / Apps`, `Bars / Line`, with the dominant tag/app always stacked at the top of each bar.
  4. **Insights** — Selectable period averages, Deep Work, Peak Focus Hour, 24-hour average stacked profile, and AI Period Recap.
  5. **Sync & More** — **Google Drive Sync** (conflict-free `ChronoLens/` folder), **Direct Wi-Fi LAN Sync** (zero cloud config, instant pairing with PC), plus full **Tags & Rules**, **Search**, and **Settings**.
- **AI Auto-Tagging & Period Recap** — supports both ChatGPT OAuth PKCE and OpenAI/OpenRouter API keys.

## Free Sync Architecture (No Paid Server Needed)
1. **Direct Wi-Fi LAN Sync:** Open Desktop ChronoLens → *Settings → Mobile & Cloud Sync* → click **Copy Code** → paste into Android ChronoLens → *Sync* tab. Both devices exchange data directly over home Wi-Fi.
2. **Google Drive Sync:** Both apps write only their own `day-<deviceId>-YYYY-MM-DD.json` files inside a private `ChronoLens/` folder on your personal Google Drive (`drive.file` scope) — 0$ forever, zero merge conflicts.

## Building from Source
```bash
npm install
npm run typecheck
npm test
npm run build
npx cap sync android
cd android && ./gradlew assembleRelease
```
