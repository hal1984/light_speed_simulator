// Encode display RGB and the emitter Doppler ratio in each view texture.
in vec3 p, rgb;
uniform vec4 clipPlane;
uniform sampler2D shadows;
uniform float actor;
uniform vec3 eye, emitter;
out vec4 outColor;
#include "shadow-coordinates"
void main() {
  if (dot(vec4(p, 1.), clipPlane) < 0.)
    discard;
  vec3 c = rgb;
  vec3 s = shadowCoords(p) * .5 + .5;
  if (actor < .5 &&
      !(p.y > .18 && (length(p.xz - vec2(-4.65, 7.13)) < 1.49 || length(p.xz - vec2(-1.08, 9.25)) < 1.05 ||
                      length(p.xz - vec2(5., 7.65)) < 1.2)) &&
      all(lessThan(abs(s - .5), vec3(.497)))) {
    vec3 n = normalize(cross(dFdx(p), dFdy(p)));
    float bias = .00055 + .00080 * (1. - abs(dot(n, normalize(vec3(.36, .30, 1)))));
    float occ = 0.;
    for (int j = -1; j <= 1; j++)
      for (int i = -1; i <= 1; i++)
        occ += float(texture(shadows, s.xy + vec2(i, j) / 2048.).r < s.z - bias);
    c *= mix(vec3(1.), vec3(.66, .78, .9), occ / 9.);
  }
  if (p.y < .19) {
    float contact = min(length(p.xz - vec2(5., 7.65)), length(p.xz - vec2(-4.65, 7.13)) - .58);
    c *= mix(vec3(.50, .62, .75), vec3(1.), smoothstep(.42, 1.55, contact));
  }
  // A stationary plane mirror preserves laboratory frequency. From a
  // virtual eye, p-eye points along the final leg towards the emitter.
  // Encode its log frequency ratio in alpha, with 128 meaning no shift.
  float code = 128.;
  if (actor > .5) {
    float sourceD = sqrt(1. - dot(emitter, emitter)) / (1. + dot(emitter, normalize(p - eye)));
    code += 48. * log(sourceD);
  }
  outColor = vec4(c, code / 255.);
}
