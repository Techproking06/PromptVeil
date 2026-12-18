import * as THREE from 'three'
import {
  coreFragmentShader,
  coreVertexShader,
  veilFragmentShader,
  veilVertexShader,
} from './veil-shaders'
import { createWaveMesh } from './wave-mesh'

type Vec3 = readonly [number, number, number]

/* ── the score ─────────────────────────────────────────────────────────────
   One membrane, three layers for depth. Section presets move the whole
   object (camera, sheet, core) rather than fading a background in and out. */

interface Preset {
  cam: Vec3
  look: Vec3
  pos: Vec3
  rot: Vec3
  scale: number
  width: number
  height: number
  fold: number
  freq: number
  twist: number
  opacity: number
  gather: number
  split: number
  core: number
  corePos: Vec3
  branch: number
  band: number
}

const BASE: Preset = {
  cam: [0, 0, 6.1],
  look: [0.35, 0, 0],
  pos: [1.3, 0, 0],
  rot: [0.02, -0.22, 0.02],
  scale: 1,
  width: 2.95,
  height: 5.9,
  fold: 0.56,
  freq: 1,
  twist: 0.55,
  opacity: 0.82,
  gather: 0,
  split: 0,
  core: 0.52,
  corePos: [1.6, 0.08, -0.55],
  branch: 0.04,
  band: 0,
}

const preset = (overrides: Partial<Preset>): Preset => ({ ...BASE, ...overrides })

const PRESETS: Preset[] = [
  // 0 — hero: a tall sheet, held open, catching the studio light.
  preset({
    cam: [0.1, 0.04, 5.9],
    look: [0.46, 0.02, 0],
    pos: [1.36, 0.02, 0],
    rot: [0.03, -0.34, 0.045],
    width: 3.02,
    height: 6.15,
    fold: 0.62,
    twist: 0.62,
    opacity: 0.92,
    core: 0.5,
    corePos: [1.92, 0.12, -0.5],
    branch: 0.05,
  }),
  // 1 — risk: the sheet pulls back and tightens beside the pasted key.
  preset({
    cam: [0.18, 0.14, 6.1],
    look: [0.5, -0.04, -0.1],
    pos: [0.98, 0.16, -0.35],
    rot: [0.055, -0.3, 0.08],
    width: 2.75,
    height: 5.5,
    fold: 0.78,
    freq: 1.14,
    twist: 0.7,
    opacity: 0.7,
    core: 0.4,
    corePos: [1.55, 0.34, -0.8],
    branch: 0.06,
  }),
  // 2 — transform: gathered into a taut band, inspected.
  preset({
    cam: [0, 0.03, 5.2],
    look: [0.34, 0, 0],
    pos: [1.28, 0.04, -0.1],
    rot: [0.01, -0.18, 0.01],
    width: 3.1,
    height: 5.6,
    fold: 0.4,
    freq: 1.35,
    twist: 0.36,
    opacity: 0.86,
    gather: 0.34,
    core: 0.72,
    corePos: [1.62, 0.1, -0.45],
    branch: 0.08,
  }),
  // 3 — architecture: the sheet separates around the shared core.
  // The membrane recedes and dims behind the shared-core and guard cards so
  // the explanation stays readable; the core sphere sits further back.
  preset({
    cam: [0, 0.03, 6.5],
    look: [0, 0.02, -0.2],
    pos: [0, 0.06, -0.1],
    rot: [0.015, 0.015, 0],
    width: 5.6,
    height: 6.9,
    fold: 0.42,
    freq: 0.9,
    twist: 0.3,
    opacity: 0.66,
    split: 1,
    core: 0.92,
    corePos: [0, 0.1, -0.5],
    branch: 0.82,
  }),
  // 4 — decisions: the sheet returns to the right edge, waiting for a verdict.
  preset({
    cam: [0.32, 0.1, 5.9],
    look: [-0.16, 0, -0.1],
    pos: [1.92, 0.04, -0.4],
    rot: [0.04, -0.44, 0.07],
    width: 2.45,
    height: 5.6,
    fold: 0.66,
    freq: 1.2,
    twist: 0.6,
    opacity: 0.68,
    core: 0.42,
    corePos: [-1.5, 0.38, -0.95],
    branch: 0.1,
  }),
  // 5 — practice: one sheet behind the seam between the two paths.
  preset({
    cam: [-0.15, -0.08, 6.2],
    look: [0.12, 0, -0.15],
    pos: [0.2, 0.02, -0.8],
    rot: [0.02, -0.12, 0.02],
    width: 4.2,
    height: 6.4,
    fold: 0.52,
    freq: 0.95,
    twist: 0.4,
    opacity: 0.52,
    split: 0.22,
    core: 0.62,
    corePos: [0, -0.1, -0.1],
    branch: 0.2,
  }),
  // 6 — evidence: reticent, high and to the side of the numbers.
  preset({
    cam: [0.08, 0.16, 6.3],
    look: [0.4, 0.02, -0.1],
    pos: [1.85, 0.24, -0.9],
    rot: [0.04, -0.36, 0.03],
    width: 2.6,
    height: 5.6,
    fold: 0.48,
    freq: 1.05,
    twist: 0.44,
    opacity: 0.48,
    core: 0.34,
    corePos: [2.1, 0.3, -1.1],
    branch: 0.06,
  }),
  // 7 — boundaries: the edge of the sheet, not its centre.
  preset({
    cam: [-0.2, 0.32, 6.2],
    look: [0.28, 0, -0.2],
    pos: [1.62, 0.24, -0.55],
    rot: [0.09, -0.5, 0.08],
    width: 2.7,
    height: 5.9,
    fold: 0.6,
    freq: 1.1,
    twist: 0.62,
    opacity: 0.5,
    core: 0.36,
    corePos: [1.7, 0.1, -0.9],
    branch: 0.08,
  }),
  // 8 — signature: the sheet lies down and settles behind ADITYA.
  preset({
    cam: [0, 0.02, 5.3],
    look: [0, 0.04, 0],
    pos: [0, 0.06, 0.15],
    rot: [0.08, 0.02, 0.01],
    width: 6.4,
    height: 4.6,
    fold: 0.44,
    freq: 0.9,
    twist: 0.24,
    opacity: 0.86,
    core: 0.4,
    corePos: [0, 0.16, -1.2],
    branch: 0.18,
    band: 1,
  }),
]

