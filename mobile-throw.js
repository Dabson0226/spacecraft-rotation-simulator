import * as THREE from 'three';
import { OrbitControls } from 'https://cdn.jsdelivr.net/npm/three@0.165.0/examples/jsm/controls/OrbitControls.js';
import { rk4, rankAxes, energy, angularMomentum } from './physics.js';
import { ThrowCapture, linearAcceleration, rotationRate, boxInertia, cylinderInertia } from './throw-motion.js?v=2';

const $ = id => document.getElementById(id);
const status = message => { $('throwStatus').textContent = message; };
const objects = {
  disk: { radius: 0.10, thickness: 0.012, mass: 0.20, color: 0x68e4ef, symmetryAxis: 2,
    description: 'Uniform solid disk · diameter 20 cm · thickness 1.2 cm · mass 200 g. Blue Z is its symmetry axis.' },
  tube: { radius: 0.022, innerRadius: 0.016, length: 0.28, mass: 0.15, color: 0xe5b56b, symmetryAxis: 1,
    description: 'Uniform hollow tube · length 28 cm · outer diameter 4.4 cm · inner diameter 3.2 cm · mass 150 g. Green Y runs along the tube.' },
  block: { dimensions: [0.12, 0.08, 0.05], mass: 0.4, color: 0xb5a4ff,
    description: 'Uniform rectangular block · 12 × 8 × 5 cm · mass 400 g. Its three unequal principal moments allow intermediate-axis flips.' },
};
$('throwShapeInfo').textContent = objects[$('throwObject').value].description;

function objectInertia(object) {
  if (object.dimensions) return boxInertia(object.mass, object.dimensions);
  return cylinderInertia(object.mass, object.radius, object.innerRadius ?? 0,
    object.length ?? object.thickness, object.symmetryAxis);
}

function objectGeometry(object) {
  if (object.dimensions) return new THREE.BoxGeometry(...object.dimensions);
  if (object.innerRadius) {
    const shape = new THREE.Shape();
    shape.absarc(0, 0, object.radius, 0, Math.PI * 2, false);
    const hole = new THREE.Path();
    hole.absarc(0, 0, object.innerRadius, 0, Math.PI * 2, true);
    shape.holes.push(hole);
    const geometry = new THREE.ExtrudeGeometry(shape, { depth: object.length, bevelEnabled: false, curveSegments: 48 });
    geometry.translate(0, 0, -object.length / 2);
    geometry.rotateX(-Math.PI / 2);
    return geometry;
  }
  const geometry = new THREE.CylinderGeometry(object.radius, object.radius, object.thickness, 64);
  geometry.rotateX(Math.PI / 2);
  return geometry;
}
let sensorReady = false;
let lastSensor = null;
let calibration = null;
let bias = null;
let capture = null;
let captureStarted = 0;
let captureTimer;
let sensorTimer;
let permissionPending = false;
let calibrationTimer;
let simulation;
let launch = null;

function cancelCapture(message) {
  capture = null;
  clearTimeout(captureTimer);
  $('throwGesture').textContent = 'Hold to wind up · lift thumb to launch';
  $('throwGesture').classList.remove('recording');
  if (message) status(message);
}

function abortCalibration(message) {
  clearTimeout(calibrationTimer);
  calibration = null;
  bias = null;
  $('throwCalibrate').disabled = !sensorReady;
  $('throwGesture').disabled = true;
  status(message);
}

