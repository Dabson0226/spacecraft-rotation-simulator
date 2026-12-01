// All vectors use phone axes: X right, Y toward its top, Z out of the screen.
// Map phone gyro axes to X, Y, Z and convert degrees per second to radians per second.
export function rotationRate(event) {
  const r = event.rotationRate;
  if (!r || ![r.beta, r.gamma, r.alpha].every(Number.isFinite)) return null;
  return [r.beta, r.gamma, r.alpha].map((value) => (value * Math.PI) / 180);
}

// Read acceleration without gravity in m/s² and reject missing components.

export function linearAcceleration(event) {
  const a = event.acceleration;
  if (!a || ![a.x, a.y, a.z].every(Number.isFinite)) return null;
  return [a.x, a.y, a.z];
}

// Calculate central moments of inertia for a uniform rectangular block.

export function boxInertia(mass, [x, y, z]) {
  return [y * y + z * z, x * x + z * z, x * x + y * y].map(
    (value) => (mass * value) / 12,
  );
}

// Cylinder centered on its symmetry axis. innerRadius=0 gives a solid disk.
// Calculate cylinder inertias; zero inner radius gives a solid rod or disk.
export function cylinderInertia(mass, outerRadius, innerRadius, length, axis) {
  const radiusSquared = outerRadius ** 2 + innerRadius ** 2;
  const transverse = (mass * (3 * radiusSquared + length ** 2)) / 12;
  const moments = [transverse, transverse, transverse];
  moments[axis] = (mass * radiusSquared) / 2;
  return moments;
}

// Orient acceleration into the calibration frame before integrating velocity.
// Rotate a vector into the capture starting frame to account for phone orientation changes.
export function rotateVector([x, y, z], [qx, qy, qz, qw]) {
  const tx = 2 * (qy * z - qz * y);
  const ty = 2 * (qz * x - qx * z);
  const tz = 2 * (qx * y - qy * x);
  return [
    x + qw * tx + qy * tz - qz * ty,
    y + qw * ty + qz * tx - qx * tz,
    z + qw * tz + qx * ty - qy * tx,
  ];
}

// Update orientation by one time step and normalize it to limit numerical drift.

export function advanceQuaternion(q, omega, dt) {
  const magnitude = Math.hypot(...omega);
  if (!magnitude) return q.slice();
  const scale = Math.sin((magnitude * dt) / 2) / magnitude;
  const [x, y, z, w] = q;
  const [a, b, c] = omega.map((value) => value * scale);
  const d = Math.cos((magnitude * dt) / 2);
  const next = [
    w * a + x * d + y * c - z * b,
    w * b - x * c + y * d + z * a,
    w * c + x * b - y * a + z * d,
    w * d - x * a - y * b - z * c,
  ];
  const norm = Math.hypot(...next);
  return next.map((value) => value / norm);
}

// Store a gesture starting at rest and preserve its fastest estimated state.
export class ThrowCapture {
  // Initialize sensor offsets, orientation, velocity, and previous-sample history.
  constructor(accelerationBias, gyroBias) {
    this.accelerationBias = accelerationBias;
    this.gyroBias = gyroBias;
    this.quaternion = [0, 0, 0, 1];
    this.velocity = [0, 0, 0];
    this.omega = [0, 0, 0];
    this.previousAcceleration = null;
    this.previousOmega = null;
    this.time = null;
    this.samples = 0;
    this.peak = null;
  }

  // Process a timestamped sensor sample and update the peak-speed snapshot.
  add(event, time) {
    const acceleration = linearAcceleration(event);
    const rate = rotationRate(event);
    if (!acceleration || !rate)
      throw new Error("Linear acceleration and gyroscope data are required.");
    const omega = rate.map((value, i) => value - this.gyroBias[i]);
    const dt = this.time === null ? 0 : (time - this.time) / 1000;
    if (dt < 0 || dt > 0.15)
      throw new Error("Sensor data paused. Keep this page open and try again.");
    // Use midpoint orientation and trapezoidal integration to estimate velocity.
    const averageOmega = omega.map(
      (value, i) => (value + (this.previousOmega?.[i] ?? value)) / 2,
    );
    const midpoint = advanceQuaternion(this.quaternion, averageOmega, dt / 2);
    const worldAcceleration = rotateVector(
      acceleration.map((value, i) => value - this.accelerationBias[i]),
      midpoint,
    );
    this.velocity = this.velocity.map(
      (value, i) =>
        value +
        (dt *
          (worldAcceleration[i] +
            (this.previousAcceleration?.[i] ?? worldAcceleration[i]))) /
          2,
    );
    this.quaternion = advanceQuaternion(this.quaternion, averageOmega, dt);
    this.omega = omega;
    this.previousAcceleration = worldAcceleration;
    this.previousOmega = omega;
    this.time = time;
    this.samples++;
    if (Math.hypot(...this.velocity) > 40 || Math.hypot(...omega) > 35) {
      throw new Error(
        "The sensor estimate exceeded the supported range. Recalibrate and use a gentler gesture.",
      );
    }
    // Copy speed, spin, orientation, and time together before later samples arrive.
    const speed = Math.hypot(...this.velocity);
    if (this.peak === null || speed > this.peak.speed) {
      this.peak = {
        speed,
        velocity: this.velocity.slice(),
        omega: this.omega.slice(),
        quaternion: this.quaternion.slice(),
        time,
      };
    }
  }
}
