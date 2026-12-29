import { add, clamp, cos, dot, hypot, max, min, mul, PI, sin, sqrt, sub } from "./math";
import type { Vec3 } from "./math";
import { mirrorCenter, mirrorNormal, mirrorRight } from "./scene";
import type { Obstacle } from "./scene";

export const SI_LIGHT_SPEED = 299792458;
export type Location = "mirror" | "lake" | "shadow";
// One history sample. Optical distance and XYZ are in meters, angles in radians.
// Velocity / c is stored in ground-plane order, then height. The last field
// stores the camera heading independently from the suit.
export type Pose = [
  optical: number,
  x: number,
  y: number,
  z: number,
  bodyYaw: number,
  pitch: number,
  walk: number,
  wave: number,
  betaX: number,
  betaZ: number,
  betaY: number,
  gazeYaw: number,
];

export interface MovementInput {
  keys: ReadonlySet<string>;
  heldHeading: number | null;
  joyX: number;
  joyY: number;
}

interface Pulse {
  origin: Vec3;
  start: number;
  width: number;
}

function interpolatePose(a: Pose, b: Pose, fraction: number): Pose {
  const component = (i: number) => a[i] + (b[i] - a[i]) * fraction;
  return [
    component(0),
    component(1),
    component(2),
    component(3),
    component(4),
    component(5),
    component(6),
    component(7),
    component(8),
    component(9),
    component(10),
    component(11),
  ];
}

