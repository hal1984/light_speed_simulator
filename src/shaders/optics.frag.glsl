// Convert each observer-frame ray to the landscape frame before tracing it.
in vec2 uv;
out vec4 outColor;
uniform vec3 eye, X, Y, Z, beta, M, F, U;
uniform float time;
uniform samplerCube frontMap, frontDepth, waterMap, waterDepth;
uniform sampler2D glassMap, glassDepth, secondMap, secondDepth;
float sourceRatio = 1.;
float readRatio(float alpha) {
  return alpha < .12 ? 1. : exp((alpha * 255. - 128.) / 48.);
}
const vec3 sun = vec3(.36, .30, 1);
#include "moving-shadows"
// Undo the near=0.03 m, far=500 m perspective depth projection. Cubemap
// depth is axial, so divide by the largest direction cosine for path length.
float dist(float z) {
  return .0300018 / (1.00006 - z);
}
float axis(vec3 d) {
  return max(abs(d.x), max(abs(d.y), abs(d.z)));
}
vec3 sky(vec3 d) {
  float a = length(d - normalize(sun));
  vec3 c = mix(vec3(1., .945, .764), vec3(.46, .825, .988), smoothstep(-.05, .26, d.y));
  c = mix(c, vec3(.10, .43, .854), smoothstep(.15, .83, d.y));
  c += vec3(.49, .26, .045) * exp(-a * 5.) + vec3(.85, .55, .16) * exp(-a * 21.);
  return mix(c, vec3(1.7, 1.58, 1.25), 1. - smoothstep(.055, .058, a));
}
vec3 fog(vec3 c, vec3 d, float r) {
  if (r > 450.)
    return sky(d);
  if (r > 285.)
    return mix(c, sky(d), .15);
  return mix(c, vec3(.695, .864, 1.), 1. - exp(-.0048 * max(0., r - 7.)));
}
uniform vec4 pulse;
uniform float width;
// For each scattering point test the OUTBOUND distance from the saved flash
// location plus the INBOUND distance along the current viewing ray.
vec3 illuminate(vec3 color, vec3 p, float back) {
  if (pulse.w < 0.)
    return color;
  float outPath = length(p - pulse.xyz);
  float age = (pulse.w - outPath - back) / width;
  float strength = smoothstep(0., .16, age) * (1. - smoothstep(.19, 1., age));
  return color + strength * vec3(.62, .85, .98) / (1. + .014 * outPath * outPath);
}
float noise2(vec2 x) {
  vec3 p = fract(x.xyx * vec3(.1031, .1030, .0973));
  p += dot(p, p.yzx + 33.33);
  return fract((p.x + p.y) * p.z);
}
// Ripples are a small perturbation of an otherwise planar reflection. The
// underlying color stands in for transmission and absorption in shallow water.
vec3 lake(vec3 h, vec3 d, vec3 reflected, float path, float ripples) {
  float depth = clamp(1. - length((h.xz - vec2(0., 11.)) / vec2(4.6, 7.45)), 0., 1.);
  vec3 tint = mix(vec3(.18, .83, .80), vec3(.015, .49, .69), smoothstep(.0, .68, depth));
  // Fresnel power for unpolarized light incident from air on fresh water.
  // The artistic lake bed is dim, and the camera adapts to a downward gaze.
  float mu = clamp(abs(d.y), 0., 1.), n = 1.333;
  float transmitted = sqrt(1. - (1. - mu * mu) / (n * n));
  float rs = (mu - n * transmitted) / (mu + n * transmitted);
  float rp = (n * mu - transmitted) / (n * mu + transmitted);
  float fresnel = .5 * (rs * rs + rp * rp);
  float gain = 1. + 1.8 * smoothstep(.35, 1., mu);
  // Only the base and sun glints receive the local shadow. Reflected light
  // already carries the illumination of the surface at its point of origin.
  float shade = movingShadow(h, path);
  vec3 base = tint * mix(vec3(1.), vec3(.32, .48, .64), shade);
  vec3 c = gain *
           sqrt(mix(base * base * (.42 - .399 * smoothstep(.30, 1., mu)), reflected * reflected, fresnel));
  vec2 grid = h.xz * vec2(5., 29.);
  float jitter = noise2(floor(grid + vec2(.5 * floor(grid.y), 0.)));
  float glint = pow(max(0., cos(time * 1.6 + jitter * 43.)), 4.) * step(.74, jitter);
  float a = length(reflect(d, vec3(0, 1, 0)) - normalize(sun));
  c += vec3(.80, .97, 1.) * (.06 * ripples + (1. - shade) * glint * (.14 + 1.12 * exp(-a * a * 56.)));
  return illuminate(c, h, path);
}
// The lower reflected camera covers both possible orders of the two bounces.
// Its image plane spans world heights [-2.92, 2.92].
vec3 doubleReflection(vec2 local, vec3 direction) {
  vec2 texel = .5 + .5 * local / vec2(.9, 2.92);
  float r = dist(texture(secondDepth, texel).r) / abs(dot(direction, F));
  vec4 hit = texture(secondMap, texel);
  sourceRatio = readRatio(hit.a);
  vec3 virtualEye = vec3(eye.x, -eye.y, eye.z) + 2. * dot(M - eye, F) * F;
  return fog(sunShade(hit.rgb, virtualEye + direction * r, r), direction, r);
}
vec3 glass(vec2 m, vec3 d) {
  vec2 tc = .5 + .5 * m;
  vec3 dm = reflect(d, F), origin = eye + 2. * dot(M - eye, F) * F;
  float r = dist(texture(glassDepth, tc).r) / dot(d, F);
  vec4 hit = texture(glassMap, tc);
  sourceRatio = readRatio(hit.a);
  vec3 c = fog(sunShade(hit.rgb, origin + dm * r, r), dm, r);
  float l = -eye.y / dm.y;
  if (l > 0. && l < r) {
    vec3 reflected = doubleReflection(vec2(m.x * .9, -(1.56 + m.y * 1.36)), reflect(dm, vec3(0, 1, 0)));
    c = lake(origin + dm * l, dm, reflected, l, 0.);
  } else if (r < 100.)
    c = illuminate(c, origin + dm * r, r);
  return c * vec3(.94, .98, 1.) + vec3(.025, .025, .04);
}
vec3 traceWorld(vec3 d) {
  float r = dist(texture(frontDepth, d).r) / axis(d);
  vec4 primary = texture(frontMap, d);
  sourceRatio = readRatio(primary.a);
  vec3 color = fog(primary.rgb, d, r);
  float t = dot(M - eye, F) / dot(d, F);
  vec3 q = eye + t * d - M;
  vec2 m = vec2(dot(q, U) / .9, q.y / 1.36);
  if (t > 0. && t < r && dot(d, F) > 0. && max(abs(m.x), abs(m.y)) < 1.)
    return glass(m, d);
  float l = -eye.y / d.y;
  if (l > 0. && l < r) {
    vec3 h = eye + d * l;
    vec3 w = reflect(d, vec3(0, 1, 0)), below = vec3(eye.x, -eye.y, eye.z);
    float phase = time * 1.35;
    float ripples =
        sin(h.z * 29. + phase + sin(h.x * 3. + phase)) + sin(h.x * 5. - phase * .9 + h.z * 51.) * .55;
    vec3 wr =
        normalize(w + vec3(.002 * cos(h.z * 15. + phase), .007 * ripples, 0.) * smoothstep(.02, .2, w.y));
    float rw = dist(texture(waterDepth, wr).r) / axis(wr);
    vec4 secondary = texture(waterMap, wr);
    sourceRatio = readRatio(secondary.a);
    vec3 p = below + wr * rw;
    vec3 waterColor = fog(sunShade(secondary.rgb, p, rw), wr, rw);
    if (rw < 100.)
      waterColor = illuminate(waterColor, p, rw);
    float mt = dot(M - below, F) / dot(wr, F);
    vec3 hit = below + mt * wr;
    vec2 local = vec2(dot(hit - M, U), hit.y);
    if (mt > l && mt < rw && dot(wr, F) > 0. && abs(local.x) < .90 && abs(local.y - M.y) < 1.36)
      waterColor = doubleReflection(local, reflect(wr, F));
    return lake(h, d, waterColor, l, ripples * .24);
  }
  vec3 p = eye + d * r;
  return r < 100. ? illuminate(sunShade(color, p, r), p, r) : color;
}
uniform highp sampler2D spectrum;
vec3 transformRow(float x, int row) {
  int col = int(x);
  return mix(texelFetch(spectrum, ivec2(col, row), 0).rgb, texelFetch(spectrum, ivec2(col + 1, row), 0).rgb,
             fract(x));
}
vec3 shiftLight(vec3 color, float D, float forwardD) {
  if (abs(D - 1.) < .00001 && abs(forwardD - 1.) < .00001)
    return color;
  float index = clamp(256. + 112. * log(D), 0., 511.99);
  vec3 light = pow(max(vec3(0.), color), vec3(2.2));
  vec3 shifted =
      max(vec3(0.), light * mat3(transformRow(index, 0), transformRow(index, 1), transformRow(index, 2)));
  // A display cannot show the physical dynamic range. Meter on the center
  // and compress highlights, keeping the directional brightness differences.
  float exposure = clamp(pow(forwardD, -3.65), .012, 160.);
  vec3 film = shifted * exposure;
  vec3 soft = film / (film + .48);
  float blend = smoothstep(.0, .48, abs(log(forwardD)) + abs(log(D)) * .5);
  return pow(mix(film, soft, blend), vec3(1. / 2.2));
}
void main() {
  vec3 n = normalize(Z + uv.x * X + uv.y * Y);
  // Reverse a photon from the observer into the terrain's rest frame.
  // n points towards the source, opposite to photon propagation. Boost
  // (-1,n) to obtain the past-directed null ray in landscape coordinates.
  float g = inversesqrt(1. - dot(beta, beta)), b = dot(n, beta);
  vec3 d = normalize(n + beta * (g * g / (g + 1.) * b - g));
  vec3 c = traceWorld(d);
  // D = observed frequency / rest frequency. Both velocities matter.
  float D = sourceRatio / (g * (1. - b));
  c = shiftLight(c, D, 1. / (g * (1. - dot(Z, beta))));
  outColor = vec4(c, 1.);
}
