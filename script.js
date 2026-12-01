// Load Three.js, camera controls, and the shared rotation equations.
import * as THREE from "https://cdn.jsdelivr.net/npm/three@0.165.0/build/three.module.js";
import { OrbitControls } from "https://cdn.jsdelivr.net/npm/three@0.165.0/examples/jsm/controls/OrbitControls.js";
import { rk4, energy, angularMomentum, rankAxes } from "./physics.js";
// Find a page element by its HTML id.
const $ = (id) => document.getElementById(id);
// Store simplified spacecraft masses and principal moments of inertia.
const defs = {
  hubble: {
    name: "HUBBLE SPACE TELESCOPE",
    description: "Compact telescope body with two large solar arrays.",
    mass: 11000,
    I: [44000, 92000, 68000],
    size: 9,
  },
  iss: {
    name: "INTERNATIONAL SPACE STATION",
    description:
      "Long truss and solar arrays create strongly unequal inertias.",
    mass: 420000,
    I: [1.8e8, 5.4e8, 4.1e8],
    size: 12,
  },
  voyager: {
    name: "VOYAGER 1",
    description:
      "Dish antenna and long instrument booms form an asymmetric craft.",
    mass: 825,
    I: [2400, 4700, 3100],
    size: 9,
  },
};
// Set up the 3D view, camera movement, and lighting.
const scene = new THREE.Scene();
const camera = new THREE.PerspectiveCamera(44, 1, 0.1, 1000);
camera.position.set(12, 9, 17);
const renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true });
renderer.setPixelRatio(Math.min(devicePixelRatio, 2));
renderer.outputColorSpace = THREE.SRGBColorSpace;
$("scene").appendChild(renderer.domElement);
const controls = new OrbitControls(camera, renderer.domElement);
controls.enableDamping = true;
controls.minDistance = 7;
controls.maxDistance = 65;
scene.add(new THREE.AmbientLight(0xa8c7e8, 1.6));
const light = new THREE.DirectionalLight(0xffffff, 2.4);
light.position.set(6, 9, 10);
scene.add(light);
const rim = new THREE.DirectionalLight(0x4baaff, 1.5);
rim.position.set(-8, -3, -6);
scene.add(rim);
// Scatter points around the scene to create the star background.
const stars = new THREE.BufferGeometry(),
  positions = [];
for (let i = 0; i < 1200; i++) {
  const r = 80 + Math.random() * 100,
    theta = Math.random() * Math.PI * 2,
    u = Math.random() * 2 - 1;
  positions.push(
    r * Math.sqrt(1 - u * u) * Math.cos(theta),
    r * u,
    r * Math.sqrt(1 - u * u) * Math.sin(theta),
  );
}
stars.setAttribute("position", new THREE.Float32BufferAttribute(positions, 3));
scene.add(
  new THREE.Points(
    stars,
    new THREE.PointsMaterial({
      color: 0x90b5d8,
      size: 0.32,
      sizeAttenuation: true,
    }),
  ),
);
// Reuse materials for spacecraft metal, insulation, solar panels, and dark parts.
const mats = {
  white: new THREE.MeshStandardMaterial({
    color: 0xdbe7f0,
    metalness: 0.7,
    roughness: 0.35,
  }),
  metal: new THREE.MeshStandardMaterial({
    color: 0x7e99b1,
    metalness: 0.8,
    roughness: 0.3,
  }),
  dark: new THREE.MeshStandardMaterial({
    color: 0x273e57,
    metalness: 0.6,
    roughness: 0.45,
  }),
  gold: new THREE.MeshStandardMaterial({
    color: 0xe5b56b,
    metalness: 0.65,
    roughness: 0.35,
  }),
  solar: new THREE.MeshStandardMaterial({
    color: 0x1b4d8e,
    metalness: 0.45,
    roughness: 0.28,
    side: THREE.DoubleSide,
  }),
  black: new THREE.MeshStandardMaterial({
    color: 0x152433,
    metalness: 0.5,
    roughness: 0.45,
  }),
};
let body = new THREE.Group();
scene.add(body);
// Create a rectangular spacecraft part and attach it at the requested position.
function box(parent, w, h, d, x, y, z, mat) {
  const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), mat);
  m.position.set(x, y, z);
  parent.add(m);
  return m;
}
// Create a cylindrical part, position it, and optionally tilt it around X.
function cylinder(parent, r1, r2, h, x, y, z, mat, rotX = 0) {
  const m = new THREE.Mesh(new THREE.CylinderGeometry(r1, r2, h, 32), mat);
  m.position.set(x, y, z);
  m.rotation.x = rotX;
  parent.add(m);
  return m;
}
// Add a spherical part at the requested position on the spacecraft.
function sphere(parent, r, x, y, z, mat) {
  const m = new THREE.Mesh(new THREE.SphereGeometry(r, 20, 14), mat);
  m.position.set(x, y, z);
  parent.add(m);
}
// Build solar panels with metal grid lines and a supporting crossbar.
function panels(parent, positions, width, height) {
  positions.forEach(([x, y, z]) => {
    box(parent, width, height, 0.07, x, y, z, mats.solar);
    for (let i = -2; i <= 2; i++)
      box(parent, 0.018, height, 0.09, x + (i * width) / 6, y, z, mats.metal);
    box(parent, width, 0.025, 0.1, x, y, z, mats.metal);
  });
}
// Body-fixed axes follow the same quaternion as the spacecraft.
const bodyAxes = new THREE.Group();
const axisDirections = [
  [new THREE.Vector3(1, 0, 0), 0xff5151],
  [new THREE.Vector3(0, 1, 0), 0x4bec80],
  [new THREE.Vector3(0, 0, 1), 0x549cff],
];
for (const [direction, color] of axisDirections) {
  const arrow = new THREE.ArrowHelper(
    direction,
    new THREE.Vector3(),
    6.5,
    color,
    0.55,
    0.32,
  );
  for (const part of [arrow.line, arrow.cone]) {
    part.material.depthTest = false;
    part.renderOrder = 1;
  }
  bodyAxes.add(arrow);
}

