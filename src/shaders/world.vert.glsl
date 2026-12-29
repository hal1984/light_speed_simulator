// Project meters onto a cubemap face or an off-axis mirror image plane.
layout(location = 0) in vec3 point;
layout(location = 1) in vec3 col;
out vec3 p, rgb;
uniform vec3 eye, X, Y, Z;
void main() {
  p = point;
  rgb = col;
  vec3 v = p - eye;
  float z = dot(Z, v);
  gl_Position = vec4(dot(X, v), dot(Y, v), 1.00012 * z - .0600036, z);
}