interface LayerConfig {
  seed: number
  offset: Vec3
  rot: Vec3
  scale: number
  width: number
  height: number
  fold: number
  opacity: number
  tintDeep: string
  tintMid: string
  tintEdge: string
  rim: string
}

const LAYERS: LayerConfig[] = [
  {
    seed: 2.1,
    offset: [0, 0, 0],
    rot: [0, 0, 0],
    scale: 1,
    width: 1,
    height: 1,
    fold: 1,
    opacity: 1,
    tintDeep: '#131a33',
    tintMid: '#4a66d8',
    tintEdge: '#9db4f7',
    rim: '#9aeaf1',
  },
  {
    seed: 5.4,
    offset: [-0.62, 0.22, -1.1],
    rot: [0.05, -0.24, 0.07],
    scale: 1.14,
    width: 1.24,
    height: 1.12,
    fold: 1.18,
    opacity: 0.42,
    tintDeep: '#111830',
    tintMid: '#3b4fa9',
    tintEdge: '#7388d6',
    rim: '#a78bfa',
  },
  {
    seed: 9.2,
    offset: [1.1, -0.28, -2.15],
    rot: [-0.04, 0.3, -0.06],
    scale: 1.32,
    width: 1.5,
    height: 1.24,
    fold: 1.3,
    opacity: 0.26,
    tintDeep: '#0e1426',
    tintMid: '#2c3f6e',
    tintEdge: '#5a6fc0',
    rim: '#68dceb',
  },
]

/* Two tint sets per layer: dark graphite glass and warm-paper glass. The scene
   lerps between them as the theme switches, so the membrane keeps its contrast
   on both surfaces instead of fading into the paper. */
interface TintSet {
  darkDeep: THREE.Color
  darkMid: THREE.Color
  darkEdge: THREE.Color
  darkRim: THREE.Color
  lightDeep: THREE.Color
  lightMid: THREE.Color
  lightEdge: THREE.Color
  lightRim: THREE.Color
}

const TINTS: TintSet[] = [
  {
    darkDeep: new THREE.Color('#1b2554'),
    darkMid: new THREE.Color('#5874f0'),
    darkEdge: new THREE.Color('#bccdff'),
    darkRim: new THREE.Color('#93e9f4'),
    lightDeep: new THREE.Color('#5a50c2'),
    lightMid: new THREE.Color('#7a68e6'),
    lightEdge: new THREE.Color('#3d70d4'),
    lightRim: new THREE.Color('#0c93a8'),
  },
  {
    darkDeep: new THREE.Color('#172046'),
    darkMid: new THREE.Color('#4e63cf'),
    darkEdge: new THREE.Color('#97aaf2'),
    darkRim: new THREE.Color('#b79cff'),
    lightDeep: new THREE.Color('#4f49ae'),
    lightMid: new THREE.Color('#6a60d4'),
    lightEdge: new THREE.Color('#4668c8'),
    lightRim: new THREE.Color('#0e7f98'),
  },
  {
    darkDeep: new THREE.Color('#121b38'),
    darkMid: new THREE.Color('#3f5498'),
    darkEdge: new THREE.Color('#7b90e2'),
    darkRim: new THREE.Color('#70e0ee'),
    lightDeep: new THREE.Color('#44508e'),
    lightMid: new THREE.Color('#5868ba'),
    lightEdge: new THREE.Color('#6978c8'),
    lightRim: new THREE.Color('#18808f'),
  },
]

const readTheme = () => (document.documentElement.getAttribute('data-theme') === 'light' ? 1 : 0)

const clamp = (value: number, min: number, max: number) => Math.min(max, Math.max(min, value))
const lerp = (a: number, b: number, t: number) => a + (b - a) * t
const smoothstep = (min: number, max: number, value: number) => {
  const t = clamp((value - min) / (max - min), 0, 1)
  return t * t * (3 - 2 * t)
}

export interface VeilSceneHandle {
  dispose: () => void
}

export interface VeilSceneOptions {
  onContextLost?: () => void
}

interface SectionMetric {
  index: number
  center: number
}

function makeGlowTexture() {
  const canvas = document.createElement('canvas')
  canvas.width = 128
  canvas.height = 128
  const context = canvas.getContext('2d')
  if (!context) return null

  const gradient = context.createRadialGradient(64, 64, 0, 64, 64, 64)
  gradient.addColorStop(0, 'rgba(167, 139, 250, 0.6)')
  gradient.addColorStop(0.33, 'rgba(82, 110, 219, 0.2)')
  gradient.addColorStop(1, 'rgba(4, 6, 12, 0)')
  context.fillStyle = gradient
  context.fillRect(0, 0, 128, 128)

  const texture = new THREE.CanvasTexture(canvas)
  texture.colorSpace = THREE.SRGBColorSpace
  return texture
}