// Replace the current model with the selected spacecraft and refresh its inertia values.

function makeCraft(key) {
  body.remove(bodyAxes);
  scene.remove(body);
  body.traverse((o) => {
    if (o.isMesh) o.geometry.dispose();
  });
  body = new THREE.Group();
  body.add(bodyAxes);
  scene.add(body);
  if (key === "hubble") {
    cylinder(body, 1, 1, 4, 0, 0, 0, mats.white, Math.PI / 2);
    cylinder(body, 1.12, 1.12, 0.65, 0, 0, -1.45, mats.metal, Math.PI / 2);
    cylinder(body, 0.86, 0.86, 0.5, 0, 0, 2.15, mats.gold, Math.PI / 2);
    box(body, 6, 0.12, 0.14, 0, 0, 0, mats.metal);
    panels(
      body,
      [
        [-3, 0, 0],
        [3, 0, 0],
      ],
      3,
      1.8,
    );
  } else if (key === "iss") {
    box(body, 11, 0.16, 0.22, 0, 0, 0, mats.metal);
    for (let i = -3; i <= 3; i++)
      box(body, 0.08, 0.35, 0.35, i * 1.5, 0, 0, mats.white);
    for (let i = -3; i <= 3; i += 2) {
      panels(
        body,
        [
          [i * 1.5, 1.8, 0],
          [i * 1.5, -1.8, 0],
        ],
        1.15,
        2.8,
      );
    }
    for (let z = -2; z <= 2; z += 1.3)
      cylinder(body, 0.65, 0.65, 1.2, 0, 0, z, mats.white, Math.PI / 2);
    box(body, 1.7, 0.65, 0.7, 0, 0, 2.6, mats.gold);
  } else {
    cylinder(body, 0.8, 0.9, 1.5, 0, 0, 0, mats.gold, Math.PI / 2);
    const dish = cylinder(
      body,
      2,
      0.3,
      0.45,
      0,
      0,
      1.05,
      mats.white,
      Math.PI / 2,
    );
    cylinder(body, 0.08, 0.08, 1.2, 0, 0, 1.6, mats.metal, Math.PI / 2);
    sphere(body, 0.15, 0, 0, 2.2, mats.gold);
    box(body, 5, 0.1, 0.1, 2, 0, -0.6, mats.metal);
    box(body, 0.12, 3, 0.12, -0.7, 1.5, -0.7, mats.metal);
    sphere(body, 0.5, 4.5, 0, -0.6, mats.black);
    box(body, 1, 0.55, 0.7, -1.1, -0.6, -0.5, mats.dark);
  }
  body.rotation.set(0, 0, 0);
  body.quaternion.identity();
  $("modelName").textContent = defs[key].name;
  $("craftDescription").textContent = defs[key].description;
  const d = defs[key];
  $("ix").textContent = d.I[0].toLocaleString();
  $("iy").textContent = d.I[1].toLocaleString();
  $("iz").textContent = d.I[2].toLocaleString();
}
// Track the spacecraft choice, spin, elapsed time, and playback state.
let key = "hubble",
  w = [0.1, 0.02, 0.01],
  elapsed = 0,
  running = false,
  previous = performance.now(),
  accumulator = 0;
