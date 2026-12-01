// Euler's equations in the principal-axis, body-fixed frame.
// Use Euler torque-free equations to calculate how the three spin components change.
export function derivative(w, I) {
  const [x, y, z] = w;
  const [a, b, c] = I;
  return [((b - c) * y * z) / a, ((c - a) * z * x) / b, ((a - b) * x * y) / c];
}
// Advance angular velocity by dt seconds using four Runge-Kutta derivative estimates.
export function rk4(w, I, dt) {
  const k1 = derivative(w, I);
  // Build an intermediate spin estimate for the next Runge-Kutta stage.
  const plus = (v, k, f) => v.map((x, i) => x + f * k[i]);
  const k2 = derivative(plus(w, k1, dt / 2), I);
  const k3 = derivative(plus(w, k2, dt / 2), I);
  const k4 = derivative(plus(w, k3, dt), I);
  return w.map(
    (x, i) => x + (dt * (k1[i] + 2 * k2[i] + 2 * k3[i] + k4[i])) / 6,
  );
}
// Calculate rotational kinetic energy in joules from spin and principal moments of inertia.
export function energy(w, I) {
  return 0.5 * w.reduce((s, x, i) => s + I[i] * x * x, 0);
}
// Calculate angular momentum magnitude from the three body-axis components.
export function angularMomentum(w, I) {
  return Math.hypot(...w.map((x, i) => x * I[i]));
}
// Return axis indices ordered from smallest to largest moment of inertia.
export function rankAxes(I) {
  return [0, 1, 2].sort((a, b) => I[a] - I[b]);
}
