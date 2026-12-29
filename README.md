# Slow Light

Walk through a small alpine landscape and change the speed of light from **0.01 m/s** to **299,792,458 m/s**. The orange robot walks through the shallows. The white astronaut in the mirror is you.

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
| [spectrum.ts](src/spectrum.ts), [math.ts](src/math.ts)                                           | Spectral response tables and vector operations           |
| [controls.ts](src/controls.ts), [hud.ts](src/hud.ts), [styles.css](src/styles.css)               | Input, readings and layout                               |

Run `npm run check` before opening a pull request. It checks formatting, finds conflicting ESLint rules, lints the project with zero warnings allowed and type-checks the source. Use `npm run format` to apply Prettier across the project or `npm run lint:fix` to apply available ESLint fixes.

[eslint.config.js](eslint.config.js) loads `eslint-plugin-prettier/recommended` last. This preset incorporates `eslint-config-prettier` to disable conflicting rules and reports formatting violations as `prettier/prettier` errors. Run `npm run lint:config` to check for conflicts independently. [GitHub Actions](.github/workflows/ci.yml) runs the checks and builds the offline HTML on pull requests and pushes to `main`.

## Three experiments

1. **Light travel time.** Leave the slider at 5 m/s and press **B**. _Now_ marks the robot's simultaneous position in the landscape frame. _Seen_ marks the position from which the light reaching you was emitted. Six meters correspond to about 1.2 seconds at this setting. Click the right endpoint and watch the delay drop to nanoseconds.
2. **Your reflection.** Press **M** and then **Space**. You start 2.25 m from the mirror. At 5 m/s your reflected wave should start about 0.9 seconds later. Press **L** to look into the lake. At 1 cm/s, even a one-meter trip out and back takes 200 seconds.
3. **Aberration.** Press **R**, walk forward, then hold **Q** and look sideways. Apparent directions concentrate toward your direction of motion. Objects ahead can look smaller even as you approach them. Turning a point camera in place changes the selected rays without changing its velocity.

| Control                                | Action                                                    |
| -------------------------------------- | --------------------------------------------------------- |
| WASD or touch joystick                 | Walk                                                      |
| Shift                                  | Run                                                       |
| Drag or arrow keys                     | Look around                                               |
| Hold Q                                 | Keep walking along the same heading while looking around  |
| Slider, endpoint labels, speed readout | Scrub, jump to an endpoint or enter an exact speed in m/s |
| B or Compare                           | Toggle the reference markers and travel time              |
| Space or Flash                         | Send one light pulse and wave                             |
| M / L / R                              | Go to the mirror, lake or starting view                   |
| H / ?                                  | Toggle controls or open help                              |

## How the image is formed

The scene is an idealized special-relativity experiment. Each fixed slider setting defines a world with a different value of _c_. During an adjustment, the program integrates the distance light travels instead of resetting every in-flight signal. This interpolation is a convention for exploration. Matter and clocks remain intact.

- **Geometry.** Six square projections cover every direction from a point. The fragment shader transforms each camera ray back to the landscape frame, then samples the corresponding direction and depth. The finite angular resolution can soften magnified details. [Weiskopf et al. describe the ray mapping and radiance transform](https://ocw.mit.edu/courses/8-033-relativity-fall-2006/db5e30a762bb0087e101cfa77eb44ada_weiskopf.pdf).
- **Clocks and movement.** Each simulated second starts as the observer's proper time. Landscape time advances by the Lorentz factor. The speed readout uses the landscape frame. Walking and running target proper speeds of 1.7 and 5.4 m/s, with coordinate speed capped at 0.95 c for navigation. Long pauses in rendering are clamped.
- **Moving shapes.** The robot follows a closed route at up to 1.12 m/s or 0.26 c, whichever is smaller. Each vertex samples a different emission event along its trajectory, with longitudinal contraction along the path tangent. This accounts for the different arrival times behind the [Terrell–Penrose effect](https://www.nature.com/articles/s42005-025-02003-6). The motion is kinematic, with finite interpolation and iteration accuracy.
- **Reflections.** Virtual eyes unfold the ray paths across the stationary mirror and water. Each view samples the robot and player history separately. The player suit uses one delayed pose per reflection, referenced to the head. Jump shortcuts reset the observer history. The water uses [unpolarized Fresnel reflectance](https://pbr-book.org/4ed/Reflection_Models/Specular_Reflection_and_Transmission) with an index of 1.333, stylized transmission, ripples and exposure. The flash uses the outbound and return distances with simplified scattering and occlusion.
- **Color.** The program estimates spectra from RGB under a 5800 K illuminant, shifts wavelength and spectral radiance, and integrates [an analytic fit to the CIE 1931 observer](https://cwyman.org/papers/jcgt13_xyzApprox.pdf). Each moving character uses its center velocity for the source Doppler shift. Reflection off a stationary plane preserves laboratory frequency. Different spectra can map to the same RGB, so the ultraviolet and infrared response is illustrative. Automatic exposure compresses the result for a screen.

## What remains outside the model

This is a monocular, instantaneous camera. It omits left/right eye disparity, eye and neck translation during rotations, retinal integration, gaze stabilization, detailed material spectra and full light transport. A real observer's [vestibulo-ocular reflex](https://www.ncbi.nlm.nih.gov/books/NBK545297/) and [eye rotation geometry](https://pmc.ncbi.nlm.nih.gov/articles/PMC9303901/) matter when comparing the display to human vision. The scenery, sunlight and shadows are designed for readability. The simulation makes no prediction about how life or matter would behave under a change in fundamental constants.

The upper endpoint is the [BIPM defining value of the speed of light in vacuum](https://www.bipm.org/en/measurement-units/si-defining-constants).
