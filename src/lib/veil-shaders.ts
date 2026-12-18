/* PromptVeil V6 — the membrane.
   Veil-stage GLSL for the V6 website surface.
   The sheet is sculpted in the vertex stage (folds, split, aperture, seal,
   pleats, pointer lens, footer band). The fragment stage lights it: fresnel
   rim, two virtual studio lights, a procedural reflection and interior flow.
   It is one physical sheet, not a glowing backdrop. */

const noise = /* glsl */ `
  vec3 mod289(vec3 x) { return x - floor(x * (1.0 / 289.0)) * 289.0; }
  vec4 mod289(vec4 x) { return x - floor(x * (1.0 / 289.0)) * 289.0; }
  vec4 permute(vec4 x) { return mod289(((x * 34.0) + 1.0) * x); }
  vec4 taylorInvSqrt(vec4 r) { return 1.79284291400159 - 0.85373472095314 * r; }

  float snoise(vec3 v) {
    const vec2 C = vec2(1.0 / 6.0, 1.0 / 3.0);
    const vec4 D = vec4(0.0, 0.5, 1.0, 2.0);

    vec3 i  = floor(v + dot(v, C.yyy));
    vec3 x0 = v - i + dot(i, C.xxx);
    vec3 g = step(x0.yzx, x0.xyz);
    vec3 l = 1.0 - g;
    vec3 i1 = min(g.xyz, l.zxy);
    vec3 i2 = max(g.xyz, l.zxy);
    vec3 x1 = x0 - i1 + C.xxx;
    vec3 x2 = x0 - i2 + C.yyy;
    vec3 x3 = x0 - D.yyy;

    i = mod289(i);
    vec4 p = permute(permute(permute(
              i.z + vec4(0.0, i1.z, i2.z, 1.0))
            + i.y + vec4(0.0, i1.y, i2.y, 1.0))
            + i.x + vec4(0.0, i1.x, i2.x, 1.0));

    float n_ = 0.142857142857;
    vec3 ns = n_ * D.wyz - D.xzx;
    vec4 j = p - 49.0 * floor(p * ns.z * ns.z);
    vec4 x_ = floor(j * ns.z);
    vec4 y_ = floor(j - 7.0 * x_);
    vec4 x = x_ * ns.x + ns.yyyy;
    vec4 y = y_ * ns.x + ns.yyyy;
    vec4 h = 1.0 - abs(x) - abs(y);
    vec4 b0 = vec4(x.xy, y.xy);
    vec4 b1 = vec4(x.zw, y.zw);
    vec4 s0 = floor(b0) * 2.0 + 1.0;
    vec4 s1 = floor(b1) * 2.0 + 1.0;
    vec4 sh = -step(h, vec4(0.0));
    vec4 a0 = b0.xzyw + s0.xzyw * sh.xxyy;
    vec4 a1 = b1.xzyw + s1.xzyw * sh.zzww;
    vec3 p0 = vec3(a0.xy, h.x);
    vec3 p1 = vec3(a0.zw, h.y);
    vec3 p2 = vec3(a1.xy, h.z);
    vec3 p3 = vec3(a1.zw, h.w);
    vec4 norm = taylorInvSqrt(vec4(dot(p0, p0), dot(p1, p1), dot(p2, p2), dot(p3, p3)));
    p0 *= norm.x;
    p1 *= norm.y;
    p2 *= norm.z;
    p3 *= norm.w;
    vec4 m = max(0.6 - vec4(dot(x0, x0), dot(x1, x1), dot(x2, x2), dot(x3, x3)), 0.0);
    m = m * m;
    return 42.0 * dot(m * m, vec4(dot(p0, x0), dot(p1, x1), dot(p2, x2), dot(p3, x3)));
  }

  /* Two-octave FBM for the broad surface; the third octave was merged into
     the fixed crease, which reaches the same spatial detail for a third of
     the noise cost. */
  float fbm2(vec3 p) {
    float value = 0.0;
    float amplitude = 0.6;
    for (int i = 0; i < 2; i++) {
      value += amplitude * snoise(p);
      p = p * 2.07 + vec3(5.3, 9.1, 3.7);
      amplitude *= 0.5;
    }
    return value;
  }
`

