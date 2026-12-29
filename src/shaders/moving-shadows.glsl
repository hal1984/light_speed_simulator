// Follow a ray from the receiver toward the sun. At distance s the light
// would have been blocked (cameraPath + s) optical meters ago. Query both
// characters at that event, even when the ray reached us via a mirror.
uniform highp sampler2D historyMap;
uniform float historyStep;

vec4 history(float column, int row) {
  int i = int(column);
  return mix(texelFetch(historyMap, ivec2(i, row), 0),
             texelFetch(historyMap, ivec2(i + 1, row), 0), fract(column));
}

float limb(vec3 p, vec3 a, vec3 b) {
  vec3 axis = b - a;
  return length(p - a - axis * clamp(dot(p - a, axis) / dot(axis, axis), 0., 1.));
}

// Use articulated capsules for the shadow only. They let a single ray test
// different moments along a limb without drawing a mesh for each moment.
float bodyDistance(vec3 p, float column, bool suit) {
  vec4 frame = history(column, suit ? 2 : 0);
  vec2 rel = p.xz - frame.xy;
  float bound = length(rel) - (suit ? 1.10 : .64);
  if (bound > .15) return bound;

  // Interpolation between two headings can shorten the basis. Renormalize
  // before measuring the distance in the character's local frame.
  frame.zw /= max(.0001, length(frame.zw));
  vec4 pose = history(column, suit ? 3 : 1);
  vec3 q = vec3(dot(rel, vec2(frame.w, -frame.z)), p.y - (suit ? pose.x : -.065),
                dot(rel, frame.zw));
  float d = limb(q, vec3(0., .80, 0.), vec3(0., 1.18, 0.)) - (suit ? .224 : .17);
  d = min(d, length(q - vec3(0., suit ? 1.64 : 1.45, .03)) - (suit ? .26 : .19));
  for (int i = 0; i < 2; ++i) {
    float side = float(i) * 2. - 1.;
    float stride = suit ? side * .28 * pose.y : pose[i];
    vec3 ankle = vec3(side * .133, .08, stride);
    vec3 hip = vec3(ankle.x, .76, 0.);
    d = min(d, limb(q, hip, ankle) - (suit ? .108 : .079));
    vec3 shoulder = vec3(side * (suit ? .314 : .265), suit ? 1.23 : 1.16, 0.);
    vec3 hand = shoulder + vec3(.034 * side, suit ? -.58 : -.43,
                                suit ? -stride : side * pose.z);
    if (suit && i == 1) hand = shoulder + vec3(.63 * pose.z, -.63 * pose.w, -.06 * pose.y);
    d = min(d, limb(q, shoulder, hand) - (suit ? .095 : .067));
  }
  return d;
}

float movingShadow(vec3 p, float cameraPath) {
  if (p.y > .22 || p.y < -.35 || cameraPath > 54.) return 0.;
  vec3 towardSun = normalize(sun);
  float nearEdge = 1.;
  float s = .025;
  for (int stepIndex = 0; stepIndex < 52; stepIndex++) {
    vec3 q = p + towardSun * s;
    if (q.y > 2.16) break;
    float column = (cameraPath + s) / historyStep;
    float d = min(bodyDistance(q, column, false), bodyDistance(q, column, true));
    nearEdge = min(nearEdge, d);
    if (nearEdge < -.024) break;
    // The blocker can move toward the ray sample as we travel into the past.
    // Halve large steps, then resolve hands, feet and edges more finely.
    s += max(.055, d * .48);
  }
  return 1. - smoothstep(-.024, .044, nearEdge);
}

vec3 sunShade(vec3 color, vec3 p, float cameraPath) {
  return color * mix(vec3(1.), vec3(.50, .64, .79), movingShadow(p, cameraPath));
}
