# GemTD Goal Planner

A lightweight, 100% read-only Tampermonkey / Violentmonkey overlay for **[Gem Tower Defense](https://www.gemtowerdefense.com/)** (Classic & Season 3). It matches live picks against your custom target priorities, benchmarks Gem Contracts against your current repick cost, and highlights matching tiles directly on the board.

## Install

1. Install [Tampermonkey](https://www.google.com/search?q=https%3A%2F%2Fwww.tampermonkey.net%2F) or [Violentmonkey](https://www.google.com/search?q=https%3A%2F%2Fviolentmonkey.github.io%2F).
2. Click to install: **[Install gemtd\_planner.user.js](https://www.google.com/search?q=https%3A%2F%2Fraw.githubusercontent.com%2Fhezulb%2Fgemtd-goal-planner%2Fmain%2Fgemtd_planner.user.js)**
3. Open [gemtowerdefense.com](https://www.gemtowerdefense.com/) and start or resume a match.

Updates are pulled automatically from this repository via `@updateURL` and `@downloadURL`.

## Features

- **Custom Goals (`⚙ Goals`)**: Set `1T`, `Multi`, or `5X` target modes across `P1`–`P3` priorities, cap concurrent pending sets, and toggle auto-finishing partial board sets (persisted in `localStorage`).
- **Exact 1-Step Downgrade & Combine Matcher**: Supports Classic (`4×`) and Season 3 (`3×`) jump-combines, tracks already-downgraded picks (`↓`) to prevent invalid second downgrades, and clears stale choices once a pick is resolved.
- **Repick & Contract ROI**: Runs a common-random-numbers (CRN) simulation to compare every Gem Contract's expected value per 100g against your current repick cost (`X.X× repick`, `≥N rolls`, or `Repick >`).
- **Interactive Board Highlights**: Hover a match to preview its tiles on the SVG overlay, or click to pin (`📌`) highlights while deciding.
- **Economy & Survival Stats**: Tracks rolling 4-wave gold income, recent leaks, and `Next ♥` life cost.
- **100% Read-Only**: Reads Phaser scene state only—never clicks, mutates game state, or automates gameplay.

## Controls

- Drag the panel header to reposition (clamped to viewport and saved across reloads).
- Press **`Alt+G`** or click the collapse button to toggle the overlay.

## License

[MIT](https://www.google.com/search?q=LICENSE)
