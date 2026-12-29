import { clamp, cross, dot, min, mul } from "./math";
import type { Vec3 } from "./math";

// Three display primaries do not uniquely identify a spectrum. Assume a
// daylight-like Planck radiator at 5800 K times a smooth reflectance curve.
// Beyond the visible range, blend towards a neutral reflectance of the same
// luminance. Infrared and ultraviolet colors are therefore estimates.
//
// Table 1, Wyman, Sloan & Shirley (2013), https://cwyman.org/papers/jcgt13_xyzApprox.pdf
// This fit models the CIE 1931 2-degree observer, with wavelengths in nm.
function cie(w: number): Vec3 {
  const lobe = (center: number, left: number, right: number) =>
    Math.exp(-0.5 * ((w - center) * (w < center ? left : right)) ** 2);
  return [
    0.362 * lobe(442, 0.0624, 0.0374) +
      1.056 * lobe(599.8, 0.0264, 0.0323) -
      0.065 * lobe(501.1, 0.049, 0.0382),
    0.821 * lobe(568.8, 0.0213, 0.0247) + 0.286 * lobe(530.9, 0.0613, 0.0322),
    1.217 * lobe(437, 0.0845, 0.0278) + 0.681 * lobe(459, 0.0385, 0.0725),
  ];
}
function response(D: number): [Vec3, Vec3, Vec3] {
  const channels: [Vec3, Vec3, Vec3] = [
    [0, 0, 0],
    [0, 0, 0],
    [0, 0, 0],
  ];
  // D is observed frequency divided by rest frequency. The spectral radiance
  // at observed wavelength w is D^5 L_rest(D w). Planck's inverse fifth power
  // cancels that D^5 exactly. The exponential still depends on D.
  for (let w = 380; w <= 780; w += 5) {
    const rest = w * D,
      light = (550 / w) ** 5 / Math.expm1(1.438777e7 / (5800 * rest));
    const [x, y, z] = cie(w);
    const primary = [
      3.2406 * x - 1.5372 * y - 0.4986 * z,
      -0.9689 * x + 1.8758 * y + 0.0415 * z,
      0.0557 * x - 0.204 * y + 1.057 * z,
    ];
    const r = 1 / (1 + Math.exp((583 - rest) / 12)),
      b = 1 / (1 + Math.exp((rest - 499) / 12));
    const neutral = [0.2126, 0.7152, 0.0722],
      visible = [r, 1 - r - b, b];
    const fade = clamp(min((rest - 350) / 90, (730 - rest) / 95), 0, 1);
    for (let i = 0; i < 3; i++)
      for (let j = 0; j < 3; j++)
        channels[i][j] += light * primary[i] * (neutral[j] + fade * (visible[j] - neutral[j]));
  }
  return channels;
}
export function createSpectrum(gl: WebGL2RenderingContext) {
  const T = gl.TEXTURE_2D;
  // Calibrate the three bases to the unshifted scene. Precompute matrices
  // for logarithmic frequency ratios, interpolated without floating-point
  // filtering extensions. At D=1 this is exactly the identity transform.
  const base = response(1),
    det = dot(base[0], cross(base[1], base[2]));
  const inverseColumns = base.map((_, i) => mul(cross(base[(i + 1) % 3], base[(i + 2) % 3]), 1 / det));
  const data = new Float32Array(513 * 3 * 4);
  for (let i = 0; i <= 512; i++) {
    const matrix = response(Math.exp((i - 256) / 112));
    for (let j = 0; j < 3; j++)
      for (let k = 0; k < 3; k++) data[(j * 513 + i) * 4 + k] = dot(matrix[j], inverseColumns[k]);
  }
  const texture = gl.createTexture();
  if (!texture) throw Error("Could not create the spectrum texture.");
  gl.bindTexture(T, texture);
  gl.texImage2D(T, 0, gl.RGBA32F, 513, 3, 0, gl.RGBA, gl.FLOAT, data);
  for (const p of [gl.TEXTURE_MIN_FILTER, gl.TEXTURE_MAG_FILTER]) gl.texParameteri(T, p, gl.NEAREST);
  return texture;
}
