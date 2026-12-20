// Body table. Radii in km. Planet orbits: JPL "Approximate Positions of the Planets" Table 1
// [a(AU), e, I, L, longPeri, longNode] + rates per century. Moon orbits: simple mean elements
// relative to the parent's equator (plane 'eq') or the ecliptic ('ecl'): a(km), e, i, node, peri, L0 (mean
// longitude at J2000), P (days). Rotation: IAU pole (ra, dec) + prime meridian W = W0 + Wd·d.
// Moons without rot are tidally locked.

const P = (a, e, I, L, w, O, da, de, dI, dL, dw, dO) => ({ el: [a, e, I, L, w, O], rate: [da, de, dI, dL, dw, dO] })

export const BODIES = [
  { id: 'sun', name: 'Sun', kind: 'star', radius: 695700, tex: 'sun', color: [1, 0.85, 0.6], pole: [286.13, 63.87], rot: [84.176, 14.1844], soi: 4e16 },

  { id: 'mercury', name: 'Mercury', kind: 'planet', parent: 'sun', radius: 2439.7, tex: 'mercury', tiles: 'mercury', color: [0.6, 0.58, 0.55],
    orbit: P(0.38709927, 0.20563593, 7.00497902, 252.2503235, 77.45779628, 48.33076593, 0.00000037, 0.00001906, -0.00594749, 149472.67411175, 0.16047689, -0.12534081),
    pole: [281.0103, 61.4155], rot: [329.5988, 6.1385108], soi: 1.1e8 },
  { id: 'venus', name: 'Venus', kind: 'planet', parent: 'sun', radius: 6051.8, tex: 'venus', color: [0.95, 0.85, 0.6], atmo: [0.9, 0.75, 0.45], atmoScale: 1.015,
    orbit: P(0.72333566, 0.00677672, 3.39467605, 181.9790995, 131.60246718, 76.67984255, 0.0000039, -0.00004107, -0.0007889, 58517.81538729, 0.00268329, -0.27769418),
    pole: [272.76, 67.16], rot: [160.2, -1.4813688], soi: 6.2e8 },
  { id: 'earth', name: 'Earth', kind: 'planet', parent: 'sun', radius: 6371.0, tex: 'earth_day', night: 'earth_night', clouds: 'earth_clouds', tiles: 'earth', color: [0.45, 0.6, 1], atmo: [0.35, 0.6, 1.0], atmoScale: 1.018,
    orbit: P(1.00000261, 0.01671123, -0.00001531, 100.46457166, 102.93768193, 0, 0.00000562, -0.00004392, -0.01294668, 35999.37244981, 0.32327364, 0),
    pole: [0, 90], rot: [190.147, 360.9856235], soi: 1.5e9 },
  { id: 'moon', name: 'Moon', kind: 'moon', parent: 'earth', radius: 1737.4, tex: 'moon', tiles: 'moon', color: [0.75, 0.75, 0.72],
    moon: { plane: 'ecl', a: 384400, e: 0.0549, i: 5.145, node: 125.0445, nodeRate: -0.0529538, peri: 318.15, periRate: 0.1643573, L0: 218.3165, P: 27.321661 }, soi: 6e7 },

  { id: 'mars', name: 'Mars', kind: 'planet', parent: 'sun', radius: 3389.5, tex: 'mars', tiles: 'mars', color: [0.85, 0.5, 0.35], atmo: [0.8, 0.55, 0.4], atmoScale: 1.008, atmoStrength: 0.5,
    orbit: P(1.52371034, 0.0933941, 1.84969142, -4.55343205, -23.94362959, 49.55953891, 0.00001847, 0.00007882, -0.00813131, 19140.30268499, 0.44441088, -0.29257343),
    pole: [317.269, 54.432], rot: [176.049, 350.891983], soi: 1e9 },
  { id: 'phobos', name: 'Phobos', kind: 'moon', parent: 'mars', radius: 11.08, radii: [13.0, 11.4, 9.1], tex: 'phobos', color: [0.5, 0.45, 0.4],
    moon: { plane: 'eq', a: 9376, e: 0.0151, i: 1.08, node: 0, peri: 150, L0: 35, P: 0.31891 }, soi: 1e5 },
  { id: 'deimos', name: 'Deimos', kind: 'moon', parent: 'mars', radius: 6.2, radii: [7.8, 6.0, 5.1], tex: 'deimos', color: [0.55, 0.5, 0.45],
    moon: { plane: 'eq', a: 23463, e: 0.0003, i: 1.79, node: 0, peri: 260, L0: 200, P: 1.26244 }, soi: 1e5 },

  { id: 'ceres', name: 'Ceres', kind: 'dwarf', parent: 'sun', radius: 469.7, tex: 'ceres', color: [0.6, 0.6, 0.58],
    orbit: P(2.7675, 0.0785, 10.59, 153.7, 153.9, 80.27, 0, 0, 0, 7800.4, 0, 0), pole: [291.418, 66.764], rot: [170.65, 952.1532], soi: 2e8 },
  { id: 'vesta', name: 'Vesta', kind: 'dwarf', parent: 'sun', radius: 262.7, radii: [286.3, 278.6, 223.2], tex: 'vesta', tiles: 'vesta', color: [0.7, 0.66, 0.6],
    orbit: P(2.3615, 0.0887, 7.14, 255.1, 254.9, 103.8, 0, 0, 0, 9923.4, 0, 0), pole: [309.031, 42.235], rot: [285.39, 1617.3329], soi: 1e8 },

  { id: 'jupiter', name: 'Jupiter', kind: 'planet', parent: 'sun', radius: 69911, flat: 0.06487, tex: 'jupiter', color: [0.85, 0.75, 0.6], atmo: [0.8, 0.7, 0.55],
    orbit: P(5.202887, 0.04838624, 1.30439695, 34.39644051, 14.72847983, 100.47390909, -0.00011607, -0.00013253, -0.00183714, 3034.74612775, 0.21252668, 0.20469106),
    pole: [268.057, 64.495], rot: [284.95, 870.536], soi: 5e10 },
  { id: 'io', name: 'Io', kind: 'moon', parent: 'jupiter', radius: 1821.6, tex: 'io', color: [0.9, 0.85, 0.5],
    moon: { plane: 'eq', a: 421800, e: 0.0041, i: 0.05, node: 0, peri: 0, L0: 106.07719, P: 1.769138 }, soi: 8e6 },
  { id: 'europa', name: 'Europa', kind: 'moon', parent: 'jupiter', radius: 1560.8, tex: 'europa', color: [0.85, 0.8, 0.7],
    moon: { plane: 'eq', a: 671100, e: 0.009, i: 0.47, node: 0, peri: 0, L0: 175.73161, P: 3.551181 }, soi: 1e7 },
  { id: 'ganymede', name: 'Ganymede', kind: 'moon', parent: 'jupiter', radius: 2634.1, tex: 'ganymede', color: [0.7, 0.65, 0.6],
    moon: { plane: 'eq', a: 1070400, e: 0.0013, i: 0.2, node: 0, peri: 0, L0: 120.55883, P: 7.154553 }, soi: 3e7 },
  { id: 'callisto', name: 'Callisto', kind: 'moon', parent: 'jupiter', radius: 2410.3, tex: 'callisto', color: [0.55, 0.5, 0.45],
    moon: { plane: 'eq', a: 1882700, e: 0.0074, i: 0.2, node: 0, peri: 0, L0: 84.44459, P: 16.689017 }, soi: 5e7 },

  { id: 'saturn', name: 'Saturn', kind: 'planet', parent: 'sun', radius: 58232, flat: 0.09796, tex: 'saturn', ring: { tex: 'saturn_ring', inner: 74500, outer: 140220 }, color: [0.9, 0.82, 0.62], atmo: [0.85, 0.75, 0.55],
    orbit: P(9.53667594, 0.05386179, 2.48599187, 49.95424423, 92.59887831, 113.66242448, -0.0012506, -0.00050991, 0.00193609, 1222.49362201, -0.41897216, -0.28867794),
    pole: [40.589, 83.537], rot: [38.9, 810.7939024], soi: 6e10 },
  { id: 'mimas', name: 'Mimas', kind: 'moon', parent: 'saturn', radius: 198.2, tex: 'mimas', color: [0.8, 0.8, 0.8],
    moon: { plane: 'eq', a: 185539, e: 0.0196, i: 1.57, node: 0, peri: 0, L0: 14, P: 0.942422 }, soi: 2e6 },
  { id: 'enceladus', name: 'Enceladus', kind: 'moon', parent: 'saturn', radius: 252.1, tex: 'enceladus', color: [0.95, 0.95, 1],
    moon: { plane: 'eq', a: 237948, e: 0.0047, i: 0.01, node: 0, peri: 0, L0: 120, P: 1.370218 }, soi: 2e6 },
  { id: 'tethys', name: 'Tethys', kind: 'moon', parent: 'saturn', radius: 531.1, tex: 'tethys', color: [0.9, 0.9, 0.88],
    moon: { plane: 'eq', a: 294619, e: 0.0001, i: 1.09, node: 0, peri: 0, L0: 250, P: 1.887802 }, soi: 4e6 },
  { id: 'dione', name: 'Dione', kind: 'moon', parent: 'saturn', radius: 561.4, tex: 'dione', color: [0.85, 0.85, 0.84],
    moon: { plane: 'eq', a: 377396, e: 0.0022, i: 0.02, node: 0, peri: 0, L0: 300, P: 2.736915 }, soi: 4e6 },
  { id: 'rhea', name: 'Rhea', kind: 'moon', parent: 'saturn', radius: 763.8, tex: 'rhea', color: [0.85, 0.83, 0.8],
    moon: { plane: 'eq', a: 527108, e: 0.001, i: 0.35, node: 0, peri: 0, L0: 40, P: 4.518212 }, soi: 6e6 },
  { id: 'titan', name: 'Titan', kind: 'moon', parent: 'saturn', radius: 2574.7, tex: 'titan', color: [0.9, 0.65, 0.35], atmo: [0.9, 0.6, 0.3], atmoScale: 1.06,
    moon: { plane: 'eq', a: 1221870, e: 0.0288, i: 0.35, node: 0, peri: 0, L0: 160, P: 15.945421 }, soi: 4e7 },
  { id: 'iapetus', name: 'Iapetus', kind: 'moon', parent: 'saturn', radius: 734.5, tex: 'iapetus', color: [0.7, 0.62, 0.52],
    moon: { plane: 'eq', a: 3560820, e: 0.0286, i: 15.47, node: 0, peri: 0, L0: 280, P: 79.3215 }, soi: 1e7 },

  { id: 'uranus', name: 'Uranus', kind: 'planet', parent: 'sun', radius: 25362, flat: 0.0229, tex: 'uranus', color: [0.65, 0.85, 0.9], atmo: [0.6, 0.85, 0.95],
    ring: { inner: 41837, outer: 51149, faint: true },
    orbit: P(19.18916464, 0.04725744, 0.77263783, 313.23810451, 170.9542763, 74.01692503, -0.00196176, -0.00004397, -0.00242939, 428.48202785, 0.40805281, 0.04240589),
    pole: [257.311, -15.175], rot: [203.81, -501.1600928], soi: 7e10 },
  { id: 'miranda', name: 'Miranda', kind: 'moon', parent: 'uranus', radius: 235.8, tex: 'miranda', color: [0.75, 0.75, 0.75],
    moon: { plane: 'eq', a: 129900, e: 0.0013, i: 4.34, node: 0, peri: 0, L0: 10, P: 1.413479 }, soi: 1e6 },
  { id: 'ariel', name: 'Ariel', kind: 'moon', parent: 'uranus', radius: 578.9, tex: 'ariel', color: [0.75, 0.75, 0.75],
    moon: { plane: 'eq', a: 190900, e: 0.0012, i: 0.04, node: 0, peri: 0, L0: 100, P: 2.520379 }, soi: 3e6 },
  { id: 'umbriel', name: 'Umbriel', kind: 'moon', parent: 'uranus', radius: 584.7, tex: 'umbriel', color: [0.55, 0.55, 0.55],
    moon: { plane: 'eq', a: 266000, e: 0.0039, i: 0.13, node: 0, peri: 0, L0: 200, P: 4.144177 }, soi: 3e6 },
  { id: 'titania', name: 'Titania', kind: 'moon', parent: 'uranus', radius: 788.9, tex: 'titania', color: [0.7, 0.68, 0.66],
    moon: { plane: 'eq', a: 436300, e: 0.0011, i: 0.08, node: 0, peri: 0, L0: 300, P: 8.705872 }, soi: 5e6 },
  { id: 'oberon', name: 'Oberon', kind: 'moon', parent: 'uranus', radius: 761.4, tex: 'oberon', color: [0.66, 0.64, 0.62],
    moon: { plane: 'eq', a: 583500, e: 0.0014, i: 0.07, node: 0, peri: 0, L0: 50, P: 13.463239 }, soi: 6e6 },

  { id: 'neptune', name: 'Neptune', kind: 'planet', parent: 'sun', radius: 24622, flat: 0.0171, tex: 'neptune', color: [0.4, 0.55, 1], atmo: [0.35, 0.5, 1.0],
    orbit: P(30.06992276, 0.00859048, 1.77004347, -55.12002969, 44.96476227, 131.78422574, 0.00026291, 0.00005105, 0.00035372, 218.45945325, -0.32241464, -0.00508664),
    pole: [299.36, 43.46], rot: [249.978, 541.1397757], soi: 8e10 },
  { id: 'triton', name: 'Triton', kind: 'moon', parent: 'neptune', radius: 1353.4, tex: 'triton', color: [0.85, 0.8, 0.78],
    moon: { plane: 'eq', a: 354759, e: 0.000016, i: 156.885, node: 177.6, peri: 0, L0: 20, P: 5.876854 }, soi: 2e7 },

  { id: 'pluto', name: 'Pluto', kind: 'dwarf', parent: 'sun', radius: 1188.3, tex: 'pluto', color: [0.85, 0.72, 0.6],
    orbit: P(39.48211675, 0.2488273, 17.14001206, 238.92903833, 224.06891629, 110.30393684, -0.00031596, 0.0000517, 0.00004818, 145.20780515, -0.04062942, -0.01183482),
    pole: [132.993, -6.163], rot: [302.695, -56.3625225], soi: 3e9 },
  { id: 'charon', name: 'Charon', kind: 'moon', parent: 'pluto', radius: 606, tex: 'charon', color: [0.7, 0.68, 0.66],
    moon: { plane: 'eq', a: 19591, e: 0.0002, i: 0.0, node: 0, peri: 0, L0: 0, P: 6.38723 }, soi: 5e6 },
]

export const BODY = Object.fromEntries(BODIES.map((b) => [b.id, b]))
