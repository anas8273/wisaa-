import {
  Mesh,
  Program,
  Renderer,
  Texture,
  Transform,
  Triangle,
  Vec2,
  Vec4,
  type OGLRenderingContext,
} from 'ogl';

export interface GlassRect {
  /** Normalized 0..1 coordinates relative to stage bounding box (top-down DOM space) */
  x: number;
  y: number;
  w: number;
  h: number;
}

export interface WisaaGlassStage3DProps {
  progress: number;
  tiltX: number;
  tiltY: number;
  dark: boolean;
  darkMix?: number;
  glassRect?: GlassRect | null;
  scrollY?: number;
  paused?: boolean;
  assetVer?: string;
}

export interface WisaaStageHandle {
  update: (next: WisaaGlassStage3DProps) => void;
  destroy: () => void;
}

const VERT = /* glsl */ `#version 300 es
in vec2 position;
in vec2 uv;
out vec2 vUv;
void main() {
  vUv = uv;
  gl_Position = vec4(position, 0.0, 1.0);
}
`;

/**
 * Wisaa v5.1 Single-Pass OGL WebGL2 Production Stage:
 * 1) True 2.5D Depth-Map Parallax + Normal-from-Depth Relighting (daylight-depth.webp & dark-depth.webp).
 * 2) Genuine Apple Liquid Glass IOR Optical Lensing behind the floating Command Jewel (uGlassRect).
 * 3) Gentle scroll-coupled camera parallax (native passive scrollY — zero Lenis!).
 * 4) Silky Concept B (Daylight Silk Ribbon) <-> Concept C (Obsidian Crystal Horizon) crossfade.
 */