export const veilVertexShader = /* glsl */ `
  uniform float uTime;
  uniform float uSeed;
  uniform float uWidth;
  uniform float uHeight;
  uniform float uFold;
  uniform float uFreq;
  uniform float uTwist;
  uniform float uGather;
  uniform float uSplit;
  uniform float uAperture;
  uniform float uSeal;
  uniform float uPleat;
  uniform float uThreat;
  uniform float uFocusY;
  uniform float uBand;
  uniform float uRipple;
  uniform vec2 uPointer;
  uniform vec2 uPointerFast;
  uniform float uPointerStrength;
  uniform float uSettle;

  varying vec2 vUv;
  varying vec3 vWorldPos;
  varying vec3 vNormalW;
  varying float vFoldDepth;
  varying float vRim;
  varying float vFlow;

  ${noise}

  vec3 sculpt(vec2 uv) {
    /* Settling slows the interior: the sheet's drift dies down as it lies
       down, so the final moment reads as a physical rest, not a freeze. */
    float calm = 1.0 - uSettle;
    float t = uTime * (0.032 + 0.043 * calm);
    float edge = smoothstep(0.0, 0.24, uv.x) * smoothstep(1.0, 0.76, uv.x);

    float x = (uv.x - 0.5) * uWidth;
    float y = (uv.y - 0.5) * uHeight;

    /* Long held folds, plus a finer crease. The sheet is pinned near its
       top and bottom edges, so the centre carries most of the movement. */
    float held = smoothstep(0.0, 0.2, uv.y) * smoothstep(1.0, 0.8, uv.y);
    float wobble = sin(uv.y * 3.1 * uFreq + uv.x * 1.7 + t * 1.3 + uSeed * 2.1);
    float crease = sin(uv.y * 8.4 * uFreq - uv.x * 2.6 - t * 0.85 + uSeed);
    float broad = fbm2(vec3(uv * vec2(1.35, 1.95), t * 0.6 + uSeed));

    float fold = wobble * 0.46 + crease * 0.17 + broad * 0.42;
    float z = fold * uFold * (0.18 + held * 0.92) * (0.45 + edge * 0.75) * (0.32 + 0.68 * calm);

    /* A slow twist: the top and bottom of the sheet lean against each other. */
    x += sin(uv.y * 1.7 + t * 0.65 + uSeed) * 0.16 * uTwist * (uv.y - 0.5) * 2.0;

    /* Carry → inspect: gather horizontally into a taut band. This is the
       section-preserved state; it only tightens what is already here. */
    float gather = smoothstep(0.0, 0.8, uGather);
    x *= mix(1.0, 0.26, gather);
    z *= mix(1.0, 0.55, gather);

    /* Risk: the sheet recoils from the pasted credential, tightening the
       fold that lines up with it and vibrating under the read. */
    float fy = exp(-pow((uv.y - uFocusY) * 7.5, 2.0));
    z -= uThreat * 0.36 * fy;
    x += uThreat * 0.13 * fy * sign(uv.x - 0.5);
    z += uThreat * 0.05 * sin(uv.y * 38.0 + uTime * 1.6);

    /* Architecture: the sheet physically separates into two halves. */
    float side = sign(uv.x - 0.5);
    float spread = abs(uv.x - 0.5) * 2.0;
    x += side * uSplit * (0.3 + spread * 0.95);
    z += side * uSplit * 0.24;
    z -= uSplit * 0.22 * exp(-pow((uv.x - 0.5) * 7.0, 2.0));

    /* Allow: a clean vertical aperture, bent open at the middle. */
    float slit = exp(-pow((uv.x - 0.5) * 10.0, 2.0));
    x += side * slit * uAperture * 0.34;
    z -= slit * uAperture * 0.2;

    /* Redact: a horizontal thread tightens and draws a sealed band. */
    float bandMask = exp(-pow((uv.y - 0.52) * 7.2, 2.0));
    float seal = bandMask * uSeal;
    z += seal * 0.5;
    y = mix(y, (uv.y - 0.5) * uHeight * 0.8, seal * 0.55);
    x *= 1.0 - seal * 0.05;

    /* Block: hard accordion pleats, a sheet that refuses to be smooth. */
    float pleat = abs(fract((uv.y + 0.5) * 4.0) - 0.5) * 2.0 - 0.5;
    z += pleat * uPleat * 0.52;
    z += sin(uv.x * 17.0 + uv.y * 5.0) * uPleat * 0.045;
    x += sin(uv.y * 22.0) * uPleat * 0.035;

    /* Footer: the sheet lies down and widens behind the signature. */
    y *= mix(1.0, 0.2, uBand);
    x *= mix(1.0, 1.62, uBand);
    z *= mix(1.0, 0.34, uBand);
    z += sin(uv.x * 9.0 + uTime * 0.5) * uBand * 0.06;

    /* Pointer lens. Direction, not pixel-perfect picking: the sheet leans
       toward the cursor and takes a soft dent under it. The dent rides the
       slow follower, so the membrane visibly drags behind the cursor. */
    vec2 puv = vec2(uv.x * (uWidth / max(uHeight, 0.001)), uv.y);
    vec2 pp = vec2(uPointer.x * (uWidth / max(uHeight, 0.001)), uPointer.y);
    float pd = distance(puv, pp);
    float lens = exp(-pd * pd * 12.5);
    z += lens * (0.2 + uPointerStrength * 0.5);
    x += (uv.x - uPointer.x) * lens * 0.07;

    /* Signature: light travels outward from the wordmark. */
    vec2 suv = uv - vec2(0.5, 0.4);
    float sd = length(suv * vec2(1.7, 1.0));
    float ripple = sin(sd * 24.0 - uTime * 1.8) * exp(-sd * 4.2) * uRipple;
    z += ripple * 0.3;
    x += ripple * 0.06;

    return vec3(x, y, z);
  }

  void main() {
    vUv = uv;

    vec3 p = sculpt(uv);
    float e = 0.0035;
    vec3 px = sculpt(uv + vec2(e, 0.0));
    vec3 py = sculpt(uv + vec2(0.0, e));
    vec3 nrm = normalize(cross(px - p, py - p));

    vec4 world = modelMatrix * vec4(p, 1.0);
    vWorldPos = world.xyz;
    vNormalW = normalize(mat3(modelMatrix) * nrm);
    vFoldDepth = p.z;
    vRim = 1.0 - smoothstep(0.0, 0.18, abs(uv.x - 0.5));
    /* The interior flow is low-frequency on this grid, so it is sampled once
       per vertex and interpolated — the fragment stage never runs noise. */
    vFlow = fbm2(vec3(uv * vec2(2.2, 1.35) + uSeed, uTime * 0.04));

    gl_Position = projectionMatrix * viewMatrix * world;
  }
`

