/* ============================================================
   Nivas Babu — Portfolio

   Mechanic (matches dungyov.com, confirmed by direct inspection):
   native scrolling is disabled; wheel/touch/keys drive a virtual
   progress value 0..1. Headline type is REAL 3D geometry in a
   WebGL scene, so the camera flying forward through Z is what
   produces the zoom. HTML is used only for persistent chrome and
   fixed "beat" overlays that cross-fade by progress zone.

   Four things this file is careful about:

   1. FRAMING. Type is never sized in hardcoded world units. Each
      lockup is measured, then scaled to fit a chosen fraction of
      the camera frustum at a reference distance — so it lands the
      same on a phone, a laptop and an ultrawide. See fitLockup().

   2. ALIGNMENT. Lines share a baseline grid inside a lockup, are
      centred on X individually, and the whole block is optically
      centred on Y. Everything sits on one vertical axis at x=0.

   3. KEYFRAMING. The camera does not move linearly — a linear ramp
      gives a 1/d size curve, which reads as "nothing, nothing,
      BANG". Every text layer instead gets an authored four-move
      shape: enter small, settle at its framed size, swell, punch
      past. See buildSequence().

   4. LAYERING. Layers are spaced so the next one is already
      materialising in the distance behind the current content.
      Their brightness falls off with distance (distanceFade), so
      depth is carried by the same cue the starfield uses rather
      than by hard on/off switching.

   The whole timing model is GENERATED from SEQUENCE below. Adding,
   reordering or reweighting a beat needs no hand-retuned magic
   numbers — camera keyframes, Z stops and fade windows all fall
   out of that one list.
   ============================================================ */

gsap.registerPlugin(ScrollTrigger);

const prefersReduced = window.matchMedia('(prefers-reduced-motion: reduce)').matches;

function clamp(v, min, max) {
  return Math.min(Math.max(v, min), max);
}

/* =============================================================
   1. THE SEQUENCE

   One ordered list of beats. `kind:'text'` is a 3D headline layer
   the camera flies through; `kind:'html'` is a fixed overlay that
   reads while the camera coasts through open space. `span` is a
   relative weight, not an absolute progress value — beats are
   normalised to 0..1 after the list is read.
   ============================================================= */

const SEQUENCE = [
  { id: 'name',      kind: 'text', span: 1.15, label: 'PROFILE',     framedAtStart: true },
  { id: 'hero',      kind: 'html', span: 0.80, label: 'PROFILE',     el: 'hero' },
  { id: 'role',      kind: 'text', span: 1.00, label: 'PROFILE' },
  { id: 'intro',     kind: 'html', span: 0.90, label: 'PROFILE',     el: 'intro' },
  { id: 'branch',    kind: 'text', span: 1.00, label: 'THE BRANCH' },
  /* Weighted far heavier than any other beat on purpose: it is the only one
     holding five separate things to read, and the camera stops on each of
     them. A span in line with the others made the rail sail past a card
     before it could be read. ~0.75 of a viewport-height of scrolling per
     card at the current TOTAL. */
  { id: 'timeline',  kind: 'html', span: 2.90, label: 'THE BRANCH',  el: 'branch' },
  { id: 'stats',     kind: 'text', span: 1.00, label: 'THE NUMBERS' },
  { id: 'manifesto', kind: 'text', span: 1.05, label: 'MANIFESTO' },
  { id: 'contact',   kind: 'html', span: 1.15, label: 'CONTACT',     el: 'contact' },
];

/* Distances, all expressed against FIT_DIST — the one reference distance the
   type is scaled for. Changing FIT_DIST rescales the whole flight coherently
   instead of desynchronising framing from camera travel. */
const FIT_DIST = 820;
const D_ENTER = FIT_DIST * 2.7;   // where a layer is born, small and dim
const D_BIG = FIT_DIST * 0.42;    // ~2.4x framed size, filling the frame
const D_PAST = -FIT_DIST * 0.45;  // camera is through it, it is behind you
const HTML_TRAVEL = FIT_DIST * 0.95; // forward drift per unit of html span

const FADE = 0.022;
const fadeEase = gsap.parseEase('power2.inOut');

let CAM_KEYS = [];
let FIELD_DEPTH = 9000;

function buildSequence() {
  const totalSpan = SEQUENCE.reduce((s, ph) => s + ph.span, 0);
  let cursor = 0;
  SEQUENCE.forEach((ph) => {
    ph.p0 = cursor;
    cursor += ph.span / totalSpan;
    ph.p1 = cursor;
  });
  SEQUENCE[SEQUENCE.length - 1].p1 = 1;

  const keys = [{ p: 0, z: 0, ease: 'none' }];
  let z = 0;
  let prevText = null;

  SEQUENCE.forEach((ph) => {
    const d = ph.p1 - ph.p0;

    if (ph.kind === 'text') {
      /* The layer is placed relative to where the camera already is, so the
         camera is guaranteed to be exactly FIT_DIST away at its framed
         keyframe — the framing can never drift out of sync with the path. */
      ph.stopZ = z - (ph.framedAtStart ? FIT_DIST : D_ENTER);
      ph.pFit = ph.framedAtStart ? ph.p0 : ph.p0 + d * 0.46;
      ph.pBig = ph.p0 + d * 0.80;

      if (!ph.framedAtStart) keys.push({ p: ph.pFit, z: ph.stopZ + FIT_DIST, ease: 'power1.inOut' });
      keys.push({ p: ph.pBig, z: ph.stopZ + D_BIG, ease: 'power1.inOut' });
      keys.push({ p: ph.p1, z: ph.stopZ + D_PAST, ease: 'power2.in' });
      z = ph.stopZ + D_PAST;

      /* Visible from the moment the previous layer clears, so there is
         always a next layer coming up out of the dark. The window closes
         well before the camera reaches stopZ, so type fades out as it
         engulfs the frame instead of clipping through the near plane. */
      ph.textWin = {
        start: ph.framedAtStart ? 0 : prevText.textWin.end,
        end: ph.pBig + (ph.p1 - ph.pBig) * 0.44,
        holdStart: !!ph.framedAtStart,
      };
      prevText = ph;
    } else {
      z -= HTML_TRAVEL * ph.span;
      keys.push({ p: ph.p1, z, ease: 'power1.out' });
      /* The final beat must run all the way to p=1. `hold` only suppresses
         the fade-OUT; if its window still stopped short of the end, the
         contact details would blank out exactly when the reader bottoms out
         on them. */
      const isLast = ph.p1 >= 1;
      ph.htmlWin = {
        start: ph.p0 + d * 0.02,
        end: isLast ? ph.p1 : ph.p1 - d * 0.02,
        hold: isLast,
      };
    }
  });

  keys.forEach((k) => { k.fn = gsap.parseEase(k.ease); });
  CAM_KEYS = keys;
  /* Stars must fill the whole flight plus headroom past the last stop. */
  FIELD_DEPTH = Math.abs(z) + 1800;
}

buildSequence();

const TEXT_PHASES = SEQUENCE.filter((ph) => ph.kind === 'text');
const HTML_PHASES = SEQUENCE.filter((ph) => ph.kind === 'html');

function cameraZ(p) {
  if (p <= 0) return CAM_KEYS[0].z;
  for (let i = 1; i < CAM_KEYS.length; i++) {
    const a = CAM_KEYS[i - 1];
    const b = CAM_KEYS[i];
    if (p <= b.p || i === CAM_KEYS.length - 1) {
      const t = clamp((p - a.p) / (b.p - a.p), 0, 1);
      return a.z + (b.z - a.z) * b.fn(t);
    }
  }
  return CAM_KEYS[CAM_KEYS.length - 1].z;
}

function zoneOpacity(p, zone) {
  if (!zone || p < zone.start || p > zone.end + 1e-6) return 0;
  const inD = zone.holdStart ? 1 : clamp((p - zone.start) / FADE, 0, 1);
  const outD = zone.hold ? 1 : clamp((zone.end - p) / FADE, 0, 1);
  return fadeEase(Math.min(inD, outD));
}

/* Brightness by distance. A layer sitting far ahead reads as a faint
   suggestion in the dark and only resolves as the camera closes on it —
   the same depth cue the fogged starfield uses, applied to type. The
   exponent biases it dark so distant layers never fight foreground copy. */
const FADE_NEAR = FIT_DIST * 1.1;
const FADE_FAR = D_ENTER;

function distanceFade(dist) {
  if (dist <= FADE_NEAR) return 1;
  return Math.pow(clamp(1 - (dist - FADE_NEAR) / (FADE_FAR - FADE_NEAR), 0, 1), 1.8);
}

/* =============================================================
   2. VIRTUAL SCROLL ENGINE
   ============================================================= */

/* Total virtual scroll distance. Everything downstream — camera keyframes,
   fade windows, per-beat entrances — is expressed as a fraction of this, so
   this single number sets the pace of the entire page. */
const TOTAL = window.innerHeight * 19;
let targetY = 0;
let currentY = 0;

/* A nav-driven flight tween owns currentY while it runs. Any direct input
   has to take the controls back, otherwise the tween keeps writing over the
   user's own scrolling until it finishes. */
let navFlight = null;
function cancelNavFlight() {
  if (!navFlight) return;
  navFlight.kill();
  navFlight = null;
}

/* True while a full-screen page is open. Defined here rather than in the
   router because every input handler below has to defer to it, and they are
   registered before the router exists. */
function pageIsOpen() {
  return typeof currentView !== 'undefined' && currentView !== 'landing';
}

