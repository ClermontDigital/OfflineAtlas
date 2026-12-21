/* The map's drawing style: a printed political atlas, from Shortbread vector tiles. */
(() => {
  const SERIF = ['libre_baskerville_regular_italic'];
  const SANS = ['noto_sans_regular'];
  const BOLD = ['noto_sans_bold'];
  const atlas = {
    sea: '#a5d2e6', seaInk: '#1f5f8a', land: '#f9efcf', ink: '#1d1b16', paper: '#fffdf3', dot: '#fffdf3', tint: 1,
    wood: '#b9d3a0', grass: '#dfe6b4', sand: '#f3e2ae', rock: '#ddd3c0', wet: '#c4dccb', town: '#ecd9b8', park: '#c6dca6', site: '#f3cdbb',
    building: '#d9b98f', buildingEdge: '#8f6f45', red: '#c9302c', redEdge: '#7d1713', orange: '#eb9b34', orangeEdge: '#9a5a10',
    yellow: '#fbe07a', yellowEdge: '#977a1e', pale: '#fff3a8', paleEdge: '#a08a3a', minor: '#fffdf3', minorEdge: '#a8987a', track: '#7a5f38',
    river: '#4f97bf', stream: '#6aa9ca', rail: '#33302a', runway: '#b7ab94', border: '#8a3d7c', grid: '#3d7fa6', poi: '#4a1d17', measure: '#b3001b', state: '#7a2f6c', number: '#3f2a12', shield: '#1d5a33', label: SANS, strong: BOLD,
    route: '#d6178a', routeAlt: '#7c7090',
  };
  // each look is the same map in different inks; anything left out stays as it is in the atlas
  const LOOKS = {
    atlas,
    chart: { ...atlas,
      sea: '#cdd3bd', seaInk: '#4c6763', land: '#efe0ba', ink: '#3a2817', paper: '#f6ebcd', dot: '#f6ebcd', tint: 0.3,
      wood: '#cfca98', grass: '#e4d9ac', sand: '#ead5a0', rock: '#d9caa4', wet: '#c8ccaa', town: '#dcc397', park: '#d0cb9b', site: '#e0bd98',
      building: '#bd9c6c', buildingEdge: '#7a5a33', red: '#93331f', redEdge: '#4d170d', orange: '#b4713c', orangeEdge: '#5f3a1a',
      yellow: '#d2ac6c', yellowEdge: '#735327', pale: '#e5cf9a', paleEdge: '#8a6c3b', minor: '#f8eed3', minorEdge: '#a3885a', track: '#77562d',
      river: '#5c817e', stream: '#7a9a94', rail: '#3a2817', runway: '#c2ab7f', border: '#7c3526', grid: '#7d6a45', poi: '#4a1d17', state: '#7c3526', shield: '#5f3a1a', label: SERIF, strong: SERIF,
      route: '#b8235f', routeAlt: '#8a7458',
    },
    night: { ...atlas,
      sea: '#0a1c30', seaInk: '#6fa9d0', land: '#18222d', ink: '#efe3c6', paper: '#0c141d', dot: '#0c141d', tint: 0.16, dark: true,
      wood: '#17301f', grass: '#1c2c22', sand: '#322d20', rock: '#282c31', wet: '#16312f', town: '#263442', park: '#1a3724', site: '#3a2b32',
      building: '#35475a', buildingEdge: '#506680', red: '#d9542f', redEdge: '#541c0c', orange: '#cf8a30', orangeEdge: '#4f320d',
      yellow: '#a8893a', yellowEdge: '#403412', pale: '#857746', paleEdge: '#353018', minor: '#56697d', minorEdge: '#1c2833', track: '#93805a',
      river: '#2f6a94', stream: '#295a7d', rail: '#9aa9b8', runway: '#4a5563', border: '#bd86b0', grid: '#5d86a6', poi: '#f0c9b4', measure: '#ff6b7d', state: '#d3a3c8', number: '#d8c9a6',
      route: '#ff4fb0', routeAlt: '#8c9bb0',
    },
    satellite: { ...atlas,
      sea: '#0b2036', seaInk: '#bfe2f7', ink: '#ffffff', paper: '#10181c', dot: '#ffffff', photo: true, dark: true,
      building: 'rgba(255,255,255,0)', buildingEdge: 'rgba(255,255,255,.4)', minor: '#f4efe0', minorEdge: '#2a2a26', track: '#f3dfae',
      river: '#5aa9dc', stream: '#5aa9dc', rail: '#e9e9e6', border: '#f2a8e2', grid: '#cfe4f2', poi: '#ffffff', measure: '#ff6b7d', state: '#ffe9fb', number: '#fff1c9',
      route: '#ff3fd0', routeAlt: '#d9d3e6',
    },
  };
  const z = (...stops) => ['interpolate', ['exponential', 1.5], ['zoom'], ...stops];
  const lin = (...stops) => ['interpolate', ['linear'], ['zoom'], ...stops];
  const kind = (...k) => ['in', ['get', 'kind'], ['literal', k]];
  const RAIL = ['all', ['to-boolean', ['get', 'rail']], kind('rail', 'narrow_gauge')], YARD = ['to-boolean', ['coalesce', ['get', 'service'], '']];
  const name = ['coalesce', ['get', 'name'], ''];

  window.atlasLooks = LOOKS;
  window.atlasStyle = (cfg, look = 'atlas') => {
    const C = LOOKS[look], SANS = C.label, BOLD = C.strong, photo = !!C.photo;
    const drawn = (...layers) => (photo ? [] : layers);
    const slim = photo ? 0.6 : 1; // thinner roads over a photo, so it still shows
    const src = 'osm';
    const fill = (id, layer, filter, color, extra = {}, minzoom) => ({ id, type: 'fill', source: src, 'source-layer': layer, ...(filter ? { filter } : {}), ...(minzoom ? { minzoom } : {}), paint: { 'fill-color': color, 'fill-antialias': false, ...extra } });
    const line = (id, layer, filter, paint, layout = {}, minzoom) => ({ id, type: 'line', source: src, 'source-layer': layer, ...(filter ? { filter } : {}), ...(minzoom ? { minzoom } : {}), layout: { 'line-join': 'round', 'line-cap': 'round', ...layout }, paint });
    // slip roads are drawn narrower than the road they leave
    const width = (ws, grow) => z(...ws.map((w, i) => { if (!(i % 2)) return w; const full = w * slim, edge = (x) => (grow ? x * 1.28 + 1.1 : x); return ['case', ['to-boolean', ['get', 'link']], edge(full * 0.6), edge(full)]; }));
    const road = (id, f, color, edge, widths, minzoom) => [
      line(`${id}-edge`, 'streets', f, { 'line-color': edge, 'line-width': width(widths, true) }, {}, minzoom),
      line(id, 'streets', f, { 'line-color': color, 'line-width': width(widths) }, {}, minzoom),
    ];
    const text = (id, layer, filter, layout, paint, minzoom, maxzoom) => ({
      id, type: 'symbol', source: src, 'source-layer': layer, ...(filter ? { filter } : {}), ...(minzoom ? { minzoom } : {}), ...(maxzoom ? { maxzoom } : {}),
      layout: { 'text-field': name, 'text-font': SANS, 'text-max-width': 8, ...layout },
      paint: { 'text-color': C.ink, 'text-halo-color': C.paper, 'text-halo-width': 1.3, ...paint },
    });
    const poi = (id, kinds, minzoom) => ({
      id, type: 'symbol', source: src, 'source-layer': 'pois', minzoom, filter: ['in', ['get', 'amenity'], ['literal', kinds]],
      layout: {
        'icon-image': ['match', ['get', 'amenity'], ['hospital', 'clinic', 'doctors', 'pharmacy', 'veterinary'], 'atlas-medical', ['police', 'fire_station'], 'atlas-emergency', 'fuel', 'atlas-fuel', 'drinking_water', 'atlas-water', 'atlas-dot'],
        'text-field': ['step', ['zoom'], name, 17, ['case', ['!=', name, ''], name, ['match', ['get', 'amenity'], 'fuel', 'Fuel', 'drinking_water', 'Drinking water', 'toilets', 'Toilets', '']]],
        'text-font': SANS, 'text-size': 11, 'text-anchor': 'top', 'text-offset': [0, 0.9], 'text-optional': true,
        'symbol-sort-key': ['match', ['get', 'amenity'], ['hospital', 'police', 'fire_station'], 0, 'fuel', 1, 2],
      },
      paint: { 'text-color': C.poi, 'text-halo-color': C.paper, 'text-halo-width': 1.3 },
    });
    const place = (id, f, size, font, minzoom, dot, maxzoom) => ({
      id, type: 'symbol', source: src, 'source-layer': 'place_labels', filter: f, minzoom, ...(maxzoom ? { maxzoom } : {}),
      layout: {
        'text-field': name, 'text-font': font, 'text-size': size, 'text-max-width': 8,
        'symbol-sort-key': ['-', 0, ['coalesce', ['get', 'population'], 0]],
        ...(dot ? { 'icon-image': dot, 'icon-size': 1, 'icon-allow-overlap': false, 'text-variable-anchor': ['left', 'right', 'bottom', 'top'], 'text-radial-offset': 0.55, 'text-justify': 'auto' } : {}),
      },
      paint: { 'text-color': C.ink, 'text-halo-color': C.paper, 'text-halo-width': 1.4 },
    });

    return {
      version: 8,
      name: 'Offline Atlas',
      // a globe from far away, a flat page with straight grid lines up close
      projection: { type: ['interpolate', ['linear'], ['zoom'], cfg.globeZoom + 0.15, 'vertical-perspective', cfg.globeZoom + 0.9, 'mercator'] },
      glyphs: `${location.origin}/glyphs/{fontstack}/{range}.pbf`,
      sources: {
        osm: { type: 'vector', url: `${location.origin}/tiles/osm-vector/tiles.json`, attribution: '© OpenStreetMap contributors' },
        ...(photo ? { satellite: { type: 'raster', url: `${location.origin}/tiles/satellite/tiles.json`, tileSize: 512 } } : {}),
        world: { type: 'geojson', data: `${location.origin}/world.json` },
        states: { type: 'geojson', data: `${location.origin}/states.json` },
        ...(cfg.numbers ? { numbers: { type: 'vector', url: `${location.origin}/tiles/numbers/tiles.json`, attribution: 'G-NAF © Geoscape Australia' } } : {}),
        towns: { type: 'geojson', data: cfg.towns || { type: 'FeatureCollection', features: [] } },
        graticule: { type: 'geojson', data: cfg.graticule },
        pins: { type: 'geojson', data: { type: 'FeatureCollection', features: [] } },
        measure: { type: 'geojson', data: { type: 'FeatureCollection', features: [] } },
        route: { type: 'geojson', data: { type: 'FeatureCollection', features: [] } },
      },
      layers: [
        { id: 'sea', type: 'background', paint: { 'background-color': C.sea } },
        ...(photo ? [{ id: 'world', type: 'fill', source: 'world', filter: ['!=', ['get', 'name'], cfg.region], paint: { 'fill-color': '#39482f' } }, { id: 'satellite', type: 'raster', source: 'satellite', paint: { 'raster-fade-duration': 150 } }] : []),
        ...drawn({ id: 'world-land', type: 'fill', source: 'world', filter: ['!=', ['get', 'name'], cfg.region], paint: { 'fill-color': C.land } }, { id: 'world', type: 'fill', source: 'world', filter: ['!=', ['get', 'name'], cfg.region], paint: { 'fill-color': ['get', 'tint'], 'fill-opacity': C.tint } }),
        { id: 'world-coast', type: 'line', source: 'world', filter: ['!=', ['get', 'name'], cfg.region], paint: { 'line-color': C.seaInk, 'line-width': lin(1, 0.5, 6, 1) } },
        ...drawn({ id: 'states-land', type: 'fill', source: 'states', filter: ['has', 'tint'], paint: { 'fill-color': C.land }, maxzoom: 9 }, { id: 'states', type: 'fill', source: 'states', filter: ['has', 'tint'], paint: { 'fill-color': ['get', 'tint'], 'fill-opacity': C.tint }, maxzoom: 9 }),
        { id: 'states-coast', type: 'line', source: 'states', filter: ['has', 'tint'], maxzoom: 6.5, paint: { 'line-color': C.seaInk, 'line-width': lin(1, 0.6, 6, 1.2), 'line-opacity': lin(5.5, 1, 6.5, 0) } },
        ...drawn(
        // from zoom 6 the detailed map takes over from the simple shapes
        { id: 'base', type: 'background', minzoom: 6, paint: { 'background-color': C.land, 'background-opacity': lin(6, 0, 8, 1) } },
        fill('ocean', 'ocean', null, C.sea, { 'fill-opacity': lin(5, 0, 6, 1) }, 5),
        fill('land-wood', 'land', kind('forest'), C.wood, { 'fill-opacity': lin(7, 0, 9, 0.9) }, 7),
        fill('land-grass', 'land', kind('grass', 'grassland', 'meadow', 'heath', 'scrub', 'village_green', 'recreation_ground'), C.grass, { 'fill-opacity': lin(8, 0, 10, 0.8) }, 8),
        fill('land-sand', 'land', kind('sand', 'beach'), C.sand, {}, 9),
        fill('land-rock', 'land', kind('bare_rock', 'scree', 'shingle', 'quarry'), C.rock, {}, 9),
        fill('land-wet', 'land', kind('swamp', 'bog', 'marsh', 'wet_meadow', 'string_bog'), C.wet, {}, 8),
        fill('land-town', 'land', kind('residential', 'commercial', 'industrial', 'retail', 'railway', 'garages'), C.town, { 'fill-opacity': lin(7, 0, 8, 1) }, 7),
        fill('land-park', 'land', kind('park', 'garden', 'golf_course', 'cemetery', 'grave_yard', 'playground'), C.park, {}, 10),
        fill('sites', 'sites', kind('hospital', 'school', 'university', 'college', 'sports_center', 'sports_centre'), C.site, {}, 12),
        fill('water', 'water_polygons', null, C.sea, {}, 4),
        ),
        line('water-edge', 'water_polygons', null, { 'line-color': C.seaInk, 'line-width': lin(7, 0.3, 14, 0.8), 'line-opacity': 0.6 }, {}, 7),
        line('river', 'water_lines', kind('river', 'canal'), { 'line-color': C.river, 'line-width': z(6, 0.6, 10, 1.4, 14, 3.5, 18, 12) }, {}, 6),
        line('stream', 'water_lines', kind('stream', 'ditch'), { 'line-color': C.stream, 'line-width': z(10, 0.5, 14, 1.4, 18, 5) }, {}, 10),
        line('dam', 'dam_lines', null, { 'line-color': C.rail, 'line-width': z(12, 1, 18, 5) }, {}, 12),
        fill('building', 'buildings', null, C.building, { 'fill-outline-color': C.buildingEdge, 'fill-antialias': true }, 14),
        line('track', 'streets', ['all', kind('track', 'path', 'footway', 'cycleway', 'steps'), ['!', ['to-boolean', ['get', 'rail']]]], { 'line-color': C.track, 'line-width': z(11, 0.6, 14, 1.2, 18, 3), 'line-dasharray': [3, 2] }, { 'line-cap': 'butt' }, 11),
        ...road('minor', kind('unclassified', 'residential', 'living_street', 'service', 'pedestrian'), C.minor, C.minorEdge, [9, 0.3, 12, 1, 14, 3, 18, 16], photo ? 13 : 9),
        ...road('tertiary', kind('tertiary'), C.pale, C.paleEdge, [8, 0.5, 12, 2, 14, 4, 18, 18], photo ? 11 : 8),
        ...road('secondary', kind('secondary'), C.yellow, C.yellowEdge, [7, 0.6, 12, 2.6, 14, 5, 18, 20], 7),
        ...road('primary', kind('primary'), C.orange, C.orangeEdge, [6, 0.7, 10, 2, 14, 4.8, 18, 21], 6),
        ...road('highway', kind('trunk', 'motorway'), C.red, C.redEdge, [6, 0.9, 8, 1.8, 12, 3.6, 14, 5, 16, 9, 18, 22], 6),
        line('rail-yard', 'streets', ['all', RAIL, YARD], { 'line-color': C.rail, 'line-width': z(13, 0.5, 18, 2.5) }, { 'line-cap': 'butt' }, 13),
        line('rail', 'streets', ['all', RAIL, ['!', YARD]], { 'line-color': C.rail, 'line-width': z(6, 0.6, 12, 1.4, 18, 4) }, { 'line-cap': 'butt' }, 6),
        line('rail-ties', 'streets', ['all', RAIL, ['!', YARD]], { 'line-color': C.rail, 'line-width': z(8, 3, 12, 5, 18, 12), 'line-dasharray': [0.25, 3] }, { 'line-cap': 'butt' }, 8),
        line('runway', 'streets', kind('runway', 'taxiway'), { 'line-color': C.runway, 'line-width': z(10, 1, 14, 8, 18, 60) }, { 'line-cap': 'butt' }, 10),
        line('ferry', 'ferries', null, { 'line-color': C.seaInk, 'line-width': 1, 'line-dasharray': [5, 4] }, {}, 7),
        line('border-band', 'boundaries', ['all', ['==', ['to-number', ['get', 'admin_level']], 4], ['!', ['to-boolean', ['get', 'maritime']]]], { 'line-color': C.border, 'line-opacity': 0.22, 'line-width': lin(3, 3, 8, 8) }, {}, 3),
        line('border', 'boundaries', ['all', ['==', ['to-number', ['get', 'admin_level']], 4], ['!', ['to-boolean', ['get', 'maritime']]]], { 'line-color': C.border, 'line-width': lin(3, 0.8, 8, 1.6), 'line-dasharray': [5, 2, 1, 2] }, { 'line-cap': 'butt' }, 3),
        { id: 'graticule', type: 'line', source: 'graticule', minzoom: 2, paint: { 'line-color': C.grid, 'line-width': 0.7, 'line-opacity': lin(0, 0.35, 8, 0.45) } },
        // directions: the other ways in a quiet ink, the chosen one like a highlighter pen, under the names so they still read
        { id: 'route-alt', type: 'line', source: 'route', filter: ['==', ['get', 'alt'], true], layout: { 'line-join': 'round', 'line-cap': 'round' }, paint: { 'line-color': C.routeAlt, 'line-opacity': 0.75, 'line-width': z(4, 3, 10, 4.5, 14, 7, 18, 12) } },
        { id: 'route', type: 'line', source: 'route', filter: ['==', ['get', 'alt'], false], layout: { 'line-join': 'round', 'line-cap': 'round' }, paint: { 'line-color': C.route, 'line-opacity': 0.62, 'line-width': z(4, 4, 10, 6.5, 14, 11, 18, 20) } },
        { id: 'route-step', type: 'circle', source: 'route', filter: ['==', ['geometry-type'], 'Point'], paint: { 'circle-radius': 8, 'circle-color': 'rgba(255,255,255,.35)', 'circle-stroke-color': C.route, 'circle-stroke-width': 3 } },
        { id: 'measure', type: 'line', source: 'measure', layout: { 'line-cap': 'butt' }, paint: { 'line-color': C.measure, 'line-width': 3, 'line-dasharray': [2, 1] } },
        { id: 'measure-points', type: 'circle', source: 'measure', filter: ['==', ['geometry-type'], 'Point'], paint: { 'circle-radius': 5, 'circle-color': '#fff', 'circle-stroke-color': C.measure, 'circle-stroke-width': 2.5 } },

        text('river-name', 'water_lines_labels', kind('river', 'canal'), { 'symbol-placement': 'line', 'text-font': SERIF, 'text-size': lin(8, 10, 14, 14), 'text-letter-spacing': 0.08 }, { 'text-color': C.seaInk }, 8),
        text('stream-name', 'water_lines_labels', kind('stream'), { 'symbol-placement': 'line', 'text-font': SERIF, 'text-size': 11 }, { 'text-color': C.seaInk }, 12),
        text('lake-name', 'water_polygons_labels', null, { 'text-font': SERIF, 'text-size': lin(7, 10, 14, 14) }, { 'text-color': C.seaInk }, 8),
        // street numbers: the full set if it's been downloaded, otherwise whatever the map itself has
        { ...text('street-number', 'addresses', null, { 'text-field': ['coalesce', ['get', cfg.numbers ? 'n' : 'housenumber'], ''], 'text-size': lin(16, 9.5, 18, 13), 'text-padding': 1 }, { 'text-color': C.number, 'text-halo-width': 1.1 }, 16), ...(cfg.numbers ? { source: 'numbers', 'source-layer': 'numbers' } : {}) },
        text('street-name', 'street_labels', null, { 'symbol-placement': 'line', 'text-size': lin(12, 10, 18, 15) }, {}, 12),
        { id: 'shield', type: 'symbol', source: src, 'source-layer': 'street_labels', minzoom: 7, filter: ['all', ['has', 'ref'], ['!=', ['get', 'ref'], ''], kind('motorway', 'trunk', 'primary')], layout: { 'symbol-placement': 'line', 'symbol-spacing': 320, 'text-field': ['get', 'ref'], 'text-font': BOLD, 'text-size': 10, 'text-rotation-alignment': 'viewport', 'icon-image': 'atlas-shield', 'icon-text-fit': 'both', 'icon-text-fit-padding': [2, 4, 1, 4], 'icon-rotation-alignment': 'viewport' }, paint: { 'text-color': '#fff' } },
        // taps and toilets are everywhere in a city: signs only, and their names when you're close
        poi('poi-small', ['drinking_water', 'toilets', 'post_office'], 14.5),
        poi('poi', ['hospital', 'clinic', 'doctors', 'pharmacy', 'police', 'fire_station', 'fuel', 'veterinary'], 13),
        { id: 'towns', type: 'symbol', source: 'towns', minzoom: 3.1, maxzoom: 6, filter: ['!', ['get', 'capital']], layout: { 'text-field': ['get', 'name'], 'text-font': SANS, 'text-size': lin(3.1, 10.5, 6, 13), 'icon-image': 'atlas-dot', 'symbol-sort-key': ['-', 0, ['get', 'pop']], 'text-variable-anchor': ['left', 'right', 'bottom', 'top'], 'text-radial-offset': 0.5, 'text-justify': 'auto' }, paint: { 'text-color': C.ink, 'text-halo-color': C.paper, 'text-halo-width': 1.3 } },
        place('hamlet', kind('hamlet', 'locality', 'isolated_dwelling', 'farm'), lin(9, 10, 14, 13), SANS, 9, null, 17),
        place('suburb', kind('suburb', 'neighbourhood', 'quarter'), lin(10, 10, 15, 14), SANS, 10.5, null),
        place('village', kind('village'), lin(7, 10, 13, 15), SANS, 7, 'atlas-dot', 15),
        place('town', kind('town'), lin(5, 10.5, 12, 18), SANS, 5, 'atlas-dot', 15),
        place('city', kind('city'), lin(3, 11, 12, 22), BOLD, 3, 'atlas-ring', 14),
        { id: 'state-name', type: 'symbol', source: 'states', minzoom: 2.6, maxzoom: 6.5, filter: ['all', ['!', ['has', 'tint']], ['!=', ['get', 'short'], 'ACT']], layout: { 'text-field': ['upcase', ['get', 'name']], 'text-font': SERIF, 'text-size': lin(3, 10, 6, 20), 'text-letter-spacing': 0.22, 'text-max-width': 9, 'text-allow-overlap': true }, paint: { 'text-color': C.state, 'text-opacity': 0.85, 'text-halo-color': C.paper, 'text-halo-width': 1 } },
        place('capital', kind('state_capital', 'capital'), lin(2.5, 11.5, 12, 24), BOLD, 4, 'atlas-star', 14),
        // further out than the detailed map names them
        { id: 'capitals-far', type: 'symbol', source: 'towns', minzoom: 2.3, maxzoom: 4, filter: ['get', 'capital'], layout: { 'text-field': ['get', 'name'], 'text-font': BOLD, 'text-size': lin(2.5, 11.5, 12, 24), 'icon-image': 'atlas-star', 'text-variable-anchor': ['left', 'right', 'bottom', 'top'], 'text-radial-offset': 0.55, 'text-justify': 'auto', 'symbol-sort-key': ['-', 0, ['get', 'pop']] }, paint: { 'text-color': C.ink, 'text-halo-color': C.paper, 'text-halo-width': 1.4 } },
        { id: 'pins', type: 'symbol', source: 'pins', layout: { 'icon-image': ['coalesce', ['get', 'icon'], 'atlas-pin'], 'icon-anchor': 'bottom', 'icon-allow-overlap': true, 'text-field': ['get', 'label'], 'text-font': BOLD, 'text-size': 13, 'text-anchor': 'top', 'text-offset': [0, 0.2], 'text-optional': true }, paint: { 'text-color': '#8c0f14', 'text-halo-color': '#fff', 'text-halo-width': 1.8 } },
      ],
    };
  };

  /* the map symbols, drawn here so there's no image file to fetch */
  window.atlasIcons = (map, look = 'atlas') => {
    const C = LOOKS[look], INK = look === 'satellite' ? '#10181c' : C.ink;
    const draw = (id, w, h, fn, opts = {}) => {
      const r = 2, c = document.createElement('canvas'); c.width = w * r; c.height = h * r;
      const g = c.getContext('2d'); g.scale(r, r); fn(g);
      if (!map.hasImage(id)) map.addImage(id, g.getImageData(0, 0, w * r, h * r), { pixelRatio: r, ...opts });
    };
    const ring = (g, x, y, rad, fill, stroke, lw) => { g.beginPath(); g.arc(x, y, rad, 0, 7); g.fillStyle = fill; g.fill(); g.lineWidth = lw; g.strokeStyle = stroke; g.stroke(); };
    draw('atlas-dot', 9, 9, (g) => ring(g, 4.5, 4.5, 2.6, C.dot, INK, 1.3));
    draw('atlas-ring', 13, 13, (g) => { ring(g, 6.5, 6.5, 5, C.dot, INK, 1.4); ring(g, 6.5, 6.5, 1.8, INK, INK, 0.5); });
    draw('atlas-star', 17, 17, (g) => { g.beginPath(); for (let i = 0; i < 10; i++) { const a = -Math.PI / 2 + (i * Math.PI) / 5, q = i % 2 ? 3.2 : 7.6; g[i ? 'lineTo' : 'moveTo'](8.5 + q * Math.cos(a), 8.5 + q * Math.sin(a)); } g.closePath(); g.fillStyle = C.red; g.fill(); g.strokeStyle = INK; g.lineWidth = 1; g.stroke(); });
    draw('atlas-shield', 20, 14, (g) => { g.fillStyle = C.shield; g.strokeStyle = '#fff'; g.lineWidth = 1.2; g.beginPath(); g.roundRect(1, 1, 18, 12, 2); g.fill(); g.stroke(); }, { stretchX: [[10, 30]], stretchY: [[8, 20]], content: [6, 4, 34, 24] });
    const sign = (id, bg, fn) => draw(id, 17, 17, (g) => { g.fillStyle = bg; g.fillRect(1, 1, 15, 15); g.strokeStyle = INK; g.lineWidth = 1; g.strokeRect(1.5, 1.5, 14, 14); g.fillStyle = '#fff'; g.strokeStyle = '#fff'; fn(g); });
    sign('atlas-medical', '#c9302c', (g) => { g.fillRect(7, 4, 3, 9); g.fillRect(4, 7, 9, 3); });
    sign('atlas-emergency', '#1c3f94', (g) => { g.fillRect(7, 3.5, 3, 6); g.fillRect(7, 11, 3, 2.5); });
    sign('atlas-fuel', '#3a3a36', (g) => { g.fillRect(4, 4, 6, 9); g.fillStyle = '#3a3a36'; g.fillRect(5.2, 5.2, 3.6, 2.6); g.lineWidth = 1.2; g.beginPath(); g.moveTo(10.5, 6); g.lineTo(13, 7.5); g.lineTo(13, 12); g.lineTo(10.5, 12); g.stroke(); });
    sign('atlas-water', '#2374a8', (g) => { g.beginPath(); g.moveTo(8.5, 3.5); g.quadraticCurveTo(13.5, 9.5, 8.5, 13.5); g.quadraticCurveTo(3.5, 9.5, 8.5, 3.5); g.fill(); });
    const pin = (id, color) => draw(id, 22, 32, (g) => { g.fillStyle = 'rgba(0,0,0,.3)'; g.beginPath(); g.ellipse(13, 30, 6, 1.8, 0, 0, 7); g.fill(); g.strokeStyle = '#3b3b38'; g.lineWidth = 2; g.beginPath(); g.moveTo(11, 17); g.lineTo(11, 31); g.stroke(); const s = g.createRadialGradient(8, 7, 1, 11, 10, 10); s.addColorStop(0, '#fff'); s.addColorStop(0.25, color); s.addColorStop(1, '#240404'); g.fillStyle = s; g.beginPath(); g.arc(11, 10, 8.5, 0, 7); g.fill(); });
    pin('atlas-pin', '#d8232a'); pin('atlas-pin-blue', '#1f6fb5'); pin('atlas-pin-green', '#23894a'); pin('atlas-pin-gold', '#e0a21b');
  };
})();