function receiveMotion(event) {
  const acceleration = linearAcceleration(event);
  const gyro = rotationRate(event);
  if (!acceleration || !gyro) return;
  const now = performance.now();
  lastSensor = now;
  if (!sensorReady) {
    sensorReady = true;
    clearTimeout(sensorTimer);
    $('throwCalibrate').disabled = false;
    status('Sensors connected. Place the phone still, then tap Calibrate.');
  }
  if (calibration) {
    calibration.samples.push({ acceleration, gyro });
    if (now - calibration.start >= 1000) {
      const samples = calibration.samples;
      if (samples.length < 12) {
        abortCalibration('Too few sensor samples. Keep this page visible and recalibrate.');
        return;
      }
      const average = field => [0, 1, 2].map(i => samples.reduce((sum, sample) => sum + sample[field][i], 0) / samples.length);
      const accelerationBias = average('acceleration');
      const gyroBias = average('gyro');
      const moving = samples.some(sample => Math.hypot(...sample.gyro) > 0.12 ||
        Math.hypot(...sample.acceleration.map((value, i) => value - accelerationBias[i])) > 0.5);
      if (moving || Math.hypot(...accelerationBias) > 1) {
        abortCalibration('The phone moved during calibration. Set it still and try again.');
        return;
      }
      bias = { acceleration: accelerationBias, gyro: gyroBias };
      clearTimeout(calibrationTimer);
      calibration = null;
      $('throwCalibrate').disabled = false;
      $('throwGesture').disabled = false;
      status('Ready. Start still, hold the throw button, wind up, then lift your thumb at virtual release. Keep holding the phone.');
    }
  }
  if (capture) {
    try {
      capture.add(event, now);
      $('throwLive').textContent = `Estimated speed ${Math.hypot(...capture.velocity).toFixed(2)} m/s · spin ${Math.hypot(...capture.omega).toFixed(2)} rad/s`;
    } catch (error) {
      cancelCapture(error.message);
    }
  }
}

$('throwEnable').addEventListener('click', async () => {
  if (permissionPending) return;
  if (!window.isSecureContext || typeof DeviceMotionEvent === 'undefined') {
    status('Phone motion requires HTTPS and a browser with motion sensors. You can try the example throw below.');
    return;
  }
  permissionPending = true;
  $('throwEnable').disabled = true;
  try {
    if (typeof DeviceMotionEvent.requestPermission === 'function') {
      const permission = await DeviceMotionEvent.requestPermission();
      if (permission !== 'granted') throw new Error('Motion permission was declined. Allow motion in your browser to capture a throw, or try the example.');
    }
    window.removeEventListener('devicemotion', receiveMotion);
    window.addEventListener('devicemotion', receiveMotion);
    status('Waiting for acceleration and gyroscope readings…');
    clearTimeout(sensorTimer);
    sensorTimer = setTimeout(() => {
      if (lastSensor === null || performance.now() - lastSensor > 1500) {
        sensorReady = false;
        $('throwEnable').disabled = false;
        $('throwCalibrate').disabled = true;
        status('No complete motion readings arrived. Open this page directly in Safari or Chrome on a phone, or try the example.');
      }
    }, 4000);
  } catch (error) {
    status(error.message);
    $('throwEnable').disabled = false;
  } finally {
    permissionPending = false;
  }
});

$('throwCalibrate').addEventListener('click', () => {
  cancelCapture();
  bias = null;
  calibration = { start: performance.now(), samples: [] };
  $('throwCalibrate').disabled = true;
  $('throwGesture').disabled = true;
  status('Keep the phone completely still for one second…');
  clearTimeout(calibrationTimer);
  calibrationTimer = setTimeout(() => {
    if (calibration) abortCalibration('Calibration timed out. Check motion access, then try again.');
  }, 2500);
});

$('throwGesture').addEventListener('pointerdown', event => {
  if (!event.isPrimary || event.button !== 0 || !bias || calibration || capture) return;
  if (lastSensor === null || performance.now() - lastSensor > 150) {
    status('Motion readings stopped. Reconnect sensors and recalibrate.');
    return;
  }
  event.preventDefault();
  $('throwGesture').setPointerCapture(event.pointerId);
  capture = new ThrowCapture(bias.acceleration, bias.gyro);
  captureStarted = performance.now();
  $('throwGesture').textContent = 'Recording · lift thumb at release';
  $('throwGesture').classList.add('recording');
  status('Make a short, gentle throwing gesture. Lift your thumb before braking your hand. Keep hold of the phone.');
  captureTimer = setTimeout(() => cancelCapture('Capture timed out. Start still and complete the gesture within three seconds.'), 3000);
});