export function createVeilScene(
  canvas: HTMLCanvasElement,
  options: VeilSceneOptions = {},
): VeilSceneHandle {
  const renderer = new THREE.WebGLRenderer({
    canvas,
    alpha: true,
    antialias: true,
    powerPreference: 'high-performance',
  })
  renderer.setClearColor(0x000000, 0)
  renderer.outputColorSpace = THREE.SRGBColorSpace
  // The wave mesh renders first into the same transparent canvas; the veil
  // scene then draws over it without clearing, so there is one context total.
  renderer.autoClear = false

  const scene = new THREE.Scene()
  const camera = new THREE.PerspectiveCamera(40, 1, 0.1, 60)
  const clockStart = performance.now()

  let width = window.innerWidth
  let height = window.innerHeight
  let isMobile = width < 760
  let cameraDistance = isMobile ? 1.3 : width < 1120 ? 1.1 : 1
  let time = 0
  let lastActivity = performance.now()

  // ── the membrane ──────────────────────────────────────────────────────
  const segmentX = isMobile ? 72 : 128
  const segmentY = isMobile ? 26 : 40
  const membraneGeometry = new THREE.PlaneGeometry(1, 1, segmentX, segmentY)

  const membranes: Array<{
    mesh: THREE.Mesh<THREE.PlaneGeometry, THREE.ShaderMaterial>
    layer: LayerConfig
    material: THREE.ShaderMaterial
    baseOffset: THREE.Vector3
    targetPosition: THREE.Vector3
    targetRotation: THREE.Euler
    targetScale: THREE.Vector3
  }> = []

  LAYERS.forEach((layer, index) => {
    const material = new THREE.ShaderMaterial({
      vertexShader: veilVertexShader,
      fragmentShader: veilFragmentShader,
      uniforms: {
        uTime: { value: 0 },
        uSeed: { value: layer.seed },
        uWidth: { value: BASE.width * layer.width },
        uHeight: { value: BASE.height * layer.height },
        uFold: { value: BASE.fold * layer.fold },
        uFreq: { value: BASE.freq },
        uTwist: { value: BASE.twist },
        uGather: { value: 0 },
        uSplit: { value: 0 },
        uAperture: { value: 0 },
        uSeal: { value: 0 },
        uPleat: { value: 0 },
        uThreat: { value: 0 },
        uFocusY: { value: 0.5 },
        uBand: { value: 0 },
        uRipple: { value: 0 },
        uPointer: { value: new THREE.Vector2(0.62, 0.55) },
        uPointerFast: { value: new THREE.Vector2(0.62, 0.55) },
        uPointerStrength: { value: 0 },
        uSettle: { value: 0 },
        uSweep: { value: 0 },
        uTheme: { value: 0 },
        uOpacity: { value: layer.opacity },
        uScanY: { value: 0.5 },
        uScanStrength: { value: 0 },
        uMood: { value: new THREE.Color('#a78bfa') },
        uMoodAmount: { value: 0 },
        uTintDeep: { value: new THREE.Color(layer.tintDeep) },
        uTintMid: { value: new THREE.Color(layer.tintMid) },
        uTintEdge: { value: new THREE.Color(layer.tintEdge) },
        uRim: { value: new THREE.Color(layer.rim) },
      },
      transparent: true,
      depthWrite: false,
      side: THREE.DoubleSide,
      blending: THREE.NormalBlending,
    })

    const mesh = new THREE.Mesh(membraneGeometry, material)
    mesh.renderOrder = 2 + index
    mesh.position.set(...layer.offset)
    mesh.rotation.set(...layer.rot)
    scene.add(mesh)

    membranes.push({
      mesh,
      layer,
      material,
      baseOffset: new THREE.Vector3(...layer.offset),
      targetPosition: new THREE.Vector3(),
      targetRotation: new THREE.Euler(...layer.rot),
      targetScale: new THREE.Vector3(1, 1, 1),
    })
  })

  // ── shared core ───────────────────────────────────────────────────────
  const coreGroup = new THREE.Group()
  const coreGeometry = new THREE.IcosahedronGeometry(0.62, 2)
  const coreMaterial = new THREE.ShaderMaterial({
    vertexShader: coreVertexShader,
    fragmentShader: coreFragmentShader,
    uniforms: {
      uTime: { value: 0 },
      uTheme: { value: 0 },
      uColor: { value: new THREE.Color('#8065e8') },
      uEdge: { value: new THREE.Color('#9aeaf1') },
      uOpacity: { value: 0.9 },
    },
    transparent: true,
    depthWrite: false,
    side: THREE.FrontSide,
  })
  const core = new THREE.Mesh(coreGeometry, coreMaterial)
  core.renderOrder = 1

  const wireGeometry = new THREE.EdgesGeometry(new THREE.IcosahedronGeometry(0.645, 1))
  const wireMaterial = new THREE.LineBasicMaterial({
    color: 0xa78bfa,
    transparent: true,
    opacity: 0.24,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
  })
  const wire = new THREE.LineSegments(wireGeometry, wireMaterial)
  wire.renderOrder = 1

  const ringGeometry = new THREE.TorusGeometry(0.96, 0.0045, 6, 128)
  const ringMaterialA = new THREE.MeshBasicMaterial({
    color: 0x8065e8,
    transparent: true,
    opacity: 0.3,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
  })
  const ringMaterialB = new THREE.MeshBasicMaterial({
    color: 0x68dceb,
    transparent: true,
    opacity: 0.22,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
  })
  const ringA = new THREE.Mesh(ringGeometry, ringMaterialA)
  const ringB = new THREE.Mesh(ringGeometry, ringMaterialB)
  ringA.rotation.set(1.15, 0.2, 0.35)
  ringB.rotation.set(1.5, -0.4, -0.2)
  ringA.scale.setScalar(1)
  ringB.scale.setScalar(1.34)
  ringA.renderOrder = 1
  ringB.renderOrder = 1

  const glowTexture = makeGlowTexture()
  const glowMaterial = glowTexture
    ? new THREE.SpriteMaterial({
        map: glowTexture,
        transparent: true,
        opacity: 0.24,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
      })
    : null
  const glow = glowMaterial ? new THREE.Sprite(glowMaterial) : null
  if (glow) {
    glow.scale.set(4.4, 4.4, 1)
    glow.renderOrder = 0
    coreGroup.add(glow)
  }

  coreGroup.add(core, wire, ringA, ringB)
  scene.add(coreGroup)

  // ── two converging path bundles ───────────────────────────────────────
  const branchGroup = new THREE.Group()
  const branchMaterials: THREE.LineBasicMaterial[] = []
  for (let i = 0; i < 10; i += 1) {
    const side = i % 2 === 0 ? -1 : 1
    const step = Math.floor(i / 2)
    const vert = (step - 2) * 0.2
    const start = new THREE.Vector3(side * 0.22, vert * 0.5, 0)
    const middle = new THREE.Vector3(
      side * (1.05 + step * 0.22),
      vert + (step % 2 === 0 ? 0.1 : -0.16),
      -0.25 - step * 0.05,
    )
    const end = new THREE.Vector3(
      side * (2.15 + step * 0.34),
      vert * 1.9 + (step % 2 === 0 ? 0.34 : -0.3),
      -0.55 - step * 0.16,
    )
    const curve = new THREE.CatmullRomCurve3([start, middle, end])
    const geometry = new THREE.BufferGeometry().setFromPoints(curve.getPoints(48))
    const material = new THREE.LineBasicMaterial({
      color: side < 0 ? 0x8065e8 : 0x68dceb,
      transparent: true,
      opacity: 0,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    })
    branchMaterials.push(material)
    const line = new THREE.Line(geometry, material)
    line.renderOrder = 1
    branchGroup.add(line)
  }
  scene.add(branchGroup)

  // ── atmospheric wave mesh + theme bindings ────────────────────────────
  const waveMesh = createWaveMesh(width, height, isMobile)

  let themeTarget = readTheme()
  let themeMix = themeTarget
  let lightModeApplied = themeMix > 0.5

  const glowColorDark = new THREE.Color('#ffffff')
  const glowColorLight = new THREE.Color('#8f82d8')
  const ringADark = new THREE.Color('#8065e8')
  const ringALight = new THREE.Color('#5f47c6')
  const ringBDark = new THREE.Color('#68dceb')
  const ringBLight = new THREE.Color('#0d8fa1')
  const wireDark = new THREE.Color('#a78bfa')
  const wireLight = new THREE.Color('#5f47c6')
  const branchDarkA = new THREE.Color('#8065e8')
  const branchLightA = new THREE.Color('#5f47c6')
  const branchDarkB = new THREE.Color('#68dceb')
  const branchLightB = new THREE.Color('#0d8fa1')
  const coreEdgeDark = new THREE.Color('#9aeaf1')
  const coreEdgeLight = new THREE.Color('#0e8fa1')

  const applyThemeBlending = (light: boolean) => {
    lightModeApplied = light
    const blend = light ? THREE.NormalBlending : THREE.AdditiveBlending
    wireMaterial.blending = blend
    ringMaterialA.blending = blend
    ringMaterialB.blending = blend
    if (glowMaterial) glowMaterial.blending = blend
    branchMaterials.forEach((material) => {
      material.blending = blend
    })
  }

  const themeObserver = new MutationObserver(() => {
    themeTarget = readTheme()
  })
  themeObserver.observe(document.documentElement, {
    attributes: true,
    attributeFilter: ['data-theme'],
  })

  // ── measurement ───────────────────────────────────────────────────────
  let metrics: SectionMetric[] = []
  let transformElement: HTMLElement | null = null
  let decisionsElement: HTMLElement | null = null
  let focusElement: HTMLElement | null = null
  let signatureElement: HTMLElement | null = null
  let measureFrame = 0

  // Layout positions captured at measure time. The three per-frame reads in
  // earlier versions forced synchronous layout every animation frame; these
  // values are stable between measures (fixed/sticky sections do not move in
  // document space), so the frame loop can stay layout-free.
  let transformTop = 0
  let transformTravel = 0
  let haveTransform = false
  let focusTop = 0
  let focusHeight = 0
  let haveFocus = false
  let signatureTop = 0
  let haveSignature = false

  const measure = () => {
    measureFrame = 0
    const scrollY = window.scrollY
    metrics = Array.from(document.querySelectorAll<HTMLElement>('[data-veil-section]'))
      .map((element) => {
        const rect = element.getBoundingClientRect()
        return {
          index: Number(element.dataset.veilSection ?? 0),
          center: rect.top + scrollY + rect.height / 2,
        }
      })
      .sort((a, b) => a.index - b.index)
    transformElement = document.getElementById('transform')
    decisionsElement = document.getElementById('decisions')
    focusElement = document.querySelector<HTMLElement>('[data-veil-focus]')
    signatureElement = document.getElementById('signature')

    if (transformElement) {
      const rect = transformElement.getBoundingClientRect()
      transformTop = rect.top + scrollY
      transformTravel = Math.max(0, transformElement.offsetHeight - height)
      haveTransform = true
    }
    if (focusElement) {
      const rect = focusElement.getBoundingClientRect()
      focusTop = rect.top + scrollY
      focusHeight = rect.height
      haveFocus = true
    }
    if (signatureElement) {
      const rect = signatureElement.getBoundingClientRect()
      signatureTop = rect.top + scrollY
      haveSignature = true
    }
  }

  const scheduleMeasure = () => {
    if (!measureFrame) measureFrame = requestAnimationFrame(measure)
  }

  measure()

  // ── pointer / scroll intent ───────────────────────────────────────────
  // Two pointer followers: a slow one the membrane dent trails behind (the
  // sheet drags), and a fast one that leads it — the gleam rides the cursor
  // while the deformation follows a step behind.
  const pointer = { x: 0, y: 0, targetX: 0, targetY: 0, xF: 0, yF: 0, press: 0, targetPress: 0 }
  let pointerSeen = 0
  let pointerSeenTarget = 0
  let scrollVelocity = 0
  let lastScrollY = window.scrollY
  let smoothIndex = 0
  let intro = 0
  let allow = 0
  let seal = 0
  let pleat = 0
  let threat = 0
  let focusY = 0.5
  let band = 0
  let signatureActive = 0
  let footerProgress = 0

  const onPointerMove = (event: PointerEvent) => {
    if (event.pointerType === 'touch') return
    pointer.targetX = (event.clientX / width) * 2 - 1
    pointer.targetY = (event.clientY / height) * 2 - 1
    pointerSeenTarget = 1
    lastActivity = performance.now()
  }
  const onPointerDown = (event: PointerEvent) => {
    if (event.pointerType === 'touch') return
    pointer.targetPress = 1
    lastActivity = performance.now()
  }
  const onPointerUp = () => {
    pointer.targetPress = 0
    lastActivity = performance.now()
  }
  const onScroll = () => {
    scrollVelocity += (window.scrollY - lastScrollY) * 0.0009
    scrollVelocity = clamp(scrollVelocity, -0.9, 0.9)
    lastScrollY = window.scrollY
    lastActivity = performance.now()
  }
  let basePixelRatio = Math.min(window.devicePixelRatio, 1.5)
  let renderScale = 1
  let appliedPixelRatio = -1

  const applyRenderScale = () => {
    const next = basePixelRatio * renderScale
    if (next === appliedPixelRatio) return
    appliedPixelRatio = next
    renderer.setPixelRatio(next)
    renderer.setSize(width, height, false)
  }

  const onResize = () => {
    width = window.innerWidth
    height = window.innerHeight
    isMobile = width < 760
    cameraDistance = isMobile ? 1.3 : width < 1120 ? 1.1 : 1
    camera.aspect = width / height
    camera.fov = isMobile ? 52 : 40
    camera.updateProjectionMatrix()
    // Full internal resolution whenever anything is happening; only a calm,
    // untouched sheet drops to 0.8× internally. Any pointer/scroll restores
    // instantly — the visible moments never pay for the idle ones.
    basePixelRatio = Math.min(window.devicePixelRatio, isMobile ? 1.35 : 1.5)
    applyRenderScale()
    waveMesh.resize(width, height, isMobile)
    scheduleMeasure()
  }

  window.addEventListener('pointermove', onPointerMove, { passive: true })
  window.addEventListener('pointerdown', onPointerDown, { passive: true })
  window.addEventListener('pointerup', onPointerUp, { passive: true })
  window.addEventListener('scroll', onScroll, { passive: true })
  window.addEventListener('resize', onResize)

  const resizeObserver = new ResizeObserver(scheduleMeasure)
  resizeObserver.observe(document.body)
  document.fonts?.ready.then(scheduleMeasure).catch(() => undefined)
  window.setTimeout(scheduleMeasure, 600)

  // ── context loss ──────────────────────────────────────────────────────
  const onContextLost = (event: Event) => {
    event.preventDefault()
    options.onContextLost?.()
  }
  canvas.addEventListener('webglcontextlost', onContextLost)

  // ── helpers ───────────────────────────────────────────────────────────
  const currentLook = new THREE.Vector3(0.46, 0.02, 0)
  const targetLook = new THREE.Vector3()
  const targetCamera = new THREE.Vector3()
  const targetCorePosition = new THREE.Vector3()
  const targetCoreScale = new THREE.Vector3()
  const moodNeutral = new THREE.Color('#8065e8')
  const moodAllow = new THREE.Color('#58d6b1')
  const moodRedact = new THREE.Color('#a78bfa')
  const moodBlock = new THREE.Color('#ff718d')
  const moodLightNeutral = new THREE.Color('#5f47c6')
  const moodLightAllow = new THREE.Color('#1e8f6c')
  const moodLightRedact = new THREE.Color('#6d4fd8')
  const moodLightBlock = new THREE.Color('#c23a57')
  const targetMood = new THREE.Color()
  const currentMood = new THREE.Color('#8065e8')
  const state = {
    gather: PRESETS[0].gather,
    width: PRESETS[0].width,
    height: PRESETS[0].height,
    fold: PRESETS[0].fold,
    freq: PRESETS[0].freq,
    twist: PRESETS[0].twist,
    opacity: PRESETS[0].opacity,
    split: PRESETS[0].split,
    core: PRESETS[0].core,
    branch: PRESETS[0].branch,
    band: PRESETS[0].band,
    scale: PRESETS[0].scale,
  }

  // Continuous pose, shared by every membrane layer.
  const blendedPosition = new THREE.Vector3(...PRESETS[0].pos)
  const blendedRotation = new THREE.Euler(...PRESETS[0].rot)
  const targetBlendedPosition = new THREE.Vector3()
  const targetBlendedRotation = new THREE.Euler()

  const indexFromScroll = () => {
    if (!metrics.length) return 0
    const viewportCentre = window.scrollY + height / 2
    if (viewportCentre <= metrics[0].center) return metrics[0].index
    const last = metrics[metrics.length - 1]
    if (viewportCentre >= last.center) return last.index
    for (let i = 0; i < metrics.length - 1; i += 1) {
      const a = metrics[i]
      const b = metrics[i + 1]
      if (viewportCentre >= a.center && viewportCentre <= b.center) {
        const t = (viewportCentre - a.center) / Math.max(1, b.center - a.center)
        return lerp(a.index, b.index, t)
      }
    }
    return last.index
  }

  const transformProgress = () => {
    if (!haveTransform) return 0
    const scrolled = window.scrollY - transformTop
    if (scrolled <= 0) return 0
    if (transformTravel <= 0 || scrolled >= transformTravel) return 1
    return scrolled / transformTravel
  }

  const blendPreset = (index: number) => {
    const max = PRESETS.length - 1
    const clamped = clamp(index, 0, max)
    const lower = Math.floor(clamped)
    const upper = Math.min(max, lower + 1)
    const t = clamped - lower
    const a = PRESETS[lower]
    const b = PRESETS[upper]

    state.gather = lerp(a.gather, b.gather, t)
    state.width = lerp(a.width, b.width, t)
    state.height = lerp(a.height, b.height, t)
    state.fold = lerp(a.fold, b.fold, t)
    state.freq = lerp(a.freq, b.freq, t)
    state.twist = lerp(a.twist, b.twist, t)
    state.opacity = lerp(a.opacity, b.opacity, t)
    state.split = lerp(a.split, b.split, t)
    state.core = lerp(a.core, b.core, t)
    state.branch = lerp(a.branch, b.branch, t)
    state.band = lerp(a.band, b.band, t)
    state.scale = lerp(a.scale, b.scale, t)

    const xScale = isMobile ? 0.54 : 1
    targetCamera.set(
      lerp(a.cam[0], b.cam[0], t) * xScale,
      lerp(a.cam[1], b.cam[1], t),
      lerp(a.cam[2], b.cam[2], t) * cameraDistance,
    )
    targetLook.set(
      lerp(a.look[0], b.look[0], t) * xScale,
      lerp(a.look[1], b.look[1], t),
      lerp(a.look[2], b.look[2], t),
    )
    targetCorePosition.set(
      lerp(a.corePos[0], b.corePos[0], t) * (isMobile ? 0.6 : 1),
      lerp(a.corePos[1], b.corePos[1], t),
      lerp(a.corePos[2], b.corePos[2], t),
    )
  }

  const positionFromPresets = (index: number) => {
    const max = PRESETS.length - 1
    const clamped = clamp(index, 0, max)
    const lower = Math.floor(clamped)
    const upper = Math.min(max, lower + 1)
    const t = clamped - lower
    const a = PRESETS[lower]
    const b = PRESETS[upper]

    targetBlendedPosition.set(
      lerp(a.pos[0], b.pos[0], t) * (isMobile ? 0.54 : 1),
      lerp(a.pos[1], b.pos[1], t) - (1 - intro) * 0.18,
      lerp(a.pos[2], b.pos[2], t),
    )
    targetBlendedRotation.set(
      lerp(a.rot[0], b.rot[0], t),
      lerp(a.rot[1], b.rot[1], t),
      lerp(a.rot[2], b.rot[2], t),
    )
  }

  // ── initial layout ────────────────────────────────────────────────────
  camera.position.set(PRESETS[0].cam[0], PRESETS[0].cam[1], PRESETS[0].cam[2] * cameraDistance)
  camera.lookAt(...PRESETS[0].look)
  coreGroup.position.set(...PRESETS[0].corePos)
  targetCorePosition.set(...PRESETS[0].corePos)
  onResize()

  let frame = 0
  let lastTime = clockStart

  const animate = (now: number) => {
    frame = requestAnimationFrame(animate)
    const delta = Math.min((now - lastTime) / 1000, 0.05)
    lastTime = now
    if (document.hidden) return

    time += delta
    intro = clamp(intro + delta * 0.55, 0, 1)
    const damp = 1 - Math.exp(-delta * 3.2)
    const fastDamp = 1 - Math.exp(-delta * 7.5)
    const slowDamp = 1 - Math.exp(-delta * 1.9)

    themeMix = lerp(themeMix, themeTarget, 1 - Math.exp(-delta * 4.5))
    const lightNow = themeMix > 0.5
    if (lightNow !== lightModeApplied) applyThemeBlending(lightNow)
    pointerSeen = lerp(pointerSeen, pointerSeenTarget, 1 - Math.exp(-delta * 2.4))

    pointer.x = lerp(pointer.x, pointer.targetX, damp)
    pointer.y = lerp(pointer.y, pointer.targetY, damp)
    pointer.xF = lerp(pointer.xF, pointer.targetX, fastDamp)
    pointer.yF = lerp(pointer.yF, pointer.targetY, fastDamp)
    pointer.press = lerp(pointer.press, pointer.targetPress, fastDamp)
    scrollVelocity = lerp(scrollVelocity, 0, 1 - Math.exp(-delta * 2.1))

    const targetIndex = indexFromScroll()
    smoothIndex = lerp(smoothIndex, targetIndex, 1 - Math.exp(-delta * 2.5))
    blendPreset(smoothIndex)
    positionFromPresets(smoothIndex)
    blendedPosition.lerp(targetBlendedPosition, damp)
    blendedRotation.x = lerp(blendedRotation.x, targetBlendedRotation.x, damp)
    blendedRotation.y = lerp(blendedRotation.y, targetBlendedRotation.y, damp)
    blendedRotation.z = lerp(blendedRotation.z, targetBlendedRotation.z, damp)

    const progress = transformProgress()
    const transformEase = smoothstep(0.12, 0.92, progress)
    const inTransform = clamp(1 - Math.abs(smoothIndex - 2), 0, 1)

    const gather = clamp(state.gather + transformEase * 0.4 * inTransform, 0, 0.95)
    const widthScale = 1 - transformEase * 0.26 * inTransform
    const scanStrength =
      smoothstep(0.08, 0.28, progress) * (1 - smoothstep(0.72, 0.94, progress)) * inTransform

    // Section proximity gives decision states and risk response a home.
    const decisionPresence = clamp(1 - Math.abs(smoothIndex - 4) / 0.9, 0, 1)
    const riskPresence = clamp(1 - Math.abs(smoothIndex - 1) / 1.15, 0, 1)
    const decision = decisionsElement?.dataset.veilDecision
    const allowTarget = decision === 'allow' ? 1 : 0
    const sealTarget = decision === 'redact' ? 1 : 0
    const pleatTarget = decision === 'block' ? 1 : 0
    allow = lerp(allow, allowTarget, damp)
    seal = lerp(seal, sealTarget, damp)
    pleat = lerp(pleat, pleatTarget, damp)

    if (haveFocus) {
      const centre = focusTop - window.scrollY + focusHeight / 2
      const visible = 1 - clamp(Math.abs(centre - height * 0.5) / (height * 0.6), 0, 1)
      const targetThreat = smoothstep(0.05, 0.85, visible) * riskPresence
      threat = lerp(threat, targetThreat, slowDamp)
      focusY = lerp(focusY, clamp(1 - centre / height, 0.1, 0.9), damp)
    } else {
      threat = lerp(threat, 0, slowDamp)
    }

    // Footer: the sheet approaches, then lies down behind the signature.
    if (haveSignature) {
      footerProgress = smoothstep(0, 1, clamp((height - (signatureTop - window.scrollY)) / (height * 0.8), 0, 1))
      signatureActive = lerp(
        signatureActive,
        signatureElement?.dataset.veilSignature === 'active' ? 1 : 0,
        damp,
      )
    }
    band = lerp(band, Math.max(state.band, footerProgress), slowDamp)
    const settle = smoothstep(0.48, 0.95, footerProgress)
    const sweep = smoothstep(0.03, 0.86, footerProgress)

    // camera — sway quiets as the sheet settles; the camera lands with it.
    const swayX = pointer.x * 0.16 * (1 - settle * 0.55)
    const swayY = -pointer.y * 0.11 * (1 - settle * 0.55)
    const introLift = (1 - intro) * 0.62
    targetCamera.x += swayX
    targetCamera.y += swayY
    targetCamera.z += introLift + Math.abs(scrollVelocity) * 0.22 + footerProgress * -0.15
    camera.position.lerp(targetCamera, damp)
    targetLook.x += pointer.x * 0.055
    targetLook.y += -pointer.y * 0.04
    currentLook.lerp(targetLook, damp)
    camera.lookAt(currentLook)

    const moodAmount = Math.max(allow, seal, pleat)
    if (moodAmount < 0.02) {
      targetMood.copy(moodNeutral).lerp(moodLightNeutral, themeMix)
    } else if (allow >= seal && allow >= pleat) {
      targetMood.copy(moodAllow).lerp(moodLightAllow, themeMix)
    } else if (seal >= pleat) {
      targetMood.copy(moodRedact).lerp(moodLightRedact, themeMix)
    } else {
      targetMood.copy(moodBlock).lerp(moodLightBlock, themeMix)
    }
    currentMood.lerp(targetMood, damp)

    const pointerUvX = pointer.x * 0.5 + 0.5
    const pointerUvY = 1 - (pointer.y * 0.5 + 0.5)
    const pointerFastUvX = pointer.xF * 0.5 + 0.5
    const pointerFastUvY = 1 - (pointer.yF * 0.5 + 0.5)

    // membranes
    membranes.forEach(({ mesh, layer, material, baseOffset, targetPosition, targetRotation, targetScale }, layerIndex) => {
      const uniforms = material.uniforms
      const tint = TINTS[layerIndex]
      uniforms.uTime.value = time
      uniforms.uTintDeep.value.copy(tint.darkDeep).lerp(tint.lightDeep, themeMix)
      uniforms.uTintMid.value.copy(tint.darkMid).lerp(tint.lightMid, themeMix)
      uniforms.uTintEdge.value.copy(tint.darkEdge).lerp(tint.lightEdge, themeMix)
      uniforms.uRim.value.copy(tint.darkRim).lerp(tint.lightRim, themeMix)
      uniforms.uWidth.value = state.width * layer.width * widthScale * (isMobile ? 0.92 : 1)
      uniforms.uHeight.value = state.height * layer.height * (isMobile ? 0.88 : 1)
      uniforms.uFold.value = state.fold * layer.fold * (1 + Math.abs(scrollVelocity) * 0.4)
      uniforms.uFreq.value = state.freq
      uniforms.uTwist.value = state.twist
      uniforms.uGather.value = gather
      uniforms.uSplit.value = state.split
      uniforms.uAperture.value = allow * decisionPresence
      uniforms.uSeal.value = seal * decisionPresence
      uniforms.uPleat.value = pleat * decisionPresence
      uniforms.uThreat.value = threat
      uniforms.uFocusY.value = focusY
      uniforms.uBand.value = clamp(band, 0, 1)
      uniforms.uRipple.value =
        signatureActive * (0.55 + 0.22 * Math.sin(time * 1.7)) +
        footerProgress * 0.08 +
        pointer.press * 0.18
      uniforms.uPointer.value.set(pointerUvX, pointerUvY)
      uniforms.uPointerFast.value.set(pointerFastUvX, pointerFastUvY)
      uniforms.uPointerStrength.value = pointer.press
      uniforms.uSettle.value = settle
      uniforms.uSweep.value = sweep
      uniforms.uTheme.value = themeMix
      uniforms.uOpacity.value =
        layer.opacity *
        state.opacity *
        (0.35 + 0.65 * intro) *
        (1 - transformEase * 0.12 * inTransform)
      uniforms.uScanY.value = 1 - progress
      uniforms.uScanStrength.value = scanStrength * 0.85
      uniforms.uMood.value.copy(currentMood)
      uniforms.uMoodAmount.value = moodAmount * decisionPresence

      const layerX = isMobile ? baseOffset.x * 0.58 : baseOffset.x
      const layerY = isMobile ? baseOffset.y * 0.72 : baseOffset.y
      const layerZ = baseOffset.z * (isMobile ? 0.8 : 1)

      targetPosition.set(
        blendedPosition.x + layerX,
        blendedPosition.y + layerY,
        blendedPosition.z + layerZ,
      )
      targetRotation.set(
        blendedRotation.x + layer.rot[0],
        blendedRotation.y + layer.rot[1] + pointer.x * 0.05,
        blendedRotation.z + layer.rot[2] + Math.sin(time * 0.08 + layer.seed) * 0.015,
      )
      const scale = state.scale * layer.scale
      targetScale.set(scale, scale, scale)

      mesh.position.lerp(targetPosition, damp)
      mesh.rotation.x = lerp(mesh.rotation.x, targetRotation.x, damp)
      mesh.rotation.y = lerp(mesh.rotation.y, targetRotation.y, damp)
      mesh.rotation.z = lerp(mesh.rotation.z, targetRotation.z, damp)
      mesh.scale.lerp(targetScale, damp)
    })

    // core + rings + branches
    coreGroup.position.lerp(targetCorePosition, 1 - Math.exp(-delta * 2.8))
    branchGroup.position.copy(coreGroup.position)
    const coreScale = state.core * (1 + transformEase * 0.16 * inTransform) * (1 + pleat * 0.12)
    targetCoreScale.set(coreScale, coreScale, coreScale)
    coreGroup.scale.lerp(targetCoreScale, 1 - Math.exp(-delta * 2.8))

    core.rotation.y += delta * 0.15
    core.rotation.x = Math.sin(time * 0.11) * 0.18
    wire.rotation.y -= delta * 0.1
    wire.rotation.x = Math.cos(time * 0.09) * 0.12
    ringA.rotation.z += delta * 0.055
    ringB.rotation.z -= delta * 0.038
    coreMaterial.uniforms.uTime.value = time
    coreMaterial.uniforms.uTheme.value = themeMix
    coreMaterial.uniforms.uOpacity.value = 0.54 + state.core * 0.34
    coreMaterial.uniforms.uColor.value.copy(currentMood)
    coreMaterial.uniforms.uEdge.value.copy(coreEdgeDark).lerp(coreEdgeLight, themeMix)
    wireMaterial.color.copy(wireDark).lerp(wireLight, themeMix)
    wireMaterial.opacity = (0.15 + state.core * 0.19) * (0.45 + intro * 0.55) * (1 + themeMix * 0.35)
    ringMaterialA.color.copy(ringADark).lerp(ringALight, themeMix)
    ringMaterialB.color.copy(ringBDark).lerp(ringBLight, themeMix)
    ringMaterialA.opacity = (0.14 + state.core * 0.22) * (0.4 + intro * 0.6) * (1 + themeMix * 0.4)
    ringMaterialB.opacity = (0.1 + state.core * 0.17) * (0.4 + intro * 0.6) * (1 + themeMix * 0.4)
    if (glowMaterial) {
      glowMaterial.color.copy(glowColorDark).lerp(glowColorLight, themeMix)
      glowMaterial.opacity = (0.12 + state.core * 0.16 * state.opacity) * (1 + themeMix * 0.25)
    }

    branchMaterials.forEach((material, index) => {
      const pulse = 0.58 + 0.42 * Math.sin(time * 0.5 + index * 1.6)
      const even = index % 2 === 0
      material.color
        .copy(even ? branchDarkA : branchDarkB)
        .lerp(even ? branchLightA : branchLightB, themeMix)
      material.opacity = state.branch * pulse * 0.35 * (0.4 + intro * 0.6) * (1 + themeMix * 0.35)
    })
    branchGroup.rotation.z = time * 0.012
    branchGroup.rotation.y = pointer.x * 0.07
    branchGroup.rotation.x = state.split > 0.5 ? 0.04 : 0

    // Genuine-idle budget: after a full second without pointer/scroll the
    // (immobile) sheet renders at 0.92× internally — measurably sharper than
    // the former 0.8× — and the first activity frame restores full resolution
    // before drawing, so visible moments still never pay for idle ones.
    renderScale = now - lastActivity > 1000 ? 0.92 : 1
    applyRenderScale()

    waveMesh.update({
      time,
      pointerX: pointer.x,
      pointerY: pointer.y,
      pointerStrength: pointerSeen * (0.72 + pointer.press * 0.55),
      energy: clamp(Math.abs(scrollVelocity) * 1.3, 0, 1),
      themeMix,
    })

    renderer.clear()
    waveMesh.render(renderer)
    renderer.render(scene, camera)
  }

  frame = requestAnimationFrame(animate)

  // ── dispose ───────────────────────────────────────────────────────────
  const dispose = () => {
    cancelAnimationFrame(frame)
    if (measureFrame) cancelAnimationFrame(measureFrame)
    window.removeEventListener('pointermove', onPointerMove)
    window.removeEventListener('pointerdown', onPointerDown)
    window.removeEventListener('pointerup', onPointerUp)
    window.removeEventListener('scroll', onScroll)
    window.removeEventListener('resize', onResize)
    canvas.removeEventListener('webglcontextlost', onContextLost)
    resizeObserver.disconnect()
    themeObserver.disconnect()
    waveMesh.dispose()

    membraneGeometry.dispose()
    membranes.forEach(({ material }) => material.dispose())
    coreGeometry.dispose()
    coreMaterial.dispose()
    wireGeometry.dispose()
    wireMaterial.dispose()
    ringGeometry.dispose()
    ringMaterialA.dispose()
    ringMaterialB.dispose()
    if (glowTexture) glowTexture.dispose()
    if (glowMaterial) glowMaterial.dispose()
    branchGroup.traverse((object) => {
      if (object instanceof THREE.Line) {
        object.geometry.dispose()
        const material = object.material as THREE.LineBasicMaterial
        material.dispose()
      }
    })
    renderer.dispose()
  }

  return { dispose }
}