window.addEventListener(
  'wheel',
  (e) => {
    /* Let the open page scroll itself. Swallowing this is what would make a
       full-screen view impossible to read past the first screen. */
    if (pageIsOpen()) return;
    e.preventDefault();
    cancelNavFlight();
    targetY = clamp(targetY + e.deltaY, 0, TOTAL);
  },
  { passive: false }
);

/* Touch needs a dead zone before it drives anything. The few pixels of drift
   that ride along with an ordinary tap were being multiplied straight into
   the virtual scroll, so on a phone the flight lurched the instant you put a
   finger down — it read as the site scrolling itself. A tap now has to grow
   into a real drag before the camera moves at all, and the slop it took to
   get there is discarded rather than applied as one jump. */
const TOUCH_SLOP = 10;  // px of finger travel before a touch becomes a drag
const TOUCH_GAIN = 1.9; // finger px -> virtual px; 19 screens is a long flight

let touchY = null;
let touchDragging = false;

function endTouch() {
  touchY = null;
  touchDragging = false;
}

window.addEventListener(
  'touchstart',
  (e) => {
    /* Single finger only — a pinch or a two-finger gesture is not a scroll,
       and reading touches[0] through one would fling the camera sideways. */
    if (e.touches.length !== 1 || pageIsOpen()) return endTouch();
    /* A finger down on a control is aiming at that control. Without this,
       tapping the profile button also shoved the flight along under it.
       The listener is on window, so the target is not guaranteed to be an
       Element — closest() does not exist on the document or on window, and
       calling it blind threw and killed the whole gesture. */
    const t = e.target;
    if (t instanceof Element && t.closest('button, a, input, select, textarea')) {
      return endTouch();
    }
    touchY = e.touches[0].clientY;
    touchDragging = false;
  },
  { passive: true }
);

window.addEventListener(
  'touchmove',
  (e) => {
    if (touchY === null || e.touches.length !== 1 || pageIsOpen()) return;
    const y = e.touches[0].clientY;
    const dy = touchY - y;

    if (!touchDragging) {
      if (Math.abs(dy) < TOUCH_SLOP) return; // still a tap
      /* Re-anchor so the slop is spent getting here rather than delivered
         as a jump on the first frame of the drag. */
      touchDragging = true;
      touchY = y;
      return;
    }

    touchY = y;
    cancelNavFlight();
    targetY = clamp(targetY + dy * TOUCH_GAIN, 0, TOTAL);
  },
  { passive: true }
);

window.addEventListener('touchend', endTouch, { passive: true });
window.addEventListener('touchcancel', endTouch, { passive: true });

window.addEventListener('keydown', (e) => {
  if (pageIsOpen()) return; // arrows/space belong to the open page
  const jump = window.innerHeight * 0.8;
  if (['ArrowDown', 'PageDown', ' '].includes(e.key)) targetY = clamp(targetY + jump, 0, TOTAL);
  else if (['ArrowUp', 'PageUp'].includes(e.key)) targetY = clamp(targetY - jump, 0, TOTAL);
  else if (e.key === 'Home') targetY = 0;
  else if (e.key === 'End') targetY = TOTAL;
  else return;
  cancelNavFlight();
  e.preventDefault();
});

/* Where a beat is best READ, not where it starts — a text layer at its
   framed keyframe, an overlay just after its fade-in completes. Derived from
   the generated windows so it stays correct when spans are reweighted. */
function beatAnchor(ph) {
  if (!ph) return 0;
  if (ph.kind === 'text') return ph.pFit;
  const w = ph.htmlWin;
  return w.start + Math.min(FADE * 1.6, (w.end - w.start) * 0.35);
}

/* Fly to a progress value under power instead of cutting to it. The camera
   is the page's whole sense of place, so a hard jump reads as a different
   site loading; duration scales with distance so a short hop is not padded
   out to the same length as a full-page traverse. */
function flyTo(p) {
  const dest = clamp(p, 0, 1) * TOTAL;
  cancelNavFlight();
  if (prefersReduced) {
    targetY = currentY = dest;
    update(dest / TOTAL);
    return;
  }
  const proxy = { y: currentY };
  const dist = Math.abs(dest - currentY) / TOTAL;
  navFlight = gsap.to(proxy, {
    y: dest,
    duration: clamp(0.75 + dist * 1.7, 0.75, 2.3),
    ease: 'power2.inOut',
    /* Both values move together: leaving targetY behind would make the
       easing loop in tick() drag the camera straight back on completion. */
    onUpdate() { targetY = currentY = proxy.y; },
    onComplete() { navFlight = null; },
  });
}

/* Lerp factor for easing currentY toward targetY. This is the other half of
   how fast the page FEELS, independent of distance: at a high factor the
   scene snaps to the wheel, so a quick flick produces an equally quick
   animation. A low factor gives the camera inertia — it keeps gliding after
   the input stops, which is what makes each beat readable at speed. */
const EASE = prefersReduced ? 1 : 0.05;

/* =============================================================
   3. WEBGL SCENE
   ============================================================= */

let renderer, scene, camera, starField;
const worldGroup = new THREE.Group();

/* =============================================================
   3a. REPEL — the starfield parts around the pointer

   Patched into the stock points shader via onBeforeCompile rather than
   swapped for a ShaderMaterial of our own: size attenuation, fog and
   opacity are all already correct in the built-in program, and
   reimplementing them by hand is three chances to drift from what the
   rest of the scene does. We only add a displacement.

   It runs in the VERTEX shader for the obvious reason — 4200 stars
   reprojected in JS every frame is work the GPU is already doing.
   ============================================================= */

/* Displacement is measured in aspect-corrected NDC, i.e. units of half the
   viewport HEIGHT, so the bubble stays circular on any window. */
const REPEL_RADIUS = 0.75;
const REPEL_STRENGTH = 0.42;
/* Near stars sweep aside while the deep field barely moves — that gradient
   is what makes the gesture read as parting a volume rather than smearing a
   flat image. Derived from FIELD_DEPTH rather than hardcoded: the starfield
   is thousands of units deep and scales with the sequence, so a fixed depth
   put essentially every visible star on the clamp floor and cut the push to
   about a pixel. The floor is high enough that the far field still reacts. */
const REPEL_DEPTH_FRAC = 0.55;
const REPEL_MIN_FAC = 0.35;

let repelUniforms = null;

/* Per-star size is applied ALWAYS; the pointer repulsion only when motion
   is allowed. They were one patch, which meant reduced-motion users lost
   the size variation too and got a field of identical grains. */
function attachStarShader(material, withRepel) {
  material.onBeforeCompile = (shader) => {
    let head = 'attribute float aScale;\n';

    if (withRepel) {
      shader.uniforms.uRepelPointer = { value: new THREE.Vector2(0, 0) };
      shader.uniforms.uRepelAmount = { value: 0 };
      shader.uniforms.uRepelAspect = { value: window.innerWidth / window.innerHeight };
      head += `uniform vec2 uRepelPointer;
               uniform float uRepelAmount;
               uniform float uRepelAspect;\n`;
    }

    shader.vertexShader = shader.vertexShader.replace('void main() {', head + 'void main() {');

    /* PointsMaterial's `size` is a single uniform, so every star was the
       same square; multiplying by a per-vertex attribute is what gives the
       field fine grain with occasional brighter balls. Replaces the base
       assignment, so the size-attenuation multiply that follows still
       applies distance scaling on top. */
    shader.vertexShader = shader.vertexShader.replace(
      'gl_PointSize = size;',
      'gl_PointSize = size * aScale;'
    );

    if (!withRepel) { repelUniforms = null; return; }

    /* project_vertex is where the stock shader lands gl_Position, so the
       clip-space value we need already exists — append rather than rebuild. */
    shader.vertexShader = shader.vertexShader.replace(
      '#include <project_vertex>',
      `#include <project_vertex>
       if (uRepelAmount > 0.0001 && gl_Position.w > 0.0) {
         vec2 ndc = gl_Position.xy / gl_Position.w;
         /* Corrected space for the measurement, raw NDC for the write-back,
            or the push comes out elliptical on a wide viewport. */
         vec2 d = (ndc - uRepelPointer) * vec2(uRepelAspect, 1.0);
         float dist = length(d);
         /* Written as 1 - smoothstep(0, r, d), NOT smoothstep(r, 0, d): the
            GLSL spec leaves smoothstep undefined when edge0 >= edge1, and
            the reversed form silently returned zero here — compiled, bound,
            uniforms correct on the GPU, and no displacement at all. */
         float fall = 1.0 - smoothstep(0.0, ${REPEL_RADIUS.toFixed(3)}, dist);
         float depthFac = clamp(1.0 - (-mvPosition.z) / ${(FIELD_DEPTH * REPEL_DEPTH_FRAC).toFixed(1)}, ${REPEL_MIN_FAC.toFixed(2)}, 1.0);
         /* max() guards the exact-centre case, where the direction is
            undefined and normalize() would emit NaN and kill the vertex. */
         vec2 dir = d / max(dist, 1e-4);
         ndc += vec2(dir.x / uRepelAspect, dir.y) * fall * uRepelAmount * depthFac;
         gl_Position.xy = ndc * gl_Position.w;
       }`
    );

    repelUniforms = shader.uniforms;
  };
}

/* Eased separately from the raw pointer so the bubble has a little mass —
   snapping it to the cursor makes the field look attached to the mouse
   rather than pushed by it. */
const repel = { x: 0, y: 0, amount: 0 };