const FRAG = /* glsl */ `#version 300 es
precision highp float;

in vec2 vUv;
out vec4 fragColor;

uniform sampler2D uDayTex;
uniform sampler2D uDarkTex;
uniform sampler2D uDayDepth;
uniform sampler2D uDarkDepth;
uniform vec2 uResolution;
uniform vec2 uDaySize;
uniform vec2 uDarkSize;
uniform float uTime;
uniform float uDarkMix;
uniform vec2 uTilt;
uniform float uScroll;
uniform vec4 uGlassRect; // x, y (top-down 0..1), w, h; w <= 0 disables lensing

float hash21(vec2 p) {
  p = fract(p * vec2(123.34, 456.21));
  p += dot(p, p + 45.32);
  return fract(p.x * p.y);
}

vec2 coverUv(vec2 uv, vec2 viewSize, vec2 texSize, float overscan) {
  float viewAspect = viewSize.x / max(1.0, viewSize.y);
  float texAspect = texSize.x / max(1.0, texSize.y);
  vec2 scale = vec2(1.0);
  if (viewAspect > texAspect) {
    scale.y = texAspect / viewAspect;
  } else {
    scale.x = viewAspect / texAspect;
  }
  return (uv - 0.5) * (scale / overscan) + 0.5;
}

float luma(vec3 c) {
  return dot(c, vec3(0.299, 0.587, 0.114));
}

// Compute smooth 3D surface normal directly from grayscale Z-depth map
vec3 normalFromDepth(sampler2D depthTex, vec2 uv, vec2 texelStep, float strength) {
  float dL = texture(depthTex, clamp(uv - vec2(texelStep.x, 0.0), 0.002, 0.998)).r;
  float dR = texture(depthTex, clamp(uv + vec2(texelStep.x, 0.0), 0.002, 0.998)).r;
  float dD = texture(depthTex, clamp(uv - vec2(0.0, texelStep.y), 0.002, 0.998)).r;
  float dU = texture(depthTex, clamp(uv + vec2(0.0, texelStep.y), 0.002, 0.998)).r;
  return normalize(vec3((dL - dR) * strength, (dD - dU) * strength, 1.0));
}

// Rounded-rectangle Signed Distance Field in aspect-corrected viewport space
float sdRoundedBox(vec2 p, vec2 b, float r) {
  vec2 q = abs(p) - b + r;
  return min(max(q.x, q.y), 0.0) + length(max(q, 0.0)) - r;
}

vec3 sampleDaylight(vec2 uv, float phase, vec2 tilt, float scrollNorm, float sweepCenter) {
  vec2 baseUv = coverUv(uv, uResolution, uDaySize, 1.052);
  vec2 camShift = vec2(
    -tilt.x * 0.015 + sin(phase * 0.9) * 0.0042,
     tilt.y * 0.010 + cos(phase * 0.7) * 0.0028 - scrollNorm * 0.022
  );

  // 2-step Depth-Map Parallax Occlusion refinement (real 3D Z-depth separation!)
  float d0 = texture(uDayDepth, clamp(baseUv, 0.002, 0.998)).r;
  vec2 uv1 = clamp(baseUv + camShift * mix(0.18, 1.25, d0), 0.002, 0.998);
  float depth = texture(uDayDepth, uv1).r;
  float ribbonMask = smoothstep(0.32, 0.56, depth);

  // Subtle organic silk undulation strictly locked onto the 3D glass ribbon
  float waveX = sin(baseUv.y * 9.5 + phase * 1.3 + baseUv.x * 3.6) * 0.0024;
  float waveY = cos(baseUv.x * 7.8 - phase * 1.1 + baseUv.y * 2.4) * 0.0030;
  vec2 finalUv = clamp(
    baseUv + camShift * mix(0.18, 1.25, depth) + vec2(waveX, waveY) * ribbonMask,
    0.002,
    0.998
  );

  // Real Normal-from-Depth 3D Relighting on the curved glass & silk folds
  vec3 N = normalFromDepth(uDayDepth, finalUv, vec2(0.0035, 0.0055), 3.4);
  vec3 V = normalize(vec3(tilt.x * 0.35, -tilt.y * 0.25, 1.0));
  vec3 L = normalize(vec3((sweepCenter - 0.5) * 1.9 - tilt.x * 0.35, 0.55 - tilt.y * 0.25, 0.82));
  vec3 H = normalize(L + V);

  float NdotL = max(dot(N, L), 0.0);
  float spec = pow(max(dot(N, H), 0.0), 26.0) * ribbonMask;
  float fresnel = pow(1.0 - max(dot(N, V), 0.0), 3.2) * ribbonMask;

  // Travelling chromatic caustic sweep synchronized with --light-x
  float diagCoord = baseUv.x * 0.90 + baseUv.y * 0.20 - tilt.x * 0.10;
  float sweepBand = exp(-pow((diagCoord - sweepCenter) * 4.8, 2.0));

  vec2 disp = (N.xy * 0.0018 + vec2(0.0012, 0.0004)) * ribbonMask * (0.35 + sweepBand * 0.95);
  float r = texture(uDayTex, clamp(finalUv + disp, 0.002, 0.998)).r;
  float g = texture(uDayTex, finalUv).g;
  float b = texture(uDayTex, clamp(finalUv - disp, 0.002, 0.998)).b;
  vec3 col = vec3(r, g, b);

  // Dynamic studio relighting glint curving physically across the ribbon crests
  vec3 glintTint = mix(vec3(1.0, 0.95, 0.82), vec3(0.74, 0.94, 1.0), 0.5 + 0.5 * sin(baseUv.x * 4.5 + phase));
  col += glintTint * (spec * (0.20 + sweepBand * 0.42) + fresnel * sweepBand * 0.18);
  col *= 1.0 + (NdotL - 0.65) * 0.07 * ribbonMask;

  // Delicate floor caustic shimmer on lower studio plane
  float floorZone = smoothstep(0.25, 0.05, baseUv.y) * smoothstep(0.0, 0.08, baseUv.y);
  float floorCaustic = pow(0.5 + 0.5 * sin(baseUv.x * 15.0 - phase * 1.8 + sin(baseUv.y * 18.0)), 3.0);
  vec3 floorTint = mix(vec3(0.95, 0.78, 0.38), vec3(0.20, 0.62, 0.96), 0.5 + 0.5 * cos(baseUv.x * 4.2 + phase));
  col += floorTint * floorZone * floorCaustic * 0.08;

  // Seamless top Ivory editorial match (#FAF9F6)
  float topBlend = smoothstep(0.85, 0.98, uv.y);
  col = mix(col, vec3(0.980, 0.976, 0.965), topBlend * 0.55);

  return clamp(col, 0.0, 1.0);
}

vec3 sampleDark(vec2 uv, float phase, vec2 tilt, float scrollNorm, float sweepCenter) {
  vec2 baseUv = coverUv(uv, uResolution, uDarkSize, 1.052);
  vec2 camShift = vec2(
    -tilt.x * 0.017 + sin(phase * 0.85) * 0.0045,
     tilt.y * 0.011 + cos(phase * 0.65) * 0.0028 - scrollNorm * 0.024
  );

  // 2-step Depth-Map Parallax separating far sky, perspective floor, crystal plinth & diamond prisms
  float d0 = texture(uDarkDepth, clamp(baseUv, 0.002, 0.998)).r;
  vec2 uv1 = clamp(baseUv + camShift * mix(0.16, 1.32, d0), 0.002, 0.998);
  float depth = texture(uDarkDepth, uv1).r;
  vec2 finalUv = clamp(baseUv + camShift * mix(0.16, 1.32, depth), 0.002, 0.998);

  // Normal-from-Depth 3D Relighting on the beveled crystal plinth & floating diamond octahedrons
  vec3 N = normalFromDepth(uDarkDepth, finalUv, vec2(0.0032, 0.0052), 4.0);
  vec3 V = normalize(vec3(tilt.x * 0.35, -tilt.y * 0.25, 1.0));
  vec3 L = normalize(vec3((sweepCenter - 0.5) * 2.0 - tilt.x * 0.35, 0.48 - tilt.y * 0.22, 0.85));
  vec3 H = normalize(L + V);

  float crystalMask = smoothstep(0.68, 0.84, depth);
  float spec = pow(max(dot(N, H), 0.0), 32.0) * crystalMask;
  float fresnel = pow(1.0 - max(dot(N, V), 0.0), 2.8) * crystalMask;
  float plinthSweep = exp(-pow((baseUv.x - sweepCenter) * 4.4, 2.0));

  vec2 disp = (N.xy * 0.0022 + vec2(0.0014, 0.0005)) * crystalMask * (0.4 + plinthSweep * 0.9);
  float r = texture(uDarkTex, clamp(finalUv + disp, 0.002, 0.998)).r;
  float g = texture(uDarkTex, finalUv).g;
  float b = texture(uDarkTex, clamp(finalUv - disp, 0.002, 0.998)).b;
  vec3 col = vec3(r, g, b);

  // Diamond prism & plinth bevel specular relighting
  float curLum = luma(col);
  float bevelGlow = smoothstep(0.42, 0.88, curLum) * crystalMask;
  vec3 diamondTint = mix(vec3(0.42, 0.96, 0.78), vec3(1.0, 0.86, 0.52), 0.5 + 0.5 * sin(phase * 1.3 + baseUv.x * 6.0));
  col += diamondTint * (spec * (0.30 + plinthSweep * 0.55) + bevelGlow * (0.12 + plinthSweep * 0.35) + fresnel * 0.16);

  // Emerald-sapphire under-plinth caustic reflection pulse
  float floorPulseZone = exp(-pow((baseUv.x - 0.5) * 3.4, 2.0)) * smoothstep(0.22, 0.04, baseUv.y);
  float pulse = 0.65 + 0.35 * sin(phase * 1.7 + baseUv.x * 9.0);
  col += vec3(0.06, 0.76, 0.58) * floorPulseZone * pulse * 0.15;

  // Volumetric dawn horizon breathing
  float horizonBand = exp(-pow((baseUv.y - 0.30) * 6.4, 2.0)) * exp(-pow((baseUv.x - 0.5 - tilt.x * 0.06) * 2.2, 2.0));
  float mistWave = 0.5 + 0.5 * sin(baseUv.x * 5.2 + phase * 0.9);
  col += vec3(0.92, 0.76, 0.48) * horizonBand * (0.045 + 0.055 * mistWave);

  return clamp(col, 0.0, 1.0);
}

vec3 sampleStage(vec2 uv, float phase, vec2 tilt, float scrollNorm, float sweepCenter, float m) {
  if (m <= 0.001) return sampleDaylight(uv, phase, tilt, scrollNorm, sweepCenter);
  if (m >= 0.999) return sampleDark(uv, phase, tilt, scrollNorm, sweepCenter);
  vec3 dayCol = sampleDaylight(uv, phase, tilt, scrollNorm, sweepCenter);
  vec3 darkCol = sampleDark(uv, phase, tilt, scrollNorm, sweepCenter);
  float sm = smoothstep(0.0, 1.0, m);
  vec3 mixed = mix(dayCol, darkCol, sm);
  float midGlow = sin(sm * 3.14159265);
  mixed += vec3(0.16, 0.40, 0.54) * midGlow * 0.075 * exp(-length(uv - 0.5) * 2.0);
  return mixed;
}

void main() {
  float phase = uTime * 6.2831853;
  float m = clamp(uDarkMix, 0.0, 1.0);
  float sweepCenter = fract(uTime * 0.20 + 0.18) * 1.4 - 0.2;

  // Apple Liquid Glass IOR Optical Lensing behind the floating Command Jewel (uGlassRect)
  vec2 sampleUv = vUv;
  float glassRimSpec = 0.0;
  float glassChroma = 0.0;

  if (uGlassRect.z > 0.01 && uGlassRect.w > 0.01) {
    float aspect = uResolution.x / max(1.0, uResolution.y);
    // Convert WebGL bottom-up vUv to top-down DOM space matching uGlassRect
    vec2 domUv = vec2(vUv.x, 1.0 - vUv.y);
    vec2 rectCenter = uGlassRect.xy + uGlassRect.zw * 0.5;
    vec2 halfSize = uGlassRect.zw * 0.5;

    vec2 p = (domUv - rectCenter) * vec2(aspect, 1.0);
    vec2 b = halfSize * vec2(aspect, 1.0);
    float cornerR = min(min(b.x, b.y) * 0.42, 0.038);
    float dist = sdRoundedBox(p, b, cornerR);

    if (dist < 0.008) {
      // Smooth bezel zone along the rounded glass perimeter (0 at rim, 1 in deep interior)
      float bezelWidth = 0.028;
      float inside = smoothstep(0.004, -0.004, dist);
      float edgeFactor = (1.0 - smoothstep(0.0, bezelWidth, -dist)) * inside;

      // Analytical outward gradient of the rounded box -> convex glass lens normal
      vec2 eps = vec2(0.0015, 0.0);
      vec2 grad = vec2(
        sdRoundedBox(p + eps.xy, b, cornerR) - sdRoundedBox(p - eps.xy, b, cornerR),
        sdRoundedBox(p + eps.yx, b, cornerR) - sdRoundedBox(p - eps.yx, b, cornerR)
      );
      float gLen = length(grad);
      vec2 lensDir = gLen > 0.0001 ? grad / gLen : vec2(0.0);

      // Physical Snell/IOR edge bending (bends underlying ribbon/horizon around the bezel!)
      vec2 refractOffset = vec2(lensDir.x / aspect, -lensDir.y) * edgeFactor * 0.024;
      sampleUv = clamp(vUv - refractOffset, 0.002, 0.998);
      glassChroma = edgeFactor;

      // Crisp Apple Liquid Glass specular bezel rim catching studio key light
      vec2 lightDir2D = normalize(vec2(sweepCenter - 0.5 - uTilt.x * 0.3, -0.75));
      float rimCatch = max(0.0, dot(lensDir, lightDir2D));
      float thinEdge = exp(-pow((dist + 0.003) / 0.0055, 2.0));
      glassRimSpec = thinEdge * (0.28 + 0.72 * rimCatch);
    }
  }

  vec3 col;
  if (glassChroma > 0.02) {
    // Subtle RGB IOR dispersion inside the Liquid Glass bezel (1.48 / 1.52 / 1.56)
    vec2 cOff = vec2(0.0022, 0.0009) * glassChroma;
    float r = sampleStage(clamp(sampleUv + cOff, 0.002, 0.998), phase, uTilt, uScroll, sweepCenter, m).r;
    float g = sampleStage(sampleUv, phase, uTilt, uScroll, sweepCenter, m).g;
    float b = sampleStage(clamp(sampleUv - cOff, 0.002, 0.998), phase, uTilt, uScroll, sweepCenter, m).b;
    col = vec3(r, g, b);
    vec3 rimCol = mix(vec3(1.0, 0.99, 0.96), vec3(0.75, 0.95, 1.0), m);
    col += rimCol * glassRimSpec * mix(0.24, 0.42, m);
  } else {
    col = sampleStage(sampleUv, phase, uTilt, uScroll, sweepCenter, m);
  }

  // Micro-dither to prevent 8-bit banding across smooth skies
  float grain = (hash21(gl_FragCoord.xy + fract(uTime) * 19.0) - 0.5) * 0.006;
  fragColor = vec4(clamp(col + grain, 0.0, 1.0), 1.0);
}
`;

