import fullscreenVertex from "./shaders/fullscreen.vert.glsl?raw";
import exposureFragment from "./shaders/exposure.frag.glsl?raw";

const sampleCount = 12;

function createBlend(gl: WebGL2RenderingContext) {
  const program = gl.createProgram();
  if (!program) throw Error("Could not create the exposure program.");

  function attach(type: number, source: string) {
    const shader = gl.createShader(type);
    if (!shader) throw Error("Could not create the exposure shader.");
    gl.shaderSource(
      shader,
      `#version 300 es
precision highp float;
#define EXPOSURE_SAMPLES ${sampleCount}
${source}`,
    );
    gl.compileShader(shader);
    if (gl.getShaderParameter(shader, gl.COMPILE_STATUS)) {
      gl.attachShader(program, shader);
    } else {
      const error = gl.getShaderInfoLog(shader);
      gl.deleteShader(shader);
      throw Error(error ?? "Could not compile the exposure shader.");
    }
    gl.deleteShader(shader);
  }

  attach(gl.VERTEX_SHADER, fullscreenVertex);
  attach(gl.FRAGMENT_SHADER, exposureFragment);
  gl.linkProgram(program);
  if (!gl.getProgramParameter(program, gl.LINK_STATUS))
    throw Error(gl.getProgramInfoLog(program) ?? "Could not link the exposure program.");

  return {
    program,
    history: gl.getUniformLocation(program, "history"),
    weights: gl.getUniformLocation(program, "weights[0]"),
  };
}

interface HistoryTexture {
  framebuffer: WebGLFramebuffer;
  texture: WebGLTexture;
}

function createHistory(gl: WebGL2RenderingContext, width: number, height: number): HistoryTexture | null {
  const limit = gl.getParameter(gl.MAX_TEXTURE_SIZE) as number;
  if (width > limit || height > limit) return null;

  const texture = gl.createTexture();
  const framebuffer = gl.createFramebuffer();
  if (!texture || !framebuffer) {
    gl.deleteTexture(texture);
    gl.deleteFramebuffer(framebuffer);
    return null;
  }

  const previousTexture = gl.getParameter(gl.TEXTURE_BINDING_2D_ARRAY) as WebGLTexture | null;
  gl.bindTexture(gl.TEXTURE_2D_ARRAY, texture);
  gl.texStorage3D(gl.TEXTURE_2D_ARRAY, 1, gl.RGBA8, width, height, sampleCount);
  gl.texParameteri(gl.TEXTURE_2D_ARRAY, gl.TEXTURE_MIN_FILTER, gl.NEAREST);
  gl.texParameteri(gl.TEXTURE_2D_ARRAY, gl.TEXTURE_MAG_FILTER, gl.NEAREST);
  gl.bindTexture(gl.TEXTURE_2D_ARRAY, previousTexture);

  gl.bindFramebuffer(gl.DRAW_FRAMEBUFFER, framebuffer);
  gl.framebufferTextureLayer(gl.DRAW_FRAMEBUFFER, gl.COLOR_ATTACHMENT0, texture, 0, 0);
  const ready = gl.checkFramebufferStatus(gl.DRAW_FRAMEBUFFER) === gl.FRAMEBUFFER_COMPLETE;
  gl.bindFramebuffer(gl.DRAW_FRAMEBUFFER, null);
  if (ready) return { texture, framebuffer };

  gl.deleteFramebuffer(framebuffer);
  gl.deleteTexture(texture);
  return null;
}

