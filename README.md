# Nivas — Portfolio

Personal portfolio for a cyber security researcher and bug bounty hunter.

A single-page, scroll-driven flight through a 3D scene. Headline type is real
geometry rendered in WebGL rather than HTML, so the camera moving forward
through Z *is* the zoom — the same mechanic as [dungyov.com](https://dungyov.com),
which the design takes after.

## Running it

No build step, no dependencies to install. Serve the directory over HTTP:

```bash
python3 -m http.server 8811
```

Then open <http://localhost:8811>. Opening `index.html` from the filesystem
directly will not work — the font and the Three.js modules are fetched over
the network and need a real origin.

## How it works

Native scrolling is disabled. Wheel, touch and keyboard input drive a virtual
progress value from 0 to 1, which is eased into the scene every frame.

The entire timing model is generated from one ordered array, `SEQUENCE` in
`js/main.js`. Each entry is either:

- **`kind: 'text'`** — a 3D headline layer the camera flies toward and past
- **`kind: 'html'`** — a fixed overlay that reads while the camera coasts

Camera keyframes, Z positions and cross-fade windows are all derived from that
list, so adding or reordering a beat means editing `SEQUENCE` and nothing else.

Two details worth knowing before changing anything:

- Type is never sized in world units. Each block is measured and then scaled to
  a fraction of the camera frustum at a fixed reference distance, so the
  composition holds on a phone and on an ultrawide.
- The camera path is deliberately non-linear. Apparent size falls off as 1/distance,
  so a constant-velocity camera reads as "nothing, nothing, BANG"; each layer
  instead gets an authored approach, hold, swell and fly-past.

## Layout

```
index.html        markup and the beat overlays
css/style.css     design system and all layout
js/main.js        scroll engine, WebGL scene, timing model
assets/           images
```

## Built with

Vanilla HTML, CSS and JavaScript. [Three.js](https://threejs.org) r128 for the
3D scene and [GSAP](https://gsap.com) 3.12 for easing, both from a CDN.

## Credits

The campus photograph is a placeholder pending a first-party image.
