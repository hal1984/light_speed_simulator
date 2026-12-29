import "./styles.css";
import { connectControls } from "./controls";
import { element } from "./dom";
import { createHud, createNotifier } from "./hud";
import { clamp, min } from "./math";
import { createObserver } from "./observer";
import { createRenderer } from "./renderer";
import { createRobotMotion } from "./robot-motion";
import { createLandscape } from "./scene";

const notice = element("notice");
window.onerror = (message, _url, line) => {
  notice.textContent = message + " · " + line;
  notice.style.opacity = "1";
};

const canvas = element("world", HTMLCanvasElement);
const gl = canvas.getContext("webgl2", { alpha: false, antialias: false, preserveDrawingBuffer: false });
if (!gl) throw Error("Enable WebGL 2 in your browser to see the landscape.");

// The same landscape feeds the collision solver and the GPU. Keep one observer
// and one robot timeline so all direct and reflected views share the same clock.
const { vertices, obstacles } = createLandscape();
const observer = createObserver(obstacles);
const robot = createRobotMotion();
const renderer = createRenderer(gl, vertices, robot);
const hud = createHud();
const input = connectControls({
  canvas,
  observer,
  notify: createNotifier(),
  onSpeedChange: (c) => robot.setRate(observer.optical, observer.clock, c),
});

let last = 0;
function frame(now: number) {
  // Bound the proper-time step so a background tab never triggers a large jump.
  const dt = last ? clamp((now - last) / 1000, 0.0001, 0.15) : 0.016;
  last = now;
  const speed = observer.update(dt, input);
  hud.showSpeed(speed, observer.c);

  // Cap the pixel count independently of the browser's CSS viewport size.
  const scale = min(devicePixelRatio, 1.6, Math.sqrt(2350000 / (innerWidth * innerHeight)));
  const w = Math.round(innerWidth * scale),
    h = Math.round(innerHeight * scale);
  if (canvas.width !== w || canvas.height !== h) {
    canvas.width = w;
    canvas.height = h;
  }
  hud.showComparison(observer, renderer.render(observer, w, h));
  requestAnimationFrame(frame);
}

requestAnimationFrame(frame);
