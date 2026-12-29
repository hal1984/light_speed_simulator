// Distances are in meters in the landscape frame. The camera starts facing +Z,
// with +X to its right and +Y above. Authored colors use display RGB.
export type Vec2 = [number, number];
export type Vec3 = [number, number, number];
export type Vec4 = [number, number, number, number];
export type ViewAxes = [right: Vec3, up: Vec3, forward: Vec3];
export type Color = Vec3 | string;
export type TriangleWriter = (a: Vec3, b: Vec3, c: Vec3, color: Vec3) => void;
export type Transform = (x: number, y: number, z: number) => Vec3;

export interface ActorGeometry {
  // Interleaved XYZ and RGB, three vertices per triangle.
  vertices: Float32Array;
  beta: Vec3;
}

export const { sin, cos, hypot, sqrt, min, max, abs, PI } = Math;

export const clamp = (x: number, a: number, b: number) => max(a, min(x, b));

export const add = (a: Vec3, b: Vec3): Vec3 => [a[0] + b[0], a[1] + b[1], a[2] + b[2]];
export const sub = (a: Vec3, b: Vec3): Vec3 => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
export const mul = (a: Vec3, k: number): Vec3 => [a[0] * k, a[1] * k, a[2] * k];
export const dot = (a: Vec3, b: Vec3) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
export const unit = (a: Vec3) => mul(a, 1 / hypot(...a));
export const cross = ([x, y, z]: Vec3, [a, b, c]: Vec3): Vec3 => [
  y * c - z * b,
  z * a - x * c,
  x * b - y * a,
];

export function rgb(color: Color): Vec3 {
  if (typeof color !== "string") return color;
  const channel = (offset: number) => parseInt(color.slice(offset, offset + 2), 16) / 255;
  return [channel(1), channel(3), channel(5)];
}
