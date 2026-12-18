import * as THREE from 'three'

/* ── atmospheric wireframe wave ───────────────────────────────────────────
   A single LineSegments grid in its own scene, rendered before the veil.
   Displacement, fog and pointer swell all run in the vertex stage; the
   fragment stage only tints and fades — no per-pixel noise, one draw call. */

const COLS = 64
const ROWS = 60
const X_MIN = -24
const X_MAX = 24
const Z_MIN = -44
const Z_MAX = 7

const clamp = (value: number, min: number, max: number) => Math.min(max, Math.max(min, value))
const lerp = (a: number, b: number, t: number) => a + (b - a) * t

const waveVertexShader = /* glsl */ `
  uniform float uTime;
  uniform vec2 uPointer;
  uniform float uPointerStrength;
  uniform float uEnergy;

  varying float vFade;
  varying float vCrest;
  varying float vTone;
  varying float vNear;

  float waveHeight(vec2 p, float t) {
    float h = 0.0;
    h += sin(p.x * 0.17 + p.y * 0.06 + t * 0.32) * 0.58;
    h += sin(p.y * 0.24 - p.x * 0.05 - t * 0.26 + 1.4) * 0.5;
    h += sin((p.x - p.y) * 0.115 + t * 0.19 + 0.6) * 0.4;
    h += sin(p.y * 0.5 + p.x * 0.12 + t * 0.44) * 0.12;
    return h;
  }

  void main() {
    vec3 p = position;
    float h = waveHeight(p.xz, uTime);

    /* Pointer: a soft swell under the cursor with one slow ripple. Restrained
       by uPointerStrength, which only rises after the pointer has moved. */
    float dist = distance(p.xz, uPointer);
    float lift = exp(-dist * dist * 0.03) * uPointerStrength;
    h += lift * 0.6;
    h += sin(dist * 1.15 - uTime * 1.05) * exp(-dist * 0.26) * uPointerStrength * 0.13;

    h *= 1.0 + uEnergy * 0.22;
    p.y = h;

    vec4 world = modelMatrix * vec4(p, 1.0);
    vec4 mv = viewMatrix * world;
    gl_Position = projectionMatrix * mv;

    float camDist = length(mv.xyz);
    float sideFade = 1.0 - smoothstep(13.0, 22.0, abs(p.x));
    float farFade = 1.0 - smoothstep(24.0, 42.0, camDist);
    float nearFade = smoothstep(1.4, 3.6, camDist);
    float tailFade = smoothstep(-44.0, -30.0, p.z);
    vFade = sideFade * farFade * nearFade * tailFade;

    vCrest = smoothstep(-0.9, 1.3, h);
    vTone = clamp(p.x * 0.016 + p.z * 0.007 + 0.46 + sin(uTime * 0.06) * 0.04, 0.0, 1.0);
    vNear = clamp(1.0 - camDist / 32.0, 0.0, 1.0);
  }
`

const waveFragmentShader = /* glsl */ `
  uniform vec3 uColorA;
  uniform vec3 uColorB;
  uniform float uOpacity;
  uniform float uTheme;

  varying float vFade;
  varying float vCrest;
  varying float vTone;
  varying float vNear;

  void main() {
    float tone = smoothstep(0.16, 0.9, vTone + (vCrest - 0.5) * 0.28);
    vec3 col = mix(uColorA, uColorB, tone);
    float alpha = uOpacity * vFade * (0.4 + 0.6 * vCrest) * (0.55 + 0.45 * vNear);
    alpha *= mix(1.0, 0.95, uTheme);
    if (alpha < 0.002) discard;
    gl_FragColor = vec4(col, alpha);

    #include <tonemapping_fragment>
    #include <colorspace_fragment>
  }
`

function buildGridGeometry() {
  const dx = (X_MAX - X_MIN) / COLS
  const dz = (Z_MAX - Z_MIN) / ROWS
  const segments = (ROWS + 1) * COLS + (COLS + 1) * ROWS
  const positions = new Float32Array(segments * 2 * 3)
  let o = 0
  const push = (x: number, z: number) => {
    positions[o] = x
    positions[o + 1] = 0
    positions[o + 2] = z
    o += 3
  }
  for (let j = 0; j <= ROWS; j += 1) {
    const z = Z_MIN + j * dz
    for (let i = 0; i < COLS; i += 1) {
      push(X_MIN + i * dx, z)
      push(X_MIN + (i + 1) * dx, z)
    }
  }
  for (let i = 0; i <= COLS; i += 1) {
    const x = X_MIN + i * dx
    for (let j = 0; j < ROWS; j += 1) {
      push(x, Z_MIN + j * dz)
      push(x, Z_MIN + (j + 1) * dz)
    }
  }
  const geometry = new THREE.BufferGeometry()
  geometry.setAttribute('position', new THREE.BufferAttribute(positions, 3))
  return geometry
}

