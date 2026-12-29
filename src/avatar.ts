import { cos, max, mul, sin, sqrt } from "./math";
import type { ActorGeometry, Transform, TriangleWriter, Vec3 } from "./math";
import type { Pose } from "./observer";

type Ring = [depth: number, halfWidth: number, halfHeight: number, color: Vec3, offset?: number];

// Local meters. Every pose preserves vertex order and count.
function astronaut(add: TriangleWriter, stride: number, tilt: number, wave: number, look: number) {
  const { sin, cos, max } = Math;
  const white: Vec3 = [0.97, 0.99, 1],
    gray: Vec3 = [0.64, 0.72, 0.81],
    ink: Vec3 = [0.105, 0.18, 0.27],
    black: Vec3 = [0.035, 0.069, 0.14],
    orange: Vec3 = [1, 0.43, 0.105],
    cyan: Vec3 = [0.35, 1, 1];
  const shade = (c: Vec3, k: number) => mul(c, k);
  function polygon(p: Vec3[], c: Vec3) {
    for (let i = 2; i < p.length; i++) add(p[0], p[i - 1], p[i], c);
  }
  // Each octagonal cross section specifies depth, two half-widths, color and offset.
  function section(T: Transform, forward: boolean, rings: [Ring, ...Ring[]], bevel = 0.32) {
    const k = 1 - bevel,
      brightness = forward
        ? [0.59, 0.66, 0.8, 0.93, 1, 0.99, 0.86, 0.72]
        : [0.63, 0.66, 0.76, 0.87, 0.97, 1, 0.89, 0.76];
    let prev: Vec3[] | undefined;
    for (const [d, a, b, c, o = 0] of rings) {
      const r = [
        [-k * a, -b],
        [k * a, -b],
        [a, -k * b],
        [a, k * b],
        [k * a, b],
        [-k * a, b],
        [-a, k * b],
        [-a, -k * b],
      ].map(([x, y]) => (forward ? T(x, y + o, d) : T(x, d, y + o)));
      if (!prev) polygon(r, shade(c, 0.62));
      else
        for (let j = 0; j < 8; j++) {
          const n = (j + 1) % 8;
          polygon([prev[j], prev[n], r[n], r[j]], shade(c, brightness[j]));
        }
      prev = r;
    }
    if (prev) polygon(prev, rings[rings.length - 1][3]);
  }
  function block(
    T: Transform,
    x: number,
    y: number,
    z: number,
    a: number,
    b: number,
    c: number,
    color: Vec3,
  ) {
    const p: Vec3[] = [];
    for (let i = 0; i < 8; i++) p.push(T(x + (i & 1 ? a : -a), y + (i & 2 ? b : -b), z + (i & 4 ? c : -c)));
    [
      [0, 1, 3, 2],
      [0, 2, 6, 4],
      [1, 3, 7, 5],
      [0, 1, 5, 4],
      [2, 3, 7, 6],
      [4, 5, 7, 6],
    ].forEach((q, i) =>
      polygon(
        q.map((j) => p[j]),
        shade(color, [0.69, 0.84, 0.72, 0.57, 1, 0.96][i]),
      ),
    );
  }
  const flex = max(0, -tilt) * 0.31,
    cf = cos(flex),
    sf = sin(flex);
  const torso: Transform = (x, y, z) => [x, 0.79 + cf * (y - 0.79) - sf * z, sf * (y - 0.79) + cf * z];
  const neck = torso(0, 1.64, 0.025 + 0.31 * flex);
  const cp = cos(tilt),
    sp = sin(tilt);
  // The head pivots at the neck. A free camera can look all the way around,
  // so limit the helmet's response without snapping across the rear direction.
  const turn = 1.2 * sin(look);
  const helmet: Transform = (x, y, z) => {
    const forward = cp * z - sp * y;
    return [
      x * cos(turn) + forward * sin(turn),
      neck[1] + cp * y + sp * z,
      neck[2] + forward * cos(turn) - x * sin(turn),
    ];
  };
  block(torso, 0, 1.105, -0.2, 0.213, 0.256, 0.098, orange);
  section(torso, false, [
    [0.683, 0.175, 0.132, ink],
    [0.77, 0.214, 0.159, ink],
    [0.84, 0.216, 0.16, orange],
    [1.216, 0.256, 0.185, white],
    [1.333, 0.223, 0.142, white],
    [1.405, 0.162, 0.126, ink],
  ]);
  block(torso, 0, 1.104, 0.179, 0.124, 0.086, 0.02, ink);
  block(torso, -0.047, 1.106, 0.201, 0.052, 0.045, 0.006, orange);
  block(torso, 0.058, 1.12, 0.201, 0.031, 0.011, 0.006, cyan);
  block(torso, 0, 0.808, 0.165, 0.058, 0.044, 0.018, gray);
  for (const s of [-1, 1]) {
    const t = 0.39 * s * stride,
      ct = cos(t),
      st = sin(t);
    const lift = max(0, 0.17 * Math.abs(st) - 0.045 * st - 0.731 * (1 - ct));
    const leg: Transform = (x, y, z) => [
      0.133 * s + x,
      0.731 + ct * (y - 0.731) + st * z + lift,
      ct * z - st * (y - 0.731),
    ];
    section(leg, false, [
      [0, 0.117, 0.17, ink, 0.045],
      [0.064, 0.117, 0.17, ink, 0.045],
      [0.16, 0.11, 0.14, gray, 0.025],
      [0.216, 0.101, 0.102, orange],
      [0.383, 0.095, 0.105, white],
      [0.442, 0.101, 0.111, ink],
      [0.742, 0.11, 0.124, white],
    ]);
    const w = s > 0 ? wave : 0,
      r = 0.092 + 2.42 * w,
      cr = cos(r),
      sr = sin(r);
    const a = -t * (1 - w) + 0.22 * w - flex,
      ca = cos(a),
      sa = sin(a);
    const arm: Transform = (x, y, z) => {
      const v = cr * y + sr * x * s;
      return torso(0.314 * s + cr * x - s * sr * y, 1.23 + v * ca + z * sa, z * ca - v * sa);
    };
    section(
      arm,
      false,
      [
        [-0.666, 0.064, 0.071, ink, 0.034],
        [-0.61, 0.086, 0.094, ink, 0.024],
        [-0.508, 0.079, 0.077, ink],
        [-0.445, 0.091, 0.092, orange],
        [-0.271, 0.084, 0.085, white],
        [-0.092, 0.106, 0.106, white],
        [0.025, 0.105, 0.112, orange],
        [0.094, 0.071, 0.082, white],
      ],
      0.44,
    );
    block(helmet, 0.273 * s, 0, 0.004, 0.046, 0.09, 0.089, orange);
  }
  section(
    helmet,
    true,
    [
      [-0.249, 0.191, 0.176, gray],
      [-0.157, 0.279, 0.248, white],
      [0.11, 0.279, 0.248, white],
      [0.195, 0.23, 0.186, white],
    ],
    0.45,
  );
  section(
    helmet,
    true,
    [
      [0.14, 0.251, 0.19, ink],
      [0.21, 0.244, 0.173, ink],
      [0.248, 0.2, 0.14, black],
    ],
    0.43,
  );
  for (const s of [-1, 1]) {
    const x = 0.086 * s;
    polygon(
      [
        [-0.026, 0.03],
        [-0.014, 0.053],
        [0.014, 0.053],
        [0.026, 0.03],
        [0.026, -0.03],
        [0.014, -0.053],
        [-0.014, -0.053],
        [-0.026, -0.03],
      ].map(([u, v]) => helmet(x + u, v, 0.25)),
      cyan,
    );
  }
  polygon(
    [
      [-0.166, 0.084],
      [-0.121, 0.126],
      [-0.067, 0.126],
      [-0.111, 0.084],
    ].map(([x, y]) => helmet(x, y, 0.25)),
    [0.24, 0.39, 0.5],
  );
}

// Position the reflected suit from the pose at the head's emission event.
export function buildAvatar(pose: Pose): ActorGeometry {
  const [, px, py, pz, angle, tilt, walk, wave, bx, bz, by, gaze] = pose;
  const data: number[] = [],
    s = sin(angle),
    a = cos(angle);
  const k = 1 / (1 + sqrt(max(0, 1 - bx * bx - by * by - bz * bz)));
  astronaut(
    (v1, v2, v3, col) => {
      for (const [x, y, localZ] of [v1, v2, v3]) {
        const z = localZ - 0.25;
        const X = x * a + z * s,
          Z = z * a - x * s,
          shrink = k * (X * bx + (y - 1.64) * by + Z * bz);
        data.push(px + X - bx * shrink, py + y - 1.64 - by * shrink, pz + Z - bz * shrink, ...col);
      }
    },
    walk,
    tilt,
    wave,
    gaze - angle,
  );
  return { vertices: new Float32Array(data), beta: [bx, by, bz] };
}
