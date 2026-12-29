import { buildAvatar } from "./avatar";
import { abs, add, cos, dot, hypot, max, min, mul, sin, sub } from "./math";
import type { ActorGeometry, Vec3, Vec4, ViewAxes } from "./math";
import type { Observer, Pose } from "./observer";
import type { RobotMotion, RobotSample } from "./robot-motion";
import {
  mirrorCenter,
  mirrorNormal,
  mirrorRight,
  mirrorHalfWidth,
  mirrorHalfHeight,
  worldUp,
} from "./scene";
import { createSpectrum } from "./spectrum";
import { createShadowHistory } from "./shadows";
import movingShadows from "./shaders/moving-shadows.glsl?raw";
import fullscreenVertex from "./shaders/fullscreen.vert.glsl?raw";
import opticsFragment from "./shaders/optics.frag.glsl?raw";
import shadowCoordinates from "./shaders/shadow-coordinates.glsl?raw";
import shadowFragment from "./shaders/shadow.frag.glsl?raw";
import shadowVertex from "./shaders/shadow.vert.glsl?raw";
import worldFragment from "./shaders/world.frag.glsl?raw";
import worldVertex from "./shaders/world.vert.glsl?raw";

interface ShaderProgram {
  p: WebGLProgram;
  uniforms: Record<string, WebGLUniformLocation | null>;
}

interface FrameTarget {
  color: WebGLTexture;
  depth: WebGLTexture;
  buffers: WebGLFramebuffer[];
  w: number;
  h: number;
  previous: (Vec4 | null)[];
}

interface Mesh {
  vao: WebGLVertexArrayObject;
  buf: WebGLBuffer;
  n: number;
  beta: Vec3;
}

export interface RenderedView {
  axes: ViewAxes;
  robot: Pick<RobotSample, "center" | "now" | "delaySeconds">;
}

function requireResource<T>(resource: T | null, label: string): T {
  if (!resource) throw Error(`Could not create WebGL ${label}.`);
  return resource;
}

function changed(a: Pose, b: Pose | null) {
  return !b || a.some((x, i) => i > 0 && abs(x - b[i]) > 0.0001);
}

// When the viewer stands still, only refresh the previous and current robot
// bounds. A tight scissor avoids redrawing millions of static landscape pixels.
function robotBounds(center: Vec3, eye: Vec3, axes: ViewAxes, t: FrameTarget): Vec4 | null {
  const v = sub(center, eye),
    z = dot(v, axes[2]),
    r = 1.37;
  if (z <= -r) return null;
  if (z <= r) {
    for (const a of axes.slice(0, 2)) if (abs(dot(v, a)) > z + r * (1 + hypot(...a))) return null;
    return [0, 0, t.w, t.h];
  }
  function bounds(a: Vec3, n: number) {
    const b = dot(v, a),
      h = r * hypot(...a);
    return [
      max(0, Math.floor(n * 0.5 * (1 + (b - h) / (b < h ? z - r : z + r))) - 2),
      min(n, Math.ceil(n * 0.5 * (1 + (b + h) / (b > -h ? z - r : z + r))) + 2),
    ];
  }
  const x = bounds(axes[0], t.w),
    y = bounds(axes[1], t.h);
  return x[0] < x[1] && y[0] < y[1] ? [x[0], y[0], x[1], y[1]] : null;
}

