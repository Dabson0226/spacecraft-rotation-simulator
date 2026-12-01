# Orbital Lab - Spacecraft Rotation Simulator

Orbital Lab is an interactive Space Science project about how objects rotate after being released in space. It lets users explore how an object's shape, mass distribution, and initial spin affect whether it spins steadily, wobbles, or tumbles. The project also explains why an ideal object in zero gravity does not automatically level out.

The website has two experiments.

### Spacecraft rotation simulator

Choose a simplified model of the Hubble Space Telescope, International Space Station, or Voyager 1. Adjust its initial angular velocity along the X, Y, and Z axes, or use the principal-axis presets. The 3D animation shows the resulting rotation alongside energy, angular momentum, and spin readouts. Red, green, and blue arrows show the object's X, Y, and Z directions as it rotates.

[Open the spacecraft simulator](https://dabson0226.github.io/spacecraft-rotation-simulator/)

### Phone-throw experiment

Use a phone's accelerometer and gyroscope to estimate a throwing gesture, then replay it as an object moving in zero gravity. Choose a solid disk, solid cylindrical rod, or rectangular block.

1. Enable phone motion and allow the browser permission prompt.
2. Hold the phone still and calibrate its sensors.
3. Tap **Start throw**. The screen stays red for approximately three seconds while you take your stance. Hold still at the end of the countdown.
4. When the screen turns green, make one gentle throwing gesture while **keeping hold of the phone**. The green recording window lasts two seconds.
5. The replay opens automatically using the estimated peak speed and the spin and orientation recorded at that same moment.

The replay follows the object's motion and shows its rotating body axes and angular momentum direction. Sensor speed estimates depend on calibration, starting at rest, and the timing of the gesture. They are approximate, and real-phone accuracy still needs testing. Sensor samples are processed in the browser.

[Open the phone-throw experiment](https://dabson0226.github.io/spacecraft-rotation-simulator/throw.html)

## Development credits

Mario Gomez Avila developed the project idea and directed its features and revisions for his Space Science project. **ChatGPT by OpenAI** assisted with planning, generating and revising substantial portions of the HTML, CSS, and JavaScript, explaining the physics, debugging, formatting, adding code comments, and preparing documentation. Development included code-level checks of sensor calculations, capture timing, and conservation of energy and angular momentum in the simulation.

The graphics use Three.js and its OrbitControls camera controls. The spacecraft and object models are constructed from geometric shapes in the code. The pages use Google Fonts and are hosted with GitHub Pages.

## Project files

| File | Purpose |
| --- | --- |
| `index.html` | Spacecraft simulator page and physics explanations. |
| `style.css` | Shared page styles and spacecraft layout. |
| `script.js` | Spacecraft models, controls, telemetry, and animation. |
| `physics.js` | Euler equations, RK4 integration, energy, and angular momentum calculations. |
| `throw.html` | Separate phone-throw setup and replay page. |
| `mobile-throw.css` | Phone experiment styling and red/green capture screens. |
| `mobile-throw.js` | Disk, rod, and block models and the throw replay. |
| `throw-flow.js` | Permissions, calibration, countdown, timed capture, and replay launch. |
| `throw-motion.js` | Sensor conversion, velocity estimation, orientation, peak capture, and shape inertias. |

## Publish on GitHub Pages

1. Create a public GitHub repository named `spacecraft-rotation-simulator`, or use the existing repository.
2. Keep **all nine website files** listed above in the repository root, along with this README.
3. Go to **Settings  Pages  Build and deployment**.
4. Choose **Deploy from a branch**, branch **main**, folder **/(root)**, then **Save**.
5. Your website will appear at `https://YOUR-USERNAME.github.io/spacecraft-rotation-simulator/` after deployment.

## Run locally

Because the site uses ES modules, serve it over HTTP rather than opening the HTML file with `file://`. From this directory, run `python -m http.server 8000` and visit `http://localhost:8000`.

The site loads Three.js and Google Fonts from the internet. Internet access is required.

Use the hosted HTTPS page to test phone motion sensors. A normal local HTTP server is useful for viewing the pages on your computer, while motion access on a phone requires a secure context and browser permission.

## Physics

- The 3D orientation is integrated using body-fixed angular velocity and quaternion rotations.
- Angular velocity evolves using torque-free Euler equations, integrated with RK4 at 240 Hz simulation time steps for spacecraft and 480 Hz for the phone-throw replay.
- The inertia values are **illustrative, simplified principal moments**, not verified spacecraft engineering data. The spacecraft shapes are stylized, not scale-accurate.
- The simulated object is rigid and torque-free; no gravity-gradient torque, atmospheric drag, flexible structures, thrusters, or internal damping.
- For an ideal rigid body, energy and angular momentum magnitude are conserved up to numerical integration error. For three distinct principal moments, rotation near the minimum and maximum principal axes is stable to small perturbations, while intermediate-axis rotation is unstable.
- The ideal disk and solid rod each have two equal principal moments. The rectangular block has three distinct moments, allowing the intermediate-axis instability to be explored.
- The spacecraft sliders set angular velocity in rad/s. The phone experiment additionally estimates linear launch velocity in m/s and replays straight-line travel with constant velocity.
- Phone speed is estimated by integrating gravity-free acceleration over the short capture window, accounting for orientation changes and calibrated sensor offsets. The fastest estimated sample supplies velocity, spin, and orientation together.

## Suggested presentation

1. Select Hubble and try the minimum axis preset.
2. Reset and try the intermediate axis preset; watch the tumbling develop.
3. Explain why the spacecraft doesn't settle to a stable axis without damping.
4. Compare the different spacecraft's assumed moments of inertia and rotational kinetic energies.
5. On a phone, compare the disk, solid rod, and rectangular block using the throw experiment or its example launch.

## Sources and acknowledgments

| Source | How it relates to the project |
| --- | --- |
| [ChatGPT - OpenAI](https://chatgpt.com/) | AI assistance with implementation, explanations, debugging, comments, and documentation, as described in the development credits. |
| [Three.js documentation](https://threejs.org/docs/) | 3D scenes, cameras, geometric models, materials, axes, and quaternion orientation. The project imports Three.js version 0.165.0. |
| [Three.js OrbitControls](https://threejs.org/docs/#examples/en/controls/OrbitControls) | Interactive camera orbiting and zooming. |
| [MDN - DeviceMotionEvent](https://developer.mozilla.org/en-US/docs/Web/API/DeviceMotionEvent) | Browser accelerometer and gyroscope readings, sensor units, secure contexts, and motion permission. |
| [University of Illinois - Moments of inertia](https://mechref.engr.illinois.edu/dyn/rem.html) | Mass moments of inertia, principal-axis descriptions, and reference formulas for rigid shapes. |
| [Google Fonts](https://fonts.google.com/) | DM Sans and Space Grotesk typography used by the website. |

The original project also included the following background references for the theory.

- [NASA Glenn Research Center - Moment of Inertia](https://www1.grc.nasa.gov/beginners-guide-to-aeronautics/moment-of-inertia/)
- [Euler's equations (rigid body dynamics)](https://en.wikipedia.org/wiki/Euler%27s_equations_(rigid_body_dynamics))
- [Tennis racket theorem](https://en.wikipedia.org/wiki/Tennis_racket_theorem)
