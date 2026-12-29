uniform highp sampler2DArray history;
uniform float weights[EXPOSURE_SAMPLES];
out vec4 outColor;

void main() {
  vec3 light = vec3(0.);
  ivec2 pixel = ivec2(gl_FragCoord.xy);
  for (int layer = 0; layer < EXPOSURE_SAMPLES; layer++) {
    float weight = weights[layer];
    if (weight > 0.) {
      vec3 color = texelFetch(history, ivec3(pixel, layer), 0).rgb;
      light += weight * pow(color, vec3(2.2));
    }
  }
  outColor = vec4(pow(light, vec3(1. / 2.2)), 1.);
}
