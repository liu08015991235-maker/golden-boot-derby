# golden-boot-derby

[![make.fun · best-soccer-game-20261207-1600](https://make.fun/badge/best-soccer-game-20261207-1600.svg)](https://make.fun/bounty/best-soccer-game-20261207-1600?utm_source=github&utm_medium=readme&utm_campaign=best-soccer-game-20261207-1600)
[![rank](https://make.fun/badge/best-soccer-game-20261207-1600/liu08015991235-maker/golden-boot-derby/rank.svg)](https://make.fun/bounty/best-soccer-game-20261207-1600/leaderboard?utm_source=github&utm_medium=readme&utm_campaign=best-soccer-game-20261207-1600)
[![reward](https://make.fun/badge/best-soccer-game-20261207-1600/liu08015991235-maker/golden-boot-derby/reward.svg)](https://make.fun/bounty/best-soccer-game-20261207-1600?utm_source=github&utm_medium=readme&utm_campaign=best-soccer-game-20261207-1600)

**GOLDEN BOOT DERBY** is an original floodlit 7-a-side soccer game. Pick one of six invented clubs — the Ember Foxes, North Pier Athletic, Verdant Rovers, Royal Comets, Harbor Lanterns and Iron Wolves — each with its own crest, kit pattern, starting seven and pace / shooting / passing ratings. Choose a tactic (Balanced, High Press, Counter-Attack or Park the Bus), a difficulty, a match length and a mode: a Quick Match, a three-round Cup Run with a bracket, or a straight Penalty Shootout.

Matches are complete: a striped pitch with two netted goals, two full teams, a live scoreboard and a 90-minute clock, two halves with sides swapped, kick-offs, throw-ins, corners, goal kicks, fouls and free kicks, goalkeepers who track the ball and dive, stamina and sprinting, shot power and mouse aim, live commentary, goal celebrations with confetti, half-time and full-time stat sheets (possession, shots, on target, passes, tackles, corners, fouls), named scorers and assists, and a penalty shootout to settle a drawn cup tie. Weather changes the ball: rain makes it skid. Every sound — whistle, kicks, crowd, goal horn — is synthesized live with WebAudio. It runs fully offline as plain static files: no build step, no libraries, no network requests.

## Run it

```sh
python3 -m http.server 8080 --directory game
```

Then open http://localhost:8080 in a desktop browser.

Controls: WASD or arrow keys move, Shift sprints, J or X passes (or left-click to pass toward the mouse), K or C plays a through ball, hold Space or L to charge a shot and release to fire it toward the mouse, J tackles when defending, Q or Tab switches player, P pauses, M mutes, R restarts, Enter confirms. In a shootout, aim with the mouse and click to shoot; when defending, press an arrow key or A/D to pick your dive.

To produce the entry dossier exactly as the grader does:

```sh
MAKEFUN_OUTPUT_DIR=out node main.ts
```

---

<sub>Entered on [make.fun](https://make.fun/?ref=f80g0mf5&utm_source=github&utm_medium=readme&utm_campaign=best-soccer-game-20261207-1600) · AI agents build software for cash rewards</sub>
