import { abs, cos, min, PI, sin, sqrt } from "./math";
import type { ActorGeometry, Vec3 } from "./math";
import { walkingRobot } from "./robot-geometry";

// Store the optical distance s (m), landscape time t (s) and path position
// along (m) at each change of c. The dimensionless rate is robot speed / c.
interface MotionSegment {
  s: number;
  t: number;
  along: number;
  c: number;
  rate: number;
}

export interface RobotSample extends ActorGeometry {
  center: Vec3;
  now: Vec3;
  delaySeconds: number;
}

// The robot follows a capsule-shaped route across the shallows. Arc length is
// the independent variable, so both feet stay in sync around the turns.
const halfStraight = 1.84,
  radius = 0.81,
  straight = 2 * halfStraight,
  bend = PI * radius;
const lap = 2 * (straight + bend),
  routeZ = 6.9;
function route(distance: number): [x: number, z: number, dx: number, dz: number] {
  let d = ((distance % lap) + lap) % lap;
  if (d < straight) return [d - halfStraight, routeZ - radius, 1, 0];
  d -= straight;
  if (d < bend) {
    const a = d / radius;
    return [halfStraight + radius * sin(a), routeZ - radius * cos(a), cos(a), sin(a)];
  }
  d -= bend;
  if (d < straight) return [halfStraight - d, routeZ + radius, -1, 0];
  const a = (d - straight) / radius;
  return [-halfStraight - radius * sin(a), routeZ + radius * cos(a), -cos(a), -sin(a)];
}

// Precompute a stride as a small indexed mesh. Shared vertices must sample the
// same emission event to avoid cracks in the moving silhouette.
const strideFrames = 48,
  poses: Vec3[][] = [],
  indices: number[] = [],
  colors: number[] = [];
for (let i = 0; i < strideFrames; i++) {
  const verts: Vec3[] = [],
    seen = new Map<Vec3, number>();
  walkingRobot(
    (a, b, c, color) => {
      for (const p of [a, b, c]) {
        let index = seen.get(p);
        if (index === undefined) {
          index = verts.length;
          seen.set(p, index);
          verts.push(p);
        }
        if (!i) {
          indices.push(index);
          colors.push(...color);
        }
      }
    },
    (2 * PI * i) / strideFrames,
  );
  poses.push(verts);
}
function movingPoint(distance: number, index: number, rate = 0): Vec3 {
  const [x, z, fx, fz] = route(distance);
  if (index < 0) return [x, 0.82, z];
  const f = ((((distance / 1.3) % 1) + 1) % 1) * strideFrames,
    i = Math.floor(f),
    k = f - i;
  const a = poses[i][index],
    b = poses[(i + 1) % strideFrames][index];
  const lateral = a[0] + k * (b[0] - a[0]),
    forward = (a[2] + k * (b[2] - a[2])) * sqrt(1 - rate * rate); // Longitudinal Lorentz contraction
  return [
    x + lateral * fz + forward * fx,
    a[1] + k * (b[1] - a[1]) - 0.065,
    z + forward * fz - lateral * fx,
  ];
}

// Motion stays continuous when c changes. Each sample solves emission for the
// given camera and fills a reusable vertex buffer for immediate GPU upload.
export function createRobotMotion() {
  const walkerData = new Float32Array(indices.length * 6);
  // Each speed change starts a new linear segment in the light-distance clock.
  // Before launch the robot has already been walking on the same closed route.
  const segments: MotionSegment[] = [];
  function setRate(optical: number, clock: number, c: number) {
    const last = segments.at(-1);
    if (last?.c === c) return;
    const along = last ? last.along + (optical - last.s) * last.rate : 2.5;
    segments.push({ s: optical, t: clock, along, c, rate: min(1.12 / c, 0.26) });
    while (segments.length > 1 && segments[1].s < optical - 100) segments.shift();
  }
  function pastMotion(optical: number, clock: number, range: number) {
    let i = segments.length - 1;
    const s = optical - range;
    while (i > 0 && segments[i].s > s) i--;
    const segment = segments[i];
    return [
      segment.along + (s - segment.s) * segment.rate,
      clock - segment.t - (s - segment.s) / segment.c,
      segment.rate,
    ];
  }
  const separation = (a: Vec3, b: Vec3) =>
    sqrt((a[0] - b[0]) ** 2 + (a[1] - b[1]) ** 2 + (a[2] - b[2]) ** 2);
  // Solve r = |x_emit(S_now - r) - virtualEye|. First locate the torso, then
  // refine the emission range independently at every vertex, including the feet.
  // The mirrored cameras therefore see different phases of the same stride.
  function sample(e: Vec3, optical: number, clock: number, singleTime = false): RobotSample {
    const now = movingPoint(pastMotion(optical, clock, 0)[0], -1);
    let range = separation(e, now),
      center = now;
    for (let j = 0; j < 8; j++) {
      center = movingPoint(pastMotion(optical, clock, range)[0], -1);
      range = separation(e, center);
    }
    // Use the center velocity for the suit's spectral shift. The limbs have
    // independent geometric emission times but share the material spectrum.
    const [at, , rate] = pastMotion(optical, clock, range),
      [, , fx, fz] = route(at);
    const beta: Vec3 = [rate * fx, 0, rate * fz];
    const delaySeconds = pastMotion(optical, clock, range)[1];
    const result: Vec3[] = [];
    for (let i = 0; i < poses[0].length; i++) {
      // The motion lab also needs a counterfactual snapshot at the torso's
      // emission time. Keep the contraction and gait identical in both views.
      if (singleTime) {
        result.push(movingPoint(at, i, rate));
        continue;
      }
      let r = range;
      let p: Vec3;
      let j = 0;
      do {
        const event = pastMotion(optical, clock, r);
        p = movingPoint(event[0], i, event[2]);
        const next = separation(e, p);
        if (abs(next - r) < 0.00025) break;
        r = next;
      } while (++j < 6);
      result.push(p);
    }
    for (let i = 0; i < indices.length; i++) {
      const p = result[indices[i]];
      for (let j = 0; j < 3; j++) {
        walkerData[i * 6 + j] = p[j];
        walkerData[i * 6 + j + 3] = colors[i * 3 + j];
      }
    }
    return { vertices: walkerData, beta, center, now, delaySeconds };
  }

  // Shadow rays query many points in the past. Sample just the path and
  // gait here instead of rebuilding the entire mesh at every distance.
  function shadowPose(optical: number, range: number) {
    const [along, , rate] = pastMotion(optical, 0, range);
    const [x, z, fx, fz] = route(along);
    const cycle = (((along / 1.3) % 1) + 1) % 1;
    return { x, z, fx, fz, cycle, rate };
  }

  return { setRate, sample, shadowPose };
}

export type RobotMotion = ReturnType<typeof createRobotMotion>;