function updateRepel() {
  if (!repelUniforms) return;
  const tx = ptr.x * 2 - 1;
  const ty = 1 - ptr.y * 2;
  repel.x += (tx - repel.x) * 0.18;
  repel.y += (ty - repel.y) * 0.18;
  const target = ptr.active ? REPEL_STRENGTH : 0;
  repel.amount += (target - repel.amount) * 0.09;
  repelUniforms.uRepelPointer.value.set(repel.x, repel.y);
  repelUniforms.uRepelAmount.value = repel.amount;
}

function initScene() {
  const canvas = document.getElementById('webglBg');
  if (!canvas || typeof THREE === 'undefined') return false;

  renderer = new THREE.WebGLRenderer({ canvas, alpha: true, antialias: true });
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
  renderer.setSize(window.innerWidth, window.innerHeight);

  scene = new THREE.Scene();
  /* Fog is for the starfield only. Type opts out (fog:false) because its
     depth falloff is handled by distanceFade() — letting fog also dim it
     would compound with the authored fades and darken the framed moment. */
  scene.fog = new THREE.Fog(0x0a0a0a, 700, 4600);

  camera = new THREE.PerspectiveCamera(55, window.innerWidth / window.innerHeight, 1, FIELD_DEPTH + 2000);
  camera.position.set(0, 0, 0);
  scene.add(worldGroup);

  /* Sized against what the fog actually lets through, not against the total.
     Stars are spread over the full FIELD_DEPTH so the camera has something to
     fly past for the whole sequence, but scene.fog cuts everything beyond
     4600 units — at 4200 stars only ~680 were ever visible at once, each one
     or two pixels, which is far too sparse for the pointer to visibly part.
     This is a deliberate density increase, not just a repel tuning knob. */
  const starCount = 26000;
  const positions = new Float32Array(starCount * 3);
  const scales = new Float32Array(starCount);
  for (let i = 0; i < starCount; i++) {
    positions[i * 3] = (Math.random() - 0.5) * 3400;
    positions[i * 3 + 1] = (Math.random() - 0.5) * 2400;
    positions[i * 3 + 2] = -Math.random() * FIELD_DEPTH;
    /* Long tail, not a uniform spread: cubing a 0..1 roll keeps most stars
       as fine grain and lets a small minority come through as the larger
       bright balls that give the field its depth. A flat distribution just
       makes every star medium-sized, which reads as noise. */
    const roll = Math.random();
    scales[i] = 0.55 + Math.pow(roll, 3) * 4.2;
  }
  const starGeo = new THREE.BufferGeometry();
  starGeo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
  starGeo.setAttribute('aScale', new THREE.BufferAttribute(scales, 1));

  /* Round sprite rather than the default square. Points render as quads, so
     an untextured star is a 2px square — fine when it is one pixel, visibly
     wrong once the larger ones are several across. The soft edge also stops
     the big ones looking like flat tiles. */
  const starCanvas = document.createElement('canvas');
  starCanvas.width = starCanvas.height = 64;
  const sctx = starCanvas.getContext('2d');
  const sgrad = sctx.createRadialGradient(32, 32, 0, 32, 32, 32);
  sgrad.addColorStop(0, 'rgba(255,255,255,1)');
  sgrad.addColorStop(0.35, 'rgba(255,255,255,0.92)');
  sgrad.addColorStop(0.65, 'rgba(255,255,255,0.28)');
  sgrad.addColorStop(1, 'rgba(255,255,255,0)');
  sctx.fillStyle = sgrad;
  sctx.fillRect(0, 0, 64, 64);

  const starMat = new THREE.PointsMaterial({
    color: 0xffffff,
    size: 2.6,
    map: new THREE.CanvasTexture(starCanvas),
    sizeAttenuation: true,
    transparent: true,
    opacity: 0.9,
    /* Points cannot sort against each other; writing depth makes whichever
       drew first punch a hole in the ones behind. */
    depthWrite: false,
  });
  attachStarShader(starMat, !prefersReduced);
  starField = new THREE.Points(starGeo, starMat);
  scene.add(starField);

  const orbCanvas = document.createElement('canvas');
  orbCanvas.width = orbCanvas.height = 128;
  const octx = orbCanvas.getContext('2d');
  const grad = octx.createRadialGradient(64, 64, 0, 64, 64, 64);
  grad.addColorStop(0, 'rgba(255,255,255,0.5)');
  grad.addColorStop(1, 'rgba(255,255,255,0)');
  octx.fillStyle = grad;
  octx.fillRect(0, 0, 128, 128);
  const orbTexture = new THREE.CanvasTexture(orbCanvas);

  for (let i = 0; i < 20; i++) {
    const sprite = new THREE.Sprite(
      new THREE.SpriteMaterial({ map: orbTexture, transparent: true, opacity: 0.2, depthWrite: false })
    );
    const s = 110 + Math.random() * 190;
    sprite.scale.set(s, s, 1);
    sprite.position.set((Math.random() - 0.5) * 2800, (Math.random() - 0.5) * 1800, -Math.random() * FIELD_DEPTH);
    scene.add(sprite);
  }

  return true;
}

/* =============================================================
   3b. RIPPLE — mouse-driven water displacement

   The scene renders into a target instead of straight to screen; a
   fullscreen pass then samples it with the UVs bent by a height field,
   and that field is a real wave simulation the pointer drops energy into.

   Done as a wave sim rather than as N expanding-circle sprites because
   the waves have to interfere with each other and reflect off the edges —
   drawing rings gives you rings, which reads as decoration rather than
   as a surface.
   ============================================================= */

/* Fixed sim resolution, deliberately independent of the viewport: the wave
   equation's propagation speed is one texel per step, so a field that
   resized with the window would change how fast ripples travel — and would
   need reseeding on every resize. */
const SIM_SIZE = 256;
const RIPPLE_DAMPING = 0.978;

/* The sim advances on a FIXED timestep, decoupled from the display refresh.
   Both the damping and the wave speed (one texel per step) are per-step
   quantities, so running one step per rendered frame would make ripples die
   2.4x faster and travel 2.4x quicker on a 144Hz monitor than on a 60Hz one.
   Steps are capped so a backgrounded tab doesn't return and burn a hundred
   catch-up passes in one frame. */
const SIM_HZ = 60;
const SIM_STEP_MS = 1000 / SIM_HZ;
const SIM_MAX_STEPS = 3;
let simAccum = 0;
let simLast = performance.now();

let sceneRT, simA, simB, quadCam, simMesh, compositeMesh, simMat, compMat;
let rippleReady = false;

/* Pointer in 0..1 sim space, plus the previous sample. The drop is stamped
   along the SEGMENT between the two, so a fast flick leaves a continuous
   wake instead of a dotted line of separate splashes. */
const ptr = { x: 0.5, y: 0.5, px: 0.5, py: 0.5, strength: 0, active: false };

const SIM_VERT = `
varying vec2 vUv;
void main() {
  vUv = uv;
  gl_Position = vec4(position.xy, 0.0, 1.0);
}`;

/* r = height now, g = height one step ago. Packing both into one texture
   keeps the ping-pong to two targets instead of three. */
const SIM_FRAG = `
precision highp float;
varying vec2 vUv;
uniform sampler2D uField;
uniform vec2 uTexel;
uniform vec2 uPointer;
uniform vec2 uPointerPrev;
uniform float uStrength;
uniform float uDamping;
uniform float uAspect;

/* Distance to the pointer's travel segment, measured in aspect-corrected
   space so the wake is round on a wide viewport instead of an ellipse. */
float segDist(vec2 p, vec2 a, vec2 b) {
  vec2 pa = (p - a) * vec2(uAspect, 1.0);
  vec2 ba = (b - a) * vec2(uAspect, 1.0);
  float h = clamp(dot(pa, ba) / max(dot(ba, ba), 1e-6), 0.0, 1.0);
  return length(pa - ba * h);
}

void main() {
  vec2 data = texture2D(uField, vUv).rg;
  float curr = data.r;
  float prev = data.g;

  float l = texture2D(uField, vUv - vec2(uTexel.x, 0.0)).r;
  float r = texture2D(uField, vUv + vec2(uTexel.x, 0.0)).r;
  float u = texture2D(uField, vUv - vec2(0.0, uTexel.y)).r;
  float d = texture2D(uField, vUv + vec2(0.0, uTexel.y)).r;

  /* Discrete wave equation. The neighbour mean minus the previous value is
     what carries a disturbance outward and lets two wakes cancel where they
     meet; damping is what stops the field ringing forever. */
  float next = ((l + r + u + d) * 0.5 - prev) * uDamping;

  float dist = segDist(vUv, uPointerPrev, uPointer);
  next += uStrength * smoothstep(0.055, 0.0, dist);

  /* Clamp the rim to zero so waves reflect off the viewport edge instead of
     wrapping through the texture's clamped border and pooling in a corner. */
  vec2 edge = step(uTexel * 1.5, vUv) * step(uTexel * 1.5, 1.0 - vUv);
  next *= edge.x * edge.y;

  gl_FragColor = vec4(next, curr, 0.0, 1.0);
}`;

/* Refraction plus a cheap specular term. Height alone is invisible on a
   near-black page — it is the SLOPE that bends the starfield and catches a
   highlight, which is what actually reads as water. */