function loadImage(src: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.decoding = 'async';
    img.onload = () => {
      if (typeof img.decode === 'function') {
        img.decode().then(() => resolve(img)).catch(() => resolve(img));
      } else {
        resolve(img);
      }
    };
    img.onerror = () => reject(new Error(`Failed to load ${src}`));
    img.src = src;
  });
}

function createFlatDepthPixel(): Uint8Array {
  return new Uint8Array([128, 128, 128, 255]);
}

/**
 * Pure imperative OGL WebGL2 production mount (ZERO React runtime dependency inside wisaa-v51-stage-3d.js!).
 * Loaded strictly lazily after load + requestIdleCallback on Desktop >= 1024px.
 */
export function mountWisaaGlassStage3D(
  host: HTMLElement,
  initialProps: WisaaGlassStage3DProps
): WisaaStageHandle {
  const reducedMotion =
    typeof window !== 'undefined' &&
    Boolean(window.matchMedia?.('(prefers-reduced-motion: reduce)').matches);

  const rootEl = host.closest('.wisaa-v51-root') as HTMLElement | null;
  let lastLightPct = -1;

  const syncCardLight = (prog: number, tx: number) => {
    if (!rootEl) return;
    // Matches GLSL sweepCenter = fract(uTime * 0.20 + 0.18) * 1.4 - 0.2
    const raw = ((prog * 0.2 + 0.18) % 1 + 1) % 1;
    const sweep = raw * 1.4 - 0.2;
    const pct = Math.round(Math.max(8, Math.min(92, sweep * 100 + tx * 8)));
    if (pct !== lastLightPct) {
      lastLightPct = pct;
      rootEl.style.setProperty('--light-x', `${pct}%`);
    }
  };

  if (reducedMotion) {
    host.setAttribute('data-stage-3d', 'fallback');
    syncCardLight(initialProps.progress, initialProps.tiltX);
    return {
      update(next) {
        syncCardLight(next.progress, next.tiltX);
      },
      destroy() {
        host.removeAttribute('data-stage-3d');
      },
    };
  }

  const vQuery = initialProps.assetVer ? `?v=${encodeURIComponent(initialProps.assetVer)}` : '';
  const baseUrl = '/assets/wisaa-visuals';
  const dayArtUrl = `${baseUrl}/daylight-ribbon.webp${vQuery}`;
  const darkArtUrl = `${baseUrl}/dark-horizon.webp${vQuery}`;
  const dayDepthUrl = `${baseUrl}/daylight-depth.webp${vQuery}`;
  const darkDepthUrl = `${baseUrl}/dark-depth.webp${vQuery}`;

  let currentProps: WisaaGlassStage3DProps = { ...initialProps };
  let disposed = false;
  let rafId = 0;
  let isVisible = true;
  let isContextLost = false;
  let texturesUploaded = false;

  const dpr = Math.min(window.devicePixelRatio || 1, 1.5);
  let renderer: Renderer | null = null;
  let gl: OGLRenderingContext | null = null;
  let canvas: HTMLCanvasElement | null = null;

  try {
    renderer = new Renderer({
      webgl: 2,
      alpha: false,
      antialias: false,
      dpr,
      powerPreference: 'high-performance',
    });
    gl = renderer.gl;
    canvas = gl.canvas as HTMLCanvasElement;

    if (!gl || !canvas || !(gl instanceof WebGL2RenderingContext)) {
      throw new Error('WebGL2 unavailable');
    }

    // Detect software WebGL rasterizers (SwiftShader, llvmpipe, headless Chromium) so we never stall software compositors
    let rendererLabel = '';
    try {
      const dbg = gl.getExtension('WEBGL_debug_renderer_info');
      rendererLabel = String(
        (dbg ? gl.getParameter(dbg.UNMASKED_RENDERER_WEBGL) : gl.getParameter(gl.RENDERER)) || ''
      );
    } catch {
      rendererLabel = '';
    }
    const isSoftwareGpu = /swiftshader|llvmpipe|software|basic render driver|mesa offscreen/i.test(
      rendererLabel
    );
    const effectiveDpr = isSoftwareGpu ? 1 : dpr;

    canvas.className = 'block h-full w-full';
    canvas.style.width = '100%';
    canvas.style.height = '100%';
    canvas.style.opacity = '0';
    canvas.style.transition = 'opacity 320ms ease';
    canvas.setAttribute('aria-hidden', 'true');
    host.replaceChildren(canvas);
    host.setAttribute('data-stage-3d', 'loading');

    const resolution = new Vec2(host.clientWidth || 1440, host.clientHeight || 900);
    const daySize = new Vec2(1920, 1080);
    const darkSize = new Vec2(1920, 1080);
    const tiltVec = new Vec2(currentProps.tiltX, currentProps.tiltY);
    const glassVec = new Vec4(0, 0, 0, 0);

    const makeTex = (withFallbackPixel = false) =>
      new Texture(gl!, {
        image: withFallbackPixel ? createFlatDepthPixel() : undefined,
        width: withFallbackPixel ? 1 : undefined,
        height: withFallbackPixel ? 1 : undefined,
        generateMipmaps: false,
        minFilter: gl!.LINEAR,
        magFilter: gl!.LINEAR,
        wrapS: gl!.CLAMP_TO_EDGE,
        wrapT: gl!.CLAMP_TO_EDGE,
      });

    const dayTex = makeTex(false);
    const darkTex = makeTex(false);
    const dayDepthTex = makeTex(true);
    const darkDepthTex = makeTex(true);

    const scene = new Transform();
    const program = new Program(gl, {
      vertex: VERT,
      fragment: FRAG,
      depthTest: false,
      depthWrite: false,
      uniforms: {
        uDayTex: { value: dayTex },
        uDarkTex: { value: darkTex },
        uDayDepth: { value: dayDepthTex },
        uDarkDepth: { value: darkDepthTex },
        uResolution: { value: resolution },
        uDaySize: { value: daySize },
        uDarkSize: { value: darkSize },
        uTime: { value: currentProps.progress },
        uDarkMix: { value: typeof currentProps.darkMix === 'number' ? currentProps.darkMix : currentProps.dark ? 1 : 0 },
        uTilt: { value: tiltVec },
        uScroll: { value: 0 },
        uGlassRect: { value: glassVec },
      },
    });

    const mesh = new Mesh(gl, {
      geometry: new Triangle(gl),
      program,
      frustumCulled: false,
    });
    mesh.setParent(scene);

    let curTx = currentProps.tiltX;
    let curTy = currentProps.tiltY;
    let curMix = typeof currentProps.darkMix === 'number' ? currentProps.darkMix : currentProps.dark ? 1 : 0;
    let curScroll = 0;

    const resize = (w: number, h: number) => {
      if (!renderer || disposed || isContextLost) return;
      const width = Math.max(1, Math.round(w));
      const height = Math.max(1, Math.round(h));
      renderer.dpr = effectiveDpr;
      renderer.setSize(width, height);
      resolution.set(width * effectiveDpr, height * effectiveDpr);
    };

    const drawOnce = () => {
      if (!renderer || !gl || disposed || isContextLost || !texturesUploaded) return;
      const rect = currentProps.glassRect;
      if (rect && rect.w > 0 && rect.h > 0) {
        glassVec.set(rect.x, rect.y, rect.w, rect.h);
      } else {
        glassVec.set(0, 0, 0, 0);
      }
      tiltVec.set(curTx, curTy);
      program.uniforms.uTime.value = currentProps.progress;
      program.uniforms.uDarkMix.value = curMix;
      program.uniforms.uScroll.value = curScroll;
      renderer.render({ scene });
      syncCardLight(currentProps.progress, curTx);
    };

    resize(host.clientWidth || 1440, host.clientHeight || 900);

    // Load artwork + smooth depth maps in parallel (depth failure gracefully falls back to flat neutral depth)
    Promise.all([
      loadImage(dayArtUrl),
      loadImage(darkArtUrl),
      loadImage(dayDepthUrl).catch(() => null),
      loadImage(darkDepthUrl).catch(() => null),
    ])
      .then(([dayImg, darkImg, dayDepthImg, darkDepthImg]) => {
        if (disposed || isContextLost) return;
        daySize.set(dayImg.naturalWidth || 1920, dayImg.naturalHeight || 1080);
        darkSize.set(darkImg.naturalWidth || 1920, darkImg.naturalHeight || 1080);
        dayTex.image = dayImg;
        dayTex.needsUpdate = true;
        darkTex.image = darkImg;
        darkTex.needsUpdate = true;

        if (dayDepthImg) {
          dayDepthTex.image = dayDepthImg;
          dayDepthTex.needsUpdate = true;
        }
        if (darkDepthImg) {
          darkDepthTex.image = darkDepthImg;
          darkDepthTex.needsUpdate = true;
        }

        texturesUploaded = true;
        drawOnce();
        if (canvas) canvas.style.opacity = '1';
        host.setAttribute('data-stage-3d', 'ogl-webgl2');
        host.setAttribute('data-stage-depth', dayDepthImg && darkDepthImg ? 'ready' : 'neutral');
      })
      .catch(() => {
        if (!disposed) {
          host.setAttribute('data-stage-3d', 'fallback');
          if (canvas) canvas.style.opacity = '0';
        }
      });

    const onContextLost = (e: Event) => {
      e.preventDefault();
      isContextLost = true;
      host.setAttribute('data-stage-3d', 'fallback');
      if (canvas) canvas.style.opacity = '0';
    };

    const onContextRestored = () => {
      isContextLost = false;
      if (texturesUploaded) {
        dayTex.needsUpdate = true;
        darkTex.needsUpdate = true;
        dayDepthTex.needsUpdate = true;
        darkDepthTex.needsUpdate = true;
        resize(host.clientWidth || 1440, host.clientHeight || 900);
        drawOnce();
        if (canvas) canvas.style.opacity = '1';
        host.setAttribute('data-stage-3d', 'ogl-webgl2');
      }
    };

    canvas.addEventListener('webglcontextlost', onContextLost, false);
    canvas.addEventListener('webglcontextrestored', onContextRestored, false);

    const ro = new ResizeObserver((entries) => {
      const rect = entries[0]?.contentRect;
      if (!rect || rect.width < 2 || rect.height < 2) return;
      resize(rect.width, rect.height);
      if (texturesUploaded) drawOnce();
    });
    ro.observe(host);

    let io: IntersectionObserver | null = null;
    if ('IntersectionObserver' in window) {
      io = new IntersectionObserver(
        (entries) => {
          isVisible = Boolean(entries[0]?.isIntersecting);
        },
        { threshold: 0.01 }
      );
      io.observe(host);
    }

    let lastDrawTs = 0;
    const minFrameMs = isSoftwareGpu ? 160 : 32; // ~30fps smooth on hardware GPU; on-demand throttled on SwiftShader

    const tick = (ts: number) => {
      if (disposed) return;
      rafId = requestAnimationFrame(tick);
      if (!isVisible || document.hidden || isContextLost || !texturesUploaded) return;
      if (currentProps.paused) return;
      if (ts - lastDrawTs < minFrameMs) return;
      lastDrawTs = ts;

      const targetMix =
        typeof currentProps.darkMix === 'number'
          ? currentProps.darkMix
          : currentProps.dark
            ? 1
            : 0;
      const heroH = Math.max(400, host.clientHeight || 900);
      const targetScroll = Math.max(0, Math.min(1, (currentProps.scrollY || 0) / heroH));

      curTx += (currentProps.tiltX - curTx) * 0.14;
      curTy += (currentProps.tiltY - curTy) * 0.14;
      curMix += (targetMix - curMix) * 0.2;
      curScroll += (targetScroll - curScroll) * 0.2;

      drawOnce();
    };
    if (!isSoftwareGpu) {
      rafId = requestAnimationFrame(tick);
    }

    const releaseGpu = () => {
      if (!gl || disposed) return;
      try {
        gl.getExtension('WEBGL_lose_context')?.loseContext();
      } catch {
        // Ignore extension absence
      }
    };
    window.addEventListener('pagehide', releaseGpu, { once: true });

    let softRedrawTimer = 0;

    return {
      update(next: WisaaGlassStage3DProps) {
        const themeChanged = next.dark !== currentProps.dark || next.darkMix !== currentProps.darkMix;
        const pauseChanged = next.paused !== currentProps.paused;
        const motionChanged =
          Math.abs(next.tiltX - currentProps.tiltX) > 0.015 ||
          Math.abs(next.tiltY - currentProps.tiltY) > 0.015 ||
          Math.abs((next.scrollY || 0) - (currentProps.scrollY || 0)) > 8;
        currentProps = { ...next };

        if (!texturesUploaded || disposed || isContextLost) return;

        if (isSoftwareGpu) {
          if (themeChanged || pauseChanged || motionChanged) {
            const heroH = Math.max(400, host.clientHeight || 900);
            curTx = currentProps.tiltX;
            curTy = currentProps.tiltY;
            curMix =
              typeof currentProps.darkMix === 'number'
                ? currentProps.darkMix
                : currentProps.dark
                  ? 1
                  : 0;
            curScroll = Math.max(0, Math.min(1, (currentProps.scrollY || 0) / heroH));
            if (themeChanged || pauseChanged) {
              if (softRedrawTimer) {
                window.clearTimeout(softRedrawTimer);
                softRedrawTimer = 0;
              }
              drawOnce();
            } else if (!softRedrawTimer && isVisible && !document.hidden) {
              softRedrawTimer = window.setTimeout(() => {
                softRedrawTimer = 0;
                drawOnce();
              }, 140);
            }
          }
          return;
        }

        if (currentProps.paused && (themeChanged || pauseChanged)) {
          curMix =
            typeof currentProps.darkMix === 'number'
              ? currentProps.darkMix
              : currentProps.dark
                ? 1
                : 0;
          drawOnce();
        }
      },
      destroy() {
        disposed = true;
        cancelAnimationFrame(rafId);
        if (softRedrawTimer) window.clearTimeout(softRedrawTimer);
        ro.disconnect();
        io?.disconnect();
        window.removeEventListener('pagehide', releaseGpu);
        canvas?.removeEventListener('webglcontextlost', onContextLost);
        canvas?.removeEventListener('webglcontextrestored', onContextRestored);
        host.removeAttribute('data-stage-3d');
        host.removeAttribute('data-stage-depth');
        try {
          gl?.getExtension('WEBGL_lose_context')?.loseContext();
        } catch {
          // Ignore extension absence
        }
        canvas?.remove();
      },
    };
  } catch {
    host.setAttribute('data-stage-3d', 'fallback');
    syncCardLight(initialProps.progress, initialProps.tiltX);
    return {
      update(next) {
        syncCardLight(next.progress, next.tiltX);
      },
      destroy() {
        host.removeAttribute('data-stage-3d');
      },
    };
  }
}
