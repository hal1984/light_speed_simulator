// Rasterize the static land in the sun's orthographic view.
layout(location = 0) in vec3 point;
#include "shadow-coordinates"
void main() {
  gl_Position = vec4(shadowCoords(point), 1.);
}