export const veilFragmentShader = /* glsl */ `
  uniform float uOpacity;
  uniform float uScanY;
  uniform float uScanStrength;
  uniform float uThreat;
  uniform float uFocusY;
  uniform float uSplit;
  uniform float uAperture;
  uniform float uSeal;
  uniform float uPleat;
  uniform float uRipple;
  uniform float uBand;
  uniform float uMoodAmount;
  uniform float uSweep;
  uniform float uSettle;
  uniform float uTheme;
  uniform vec2 uPointerFast;
  uniform float uPointerStrength;
  uniform vec3 uMood;
  uniform vec3 uTintDeep;
  uniform vec3 uTintMid;
  uniform vec3 uTintEdge;
  uniform vec3 uRim;

  varying vec2 vUv;
  varying vec3 vWorldPos;
  varying vec3 vNormalW;
  varying float vFoldDepth;
  varying float vRim;
  varying float vFlow;

  ${noise}

  void main() {
    vec3 N = normalize(vNormalW);
    if (!gl_FrontFacing) N = -N;
    vec3 V = normalize(cameraPosition - vWorldPos);
    float facing = clamp(dot(N, V), 0.0, 1.0);
    float fres = pow(1.0 - facing, 2.25);

    /* Procedural studio: a cool floor, a violet ceiling and one narrow
       reflection strip. Enough to make the surface read as glass. */
    vec3 reflected = reflect(-V, N);
    float horizon = clamp(reflected.y * 0.5 + 0.5, 0.0, 1.0);
    vec3 env = mix(vec3(0.028, 0.04, 0.08), vec3(0.21, 0.26, 0.48), horizon);
    float strip = pow(max(dot(reflected, normalize(vec3(-0.35, 0.86, 0.38))), 0.0), 18.0);
    env += vec3(0.5, 0.56, 0.9) * strip * 0.72;

    /* The fill light follows the cursor: its sheen slides across the sheet as
       the pointer moves, so the light moves with the hand, not the dent only. */
    vec3 L1 = normalize(vec3(-0.48, 0.78, 0.52));
    vec3 L2 = normalize(vec3(0.66 + uPointerFast.x * 0.55, 0.12 - uPointerFast.y * 0.34, 0.62));
    float d1 = max(dot(N, L1), 0.0);
    float d2 = max(dot(N, L2), 0.0);
    float s1 = pow(max(dot(reflect(-L1, N), V), 0.0), 58.0);
    float s2 = pow(max(dot(reflect(-L2, N), V), 0.0), 16.0);

    float flow = vFlow;
    float thread = smoothstep(0.42, 0.94, flow) * smoothstep(0.95, 0.45, abs(vUv.x - 0.5));
    float gleam = exp(-pow(distance(vUv, uPointerFast) * 2.5, 2.0));

    vec3 col = uTintDeep;
    float body = 0.5 + 0.3 * facing;
    col = mix(col, uTintMid, (0.34 + smoothstep(-0.45, 0.55, flow) * 0.36) * body + d1 * 0.22);
    col = mix(col, uTintEdge, fres * 0.95 + s2 * 0.16);
    col += env * (0.62 + fres * 0.8);
    col += uRim * s1 * 0.9;
    col += uRim * thread * 0.24;
    col += uTintMid * d2 * 0.14;

    /* Fold relief: crests catch the key light, valleys sink into the deep tint,
       so the sheet's sculpting reads clearly from any section. */
    float relief = clamp(vFoldDepth * 1.15, -0.75, 0.75);
    col *= 1.0 + relief * 0.24;
    col += uTintEdge * max(relief, 0.0) * 0.16;

    /* A gleam pools under the cursor: the same point the sheet leans toward,
       lit so the deformation and the light share one place on the surface. */
    col += uRim * gleam * (0.22 + uPointerStrength * 0.88);
    col += mix(uTintEdge, uRim, 0.5) * gleam * uPointerStrength * 0.3;

    /* Silhouette rim: the border of the sheet catches the key light, so the
       membrane has a readable edge rather than dissolving into the page. */
    float border = min(min(vUv.x, 1.0 - vUv.x), min(vUv.y, 1.0 - vUv.y));
    float rimLine = exp(-border * 26.0);
    col += mix(uTintEdge, uRim, 0.35) * rimLine * 0.72;

    /* Thin-film interference: a restrained violet/cyan shift in the edge. */
    float film = fres * (0.5 + 0.5 * sin(vFoldDepth * 9.0 + flow * 2.4));
    col += mix(vec3(0.22, 0.14, 0.5), vec3(0.1, 0.4, 0.55), film) * film * 0.26;

    /* Decision material states. */
    float slit = exp(-pow((vUv.x - 0.5) * 11.0, 2.0)) * uAperture;
    col += uMood * slit * 1.5;
    col = mix(col, uMood * 0.9, smoothstep(0.0, 0.35, slit) * 0.35);

    float sealBand = exp(-pow((vUv.y - 0.52) * 9.5, 2.0)) * uSeal;
    col = mix(col, uMood * 0.85, sealBand * 0.45);
    col += uMood * exp(-pow((vUv.y - 0.52) * 46.0, 2.0)) * uSeal * 1.1;

    float creaseLight = pow(abs(sin(vUv.y * 21.0)), 10.0) * uPleat;
    col *= 1.0 - uPleat * 0.22 * (0.5 + 0.5 * sin(vUv.y * 34.0));
    col += uRim * creaseLight * 0.2;
    col = mix(col, uMood * 1.05, uMoodAmount * 0.22);

    /* Risk scan: a thin read line at the height of the credential. */
    float threatLine = exp(-pow((vUv.y - uFocusY) * 30.0, 2.0)) * uThreat;
    col += vec3(1.0, 0.44, 0.55) * threatLine * 0.5;
    col += vec3(0.82, 0.36, 0.5) * uThreat * 0.045;

    /* The inspection scan from the transformation sequence. */
    float scan = exp(-pow((vUv.y - uScanY) * 34.0, 2.0)) * uScanStrength;
    col += uRim * scan * 0.9;
    col += uTintEdge * scan * 0.2;

    /* Signature caustic. */
    col += uMood * abs(uRipple) * 0.22;

    /* The settling finish: as the sheet lies down, one wide band of refracted
       light crosses the membrane with a crisp violet/cyan leading edge, passes
       through, and bleeds out into stillness. */
    float sweepWin = smoothstep(0.03, 0.28, uSweep) * (1.0 - smoothstep(0.6, 0.9, uSweep));
    float sweepBand = exp(-pow((vUv.x - uSweep) * 13.0, 2.0));
    float sweepEdge = exp(-pow((vUv.x - uSweep) * 46.0, 2.0));
    col += uRim * sweepBand * sweepWin * 0.75;
    col += uMood * sweepBand * sweepWin * 0.22;
    col += mix(uTintEdge, uRim, 0.5) * sweepEdge * sweepWin * 0.85;

    float edgeX = smoothstep(0.0, 0.11, vUv.x) * smoothstep(1.0, 0.89, vUv.x);
    float edgeY = smoothstep(0.0, 0.055, vUv.y) * smoothstep(1.0, 0.945, vUv.y);
    float alpha = uOpacity * (0.3 + facing * 0.16 + fres * 0.8 + d1 * 0.2 + s1 * 0.34 + thread * 0.09);
    alpha *= edgeX * edgeY;
    alpha += uOpacity * rimLine * 0.3;
    /* On warm paper the tints are deeper inks, so a slightly lighter hand
       keeps the sheet translucent instead of turning it into a solid fill. */
    alpha *= mix(1.0, 0.66, uTheme);

    /* Architecture gap: the centre of the sheet disappears, and the two cut
       edges keep a lit seam so the separation reads as a tear, not a fade. */
    float gap = smoothstep(0.008, 0.1, abs(vUv.x - 0.5));
    alpha *= mix(1.0, max(gap, 0.04), uSplit * 0.94);
    float seam = exp(-pow((abs(vUv.x - 0.5) - 0.085) * 24.0, 2.0)) * uSplit;
    col += mix(uTintEdge, uRim, 0.5) * seam * 0.55;
    alpha += uOpacity * seam * 0.2;

    /* Allow aperture is an opening, not a light switch. */
    alpha *= 1.0 - slit * 0.82;
    alpha += slit * 0.18;
    alpha += sealBand * 0.1;
    alpha += threatLine * 0.1;
    alpha += uSplit * 0.0;

    /* Footer settles: the sheet becomes denser as it lies down. */
    alpha *= 1.0 + uBand * 0.16;
    alpha += uOpacity * sweepBand * sweepWin * 0.12;

    gl_FragColor = vec4(col, clamp(alpha, 0.0, 0.94));

    #include <tonemapping_fragment>
    #include <colorspace_fragment>
  }
`