const COMP_FRAG = `
precision highp float;
varying vec2 vUv;
uniform sampler2D uScene;
uniform sampler2D uField;
uniform vec2 uTexel;
uniform float uRefract;

void main() {
  float l = texture2D(uField, vUv - vec2(uTexel.x, 0.0)).r;
  float r = texture2D(uField, vUv + vec2(uTexel.x, 0.0)).r;
  float u = texture2D(uField, vUv - vec2(0.0, uTexel.y)).r;
  float d = texture2D(uField, vUv + vec2(0.0, uTexel.y)).r;

  vec2 slope = vec2(r - l, d - u);
  vec4 col = texture2D(uScene, vUv + slope * uRefract);

  /* Lifting rather than tinting: the page is monochrome, so the crest is
     drawn as extra luminance on whatever is already there. Kept low and
     tightly focused — a broad highlight on a black page reads as grey
     smearing over the type rather than as a wet surface. */
  float spec = clamp(dot(normalize(vec3(slope * 26.0, 1.0)), normalize(vec3(0.45, -0.6, 0.72))), 0.0, 1.0);
  spec = pow(spec, 16.0) * 0.16;

  gl_FragColor = vec4(col.rgb + spec, max(col.a, spec));
}`;

function initRipple() {
  if (!renderer || prefersReduced) return false;

  /* HalfFloat carries the signed, sub-unit values a wave field needs;
     a byte target clips every trough to zero and the sim dies flat. */
  const type = renderer.capabilities.isWebGL2 || renderer.extensions.get('OES_texture_half_float')
    ? THREE.HalfFloatType
    : null;
  if (!type) return false;

  const rtOpts = {
    type,
    format: THREE.RGBAFormat,
    minFilter: THREE.LinearFilter,
    magFilter: THREE.LinearFilter,
    wrapS: THREE.ClampToEdgeWrapping,
    wrapT: THREE.ClampToEdgeWrapping,
    depthBuffer: false,
    stencilBuffer: false,
  };
  simA = new THREE.WebGLRenderTarget(SIM_SIZE, SIM_SIZE, rtOpts);
  simB = new THREE.WebGLRenderTarget(SIM_SIZE, SIM_SIZE, rtOpts);

  const dpr = renderer.getPixelRatio();
  sceneRT = new THREE.WebGLRenderTarget(
    Math.ceil(window.innerWidth * dpr),
    Math.ceil(window.innerHeight * dpr),
    { format: THREE.RGBAFormat, minFilter: THREE.LinearFilter, magFilter: THREE.LinearFilter, stencilBuffer: false }
  );
  /* The scene has real depth — without this the starfield renders unsorted
     into the target and near stars vanish behind far ones. */
  sceneRT.depthBuffer = true;

  quadCam = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);
  const quad = new THREE.PlaneGeometry(2, 2);

  simMat = new THREE.ShaderMaterial({
    vertexShader: SIM_VERT,
    fragmentShader: SIM_FRAG,
    depthTest: false,
    depthWrite: false,
    uniforms: {
      uField: { value: null },
      uTexel: { value: new THREE.Vector2(1 / SIM_SIZE, 1 / SIM_SIZE) },
      uPointer: { value: new THREE.Vector2(0.5, 0.5) },
      uPointerPrev: { value: new THREE.Vector2(0.5, 0.5) },
      uStrength: { value: 0 },
      uDamping: { value: RIPPLE_DAMPING },
      uAspect: { value: window.innerWidth / window.innerHeight },
    },
  });

  compMat = new THREE.ShaderMaterial({
    vertexShader: SIM_VERT,
    fragmentShader: COMP_FRAG,
    transparent: true,
    depthTest: false,
    depthWrite: false,
    uniforms: {
      uScene: { value: sceneRT.texture },
      uField: { value: null },
      uTexel: { value: new THREE.Vector2(1 / SIM_SIZE, 1 / SIM_SIZE) },
      /* The single legibility knob, picked by sweeping it against the
         headline rather than by feel. The name is the reason the page
         exists, so displacement stays in "seen through glass" territory:
         0.12 reads unmistakably as water with NIVAS and the role line
         both fully readable, 0.18 already bends letterforms and starts
         breaking up "RESEARCHER", and 0.42 mangles the name outright.
         Raise it only against a screenshot of the type. */
      uRefract: { value: 0.12 },
    },
  });

  /* Each pass gets its own scene: swapping one mesh's material between
     passes forces a shader recompile check every frame. */
  simMesh = new THREE.Scene().add(new THREE.Mesh(quad, simMat));
  compositeMesh = new THREE.Scene().add(new THREE.Mesh(quad, compMat));

  const clear = renderer.getClearColor(new THREE.Color()).clone();
  const clearA = renderer.getClearAlpha();
  renderer.setClearColor(0x000000, 0);
  [simA, simB].forEach((t) => { renderer.setRenderTarget(t); renderer.clear(); });
  renderer.setRenderTarget(null);
  renderer.setClearColor(clear, clearA);

  rippleReady = true;
  return true;
}

/* Pointer is tracked on the window, not the canvas: the canvas sits at
   z-index -1 under every overlay, so it never receives the events itself. */
window.addEventListener('pointermove', (e) => {
  ptr.x = e.clientX / window.innerWidth;
  ptr.y = e.clientY / window.innerHeight;
  if (!ptr.active) { ptr.px = ptr.x; ptr.py = ptr.y; ptr.active = true; }
  /* Energy scales with travel, so a slow drag glides and a fast flick
     actually throws a wake — a fixed amount makes every gesture identical. */
  const dx = (ptr.x - ptr.px) * (window.innerWidth / window.innerHeight);
  const dy = ptr.y - ptr.py;
  ptr.strength = Math.min(0.028 + Math.hypot(dx, dy) * 0.8, 0.12);
}, { passive: true });

window.addEventListener('pointerleave', () => { ptr.active = false; ptr.strength = 0; });

function simPass(strength) {
  simMat.uniforms.uField.value = simA.texture;
  simMat.uniforms.uPointer.value.set(ptr.x, ptr.y);
  simMat.uniforms.uPointerPrev.value.set(ptr.px, ptr.py);
  simMat.uniforms.uStrength.value = strength;

  renderer.setRenderTarget(simB);
  renderer.render(simMesh, quadCam);
  renderer.setRenderTarget(null);

  const t = simA; simA = simB; simB = t;
}

function stepRipple() {
  const now = performance.now();
  /* Clamped before it is banked, so time spent in a background tab is
     discarded rather than queued up as catch-up work. */
  simAccum += Math.min(now - simLast, 250);
  simLast = now;

  let steps = Math.floor(simAccum / SIM_STEP_MS);
  if (steps <= 0) return;
  if (steps > SIM_MAX_STEPS) { steps = SIM_MAX_STEPS; simAccum = 0; }
  else simAccum -= steps * SIM_STEP_MS;

  for (let i = 0; i < steps; i++) {
    /* The wake is stamped on the first sub-step only. The segment spans the
       pointer's whole travel since the last step that consumed it, so the
       stroke stays continuous however the steps fall against the frames. */
    simPass(i === 0 && ptr.active ? ptr.strength : 0);
    if (i > 0) continue;
    ptr.px = ptr.x;
    ptr.py = ptr.y;
    /* Decay rather than zero: holding the pointer still would otherwise
       keep pumping the same spot forever. */
    ptr.strength *= 0.72;
  }
}

function renderFrame() {
  if (!rippleReady) {
    renderer.render(scene, camera);
    return;
  }
  stepRipple();
  renderer.setRenderTarget(sceneRT);
  renderer.clear();
  renderer.render(scene, camera);
  renderer.setRenderTarget(null);
  compMat.uniforms.uField.value = simA.texture;
  renderer.render(compositeMesh, quadCam);
}

/* =============================================================
   4. TYPE

   Fills and outlines both come from the same font.generateShapes()
   call, so a solid line and an outlined line share identical
   metrics and stack on one baseline grid with no drift.

   Outlines are real letter contours, not wireframe triangulation
   of an extruded mesh — wireframe TextGeometry shows every internal
   triangle and reads as noise rather than as outlined type.
   ============================================================= */

const GLYPH_SIZE = 100; // authoring unit only; fitLockup() sets real size

/* Fat-line materials size their strokes in screen space, so their pixel
   resolution has to be kept in sync with the canvas. */
const lineMaterials = [];

function syncLineResolution() {
  lineMaterials.forEach((m) => m.resolution.set(window.innerWidth, window.innerHeight));
}

function shapeLoops(shapes, divisions) {
  const loops = [];
  shapes.forEach((shape) => {
    loops.push(shape.getPoints(divisions));
    (shape.holes || []).forEach((hole) => loops.push(hole.getPoints(divisions)));
  });
  return loops;
}

/* Both makers return the SAME shape of record: an object plus the bounds it
   occupies, already centred on X with its baseline at y=0. Callers therefore
   never need to know whether a line is filled or outlined — which is what
   lets a solid line and an outlined line share one baseline grid exactly. */

function makeOutlineText(font, text, size, color, weight) {
  const loops = shapeLoops(font.generateShapes(text, size), 8);

  let minX = Infinity, maxX = -Infinity, minY = Infinity, maxY = -Infinity;
  loops.forEach((loop) => loop.forEach((pt) => {
    if (pt.x < minX) minX = pt.x;
    if (pt.x > maxX) maxX = pt.x;
    if (pt.y < minY) minY = pt.y;
    if (pt.y > maxY) maxY = pt.y;
  }));
  const cx = (minX + maxX) / 2;

  /* Centre the raw points before handing them over: LineSegmentsGeometry is
     an InstancedBufferGeometry with interleaved start/end attributes, so
     BufferGeometry.translate() has no `position` attribute to act on. */
  const pts = [];
  loops.forEach((loop) => {
    for (let i = 0; i < loop.length; i++) {
      const a = loop[i];
      const b = loop[(i + 1) % loop.length];
      pts.push(a.x - cx, a.y, 0, b.x - cx, b.y, 0);
    }
  });

  const geo = new THREE.LineSegmentsGeometry();
  geo.setPositions(pts);

  const mat = new THREE.LineMaterial({
    color,
    linewidth: weight || 2,
    transparent: true,
    opacity: 1,
    dashed: false,
  });
  mat.resolution.set(window.innerWidth, window.innerHeight);
  lineMaterials.push(mat);

  const obj = new THREE.LineSegments2(geo, mat);
  obj.frustumCulled = false;

  return { obj, mat, width: maxX - minX, minY, maxY };
}

