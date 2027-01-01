# Aimprint

A free website that measures your aim from a gameplay clip. Drop in a video from Fortnite, Call of Duty, Counter-Strike 2, Valorant or another shooter. It finds each shot, marks hits and misses, gives your total accuracy, aim, movement and tracking as scores out of 100, each with a rank from Bronze to Unreal, and says what to practise. It can also compare two clips and say which one did better.

Clips are never uploaded. Everything runs in the visitor's browser, so hosting is free and there is no server to look after.

## How it measures

| Step | File |
| --- | --- |
| Finds gunshots in the sound | `js/audio.js` |
| Recognises the game and its ammo number | `js/known.js` |
| Finds the ammo counter, follows it down shot by shot, and reads your own kills in the CS2 and Valorant kill feeds | `js/hud.js` |
| Reads hitmarkers and aim movement | `js/vision.js` |
| Plays the clip and shares the work out to background workers | `js/analyze.js`, `js/signals.js` |
| Finds enemies and their heads | `js/detect-core.js`, `js/detect-worker.js` |
| Reads damage numbers | `js/numbers.js`, `js/digits.js`, `js/read.js` |
| Turns jumpy sightings into one steady box per enemy | `js/track.js` |
| Works out hits, skill scores and advice | `js/score.js` |
| Finds jumps, moving or standing still, Valorant abilities and Fortnite building | `js/moves.js` |
| Moves the wall of game logos in the background | `js/backdrop.js` |
| Ranks, their badges, and which of two clips is better | `js/ranks.js` |
| Compares two clips | `js/compare.js` |
| The box to drop a clip into, used in two places | `js/slot.js` |
| Reads flicks, tracking and distance from a clip for the sensitivity finder | `js/clip.js` |
| Works out a mouse or controller sensitivity from up to 18 answers | `js/sens.js`, `js/finder.js`, `js/mouse.js` |
| The other settings each game has for aiming | `js/extras.js` |
| Runs the 15-second aim test | `js/aimtest.js` |
| The list of games | `js/games.js` |

## Run it on your computer

```
npx serve .
```

## Run the tests

```
npm test
```

## Credits

The enemy finder is a [YOLOX-nano](https://github.com/Megvii-BaseDetection/YOLOX) network (Apache 2.0) trained further for this project on drawn scenes with realistic and blocky characters, plus photos from [COCO](https://cocodataset.org) (see `tools/train-enemy.md`). It is stored as text in `models/` so that any web host will serve it, and runs with [ONNX Runtime Web](https://www.npmjs.com/package/onnxruntime-web) 1.17.3 (MIT). The demo clip is a match recorded for this project in [Xonotic](https://xonotic.org) (GPL v3 or later), as described in `tools/demo-clip.md`.

The game names and logos in `logos/` belong to their owners and are only used to show which games the site works with. Most files come from [dashboard-icons](https://github.com/homarr-labs/dashboard-icons) and other public icon collections. Battlefield, Halo and Free Fire come from Wikimedia Commons and Wikipedia. All were cropped and made smaller.

Aimprint is not connected to any of the games or companies it names.
