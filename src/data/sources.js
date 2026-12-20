// Tile sources. scheme 'merc' = EPSG:3857 (1 root tile), 'geo' = EPSG:4326 (2×1 root tiles).
// mono: tile is greyscale detail; colour comes from the body's low-res global map.

const TREK = (body, layer) => (z, x, y) => `https://trek.nasa.gov/tiles/${body}/EQ/${layer}/1.0.0/default/default028mm/${z}/${y}/${x}.jpg`

export const TILE_SOURCES = {
  eox: {
    name: 'Sentinel-2 cloudless (EOX)', scheme: 'merc', maxZ: 17,
    url: (z, x, y) => `https://tiles.maps.eox.at/wmts/1.0.0/s2cloudless-2024_3857/default/g/${z}/${y}/${x}.jpg`,
    attrib: 'Sentinel-2 cloudless – s2maps.eu by EOX IT Services GmbH (Contains modified Copernicus Sentinel data 2024), CC BY-NC-SA 4.0',
  },
  esri: {
    name: 'Esri World Imagery', scheme: 'merc', maxZ: 19,
    url: (z, x, y) => `https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/${z}/${y}/${x}`,
    attrib: 'Source: Esri, Maxar, Earthstar Geographics, and the GIS User Community',
  },
  gibs: {
    name: 'NASA Blue Marble (GIBS)', scheme: 'merc', maxZ: 8,
    url: (z, x, y) => `https://gibs.earthdata.nasa.gov/wmts/epsg3857/best/BlueMarble_NextGeneration/default/GoogleMapsCompatible_Level8/${z}/${y}/${x}.jpeg`,
    attrib: 'NASA EOSDIS GIBS – Blue Marble Next Generation',
  },
  moon: { name: 'LRO WAC', scheme: 'geo', maxZ: 8, mono: true, url: TREK('Moon', 'LRO_WAC_Mosaic_Global_303ppd_v02'), attrib: 'NASA/GSFC/ASU LRO WAC via NASA Solar System Treks' },
  mars: { name: 'Viking MDIM2.1', scheme: 'geo', maxZ: 7, url: TREK('Mars', 'Mars_Viking_MDIM21_ClrMosaic_global_232m'), attrib: 'NASA/USGS Viking MDIM2.1 via NASA Solar System Treks' },
  mercury: { name: 'MESSENGER MDIS', scheme: 'geo', maxZ: 7, mono: true, url: TREK('Mercury', 'Mercury_MESSENGER_MDIS_Basemap_EnhancedColor_Mosaic_Global_665m'), attrib: 'NASA/JHUAPL/CIW MESSENGER via NASA Solar System Treks' },
  vesta: { name: 'Dawn FC', scheme: 'geo', maxZ: 6, mono: true, url: TREK('Vesta', 'Vesta_Dawn_FC_HAMO_Mosaic_Global_74ppd'), attrib: 'NASA/JPL/DLR Dawn via NASA Solar System Treks' },
}

export const EARTH_SOURCES = ['eox', 'esri', 'gibs']

export const BASE_ATTRIB = [
  'Global maps: NASA/JPL/USGS, NASA SVS, Björn Jónsson, Solar System Scope (CC BY 4.0)',
  'Stars: HYG v4.1 (CC BY-SA 4.0)',
  'Places: Natural Earth, GeoNames (CC BY 4.0)',
  'Sky: ESO/S. Brunier (CC BY 4.0)',
  'Milky Way top view: ESA/Gaia/DPAC, S. Payne-Wardenaar (CC BY-SA 3.0 IGO)',
  'Galaxies: OpenNGC, Karachentsev UNGC, McConnachie 2012, 2MRS; cutouts CDS hips2fits (DSS2, Pan-STARRS)',
]

export const hips2fits = (ra, dec, fovDeg, px) => {
  // Pan-STARRS is sharper but its sky subtraction eats large faint discs (M31, M33): use DSS2 for wide fields
  const hips = dec > -29 && fovDeg < 1 ? 'CDS/P/PanSTARRS/DR1/color-z-zg-g' : 'CDS/P/DSS2/color'
  return `https://alasky.cds.unistra.fr/hips-image-services/hips2fits?hips=${encodeURIComponent(hips)}&width=${px}&height=${px}&fov=${fovDeg.toFixed(5)}&projection=TAN&coordsys=icrs&ra=${ra.toFixed(5)}&dec=${dec.toFixed(5)}&format=jpg`
}
