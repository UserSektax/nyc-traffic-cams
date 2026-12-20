// The 3D view: a map you can tilt and turn, with buildings standing up and every camera as a pin you can tap.
// It opens over the flat map from its "3D" button and goes back with "2D", keeping the same place.
// MapLibre GL draws it, loaded only the first time 3D is opened. The ground is the same Esri map as the flat map;
// buildings and their heights come from OpenFreeMap's OpenStreetMap tiles. index.html passes in what it shares.
window.NYC_MAP3D = ({$, state, openViewer, isDown, onMap}) => {
const LIB = {
  js: ['https://unpkg.com/maplibre-gl@5.24.2/dist/maplibre-gl.js', 'sha384-X6kbdejl82fAIaiA17OIV7LfhWyT6rQvwuUjE6h1+vcrMM+DMjVkzy6lgHDrNksF'],
  css: ['https://unpkg.com/maplibre-gl@5.24.2/dist/maplibre-gl.css', 'sha384-uTttxo/aOKbdE5RlD/SPzSDoDmNvGlUYPjONi2MN/b7c9HPSvW07OIuyP7uL6jxK'],
};
const ESRI = name => `https://server.arcgisonline.com/ArcGIS/rest/services/Canvas/${name}/MapServer/tile/{z}/{y}/{x}`;
const BUILDINGS = 'https://tiles.openfreemap.org/planet';
// Ground height (the Palisades, Fort Tryon, Staten Island's hills) from the free Terrain Tiles on AWS (Mapzen terrarium)
const TERRAIN = 'https://s3.amazonaws.com/elevation-tiles-prod/terrarium/{z}/{x}/{y}.png';
const TAP_PX = matchMedia('(pointer: coarse)').matches ? 14 : 5;
// Black obsidian buildings: near-black glass, a touch of violet in the tall towers, lit cold from the southwest so
// their faces show a dark sheen against the pale streets.
const OBSIDIAN = {
  'fill-extrusion-color': ['interpolate', ['linear'], ['coalesce', ['get', 'render_height'], 10], 0, '#030304', 60, '#08080b', 200, '#121118'],
  'fill-extrusion-opacity': .96, 'fill-extrusion-vertical-gradient': true,
  'fill-extrusion-height': ['coalesce', ['get', 'render_height'], 10], 'fill-extrusion-base': ['coalesce', ['get', 'render_min_height'], 0]};
const LIGHT = {anchor: 'map', position: [1.4, 210, 40], color: '#d4dbff', intensity: .3};
let flat = null, box = null, gl = null, loading = null, btn = null;

function load() {
  if (window.maplibregl) return Promise.resolve();
  return loading ||= new Promise((resolve, reject) => {
    const css = Object.assign(document.createElement('link'), {rel: 'stylesheet', href: LIB.css[0], integrity: LIB.css[1], crossOrigin: ''});
    const js = Object.assign(document.createElement('script'), {src: LIB.js[0], integrity: LIB.js[1], crossOrigin: ''});
    js.onload = resolve;
    js.onerror = () => { loading = null; reject(new Error('3D map failed to load')); };
    document.head.append(css, js);
  });
}

function attach(m) {
  flat = m;
  const Ctl = L.Control.extend({onAdd() {
    btn = Object.assign(document.createElement('button'), {type: 'button', id: 'go3d', className: 'tool', textContent: '3D', title: 'Tilt the map and see the buildings'});
    L.DomEvent.disableClickPropagation(btn);
    btn.addEventListener('click', open);
    return btn;
  }});
  new Ctl({position: 'topleft'}).addTo(flat);
}

const camsData = () => ({type: 'FeatureCollection', features: onMap().map(c => ({type: 'Feature',
  geometry: {type: 'Point', coordinates: [c.lng, c.lat]}, properties: {id: c.id, down: isDown(c) ? 1 : 0, stream: c.kind === 'stream' ? 1 : 0}}))});

async function open() {
  btn.disabled = true;
  try { await load(); } catch { btn.disabled = false; state.say?.('The 3D map needs an internet connection.'); return; }
  btn.disabled = false;
  if (!box) {
    box = document.createElement('div');
    box.id = 'map3d';
    box.innerHTML = '<div id="gl3d"></div><button type="button" id="go2d" class="tool">2D</button><p id="note3d" role="status">Drag with two fingers (or right-drag) to tilt and turn.</p>';
    L.DomEvent.disableClickPropagation(box);
    L.DomEvent.disableScrollPropagation(box);
    flat.getContainer().append(box);
    box.querySelector('#go2d').addEventListener('click', close);
  }
  box.hidden = false;
  const c = flat.getCenter();
  if (!gl) {
    gl = new maplibregl.Map({container: 'gl3d', center: [c.lng, c.lat], zoom: Math.max(flat.getZoom() - 1, 14.5), pitch: 60, bearing: -29, maxPitch: 75,
      attributionControl: {compact: true},
      style: {version: 8, light: LIGHT, sources: {
        base: {type: 'raster', tiles: [ESRI('World_Light_Gray_Base')], tileSize: 256, maxzoom: 16, attribution: 'Tiles &copy; Esri &mdash; Esri, HERE, Garmin, &copy; OpenStreetMap contributors'},
        names: {type: 'raster', tiles: [ESRI('World_Light_Gray_Reference')], tileSize: 256, maxzoom: 16},
        omt: {type: 'vector', url: BUILDINGS, attribution: '<a href="https://openfreemap.org">OpenFreeMap</a> &copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a>'},
        cams: {type: 'geojson', data: camsData()},
        dem: {type: 'raster-dem', tiles: [TERRAIN], tileSize: 256, maxzoom: 15, encoding: 'terrarium', attribution: 'Terrain: Mapzen, USGS'},
        shade: {type: 'raster-dem', tiles: [TERRAIN], tileSize: 256, maxzoom: 15, encoding: 'terrarium'},
      }, layers: [
        {id: 'base', type: 'raster', source: 'base'},
        {id: 'hills', type: 'hillshade', source: 'shade', paint: {'hillshade-exaggeration': .35, 'hillshade-shadow-color': '#3b3830'}},
        {id: 'names', type: 'raster', source: 'names'},
        {id: 'buildings', type: 'fill-extrusion', source: 'omt', 'source-layer': 'building', minzoom: 13, paint: OBSIDIAN},
        {id: 'cams', type: 'circle', source: 'cams', paint: {
          'circle-radius': ['interpolate', ['linear'], ['zoom'], 10, 2, 15, 5, 18, 8],
          'circle-color': ['case', ['==', ['get', 'down'], 1], '#e4dfca', ['==', ['get', 'stream'], 1], '#8a2e1f', '#c9a227'],
          'circle-stroke-color': ['case', ['==', ['get', 'down'], 1], '#8a2e1f', '#1a1814'], 'circle-stroke-width': 1.5}}, // gold pins read on the black towers
      ], terrain: {source: 'dem', exaggeration: 1}}});
    gl.addControl(new maplibregl.NavigationControl({visualizePitch: true}), 'top-right');
    gl.on('error', () => {}); // a tile that can't load (no connection, the building tiles down) just stays empty
    gl.on('click', e => {
      const p = e.point, hit = gl.queryRenderedFeatures([[p.x - TAP_PX, p.y - TAP_PX], [p.x + TAP_PX, p.y + TAP_PX]], {layers: ['cams']});
      if (!hit.length) return;
      // the nearest pin to the tap
      const near = hit.map(f => [f, gl.project(f.geometry.coordinates)]).sort((a, b) => a[1].dist(p) - b[1].dist(p))[0][0];
      openViewer(near.properties.id);
    });
    gl.on('mousemove', e => { gl.getCanvas().style.cursor = gl.queryRenderedFeatures(e.point, {layers: ['cams']}).length ? 'pointer' : ''; });
    window.__map3d = gl; // for the tests
  } else {
    gl.getSource('cams')?.setData(camsData());
    gl.jumpTo({center: [c.lng, c.lat], zoom: Math.max(flat.getZoom() - 1, 14.5)});
    gl.resize();
  }
}
function close() {
  if (!box) return;
  box.hidden = true;
  if (gl) { const c = gl.getCenter(); flat.setView([c.lat, c.lng], Math.round(gl.getZoom() + 1)); }
}
return {attach, OBSIDIAN, refresh: () => gl && !box.hidden && gl.getSource('cams')?.setData(camsData()), isOpen: () => !!box && !box.hidden};
};
