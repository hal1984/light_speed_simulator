import { mul } from "./math";
import type { Transform, TriangleWriter, Vec3 } from "./math";

type Section = [depth: number, halfWidth: number, halfHeight: number, offset?: number];

// Local coordinates are in metres, with Y up and the face towards +Z.
export function walkingRobot(add: TriangleWriter, phase: number) {
  const { PI, sin, cos, hypot, sqrt, atan2 } = Math;
  const tau = 2 * PI;
  const cycle = (((phase / tau) % 1) + 1) % 1;
  const stride = 1.3;
  const stance = 0.6;
  const orange: Vec3 = [1, 0.49, 0.086];
  const amber: Vec3 = [1, 0.65, 0.19];
  const burnt: Vec3 = [0.88, 0.295, 0.061];
  const dark: Vec3 = [0.145, 0.193, 0.225];
  const sole: Vec3 = [0.085, 0.118, 0.145];
  const glass: Vec3 = [0.058, 0.136, 0.176];
  const cyan: Vec3 = [0.3, 0.98, 1];

  function polygon(points: Vec3[], color: Vec3, shade = 1) {
    const tinted = mul(color, shade);
    for (let i = 2; i < points.length; i++) {
      add(points[0], points[i - 1], points[i], tinted);
    }
  }

  // Cut corners into each X/Y or X/Z section. Keeping this vertex order
  // lets the renderer match the same triangles across different poses.
  function shell(transform: Transform, front: boolean, sections: [Section, ...Section[]], color: Vec3) {
    const facets = front
      ? [0.56, 0.68, 0.8, 0.89, 1, 0.96, 0.88, 0.73]
      : [0.69, 0.74, 0.83, 0.91, 0.99, 0.95, 0.88, 0.77];
    let previous: Vec3[] | undefined;
    for (const [at, width, depth, offset = 0] of sections) {
      const x = width * 0.73;
      const d = depth * 0.73;
      const ring = [
        [-x, -depth],
        [x, -depth],
        [width, -d],
        [width, d],
        [x, depth],
        [-x, depth],
        [-width, d],
        [-width, -d],
      ].map(([u, v]) => (front ? transform(u, v + offset, at) : transform(u, at, v + offset)));
      if (previous) {
        for (let j = 0; j < 8; j++) {
          const next = (j + 1) % 8;
          polygon([previous[j], previous[next], ring[next], ring[j]], color, facets[j]);
        }
      } else {
        polygon(ring, color, 0.65);
      }
      previous = ring;
    }
    if (previous) polygon(previous, color);
  }

  function box(
    transform: Transform,
    x: number,
    y: number,
    z: number,
    width: number,
    height: number,
    depth: number,
    color: Vec3,
    hiddenFace = -1,
  ) {
    const p = [
      [-1, -1, -1],
      [1, -1, -1],
      [1, 1, -1],
      [-1, 1, -1],
      [-1, -1, 1],
      [1, -1, 1],
      [1, 1, 1],
      [-1, 1, 1],
    ].map(([a, b, c]) => transform(x + a * width, y + b * height, z + c * depth));
    const faces = [
      [0, 1, 2, 3],
      [0, 3, 7, 4],
      [1, 2, 6, 5],
      [0, 1, 5, 4],
      [2, 3, 7, 6],
      [4, 5, 6, 7],
    ];
    const shades = [0.7, 0.83, 0.74, 0.58, 1, 0.96];
    faces.forEach((face, i) => {
      if (i !== hiddenFace)
        polygon(
          face.map((j) => p[j]),
          color,
          shades[i],
        );
    });
  }

  // Turn a local downward axis onto an articulated segment in the Y/Z plane.
  function hinge(origin: Vec3, angle: number): Transform {
    const c = cos(angle);
    const s = sin(angle);
    return (x, y, z) => [origin[0] + x, origin[1] + y * c + z * s, origin[2] - y * s + z * c];
  }

  const hipY = 0.795 - 0.014 * cos(4 * PI * cycle);
  const hipZ = -0.022;
  const sway = 0.02 * cos(tau * (cycle - 0.26));
  const body = hinge([sway, hipY, hipZ], -0.085);
  const head = hinge(body(0, 0.555, 0.033), 0.07 + 0.04 * sin(2 * tau * cycle));

  shell(
    body,
    false,
    [
      [-0.04, 0.154, 0.102],
      [0.086, 0.172, 0.115],
    ],
    dark,
  );
  shell(
    body,
    false,
    [
      [0.066, 0.159, 0.1],
      [0.367, 0.242, 0.139],
      [0.471, 0.181, 0.116],
    ],
    orange,
  );
  box(body, 0, 0.49, 0.01, 0.072, 0.029, 0.067, dark);
  polygon(
    [
      [-0.094, 0.242],
      [0.094, 0.242],
      [0.094, 0.323],
      [-0.094, 0.323],
    ].map(([x, y]) => body(x, y, 0.151)),
    burnt,
  );
  polygon(
    [
      [-0.064, 0.291],
      [-0.057, 0.301],
      [0.064, 0.301],
      [0.064, 0.291],
    ].map(([x, y]) => body(x, y, 0.152)),
    amber,
  );

  for (const side of [-1, 1]) {
    const t = (cycle + (side === 1 ? 0.5 : 0)) % 1;
    const u = Math.max(0, (t - stance) / (1 - stance));
    // The local backward speed cancels the 1.30 m that the body travels
    // per cycle. During swing, ease the foot forward by one full stride.
    const blend = u * u * u * (10 + u * (-15 + 6 * u));
    const footZ = stride * (stance / 2 - t + blend) - 0.035;
    const lift = 0.142 * sin(PI * u) ** 2;
    const pitch = 0.23 * sin(2 * PI * u) * sin(PI * u);
    const footX = 0.133 * side;
    const ankle = [footX, 0.087 + lift, footZ];
    const hip: Vec3 = [sway * 0.65 + 0.131 * side, hipY - 0.025, hipZ];
    const footC = cos(pitch);
    const footS = sin(pitch);
    const foot: Transform = (x, y, z) => [
      footX + x,
      lift + y * footC - (z - 0.035) * footS,
      footZ + (z - 0.035) * footC + y * footS + 0.035,
    ];
    shell(
      foot,
      false,
      [
        [0, 0.081, 0.134, 0.035],
        [0.034, 0.084, 0.135, 0.035],
      ],
      sole,
    );
    box(foot, 0, 0.056, 0.031, 0.073, 0.027, 0.112, burnt, 3);
    polygon(
      [
        [-0.054, 0.081, 0.095],
        [0.054, 0.081, 0.095],
        [0.044, 0.079, 0.145],
        [-0.044, 0.079, 0.145],
      ].map(([x, y, z]) => foot(x, y + 0.004, z - 0.006)),
      amber,
    );

    // Solve the two-link leg in the sagittal plane, bending the knee forward.
    const dy = ankle[1] - hip[1];
    const dz = ankle[2] - hip[2];
    const reach = hypot(dy, dz);
    const upper = 0.408;
    const lower = 0.405;
    const along = (upper * upper - lower * lower + reach * reach) / (2 * reach);
    const forward = sqrt(Math.max(0, upper * upper - along * along));
    const knee: Vec3 = [
      (hip[0] + ankle[0]) / 2,
      hip[1] + (dy * along + dz * forward) / reach,
      hip[2] + (dz * along - dy * forward) / reach,
    ];
    const thigh = hinge(hip, atan2(knee[2] - hip[2], hip[1] - knee[1]));
    const shin = hinge(knee, atan2(ankle[2] - knee[2], knee[1] - ankle[1]));
    box(thigh, 0, -upper * 0.47, 0, 0.071, upper * 0.47, 0.07, orange);
    box(shin, 0, -lower * 0.53, 0, 0.063, lower * 0.47, 0.066, burnt);
    box(shin, 0, -0.035, 0.012, 0.075, 0.052, 0.072, dark);
    polygon(
      [
        [-0.041, -0.2],
        [0.041, -0.2],
        [0.048, -0.105],
        [-0.048, -0.105],
      ].map(([x, y]) => shin(x, y, 0.067)),
      amber,
    );

    // Arms move out of phase with the legs and soften the swing at the elbow.
    const swing = -0.47 * cos(tau * (t - 0.05));
    const shoulder = body(side * 0.265, 0.362, -0.012);
    const arm = hinge(shoulder, swing);
    const forearm = hinge(arm(0, -0.224, 0), swing + 0.36 + 0.1 * sin(tau * t));
    box(arm, 0, -0.009, 0, 0.079, 0.078, 0.08, burnt);
    box(arm, 0, -0.13, 0, 0.057, 0.107, 0.059, orange);
    box(forearm, 0, -0.083, 0, 0.062, 0.094, 0.062, amber);
    box(forearm, 0, -0.207, 0.008, 0.053, 0.049, 0.053, dark);

    box(head, side * 0.222, 0.106, -0.006, 0.038, 0.064, 0.064, burnt, side > 0 ? 1 : 2);
    polygon(
      [
        [-0.037, 0.127],
        [-0.026, 0.149],
        [0.024, 0.149],
        [0.037, 0.127],
        [0.037, 0.087],
        [0.023, 0.074],
        [-0.023, 0.074],
        [-0.037, 0.087],
      ].map(([x, y]) => head(side * 0.081 + x, y, 0.167)),
      cyan,
    );
  }

  shell(
    head,
    true,
    [
      [-0.157, 0.174, 0.123, 0.114],
      [-0.087, 0.228, 0.16, 0.115],
      [0.115, 0.216, 0.143, 0.113],
    ],
    orange,
  );
  shell(
    head,
    true,
    [
      [0.112, 0.201, 0.125, 0.106],
      [0.164, 0.176, 0.103, 0.107],
    ],
    glass,
  );
  polygon(
    [
      [-0.035, 0.061],
      [0.035, 0.061],
      [0.028, 0.049],
      [0.014, 0.043],
      [-0.014, 0.043],
      [-0.028, 0.049],
    ].map(([x, y]) => head(x, y, 0.167)),
    cyan,
    0.89,
  );
  polygon(
    [
      [-0.151, 0.158],
      [-0.127, 0.184],
      [-0.08, 0.184],
      [-0.106, 0.158],
    ].map(([x, y]) => head(x, y, 0.166)),
    [0.24, 0.38, 0.43],
  );
}