$('throwGesture').addEventListener('pointerup', event => {
  if (!capture || !event.isPrimary) return;
  const result = capture;
  const duration = (performance.now() - captureStarted) / 1000;
  cancelCapture();
  if (result.samples < 8 || duration < 0.15 || performance.now() - result.time > 150) {
    status('The gesture was too short or sensor readings were interrupted. Try again.');
    return;
  }
  launchThrow({ velocity: result.velocity, omega: result.omega, quaternion: result.quaternion, measured: true });
});
$('throwGesture').addEventListener('pointercancel', () => cancelCapture('Gesture cancelled. Hold the button and try again.'));
$('throwGesture').addEventListener('lostpointercapture', () => {
  if (capture) cancelCapture('Touch interrupted. Please try again.');
});
document.addEventListener('visibilitychange', () => {
  if (!document.hidden) return;
  cancelCapture();
  if (calibration) abortCalibration('Calibration stopped while the page was hidden.');
  bias = null;
  $('throwGesture').disabled = true;
  if (launch) simulation.running = false;
  $('throwPause').textContent = 'Resume replay';
  status('Page paused. Recalibrate before another phone throw.');
});

function launchThrow(result) {
  try {
    simulation ??= createSimulation();
  } catch (error) {
    status('The 3D view could not start. Check that WebGL is enabled, then reload the page.');
    return;
  }
  launch = { ...result, object: $('throwObject').value };
  simulation.launch(launch);
  $('throwResults').hidden = false;
  $('throwPause').disabled = false;
  $('throwReplay').disabled = false;
  $('throwPause').textContent = 'Pause replay';
  $('throwLaunchSpeed').textContent = `${Math.hypot(...result.velocity).toFixed(2)} m/s`;
  $('throwLaunchSpin').textContent = `${Math.hypot(...result.omega).toFixed(2)} rad/s`;
  $('throwComponents').textContent = result.omega.map((value, i) => `${['X', 'Y', 'Z'][i]} ${value.toFixed(2)}`).join(' · ');
  $('throwSource').textContent = result.measured ? 'Phone sensor estimate' : 'Example throw · simulated input';
  $('throwLive').textContent = '';
  status(result.measured ? 'Virtual release captured. Watch your throw in zero gravity.' : 'Example throw running. Enable phone motion to capture your own.');
}

$('throwDemo').addEventListener('click', () => {
  cancelCapture();
  launchThrow({ velocity: [0.8, 0.25, -0.4], omega: [2, 0.025, 0.025], quaternion: [0, 0, 0, 1], measured: false });
});
$('throwPause').addEventListener('click', () => {
  if (simulation.finished) { launchThrow(launch); return; }
  simulation.running = !simulation.running;
  $('throwPause').textContent = simulation.running ? 'Pause replay' : 'Resume replay';
});
$('throwReplay').addEventListener('click', () => launchThrow(launch));
$('throwObject').addEventListener('change', () => {
  $('throwShapeInfo').textContent = objects[$('throwObject').value].description;
  if (launch) launchThrow({ ...launch, object: $('throwObject').value });
});

