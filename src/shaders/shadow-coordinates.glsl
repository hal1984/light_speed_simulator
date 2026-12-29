// Shared world-to-light projection. The shadow map is centered at z = 9 m.
vec3 shadowCoords(vec3 p) {
  vec3 l = normalize(vec3(.36, .30, 1)), a = normalize(vec3(1., 0., -.36)), b = cross(l, a);
  p.z -= 9.;
  return vec3(dot(p, a) / 29., dot(p, b) / 16., -dot(p, l) / 50.);
}
