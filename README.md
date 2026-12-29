# Slow Light

How long does it take to see yourself wave? In this alpine valley you can turn the speed of light down to walking pace, stand in front of a mirror and find out.

**[Play at 4 m/s](https://slow-light.hal1984.chatgpt.site/?c=4)** · [Play at the default 5 m/s](https://slow-light.hal1984.chatgpt.site/) · [Watch the narrated demo](https://slow-light.hal1984.chatgpt.site/demo/)

[![Watch the English walkthrough of Slow Light](https://slow-light.hal1984.chatgpt.site/demo/cover.png)](https://slow-light.hal1984.chatgpt.site/demo/)

## Follow the demonstration

The video starts at **5 m/s**. Try the same experiments in a WebGL 2 browser. Click the speed readout to enter an exact value in meters per second. The slider covers **1 cm/s** through the [SI speed of light in vacuum](https://www.bipm.org/en/measurement-units/si-defining-constants) on a logarithmic scale with extra room around walking speeds.

| Video                                                       | Try it                           | What to watch                                                                                      |
| ----------------------------------------------------------- | -------------------------------- | -------------------------------------------------------------------------------------------------- |
| [00:08](https://slow-light.hal1984.chatgpt.site/demo/#t=8)  | **B** · Compare                  | The robot moves ahead of the image that reaches you.                                               |
| [00:18](https://slow-light.hal1984.chatgpt.site/demo/#t=18) | **M**, then **Space**            | The white astronaut in the mirror raises a hand about 0.90 s after you wave.                       |
| [00:28](https://slow-light.hal1984.chatgpt.site/demo/#t=28) | **L**, then **Space**            | The lake returns the gesture along a shorter path.                                                 |
| [00:37](https://slow-light.hal1984.chatgpt.site/demo/#t=37) | **V**, then **Space**            | The moving shadow reaches different patches of grass at different times.                           |
| [00:48](https://slow-light.hal1984.chatgpt.site/demo/#t=48) | **T** · Motion lab               | At the center of the pass, a second face of the cube appears in the right panel.                   |
| [01:08](https://slow-light.hal1984.chatgpt.site/demo/#t=68) | **Esc**, **R**, then **E** twice | Turn the camera. A 125 ms exposure smears moving edges. Press **E** again for an instant exposure. |
| [01:20](https://slow-light.hal1984.chatgpt.site/demo/#t=80) | **Shift + W**                    | Watch the horizon, colors and brightness change as you accelerate.                                 |

Move with **WASD** or the touch joystick. Drag or use the arrow keys to look around. Hold **Q** to keep your direction of travel while looking sideways. **H** hides the controls, **?** opens help and **R** returns to the starting view. The mirror, lake and shadow shortcuts are also in help.

## Why the image changes

### The walking robot and light delay

At rest, a mountain that has been lit for hours looks much the same even if its light arrives late. The robot has changed position since its light left. **Now** marks its center at the current landscape time. **Seen** marks where its center emitted the light arriving at your eye. The delay readout always refers to this direct path, including when you turn toward the mirror.

At fixed light speed, travel time is the distance from the emission point to the receiving eye divided by _c_. Six meters take **1.2 s** at 5 m/s and about **20 ns** at the real speed of light. For a moving source, the renderer solves for the earlier position that satisfies this condition. The robot follows a closed path at the slower of 1.12 m/s and 0.26 _c_.

### A wave, a flash and two reflections

**Space** starts a wave and sends a pulse from your eye position. At low light speeds the gesture itself slows down, so allow time for both the motion and the returning light. A patch lights up when the pulse has had time to reach it and return to your current position. If you stay still, a patch at distance _d_ appears to flash after approximately **2d/c**. The notification uses a reference target one meter away.

| Stationary experiment                 | Total light path | At 5 m/s | At 4 m/s |
| ------------------------------------- | ---------------: | -------: | -------: |
| Flash returning from 1 m away         |              2 m |   0.40 s |   0.50 s |
| Mirror shortcut, 2.25 m to the plane  |           4.50 m |   0.90 s |  1.125 s |
| Lake shortcut, eye 1.64 m above water |           3.28 m |  0.656 s |   0.82 s |

A reflected ray follows the same distance as a straight line to a virtual eye behind the plane. The renderer solves separately for the mirror, lake and paths that bounce off both. Each reflected astronaut uses one recorded pose timed to the head, so the numbers describe the model's gesture delay. The moving robot gets a separate emission time for every vertex in every view.

Water reflects more strongly at a grazing angle. The shader uses [Fresnel reflectance for unpolarized light](https://pbr-book.org/4ed/Reflection_Models/Specular_Reflection_and_Transmission) with an index of 1.333, giving about 2% reflection when looking straight down. Ripples perturb the reflected direction. The lake bed, light transmission, glints and exposure are stylized.

### Why the shadow can bend

A change in the light blocked by your hand first travels to a patch of ground. Light from that patch then travels to your eyes. Each patch has a different total path, so one image can show different stages of the same wave. Press **V**, wave once and wait several seconds. The bright moving ring comes from the flash.

The shader traces from the ground or water toward the sun. At each step it looks up the blocker at the combined optical distance of both legs. It approximates the astronaut and robot with articulated capsules sampled every 6.25 cm of light travel. This can soften or distort fine edges. A separate static shadow map handles the landscape. Turning in place keeps your feet fixed. Walking steers the suit gradually.

### A cube that appears to turn

Open **Motion lab** and select **Center pass**. The stationary camera is 8 m from the center of a 3 m cube moving sideways at 3.2 m/s. The lab fixes _c_ at 4 m/s to make the experiment repeatable. Both panels use the same camera, scale and motion.

- **One emission time** freezes the whole cube when the light from its center left. At 0.8 _c_, the dimension parallel to motion contracts by a factor of 0.6, from 3 m to 1.8 m.
- **One arrival time** collects rays reaching the camera together. The more distant points emitted earlier, when the cube was farther to the left. The orange trailing face becomes visible even though the cube never spins. This is the [Terrell–Penrose effect](https://www.tuwien.at/en/tu-wien/news/news-articles/news/spezielle-relativitaetstheorie-sichtbar-gemacht).

Scrub the arrival time, play at 1× or ¼×, then switch to **Walking robot**. Both panels use the same torso event. Watch how the feet and arms change when each point has its own emission time. The lab keeps colors fixed and the exposure instantaneous to isolate geometry.

### Motion blur

**E** cycles through instant, 50 ms and 125 ms exposures. A finite exposure collects light over a range of arrival times. A moving edge sweeps across several pixels during that interval. Stop turning and the scenery sharpens as the older samples leave the exposure window. The robot can still blur as it walks.

The renderer estimates this exposure by converting display samples to linear light and weighting up to 12 frames by their duration in the observer's time. Sparse frames can leave discrete trails. Exposure caps the image at about one megapixel to limit GPU memory. The controls remain sharp.

### Why the view seems to pull away

Relativistic **aberration** changes the direction from which light appears to arrive. As you accelerate, directions crowd toward your direction of travel. An object straight ahead can briefly occupy less of the screen even while its distance is decreasing. As you keep approaching at steady speed, perspective makes it grow again.

Hold **Q** while walking and look sideways. The effect stays aligned with your velocity. Turning a stationary point camera selects a different set of rays without producing a velocity boost. The renderer uses six 90° faces of a cubemap to cover the full sphere. Every pixel selects a direction within those faces. Resolution limits how much detail survives magnification.

### Doppler color and beaming

Light from a stationary object directly ahead shifts toward higher frequencies as you approach it. Light from behind shifts toward lower frequencies. The **Doppler effect** changes which wavelengths fall within the visible band. The **searchlight effect** also redistributes brightness toward the direction of travel. Center-weighted exposure and highlight compression reduce the range for a screen. [Weiskopf, Kobras and Ruder describe these transformations](https://ocw.mit.edu/courses/8-033-relativity-fall-2006/db5e30a762bb0087e101cfa77eb44ada_weiskopf.pdf).

The renderer infers spectra from RGB under a 5800 K illuminant, shifts them and integrates an [approximation to the CIE 1931 color matching functions](https://cwyman.org/papers/jcgt13_xyzApprox.pdf). Each character uses its center velocity for the source shift. Different spectra can look identical in RGB, so colors shifted in from infrared and ultraviolet are estimates.

### Clocks and changing the slider

The simulation advances the observer's own clock by the frame interval, limited to 150 ms after stalls. At constant speed _v_, [landscape time advances by the Lorentz factor](https://openstax.org/books/university-physics-volume-3/pages/5-3-time-dilation) **γ = 1/√(1 − v²/c²)**. At 0.8 _c_, one traveler second corresponds to about 1.67 landscape seconds. The speedometer shows ground speed and its fraction of _c_. Walking and running target proper speeds of 1.7 and 5.4 m/s. Ground speed is capped at 0.95 _c_.

Changing the slider preserves the distance light has already covered. The program adds _c_ times each elapsed landscape interval, so a signal can spend part of its journey at the previous setting. Jump shortcuts clear the astronaut's history and pulse. The robot keeps moving.

This is an idealized optical experiment. The world keeps its shape and materials when _c_ changes. A single camera omits binocular depth, [eye rotation geometry](https://pmc.ncbi.nlm.nih.gov/articles/PMC9303901/), [gaze stabilization](https://www.ncbi.nlm.nih.gov/books/NBK545297/) and the detailed response of the retina. The model also simplifies material spectra, articulated motion, scattering, occlusion and indirect light.

## How we made the walkthrough

We started with a single HTML prototype. Codex agents worked in parallel on the landscape, robot animation and optical research while the main implementation connected light paths to the observer's motion. We then split the prototype into TypeScript modules and GLSL shaders. Vite still produces one HTML file.

Capture recorded the browser running that offline file at normal speed. Sound generated the English narration. The [video player](https://slow-light.hal1984.chatgpt.site/demo/) includes English captions and chapter links. The physics runs live in the simulator, including the cube comparison.

## Run locally

Use Node.js 24 and npm. From the project root, run

```sh
npm ci
npm run dev
```

Open [the simulator](http://127.0.0.1:8080/) in a WebGL 2 browser. Vite serves the TypeScript modules and watches for edits.

For an offline copy, run `npm run build` and open `dist/index.html` directly. The build first runs the TypeScript compiler in strict mode with `tsc --noEmit`. Vite then bundles the code, styles and shaders into one portable HTML file. The root [index.html](index.html) is the development entry point.

## Code and checks

Start at [src/main.ts](src/main.ts) to follow one frame.

| Module                                                                                           | Responsibility                                           |
| ------------------------------------------------------------------------------------------------ | -------------------------------------------------------- |
| [observer.ts](src/observer.ts)                                                                   | Movement, proper time, light travel and pose history     |
| [robot-motion.ts](src/robot-motion.ts)                                                           | Walking path and the emission event for each vertex      |
| [scene.ts](src/scene.ts), [avatar.ts](src/avatar.ts), [robot-geometry.ts](src/robot-geometry.ts) | Landscape, obstacles and articulated models              |
| [renderer.ts](src/renderer.ts), [shaders](src/shaders/)                                          | WebGL passes, reflection cameras and ray transformations |
| [motion-lab.ts](src/motion-lab.ts)                                                               | Side-by-side emission and arrival geometry               |
| [shadows.ts](src/shadows.ts), [exposure.ts](src/exposure.ts)                                     | Moving occluders and finite shutter time                 |
| [spectrum.ts](src/spectrum.ts), [math.ts](src/math.ts)                                           | Spectral response tables and vector operations           |
| [controls.ts](src/controls.ts), [hud.ts](src/hud.ts), [styles.css](src/styles.css)               | Input, readings and layout                               |

Run `npm run check` before opening a pull request. It checks formatting, finds conflicting ESLint rules, lints the project with zero warnings allowed, type-checks the source and runs the [physics regression tests](tests/physics.test.mjs). Run `npm test` on its own to check the turning, wave, pulse, robot and clock experiments. Use `npm run format` to apply Prettier across the project or `npm run lint:fix` to apply available ESLint fixes.

[eslint.config.js](eslint.config.js) loads `eslint-plugin-prettier/recommended` last. This preset incorporates `eslint-config-prettier` to disable conflicting rules and reports formatting violations as `prettier/prettier` errors. Run `npm run lint:config` to check for conflicts independently. [GitHub Actions](.github/workflows/ci.yml) runs the checks and builds the offline HTML on pull requests and pushes to `main`.
