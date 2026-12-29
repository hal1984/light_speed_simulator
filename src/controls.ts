import { element, fmt } from "./dom";
import { hypot, max } from "./math";
import { SI_LIGHT_SPEED } from "./observer";
import type { Location, MovementInput, Observer } from "./observer";

export type Notify = (message: string) => void;

interface ControlOptions {
  canvas: HTMLCanvasElement;
  observer: Observer;
  notify: Notify;
  onSpeedChange: (c: number) => void;
  onJump: () => void;
  openLab: () => void;
}

// Keep DOM interactions here and pass only the current movement intent to physics.
export function connectControls({
  canvas,
  observer,
  notify,
  onSpeedChange,
  onJump,
  openLab,
}: ControlOptions) {
  const keys = new Set<string>();
  const input: MovementInput = { keys, heldHeading: null, joyX: 0, joyY: 0 };
  const slider = element("speed", HTMLInputElement);
  const number = element("number", HTMLInputElement);
  const read = element("read");
  const info = element("info", HTMLDialogElement);
  const edit = element("edit", HTMLDialogElement);
  const flash = element("flash");

  // Allocate half the slider to ordinary walking speeds. The other half spans
  // the remaining eight orders of magnitude with an exact SI endpoint.
  function setSpeed(value: number) {
    observer.setSpeed(value);
    const c = observer.c;
    onSpeedChange(c);
    const f =
      c <= 1
        ? (Math.log10(c) + 2) / 8
        : c <= 10
          ? 0.25 + 0.25 * Math.log10(c)
          : 0.5 + (0.5 * Math.log(c / 10)) / Math.log(SI_LIGHT_SPEED / 10);
    slider.value = String(Math.round(f * 10000));
    slider.style.setProperty("--p", f * 100 + "%");
    read.textContent = c < 1 ? fmt(c * 100, 7) + " cm/s" : fmt(c, 9) + " m/s";
    slider.setAttribute("aria-valuetext", read.textContent);
  }

  slider.oninput = () => {
    const x = Number(slider.value) / 10000;
    const value =
      x < 0.25
        ? 10 ** (8 * x - 2)
        : x < 0.5
          ? 10 ** (4 * x - 1)
          : 10 * (SI_LIGHT_SPEED / 10) ** (2 * x - 1);
    setSpeed(x === 1 ? SI_LIGHT_SPEED : +value.toPrecision(4));
    slider.value = String(Math.round(x * 10000));
  };
  element("slow").onclick = () => setSpeed(0.01);
  element("real").onclick = () => setSpeed(SI_LIGHT_SPEED);
  // Shared links can reproduce a particular experiment, for example ?c=4.
  const requestedSpeed = Number(new URLSearchParams(location.search).get("c"));
  setSpeed(requestedSpeed >= 0.01 && requestedSpeed <= SI_LIGHT_SPEED ? requestedSpeed : observer.c);

  const durations = [0, 50, 125];
  let shutter = 0;
  const aperture = element("exposure");
  aperture.onclick = () => {
    shutter = (shutter + 1) % durations.length;
    const ms = durations[shutter];
    const label = ms ? ms + " ms" : "Instant";
    element("shutter").textContent = label;
    aperture.classList.toggle("enabled", ms > 0);
    aperture.setAttribute("aria-label", "Exposure time · " + label);
    notify(ms ? "Exposure · " + label : "Instant exposure");
  };
  element("labOpen").onclick = () => {
    keys.clear();
    input.heldHeading = null;
    openLab();
  };

  function place(mode?: Location) {
    observer.place(mode);
    onJump();
    keys.clear();
    input.heldHeading = null;
    info.close();
  }

  element("reset").onclick = () => place();
  element("toLake").onclick = () => place("lake");
  element("toMirror").onclick = () => place("mirror");
  element("toShadow").onclick = () => place("shadow");
  element("help").onclick = () => info.showModal();
  for (const dialog of [info, edit]) {
    const close = dialog.querySelector<HTMLButtonElement>(".close");
    if (!close) throw Error(`Missing close button in #${dialog.id}.`);
    close.onclick = () => dialog.close();
    dialog.onclick = (event) => {
      const r = dialog.getBoundingClientRect();
      if (
        event.target === dialog &&
        (event.clientX < r.left ||
          event.clientX > r.right ||
          event.clientY < r.top ||
          event.clientY > r.bottom)
      )
        dialog.close();
    };
  }
  read.onclick = () => {
    number.value = String(observer.c);
    edit.showModal();
    number.select();
  };
  element("manual").onsubmit = (event) => {
    event.preventDefault();
    const raw = number.value.trim();
    const n = Number(/^\d{1,3}(,\d{3})+$/.test(raw) ? raw.replaceAll(",", "") : raw.replace(",", "."));
    if (n >= 0.01 && n <= SI_LIGHT_SPEED) {
      setSpeed(n);
      edit.close();
    } else {
      number.setCustomValidity("Enter a speed from 0.01 to 299792458 m/s.");
      number.reportValidity();
    }
  };
  number.oninput = () => number.setCustomValidity("");
  element("full").onclick = async () => {
    try {
      if (document.fullscreenElement) await document.exitFullscreen();
      else await document.documentElement.requestFullscreen();
    } catch {
      notify("Full screen is unavailable in this browser.");
    }
  };
  flash.onclick = () => {
    const delay = observer.flash();
    notify(
      "Flash sent · 1 m round trip in " +
        (delay < 0.000001
          ? fmt(delay * 1e9) + " ns"
          : delay < 0.1
            ? fmt(delay * 1000) + " ms"
            : fmt(delay) + " s"),
    );
  };

  let drag: PointerEvent | null = null;
  canvas.onpointerdown = (event) => {
    canvas.setPointerCapture(event.pointerId);
    drag = event;
    if (document.activeElement instanceof HTMLElement) document.activeElement.blur();
  };
  canvas.onpointermove = (event) => {
    if (drag?.pointerId !== event.pointerId) return;
    observer.turn((event.clientX - drag.clientX) * 0.004, (drag.clientY - event.clientY) * 0.004);
    drag = event;
  };
  canvas.onlostpointercapture = () => (drag = null);

  const pad = element("pad");
  const knob = pad.querySelector("i");
  if (!knob) throw Error("Missing joystick knob.");

  function movePad(event: PointerEvent, knob: HTMLElement) {
    if (!pad.hasPointerCapture(event.pointerId)) return;
    const r = pad.getBoundingClientRect(),
      x = event.clientX - r.left - r.width / 2,
      y = event.clientY - r.top - r.height / 2;
    const l = max(33, hypot(x, y));
    input.joyX = x / l;
    input.joyY = -y / l;
    knob.style.transform = "translate(" + input.joyX * 33 + "px," + -input.joyY * 33 + "px)";
  }
  pad.onpointerdown = (event) => {
    pad.setPointerCapture(event.pointerId);
    movePad(event, knob);
  };
  pad.onpointermove = (event) => movePad(event, knob);
  pad.onlostpointercapture = () => {
    input.joyX = input.joyY = 0;
    knob.style.transform = "";
  };

  window.onkeydown = (event) => {
    if (document.querySelector("dialog[open]") || event.metaKey || event.ctrlKey || event.altKey) return;
    if (event.target === slider && event.code.startsWith("Arrow")) return;
    if (event.code === "Space" || event.code.startsWith("Arrow")) event.preventDefault();
    keys.add(event.code);
    if (event.repeat) return;
    if (event.code === "KeyQ") {
      input.heldHeading = observer.yaw;
      notify("Free look · walking direction locked");
    }
    if (event.code === "KeyB") element("compare").click();
    if (event.code === "KeyT") element("labOpen").click();
    if (event.code === "KeyE") aperture.click();
    if (event.code === "KeyV") place("shadow");
    if (event.code === "KeyR") place();
    if (event.code === "KeyM") place("mirror");
    if (event.code === "KeyL") place("lake");
    if (event.code === "KeyH") document.body.classList.toggle("hidden");
    if (event.key === "?") element("help").click();
    if (event.code === "Space") flash.click();
  };
  window.onkeyup = (event) => {
    keys.delete(event.code);
    if (event.code === "KeyQ") input.heldHeading = null;
  };
  window.onblur = () => {
    input.heldHeading = null;
    keys.clear();
    input.joyX = input.joyY = 0;
  };
  return { input, exposureTime: () => durations[shutter] / 1000 };
}
