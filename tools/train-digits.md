# The damage number reader

`js/digits.js` holds the weights of a small network that tells digits from everything else.
It was trained only on numbers and letters drawn by `digit-samples.html` in 34 open-licence fonts
(from the @fontsource npm packages), over plain shapes and frames of this project's own demo clip.
`train-digits.py` fits the network and writes the file. Both expect paths to be adjusted to your machine.