// Rasterize landscape-frame images for the direct view, the lake, and both
// mirror paths. The final fullscreen pass traces these in the traveler frame.
export function createRenderer(gl: WebGL2RenderingContext, vertices: number[], robot: RobotMotion) {
  function shader(type: number, source: string) {
    const obj = requireResource(gl.createShader(type), "shader");
    gl.shaderSource(
      obj,
      "#version 300 es\nprecision highp float;\nprecision highp samplerCube;\n" +
        source
          .replace('#include "shadow-coordinates"', shadowCoordinates)
          .replace('#include "moving-shadows"', movingShadows),
    );
    gl.compileShader(obj);
    if (!gl.getShaderParameter(obj, gl.COMPILE_STATUS))
      throw Error(gl.getShaderInfoLog(obj) ?? "Could not compile shader.");
    return obj;
  }
  function program(v: string, f: string): ShaderProgram {
    const p = requireResource(gl.createProgram(), "shader program");
    gl.attachShader(p, shader(gl.VERTEX_SHADER, v));
    gl.attachShader(p, shader(gl.FRAGMENT_SHADER, f));
    gl.linkProgram(p);
    if (!gl.getProgramParameter(p, gl.LINK_STATUS))
      throw Error(gl.getProgramInfoLog(p) ?? "Could not link shader program.");
    return { p, uniforms: {} };
  }
  let active: ShaderProgram;
  function use(prog: ShaderProgram) {
    active = prog;
    gl.useProgram(prog.p);
  }
  function loc(name: string) {
    return (active.uniforms[name] ??= gl.getUniformLocation(active.p, name));
  }
  function uni(name: string, value: number | Vec3 | Vec4) {
    const location = loc(name);
    if (typeof value === "number") gl.uniform1f(location, value);
    else if (value.length === 3) gl.uniform3fv(location, value);
    else gl.uniform4fv(location, value);
  }
  const T = gl.TEXTURE_2D,
    CUBE = gl.TEXTURE_CUBE_MAP,
    FB = gl.FRAMEBUFFER,
    POS = gl.TEXTURE_CUBE_MAP_POSITIVE_X;
  function tex(n: string, t: number, unit: number, texture: WebGLTexture) {
    gl.activeTexture(gl.TEXTURE0 + unit);
    gl.bindTexture(t, texture);
    gl.uniform1i(loc(n), unit);
  }
  function target(w: number, h: number, cube = false): FrameTarget {
    const type = cube ? CUBE : T;
    function map(depth: boolean) {
      const t = requireResource(gl.createTexture(), "render texture");
      gl.bindTexture(type, t);
      gl.texStorage2D(type, 1, depth ? gl.DEPTH_COMPONENT24 : gl.RGBA8, w, h);
      for (const p of [gl.TEXTURE_MIN_FILTER, gl.TEXTURE_MAG_FILTER])
        gl.texParameteri(type, p, depth ? gl.NEAREST : gl.LINEAR);
      for (const p of [gl.TEXTURE_WRAP_S, gl.TEXTURE_WRAP_T]) gl.texParameteri(type, p, gl.CLAMP_TO_EDGE);
      return t;
    }
    const color = map(false),
      depth = map(true),
      buffers = [];
    for (let i = 0; i < (cube ? 6 : 1); i++) {
      const fb = requireResource(gl.createFramebuffer(), "framebuffer");
      gl.bindFramebuffer(FB, fb);
      buffers.push(fb);
      gl.framebufferTexture2D(FB, gl.COLOR_ATTACHMENT0, cube ? POS + i : T, color, 0);
      gl.framebufferTexture2D(FB, gl.DEPTH_ATTACHMENT, cube ? POS + i : T, depth, 0);
      if (gl.checkFramebufferStatus(FB) !== gl.FRAMEBUFFER_COMPLETE)
        throw Error("Could not create a 3D framebuffer.");
    }
    return { color, depth, buffers, w, h, previous: [] };
  }
  function bind(t: FrameTarget, i = 0) {
    gl.bindFramebuffer(FB, t.buffers[i]);
    gl.viewport(0, 0, t.w, t.h);
    gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
  }
  function mesh(data?: number[]): Mesh {
    const vao = requireResource(gl.createVertexArray(), "vertex array"),
      buf = requireResource(gl.createBuffer(), "vertex buffer");
    gl.bindVertexArray(vao);
    gl.bindBuffer(gl.ARRAY_BUFFER, buf);
    for (let i = 0; i < 2; i++) {
      gl.enableVertexAttribArray(i);
      gl.vertexAttribPointer(i, 3, gl.FLOAT, false, 24, i * 12);
    }
    if (data) gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(data), gl.STATIC_DRAW);
    return { vao, buf, n: data ? data.length / 6 : 0, beta: [0, 0, 0] };
  }
  function draw(m: Mesh) {
    gl.bindVertexArray(m.vao);
    gl.drawArrays(gl.TRIANGLES, 0, m.n);
  }

  const land = mesh(vertices);
  const body = mesh();
  const walker = mesh();
  const shadowProg = program(shadowVertex, shadowFragment);
  const worldProg = program(worldVertex, worldFragment);
  gl.enable(gl.DEPTH_TEST);
  // The sun and static landscape share a single orthographic shadow map.
  gl.clearColor(0.68, 0.85, 0.96, 128 / 255);
  const shadow = target(2048, 2048);
  bind(shadow);
  use(shadowProg);
  gl.enable(gl.POLYGON_OFFSET_FILL);
  gl.polygonOffset(1.7, 3);
  draw(land);
  gl.disable(gl.POLYGON_OFFSET_FILL);

  // A cubemap is a continuous all-sky directional lookup. Each row lists
  // right, up and forward for one 90 degree projection in WebGL face order.
  // The final pass can sample behind the observer at large Lorentz boosts.
  const views: ViewAxes[] = [
    [
      [0, 0, -1],
      [0, -1, 0],
      [1, 0, 0],
    ],
    [
      [0, 0, 1],
      [0, -1, 0],
      [-1, 0, 0],
    ],
    [
      [1, 0, 0],
      [0, 0, 1],
      [0, 1, 0],
    ],
    [
      [1, 0, 0],
      [0, 0, -1],
      [0, -1, 0],
    ],
    [
      [1, 0, 0],
      [0, -1, 0],
      [0, 0, 1],
    ],
    [
      [-1, 0, 0],
      [0, -1, 0],
      [0, 0, -1],
    ],
  ];
  const direct = target(1024, 1024, true),
    water = target(640, 640, true),
    mirror = target(512, 768),
    mirrorLake = target(384, 1152);

  const spectrum = createSpectrum(gl);
  const shadowHistory = createShadowHistory(gl, robot);
  const post = program(fullscreenVertex, opticsFragment);

  function upload(mesh: Mesh, geometry: ActorGeometry) {
    gl.bindBuffer(gl.ARRAY_BUFFER, mesh.buf);
    gl.bufferData(gl.ARRAY_BUFFER, geometry.vertices, gl.DYNAMIC_DRAW);
    mesh.beta = geometry.beta;
    mesh.n = geometry.vertices.length / 6;
  }

  function raster(
    t: FrameTarget,
    i: number,
    eye: Vec3,
    axes: ViewAxes,
    clip: Vec4,
    avatar: boolean,
    center: Vec3,
    redraw: boolean,
  ) {
    const bounds = robotBounds(center, eye, axes, t);
    const old = t.previous[i];
    t.previous[i] = bounds;
    if (!redraw) {
      const a = bounds ?? old;
      if (!a) return;
      const b = old ?? a;
      const x = min(a[0], b[0]),
        y = min(a[1], b[1]);
      gl.enable(gl.SCISSOR_TEST);
      gl.scissor(x, y, max(a[2], b[2]) - x, max(a[3], b[3]) - y);
    }
    bind(t, i);
    uni("eye", eye);
    uni("X", axes[0]);
    uni("Y", axes[1]);
    uni("Z", axes[2]);
    uni("clipPlane", clip);
    uni("actor", 0);
    draw(land);
    uni("actor", 1);
    if (avatar) {
      uni("emitter", body.beta);
      draw(body);
    }
    if (bounds) {
      uni("emitter", walker.beta);
      draw(walker);
    }
    gl.disable(gl.SCISSOR_TEST);
  }

  function cube(eye: Vec3, observer: Observer, redraw: boolean, avatar?: Pose) {
    const reflected = avatar !== undefined;
    const sample = robot.sample(eye, observer.optical, observer.clock);
    upload(walker, sample);
    if (avatar) upload(body, buildAvatar(avatar));
    for (let i = 0; i < 6; i++)
      if (!reflected || i !== 3)
        raster(
          reflected ? water : direct,
          i,
          eye,
          views[i],
          reflected ? [0, 1, 0, 0] : [0, 0, 0, 1],
          reflected,
          sample.center,
          redraw,
        );
    return sample;
  }

  // Project off-axis through the four mirror edges from the virtual eye.
  // The taller auxiliary texture also covers paths that hit the lake.
  function planar(eye: Vec3, observer: Observer, avatar: Pose, redraw: boolean, lower: boolean) {
    const d = dot(sub(mirrorCenter, eye), mirrorNormal);
    if (d <= 0) return;
    const virtualEye = add(eye, mul(mirrorNormal, 2 * d)),
      y0 = lower ? 0 : mirrorCenter[1],
      h = lower ? mirrorCenter[1] + mirrorHalfHeight : mirrorHalfHeight;
    const xAxis = mul(
      add(mul(mirrorRight, d), mul(mirrorNormal, dot(sub(mirrorCenter, virtualEye), mirrorRight))),
      1 / mirrorHalfWidth,
    );
    const yAxis = mul(add(mul(worldUp, d), mul(mirrorNormal, y0 - virtualEye[1])), 1 / h);
    const sample = robot.sample(virtualEye, observer.optical, observer.clock);
    upload(walker, sample);
    upload(body, buildAvatar(avatar));
    raster(
      lower ? mirrorLake : mirror,
      0,
      virtualEye,
      [xAxis, yAxis, mul(mirrorNormal, -1)],
      [...mul(mirrorNormal, -1), dot(mirrorNormal, mirrorCenter) - 0.004],
      true,
      sample.center,
      redraw,
    );
  }

  let lastEye: Vec3 | undefined;
  let cachedWater: Pose | null = null;
  let cachedMirror: Pose | null = null;
  let cachedBoth: Pose | null = null;

  // Camera rotations select new rays without changing the cached terrain images.
  function updateViews(observer: Observer) {
    const eye = observer.eye;
    // The observer replaces this vector when translating or jumping. A turn
    // keeps the same reference, so only animated regions need a fresh draw.
    const redraw = eye !== lastEye;
    const below: Vec3 = [eye[0], -eye[1], eye[2]];
    const d = dot(sub(mirrorCenter, eye), mirrorNormal);
    const waterPose = observer.emission(below),
      mirrorPose = observer.emission(add(eye, mul(mirrorNormal, 2 * d))),
      bothPose = observer.emission(add(below, mul(mirrorNormal, 2 * d)));
    gl.enable(gl.DEPTH_TEST);
    use(worldProg);
    tex("shadows", T, 0, shadow.depth);
    const result = cube(eye, observer, redraw);
    cube(below, observer, redraw || changed(waterPose, cachedWater), waterPose);
    planar(eye, observer, mirrorPose, redraw || changed(mirrorPose, cachedMirror), false);
    planar(below, observer, bothPose, redraw || changed(bothPose, cachedBoth), true);
    cachedWater = waterPose;
    cachedMirror = mirrorPose;
    cachedBoth = bothPose;
    lastEye = eye;
    return result;
  }

  const layers: [name: string, target: FrameTarget, unit: number, type: number][] = [
    ["front", direct, 0, CUBE],
    ["water", water, 2, CUBE],
    ["glass", mirror, 4, T],
    ["second", mirrorLake, 6, T],
  ];

  function render(observer: Observer, w: number, h: number): RenderedView {
    const sample = updateViews(observer);
    gl.bindFramebuffer(FB, null);
    gl.viewport(0, 0, w, h);
    gl.disable(gl.DEPTH_TEST);
    use(post);
    const a = cos(observer.yaw),
      s = sin(observer.yaw),
      p = sin(observer.pitch),
      q = cos(observer.pitch),
      f = max(0.635, (0.97 * h) / w);
    // Right and up include the projection scale. Forward is a unit vector.
    const axes: ViewAxes = [mul([a, 0, -s], (f * w) / h), mul([-s * p, q, -a * p], f), [s * q, p, a * q]];
    uni("eye", observer.eye);
    uni("X", axes[0]);
    uni("Y", axes[1]);
    uni("Z", axes[2]);
    uni("beta", observer.beta);
    uni("M", mirrorCenter);
    uni("U", mirrorRight);
    uni("F", mirrorNormal);
    uni("time", observer.clock);
    tex("spectrum", T, 8, spectrum);
    gl.activeTexture(gl.TEXTURE9);
    tex("historyMap", T, 9, shadowHistory.update(observer));
    uni("historyStep", shadowHistory.spacing);
    const pulse = observer.pulse;
    uni("pulse", pulse ? [...pulse.origin, observer.optical - pulse.start] : [0, 0, 0, -1]);
    uni("width", pulse ? pulse.width : 1);
    for (const [name, target, base, type] of layers) {
      tex(name + "Map", type, base, target.color);
      tex(name + "Depth", type, base + 1, target.depth);
    }
    gl.bindVertexArray(null);
    gl.drawArrays(gl.TRIANGLES, 0, 3);
    return { axes, robot: sample };
  }

  return { render };
}
