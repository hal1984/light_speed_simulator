import assert from "node:assert/strict";
import { test } from "node:test";
import { runnerImport } from "vite";

// Load the actual TypeScript modules without a browser or another test framework.
const { createObserver, SI_LIGHT_SPEED } = (await runnerImport("./src/observer.ts")).module;
const { createRobotMotion } = (await runnerImport("./src/robot-motion.ts")).module;
const { mirrorNormal } = (await runnerImport("./src/scene.ts")).module;
const idle = { keys: new Set(), heldHeading: null, joyX: 0, joyY: 0 };

test("turning in place preserves the feet and shadow throughout the recorded history", () => {
  const eye = createObserver([]);
  eye.place("shadow");
  eye.setSpeed(4);
  eye.update(1 / 60, idle);
  const pose = eye.poseAtRange(0);
  eye.turn(Math.PI, 0);
  eye.update(1 / 60, idle);
  assert.notEqual(eye.poseAtRange(0)[11], pose[11]);
  eye.turn(-Math.PI, 0);
  eye.update(1 / 60, idle);
  for (const distance of [0, 0.025, 0.065, 0.1, 0.135]) {
    // Sample time and helmet heading may differ. The suit must stay put.
    assert.deepEqual(eye.poseAtRange(distance).slice(1, 11), pose.slice(1, 11));
  }
});

test("a wave reaches the mirror and water views after their separate round trips", () => {
  for (const [view, distance] of [
    ["mirror", 4.5],
    ["lake", 3.28],
  ]) {
    const eye = createObserver([]);
    eye.place(view);
    const virtualEye =
      view === "lake"
        ? [eye.eye[0], -eye.eye[1], eye.eye[2]]
        : eye.eye.map((x, i) => x + distance * mirrorNormal[i]);
    eye.update(0.01, idle);
    assert.equal(eye.flash(), 0.4);
    const step = distance / eye.c / 100;
    for (let i = 0; i < 99; ++i) eye.update(step, idle);
    assert.equal(eye.emission(virtualEye)[7], 0);
    eye.update(2 * step, idle);
    assert.ok(eye.emission(virtualEye)[7] > 0);
  }
});

test("an in-flight pulse preserves distance when the slider changes", () => {
  const eye = createObserver([]);
  eye.flash();
  eye.update(0.1, idle);
  eye.setSpeed(10);
  eye.update(0.1, idle);
  assert.equal(eye.optical - eye.pulse.start, 1.5);
});

test("each robot center lies on the receiving eye's past light cone", () => {
  const camera = [0, 1.81, 0];
  for (const c of [0.01, 4, 5, SI_LIGHT_SPEED]) {
    const robot = createRobotMotion();
    robot.setRate(0, 0, c);
    const { center, delaySeconds } = robot.sample(camera, 0, 0);
    const distance = Math.hypot(...center.map((x, i) => x - camera[i]));
    assert.ok(Math.abs(distance - delaySeconds * c) < 0.00025);
  }
});

test("the speed cap and proper-time interval hold at the lowest light speed", () => {
  const eye = createObserver([]);
  eye.setSpeed(0.01);
  const run = { ...idle, keys: new Set(["KeyW", "ShiftLeft"]) };
  for (let i = 0; i < 60; i++) {
    const before = eye.clock;
    const speed = eye.update(1 / 60, run);
    assert.ok(speed <= 0.95 * eye.c + 1e-12);
    const proper = (eye.clock - before) * Math.sqrt(1 - (speed / eye.c) ** 2);
    assert.ok(Math.abs(proper - 1 / 60) < 1e-11);
  }
});