function createSimulation() {
  const host = $('throwScene');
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
  const body = new THREE.Group();
  const axes = new THREE.AxesHelper(0.24);
  axes.setColors(0xff5151, 0x4bec80, 0x549cff);
  axes.material.depthTest = false;
  axes.renderOrder = 2;
  body.add(axes);
  scene.add(body);
  const momentumArrow = new THREE.ArrowHelper(new THREE.Vector3(0, 1, 0), new THREE.Vector3(), 0.28, 0xffffff, 0.035, 0.018);
  scene.add(momentumArrow);
  const path = new THREE.Line(new THREE.BufferGeometry(), new THREE.LineBasicMaterial({ color: 0x68e4ef, transparent: true, opacity: 0.5 }));
  scene.add(path);
  const material = new THREE.MeshStandardMaterial({ metalness: 0.35, roughness: 0.35 });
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
  const api = {
    running: false,
    finished: false,
    launch(result) {
      const object = objects[result.object];
      inertia = objectInertia(object);
      if (mesh) { body.remove(mesh); mesh.geometry.dispose(); }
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
      $('throwBehavior').textContent = initialMomentum < 1e-8 ? 'Almost no spin. The object coasts while keeping nearly the same orientation.' :
        object.symmetryAxis !== undefined ? 'This symmetric object has two equal principal moments. Its symmetry axis can wobble or precess around the fixed angular momentum. It has no distinct intermediate principal moment and does not automatically level out.' :
        fractions[dominant] / (2 * initialEnergy) < 0.9 ? 'Mixed-axis launch. The object can wobble or tumble as its body axes move around its fixed angular momentum.' :
        dominant === order[1] ? 'Near the intermediate axis. Small off-axis spin can grow into tumbling and flips.' :
        'Near a stable principal axis. Small disturbances produce wobble around a steady spin.';
      path.geometry.dispose();
      path.geometry = new THREE.BufferGeometry().setFromPoints([new THREE.Vector3(), new THREE.Vector3()]);
      api.running = true;
      controls.update();
      updateReadout();
    },
  };

  function alignment() {
    const momentum = new THREE.Vector3(...omega.map((value, i) => value * inertia[i]));
    if (momentum.lengthSq() < 1e-16) return null;
    const object = objects[launch.object];
    const referenceAxis = object.symmetryAxis ?? rankAxes(inertia)[2];
    return THREE.MathUtils.radToDeg(Math.acos(THREE.MathUtils.clamp(Math.abs(momentum.getComponent(referenceAxis)) / momentum.length(), 0, 1)));
  }

  function updateReadout() {
    const angle = alignment();
    $('throwElapsed').textContent = `${time.toFixed(1)} s · distance ${velocity.length() * time < 100 ? (velocity.length() * time).toFixed(2) : (velocity.length() * time).toFixed(0)} m`;
    const reference = objects[launch.object].symmetryAxis !== undefined ? 'symmetry axis' : 'maximum-inertia axis';
    $('throwAlignment').textContent = angle === null ? 'No measurable angular momentum' : `${angle.toFixed(1)}° from the ${reference}`;
    const behavior = objects[launch.object].symmetryAxis !== undefined ? 'Watch the symmetry axis precess around the white angular-momentum arrow.' : 'Watch for wobble or repeated flips.';
    $('throwAlignmentChange').textContent = angle === null ? '' : `At release: ${initialAngle.toFixed(1)}°. ${behavior} Zero gravity provides no automatic leveling.`;
    const energyDrift = initialEnergy > 1e-12 ? Math.abs(energy(omega, inertia) / initialEnergy - 1) : 0;
    const momentumDrift = initialMomentum > 1e-12 ? Math.abs(angularMomentum(omega, inertia) / initialMomentum - 1) : 0;
    if (Math.max(energyDrift, momentumDrift) > 0.01) {
      api.running = false;
      $('throwPause').textContent = 'Resume replay';
      status('Replay paused because numerical drift became too large. Replay or capture a gentler throw.');
    }
  }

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
        const spin = new THREE.Vector3(...omega.map((value, i) => (value + old[i]) / 2));
        const angle = spin.length() * step;
        if (angle) body.quaternion.multiply(new THREE.Quaternion().setFromAxisAngle(spin.normalize(), angle)).normalize();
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
      points.setXYZ(0, ...position.clone().addScaledVector(velocity, -Math.min(time, 0.8)).toArray());
      points.setXYZ(1, ...position.toArray());
      points.needsUpdate = true;
      path.geometry.computeBoundingSphere();
      if (time >= 60) { api.running = false; api.finished = true; $('throwPause').textContent = 'Restart replay'; status('60-second replay complete. Tap Replay throw to watch again.'); }
    }
    if (launch) {
      momentumArrow.position.copy(body.position);
      const momentum = new THREE.Vector3(...omega.map((value, i) => value * inertia[i])).applyQuaternion(body.quaternion);
      momentumArrow.visible = momentum.lengthSq() > 1e-16;
      if (momentumArrow.visible) momentumArrow.setDirection(momentum.normalize());
      if (now - lastReadout > 100) { updateReadout(); lastReadout = now; }
    }
    const { width, height } = host.getBoundingClientRect();
    if (width && height) {
      const pixelRatio = renderer.getPixelRatio();
      if (renderer.domElement.width !== Math.round(width * pixelRatio) || renderer.domElement.height !== Math.round(height * pixelRatio)) {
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
