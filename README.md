# GemTD Goal Planner

A fast, lightweight, 100% read-only Tampermonkey / Violentmonkey overlay for **[Gem Tower Defense](https://www.gemtowerdefense.com/)** (Classic & Season 3). It evaluates live 5-gem rolls against your custom target priorities, benchmarks Repick and Gem Contract hit odds via Common Random Numbers (CRN), and highlights matching tiles directly on the board.

## Install

1. Install [Tampermonkey](https://www.tampermonkey.net/) or [Violentmonkey](https://violentmonkey.github.io/).
2. Click to install: **[Install `gemtd_planner.user.js`](https://raw.githubusercontent.com/hezulb/gemtd-goal-planner/main/gemtd_planner.user.js)**
3. Open [gemtowerdefense.com](https://www.gemtowerdefense.com/) and start or resume a match.

Updates are pulled automatically from this repository via `@updateURL` and `@downloadURL`.

## Features

- **Custom Goal Priorities (`⚙ Goals`)**: Configure `Off`, `1T` (1-turn), `5X` (start multi-turn only on Perfect), or `Multi` across `P1`–`P3` priorities for Paragons, Great Gems (`6X`), Combo Slates, and Specials. Cap concurrent pending sets (`Max Pending Sets`) and toggle auto-finishing partial board sets (persisted in `localStorage`).
- **Exact 1-Step Downgrade & Combine Matcher**: Evaluates exact matches, `2×` combines, and mode-aware double-jump combines (`4×` in Classic, `3×` in Season 3)—including Great Gems and downgrade-assisted combines. Tracks already-downgraded picks (`↓`) to prevent invalid second downgrades and clears choices once a pick is locked.
- **Mid-Pick 1-Turn Placement Alerts**: While placing picks 1–4, alerts you whenever a configured 1-turn goal (Paragon, Great Gem, Special, or Combo Slate) is 1 gem away so you can be mindful of placement for the rest of your picks.
- **Fast CRN Repick & Gem Contract Odds**: Runs a Common Random Numbers (CRN) simulation to show your probability of beating the current best pick (`Beat %`, `P1`, `Any 1T`, `Finish Set`, `Any Goal`) and benchmarks every Season 3 Gem Contract (`Attune`, `Perfect Writ`, `Slate Kit`) against your current repick cost (`X.X× repick`, `≥N rolls`, or `Repick >`).
- **Interactive SVG Board Highlights**: Hover any matching choice card to preview its pick and board tiles on the game canvas, or click to pin (`📌`) highlights while deciding.
- **Economy & Survival Tracker**: Tracks rolling 4-wave positive gold income, per-wave life leaks, current-wave leaks, and live/estimated `Next ♥` life cost.
- **100% Read-Only**: Reads Phaser scene state only—never clicks, mutates game state, or automates gameplay. Automatically re-hooks when starting a new match.

## Controls

- **Drag** the panel header to reposition (clamped to viewport and saved across reloads).
- Press **`Alt+G`** or click **`−` / `+`** to collapse or expand the overlay.
- **Hover** a match card to preview tiles; **click** to pin/unpin board highlights.

## License

[MIT](LICENSE)
