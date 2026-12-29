import { element } from "./dom";
import type { Vec2, Vec3 } from "./math";
import markup from "./motion-lab.html?raw";
import { createRobotMotion } from "./robot-motion";
import "./motion-lab.css";

const lightSpeed = 4;
const cubeBeta = 0.8;
const cubeDepth = 8;
const cubeHalf = 1.5;
const cubeContraction = Math.sqrt(1 - cubeBeta ** 2);
const cubePassHalf = 1.4;
const robotEye: Vec3 = [0, 0.82, 0];
const robotBeta = 0.26;
const robotDepth = 6.09;
const robotPassHalf = 1.12;
const robotCenterOptical = robotDepth - 0.66 / robotBeta;

interface Face {
  point: (u: number, v: number) => Vec3;
  color: string;
  grid: string;
  edge: string;
}

// These wind outwards in rest space, so apparent back faces can be culled
// by checking the winding of the projected boundary in either view.
const cubeFaces: Face[] = [
  { point: (u, v) => [u, -v, -1], color: "#3dbfae", grid: "#145a59", edge: "#c2fff0" },
  { point: (u, v) => [u, v, 1], color: "#4878a0", grid: "#233b5a", edge: "#a9c7e4" },
  { point: (u, v) => [-1, v, u], color: "#ffc270", grid: "#a56028", edge: "#fff1bd" },
  { point: (u, v) => [1, v, -u], color: "#7297dc", grid: "#314e8e", edge: "#c7d9ff" },
  { point: (u, v) => [u, 1, -v], color: "#a7e8f0", grid: "#4b8aa3", edge: "#defaff" },
  { point: (u, v) => [u, -1, v], color: "#386d83", grid: "#183f56", edge: "#90bfcf" },
];

function arrivalTime(x: number, beta: number, depth: number) {
  return (x / beta + Math.hypot(x, depth) - depth) / lightSpeed;
}

const models = {
  cube: {
    start: arrivalTime(-cubePassHalf, cubeBeta, cubeDepth),
    end: arrivalTime(cubePassHalf, cubeBeta, cubeDepth),
    properties: "3 m cube · 0.80c · light at 4 m/s",
    explanation:
      "<strong>Terrell–Penrose effect.</strong> Light travel time makes the cube’s trailing face visible at the center of the pass.",
  },
  robot: {
    start: arrivalTime(-robotPassHalf, robotBeta, robotDepth),
    end: arrivalTime(robotPassHalf, robotBeta, robotDepth),
    properties: "0.26c · light at 4 m/s",
    explanation:
      "<strong>A walking stride.</strong> Light arriving together can show different moments of the same step.",
  },
};

function retardedX(k: number, y: number, z: number) {
  // For a fixed local point moving along +X, x + beta * |position| = k.
  // Choose the root with a nonnegative light travel distance.
  const a = cubeContraction ** 2;
  return (k - cubeBeta * Math.sqrt(k * k + a * (y * y + z * z))) / a;
}

interface View {
  context: CanvasRenderingContext2D;
  project: (x: number, y: number, z: number) => Vec2;
}

function prepareView(canvas: HTMLCanvasElement, robot: boolean): View | undefined {
  const width = canvas.clientWidth;
  const height = canvas.clientHeight;
  const pixels = Math.min(window.devicePixelRatio || 1, 2);
  const bufferWidth = Math.round(width * pixels);
  const bufferHeight = Math.round(height * pixels);
  if (canvas.width !== bufferWidth) canvas.width = bufferWidth;
  if (canvas.height !== bufferHeight) canvas.height = bufferHeight;
  const context = canvas.getContext("2d");
  if (!context || !width || !height) return;
  context.setTransform(pixels, 0, 0, pixels, 0, 0);
  context.clearRect(0, 0, width, height);

  const cx = width / 2;
  const cy = height / 2;
  const focal = robot ? Math.min(width * 1.54, height * 2.85) : Math.min(width * 0.98, height * 1.56);

  // The reticle marks the same optical axis in both panels.
  context.beginPath();
  context.moveTo(cx - 8, cy);
  context.lineTo(cx + 8, cy);
  context.moveTo(cx, cy - 8);
  context.lineTo(cx, cy + 8);
  context.lineWidth = 1;
  context.strokeStyle = "#b0cbde56";
  context.stroke();

  return { context, project: (x, y, z) => [cx + (x * focal) / z, cy - (y * focal) / z] };
}