export function createExposure(gl: WebGL2RenderingContext) {
  const times = new Float64Array(sampleCount);
  const weights = new Float32Array(sampleCount);
  let blend: ReturnType<typeof createBlend> | undefined;
  let history: HistoryTexture | null = null;
  let duration = 0;
  let width = 0;
  let height = 0;
  let head = -1;
  let count = 0;
  let time = 0;
  let nextSample = 0;
  let keepLatest = true;

  function reset() {
    head = -1;
    count = 0;
    time = 0;
    nextSample = 0;
    keepLatest = true;
  }

  function releaseHistory() {
    if (history) {
      gl.deleteFramebuffer(history.framebuffer);
      gl.deleteTexture(history.texture);
      history = null;
    }
    width = 0;
    height = 0;
  }

  function record(dt: number) {
    if (count) time += dt;
    if (keepLatest) {
      head = (head + 1) % sampleCount;
      count = Math.min(count + 1, sampleCount);
    }
    times[head] = time;

    // At high refresh rates, reuse the newest layer until the next sample is due.
    // Leave room for both edges of the shutter window and the live frame.
    keepLatest = time >= nextSample;
    if (keepLatest) {
      const spacing = duration / (sampleCount - 3);
      nextSample += (1 + Math.floor((time - nextSample) / spacing)) * spacing;
    }
  }

  function integrate() {
    const start = time - duration;
    let total = 0;
    weights.fill(0);
    for (let i = 0; i < count - 1; i++) {
      const endLayer = (head - i + sampleCount) % sampleCount;
      const startLayer = (endLayer - 1 + sampleCount) % sampleCount;
      const endTime = times[endLayer];
      if (endTime <= start) break;

      // Integrate the linear interpolation between the actual frame times.
      // The shutter can cut through any interval, including at a dropped frame.
      const interval = endTime - times[startLayer];
      const visible = Math.min(endTime - start, interval);
      const earlier = (visible * visible) / (2 * interval);
      weights[startLayer] += earlier;
      weights[endLayer] += visible - earlier;
      total += visible;
    }
    for (let layer = 0; layer < sampleCount; layer++) weights[layer] /= total;
  }

  // Call immediately after the fullscreen world pass with the default
  // framebuffer bound, the full viewport active and depth/scissor tests off.
  function apply(seconds: number, dt: number) {
    if (!(seconds > 0 && Number.isFinite(seconds))) {
      if (duration) {
        duration = 0;
        releaseHistory();
        reset();
      }
      return;
    }
    if (!(dt > 0 && Number.isFinite(dt))) return;
    if (duration !== seconds) {
      duration = seconds;
      reset();
    }

    const w = gl.drawingBufferWidth;
    const h = gl.drawingBufferHeight;
    if (w !== width || h !== height) {
      releaseHistory();
      width = w;
      height = h;
      if (w > 0 && h > 0) history = createHistory(gl, w, h);
      reset();
    }
    if (!history) return;

    record(dt);
    gl.bindFramebuffer(gl.DRAW_FRAMEBUFFER, history.framebuffer);
    gl.framebufferTextureLayer(gl.DRAW_FRAMEBUFFER, gl.COLOR_ATTACHMENT0, history.texture, 0, head);
    gl.blitFramebuffer(0, 0, width, height, 0, 0, width, height, gl.COLOR_BUFFER_BIT, gl.NEAREST);
    gl.bindFramebuffer(gl.DRAW_FRAMEBUFFER, null);
    if (count < 2) return;

    integrate();
    blend ??= createBlend(gl);
    const unit = (gl.getParameter(gl.ACTIVE_TEXTURE) as number) - gl.TEXTURE0;
    const previousProgram = gl.getParameter(gl.CURRENT_PROGRAM) as WebGLProgram | null;
    const previousTexture = gl.getParameter(gl.TEXTURE_BINDING_2D_ARRAY) as WebGLTexture | null;
    gl.useProgram(blend.program);
    gl.bindTexture(gl.TEXTURE_2D_ARRAY, history.texture);
    gl.uniform1i(blend.history, unit);
    gl.uniform1fv(blend.weights, weights);
    gl.drawArrays(gl.TRIANGLES, 0, 3);
    gl.bindTexture(gl.TEXTURE_2D_ARRAY, previousTexture);
    gl.useProgram(previousProgram);
  }

  return { apply, reset };
}
