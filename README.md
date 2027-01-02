# Far Road

A calm, endless open-world driving game that runs in the browser. Every map is generated from a number, and the land changes about every 10 km: mountains, forest, meadow, desert, canyon, autumn woods, coast, snow, modern city, village, plains, ocean road and highway.

Fifty original cars in ten families, modelled in Blender with the scripts in `blender/`. No real brands or copies of real cars.

There are three ways to play. Free drive has no goal. Race puts you on a random stretch of road, at a random hour and in random weather, against five computer drivers in cars that match yours. Time run gives you a random place to reach before the clock runs out.

The lighter graphics presets, which phones and computers without a graphics card start on, use the `cars/lite-*` models: the same cars with the hidden parts left out and the body in one piece, made by `blender/lod.mjs`.

Built with Three.js. The ground, leaves, trees, bushes and stones are modelled by the scripts in `blender/` too: `bake.py` photographs patches of modelled grass, gravel, leaves and asphalt from above, `leaves.py` does the same for twigs, and `flora.py` grows the plants. Nothing is scanned or taken from elsewhere. Buildings, sky, clouds and sounds are generated in code.

`index.html` is the game, `cars/` holds the car models and `tex/` the land's pictures and plants. It needs a web server, such as GitHub Pages, because the cars are fetched as you pick them. The readable code is in `src/`, and `sh build.sh` rebuilds `index.html` from it.

Three.js is MIT licensed, copyright the three.js authors.
