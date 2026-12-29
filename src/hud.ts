import { element, fmt } from "./dom";
import { add, dot, hypot, mul, sqrt, sub, unit } from "./math";
import type { Vec2, Vec3 } from "./math";
import type { Observer } from "./observer";
import type { RenderedView } from "./renderer";

// A transient notification shares its element with initialization errors.
export function createNotifier() {
  const notice = element("notice");
  let timer: number | undefined;
  return (message: string) => {
    window.clearTimeout(timer);
    notice.textContent = message;
    notice.style.opacity = "1";
    timer = window.setTimeout(() => (notice.style.opacity = "0"), 2400);
  };
}

export function createHud() {
  const velocity = element("velocity");
  const ratio = element("ratio");
  const compare = element("compare");
  const reference = element("reference");
  const lag = element("lag");
  const current = element("current");
  const observed = element("observed");

  let comparing = false;
  compare.onclick = () => {
    comparing = !comparing;
    compare.setAttribute("aria-pressed", String(comparing));
    reference.hidden = !comparing;
  };

  function showSpeed(speed: number, c: number) {
    velocity.textContent =
      speed > 0 && speed < 0.1 ? (speed * 100).toFixed(2) + " cm/s" : speed.toFixed(2) + " m/s";
    ratio.textContent = (speed > 0 && speed / c < 0.00001 ? "<0.001" : fmt((speed * 100) / c)) + "% of c";
  }

  // Invert the shader's aberration map to project the two optional robot markers
  // into display coordinates. Their positions describe separate emission events.
  function showComparison(observer: Observer, { axes, robot }: RenderedView) {
    if (!comparing) return;
    const [right, up, forward] = axes;
    const beta = observer.beta;
    const g = 1 / sqrt(1 - dot(beta, beta));

    function project(p: Vec3): Vec2 | null {
      const n = unit(sub([p[0], 1.88, p[2]], observer.eye)),
        d = add(n, mul(beta, g + (g * g * dot(n, beta)) / (g + 1)));
      const z = dot(d, forward);
      if (z <= 0.02) return null;
      return [
        innerWidth * 0.5 * (1 + dot(d, right) / dot(right, right) / z),
        innerHeight * 0.5 * (1 - dot(d, up) / dot(up, up) / z),
      ];
    }

    const a = project(robot.now),
      b = project(robot.center);
    const delay = robot.delaySeconds;
    const short =
      delay < 1e-6
        ? fmt(delay * 1e9) + " ns"
        : delay < 0.01
          ? fmt(delay * 1000) + " ms"
          : fmt(delay) + " s";
    lag.textContent = "Light delay · " + short;
    const positions: [HTMLElement, Vec2 | null][] = [
      [current, a],
      [observed, b],
    ];
    for (const [el, p] of positions) {
      el.hidden = !p;
      if (p) {
        el.style.left = p[0] + "px";
        el.style.top = p[1] + "px";
      }
    }
    if (a && b && hypot(a[0] - b[0], a[1] - b[1]) < 74) current.style.top = a[1] - 37 + "px";
  }

  return { showSpeed, showComparison };
}