function solidMaterial(color) {
  return new THREE.MeshBasicMaterial({
    color,
    transparent: true,
    opacity: 1,
    side: THREE.DoubleSide,
    fog: false,
  });
}

function makeSolidText(font, text, size, color) {
  const geo = new THREE.ShapeGeometry(font.generateShapes(text, size), 8);
  geo.computeBoundingBox();
  const bb = geo.boundingBox;
  geo.translate(-(bb.min.x + bb.max.x) / 2, 0, 0);

  const mat = solidMaterial(color);
  return {
    obj: new THREE.Mesh(geo, mat),
    mat,
    width: bb.max.x - bb.min.x,
    minY: bb.min.y,
    maxY: bb.max.y,
  };
}

/* Letter-spaced variant. generateShapes() sets a whole string at the font's
   own advances, which is right for display lines but leaves small all-caps
   subordinate lines looking cramped and shouty next to the name. Tracking
   them out is the standard fix, and it needs per-glyph placement: each
   character is set individually and the pen advanced by the glyph's own
   `ha` (in font units, hence the /resolution) plus the extra track.
   All the glyphs share ONE material so opacity stays a single write. */
function makeTrackedText(font, text, size, color, tracking) {
  const group = new THREE.Group();
  const mat = solidMaterial(color);
  const unit = size / font.data.resolution;
  const track = tracking * size;

  let pen = 0;
  let minX = Infinity, maxX = -Infinity, minY = Infinity, maxY = -Infinity;

  [...text].forEach((ch) => {
    const glyph = font.data.glyphs[ch];
    if (!glyph) return;
    if (ch.trim()) {
      const shapes = font.generateShapes(ch, size);
      if (shapes.length) {
        const geo = new THREE.ShapeGeometry(shapes, 8);
        geo.computeBoundingBox();
        const bb = geo.boundingBox;
        const mesh = new THREE.Mesh(geo, mat);
        mesh.position.x = pen;
        group.add(mesh);
        minX = Math.min(minX, pen + bb.min.x);
        maxX = Math.max(maxX, pen + bb.max.x);
        minY = Math.min(minY, bb.min.y);
        maxY = Math.max(maxY, bb.max.y);
      }
    }
    pen += glyph.ha * unit + track;
  });

  const cx = (minX + maxX) / 2;
  group.children.forEach((c) => { c.position.x -= cx; });

  return { obj: group, mat, width: maxX - minX, minY, maxY };
}

function makeLine(font, line, size) {
  const color = line.color || 0xffffff;
  if (line.outline) return makeOutlineText(font, line.text, size, color, line.weight);
  if (line.tracking) return makeTrackedText(font, line.text, size, color, line.tracking);
  return makeSolidText(font, line.text, size, color);
}

/* Lines sit on an explicit baseline grid and are centred on X individually;
   the block as a whole is then optically centred on Y. Centring each line on
   its own bounding box instead would let a line without descenders drift
   against one that has them.

   Baselines advance by an authored `gap` (in GLYPH_SIZE units) rather than
   by a uniform multiple of each line's own size, because a lockup mixing a
   display line with small subordinate lines needs the space set against the
   BLOCK, not against whichever line happens to follow. */
function makeLockup(font, lines, opts) {
  const group = new THREE.Group();
  const mats = [];

  let blockTop = -Infinity;
  let blockBottom = Infinity;
  let blockWidth = 0;
  let baseline = 0;

  lines.forEach((line, i) => {
    if (i > 0) baseline -= GLYPH_SIZE * (line.gap !== undefined ? line.gap : (opts.leading || 1.24));
    const built = makeLine(font, line, GLYPH_SIZE * (line.scale || 1));
    built.obj.position.y = baseline;
    built.obj.renderOrder = 2;
    group.add(built.obj);
    mats.push(built.mat);

    blockTop = Math.max(blockTop, baseline + built.maxY);
    blockBottom = Math.min(blockBottom, baseline + built.minY);
    blockWidth = Math.max(blockWidth, built.width);
  });

  const cy = (blockTop + blockBottom) / 2;
  group.children.forEach((c) => { c.position.y -= cy; });

  return {
    group,
    mats,
    naturalW: blockWidth,
    naturalH: blockTop - blockBottom,
    wFrac: opts.wFrac,
    hFrac: opts.hFrac,
    introScale: 1,
    introAlpha: 1,
  };
}

function makeOrbitRing(font, phrase, color, repeat) {
  const group = new THREE.Group();
  const mats = [];
  const holders = [];
  const chars = [...phrase.repeat(repeat || 3)];
  let glyphH = 1;

  chars.forEach((ch, i) => {
    /* Angle measured CLOCKWISE from the top. Spaces still consume a slot so
       the phrase keeps its rhythm, but produce no geometry. */
    const theta = (i / chars.length) * Math.PI * 2;
    if (ch === ' ') return;

    const built = makeOutlineText(font, ch, GLYPH_SIZE, color, 1.4);
    built.obj.position.y = -(built.minY + built.maxY) / 2;
    built.obj.renderOrder = 1;
    glyphH = Math.max(glyphH, built.maxY - built.minY);

    const holder = new THREE.Group();
    holder.userData.theta = theta;
    holder.add(built.obj);
    group.add(holder);
    holders.push(holder);
    mats.push(built.mat);
  });

  return { group, mats, holders, glyphH };
}

/* Visible frustum size at FIT_DIST — the single source of truth for how
   large anything gets drawn. Recomputed on resize, which is what keeps the
   composition identical across viewports instead of overflowing on narrow
   ones and shrinking to nothing on wide ones. */
function frustumAtFitDist() {
  const h = 2 * Math.tan(THREE.MathUtils.degToRad(camera.fov / 2)) * FIT_DIST;
  return { w: h * camera.aspect, h };
}

function fitLockup(l) {
  const f = frustumAtFitDist();
  const s = Math.min((f.w * l.wFrac) / l.naturalW, (f.h * l.hFrac) / l.naturalH);
  l.group.scale.setScalar(s * l.introScale);
}

/* The ring is an ELLIPSE derived from the HEADLINE it encircles, not a
   circle sized off the viewport. Two reasons:

   - A circle big enough to clear a wide headline's half-width is taller than
     the viewport, so its top and bottom fall off screen and all that is left
     is a few near-vertical letters down each edge — which reads as debris
     rather than as an orbit.
   - Sizing both axes off the measured lockup means the ring hugs its own
     headline and clears it at every viewport, with no per-breakpoint tuning.

   Glyph placement is therefore recomputed here rather than baked in at build
   time: positions follow the ellipse, and each glyph is rotated to its
   TANGENT — atan2(-ry*sin, rx*cos), which degenerates to the circle's -theta
   when rx == ry. Holders are scaled uniformly so an ellipse never squashes
   the lettering itself. */
function fitRing(r) {
  const f = frustumAtFitDist();
  const l = r.phase.lockup;
  const s = l.group.scale.x;
  const halfW = (l.naturalW * s) / 2;
  const halfH = (l.naturalH * s) / 2;

  /* Clear the lockup's bounding-box CORNER, not just its half-width. Sizing
     rx off the half-width alone only guarantees clearance at y=0, and the
     widest line is rarely the middle one — so the ellipse had already
     narrowed by the time it reached it and clipped the type. Scaling both
     radii by sqrt(2) puts that corner exactly on the ellipse; `clearance` is
     then the margin beyond it. ry is floored so a wide, short lockup still
     gets a ring rather than a flat band. */
  const k = Math.SQRT2 * r.clearance;
  r.rx = Math.min(halfW * k, f.w * 0.46);
  r.ry = clamp(halfH * k, f.h * 0.26, f.h * 0.44);
  r.glyphScale = (f.h * r.glyphFrac) / r.glyphH;
  layoutRing(r, r.offset || 0);
}

/* Spin is applied by advancing each glyph ALONG the path, not by rotating
   the group. Rotating an ellipse about Z sweeps its wide axis around, so
   glyphs that fitRing() placed safely outside the headline swing straight
   across it — the clearance only holds for a circle. Walking theta keeps the
   ellipse itself fixed, which is also what "text orbiting a path" should
   physically look like. */
function layoutRing(r, offset) {
  r.offset = offset;
  r.holders.forEach((h) => {
    const t = h.userData.theta + offset;
    h.position.set(Math.sin(t) * r.rx, Math.cos(t) * r.ry, 0);
    h.rotation.z = Math.atan2(-r.ry * Math.sin(t), r.rx * Math.cos(t));
    h.scale.setScalar(r.glyphScale);
  });
}

const lockups = [];
const rings = [];
let typeReady = false;

