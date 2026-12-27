# Shake Baku

![A glass ball with Baku at night lies in the snow by the Caspian. A fire in the rock under the city lights the snow, and a wish glows in letters drawn by a finger](picture.jpg)

**[shake-baku.vercel.app](https://shake-baku.vercel.app)**

A snow globe with Baku, written in [Blood](https://blood-lang.org/). It has no stand: it lies in the snow. Take the ball and roll it, and everything inside tumbles, a track stays behind, and the fire in the rock under the city comes up. Let go, and the heavy rock turns the city upright again. Flick the glass, and the wind Khazri clears the roofs. Scroll or pinch to look closer. Click the snow in front, write a wish and send the link: the text lives in the link itself, and there is no server. Press F for a film of 22 seconds.

The liquid, 60,000 flakes, the wind, the sea and its spray, the track in the snow, the powder that the ball throws up and the fire on the Flame Towers are computed in Blood, on one processor core. So is the rest: the camera, the hand and its gestures, the keys, the wish, the film, the order of drawing.

There are things to find: a couple by the water, a red car, a cat at a door, a table with two armudu glasses, a small tree behind a window.

## How it is built

- `scene/` is the globe without a browser: Baku and its light, the liquid, snow, sea and fire, the ball and its track, the hand, two fingers, the link. It is plain Blood with tests, and it uses vectors and matrices from [Blood's own `math`](https://github.com/anomalyco/blood/tree/v0.0.23/pkg/math).
- `page/` puts it on a page. `js.blood` and `gl.blood` list every call to the browser and to WebGL, `events.blood` answers the visitor, `draw.blood` draws. The shaders are text in GLSL, because a browser's graphics card takes nothing else.
- `web/blood.js` is all the JavaScript of the page: some seventy lines that know nothing about the globe. A browser can start WebAssembly only from JavaScript, and WebAssembly can call the browser only through it. The bridge reads from the name of an import which method to call and what the arguments are: `js_call_fillText_snn` is `fillText` with a text and two numbers. Take it for a program of your own.
- Everything the page remembers is one struct, `Globe`. The browser keeps the block of memory and hands it back with every event.

## Run

With Blood 0.0.23, clang and any static server:

```sh
sh scripts/build.sh
python3 -m http.server -d web
```

`?quality=preview`, `high` or `ultra` chooses 30,000, 60,000 or 100,000 flakes and how sharp the picture is. `?flakes=200000` asks for more snow.

## Film

With Playwright and ffmpeg, frame by frame, so the speed of the computer does not matter:

```sh
node render/film.cjs preview film.mp4   # 720 x 720, 30 frames a second
node render/film.cjs high film.mp4      # 1440 x 1440, 60
node render/film.cjs ultra film.mp4     # 2160 x 2160, 60
```

`WISH="Your words"` changes the wish, `GPU=1` uses the graphics card, `WORKERS=2` runs fewer browsers at once. Two more numbers after the file name film only a part, from one second to another.

MIT. The font is Caveat, under the [Open Font License](web/caveat.txt).