function drawCube({ context, project }: View, time: number, sameArrival: boolean) {
  const optical = cubeDepth + time * lightSpeed;
  const centerX = retardedX(cubeBeta * optical, 0, cubeDepth);

  for (const face of cubeFaces) {
    function point(u: number, v: number) {
      const [x, y, z] = face.point(u, v);
      const dx = x * cubeHalf * cubeContraction;
      const height = y * cubeHalf;
      const depth = cubeDepth + z * cubeHalf;
      const px = sameArrival ? retardedX(dx + cubeBeta * optical, height, depth) : centerX + dx;
      return project(px, height, depth);
    }

    // Sample the outlines and the face grid between corners. Equal-arrival
    // projection can bend edges at this distance, even on a rigid cube.
    const corners: Vec2[] = [
      [-1, -1],
      [1, -1],
      [1, 1],
      [-1, 1],
    ];
    const boundary = corners.flatMap(([u, v], i) => {
      const [endU, endV] = corners[(i + 1) % corners.length];
      return Array.from({ length: 16 }, (_, j) =>
        point(u + ((endU - u) * j) / 16, v + ((endV - v) * j) / 16),
      );
    });
    const winding = boundary.reduce((sum, [x, y], i) => {
      const [u, v] = boundary[(i + 1) % boundary.length];
      return sum + x * v - y * u;
    }, 0);
    if (winding <= 0.01) continue;

    context.beginPath();
    context.moveTo(...boundary[0]);
    for (const p of boundary.slice(1)) context.lineTo(...p);
    context.closePath();
    context.fillStyle = face.color;
    context.fill();
    context.strokeStyle = face.edge;
    context.lineWidth = 1.2;
    context.lineJoin = "round";
    context.stroke();

    context.beginPath();
    for (const position of [-0.5, 0, 0.5]) {
      context.moveTo(...point(-1, position));
      for (let j = 1; j <= 16; j++) context.lineTo(...point(-1 + j / 8, position));
      context.moveTo(...point(position, -1));
      for (let j = 1; j <= 16; j++) context.lineTo(...point(position, -1 + j / 8));
    }
    context.strokeStyle = face.grid;
    context.lineWidth = 0.75;
    context.stroke();
  }
}

function drawRobot({ context, project }: View, vertices: Float32Array) {
  const triangles = Array.from({ length: vertices.length / 18 }, (_, triangle) => {
    const i = triangle * 18;
    return { i, depth: vertices[i + 2] + vertices[i + 8] + vertices[i + 14] };
  });
  // The comparison has no scenery. Draw the robot's opaque triangles from
  // far to near and preserve the original suit colors in both samples.
  triangles.sort((a, b) => b.depth - a.depth);
  for (const { i } of triangles) {
    context.beginPath();
    for (let j = 0; j < 3; j++) {
      const offset = i + j * 6;
      const point = project(vertices[offset], vertices[offset + 1] - robotEye[1], vertices[offset + 2]);
      if (j === 0) context.moveTo(...point);
      else context.lineTo(...point);
    }
    context.closePath();
    const [r, g, b] = [vertices[i + 3], vertices[i + 4], vertices[i + 5]].map((channel) =>
      Math.round(channel * 255),
    );
    context.fillStyle = context.strokeStyle = `rgb(${r}, ${g}, ${b})`;
    context.lineWidth = 0.35;
    context.stroke();
    context.fill();
  }
}

