// Load rendering, shape inertia, shared physics, and the capture controller.
import * as THREE from "three";
import { OrbitControls } from "https://cdn.jsdelivr.net/npm/three@0.165.0/examples/jsm/controls/OrbitControls.js";
import { rk4, rankAxes, energy, angularMomentum } from "./physics.js";
import { boxInertia, cylinderInertia } from "./throw-motion.js?v=4";
import { setupMotionCapture } from "./throw-flow.js?v=4";

// Find a page element by id.
const $ = (id) => document.getElementById(id);
// Write progress or errors into the live status region.
const status = (message) => {
  $("throwStatus").textContent = message;
};
// Define shapes using dimensions in meters and masses in kilograms.
const objects = {
  disk: {
    radius: 0.1,
    thickness: 0.012,
    mass: 0.2,
    color: 0x68e4ef,
    symmetryAxis: 2,
    description:
      "Uniform solid disk · diameter 20 cm · thickness 1.2 cm · mass 200 g. Blue Z is its symmetry axis.",
  },
  tube: {
    radius: 0.022,
    length: 0.28,
    mass: 0.15,
    color: 0xe5b56b,
    symmetryAxis: 1,
    description:
      "Uniform solid cylindrical rod · length 28 cm · diameter 4.4 cm · mass 150 g. Green Y runs along the rod.",
  },
  block: {
    dimensions: [0.12, 0.08, 0.05],
    mass: 0.4,
    color: 0xb5a4ff,
    description:
      "Uniform rectangular block · 12 × 8 × 5 cm · mass 400 g. Its three unequal principal moments allow intermediate-axis flips.",
  },
};
$("throwShapeInfo").textContent = objects[$("throwObject").value].description;

// Choose the inertia formula that matches the selected block, solid rod, or disk.

function objectInertia(object) {
  if (object.dimensions) return boxInertia(object.mass, object.dimensions);
  return cylinderInertia(
    object.mass,
    object.radius,
    object.innerRadius ?? 0,
    object.length ?? object.thickness,
    object.symmetryAxis,
  );
}

// Build the selected 3D shape with axes aligned to its inertia model.

function objectGeometry(object) {
  if (object.dimensions) return new THREE.BoxGeometry(...object.dimensions);
  const geometry = new THREE.CylinderGeometry(
    object.radius,
    object.radius,
    object.length ?? object.thickness,
    64,
  );
  if (object.symmetryAxis === 2) geometry.rotateX(Math.PI / 2);
  return geometry;
}
// Keep the renderer and latest launch available for replay and shape comparisons.
let simulation;
let launch = null;
// Pause the replay when capture starts or the page becomes hidden.
const flow = setupMotionCapture(launchThrow, () => {
  if (simulation) simulation.running = false;
  $("throwPause").textContent = "Resume replay";
});

// Load the launch data, display speed and spin, and scroll to the running replay.

function launchThrow(result) {
  try {
    simulation ??= createSimulation();
  } catch (error) {
    status(
      "The 3D view could not start. Check that WebGL is enabled, then reload the page.",
    );
    return;
  }
  $("throwDisplay").hidden = false;
  launch = { ...result, object: $("throwObject").value };
  simulation.launch(launch);
  $("throwResults").hidden = false;
  $("throwPause").disabled = false;
  $("throwReplay").disabled = false;
  $("throwPause").textContent = "Pause replay";
  $("throwLaunchSpeed").textContent =
    `${Math.hypot(...result.velocity).toFixed(2)} m/s`;
  $("throwLaunchSpin").textContent =
    `${Math.hypot(...result.omega).toFixed(2)} rad/s`;
  $("throwComponents").textContent = result.omega
    .map((value, i) => `${["X", "Y", "Z"][i]} ${value.toFixed(2)}`)
    .join(" · ");
  $("throwSource").textContent = result.measured
    ? "Peak-speed phone estimate"
    : "Example throw · simulated input";
  $("throwLive").textContent = "";
  status(
    result.measured
      ? "Peak speed captured. The replay uses spin and orientation from that same instant."
      : "Example throw running. Enable phone motion to capture your own.",
  );
  $("throwPeakTime").textContent = result.measured
    ? "Peak occurred " +
      result.peakTime.toFixed(2) +
      " s into the green capture window."
    : "Simulated input for trying the replay.";
  $("throwDisplay").scrollIntoView({ behavior: "auto", block: "start" });
  $("throwReplayHeading").focus({ preventScroll: true });
}

