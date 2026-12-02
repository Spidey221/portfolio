import * as THREE from 'three';
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js';
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js';

// Arm dimensions (scene units ≈ metres)
const SHOULDER_H = 0.55; // shoulder pivot height above floor
const L1 = 0.75; // upper arm
const L2 = 0.65; // forearm
const R_MIN = 0.38;
const R_MAX = 1.22;
const BLOCK = 0.12; // block edge length; everything below derives from it
const MAX_STACK = 3; // blocks per stack

// Gripper, in the wrist frame: origin at the wrist pivot, +z pointing down towards the
// fingertips (the IK keeps it pointing straight down), x across the jaws, y front-to-back.
const FLANGE_LEN = 0.1;
const FLANGE_Z = 0.06; // flange centre
const PALM = { w: 0.3, d: 0.12, h: 0.05 }; // x, y, z
const PALM_TOP_Z = FLANGE_Z + FLANGE_LEN / 2; // the palm hangs off the flange
const PALM_BOTTOM_Z = PALM_TOP_Z + PALM.h;
const RAIL = { w: 0.27, d: 0.022, h: 0.014 }; // linear rail under the palm
const RAIL_BOTTOM_Z = PALM_BOTTOM_Z + RAIL.h;
// Each finger's carriage wraps the rail from the sides and below, stopping just short of the palm
const CARRIAGE = { w: 0.03, d: 0.04, h: RAIL.h + 0.005 };
const CARRIAGE_TOP_Z = PALM_BOTTOM_Z + 0.001;
const CARRIAGE_BOTTOM_Z = CARRIAGE_TOP_Z + CARRIAGE.h;
const JAW = { t: 0.022, d: 0.11, len: 0.13 }; // thickness (x), depth (y), length (z)
const PAD = { t: 0.006, d: 0.095, len: 0.11 }; // rubber pad on the jaw's inner face
const JAW_TOP_Z = CARRIAGE_BOTTOM_Z; // the jaw hangs from its carriage
const L3 = JAW_TOP_Z + JAW.len; // wrist pivot to fingertip, used by the IK

// The held block sits with the fingertips 10% of its height above its bottom face,
// so the jaws cover ~90% of its sides and the palm and rail stay clear of its top.
const TIP_BELOW_CENTER = BLOCK / 2 - BLOCK * 0.1; // fingertip, measured down from the block centre
const GRIP_CENTER_Z = L3 - TIP_BELOW_CENTER; // where a held block's centre sits in wrist frame

// Finger x = jaw-plate centre. Hold puts the pad's inner face exactly on the block face.
const FINGER_HOLD = BLOCK / 2 + PAD.t + JAW.t / 2;
const FINGER_OPEN = FINGER_HOLD + 0.03; // ~0.03 clearance each side while descending
const FINGER_SHUT = PAD.t + JAW.t / 2 + 0.001; // pads (almost) meet: "nothing to grab"

// Fingertip travel height: a held block clears a full stack with room to spare
const HOVER_Y = Math.max(0.5, MAX_STACK * BLOCK + (BLOCK / 2 - TIP_BELOW_CENTER) + 0.1);
// Neighbouring columns must be far enough apart for the open jaws and the palm to fit
const MIN_GAP = Math.max(FINGER_OPEN + JAW.t / 2, PALM.w / 2) + BLOCK * Math.SQRT1_2 + 0.01;

const COLORS = {
  safety: 0xf2b705,
  graphite: 0x262b2e,
  steel: 0xa9b0b3,
  signal: 0x2d5be3,
  paper: 0xf4f5f2,
};