export function createMotionLab() {
  document.body.insertAdjacentHTML("beforeend", markup);
  const dialog = element("motion-lab", HTMLDialogElement);
  const play = element("motion-lab-play", HTMLButtonElement);
  const playIcon = play.querySelector("path");
  const playText = play.querySelector("span");
  if (!playIcon || !playText) throw Error("Missing motion laboratory playback controls.");
  const selector = element("motion-lab-model", HTMLSelectElement);
  const rateButton = element("motion-lab-rate", HTMLButtonElement);
  const timeline = element("motion-lab-time", HTMLInputElement);
  const readout = element("motion-lab-readout", HTMLOutputElement);
  const properties = element("motion-lab-properties");
  const note = element("motion-lab-note");
  const emission = element("motion-lab-emission", HTMLCanvasElement);
  const arrival = element("motion-lab-arrival", HTMLCanvasElement);
  const robot = createRobotMotion();
  robot.setRate(0, 0, lightSpeed);

  let model = models.cube;
  let time = 0;
  let playbackRate = 1;
  let frame = 0;
  let lastFrame: number | undefined;

  function render() {
    if (!dialog.open) return;
    timeline.value = String(Math.round((1000 * (time - model.start)) / (model.end - model.start)));
    const signed = time > 0.005 ? "+" : time < -0.005 ? "−" : "";
    readout.value = signed + Math.abs(time).toFixed(2) + " s";
    timeline.setAttribute("aria-valuetext", signed + Math.abs(time).toFixed(2) + " seconds");
    const isRobot = model === models.robot;
    const left = prepareView(emission, isRobot);
    const right = prepareView(arrival, isRobot);
    if (!left || !right) return;
    if (isRobot) {
      const optical = robotCenterOptical + time * lightSpeed;
      const clock = optical / lightSpeed;
      // The motion model reuses its vertex buffer, so consume each sample before requesting the next.
      drawRobot(left, robot.sample(robotEye, optical, clock, true).vertices);
      drawRobot(right, robot.sample(robotEye, optical, clock).vertices);
    } else {
      drawCube(left, time, false);
      drawCube(right, time, true);
    }
  }

  function tick(now: number) {
    if (!dialog.open) {
      pause();
      return;
    }
    if (lastFrame !== undefined) {
      const duration = model.end - model.start;
      const elapsed = (Math.min(now - lastFrame, 150) / 1000) * playbackRate;
      time = model.start + ((time - model.start + elapsed) % duration);
    }
    lastFrame = now;
    render();
    frame = requestAnimationFrame(tick);
  }

  function pause() {
    cancelAnimationFrame(frame);
    frame = 0;
    lastFrame = undefined;
    playIcon?.setAttribute("d", "m9 6 10 6-10 6Z");
    if (playText) playText.textContent = "Play";
  }

  function center() {
    pause();
    time = 0;
    render();
  }

  play.onclick = () => {
    if (frame) {
      pause();
    } else {
      playIcon.setAttribute("d", "M8 6h2v12H8zM14 6h2v12h-2z");
      playText.textContent = "Pause";
      frame = requestAnimationFrame(tick);
    }
  };
  rateButton.onclick = () => {
    playbackRate = playbackRate === 1 ? 0.25 : 1;
    rateButton.textContent = playbackRate === 1 ? "1×" : "¼×";
    rateButton.setAttribute("aria-pressed", String(playbackRate !== 1));
  };
  element("motion-lab-center").onclick = center;
  timeline.oninput = () => {
    pause();
    time = model.start + (Number(timeline.value) / 1000) * (model.end - model.start);
    render();
  };
  selector.onchange = () => {
    model = selector.value === "robot" ? models.robot : models.cube;
    properties.textContent = model.properties;
    note.innerHTML = model.explanation;
    center();
  };
  element("motion-lab-close").onclick = () => dialog.close();
  dialog.addEventListener("close", pause);
  const resize = new ResizeObserver(render);
  resize.observe(emission.parentElement ?? emission);

  properties.textContent = model.properties;
  note.innerHTML = model.explanation;
  return {
    open() {
      if (dialog.open) return;
      dialog.showModal();
      center();
    },
  };
}
