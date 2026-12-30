# How the demo clip was made

`demo/demo.mp4` is nine seconds of a real match in [Xonotic](https://xonotic.org) 0.8.6, a free and open-source shooter (GPL v3 or later), on its map Solarium. Four computer-controlled players fight each other and the camera looks through the eyes of one of them.

Footage of Fortnite, Call of Duty, Counter-Strike or Valorant belongs to the companies that make those games, so none of it is used here.

1. Xonotic was built from its source: https://gitlab.com/xonotic
2. `tools/demo-clip.cfg` was used as `autoexec.cfg`. It sets the weapon (a machine gun with 30 bullets) and hides the panels a spectator normally sees.
3. Small changes were made to the game code: a plain health bar, ammo counter, crosshair and hitmarker; a fence so nobody leaves the yard; the filmed player takes less damage; and the server writes down every bullet with the damage it did.
4. The match was recorded as a replay, then filmed with `cl_capturevideo 1` at 1280x720 and 30 frames a second. The recorder's sound came out 0.17 seconds late, so it was moved back to match the picture.

`tests/demo-truth.json` is the server's own list of bullets, so the tests can compare what Aimprint reads with what really happened. `tests/demo-raw.json` is what Aimprint read from the clip.