export function createArm(canvas, { onTelemetry, onLog, reducedMotion = false } = {}) {
  const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, alpha: true });
  renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFSoftShadowMap;
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.05;
  renderer.outputColorSpace = THREE.SRGBColorSpace;

  const scene = new THREE.Scene();
  const pmrem = new THREE.PMREMGenerator(renderer);
  scene.environment = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;

  const camera = new THREE.PerspectiveCamera(30, 1, 0.1, 50);
  camera.position.set(2.3, 1.85, 3.4);
  const lookAt = new THREE.Vector3(0, 0.5, 0);
  camera.lookAt(lookAt);

  // Lights
  scene.add(new THREE.HemisphereLight(0xffffff, 0xb9bdb8, 0.6));
  const sun = new THREE.DirectionalLight(0xffffff, 2.2);
  sun.position.set(-2.5, 4.5, 2.5);
  sun.castShadow = true;
  sun.shadow.mapSize.set(2048, 2048);
  sun.shadow.camera.left = -2.5;
  sun.shadow.camera.right = 2.5;
  sun.shadow.camera.top = 2.5;
  sun.shadow.camera.bottom = -2.5;
  sun.shadow.radius = 4;
  sun.shadow.bias = -0.0004;
  scene.add(sun);

  // Floor: shadows only, so the page (and the name behind it) shows through
  const floor = new THREE.Mesh(new THREE.PlaneGeometry(14, 14), new THREE.ShadowMaterial({ opacity: 0.16 }));
  floor.rotation.x = -Math.PI / 2;
  floor.receiveShadow = true;
  scene.add(floor);

  const grid = new THREE.GridHelper(6, 30, COLORS.graphite, COLORS.graphite);
  grid.material.transparent = true;
  grid.material.opacity = 0.07;
  grid.position.y = 0.001;
  scene.add(grid);

  // Reach envelope ring: shows where the arm can actually go
  const envelope = new THREE.Mesh(
    new THREE.RingGeometry(R_MAX - 0.004, R_MAX + 0.004, 128),
    new THREE.MeshBasicMaterial({ color: COLORS.signal, transparent: true, opacity: 0.35 })
  );
  envelope.rotation.x = -Math.PI / 2;
  envelope.position.y = 0.002;
  scene.add(envelope);

  // Target marker under the cursor
  const marker = new THREE.Group();
  const markerRing = new THREE.Mesh(
    new THREE.RingGeometry(0.07, 0.085, 48),
    new THREE.MeshBasicMaterial({ color: COLORS.signal, transparent: true, opacity: 0.9 })
  );
  const markerDot = new THREE.Mesh(new THREE.CircleGeometry(0.012, 16), new THREE.MeshBasicMaterial({ color: COLORS.signal }));
  marker.add(markerRing, markerDot);
  marker.rotation.x = -Math.PI / 2;
  marker.position.y = 0.003;
  scene.add(marker);

  // Materials
  const mat = {
    safety: new THREE.MeshStandardMaterial({ color: COLORS.safety, roughness: 0.38, metalness: 0.12 }),
    graphite: new THREE.MeshStandardMaterial({ color: COLORS.graphite, roughness: 0.45, metalness: 0.6 }),
    steel: new THREE.MeshStandardMaterial({ color: COLORS.steel, roughness: 0.28, metalness: 0.9 }),
  };

  const mesh = (geo, m, castShadow = true) => {
    const o = new THREE.Mesh(geo, m);
    o.castShadow = castShadow;
    o.receiveShadow = true;
    return o;
  };
  // Cylinder whose axis runs along X (a joint axle)
  const axle = (r, len, m) => {
    const o = mesh(new THREE.CylinderGeometry(r, r, len, 40), m);
    o.rotation.z = Math.PI / 2;
    return o;
  };

  // ---------- Build the arm ----------
  const arm = new THREE.Group();
  scene.add(arm);

  const base = mesh(new THREE.CylinderGeometry(0.32, 0.37, 0.1, 64), mat.graphite);
  base.position.y = 0.05;
  arm.add(base);
  for (let i = 0; i < 8; i++) {
    const bolt = mesh(new THREE.CylinderGeometry(0.018, 0.018, 0.02, 12), mat.steel);
    const a = (i / 8) * Math.PI * 2;
    bolt.position.set(Math.cos(a) * 0.3, 0.105, Math.sin(a) * 0.3);
    arm.add(bolt);
  }

  const turret = new THREE.Group();
  turret.position.y = 0.1;
  arm.add(turret);
  const turretBody = mesh(new THREE.CylinderGeometry(0.21, 0.25, 0.2, 48), mat.safety);
  turretBody.position.y = 0.1;
  turret.add(turretBody);
  for (const s of [-1, 1]) {
    const plate = mesh(new RoundedBoxGeometry(0.05, 0.32, 0.26, 3, 0.02), mat.safety);
    plate.position.set(s * 0.14, 0.33, 0);
    turret.add(plate);
  }

  const shoulder = new THREE.Group();
  shoulder.position.y = SHOULDER_H - turret.position.y;
  turret.add(shoulder);
  shoulder.add(axle(0.11, 0.34, mat.graphite));
  const upper = mesh(new RoundedBoxGeometry(0.15, 0.15, L1 + 0.1, 4, 0.04), mat.safety);
  upper.position.z = L1 / 2;
  shoulder.add(upper);
  const piston = mesh(new THREE.CylinderGeometry(0.018, 0.018, L1 * 0.7, 16), mat.steel);
  piston.rotation.x = Math.PI / 2;
  piston.position.set(0, 0.1, L1 * 0.45);
  shoulder.add(piston);

  const elbow = new THREE.Group();
  elbow.position.z = L1;
  shoulder.add(elbow);
  elbow.add(axle(0.085, 0.22, mat.graphite));
  const fore = mesh(new RoundedBoxGeometry(0.11, 0.11, L2 + 0.06, 4, 0.03), mat.safety);
  fore.position.z = L2 / 2;
  elbow.add(fore);

  const wrist = new THREE.Group();
  wrist.position.z = L2;
  elbow.add(wrist);
  wrist.add(axle(0.06, 0.15, mat.graphite));
  const flange = mesh(new THREE.CylinderGeometry(0.045, 0.045, FLANGE_LEN, 32), mat.steel);
  flange.rotation.x = Math.PI / 2;
  flange.position.z = FLANGE_Z;
  wrist.add(flange);

  // Parallel-jaw gripper: palm, a linear rail under it, and two fingers that slide on the
  // rail. Each finger is a carriage on the rail, a jaw plate and a rubber pad on its inner face.
  const palm = mesh(new RoundedBoxGeometry(PALM.w, PALM.d, PALM.h, 2, 0.012), mat.graphite);
  palm.position.z = PALM_TOP_Z + PALM.h / 2;
  wrist.add(palm);
  const rail = mesh(new THREE.BoxGeometry(RAIL.w, RAIL.d, RAIL.h), mat.steel);
  rail.position.z = PALM_BOTTOM_Z + RAIL.h / 2;
  wrist.add(rail);
  const rubber = new THREE.MeshStandardMaterial({ color: 0x15181a, roughness: 0.92, metalness: 0 });
  const fingers = [-1, 1].map((s) => {
    const f = new THREE.Group(); // origin on the jaw-plate centre line; x = ±finger opening
    f.position.x = s * FINGER_OPEN;
    const carriage = mesh(new RoundedBoxGeometry(CARRIAGE.w, CARRIAGE.d, CARRIAGE.h, 2, 0.004), mat.graphite);
    carriage.position.z = CARRIAGE_TOP_Z + CARRIAGE.h / 2;
    const jaw = mesh(new RoundedBoxGeometry(JAW.t, JAW.d, JAW.len, 2, 0.005), mat.steel);
    jaw.position.z = JAW_TOP_Z + JAW.len / 2;
    const pad = mesh(new THREE.BoxGeometry(PAD.t, PAD.d, PAD.len), rubber);
    pad.position.set(-s * (JAW.t / 2 + PAD.t / 2), 0, L3 - 0.005 - PAD.len / 2); // on the inner face
    f.add(carriage, jaw, pad);
    wrist.add(f);
    return f;
  });

  // ---------- Blocks ----------
  const blockColors = [COLORS.signal, COLORS.graphite, COLORS.paper, COLORS.steel];
  const blockGeo = new RoundedBoxGeometry(BLOCK, BLOCK, BLOCK, 3, 0.015);
  const blocks = [
    [-0.6, 0.5],
    [0.7, 0.75],
    [-0.2, 0.95],
    [0.15, 0.62],
  ].map(([x, z], i) => {
    const b = mesh(
      blockGeo,
      new THREE.MeshStandardMaterial({ color: blockColors[i], roughness: 0.5, metalness: i === 3 ? 0.7 : 0.05 })
    );
    b.position.set(x, BLOCK / 2, z);
    b.rotation.y = Math.atan2(x, z);
    scene.add(b);
    return b;
  });

  // ---------- State ----------
  const tip = new THREE.Vector3(0.6, 1.0, 0.3); // smoothed fingertip position
  const desired = tip.clone();
  const cursor = new THREE.Vector3(0.8, 0, 0.5);
  let finger = FINGER_OPEN;
  let fingerTarget = FINGER_OPEN;
  let held = null;
  let queue = [];
  let homing = false;
  let lockXZ = null;
  const joints = { j1: 0, j2: 0, j3: 0, j4: 0 };

  const clampXZ = (v) => {
    const r = Math.hypot(v.x, v.z);
    if (r < 1e-4) v.set(R_MIN, v.y, 0);
    else if (r < R_MIN || r > R_MAX) {
      const k = THREE.MathUtils.clamp(r, R_MIN, R_MAX) / r;
      v.x *= k;
      v.z *= k;
    }
    return v;
  };

  function solveIK(p) {
    const yaw = Math.atan2(p.x, p.z);
    const r = Math.hypot(p.x, p.z);
    const h = p.y + L3 - SHOULDER_H; // wrist sits L3 above fingertip (gripper points down)
    const d = THREE.MathUtils.clamp(Math.hypot(r, h), Math.abs(L1 - L2) + 0.02, L1 + L2 - 0.002);
    const c2 = THREE.MathUtils.clamp((d * d - L1 * L1 - L2 * L2) / (2 * L1 * L2), -1, 1);
    const q2 = Math.acos(c2);
    const a1 = Math.atan2(h, r) + Math.atan2(L2 * Math.sin(q2), L1 + L2 * Math.cos(q2));
    turret.rotation.y = yaw;
    shoulder.rotation.x = -a1;
    elbow.rotation.x = q2;
    wrist.rotation.x = Math.PI / 2 + a1 - q2;
    joints.j1 = yaw;
    joints.j2 = a1;
    joints.j3 = -q2;
    joints.j4 = -Math.PI / 2 - (a1 - q2);
  }

  // ---------- Task queue (homing + pick/place sequences) ----------
  const move = (x, y, z, speed = 5, tol = 0.008) => ({ type: 'move', p: new THREE.Vector3(x, y, z), speed, tol });
  const via = (x, y, z, speed = 6) => move(x, y, z, speed, 0.04); // pass-through waypoint
  const grip = (v) => ({ type: 'grip', v });
  const log = (text) => ({ type: 'log', text });
  const call = (fn) => ({ type: 'call', fn });
  const wait = (t) => ({ type: 'wait', t });

  const busy = () => queue.length > 0;

  // Blocks standing in the column at (x, z), lowest first
  function columnAt(x, z, ignore) {
    return blocks
      .filter((b) => b !== ignore && b !== held && Math.hypot(b.position.x - x, b.position.z - z) < BLOCK * 0.8)
      .sort((a, b) => a.position.y - b.position.y);
  }

  function stackTopAt(x, z, ignore) {
    const col = columnAt(x, z, ignore);
    return col.length ? col[col.length - 1].position.y + BLOCK / 2 : 0;
  }

  // Top block of the nearest column within maxD of (x, z), if any
  function columnTopNear(x, z, maxD) {
    let best = null;
    let bestD = maxD;
    for (const b of blocks) {
      if (b === held) continue;
      const d = Math.hypot(b.position.x - x, b.position.z - z);
      if (d < bestD) {
        bestD = d;
        best = b;
      }
    }
    return best ? columnAt(best.position.x, best.position.z).pop() : null;
  }

  // Yaw a block towards the nearest angle (mod 90°, it's a cube) where its faces line up
  // with the jaws. The gripper's jaw axis follows the turret, so that is atan2(x, z).
  function yawAligner(b) {
    const from = b.rotation.y;
    const target = Math.atan2(b.position.x, b.position.z);
    const q = Math.PI / 2;
    const delta = ((((target - from) % q) + q * 1.5) % q) - q / 2; // wrapped into [-45°, 45°]
    return (k) => (b.rotation.y = from + delta * (k * k * (3 - 2 * k))); // smoothstep over the descent
  }

  function nearestBlock(x, z) {
    let best = null;
    let bestD = 0.22;
    for (const b of blocks) {
      // only blocks with nothing on top of them
      const covered = blocks.some(
        (o) => o !== b && o.position.y > b.position.y + 0.01 && Math.hypot(o.position.x - b.position.x, o.position.z - b.position.z) < BLOCK * 0.8
      );
      if (covered) continue;
      const d = Math.hypot(b.position.x - x, b.position.z - z);
      if (d < bestD) {
        bestD = d;
        best = b;
      }
    }
    return best;
  }

  // target: a block the pointer is on (optional). Without one, use the cursor on the floor.
  function action(target = null) {
    if (homing) {
      queue = [];
      homing = false;
      fingerTarget = FINGER_OPEN;
      onLog?.('Ready.');
    }
    if (busy()) return;
    const at = target ? new THREE.Vector3(target.position.x, 0, target.position.z) : clampXZ(cursor.clone());
    if (!held) {
      // clicking any block in a stack picks the top one
      const b = target ? columnAt(at.x, at.z).pop() : nearestBlock(at.x, at.z);
      if (!b) {
        queue.push(grip(FINGER_SHUT), wait(0.18), grip(FINGER_OPEN), log('Nothing to grab here.'));
        return;
      }
      const { x, z } = b.position;
      // descend until the fingertips sit TIP_BELOW_CENTER under the block centre (tight
      // tolerance, so the jaws close square on the block), turning it to face the jaws
      const descend = move(x, b.position.y - TIP_BELOW_CENTER, z, 4, 0.002);
      descend.onStep = yawAligner(b);
      queue.push(
        via(x, HOVER_Y, z, 7),
        descend,
        grip(FINGER_HOLD),
        wait(0.15),
        call(() => {
          if (hovered === b) setHovered(null);
          wrist.attach(b);
          // already aligned to the jaws, so this only removes sub-millimetre drift
          b.position.set(0, 0, GRIP_CENTER_Z);
          b.rotation.set(0, 0, 0);
          held = b;
        }),
        via(x, HOVER_Y + 0.05, z, 5),
        log('Block picked. Click again to place it.')
      );
    } else {
      const b = held;
      // Too close to another column for the jaws and palm to fit beside it: stack onto it instead
      const near = columnTopNear(at.x, at.z, MIN_GAP);
      if (near) at.set(near.position.x, 0, near.position.z);
      if (columnAt(at.x, at.z).length >= MAX_STACK) {
        onLog?.(`That stack is full (${MAX_STACK} blocks max).`);
        return;
      }
      const bottom = stackTopAt(at.x, at.z, b);
      queue.push(
        via(at.x, HOVER_Y, at.z, 7),
        // lower until the held block is 2 mm above the surface, then let go
        move(at.x, bottom + BLOCK / 2 - TIP_BELOW_CENTER + 0.002, at.z, 4, 0.002),
        call(() => {
          scene.attach(b);
          const yaw = turret.rotation.y;
          b.rotation.set(0, yaw, 0);
          b.position.set(b.position.x, bottom + BLOCK / 2, b.position.z);
          held = null;
        }),
        grip(FINGER_OPEN),
        wait(0.12),
        via(at.x, HOVER_Y, at.z, 6),
        log(bottom > 0.01 ? 'Stacked.' : 'Block placed.')
      );
    }
  }

  function home(silent = false) {
    if (busy()) return;
    if (held) return action();
    homing = true;
    queue.push(
      ...(silent ? [] : [log('Homing…')]),
      via(0.0, 1.05, 0.42, 6),
      log('J1 base: ok'),
      via(0.75, 0.75, -0.2, 6),
      log('J2 shoulder: ok'),
      via(0.55, 0.25, 0.7, 6),
      log('J3 elbow: ok'),
      grip(FINGER_SHUT),
      wait(0.2),
      grip(FINGER_OPEN),
      log('J4 wrist and gripper: ok'),
      via(cursor.x, HOVER_Y, cursor.z, 5),
      call(() => (homing = false)),
      log('Ready.')
    );
  }

  function runQueue(dt) {
    let guard = 0;
    while (queue.length && guard++ < 10) {
      const t = queue[0];
      if (t.type === 'move') {
        desired.copy(t.p);
        lockXZ = t.p;
        t._speed = t.speed;
        const dist = tip.distanceTo(t.p);
        if (t.onStep) {
          t._d0 ??= Math.max(dist, 1e-6);
          t.onStep(THREE.MathUtils.clamp(1 - dist / t._d0, 0, 1));
        }
        if (dist < t.tol) {
          t.onStep?.(1);
          queue.shift();
          continue;
        }
        return t.speed;
      }
      if (t.type === 'grip') {
        fingerTarget = t.v;
        if (Math.abs(finger - t.v) < 0.002) {
          queue.shift();
          continue;
        }
        return 0;
      }
      if (t.type === 'wait') {
        t.t -= dt;
        if (t.t <= 0) {
          queue.shift();
          continue;
        }
        return 0;
      }
      if (t.type === 'log') onLog?.(t.text);
      if (t.type === 'call') t.fn();
      queue.shift();
    }
    lockXZ = null;
    return null;
  }

  // ---------- Input ----------
  const raycaster = new THREE.Raycaster();
  const ndc = new THREE.Vector2();
  const floorPlane = new THREE.Plane(new THREE.Vector3(0, 1, 0), 0);
  const hit = new THREE.Vector3();
  let lastInput = 0;
  let hovered = null;

  function setHovered(b) {
    if (b === hovered) return;
    if (hovered) hovered.material.emissive.setHex(0x000000);
    hovered = b;
    if (b) b.material.emissive.setHex(0x3a2c00); // slight safety-yellow glow
    canvas.style.cursor = b ? 'grab' : ''; // '' falls back to the CSS crosshair
  }

  // Raycast against the blocks first, then the floor. Returns the block hit, if any.
  function setCursorFromEvent(e) {
    const rect = canvas.getBoundingClientRect();
    ndc.x = ((e.clientX - rect.left) / rect.width) * 2 - 1;
    ndc.y = -((e.clientY - rect.top) / rect.height) * 2 + 1;
    raycaster.setFromCamera(ndc, camera);
    const block = raycaster.intersectObjects(blocks.filter((b) => b !== held), false)[0]?.object ?? null;
    if (block) {
      cursor.set(block.position.x, 0, block.position.z);
      lastInput = performance.now();
    } else if (raycaster.ray.intersectPlane(floorPlane, hit)) {
      cursor.set(hit.x, 0, hit.z);
      clampXZ(cursor);
      lastInput = performance.now();
    }
    return block;
  }

  canvas.addEventListener('pointermove', (e) => {
    if (e.pointerType !== 'mouse' && e.pointerType !== 'pen') return;
    const block = setCursorFromEvent(e);
    // highlight the block a click would act on: the top of the stack
    setHovered(block ? columnAt(block.position.x, block.position.z).pop() : null);
  });
  canvas.addEventListener('pointerleave', () => setHovered(null));
  canvas.addEventListener('pointerdown', (e) => {
    if (e.button !== 0) return;
    const block = setCursorFromEvent(e);
    if (e.pointerType === 'touch') {
      // on touch, only act on a block or when holding one; a plain tap just moves the arm
      const b = block ?? (held ? null : nearestBlock(cursor.x, cursor.z));
      if (held || b) action(block);
    } else action(block);
  });

  canvas.addEventListener('keydown', (e) => {
    const step = 0.06;
    const k = e.key;
    if (['ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown'].includes(k)) {
      e.preventDefault();
      // move relative to the camera's view
      const fwd = new THREE.Vector3().subVectors(lookAt, camera.position).setY(0).normalize();
      const right = new THREE.Vector3().crossVectors(fwd, new THREE.Vector3(0, 1, 0));
      if (k === 'ArrowUp') cursor.addScaledVector(fwd, step);
      if (k === 'ArrowDown') cursor.addScaledVector(fwd, -step);
      if (k === 'ArrowRight') cursor.addScaledVector(right, step);
      if (k === 'ArrowLeft') cursor.addScaledVector(right, -step);
      clampXZ(cursor);
    } else if (k === 'Enter' || k === ' ') {
      e.preventDefault();
      action();
    }
  });

  // ---------- Layout ----------
  let offsetFrac = 0;
  function resize() {
    const w = canvas.clientWidth;
    const h = canvas.clientHeight;
    if (!w || !h) return;
    renderer.setSize(w, h, false);
    camera.aspect = w / h;
    const wide = w / h > 1.15;
    // shift the arm right on wide screens so the name has room on the left
    offsetFrac = wide ? -0.17 : 0;
    const narrow = w < 640;
    camera.fov = wide ? 30 : narrow ? 50 : 40;
    camera.updateProjectionMatrix();
    if (offsetFrac) camera.setViewOffset(w, h, offsetFrac * w, 0, w, h);
    else camera.setViewOffset(w, h, 0, narrow ? 0.07 * h : -0.06 * h, w, h);
  }
  new ResizeObserver(resize).observe(canvas);
  resize();

  // ---------- Loop ----------
  const clock = new THREE.Clock();
  let active = true;
  let telemetryTimer = 0;
  let frames = 0;
  let fps = 60;
  let fpsTimer = 0;

  function frame() {
    if (!active) return;
    requestAnimationFrame(frame);
    const dt = Math.min(clock.getDelta(), 0.05);

    const speed = runQueue(dt);
    if (speed === null) {
      desired.set(cursor.x, HOVER_Y, cursor.z);
    }
    const k = 1 - Math.exp(-dt * (speed ?? 6));
    tip.lerp(desired, k);
    finger += (fingerTarget - finger) * (1 - Math.exp(-dt * 14));
    fingers[0].position.x = -finger;
    fingers[1].position.x = finger;

    solveIK(tip);

    marker.position.x = cursor.x;
    marker.position.z = cursor.z;
    const pulse = 1 + Math.sin(performance.now() / 260) * 0.06;
    marker.scale.setScalar(busy() ? 0.8 : pulse);
    markerRing.material.opacity = busy() ? 0.4 : 0.9;

    renderer.render(scene, camera);

    frames++;
    fpsTimer += dt;
    if (fpsTimer > 0.5) {
      fps = Math.round(frames / fpsTimer);
      frames = 0;
      fpsTimer = 0;
    }
    telemetryTimer += dt;
    if (onTelemetry && telemetryTimer > 0.08) {
      telemetryTimer = 0;
      onTelemetry({
        joints: { ...joints },
        tip: { x: tip.x, y: tip.y, z: tip.z },
        gripper: held ? 'holding' : finger < FINGER_OPEN - 0.01 ? 'closing' : 'open',
        mode: busy() ? 'sequence' : 'tracking',
        fps,
      });
    }
  }

  // Start folded, then home once
  tip.set(0.35, 1.2, 0.2);
  solveIK(tip);
  if (reducedMotion) {
    tip.set(cursor.x, HOVER_Y, cursor.z);
    desired.copy(tip);
    onLog?.('Ready.');
  } else {
    setTimeout(() => home(true), 350);
  }
  frame();

  return {
    grab: () => action(),
    home: () => home(false),
    isHolding: () => !!held,
    setActive(v) {
      if (v === active) return;
      active = v;
      if (v) {
        clock.getDelta();
        frame();
      }
    },
    idleFor: () => performance.now() - lastInput,
  };
}