const fixedDt = 1 / 240;
// Read the three initial spin components in radians per second and update the readouts.
function readSliders() {
  w = ["wx", "wy", "wz"].map((id) => Number($(id).value));
  updateTelemetry();
}
// Put preset spin values into the sliders and read them into the simulation.
function setSliders(values) {
  ["wx", "wy", "wz"].forEach((id, i) => {
    $(id).value = values[i].toFixed(2);
  });
  readSliders();
}
// Display rotational energy, angular momentum, spin speed, elapsed time, and axis stability.
function updateTelemetry() {
  ["wx", "wy", "wz"].forEach((id, i) => {
    $(id + "Out").textContent = Number($(id).value).toFixed(2);
  });
  const I = defs[key].I;
  $("energy").textContent = energy(w, I).toLocaleString(undefined, {
    maximumFractionDigits: 2,
  });
  $("momentum").textContent = angularMomentum(w, I).toLocaleString(undefined, {
    maximumFractionDigits: 2,
  });
  $("speed").textContent = Math.hypot(...w).toFixed(3);
  $("time").textContent = "T + " + elapsed.toFixed(2) + " s";
  const order = rankAxes(I),
    labels = ["X", "Y", "Z"];
  const dominant = w.reduce(
    (best, v, i) => (Math.abs(v) > Math.abs(w[best]) ? i : best),
    0,
  );
  const state =
    dominant === order[1]
      ? "Intermediate axis: unstable to small perturbations."
      : dominant === order[0]
        ? "Minimum inertia axis: stable to small perturbations."
        : "Maximum inertia axis: stable to small perturbations.";
  $("analysis").textContent =
    `Initial/body-axis dominance: ${labels[dominant]}. ${state} In ideal torque-free motion, no automatic settling occurs.`;
}
// Pause the simulation and update its button and status label.
function stop() {
  running = false;
  $("toggle").textContent = "▶ Start simulation";
  $("status").textContent = "PAUSED";
}
// Return the spacecraft to its starting orientation and reset the clock.
function reset() {
  stop();
  elapsed = 0;
  accumulator = 0;
  makeCraft(key);
  readSliders();
  $("status").textContent = "READY";
}
// Changing spacecraft rebuilds the model and resets the experiment.
$("craft").addEventListener("change", (e) => {
  key = e.target.value;
  reset();
});
// Editing a spin slider pauses playback and updates its initial value.
["wx", "wy", "wz"].forEach((id) =>
  $(id).addEventListener("input", () => {
    if (running) stop();
    readSliders();
  }),
);
// Toggle between running and paused when the playback button is clicked.
$("toggle").addEventListener("click", () => {
  running = !running;
  $("toggle").textContent = running
    ? "Ⅱ Pause simulation"
    : "▶ Resume simulation";
  $("status").textContent = running ? "SIMULATING" : "PAUSED";
});
// Connect the Reset button to the reset function.
$("reset").addEventListener("click", reset);
// Preset buttons select the minimum, intermediate, or maximum inertia axis.
document.querySelectorAll("[data-preset]").forEach((btn) =>
  btn.addEventListener("click", () => {
    const order = rankAxes(defs[key].I),
      index = order[{ min: 0, mid: 1, max: 2 }[btn.dataset.preset]],
      values = [0.01, 0.01, 0.01];
    values[index] = 0.35;
    setSliders(values);
    reset();
  }),
);
// Advance torque-free rotation in fixed steps, resize the view, and draw each frame.
function animate(now) {
  requestAnimationFrame(animate);
  const delta = Math.min((now - previous) / 1000, 0.05);
  previous = now;
  if (running) {
    accumulator += delta;
    let steps = 0;
    while (accumulator >= fixedDt && steps < 20) {
      const old = w;
      w = rk4(w, defs[key].I, fixedDt);
      const avg = old.map((v, i) => (v + w[i]) / 2);
      const rotation = new THREE.Vector3(...avg),
        angle = rotation.length() * fixedDt;
      if (angle > 0)
        body.quaternion.multiply(
          new THREE.Quaternion().setFromAxisAngle(rotation.normalize(), angle),
        );
      elapsed += fixedDt;
      accumulator -= fixedDt;
      steps++;
    }
    updateTelemetry();
  }
  controls.update();
  const rect = $("scene").getBoundingClientRect();
  if (rect.width && rect.height) {
    const width = Math.round(rect.width),
      height = Math.round(rect.height);
    if (
      renderer.domElement.width !==
        Math.round(width * renderer.getPixelRatio()) ||
      renderer.domElement.height !==
        Math.round(height * renderer.getPixelRatio())
    ) {
      renderer.setSize(width, height, false);
      camera.aspect = width / height;
      camera.updateProjectionMatrix();
    }
  }
  renderer.render(scene, camera);
}
// Build the first model and start the animation loop on page load.
makeCraft(key);
updateTelemetry();
requestAnimationFrame(animate);
