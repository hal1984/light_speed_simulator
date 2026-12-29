import { add, cos, dot, max, min, mul, PI, rgb, sin, sqrt, sub, unit } from "./math";
import type { Color, Vec2, Vec3 } from "./math";

export type Obstacle = [x: number, z: number, radius: number];

// Mirror center, backward normal and horizontal axis in landscape coordinates.
// The half extents also define the glass mask in the ray pass.
export const mirrorCenter: Vec3 = [3.35, 1.56, 11];
export const mirrorNormal = unit([mirrorCenter[0], 0, mirrorCenter[2]]);
export const mirrorRight: Vec3 = [mirrorNormal[2], 0, -mirrorNormal[0]];
export const mirrorHalfWidth = 0.9;
export const mirrorHalfHeight = 1.36;
export const worldUp: Vec3 = [0, 1, 0];
const sun = unit([0.36, 0.3, 1]);

// Generate static geometry and its collision circles in the same authored order.
export function createLandscape(): { vertices: number[]; obstacles: Obstacle[] } {
  const vertices: number[] = [],
    obstacles: Obstacle[] = [];
  function obstacle(x: number, z: number, r: number) {
    obstacles.push([x, z, r]);
  }
  function tri(a: Vec3, b: Vec3, c: Vec3, tint: Color) {
    const col = rgb(tint);
    for (const v of [a, b, c]) vertices.push(...v, ...col);
  }
  function quad(a: Vec3, b: Vec3, c: Vec3, d: Vec3, k: Color) {
    tri(a, b, c, k);
    tri(c, d, a, k);
  }

  function mountains() {
    // Each concentric ridge has a separate elevation profile and triangulation.
    const circle = Math.PI * 2,
      { cos, sin, max, min, abs } = Math;
    let seed = 1939;
    const rand = () => (seed = (Math.imul(1664525, seed) + 1013904223) >>> 0) / 4294967296;
    const tint = (hex: number, f = 1): Vec3 => [
      min(((hex >> 16) * f) / 255, 1),
      min((((hex >> 8) & 255) * f) / 255, 1),
      min(((hex & 255) * f) / 255, 1),
    ];
    const polar = (a: number, r: number, h: number): Vec3 => [r * sin(a), h, 9 + r * cos(a)];
    const mix = (a: Vec3, b: Vec3, f: number): Vec3 => [
      a[0] + (b[0] - a[0]) * f,
      a[1] + (b[1] - a[1]) * f,
      a[2] + (b[2] - a[2]) * f,
    ];
    function face(p: Vec3, q: Vec3, s: Vec3, palette: number[]) {
      const x = q[0] - p[0],
        y = q[1] - p[1],
        z = q[2] - p[2];
      const u = s[0] - p[0],
        v = s[1] - p[1],
        w = s[2] - p[2];
      const i = y * w - z * v,
        j = z * u - x * w,
        k = x * v - y * u;
      const sun = (Math.sign(j || 1) * (0.8 * i + 0.58 * j + 0.22 * k)) / Math.hypot(i, j, k);
      tri(
        p,
        q,
        s,
        tint(palette[sun < -0.12 ? 0 : sun < 0.25 ? 1 : sun < 0.56 ? 2 : 3], 0.95 + rand() * 0.1),
      );
    }
    const ice = [0x86abd6, 0xa9d2f3, 0xe0f3ff, 0xfffcf4];
    const granite = [0x304887, 0x405e99, 0x6381af, 0x809bbc];
    const rock = [0x1d4773, 0x24587e, 0x426e89, 0x668aa1];
    const pineHill = [0x154567, 0x20556a, 0x2a6674, 0x41807d];
    const meadow = [0x245c55, 0x307465, 0x53966a, 0x88b764];
    function ridge(r: number, n: number, profile: Vec2[], rough: number, layer: number) {
      const rows: Vec3[][] = [];
      for (let i = 0; i < n; i++) {
        const a = ((i + 0.45 * (rand() - 0.5)) * circle) / n;
        let h = 0.17 + 0.053 * sin(8 * a) + 0.048 * sin(13 * a + layer) + 0.046 * sin(21 * a);
        const ang = a > Math.PI ? a - circle : a;
        for (let k = 1; k < profile.length; k++) {
          const [l, lo] = profile[k - 1],
            [b, hi] = profile[k];
          if (ang >= l && ang <= b) h = lo + ((hi - lo) * (ang - l)) / (b - l);
        }
        const peak = r * (h + rough * (rand() - 0.5));
        const d = r * (1 + 0.07 * sin(8 * a + layer) + 0.048 * (rand() - 0.5));
        const bend = 0.012 * sin(22 * a) + 0.015 * (rand() - 0.5);
        const snow = min(peak - 0.12, r * (0.168 + 0.043 * rand() + 0.015 * sin(19 * a)));
        const top = layer >= 2 ? max(0.8, peak * (layer === 2 ? 0.55 : 0.29)) : peak;
        rows.push(
          layer < 2
            ? [
                polar(a, d, top),
                polar(a + bend * 0.55, d - 0.8 * (top - snow), snow),
                polar(a + bend, d - 0.19 * r, min(snow * 0.63, r * (0.064 + 0.052 * rand()))),
                polar(a + bend * 1.6, d - 0.33 * r, -2),
              ]
            : [
                polar(a, d, top),
                polar(a + bend, d - r * 0.16, top * (0.31 + 0.36 * rand())),
                polar(a + bend * 2, layer === 3 ? 26.9 : d - 0.29 * r, layer === 3 ? 0.11 : -1),
              ],
        );
      }
      for (let i = 0; i < n; i++) {
        const p = rows[i],
          q = rows[(i + 1) % n];
        for (let k = 0; k < p.length - 1; k++) {
          const mat =
            layer >= 2
              ? layer === 2
                ? pineHill
                : meadow
              : k === 0 && max(p[0][1] - p[1][1], q[0][1] - q[1][1]) > 0.13
                ? ice
                : layer === 0 || k < 2
                  ? granite
                  : rock;
          let a = p[k],
            b = q[k],
            c = p[k + 1],
            d = q[k + 1];
          if (rand() < 0.5) [a, b, c, d] = [b, a, d, c];
          face(a, b, c, mat);
          face(b, c, d, mat);
        }
      }
      return rows;
    }
    ridge(
      257,
      192,
      [
        [-1, 0.21],
        [-0.65, 0.23],
        [-0.405, 0.273],
        [-0.31, 0.19],
        [-0.22, 0.216],
        [-0.09, 0.106],
        [0.06, 0.153],
        [0.18, 0.12],
        [0.36, 0.196],
        [0.53, 0.237],
        [0.68, 0.22],
        [1, 0.25],
      ],
      0.049,
      0,
    );
    ridge(
      154,
      230,
      [
        [-1, 0.27],
        [-0.78, 0.175],
        [-0.65, 0.246],
        [-0.552, 0.347],
        [-0.485, 0.229],
        [-0.445, 0.249],
        [-0.33, 0.142],
        [-0.249, 0.108],
        [-0.178, 0.14],
        [0.015, 0.064],
        [0.105, 0.134],
        [0.162, 0.095],
        [0.302, 0.115],
        [0.398, 0.162],
        [0.474, 0.234],
        [0.512, 0.191],
        [0.612, 0.307],
        [0.682, 0.225],
        [0.76, 0.161],
        [0.98, 0.253],
      ],
      0.037,
      1,
    );
    ridge(
      89,
      145,
      [
        [-1, 0.27],
        [-0.64, 0.225],
        [-0.45, 0.113],
        [-0.343, 0.189],
        [-0.09, 0.095],
        [0.095, 0.035],
        [0.28, 0.157],
        [0.412, 0.131],
        [0.606, 0.212],
        [1, 0.17],
      ],
      0.053,
      2,
    );
    const hills = ridge(
      47,
      113,
      [
        [-1, 0.234],
        [-0.61, 0.12],
        [-0.423, 0.196],
        [-0.202, 0.087],
        [0.04, 0.061],
        [0.16, 0.096],
        [0.343, 0.056],
        [0.683, 0.187],
        [1, 0.24],
      ],
      0.049,
      3,
    );
    // Pines grow in uneven clusters along the slopes.
    for (let i = 0; i < 460; i++) {
      const t = rand() * hills.length,
        p = hills[Math.floor(t)],
        q = hills[(Math.floor(t) + 1) % hills.length];
      const band = rand() < 0.57 ? 0 : 1,
        u = rand(),
        v = t % 1;
      const [x, y, z] = mix(mix(p[band], q[band], v), mix(p[band + 1], q[band + 1], v), u);
      const h = 1.35 + rand() ** 1.5 * 3.3,
        a = rand() * circle;
      const col = [0x104641, 0x174e48, 0x11504c, 0x236453, 0x0c3b42][Math.floor(rand() * 5)];
      for (let k = 0; k < 2; k++) {
        const pt = (b: number): Vec3 => [
          x + h * (0.218 - 0.074 * k) * cos(b),
          y - 0.64 + k * 0.43 * h,
          z + h * (0.218 - 0.074 * k) * sin(b),
        ];
        for (let j = 0; j < 4; j++) {
          const b = a + (j * circle) / 4;
          tri(
            pt(b),
            pt(b + circle / 4),
            [x, y + h * (0.68 + 0.32 * k), z],
            tint(col, 0.98 + 0.29 * cos(b + 0.42) + 0.14 * k),
          );
        }
      }
    }
    // Cloud layers sit beyond the mountain peaks.
    function cloud(a: number, h: number, w: number, height: number) {
      const r = 321;
      const point = (u: number, y: number, dr = 0) =>
        polar(a + w * u, r + dr, (h + y * height) * r * (abs(a) < 0.9 ? cos(a + w * u) / cos(a) : 1));
      const path: Vec2[] = [
        [-1, 0],
        [-0.62, 0.24],
        [-0.5, 0.57],
        [-0.19, 0.64],
        [-0.06, 0.95],
        [0.22, 1],
        [0.48, 0.39],
        [0.78, 0.25],
        [1, 0],
        [0.35, -0.17],
        [-0.27, -0.18],
      ];
      for (let j = 0; j < path.length; j++) {
        const p = path[j],
          q = path[(j + 1) % path.length];
        tri(
          point(...p),
          point(...q),
          point(0.09, 0.06, -1),
          tint(j >= 8 ? 0xcbdeee : 0xfffefa, 0.975 + rand() * 0.025),
        );
      }
    }
    cloud(-0.658, 0.355, 0.193, 0.054);
    cloud(-0.394, 0.362, 0.069, 0.011);
    cloud(-0.194, 0.266, 0.112, 0.031);
    cloud(-0.065, 0.259, 0.051, 0.011);
    cloud(0.145, 0.195, 0.053, 0.013);
    cloud(0.69, 0.362, 0.149, 0.046);
    cloud(0.53, 0.357, 0.071, 0.009);
    for (let i = 0; i < 19; i++)
      cloud(
        0.95 + rand() * (circle - 1.9),
        0.24 + 0.3 * rand(),
        0.05 + 0.14 * rand(),
        0.02 + 0.053 * rand(),
      );
    for (const [a, h, w] of [
      [-0.125, 0.226, 0.009],
      [-0.09, 0.202, 0.007],
      [-0.068, 0.217, 0.005],
      [-0.157, 0.219, 0.004],
      [0.177, 0.338, 0.006],
      [0.212, 0.35, 0.0045],
    ]) {
      const pt = (s: number, v: number) => polar(a + 1.23 * w * s, 72, 72 * (h + v * w * 1.65));
      for (const sign of [-1, 1]) {
        tri(pt(0, 0), pt(sign * 0.55, 0.42), pt(sign * 0.29, 0.49), "#263957");
        tri(pt(sign * 0.29, 0.49), pt(sign * 0.55, 0.42), pt(sign, 0.26), "#263957");
      }
    }
  }

  function lakeshore() {
    let seed = 924713;
    function rand() {
      seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
      return seed / 4294967296;
    }
    function shade(rgb: Vec3, k: number): Vec3 {
      const channel = (v: number) => Math.max(0, Math.min(1, v * k));
      return [channel(rgb[0]), channel(rgb[1]), channel(rgb[2])];
    }
    const grass: Vec3 = [0.47, 0.67, 0.19],
      sand: Vec3 = [0.77, 0.67, 0.4],
      mud: Vec3 = [0.43, 0.46, 0.29];
    function dist(x: number, z: number) {
      const a = Math.atan2((z - 11) / 7.45, x / 4.6);
      return (
        (Math.hypot(x / 4.6, (z - 11) / 7.45) - 1 - 0.026 * Math.sin(5 * a) - 0.018 * Math.cos(9 * a)) * 5.7
      );
    }
    function height(x: number, z: number) {
      const d = dist(x, z);
      if (d < -0.4) return -0.3;
      if (d < 0.4) {
        let t = (d + 0.4) / 0.8;
        t = t * t * (3 - 2 * t);
        return -0.3 + 0.47 * t;
      }
      return 0.17;
    }
    function landColor(x: number, z: number) {
      const d = dist(x, z);
      const col = d < -0.35 ? mud : d < 0.32 ? sand : grass;
      const v =
        0.96 + 0.035 * Math.sin(x * 1.7 + z * 0.8) + 0.035 * Math.cos(z * 2.1 - x * 0.9) + rand() * 0.07;
      return shade(col, v);
    }
    // Triangulated meadow, with irregular sampling.
    const n = 78,
      step = 0.82,
      grid: Vec3[][] = [];
    for (let j = 0; j <= n; j++) {
      grid[j] = [];
      for (let i = 0; i <= n; i++) {
        const x = (i - n / 2) * step + (rand() - 0.5) * step * 0.52;
        const z = 9 + (j - n / 2) * step + (rand() - 0.5) * step * 0.52;
        grid[j][i] = [x, height(x, z), z];
      }
    }
    for (let j = 0; j < n; j++)
      for (let i = 0; i < n; i++) {
        const a = grid[j][i],
          b = grid[j][i + 1],
          c = grid[j + 1][i],
          d = grid[j + 1][i + 1];
        if (Math.hypot((a[0] + d[0]) / 2, (a[2] + d[2]) / 2 - 9) > 32) continue;
        function face(p: Vec3, q: Vec3, r: Vec3) {
          tri(p, q, r, landColor((p[0] + q[0] + r[0]) / 3, (p[2] + q[2] + r[2]) / 3));
        }
        if (rand() < 0.5) {
          face(a, c, b);
          face(b, c, d);
        } else {
          face(a, c, d);
          face(a, d, b);
        }
      }
    const sun = [0.326, 0.272, 0.906];
    function facet(a: Vec3, b: Vec3, c: Vec3, col: Vec3) {
      const u = sub(b, a),
        v = sub(c, a);
      const nx = u[1] * v[2] - u[2] * v[1],
        ny = u[2] * v[0] - u[0] * v[2],
        nz = u[0] * v[1] - u[1] * v[0];
      const len = Math.hypot(nx, ny, nz) || 1;
      const light = Math.abs((nx * sun[0] + ny * sun[1] + nz * sun[2]) / len);
      tri(a, b, c, shade(col, 0.66 + 0.34 * light));
    }
    function ring(x: number, y: number, z: number, r: number, n: number, phase = 0): Vec3[] {
      return Array.from({ length: n }, (_, i): Vec3 => [
        x + r * Math.cos(phase + (i * 2 * Math.PI) / n),
        y,
        z + r * Math.sin(phase + (i * 2 * Math.PI) / n),
      ]);
    }
    function join(a: Vec3[], b: Vec3[], col: Vec3) {
      for (let i = 0; i < a.length; i++) {
        const j = (i + 1) % a.length;
        facet(a[i], b[i], a[j], col);
        facet(a[j], b[i], b[j], col);
      }
    }
    function pine(x: number, z: number, h: number) {
      const y = 0.17,
        phase = rand() * 6.28,
        sides = 7;
      join(
        ring(x, y, z, h * 0.045, sides, phase),
        ring(x, y + h * 0.68, z, h * 0.018, sides, phase),
        [0.39, 0.24, 0.12],
      );
      obstacle(x, z, h * 0.045);
      for (let k = 0; k < 4; k++) {
        const base = y + h * (0.21 + k * 0.16),
          radius = h * (0.26 - k * 0.041);
        const bottom = ring(x, base, z, radius, sides, phase + k * 0.36);
        const tip: Vec3 = [x + (rand() - 0.5) * h * 0.05, Math.min(y + h, base + h * 0.39), z];
        const col: Vec3 = [0.19 + k * 0.018, 0.39 + k * 0.025, 0.17 + k * 0.012];
        for (let i = 0; i < sides; i++)
          facet(bottom[i], tip, bottom[(i + 1) % sides], shade(col, 0.91 + rand() * 0.15));
      }
    }
    const trees: Vec2[] = [];
    function clear(x: number, z: number) {
      return (
        dist(x, z) > 1.05 &&
        Math.hypot(x + 4.5, z - 6.1) > 2.7 &&
        Math.hypot(x - 5, z - 7) > 2.8 &&
        Math.hypot(x - 3.35, z - 11) > 2.1
      );
    }
    for (const [cx, cz, count] of [
      [-11, 9, 4],
      [12, 10, 4],
      [-14, 17, 5],
      [15, 19, 5],
      [-8, 22, 4],
      [6, 24, 4],
      [-2, 27, 4],
    ]) {
      for (let k = 0; k < count; k++) {
        for (let attempt = 0; attempt < 18; attempt++) {
          const x = cx + (rand() - 0.5) * 6,
            z = cz + (rand() - 0.5) * 5;
          if (!clear(x, z) || trees.some((t) => Math.hypot(t[0] - x, t[1] - z) < 1.9)) continue;
          trees.push([x, z]);
          pine(x, z, z > 20 ? 2.3 + rand() * 1.5 : 4 + rand() * 2);
          break;
        }
      }
    }
    function rock(x: number, z: number, r: number) {
      const y = height(x, z) - 0.06,
        n = 6,
        phase = rand() * 6.28;
      const lo = ring(x, y, z, r, n, phase);
      const mid = ring(x + r * 0.12, y + r * (0.5 + rand() * 0.3), z, r * 0.76, n, phase + 0.2);
      const top: Vec3 = [x - r * 0.17, y + r * 1.04, z + r * 0.05];
      join(lo, mid, [0.49, 0.51, 0.48]);
      for (let i = 0; i < n; i++) facet(mid[i], top, mid[(i + 1) % n], [0.57, 0.58, 0.54]);
    }
    for (let k = 0; k < 28; k++) {
      const a = rand() * Math.PI * 2,
        x = Math.cos(a) * 4.6 * (1.13 + rand() * 0.19),
        z = 11 + Math.sin(a) * 7.45 * (1.09 + rand() * 0.12);
      if (
        Math.hypot(x - 3.35, z - 11) < 1.7 ||
        Math.hypot(x + 4.5, z - 6.1) < 1.7 ||
        Math.hypot(x - 5, z - 7) < 1.8
      )
        continue;
      rock(x, z, 0.12 + rand() * 0.31);
    }
    // Small grass tufts and flowers close to the observer.
    for (let k = 0; k < 330; k++) {
      const x = (rand() - 0.5) * 27,
        z = rand() * 18 - 2;
      if (dist(x, z) < 0.7 || Math.hypot(x + 4.5, z - 6.1) < 1.5 || Math.hypot(x - 5, z - 7) < 1.4)
        continue;
      const y = 0.172;
      for (let b = 0; b < 3; b++) {
        const dx = (rand() - 0.5) * 0.13,
          dz = (rand() - 0.5) * 0.13;
        tri(
          [x + dx - 0.018, y, z + dz],
          [x + dx + 0.018, y, z + dz],
          [x + dx * 2, y + 0.1 + rand() * 0.17, z + dz * 2],
          shade([0.36, 0.56, 0.14], 0.9 + rand() * 0.22),
        );
      }
      if (z < 9 && rand() < 0.19) {
        const yy = y + 0.18,
          col: Vec3 = rand() < 0.52 ? [0.97, 0.94, 0.79] : [1, 0.76, 0.13];
        for (let p = 0; p < 4; p++) {
          const a = (p * Math.PI) / 2,
            bx = x + Math.cos(a) * 0.045,
            bz = z + Math.sin(a) * 0.045;
          tri(
            [x, yy, z],
            [bx, yy + 0.018, bz],
            [x + Math.cos(a + 0.8) * 0.04, yy + 0.02, z + Math.sin(a + 0.8) * 0.04],
            col,
          );
        }
      }
    }
  }

  function box(center: Vec3, width: number, height: number, depth: number, angle: number, colors: Color[]) {
    const c = cos(angle),
      s = sin(angle),
      p: Vec3[] = [];
    for (let i = 0; i < 8; i++) {
      const x = (i & 1 ? 0.5 : -0.5) * width,
        y = (i & 2 ? 0.5 : -0.5) * height,
        z = (i & 4 ? 0.5 : -0.5) * depth;
      p.push(add(center, [c * x + s * z, y, c * z - s * x]));
    }
    [
      [0, 1, 3, 2],
      [4, 5, 7, 6],
      [1, 3, 7, 5],
      [0, 2, 6, 4],
      [2, 3, 7, 6],
      [0, 1, 5, 4],
    ].forEach(([a, b, c, d], i) => quad(p[a], p[b], p[c], p[d], colors[i]));
  }
  function objects() {
    box([-4.65, 1.21, 7.13], 2.08, 2.08, 2.08, 0.12, [
      "#ff5841",
      "#ff9970",
      "#ce2838",
      "#ff8065",
      "#ff9371",
      "#8c1834",
    ]);
    obstacle(-4.65, 7.13, 1.22);
    // Subdivided icosahedron
    const phi = (1 + sqrt(5)) / 2,
      V: Vec3[] = [],
      center: Vec3 = [5, 1.34, 7.65];
    for (let i = 0; i < 3; i++)
      for (const a of [-1, 1])
        for (const b of [-1, 1]) {
          const v: Vec3 = [0, a, b * phi];
          V.push(unit([v[i], v[(i + 1) % 3], v[(i + 2) % 3]]));
        }
    function facet(a: Vec3, b: Vec3, c: Vec3, k: number) {
      if (k) {
        const d = unit(add(a, b)),
          e = unit(add(b, c)),
          f = unit(add(c, a));
        facet(a, d, f, 0);
        facet(b, e, d, 0);
        facet(c, f, e, 0);
        facet(d, e, f, 0);
        return;
      }
      const n = unit(add(a, add(b, c))),
        light = max(0, dot(n, unit([-0.58, 0.85, 0.14]))),
        rim = max(0, dot(n, sun));
      const onSphere = (p: Vec3) => add(center, mul(p, 1.18));
      tri(onSphere(a), onSphere(b), onSphere(c), [
        0.36 + 0.44 * light + 0.28 * rim + 0.1 * n[1],
        0.22 + 0.46 * light + 0.28 * rim + 0.08 * n[1],
        0.79 + 0.24 * light + 0.16 * n[1],
      ]);
    }
    for (let i = 0; i < 12; i++)
      for (let j = 0; j < i; j++)
        for (let k = 0; k < j; k++) {
          const a = V[i],
            b = V[j],
            c = V[k];
          if (min(dot(a, b), dot(a, c), dot(c, b)) > 0.4) facet(a, b, c, 1);
        }
    obstacle(5, 7.65, 1.08);
    const mid: Vec3 = [-1.08, 2.13, 9.25],
      v: Vec3[] = [];
    for (let i = 0; i < 6; i++)
      v.push(add(mid, [1.03 * sin((i * PI) / 3 + 0.21), 0, 1.03 * cos((i * PI) / 3 + 0.21)]));
    for (let i = 0; i < 6; i++) {
      tri(
        v[i],
        v[(i + 1) % 6],
        add(mid, [0, 1.46, 0]),
        ["#ffbc0a", "#fff488", "#ffdd35", "#ffb914", "#fb9914", "#ffc20a"][i],
      );
      tri(
        v[i],
        v[(i + 1) % 6],
        add(mid, [0, -1.34, 0]),
        ["#ffab00", "#ffab06", "#ff9500", "#ef6907", "#dd5914", "#ffa509"][i],
      );
    }
    obstacle(mid[0], mid[2], 0.93);
    const frame = ["#fff2cb", "#596269", "#b49061", "#e0c397", "#fffceb", "#6f5553"],
      slate = ["#29394c", "#586373", "#34485c", "#788389", "#aabfc7", "#101e34"];
    const rail = (x: number, y: number, z: number, w: number, h: number, d: number, c: Color[]) =>
      box(
        add(add(mirrorCenter, mul(mirrorRight, x)), add(mul(mirrorNormal, z), [0, y, 0])),
        w,
        h,
        d,
        Math.atan2(mirrorNormal[0], mirrorNormal[2]),
        c,
      );
    rail(0, 0, 0.105, 2 * mirrorHalfWidth + 0.16, 2 * mirrorHalfHeight + 0.16, 0.17, slate);
    for (const i of [-1, 1]) {
      rail((mirrorHalfWidth + 0.04) * i, 0, 0, 0.08, 2 * mirrorHalfHeight + 0.16, 0.11, frame);
      rail(0, (mirrorHalfHeight + 0.04) * i, 0, 2 * mirrorHalfWidth, 0.08, 0.11, frame);
      rail(0.77 * i, -1.65, 0.085, 0.12, 0.58, 0.14, slate);
    }
    rail(0, -1.49, 0, 2.28, 0.13, 0.65, slate);
    rail(0, -1.56, 0, 2.48, 0.055, 0.78, frame);
  }
  mountains();
  lakeshore();
  objects();
  return { vertices, obstacles };
}