export interface WaveMeshUpdate {
  time: number
  pointerX: number
  pointerY: number
  pointerStrength: number
  energy: number
  themeMix: number
}

export interface WaveMeshHandle {
  resize: (width: number, height: number, isMobile: boolean) => void
  update: (state: WaveMeshUpdate) => void
  render: (renderer: THREE.WebGLRenderer) => void
  dispose: () => void
}

const DARK_A = new THREE.Color('#6a60ea')
const DARK_B = new THREE.Color('#55cfe2')
const LIGHT_A = new THREE.Color('#5743c0')
const LIGHT_B = new THREE.Color('#0d8fa1')

export function createWaveMesh(width: number, height: number, isMobile: boolean): WaveMeshHandle {
  const scene = new THREE.Scene()
  const camera = new THREE.PerspectiveCamera(46, width / height, 0.1, 120)

  const geometry = buildGridGeometry()
  const material = new THREE.ShaderMaterial({
    vertexShader: waveVertexShader,
    fragmentShader: waveFragmentShader,
    uniforms: {
      uTime: { value: 0 },
      uPointer: { value: new THREE.Vector2(0, 4) },
      uPointerStrength: { value: 0 },
      uEnergy: { value: 0 },
      uColorA: { value: new THREE.Color().copy(DARK_A) },
      uColorB: { value: new THREE.Color().copy(DARK_B) },
      uOpacity: { value: 0.62 },
      uTheme: { value: 0 },
    },
    transparent: true,
    depthWrite: false,
    depthTest: false,
    blending: THREE.AdditiveBlending,
  })
  const mesh = new THREE.LineSegments(geometry, material)
  mesh.frustumCulled = false
  mesh.renderOrder = 0
  scene.add(mesh)

  const basePos = new THREE.Vector3(0, 3.5, 9.4)
  const baseLook = new THREE.Vector3(0, 0.75, -5.2)
  const raycaster = new THREE.Raycaster()
  const pointerNdc = new THREE.Vector2()
  const groundPlane = new THREE.Plane(new THREE.Vector3(0, 1, 0), 0)
  const hit = new THREE.Vector3()
  const pointerWorld = new THREE.Vector2(0, 4)

  let lightMode = false

  const resize = (nextWidth: number, nextHeight: number, mobile: boolean) => {
    const aspect = nextWidth / Math.max(1, nextHeight)
    const portrait = mobile || aspect < 0.85
    camera.aspect = aspect
    camera.fov = portrait ? 58 : 46
    basePos.set(0, portrait ? 4.5 : 3.5, portrait ? 12.2 : 9.4)
    baseLook.set(0, portrait ? 0.7 : 0.75, portrait ? -4.6 : -5.2)
    camera.position.copy(basePos)
    camera.lookAt(baseLook)
    camera.updateProjectionMatrix()
    camera.updateMatrixWorld()
  }

  resize(width, height, isMobile)

  const update = ({ time, pointerX, pointerY, pointerStrength, energy, themeMix }: WaveMeshUpdate) => {
    const uniforms = material.uniforms
    const nextLight = themeMix > 0.5
    if (nextLight !== lightMode) {
      lightMode = nextLight
      material.blending = lightMode ? THREE.NormalBlending : THREE.AdditiveBlending
    }

    uniforms.uTheme.value = themeMix
    uniforms.uTime.value = time
    uniforms.uEnergy.value = energy
    uniforms.uPointerStrength.value = pointerStrength
    uniforms.uOpacity.value = lerp(0.54, 0.44, themeMix)
    uniforms.uColorA.value.copy(DARK_A).lerp(LIGHT_A, themeMix)
    uniforms.uColorB.value.copy(DARK_B).lerp(LIGHT_B, themeMix)

    camera.position.set(basePos.x + pointerX * 1.1, basePos.y - pointerY * 0.3, basePos.z)
    camera.lookAt(baseLook.x + pointerX * 0.5, baseLook.y - pointerY * 0.14, baseLook.z)
    camera.updateMatrixWorld()

    pointerNdc.set(clamp(pointerX, -1, 1), clamp(-pointerY, -1, 1))
    raycaster.setFromCamera(pointerNdc, camera)
    if (raycaster.ray.intersectPlane(groundPlane, hit)) {
      pointerWorld.set(clamp(hit.x, -20, 20), clamp(hit.z, -40, 4))
    }
    uniforms.uPointer.value.copy(pointerWorld)
  }

  const render = (renderer: THREE.WebGLRenderer) => {
    renderer.render(scene, camera)
  }

  const dispose = () => {
    geometry.dispose()
    material.dispose()
  }

  return { resize, update, render, dispose }
}
