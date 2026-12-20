# Universe viewer

Earth → solar system → Milky Way → cosmic web in one zoomable WebGL view (three.js + Vite).

## From clone to running

Needs Node.js 20.19+ (or 22.12+) and npm. With [mise](https://mise.jdx.dev): `mise use -g node@22`.

```sh
git clone git@github.com:ajq0/universe.git
cd universe
npm install
npm run dev            # then open http://localhost:5173
```

All local textures and catalogues are committed under `public/assets` (~29 MB), so nothing else has to be downloaded.
Earth imagery, the Moon/Mars/Mercury/Vesta close-up tiles and galaxy photos stream live from public map servers
while you browse, so an internet connection is needed.

`npm run build` makes a static build in `dist/` (`npx vite preview` serves it).

### Rebuilding the assets (optional)
`npm run fetch-assets` re-downloads and re-processes everything in `public/assets` (needs `unzip`; downloads are
cached in `.cache/`). `npm run fetch-assets moon mars` re-fetches only the named assets.

## Controls
- there is always a center (anchor). drag: free trackball around it (flick to let it coast) · right-drag near a surface: tilt · wheel: zoom straight in/out
- crosshair follows the mouse: the body under it is shown enlarged (with SCALE on: ringed instead) and the info screen shows it;
  click keeps it on the info screen · double-click / click a label / Find result: center on it
- center on something new: the center slides over, view direction and distance stay · center on the current one again: zoom to its natural scale
- pins merge onto their body when it is small on screen, and onto the Sun at interstellar scale
- hopping between pins/places on the body you're at keeps your altitude
- interface (frosted glass, all mouse):
  - top bar: SCALE (TRUE / BIG), Earth imagery · LAYERS pull tab below it opens the brightness sliders (and cloud density)
  - bottom left: the center-on horn, Luna / Terra / Sol / Via Lactea growing with the panel; Find above it (also `/` or Ctrl+F)
  - bottom centre: time scrubber (drag the tape) and speed · ROLL bar above it, drag sideways (or wheel over it)
    to turn the scene around the middle of the screen
  - bottom right: info card (click its header to fold it) · PINS pull tab above it: a carousel of pin cards with a
    snapshot of each spot (wheel or drag to browse, click to fly there; the + card drops a pin). Pull tabs: click or drag.
  - top left: © Credits (sources and licences) · top right: eye button hides the interface
- interface settings persist in localStorage

## Layout
- `src/main.js` renderer, frame loop, input, `app.go()` presets, selection
- `src/ui.js` interface wiring + labels · `src/ui/controls.js` switch/slider/button/selector/scrubber · `src/info.js` stats screen
- `src/engine/` camera (anchored body/point modes, trackball, fly-to), quadtree tile LOD, shaders
- `src/layers/` planets, stars, sky, milkyway, galaxies, pins, cutouts
- `src/data/` body table, tile sources · `src/sim/orbits.js` Kepler orbits / rotation
- `scripts/fetch-assets.mjs` asset pipeline (incl. gap fill for partially imaged moons)

Debug: `?no=stars,milky,galaxies,lss,galpts,cutouts` disables layers; `window.__app` exposes state.
Sources and licences are listed in `PLAN.md` and `docs/sources.html` (there is no on-screen attribution).