// Owns the traveler clock and position history. Each update advances one frame
// of proper time, then records the matching event in landscape coordinates.
export function createObserver(obstacles: readonly Obstacle[]) {
  let eye: Vec3 = [0, 1.81, 0];
  let yaw = 0,
    bodyYaw = 0,
    pitch = -0.085;
  let c = 5,
    vx = 0,
    vy = 0,
    vz = 0;
  let clock = 0,
    step = 0,
    wavePhase = 1;
  let pulse: Pulse | null = null;
  let frames: Pose[] = [],
    startIndex = 0;

  // S = integral of c(t) dt. An emission reaches the observer when the change
  // in S equals the full path length, even when c changes during the flight.
  let optical = 0;

  function flash() {
    wavePhase = 0;
    pulse = { origin: [...eye], start: optical, width: max(0.14, c * 0.19) };
    return 2 / c;
  }

  function turn(deltaYaw: number, deltaPitch: number) {
    yaw += deltaYaw;
    pitch = clamp(pitch + deltaPitch, -1.57, 1.57);
  }

  function setSpeed(speed: number) {
    c = clamp(speed, 0.01, SI_LIGHT_SPEED);
  }

  // Samples include optical distance, pose and velocity at each emission event.
  // Keep endpoints of stationary runs, so waiting at 1 cm/s uses constant space.
  function recordPose(speed: number, dt: number) {
    step += dt * speed * 4.8;
    const sample: Pose = [
      optical,
      ...eye,
      bodyYaw,
      pitch,
      sin(step) * min(speed / 1.4, 1),
      wavePhase < 1 ? sin(PI * wavePhase) ** 2 : 0,
      vx / c,
      vz / c,
      vy / c,
      yaw,
    ];
    const n = frames.length;
    if (n > 1 && sample.every((v, i) => !i || (v === frames[n - 1][i] && v === frames[n - 2][i])))
      frames[n - 1] = sample;
    else frames.push(sample);
    while (startIndex + 1 < frames.length - 1 && frames[startIndex + 1][0] < optical - 90) startIndex++;
    if (startIndex > 2048) {
      frames = frames.slice(startIndex);
      startIndex = 0;
    }
  }

  // Sample the trajectory at a known light-travel distance. This differs
  // from emission(), which solves for an unknown distance to a virtual eye.
  function poseAtRange(range: number): Pose {
    const target = optical - range;
    let lo = startIndex;
    let hi = frames.length - 1;
    if (target <= frames[lo][0]) return frames[lo];
    if (target >= frames[hi][0]) return frames[hi];
    while (hi - lo > 1) {
      const mid = (lo + hi) >> 1;
      if (frames[mid][0] <= target) lo = mid;
      else hi = mid;
    }
    return interpolatePose(
      frames[lo],
      frames[hi],
      (target - frames[lo][0]) / (frames[hi][0] - frames[lo][0]),
    );
  }
  // A plane reflection unfolds into a straight line to a virtual eye. Find the
  // emission time of the reflected head by intersecting the recorded trajectory
  // with that eye's past light cone. The rest of the suit uses the same pose.
  function emission(e: Vec3): Pose {
    const residual = (p: Pose) => p[0] - optical + hypot(e[0] - p[1], e[1] - p[2], e[2] - p[3]);
    let lo = startIndex,
      hi = frames.length - 1;
    if (residual(frames[lo]) >= 0) return frames[lo];
    while (hi - lo > 1) {
      const i = (lo + hi) >> 1;
      if (residual(frames[i]) < 0) lo = i;
      else hi = i;
    }
    const a = frames[lo],
      b = frames[hi];
    let left = 0,
      right = 1;
    for (let i = 0; i < 18; i++) {
      const m = (left + right) * 0.5;
      if (residual(interpolatePose(a, b, m)) < 0) left = m;
      else right = m;
    }
    return interpolatePose(a, b, right);
  }

  // Jump shortcuts start a new observer history to avoid inventing a
  // superluminal trajectory. The robot and landscape clocks continue.
  function place(mode?: Location) {
    eye =
      mode === "mirror"
        ? sub([mirrorCenter[0], 1.64, mirrorCenter[2]], mul(mirrorNormal, 2.25))
        : mode === "lake"
          ? [0, 1.64, 5.08]
          : [0, 1.81, 0];
    pitch = mode === "mirror" ? -0.23 : mode === "lake" ? -1.49 : -0.085;
    yaw = mode === "mirror" ? Math.atan2(mirrorNormal[0], mirrorNormal[2]) : 0;
    if (mode === "shadow") {
      // Face away from the sun, with the full shadow visible on level grass.
      yaw = Math.atan2(-0.36, -1);
      pitch = -0.57;
    }
    bodyYaw = yaw;
    vx = vy = vz = 0;
    frames = [];
    startIndex = 0;
    wavePhase = 1;
    pulse = null;
  }

  function update(dt: number, input: MovementInput) {
    const key = (code: string) => Number(input.keys.has(code));
    const dy = key("ArrowRight") - key("ArrowLeft"),
      dp = key("ArrowUp") - key("ArrowDown");
    if (dy || dp) {
      yaw += dt * dy * 1.6;
      pitch = clamp(pitch + dt * dp * 1.4, -1.57, 1.57);
    }
    const x = key("KeyD") - key("KeyA") + input.joyX,
      z = key("KeyW") - key("KeyS") + input.joyY;
    const u = key("ShiftLeft") || key("ShiftRight") ? 5.4 : 1.7,
      v = min(0.95 * c, u / hypot(1, u / c)) / max(1, hypot(x, z));
    const heading = input.heldHeading ?? yaw,
      s = sin(heading),
      a = cos(heading),
      k = 1 - Math.exp(-dt * 12);
    // Looking around must not swing the feet around the eye. While walking,
    // steer the torso along the shortest arc at a bounded angular speed.
    // Keep an unwrapped heading so history interpolation never crosses a seam.
    if (x || z) {
      const gap = heading - bodyYaw;
      const maxTurn = min(3.2, c * 0.75) * dt;
      bodyYaw += clamp(Math.atan2(sin(gap), cos(gap)), -maxTurn, maxTurn);
    }
    vx += ((x * a + z * s) * v - vx) * k;
    vz += ((z * a - x * s) * v - vz) * k;
    let speed = hypot(vx, vz);
    if (speed > 0.95 * c) {
      vx *= (0.95 * c) / speed;
      vz *= (0.95 * c) / speed;
    }
    if (speed < 0.00001) {
      vx = vz = 0;
    }
    // A real second advances the traveller clock by one second. The terrain
    // advances by gamma seconds, and a photon covers c * gamma meters.
    const gamma = 1 / sqrt(1 - (vx * vx + vz * vz) / c ** 2);
    let elapsed = dt * gamma;
    vy = 0;
    if (vx || vz) {
      let X = eye[0] + vx * elapsed,
        Z = eye[2] + vz * elapsed;
      for (const [x, z, r] of obstacles) {
        const d = hypot(X - x, Z - z);
        if (d < r + 0.25) {
          X = x + ((X - x) * (r + 0.25)) / d;
          Z = z + ((Z - z) * (r + 0.25)) / d;
        }
      }
      // The frame is a solid, two-sided obstacle even though only its front reflects.
      const rel = sub([X, 0, Z], mirrorCenter),
        side = clamp(dot(rel, mirrorRight), -1.1, 1.1);
      const mx = mirrorCenter[0] + side * mirrorRight[0],
        mz = mirrorCenter[2] + side * mirrorRight[2],
        gap = hypot(X - mx, Z - mz);
      if (gap < 0.46) {
        X = mx + ((X - mx) * 0.46) / gap;
        Z = mz + ((Z - mz) * 0.46) / gap;
      }
      const d = hypot(X, Z - 9);
      if (d > 22) {
        X *= 22 / d;
        Z = 9 + ((Z - 9) * 22) / d;
      }
      // Reconstruct coordinate time after blocking or sliding. Including the
      // slope at the water's edge keeps the total 3D speed below the cap.
      const h = 0.17 * clamp((hypot(X / 4.6, (Z - 11) / 7.45) - 0.96) * 8, 0, 1);
      const delta = sub([X, 1.64 + h, Z], eye),
        length = hypot(...delta);
      const cap = (dt * c * 0.95) / sqrt(1 - 0.95 ** 2);
      const displacement = mul(delta, min(1, cap / max(length, 1e-14)));
      elapsed = hypot(dt, hypot(...displacement) / c);
      [vx, vy, vz] = mul(displacement, 1 / elapsed);
      eye = add(eye, displacement);
    }
    speed = hypot(vx, vy, vz);
    // At low c a fixed one-second wave would sweep the glove faster than
    // light. Slow the gesture in proper time as the light speed drops.
    wavePhase = min(1, wavePhase + dt * min(1 / 0.96, c / 6));
    clock += elapsed;
    optical += elapsed * c;
    recordPose(speed, elapsed);
    if (pulse && optical - pulse.start > pulse.width + 100) pulse = null;
    return speed;
  }

  return {
    get eye() {
      return eye;
    },
    get yaw() {
      return yaw;
    },
    get pitch() {
      return pitch;
    },
    get c() {
      return c;
    },
    get clock() {
      return clock;
    },
    get optical() {
      return optical;
    },
    get pulse() {
      return pulse;
    },
    get beta(): Vec3 {
      return [vx / c, vy / c, vz / c];
    },
    emission,
    poseAtRange,
    flash,
    place,
    setSpeed,
    turn,
    update,
  };
}

export type Observer = ReturnType<typeof createObserver>;