// Try a known launch without granting phone sensor access.
$("throwDemo").addEventListener("click", () => {
  flow.cancel();
  launchThrow({
    velocity: [0.8, 0.25, -0.4],
    omega: [2, 0.025, 0.025],
    quaternion: [0, 0, 0, 1],
    measured: false,
  });
});
// Pause, resume, or restart a replay that reached its time limit.
$("throwPause").addEventListener("click", () => {
  if (simulation.finished) {
    launchThrow(launch);
    return;
  }
  simulation.running = !simulation.running;
  $("throwPause").textContent = simulation.running
    ? "Pause replay"
    : "Resume replay";
});
// Replay the saved launch from its starting position and orientation.
$("throwReplay").addEventListener("click", () => launchThrow(launch));
// Reuse the launch with another shape to compare rotational behavior.
$("throwObject").addEventListener("change", () => {
  $("throwShapeInfo").textContent = objects[$("throwObject").value].description;
  if (launch) launchThrow({ ...launch, object: $("throwObject").value });
});

// Set up the phone-throw scene, camera, lights, axes, trajectory, and replay controls.

function createSimulation() {
  const host = $("throwScene");
  // Create the WebGL canvas only when the first replay is requested.
  const renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true });
  renderer.setPixelRatio(Math.min(devicePixelRatio, 2));
  host.appendChild(renderer.domElement);
  const scene = new THREE.Scene();
  scene.add(new THREE.HemisphereLight(0xc3e7ff, 0x142339, 3));
  const light = new THREE.DirectionalLight(0xffffff, 3);
  light.position.set(1, 2, 3);
  scene.add(light);
  const camera = new THREE.PerspectiveCamera(45, 1, 0.001, 1000);
  camera.position.set(0.38, 0.27, 0.48);
  const controls = new OrbitControls(camera, renderer.domElement);
  controls.enableDamping = true;
  controls.minDistance = 0.2;
  controls.maxDistance = 5;
  // Attach colored body axes and keep the white momentum arrow in the world frame.
  const body = new THREE.Group();
  const axes = new THREE.AxesHelper(0.24);
  axes.setColors(0xff5151, 0x4bec80, 0x549cff);
  axes.material.depthTest = false;
  axes.renderOrder = 2;
  body.add(axes);
  scene.add(body);
  const momentumArrow = new THREE.ArrowHelper(
    new THREE.Vector3(0, 1, 0),
    new THREE.Vector3(),
    0.28,
    0xffffff,
    0.035,
    0.018,
  );
  scene.add(momentumArrow);
  const path = new THREE.Line(
    new THREE.BufferGeometry(),
    new THREE.LineBasicMaterial({
      color: 0x68e4ef,
      transparent: true,
      opacity: 0.5,
    }),
  );
  scene.add(path);
  const material = new THREE.MeshStandardMaterial({
    metalness: 0.35,
    roughness: 0.35,
  });
  let mesh;
  let inertia;
  let omega;
  let velocity;
  let position = new THREE.Vector3();
  let time = 0;
  let initialEnergy;
  let initialMomentum;
  let initialAngle;
  let accumulator = 0;
  let previous = performance.now();
  let lastReadout = 0;
  // Expose playback state and the launch method to the page controls.
  const api = {
    running: false,
    finished: false,
    // Rebuild the chosen object and reset motion, trajectory, and conservation checks.
    launch(result) {
      const object = objects[result.object];
      inertia = objectInertia(object);
      if (mesh) {
        body.remove(mesh);
        mesh.geometry.dispose();
      }
      material.color.setHex(object.color);
      mesh = new THREE.Mesh(objectGeometry(object), material);
      body.add(mesh);
      omega = result.omega.slice();
      velocity = new THREE.Vector3(...result.velocity);
      position.set(0, 0, 0);
      body.position.copy(position);
      body.quaternion.fromArray(result.quaternion);
      time = 0;
      api.finished = false;
      accumulator = 0;
      controls.target.set(0, 0, 0);
      camera.position.set(0.38, 0.27, 0.48);
      initialEnergy = energy(omega, inertia);
      initialMomentum = angularMomentum(omega, inertia);
      initialAngle = alignment();
      const order = rankAxes(inertia);
      const fractions = omega.map((value, i) => inertia[i] * value * value);
      const dominant = fractions.indexOf(Math.max(...fractions));
      $("throwBehavior").textContent =
        initialMomentum < 1e-8
          ? "Almost no spin. The object coasts while keeping nearly the same orientation."
          : object.symmetryAxis !== undefined
            ? "This symmetric object has two equal principal moments. Its symmetry axis can wobble or precess around the fixed angular momentum. It has no distinct intermediate principal moment and does not automatically level out."
            : fractions[dominant] / (2 * initialEnergy) < 0.9
              ? "Mixed-axis launch. The object can wobble or tumble as its body axes move around its fixed angular momentum."
              : dominant === order[1]
                ? "Near the intermediate axis. Small off-axis spin can grow into tumbling and flips."
                : "Near a stable principal axis. Small disturbances produce wobble around a steady spin.";
      path.geometry.dispose();
      path.geometry = new THREE.BufferGeometry().setFromPoints([
        new THREE.Vector3(),
        new THREE.Vector3(),
      ]);
      api.running = true;
      controls.update();
      updateReadout();
    },
  };

  // Measure the acute angle between angular momentum and the reference body axis.

  function alignment() {
    const momentum = new THREE.Vector3(
      ...omega.map((value, i) => value * inertia[i]),
    );
    if (momentum.lengthSq() < 1e-16) return null;
    const object = objects[launch.object];
    const referenceAxis = object.symmetryAxis ?? rankAxes(inertia)[2];
    return THREE.MathUtils.radToDeg(
      Math.acos(
        THREE.MathUtils.clamp(
          Math.abs(momentum.getComponent(referenceAxis)) / momentum.length(),
          0,
          1,
        ),
      ),
    );
  }

  // Refresh replay distance and alignment; pause if conservation error exceeds one percent.

  function updateReadout() {
    const angle = alignment();
    $("throwElapsed").textContent =
      `${time.toFixed(1)} s · distance ${velocity.length() * time < 100 ? (velocity.length() * time).toFixed(2) : (velocity.length() * time).toFixed(0)} m`;
    const reference =
      objects[launch.object].symmetryAxis !== undefined
        ? "symmetry axis"
        : "maximum-inertia axis";
    $("throwAlignment").textContent =
      angle === null
        ? "No measurable angular momentum"
        : `${angle.toFixed(1)}° from the ${reference}`;
    const behavior =
      objects[launch.object].symmetryAxis !== undefined
        ? "Watch the symmetry axis precess around the white angular-momentum arrow."
        : "Watch for wobble or repeated flips.";
    $("throwAlignmentChange").textContent =
      angle === null
        ? ""
        : `At release: ${initialAngle.toFixed(1)}°. ${behavior} Zero gravity provides no automatic leveling.`;
    const energyDrift =
      initialEnergy > 1e-12
        ? Math.abs(energy(omega, inertia) / initialEnergy - 1)
        : 0;
    const momentumDrift =
      initialMomentum > 1e-12
        ? Math.abs(angularMomentum(omega, inertia) / initialMomentum - 1)
        : 0;
    if (Math.max(energyDrift, momentumDrift) > 0.01) {
      api.running = false;
      $("throwPause").textContent = "Resume replay";
      status(
        "Replay paused because numerical drift became too large. Replay or capture a gentler throw.",
      );
    }
  }

  // Integrate spin, move the object, follow it with the camera, and render the replay.

  function frame(now) {
    requestAnimationFrame(frame);
    const dt = Math.min((now - previous) / 1000, 0.05);
    previous = now;
    if (api.running && launch) {
      accumulator += dt;
      const step = 1 / 480;
      while (accumulator >= step) {
        const old = omega;
        omega = rk4(omega, inertia, step);
        const spin = new THREE.Vector3(
          ...omega.map((value, i) => (value + old[i]) / 2),
        );
        const angle = spin.length() * step;
        if (angle)
          body.quaternion
            .multiply(
              new THREE.Quaternion().setFromAxisAngle(spin.normalize(), angle),
            )
            .normalize();
        time += step;
        accumulator -= step;
      }
      const next = velocity.clone().multiplyScalar(time);
      const travel = next.clone().sub(position);
      position.copy(next);
      body.position.copy(position);
      camera.position.add(travel);
      controls.target.add(travel);
      const points = path.geometry.attributes.position;
      // The camera follows the object. A short trail preserves its travel direction.
      points.setXYZ(
        0,
        ...position
          .clone()
          .addScaledVector(velocity, -Math.min(time, 0.8))
          .toArray(),
      );
      points.setXYZ(1, ...position.toArray());
      points.needsUpdate = true;
      path.geometry.computeBoundingSphere();
      if (time >= 60) {
        api.running = false;
        api.finished = true;
        $("throwPause").textContent = "Restart replay";
        status("60-second replay complete. Tap Replay throw to watch again.");
      }
    }
    if (launch) {
      momentumArrow.position.copy(body.position);
      const momentum = new THREE.Vector3(
        ...omega.map((value, i) => value * inertia[i]),
      ).applyQuaternion(body.quaternion);
      momentumArrow.visible = momentum.lengthSq() > 1e-16;
      if (momentumArrow.visible)
        momentumArrow.setDirection(momentum.normalize());
      if (now - lastReadout > 100) {
        updateReadout();
        lastReadout = now;
      }
    }
    const { width, height } = host.getBoundingClientRect();
    if (width && height) {
      const pixelRatio = renderer.getPixelRatio();
      if (
        renderer.domElement.width !== Math.round(width * pixelRatio) ||
        renderer.domElement.height !== Math.round(height * pixelRatio)
      ) {
        renderer.setSize(width, height, false);
        camera.aspect = width / height;
        camera.updateProjectionMatrix();
      }
      controls.update();
      renderer.render(scene, camera);
    }
  }
  requestAnimationFrame(frame);
  return api;
}