/* Sizing note: these fractions are deliberately well under half the frustum.
   Type sized to fill the frame at its FRAMED moment has nowhere left to go
   and forces the reader's eye to travel the full width of the screen — it
   reads as a poster, not as a sentence. Sized around 44-52% instead, each
   layer is comfortable to read when the camera settles on it, and the
   fly-through past it (~2.2x) is what supplies the scale, not the framing. */
const LAYERS = {
  name: {
    lines: [
      { text: 'NIVAS' },
      { text: 'CYBER SECURITY RESEARCHER', scale: 0.19, gap: 0.62, tracking: 0.16, color: 0xc8c8c8 },
      { text: 'BUG HUNTER / CTF PLAYER', scale: 0.19, gap: 0.38, tracking: 0.16, color: 0x8f8f8f },
    ],
    fit: { wFrac: 0.5, hFrac: 0.44 },
  },
  role: {
    lines: [
      { text: 'FOCUSED ON' },
      { text: 'CLOUD SECURITY', outline: true, weight: 2 },
      { text: '& RED TEAMING' },
    ],
    fit: { wFrac: 0.44, hFrac: 0.4, leading: 1.26 },
  },
  branch: {
    lines: [
      { text: 'EVERY ROOT KEPT,' },
      { text: 'EVERY DEAD END', outline: true, weight: 1.8 },
      { text: 'LEFT ON THE TREE' },
    ],
    fit: { wFrac: 0.5, hFrac: 0.4, leading: 1.28 },
    ring: { phrase: 'NIVAS / ', repeat: 5, glyphFrac: 0.036, clearance: 1.08, spin: 2.4 },
  },
  stats: {
    lines: [
      { text: '10+ REPORTS ON BUGCROWD' },
      { text: '60+ ON PRIVATE PROGRAMS', outline: true, weight: 1.8 },
      { text: '$1000+ IN BOUNTIES EARNED' },
    ],
    fit: { wFrac: 0.52, hFrac: 0.4, leading: 1.3 },
  },
  manifesto: {
    lines: [
      { text: "I'D RATHER SHOW" },
      { text: 'REAL FINDINGS', outline: true, weight: 2 },
      { text: 'THAN IMAGINED ONES.' },
    ],
    fit: { wFrac: 0.48, hFrac: 0.4, leading: 1.3 },
    ring: { phrase: 'STILL LEARNING / ', repeat: 3, glyphFrac: 0.034, clearance: 1.08, spin: -2.0 },
  },
};

function buildType(font) {
  TEXT_PHASES.forEach((ph) => {
    const spec = LAYERS[ph.id];
    const lockup = makeLockup(font, spec.lines, spec.fit);
    lockup.group.position.set(0, 0, ph.stopZ);
    worldGroup.add(lockup.group);
    lockups.push(lockup);

    ph.lockup = lockup;
    ph.mats = [...lockup.mats];

    if (spec.ring) {
      const ring = makeOrbitRing(font, spec.ring.phrase, 0x6e6e6e, spec.ring.repeat);
      Object.assign(ring, spec.ring, { phase: ph });
      ring.group.position.set(0, 0, ph.stopZ - 60);
      worldGroup.add(ring.group);
      rings.push(ring);
      ph.mats.push(...ring.mats);
    }
  });

  lockups.forEach(fitLockup);
  rings.forEach(fitRing);

  /* Entrance keyframing: the name is already correctly framed at progress 0,
     so this is a settle, not a reveal — it scales up the last 12% and fades
     in over ~1.1s, then the scroll takes over. */
  const nameLockup = SEQUENCE[0].lockup;
  if (!prefersReduced && nameLockup) {
    nameLockup.introScale = 0.88;
    nameLockup.introAlpha = 0;
    gsap.to(nameLockup, {
      introScale: 1,
      introAlpha: 1,
      duration: 1.15,
      ease: 'power3.out',
      onUpdate: () => fitLockup(nameLockup),
    });
  }

  typeReady = true;
}

const sceneReady = initScene();

if (sceneReady) initRipple();

if (sceneReady) {
  new THREE.FontLoader().load(
    'https://cdn.jsdelivr.net/npm/three@0.128.0/examples/fonts/helvetiker_bold.typeface.json',
    buildType
  );
}

/* =============================================================
   5. HTML CHROME + OVERLAYS
   ============================================================= */

HTML_PHASES.forEach((ph) => { ph.node = document.getElementById(ph.el); });

const sectionIndicatorLabel = document.getElementById('sectionIndicatorLabel');
const scrollCue = document.getElementById('scrollCue');
const progressFill = document.getElementById('progressFill');
const progressReadout = document.getElementById('progressReadout');

/* =============================================================
   5b. NAV RAIL — view tabs and the profile button
   ============================================================= */

/* ---- section tabs ----
   Each tab resolves its data-beat against the SEQUENCE. Resolving is the
   ONLY switch: a tab whose beat does not exist yet goes pending, and adding
   that beat to the SEQUENCE later is all it takes to make the tab live. */
const tabsInner = document.querySelector('.nav-tabs-inner');
const tabGlide = document.getElementById('navTabGlide');

/* A view name maps to a page element by convention, so a view exists as soon
   as its <main class="page" id="page…"> does. The tab rail is no longer the
   registry of views — the About view is reached from the profile button and
   has no tab at all — so resolution lives here, where every entry point can
   share it. */
function pageFor(view) {
  return document.getElementById('page' + view.charAt(0).toUpperCase() + view.slice(1));
}

/* One place decides whether a control is live or pending, so a tab, the
   profile button and any data-goto in a page all report an unbuilt view the
   same way. */
function bindViewControl(el, view) {
  if (!pageFor(view)) {
    el.classList.add('is-pending');
    el.disabled = true;
    el.title = 'Not built yet';
    return false;
  }
  el.addEventListener('click', () => setView(view));
  return true;
}

const NAV_TABS = Array.from(document.querySelectorAll('.nav-tab')).map((el) => {
  const view = el.dataset.view;
  bindViewControl(el, view);
  return { el, view, node: pageFor(view) };
});

let activeTab = null;

/* Measured off offsetLeft/offsetWidth rather than getBoundingClientRect:
   the inner track is deliberately unbordered and unpadded, so these are
   already the exact numbers the glide's transform needs, and they are not
   affected by the pill's own backdrop blur or by page scale. */
function moveGlide(animate) {
  if (!activeTab) {
    gsap.to(tabGlide, { opacity: 0, duration: 0.2, overwrite: true });
    return;
  }
  const el = activeTab.el;
  gsap.to(tabGlide, {
    x: el.offsetLeft,
    width: el.offsetWidth,
    opacity: 1,
    duration: animate && !prefersReduced ? 0.42 : 0,
    ease: 'power3.out',
    overwrite: true,
  });
}

function setActiveTab(tab, animate) {
  activeTab = tab;
  NAV_TABS.forEach((t) => {
    const on = t === tab;
    t.el.classList.toggle('is-active', on);
    if (on) t.el.setAttribute('aria-current', 'true');
    else t.el.removeAttribute('aria-current');
  });
  moveGlide(animate);
}

/* =============================================================
   5c. VIEW ROUTER

   'landing' is the WebGL flight; every other view is a full-screen page
   from index.html. Pages scroll natively, so the virtual-scroll engine is
   suspended whenever one is open — otherwise the wheel handler's
   preventDefault would swallow the scroll and the page could not move.
   ============================================================= */

/* Eased in the frame loop; multiplied into every 3D headline's alpha so the
   flight's type is absent while a page is open. Declared alongside the
   router because the router's state is what drives it. */
let typeFade = 1;
let lastFadeT = performance.now();
let currentView = 'landing';
const landingChrome = [
  document.querySelector('.hud-bottom'),
  document.getElementById('scrollCue'),
];
const navProfile = document.getElementById('navProfile');

function setView(view) {
  if (view === currentView) return;
  /* Resolved off the page elements, not the tab rail: a view with no tab
     still has to open, close and fade like any other. */
  const prevView = currentView;
  const prevNode = prevView === 'landing' ? null : pageFor(prevView);
  const nextNode = view === 'landing' ? null : pageFor(view);
  currentView = view;

  if (prevNode) {
    /* hidden only after the fade, or the page vanishes instantly and the
       transition never runs. */
    prevNode.classList.remove('is-open');
    setTimeout(() => { if (currentView !== prevView) prevNode.hidden = true; }, 320);
  }

  if (nextNode) {
    nextNode.hidden = false;
    nextNode.scrollTop = 0;
    /* Two frames: the browser has to lay the element out at opacity 0
       before the class change can be seen as a transition rather than as
       the element simply appearing. */
    requestAnimationFrame(() => requestAnimationFrame(() => {
      if (currentView === view) nextNode.classList.add('is-open');
    }));
  }

  /* The rail lives outside the pages and keeps rendering over them, and its
     glass is a translucent WHITE fill — invisible against a white page. The
     class lets the rail restyle itself without each page having to know the
     rail exists. */
  document.body.classList.toggle('light-view', view !== 'landing');

  const onLanding = view === 'landing';
  landingChrome.forEach((el) => {
    if (!el) return;
    el.style.opacity = onLanding ? '' : '0';
    el.style.pointerEvents = onLanding ? '' : 'none';
  });

  setActiveTab(NAV_TABS.find((t) => t.view === view && t.node) || null, true);
  /* About has no tab, so the rail would show nothing lit while its page is
     open. The profile button carries the active state for its own view. */
  navProfile.classList.toggle('is-active', view === 'about');
  cancelNavFlight();
}

document.getElementById('navBrand').addEventListener('click', () => setView('landing'));

