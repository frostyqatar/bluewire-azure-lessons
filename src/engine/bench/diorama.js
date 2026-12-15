/*
 * diorama.js â€” V-04 paper-diorama rig: ortho camera, warm lighting, soft VSM shadows,
 * paper floor + grid (overlay layer), and a small orbit view model.
 */
import * as THREE from 'three';
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js';
import { OVERLAY_LAYER } from './ink.js';

const clamp = (v, a, b) => Math.min(b, Math.max(a, v));

export function createDiorama({
  canvas,
  background = '#f6eddd',
  viewSize: initialViewSize = 4.4,
  shadowSize = 8,
  shadowFar = 40,
  shadowMapSize = 2048,
  exposure = 1,
} = {}) {
  let viewSize = initialViewSize;
  const renderer = new THREE.WebGLRenderer({ canvas, antialias: false, alpha: false, powerPreference: 'high-performance' });
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.VSMShadowMap;
  renderer.shadowMap.autoUpdate = false;
  renderer.shadowMap.needsUpdate = true;
  renderer.toneMappingExposure = exposure;

  const scene = new THREE.Scene();
  scene.background = new THREE.Color(background);

  // image-based lighting (soft, low intensity â€” the paper palette does most of the work)
  const pmrem = new THREE.PMREMGenerator(renderer);
  scene.environment = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;
  scene.environmentIntensity = 0.4;
  pmrem.dispose();

  // lights: warm hemisphere + key from front-left + shadow-only white light from back-right
  scene.add(new THREE.HemisphereLight('#fffaf3', '#c2ae90', 0.55));
  const key = new THREE.DirectionalLight('#fff6ea', 1.25);
  key.position.set(-6, 11, 8);
  scene.add(key);

  const shadowLight = new THREE.DirectionalLight('#ffffff', 0.001);
  shadowLight.position.set(7, 12, -5);
  shadowLight.target.position.set(0.4, 0, 0.3);
  shadowLight.castShadow = true;
  shadowLight.shadow.mapSize.set(shadowMapSize, shadowMapSize);
  const sc = shadowLight.shadow.camera;
  sc.left = -shadowSize; sc.right = shadowSize; sc.top = shadowSize; sc.bottom = -shadowSize;
  sc.near = 1; sc.far = shadowFar;
  shadowLight.shadow.radius = 9;
  shadowLight.shadow.blurSamples = 16;
  shadowLight.shadow.bias = -0.0004;
  scene.add(shadowLight, shadowLight.target);

  const camera = new THREE.OrthographicCamera(-1, 1, 1, -1, 0.1, 80);
  const DIST = 34;
  const home = { target: new THREE.Vector3(0.1, 0.95, 0.35), azimuth: THREE.MathUtils.degToRad(30), elevation: THREE.MathUtils.degToRad(35), zoom: 1 };
  const view = { target: home.target.clone(), azimuth: home.azimuth, elevation: home.elevation, zoom: home.zoom };
  let aspect = 1.4;

  function applyView() {
    const { target, azimuth, elevation, zoom } = view;
    const ce = Math.cos(elevation), se = Math.sin(elevation);
    camera.position.set(target.x + DIST * Math.sin(azimuth) * ce, target.y + DIST * se, target.z + DIST * Math.cos(azimuth) * ce);
    camera.lookAt(target);
    camera.left = (-viewSize * aspect) / zoom;
    camera.right = (viewSize * aspect) / zoom;
    camera.top = viewSize / zoom;
    camera.bottom = -viewSize / zoom;
    camera.updateProjectionMatrix();
  }

  function setSize(w, h, pr) {
    renderer.setPixelRatio(pr);
    renderer.setSize(w, h, false);
    aspect = w / h;
    applyView();
  }

  /** A soft shadow-catching paper floor plus a faint grid (grid on the overlay layer, so no ink). */
  function addGround({ size = 60, color = '#efe3d1', grid = true, gridSize = 40, gridA = '#c9b79f', gridB = '#e1d4c1', gridOpacity = 0.55 } = {}) {
    const floor = new THREE.Mesh(
      new THREE.PlaneGeometry(size, size),
      new THREE.MeshStandardMaterial({ color, roughness: 1, metalness: 0 }),
    );
    floor.rotation.x = -Math.PI / 2;
    floor.position.y = 0;
    floor.receiveShadow = true;
    floor.name = 'floor';
    scene.add(floor);
    let helper = null;
    if (grid) {
      helper = new THREE.GridHelper(gridSize, gridSize, gridA, gridB);
      helper.position.y = 0.004;
      helper.material.transparent = true;
      helper.material.opacity = gridOpacity;
      helper.material.depthWrite = false;
      helper.layers.set(OVERLAY_LAYER);
      helper.renderOrder = -1;
      scene.add(helper);
    }
    return { floor, grid: helper };
  }

  /** Drag to orbit (azimuth/elevation), wheel to zoom. Calls onChange() when the view moved. */
  function bindOrbit(el, { onChange } = {}) {
    let drag = null;
    el.addEventListener('pointerdown', (e) => {
      if (e.button !== 0) return;
      drag = { id: e.pointerId, x: e.clientX, y: e.clientY };
      try { el.setPointerCapture(e.pointerId); } catch { /* ignore */ }
      el.classList.add('is-dragging');
    });
    el.addEventListener('pointermove', (e) => {
      if (!drag || e.pointerId !== drag.id) return;
      const dx = e.clientX - drag.x, dy = e.clientY - drag.y;
      drag.x = e.clientX; drag.y = e.clientY;
      view.azimuth -= dx * 0.006;
      view.elevation = clamp(view.elevation + dy * 0.005, 0.2, 1.42);
      onChange?.();
    });
    const end = (e) => {
      if (drag && e.pointerId === drag.id) { drag = null; el.classList.remove('is-dragging'); }
    };
    el.addEventListener('pointerup', end);
    el.addEventListener('pointercancel', end);
    el.addEventListener('wheel', (e) => {
      e.preventDefault();
      view.zoom = clamp(view.zoom * Math.exp(-e.deltaY * 0.0012), 0.72, 2.4);
      onChange?.();
    }, { passive: false });
  }

  function resetView() {
    view.target.copy(home.target);
    view.azimuth = home.azimuth;
    view.elevation = home.elevation;
    view.zoom = home.zoom;
  }

  return { renderer, scene, camera, view, home, applyView, setSize, addGround, bindOrbit, resetView, requestShadowUpdate: () => { renderer.shadowMap.needsUpdate = true; }, setViewSize: (v) => { viewSize = v; applyView(); }, getViewSize: () => viewSize };
}