export const coreVertexShader = /* glsl */ `
  varying vec3 vNormalV;
  varying vec3 vPosV;
  varying vec3 vWorldPos;

  void main() {
    vNormalV = normalize(normalMatrix * normal);
    vec4 mv = modelViewMatrix * vec4(position, 1.0);
    vPosV = mv.xyz;
    vWorldPos = (modelMatrix * vec4(position, 1.0)).xyz;
    gl_Position = projectionMatrix * mv;
  }
`

export const coreFragmentShader = /* glsl */ `
  uniform float uTime;
  uniform float uTheme;
  uniform vec3 uColor;
  uniform vec3 uEdge;
  uniform float uOpacity;

  varying vec3 vNormalV;
  varying vec3 vPosV;
  varying vec3 vWorldPos;

  void main() {
    vec3 n = normalize(vNormalV);
    vec3 viewDir = normalize(-vPosV);
    float fres = pow(1.0 - clamp(dot(n, viewDir), 0.0, 1.0), 2.5);

    float vein = sin(vWorldPos.y * 11.0 + uTime * 0.3) * 0.5 + 0.5;
    vein *= sin(vWorldPos.x * 8.0 - uTime * 0.21 + vWorldPos.z * 4.0) * 0.5 + 0.5;
    float pulse = 0.5 + 0.5 * sin(uTime * 0.7 + vWorldPos.y * 2.0);

    /* Dark: a dark-glass core with a lit rim. Light: a pale paper-glass core
       whose rim still carries the identity violet and cyan. */
    vec3 base = mix(vec3(0.014, 0.018, 0.03), vec3(0.84, 0.83, 0.95), uTheme * 0.88);
    vec3 col = mix(base, uColor, 0.24 + fres * 0.82);
    col += uEdge * pow(fres, 1.45) * 0.62;
    col += uEdge * vein * 0.05;
    col += uColor * pulse * 0.04;

    float alpha = uOpacity * (0.5 + fres * 0.48);
    gl_FragColor = vec4(col, clamp(alpha, 0.0, 1.0));

    #include <tonemapping_fragment>
    #include <colorspace_fragment>
  }
`
