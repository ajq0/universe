# Universe Viewer — Implementation Plan

Browser app: start on a satellite Earth, zoom to street level, drop pins, zoom out through the
solar system (animated, time-scalable), the stellar neighbourhood, the Milky Way, and out to other
galaxies. Real visible-light imagery wherever it exists; small local data, everything heavy is
streamed from free tile/cutout services with LOD.

## Stack

- Vite + plain JS (ES modules) + three.js. No framework, no classes beyond what three needs.
- Modules are data tables + functions. One render loop. HTML overlay for HUD/buttons/pins.
- One Node build script (`scripts/fetch-assets.mjs`, uses `sharp`) downloads, resizes and packs
  local assets into `public/assets/` (~30 MB total target).

## Engine core

**Scale range.** 1 m (street) → ~1e25 m (hundreds of Mpc). Positions stored as float64 (JS numbers)
in metres in a heliocentric-ecliptic frame (galactic/extragalactic data converted into it).

- **Camera-relative rendering.** Every frame, object/tile positions are made relative to the camera
  on the CPU in float64. Only small offsets reach the GPU as float32, so there's no jitter at any scale.
- **Logarithmic depth buffer** (three's `logarithmicDepthBuffer`), near 0.1 m, far 1e27 m.
- **Tile meshes** each carry their own centre (RTC), so vertex data stays small.

**Quadtree tiled-sphere LOD (`engine/tiles.js`).** This is the one engine for every tiled body.

- **Tiling schemes.** Pluggable: `webmercator` (EPSG:3857, 1 root tile) and `geographic`
  (EPSG:4326, 2 roots). Each tile is a small grid mesh on the sphere, laid out in the scheme's own
  space, so UVs are linear and no shader reprojection is needed.
- **Refinement.** Split when the projected texel size is > ~1.5 px. Cull with the frustum and the
  horizon (back of the planet).
- **While a tile loads**, it draws its nearest loaded ancestor's texture with a sub-rect UV.
- **Base layer.** Each body also has a global low-res texture sphere underneath: instant, covers the
  poles beyond Mercator ±85°, and is the fallback.
- **Loading.**
  - Fetch queue: max ~8 in flight, prioritised by screen centre and lowest level first.
  - Requests that go out of view are aborted.
  - Images are decoded with `createImageBitmap`.
  - LRU GPU texture cache (~400 tiles), with `dispose()` on evict.
- **Detail colouring.** Detail tiles that are monochrome (Moon LRO WAC, Vesta, Ceres) are coloured
  in the shader: `tileLuminance × lowResColourMap`. You get real detail with the global colour.

**Navigation (`engine/camera.js`).**

- **Zoom.** Exponential: speed ∝ distance to the surface / focus. It zooms toward the cursor.
- **Mode 1, anchored at a body centre** (Earth, and any planet you focus):
  - Left-drag rotates the globe under the cursor.
  - Right-drag tilts and turns the heading.
  - Wheel zooms.
- **Mode 2, free (solar system and beyond):**
  - The orbit pivot is any point. Double-click a body to fly to it and anchor there.
  - Middle/shift-drag pans the pivot freely.
  - Right-drag is free-look rotation.
  - From galaxy scale, rotation is fully unconstrained.
- **Fly-to.** Smooth log-space interpolation of distance plus a slerp of orientation.

## Layers (by scale)

| Layer | Data | Rendering |
|---|---|---|
| Earth | Blue Marble base; tiles: EOX Sentinel-2 cloudless (default) / Esri World Imagery (street-level toggle); GIBS Black Marble night lights | tiled sphere; day/night blend by sun dir; thin atmosphere rim shader |
| Pins | localStorage `{lat, lon, label, body}` | ray–sphere pick → lat/lon; DOM markers projected every frame, constant screen size, visible at every zoom (dimmed when behind the planet / off-screen arrow at edge); pin list with fly-to |
| Sun | SSS 2k texture | emissive sphere + additive glow sprite |
| Planets, dwarf planets, ~30 moons | local 1–4k textures; Trek tiles for Moon, Mars, Mercury, Vesta, Ceres | same tiled-sphere engine; Saturn ring (SSS ring alpha strip) with planet shadow; irregular moons as ellipsoids (Vesta: optional NASA glb) |
| Orbits/time | JPL "Approximate Positions of the Planets" Keplerian elements; moons from simple mean elements | own Kepler solver (~60 lines); sim clock with pause / speed (1×, 1 h/s, 1 d/s, 1 wk/s, 1 mo/s, 1 yr/10 s); orbit lines; bodies too small to see drawn as min-size glow dots + labels |
| Night sky / neighbourhood | HYG v4.1 (119k stars, xyz pc, absmag, B–V) packed to ~1.7 MB binary | one `Points` draw call; apparent magnitude computed per-vertex from camera distance (correct parallax when flying), B–V → RGB, additive |
| Sky background (near the Sun) | ESO Milky Way panorama (CC BY 4.0, CORS) first; later HiPS DSS2-colour LOD sky (alasky, CORS) | sky sphere at infinity, fades out as you leave ~1 kpc (since it's only valid from here) |
| Milky Way (outside view) | ESA/Gaia face-on map 2025 (CC BY-SA, self-hosted 2K) + Cantat-Gaudin open clusters (xyz) + Messier/NGC nebulae | the "separate the emitters" idea: ~300k procedural particles whose density & colour are sampled from the Gaia face-on map (disc thickness + bulge/bar), so it reads correctly edge-on and with parallax; clusters as points; nebulae as billboards with hips2fits cutouts at their real distances |
| Galaxies | OpenNGC (~10.5k galaxies: RA/Dec, size, PA, type, redshift → distance) + UNGC (~870, accurate distances) + McConnachie Local Group (~100) overrides; optional 2MRS (44k) as faint points for large-scale structure | far: one `Points` call coloured by type; near (> N px): a disc oriented by PA + inclination, with a hips2fits cutout (DSS2/PanSTARRS) **projected from Earth's viewpoint** onto the disc. So from Earth it's exactly the photo, and from elsewhere it's a correctly foreshortened disc. Ellipticals = camera-facing soft billboards. Cutouts fetched on demand, LRU cached |
| Showcase (optional) | Roman first images (Dec 2026), JWST/Euclid HiPS on alasky | high-res billboards on specific nebulae/galaxies when obtainable |

## Steps

1. **Scaffold**: Vite + three, render loop, log depth, camera-relative transform, HUD skeleton,
   `fetch-assets.mjs` (textures + HYG + catalogs → `public/assets`).
2. **Earth**: tiled-sphere engine (schemes, quadtree, queue, LRU, parent fallback), anchored orbit
   camera with zoom-to-cursor down to street level, Blue Marble base + EOX/Esri tiles, night lights,
   atmosphere.
3. **Pins**: place / list / delete / fly-to, always-visible markers.
4. **Solar system**: body table, Kepler orbits, time controls, all bodies textured (+ Trek tiles),
   rings, sun glow, orbit lines, dots/labels, focus switching and free movement.
5. **Stars**: HYG points with physical brightness, sky background fading with distance from the Sun.
6. **Milky Way**: Gaia-map-driven particle galaxy, clusters, nebula billboards, free rotation.
7. **Galaxies**: catalog merge → points → projected-cutout discs on approach.
8. **Polish/perf**: HiPS LOD sky, Roman/JWST showcase, attribution panel, tune LOD/caches.

## Code layout

```
index.html
src/main.js            boot + loop
src/engine/render.js   three setup, log depth, camera-relative pass
src/engine/camera.js   navigation modes, zoom, fly-to
src/engine/tiles.js    quadtree tiled sphere, schemes, fetch queue, cache
src/engine/healpix.js  (step 8) HEALPix nested → tile corners for HiPS sky
src/data/bodies.js     radius, tilt, rotation, orbit elements, texture, tile source per body
src/data/sources.js    tile/cutout URL templates + attribution strings
src/sim/orbits.js      sim clock, Kepler solver, body positions
src/layers/*.js        earth, planets, rings, atmosphere, stars, sky, milkyway, galaxies, pins
src/ui.js              HUD buttons, time controls, pin list, attributions
scripts/fetch-assets.mjs
```

---

## Resources (verified 2026-12-20 with curl, `Origin: http://localhost:5173`)

### Tile servers (streamed, all CORS `*` or echoed)

| Body | Source | URL template | Scheme | Max z | License |
|---|---|---|---|---|---|
| Earth | EOX Sentinel-2 cloudless 2024 | `https://tiles.maps.eox.at/wmts/1.0.0/s2cloudless-2024_3857/default/g/{z}/{y}/{x}.jpg` | 3857 | 18 (≈10 m real) | CC BY-NC-SA 4.0, "Sentinel-2 cloudless – s2maps.eu by EOX IT Services GmbH (Contains modified Copernicus Sentinel data 2024)" |
| Earth | Esri World Imagery | `https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}` | 3857 | 19 | Esri terms; "Source: Esri, Maxar, Earthstar Geographics, and the GIS User Community" |
| Earth | GIBS Blue Marble NG | `https://gibs.earthdata.nasa.gov/wmts/epsg3857/best/BlueMarble_NextGeneration/default/GoogleMapsCompatible_Level8/{z}/{y}/{x}.jpeg` | 3857 | 8 | NASA GIBS, free |
| Earth | GIBS Black Marble (night) | `https://gibs.earthdata.nasa.gov/wmts/epsg3857/best/VIIRS_Black_Marble/default/2016-01-01/GoogleMapsCompatible_Level8/{z}/{y}/{x}.png` | 3857 | 8 | NASA GIBS |
| Earth | AWS Terrain (elevation, optional) | `https://s3.amazonaws.com/elevation-tiles-prod/terrarium/{z}/{x}/{y}.png` | 3857 | 15 | Mapzen/USGS/SRTM attribution |
| Moon | Trek LRO WAC (mono) | `https://trek.nasa.gov/tiles/Moon/EQ/LRO_WAC_Mosaic_Global_303ppd_v02/1.0.0/default/default028mm/{z}/{y}/{x}.jpg` | 4326 (2×1) | 8 | NASA/LRO public domain |
| Mars | Trek Viking MDIM2.1 colour | `…/Mars/EQ/Mars_Viking_MDIM21_ClrMosaic_global_232m/1.0.0/default/default028mm/{z}/{y}/{x}.jpg` | 4326 | 7 | NASA/USGS |
| Mercury | Trek MESSENGER enhanced colour | `…/Mercury/EQ/Mercury_MESSENGER_MDIS_Basemap_EnhancedColor_Mosaic_Global_665m/…` | 4326 | 7 | NASA/JHUAPL |
| Vesta | Trek Dawn HAMO (mono) | `…/Vesta/EQ/Vesta_Dawn_FC_HAMO_Mosaic_Global_74ppd/…` | 4326 | 6 | NASA/Dawn |
| Ceres | Trek Dawn (DLR clrshade) | `…/Ceres/EQ/Ceres_Dawn_FC_HAMO_ClrShade_DLR_Global_60ppd_Oct2016/…` | 4326 | 5 | NASA/DLR |

### Global textures (downloaded + resized by the build script)

- **NASA 3D Resources (CORS, public domain)**: 1440×720 JPGs.
  - Base URL: `https://raw.githubusercontent.com/nasa/NASA-3D-Resources/master/Images%20and%20Textures/<Name>/<Name>.jpg`.
  - Bodies: Mars, Venus, Europa, Io, Ganymede, Callisto, Titan, Enceladus, Mimas, Rhea, Dione,
    Tethys, Iapetus, Triton, Miranda, Ariel, Umbriel, Titania, Oberon, Phobos, Deimos.
- **NASA SVS Moon kit**: `lroc_color_2k.jpg`.
- **Blue Marble 5400×2700**: `world.topo.bathy.200404.3x5400x2700.jpg`.
- **Black Marble 2012**.
- **PIA16298 (Mercury)**.
- **PIA19956 (Pluto, enhanced colour)**.
- **Solar System Scope (CC BY 4.0)**: needs a browser UA + Referer; self-hosted.
  - Files: Sun, Jupiter, Saturn, Saturn ring alpha, Uranus, Neptune, Venus atmosphere, Earth clouds.
- **USGS mosaics** (Charon, Ceres, Triton GlobalFill): large TIFFs. Only fetched if we decide we
  want them; they're downscaled to 2k.
- **Gaps**: the Uranian moons, Triton and Phobos/Deimos have only partial coverage. The no-data
  areas are filled with mean-albedo grey and a soft edge.
- **Bodies with no real visible surface imagery**:
  - Sun: texture + shader.
  - Uranus: near-flat colour.
  - Titan: orange haze sphere.
  - Venus: cloud-top texture, with a radar surface toggle.
- **Björn Jónsson's maps** (best real Jupiter/Saturn/Neptune/Io/Ganymede/Callisto) are
  free with credit, but he asks not to rehost them. The script can fetch them locally for personal
  use; otherwise fall back to SSS/NASA.

### Stars / sky / galaxies

| Item | URL | Notes |
|---|---|---|
| HYG v4.1 | `https://raw.githubusercontent.com/astronexus/HYG-Database/main/hyg/CURRENT/hygdata_v41.csv` | 119,626 stars, x/y/z pc, absmag, ci; CC BY-SA 4.0 |
| HiPS DSS2 colour | `https://alasky.cds.unistra.fr/DSS/DSSColor/Norder{k}/Dir{⌊n/1e4⌋·1e4}/Npix{n}.jpg` | order ≤9, 512 px tiles, `Norder3/Allsky.jpg` preview; CORS `*` |
| hips2fits cutouts | `https://alasky.cds.unistra.fr/hips-image-services/hips2fits?hips=CDS/P/DSS2/color&width=512&height=512&fov={deg}&projection=TAN&coordsys=icrs&ra={ra}&dec={dec}&format=jpg` | on-demand galaxy/nebula images; CORS `*` |
| ESO Milky Way panorama | `https://cdn.eso.org/images/publicationjpg/eso0932a.jpg` (4.9 MB) | CC BY 4.0, CORS |
| ESA/Gaia face-on Milky Way | `https://www.cosmos.esa.int/documents/29201/20118332/MilkyWay_25J14_40KPC_Top_D53_2K.jpg` | CC BY-SA 3.0 IGO, ESA/Gaia/DPAC, S. Payne-Wardenaar; self-host |
| OpenNGC | `https://raw.githubusercontent.com/mattiaverga/OpenNGC/master/database_files/NGC.csv` | 13,970 objects; CC BY-SA 4.0 |
| VizieR (Harvard mirror, CORS) | `https://vizier.cfa.harvard.edu/viz-bin/asu-tsv?-source=<table>&-out.max=unlimited` | UNGC `J/AJ/145/101/catalog`, McConnachie `J/AJ/144/4/catalog`, 2MRS `J/ApJS/199/26/table3`, Cantat-Gaudin clusters `J/A+A/640/A1/table1` |
| JPL elements | `https://ssd.jpl.nasa.gov/planets/approx_pos.html` | Table 1 (1800–2050) |
| Roman first images | `https://www.nasa.gov/RomanFirstImages/` | released 2026-12-07; no HiPS yet; optional showcase |
| Euclid/JWST HiPS | alasky `CDS/P/Euclid/Q1/color`, `CDS/P/JWST/EPO`, … | optional showcase |