/* =============================================================
   5d. CARD TILT — cards lean toward the cursor
   ============================================================= */

const TILT_MAX = 7;   // degrees; past ~9 the type starts to look distorted
const TILT_LIFT = 26; // px toward the viewer

/* Delegated on each page rather than bound per card: the pages hold 16
   cards between them and will hold more, and one listener per page means
   nothing to rebind when markup is added. */
function bindTilt(page) {
  let active = null;
  let frame = 0;

  const apply = (card, e) => {
    const r = card.getBoundingClientRect();
    /* -0.5..0.5 from the card's own centre. Reading the rect per move keeps
       it correct while the page scrolls under the pointer. */
    const px = (e.clientX - r.left) / r.width - 0.5;
    const py = (e.clientY - r.top) / r.height - 0.5;
    /* rotateX is driven by the VERTICAL offset and negated: pushing the
       cursor down should tip the far edge away, and the unnegated version
       tilts the card the wrong way round. */
    card.style.setProperty('--ry', (px * TILT_MAX * 2).toFixed(2) + 'deg');
    card.style.setProperty('--rx', (-py * TILT_MAX * 2).toFixed(2) + 'deg');
    card.style.setProperty('--tz', TILT_LIFT + 'px');
    card.style.setProperty('--lx', ((px + 0.5) * 100).toFixed(1) + '%');
    card.style.setProperty('--ly', ((py + 0.5) * 100).toFixed(1) + '%');
  };

  const clear = (card) => {
    card.classList.remove('is-tilting');
    ['--rx', '--ry', '--tz', '--lx', '--ly'].forEach((v) => card.style.removeProperty(v));
  };

  page.addEventListener('pointermove', (e) => {
    const card = e.target.closest('.bento-card, .project-card');
    if (card !== active) {
      if (active) clear(active);
      active = card;
      if (card) card.classList.add('is-tilting');
    }
    if (!card) return;
    /* One write per frame. pointermove can fire well above the refresh
       rate, and every extra write is a layout the browser throws away. */
    if (frame) return;
    frame = requestAnimationFrame(() => { frame = 0; if (active) apply(active, e); });
  });

  /* pointerleave on the page, not the card: leaving via the gap between two
     cards fires no card-level leave event, so a card could stay tilted. */
  page.addEventListener('pointerleave', () => { if (active) { clear(active); active = null; } });
}

/* Every page, not just the tabbed ones — a view reached from the profile
   button holds the same cards as one reached from the rail. */
if (!prefersReduced) {
  document.querySelectorAll('.page').forEach(bindTilt);
}

/* Any control anywhere can route to a view by carrying data-goto, through the
   same resolver the rail uses — so a view is offered or marked pending
   consistently wherever it appears. The profile button is one of these, and
   the explore row at the end of the flight gets it for free. */
document.querySelectorAll('[data-goto]').forEach((el) => {
  bindViewControl(el, el.dataset.goto);
});

/* Esc is the expected way out of a full-screen view. */
window.addEventListener('keydown', (e) => {
  if (e.key === 'Escape' && currentView !== 'landing') setView('landing');
});

/* Tab state follows the router, not scroll progress — the tabs are views
   now, not positions in the flight — so setView drives it directly and the
   frame loop no longer touches it. On the landing view no tab is active,
   which is what the glide's zero-opacity state is for. */
setActiveTab(null, false);
/* Tab widths change when the webfont swaps in, which would leave the glide
   sized to the fallback's metrics for the rest of the session. */
if (document.fonts && document.fonts.ready) {
  document.fonts.ready.then(() => moveGlide(false));
}

/* Contact lives in the flight, not on a page, so anything pointing at it has
   to leave the open page first — flying the camera underneath a full-screen
   overlay would look like the click did nothing. */
function goToContact() {
  const contact = SEQUENCE.find((ph) => ph.id === 'contact');
  if (!contact) return;
  setView('landing');
  flyTo(beatAnchor(contact));
}

document.querySelectorAll('[data-goto-contact]').forEach((el) => {
  el.addEventListener('click', goToContact);
});

/* =============================================================
   6. BRANCH INTERNALS
   ============================================================= */

gsap.set('#trunk', { scaleY: 0, transformOrigin: 'top' });

const branchRows = gsap.utils.toArray('.branch-row');
const milestoneEls = gsap.utils.toArray('[data-milestone]');
const nodeEls = gsap.utils.toArray('[data-node]');
const prunedEls = gsap.utils.toArray('[data-pruned]');

/* Each card swings in from its OWN side of the trunk, hinged on the edge
   nearest the trunk — so the pair reads as two halves opening around the
   spine rather than as two unrelated slides. `transformPerspective` is set
   per element rather than as CSS `perspective` on an ancestor, because the
   cards are grandchildren of the list and a single ancestor perspective
   would not reach them without preserve-3d on every level between. */
const CARD_SWING = 42;
let CARD_SHIFT = 120;

function cardDirection(i) {
  return branchRows[i] && branchRows[i].classList.contains('right') ? 1 : -1;
}

milestoneEls.forEach((el, i) => {
  gsap.set(el, {
    transformPerspective: 1100,
    transformOrigin: cardDirection(i) === 1 ? '0% 50%' : '100% 50%',
  });
});
gsap.set(nodeEls, { scale: 0 });
gsap.set(prunedEls, { autoAlpha: 0 });

const cardEase = gsap.parseEase('power3.out');
const nodeEase = gsap.parseEase('back.out(2)');

/* ---- Camera rail over the card stack ----
   The 3D scene's camera cannot frame these cards — they are HTML, not
   geometry — so the rig itself is flown instead: it pans so the focused
   card lands at centre, leans toward that card's side of the trunk, banks
   while travelling, and pushes in on arrival. Cards away from focus dim and
   fall back in Z, which is what makes one card at a time read as "in shot". */
const branchStage = document.getElementById('branchStage');
const FOCUS_START = 0.07;
const FOCUS_SPAN = 0.86;

/* Camera dolly. The zoom belongs to the RIG, not to the cards: pushing the
   whole scene toward the viewer enlarges everything in frame together, which
   is what a camera moving closer actually does. Scaling the focused card on
   its own just made one card bigger than its siblings — the frame never
   moved, so nothing read as approach. Positive Z is toward the viewer, and
   the frame's `perspective: 1500px` turns it into real magnification. */
let DOLLY_IN = 380;    // settled on a card — pushed in
let DOLLY_BACK = -160; // between cards — pulled back for the travel
/* How much the camera tracks sideways onto the focused card. Full tracking
   would centre it and lose the alternating left/right composition; none at
   all lets the outer edge clip once the dolly magnifies the rig past the
   frame width. */
let FOLLOW_X = 0.72;

/* Every number above frames a ~1000px stage. A phone frame is barely a third
   of that, and the rig's own edge mask starts 7% in — so an unscaled 380px
   dolly (≈34% magnification under the frame's perspective) plus a 120px
   lateral shift drove card copy straight into the fade, which stops reading
   as "out of shot" and starts reading as clipped words mid-sentence. The rig
   is therefore framed against the viewport rather than against a fixed idea
   of one. Matches the CSS breakpoint that restacks the rows onto one rail. */
const BRANCH_WIDE = 760;

/* Shared by the profile beat's entrance, which is framed the same way and
   overflows a phone for the same reason. */
let BEAT_SCALE = 1;

function tuneBranchRig() {
  const s = clamp(window.innerWidth / BRANCH_WIDE, 0.34, 1);
  BEAT_SCALE = s;
  CARD_SHIFT = 120 * s;
  DOLLY_IN = 380 * s;
  DOLLY_BACK = -160 * s;
  /* Below the breakpoint the rows are already a single column beside the
     trunk — there is no alternating composition left for the sideways track
     to preserve, and tracking only costs frame width the cards need. */
  FOLLOW_X = window.innerWidth <= BRANCH_WIDE ? 0.2 : 0.72;
}
tuneBranchRig();

let cardCenters = null;

/* Measured lazily and re-measured on resize: card sizes depend on how the
   copy wraps, which is not known until the beat has actually been laid out. */
function measureCards() {
  if (!branchStage.offsetHeight) return null;
  const midY = branchStage.offsetHeight / 2;
  const midX = branchStage.offsetWidth / 2;
  cardCenters = milestoneEls.map((el) => ({
    y: el.offsetTop + el.offsetHeight / 2 - midY,
    x: el.offsetLeft + el.offsetWidth / 2 - midX,
  }));
  return cardCenters;
}

/* Hold on a card, travel, hold on the next — a constant glide would never
   let any single card settle long enough to read. */
function dwellEase(f) {
  const t = clamp((f - 0.2) / 0.6, 0, 1);
  return t * t * (3 - 2 * t);
}

function lerp(a, b, t) {
  return a + (b - a) * t;
}

/* Driven continuously from scroll position rather than fired once on a
   threshold, so scrubbing backwards rewinds the whole move instead of
   leaving every card stuck on screen. */
