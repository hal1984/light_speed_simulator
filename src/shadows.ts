import { cos, max, PI, sin, sqrt } from "./math";
import type { Observer } from "./observer";
import type { RobotMotion } from "./robot-motion";

// One column per 6.25 cm of optical path, independent of frame rate and c.
// Rows contain the two moving coordinate frames, foot positions and suit pose.
// The ray tracer reads them backwards from the instant of observation.
const samples = 1024;
const spacing = 1 / 16;

function foot(phase: number) {
  // Match the stance and swing intervals in walkingRobot.
  const t = phase % 1;
  const u = max(0, (t - 0.6) / 0.4);
  const blend = u ** 3 * (10 + u * (-15 + 6 * u));
  return 1.3 * (0.3 - t + blend) - 0.035;
}

export function createShadowHistory(gl: WebGL2RenderingContext, robot: RobotMotion) {
  const map = gl.createTexture();
  if (!map) throw Error("Unable to allocate shadow history.");
  const data = new Float32Array(samples * 4 * 4);
  const row = samples * 4;
  const target = gl.TEXTURE_2D;
  gl.bindTexture(target, map);
  gl.texStorage2D(target, 1, gl.RGBA32F, samples, 4);
  gl.texParameteri(target, gl.TEXTURE_MIN_FILTER, gl.NEAREST);
  gl.texParameteri(target, gl.TEXTURE_MAG_FILTER, gl.NEAREST);

  function update(observer: Observer) {
    for (let i = 0; i < samples; i++) {
      const range = spacing * i;
      const b = robot.shadowPose(observer.optical, range);
      const [, x, y, z, yaw, , step, wave] = observer.poseAtRange(range);
      const reach = 0.092 + 2.42 * wave;
      const shrink = sqrt(1 - b.rate ** 2);
      const arm = 0.19 * cos(2 * PI * (b.cycle - 0.05));
      const fx = sin(yaw),
        fz = cos(yaw);
      // The backpack and boots sit 25 cm behind the eye.
      data.set([b.x, b.z, b.fx, b.fz], i * 4);
      data.set([foot(b.cycle) * shrink, foot(b.cycle + 0.5) * shrink, arm, 0], row + i * 4);
      data.set([x - 0.25 * fx, z - 0.25 * fz, fx, fz], 2 * row + i * 4);
      data.set([y - 1.64, step, sin(reach), cos(reach)], 3 * row + i * 4);
    }
    gl.bindTexture(target, map);
    gl.texSubImage2D(target, 0, 0, 0, samples, 4, gl.RGBA, gl.FLOAT, data);
    return map;
  }
  return { update, spacing };
}
