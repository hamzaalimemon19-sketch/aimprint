# The enemy finder

`models/enemy.txt` is an ONNX network, stored as base64 text. It takes a 416 x 416 picture (BGR, 0 to 255)
and returns 3549 boxes as `centre x, centre y, width, height, sureness, body, head`.

It starts from the published YOLOX-nano weights. `enemy-samples.html` draws random shooter scenes with rounded
and blocky characters, walls, a gun in hand, muzzle flashes and screen text. A second, colour-coded render gives the
exact box around each visible body and head. Those scenes are mixed with COCO val2017 photos, with and without people,
so it keeps knowing real shapes and learns what is only scenery. No game footage was used for training.

`train-enemy.py` holds the training loop and the export. Paths need adjusting to your machine.
