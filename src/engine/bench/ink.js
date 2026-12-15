/*
 * ink.js — V-01 Ink-outline post-process for the paper-diorama look.
 *
 * The scene is rendered twice every frame:
 *   1. colour pass  -> MSAA half-float target (antialiasing comes from here, not the canvas)
 *   2. normal pass  -> MeshNormalMaterial + depth texture (layer 0 only; overlay layer 1 is skipped)
 * A fullscreen shader draws ink where the normal target steps in depth, creases in normal,
 * or meets empty space (silhouette). Overlay objects (flow markers, grid helper, glow) live on
 * OVERLAY layer 1 and only appear in the colour pass.
 */
import * as THREE from 'three';

export const OVERLAY_LAYER = 1;

const VERT = /* glsl */`
varying vec2 vUv;
void main() {
  vUv = uv;
  gl_Position = vec4(position.xy, 0.0, 1.0);
}
`;

const FRAG = /* glsl */`
uniform sampler2D tColor;
uniform sampler2D tNormal;
uniform sampler2D tDepth;
uniform vec2 texel;
uniform float thickness;
uniform float depthRange;
uniform float depthThreshold;
uniform float normalThreshold;
uniform vec3 lineColor;
uniform float lineOpacity;
varying vec2 vUv;

float depthAt(vec2 uv) { return texture2D(tDepth, uv).r * depthRange; }

float edgePair(vec2 uv, vec2 off, float d0, vec4 n0) {
  vec4 na = texture2D(tNormal, uv + off);
  vec4 nb = texture2D(tNormal, uv - off);
  float da = depthAt(uv + off);
  float db = depthAt(uv - off);

  // silhouette against empty space (normal target alpha = 0 where nothing was drawn)
  float e = max(abs(na.a - n0.a), abs(nb.a - n0.a));

  if (n0.a > 0.5) {
    // depth: second derivative ignores sloped planes, catches steps
    float lap = abs(da + db - 2.0 * d0);
    float stepA = (na.a > 0.5) ? abs(da - d0) : 0.0;
    float stepB = (nb.a > 0.5) ? abs(db - d0) : 0.0;
    e = max(e, smoothstep(depthThreshold, depthThreshold * 2.0, min(lap, max(stepA, stepB) * 2.0)));

    // normal creases
    vec3 c = n0.xyz * 2.0 - 1.0;
    float ca = na.a > 0.5 ? 1.0 - dot(c, na.xyz * 2.0 - 1.0) : 0.0;
    float cb = nb.a > 0.5 ? 1.0 - dot(c, nb.xyz * 2.0 - 1.0) : 0.0;
    e = max(e, 0.9 * smoothstep(normalThreshold, normalThreshold * 2.2, max(ca, cb)));
  }
  return e;
}

void main() {
  vec4 col = texture2D(tColor, vUv);
  vec4 n0 = texture2D(tNormal, vUv);
  float d0 = depthAt(vUv);

  vec2 o = texel * thickness;
  float e = 0.0;
  e = max(e, edgePair(vUv, vec2(o.x, 0.0), d0, n0));
  e = max(e, edgePair(vUv, vec2(0.0, o.y), d0, n0));
  e = max(e, edgePair(vUv, vec2(o.x, o.y) * 0.7071, d0, n0));
  e = max(e, edgePair(vUv, vec2(o.x, -o.y) * 0.7071, d0, n0));
  // softer outer ring for smoother line edges
  float e2 = 0.0;
  vec2 o2 = o * 1.5;
  e2 = max(e2, edgePair(vUv, vec2(o2.x, 0.0), d0, n0));
  e2 = max(e2, edgePair(vUv, vec2(0.0, o2.y), d0, n0));
  e = max(e, e2 * 0.35);
  e *= lineOpacity;

  vec3 rgb = mix(col.rgb, lineColor, clamp(e, 0.0, 1.0));
  gl_FragColor = vec4(rgb, 1.0);
  #include <colorspace_fragment>
}
`;

export function createInkPass(renderer, {
  lineColor = '#18213d',
  thickness = 1.35,
  lineOpacity = 1,
  depthThreshold = 0.35,
  normalThreshold = 0.22,
} = {}) {
  const size = { w: 1, h: 1, pr: 1 };

  const colorTarget = new THREE.WebGLRenderTarget(1, 1, { type: THREE.HalfFloatType, samples: 4 });
  const normalTarget = new THREE.WebGLRenderTarget(1, 1, { type: THREE.HalfFloatType, depthTexture: new THREE.DepthTexture(1, 1) });
  const normalMat = new THREE.MeshNormalMaterial();

  const material = new THREE.ShaderMaterial({
    vertexShader: VERT,
    fragmentShader: FRAG,
    uniforms: {
      tColor: { value: colorTarget.texture },
      tNormal: { value: normalTarget.texture },
      tDepth: { value: normalTarget.depthTexture },
      texel: { value: new THREE.Vector2(1, 1) },
      thickness: { value: thickness },
      depthRange: { value: 100 },
      depthThreshold: { value: depthThreshold },
      normalThreshold: { value: normalThreshold },
      lineColor: { value: new THREE.Color(lineColor) },
      lineOpacity: { value: lineOpacity },
    },
    depthTest: false,
    depthWrite: false,
  });
  const quad = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), material);
  quad.frustumCulled = false;
  const quadScene = new THREE.Scene();
  quadScene.add(quad);
  const quadCam = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);

  function setSize(cssW, cssH, pr) {
    const w = Math.max(1, Math.round(cssW * pr));
    const h = Math.max(1, Math.round(cssH * pr));
    size.w = w; size.h = h; size.pr = pr;
    colorTarget.setSize(w, h);
    normalTarget.setSize(w, h);
    material.uniforms.texel.value.set(1 / w, 1 / h);
    material.uniforms.thickness.value = thickness * pr;
  }

  function render(scene, camera) {
    const prevBg = scene.background;
    const prevClear = new THREE.Color();
    renderer.getClearColor(prevClear);
    const prevClearAlpha = renderer.getClearAlpha();

    // 1. colour pass (layer 0 + overlay layer 1)
    camera.layers.set(0);
    camera.layers.enable(OVERLAY_LAYER);
    renderer.setRenderTarget(colorTarget);
    renderer.setClearColor(0x000000, 1);
    renderer.clear();
    renderer.render(scene, camera);

    // 2. normal + depth pass (layer 0 only, transparent clear)
    scene.overrideMaterial = normalMat;
    if ('background' in scene) scene.background = null;
    camera.layers.set(0);
    renderer.setRenderTarget(normalTarget);
    renderer.setClearColor(0x000000, 0);
    renderer.clear();
    renderer.render(scene, camera);
    scene.overrideMaterial = null;
    if ('background' in scene) scene.background = prevBg;

    // 3. composite ink over colour
    material.uniforms.depthRange.value = camera.far - camera.near;
    renderer.setRenderTarget(null);
    renderer.setClearColor(prevClear, prevClearAlpha);
    renderer.render(quadScene, quadCam);
  }

  return { setSize, render, uniforms: material.uniforms, colorTarget, normalTarget };
}
