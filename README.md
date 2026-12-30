# Aimprint

A free website that measures your aim from a gameplay clip. Drop in a video from Fortnite, Call of Duty, Counter-Strike 2, Valorant or another shooter. It finds each shot, marks hits and misses, gives an accuracy percentage and says what to practise.

Clips are never uploaded. Everything runs in the visitor's browser, so hosting is free and there is no server to look after.

## How it measures

| Step | File |
| --- | --- |
| Finds gunshots in the sound | `js/audio.js` |
| Reads hitmarkers, aim movement and the ammo counter | `js/vision.js` |
| Plays the clip and shares the work out to background workers | `js/analyze.js`, `js/signals.js` |
| Spots enemies with MediaPipe | `js/detect-core.js`, `js/detect-worker.js` |
| Reads damage numbers | `js/numbers.js`, `js/digits.js` |
| Turns jumpy sightings into one steady box per enemy | `js/track.js` |
| Works out hits, skill scores and advice | `js/score.js` |
| Draws the background | `js/rings.js`, `js/embers.js` |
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

Enemy detection uses [MediaPipe Tasks Vision](https://www.npmjs.com/package/@mediapipe/tasks-vision) 0.10.21 and the EfficientDet-Lite0 model, both from Google (the model is stored as text in `models/` so that any web host will serve it) under the Apache 2.0 licence. The demo clip was made for this project with `tools/make-demo.cjs`.

Aimprint is not connected to any of the games or companies it names.
