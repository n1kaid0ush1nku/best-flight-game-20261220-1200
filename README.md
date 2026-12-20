# Aurora Ridge Flight

[![make.fun](https://make.fun/badge/best-flight-game-20261220-1200.svg)](https://make.fun/bounty/best-flight-game-20261220-1200?utm_source=github&utm_medium=readme&utm_campaign=best-flight-game-20261220-1200)
[![rank](https://make.fun/badge/best-flight-game-20261220-1200/n1kaid0ush1nku/best-flight-game-20261220-1200/rank.svg)](https://make.fun/bounty/best-flight-game-20261220-1200/leaderboard?utm_source=github&utm_medium=readme&utm_campaign=best-flight-game-20261220-1200)
[![reward](https://make.fun/badge/best-flight-game-20261220-1200/n1kaid0ush1nku/best-flight-game-20261220-1200/reward.svg)](https://make.fun/bounty/best-flight-game-20261220-1200?utm_source=github&utm_medium=readme&utm_campaign=best-flight-game-20261220-1200)

Entry for the [make.fun bounty](https://make.fun/bounty/best-flight-game-20261220-1200).

An original chase-view flight game for the make.fun "best flight game" bounty.

Thread 12 glowing sky rings strung over a procedural mountain valley — snow
ridges, pine slopes, a river, drifting clouds — then line up, flare, and land
on the lit runway. Instruments are live: compass tape, airspeed and altitude
gauges, throttle, attitude indicator, next-objective arrow, stall warning.

## Controls
- W/S or ↑/↓ — pitch
- A/D or ←/→ — bank and turn
- Shift / Ctrl — throttle up / down
- Space — boost (contrails)
- Mouse hold / touch drag — steer toward the pointer
- P — pause · R — restart · Enter — start

Score comes from rings (faster = more), a landing bonus, ring count, and time.
Best score is kept in localStorage. Engine hum and chimes are procedural
WebAudio; there are no external assets and no network requests.

## Run
Serve `game/` with any static HTTP server and open `index.html`.
`?shot=start|play|landing|end` stages the screenshot scenes in `screenshots/`.

MIT licensed. Built with the make.fun game kit starter (`main.ts`,
`vendor/makefun-game.ts` unchanged).