function updateBranchInternals(localT) {
  const n = milestoneEls.length;
  if (!n) return;

  const focus = clamp((localT - FOCUS_START) / FOCUS_SPAN, 0, 1) * (n - 1);
  const i0 = Math.floor(focus);
  const i1 = Math.min(i0 + 1, n - 1);
  const travel = dwellEase(focus - i0);

  gsap.set('#trunk', { scaleY: clamp(localT / 0.78, 0, 1) });

  milestoneEls.forEach((el, i) => {
    /* Cards swing in early and quickly — all five are settled by roughly a
       third of the beat. Holding each one's reveal until the camera reached
       it left the half of the frame ahead of the camera completely empty,
       which broke the illusion of flying down a continuous tree. The reveal
       builds the tree; FOCUS, below, is what picks a card out of it. */
    const raw = clamp((localT - i * 0.055) / 0.24, 0, 1);
    const e = cardEase(raw);
    const swing = 1 - e;
    const near = clamp(1 - Math.abs(focus - i), 0, 1);
    const dir = cardDirection(i);

    /* Cards are NOT scaled by focus — the rig's dolly supplies all the size
       change, so every card stays the same size as its siblings and only the
       camera moves. Focus is carried by brightness alone. Transform here is
       purely the entrance swing. */
    gsap.set(el, {
      opacity: e * (0.4 + 0.6 * near),
      x: dir * CARD_SHIFT * swing,
      z: -300 * swing,
      rotationY: -dir * CARD_SWING * swing,
    });
    gsap.set(nodeEls[i], { scale: nodeEase(raw) });
    gsap.set(prunedEls[i], { autoAlpha: e * (0.4 + 0.6 * near) });
  });

  const centers = cardCenters || measureCards();
  if (!centers) return;

  const y = lerp(centers[i0].y, centers[i1].y, travel);
  const x = lerp(centers[i0].x, centers[i1].x, travel);
  const dir = lerp(cardDirection(i0), cardDirection(i1), travel);
  /* Bank peaks mid-travel and returns to level on arrival, so the camera
     pulls back and tilts as it swings, then settles and pushes in. */
  const bank = Math.sin(travel * Math.PI);
  const dolly = DOLLY_IN * (1 - bank) + DOLLY_BACK * bank;

  branchStage.style.transform =
    `translate3d(${-x * FOLLOW_X}px, ${-y}px, ${dolly}px)` +
    ` rotateX(${bank * 4}deg) rotateY(${dir * 5}deg)`;
}

const timelinePhase = SEQUENCE.find((ph) => ph.id === 'timeline');
const heroPhase = SEQUENCE.find((ph) => ph.id === 'hero');

/* ---- Profile beat: photo and copy fly in from opposite sides ----
   Same hinge idea as the timeline cards — each half rotates about its inner
   edge, so the pair reads as opening outward from the centre rather than as
   two separate slides. */
const profilePhoto = document.getElementById('profilePhoto');
const profileCopy = document.querySelector('.profile-copy');

gsap.set(profilePhoto, { transformOrigin: '100% 50%' });
gsap.set(profileCopy, { transformOrigin: '0% 50%' });

const profileEase = gsap.parseEase('power3.out');

function updateProfileBeat(localT) {
  const photoE = profileEase(clamp(localT / 0.64, 0, 1));
  const copyE = profileEase(clamp((localT - 0.15) / 0.64, 0, 1));

  /* Entrance offsets are scaled with the frame for the same reason the rig's
     are: an unscaled 90px slide is a quarter of a phone's width, so the half
     that has not landed yet sits outside the viewport instead of just off
     its mark. */
  gsap.set(profilePhoto, {
    opacity: photoE,
    x: -90 * BEAT_SCALE * (1 - photoE),
    z: -180 * (1 - photoE),
    rotationY: 26 * (1 - photoE),
  });
  gsap.set(profileCopy, {
    opacity: copyE,
    x: 80 * BEAT_SCALE * (1 - copyE),
    z: -140 * (1 - copyE),
    rotationY: -20 * (1 - copyE),
  });
}

/* =============================================================
   7. FRAME LOOP
   ============================================================= */

/* Split from tick() so the whole scene can be driven to an exact progress
   value — needed to inspect a frame, and to render correctly on the first
   paint before any scroll input has arrived. */
function update(p) {
  /* Fades out EVERYTHING belonging to the flight — 3D headlines and the
     HTML beat overlays alike — while a tab page is open. Computed here
     rather than inside the sceneReady block because the beat overlays are
     plain DOM and must be gated even if WebGL never initialised. The beats
     were the "Where to find me." ghost showing through the dashboard: they
     are fixed overlays whose opacity is driven by scroll progress, so
     whatever the flight was last parked on kept rendering underneath. */
  /* Time-based, not per-frame. A fixed per-frame lerp makes the fade's
     duration a function of the display's refresh rate — the same mistake
     the ripple damping had — and on a slow frame rate the overlays sat at a
     few percent opacity long after the page had opened. The tail is snapped
     because an exponential only ever approaches its target, and a fraction
     of a percent is invisible but still composited every frame. */
  const fadeNow = performance.now();
  const fadeDt = Math.min(fadeNow - lastFadeT, 250) / 1000;
  lastFadeT = fadeNow;
  const fadeTarget = pageIsOpen() ? 0 : 1;
  typeFade += (fadeTarget - typeFade) * (1 - Math.exp(-fadeDt / 0.13));
  if (Math.abs(fadeTarget - typeFade) < 0.004) typeFade = fadeTarget;

  if (sceneReady) {
    const camZ = cameraZ(p);
    camera.position.z = camZ;
    /* Lateral weave, both terms sin-based so they are exactly 0 at p=0 —
       the name must sit dead centre on the axis when the page opens. No
       roll: rolling the camera tilts headlines off horizontal. */
    if (!prefersReduced) {
      camera.position.x = Math.sin(p * Math.PI * 3.1) * 34;
      camera.position.y = Math.sin(p * Math.PI * 2.3) * 20;
    }
    starField.rotation.y = p * 0.3;
    rings.forEach((r) => layoutRing(r, p * r.spin));

    if (typeReady) {
      TEXT_PHASES.forEach((ph) => {
        const op = zoneOpacity(p, ph.textWin) * distanceFade(Math.abs(camZ - ph.stopZ)) * typeFade;
        const alpha = op * ph.lockup.introAlpha;
        ph.mats.forEach((m) => {
          m.opacity = alpha;
          m.visible = alpha > 0.004;
        });
      });
    }

    updateRepel();
    renderFrame();
  }

  let activeLabel = SEQUENCE[0].label;
  SEQUENCE.forEach((ph) => {
    /* Last phase whose start we have passed. Testing `p < ph.p1` as well
       looks tidier but leaves the final beat unmatched at exactly p=1 — its
       p1 IS 1 — so bottoming out the scroll reset the indicator to the first
       label. Phases are contiguous and ordered, so the start test alone is
       both sufficient and correct at the boundary. */
    if (p >= ph.p0) activeLabel = ph.label;
    if (ph.kind !== 'html' || !ph.node) return;
    const op = zoneOpacity(p, ph.htmlWin) * typeFade;
    ph.node.style.opacity = op;
    ph.node.style.pointerEvents = op > 0.5 ? 'auto' : 'none';
  });
  sectionIndicatorLabel.textContent = activeLabel;

  /* Skipped while a page is open: this runs every frame and would
     immediately overwrite the opacity the router set to hide the cue. */
  if (!pageIsOpen()) scrollCue.style.opacity = clamp(1 - p / 0.035, 0, 1);
  progressFill.style.transform = `scaleX(${p})`;
  progressReadout.textContent = String(Math.round(p * 100)).padStart(3, '0');

  const tw = timelinePhase.htmlWin;
  updateBranchInternals(clamp((p - tw.start) / (tw.end - tw.start), 0, 1));

  const hw = heroPhase.htmlWin;
  updateProfileBeat(clamp((p - hw.start) / (hw.end - hw.start), 0, 1));
}

function tick() {
  /* While a nav flight is running the tween owns currentY outright —
     easing toward targetY as well would fight it for the same value. */
  if (!navFlight) {
    currentY += (targetY - currentY) * EASE;
    if (Math.abs(targetY - currentY) < 0.05) currentY = targetY;
  }
  update(TOTAL > 0 ? clamp(currentY / TOTAL, 0, 1) : 0);
  requestAnimationFrame(tick);
}
requestAnimationFrame(tick);

/* Jump straight to a progress value — used by the scroll engine's Home/End
   and by inspection. */
function seek(p) {
  targetY = currentY = clamp(p, 0, 1) * TOTAL;
  update(clamp(p, 0, 1));
}

/* =============================================================
   8. RESIZE — re-fit type so framing survives any viewport
   ============================================================= */

window.addEventListener('resize', () => {
  /* Card heights change with the copy's wrapping, so the rail has to be
     re-measured before the next frame pans to a stale offset. */
  cardCenters = null;
  /* Crossing the branch breakpoint restacks the rows, which changes what the
     rig has room to move within. */
  tuneBranchRig();
  /* Tab padding and font-size step down at breakpoints, so the glide is
     re-measured too — it is the one element sized in absolute pixels. */
  moveGlide(false);
  if (!sceneReady) return;
  renderer.setSize(window.innerWidth, window.innerHeight);
  camera.aspect = window.innerWidth / window.innerHeight;
  camera.updateProjectionMatrix();
  if (rippleReady) {
    /* Only the scene target follows the viewport. The sim field is
       deliberately fixed-size (see SIM_SIZE) — resizing it would rescale
       wave speed and discard the field mid-flight. */
    const dpr = renderer.getPixelRatio();
    sceneRT.setSize(Math.ceil(window.innerWidth * dpr), Math.ceil(window.innerHeight * dpr));
    simMat.uniforms.uAspect.value = window.innerWidth / window.innerHeight;
  }
  if (repelUniforms) repelUniforms.uRepelAspect.value = window.innerWidth / window.innerHeight;
  syncLineResolution();
  lockups.forEach(fitLockup);
  rings.forEach(fitRing);
});
