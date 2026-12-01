import {
  ThrowCapture,
  linearAcceleration,
  rotationRate,
} from "./throw-motion.js?v=4";

// Connect phone permissions, calibration, red countdown, green capture, and automatic replay.

export function setupMotionCapture(onLaunch, onHide) {
  // Find setup controls and the colored capture screen by id.
  const $ = (id) => document.getElementById(id);
  // Show instructions or recoverable capture errors in the setup panel.
  const status = (message) => {
    $("throwStatus").textContent = message;
  };
  // Track sensor access, calibration, capture phase, timers, and recent stance samples.
  let ready = false;
  let pendingPermission = false;
  let lastSensor = null;
  let calibration = null;
  let bias = null;
  let phase = "setup";
  let timer;
  let permissionTimer;
  let capture = null;
  let stance = [];
  let deadline = 0;
  let lastCountdown = null;

  // Lock setup controls while busy and enable them when sensor and calibration requirements are met.

  function setBusy(busy) {
    $("throwObject").disabled = busy;
    $("throwEnable").disabled = busy || ready;
    $("throwCalibrate").disabled = busy || !ready;
    $("throwGesture").disabled = busy || !bias;
    $("throwDemo").disabled = busy;
  }

  // Clear the active timer, discard unfinished capture data, and close the colored screen.

  function cancel(message) {
    clearTimeout(timer);
    capture = null;
    calibration = null;
    phase = "setup";
    $("throwCue").hidden = true;
    document.body.classList.remove("throw-capturing");
    $("throwLive").textContent = "";
    setBusy(false);
    if (message) status(message);
  }

  // Show the full-screen red or green instructions and focus the Cancel button.

  function showCue(color, title, instruction) {
    $("throwCue").hidden = false;
    $("throwCue").dataset.phase = color;
    $("throwCueTitle").textContent = title;
    $("throwCueInstruction").textContent = instruction;
    $("throwCancel").focus();
    document.body.classList.add("throw-capturing");
  }

  // After the red countdown, require a still stance and begin two seconds of green recording.

  function beginCapture() {
    if (phase !== "countdown") return;
    const now = performance.now();
    const recent = stance.filter((sample) => now - sample.time <= 400);
    const still =
      recent.length >= 6 &&
      recent.every(
        (sample) =>
          Math.hypot(...sample.gyro.map((value, i) => value - bias.gyro[i])) <
            0.25 &&
          Math.hypot(
            ...sample.acceleration.map(
              (value, i) => value - bias.acceleration[i],
            ),
          ) < 0.8,
      );
    if (lastSensor === null || now - lastSensor > 150 || !still) {
      cancel(
        "Hold your stance still during the final moment of the red countdown, then try again.",
      );
      return;
    }
    phase = "capture";
    capture = new ThrowCapture(bias.acceleration, bias.gyro);
    deadline = now + 2000;
    showCue(
      "green",
      "THROW",
      "Make a gentle throwing motion. Keep hold of your phone.",
    );
    $("throwCueCount").textContent = "Capturing for 2 seconds";
    timer = setTimeout(finishCapture, 2000);
  }

  // Validate the recording and launch from the fastest sample and its matching spin.

  function finishCapture() {
    if (phase !== "capture") return;
    const result = capture;
    const now = performance.now();
    if (
      !result ||
      result.samples < 12 ||
      now - result.time > 150 ||
      !result.peak ||
      result.peak.speed < 0.1
    ) {
      cancel(
        "No clear throw was captured. Start still, wait for green, and make one short gesture.",
      );
      return;
    }
    const peak = result.peak;
    cancel();
    onLaunch({
      velocity: peak.velocity,
      omega: peak.omega,
      quaternion: peak.quaternion,
      measured: true,
      peakTime: (peak.time - (deadline - 2000)) / 1000,
    });
  }

  // Route complete sensor samples into calibration, stance checks, or the active recording.

  function receiveMotion(event) {
    const acceleration = linearAcceleration(event);
    const gyro = rotationRate(event);
    if (!acceleration || !gyro) {
      if (phase === "capture")
        cancel("Motion readings were incomplete. Recalibrate and try again.");
      return;
    }
    const now = performance.now();
    lastSensor = now;
    if (!ready) {
      ready = true;
      clearTimeout(permissionTimer);
      setBusy(false);
      status(
        "Sensors connected. Choose your object, keep the phone still, then tap Calibrate.",
      );
    }
    if (phase === "calibration") {
      calibration.samples.push({ acceleration, gyro });
      if (now - calibration.start >= 1000) {
        const samples = calibration.samples;
        // Average still samples to estimate sensor baseline offsets.
        const average = (field) =>
          [0, 1, 2].map(
            (i) =>
              samples.reduce((sum, sample) => sum + sample[field][i], 0) /
              samples.length,
          );
        const accelerationBias = average("acceleration");
        const gyroBias = average("gyro");
        const moving = samples.some(
          (sample) =>
            Math.hypot(...sample.gyro) > 0.12 ||
            Math.hypot(
              ...sample.acceleration.map(
                (value, i) => value - accelerationBias[i],
              ),
            ) > 0.5,
        );
        if (
          samples.length < 12 ||
          moving ||
          Math.hypot(...accelerationBias) > 1
        ) {
          cancel(
            "Calibration needs one second of still readings. Set the phone still and try again.",
          );
          return;
        }
        bias = { acceleration: accelerationBias, gyro: gyroBias };
        cancel(
          "Calibrated. Tap Start throw, take your stance during red, then make your gesture when green appears.",
        );
      }
      return;
    }
    if (phase === "countdown") {
      stance.push({ acceleration, gyro, time: now });
      stance = stance.filter((sample) => now - sample.time <= 500);
      const remaining = Math.max(1, Math.ceil((deadline - now) / 1000));
      if (remaining !== lastCountdown) {
        $("throwCueCount").textContent = String(remaining);
        lastCountdown = remaining;
      }
    }
    if (phase === "capture") {
      // Exclude samples delivered after the green window's deadline.
      if (now > deadline) {
        finishCapture();
        return;
      }
      try {
        capture.add(event, now);
        $("throwCueSpeed").textContent =
          `Peak estimate ${capture.peak.speed.toFixed(2)} m/s`;
      } catch (error) {
        cancel(error.message);
      }
    }
  }

  // Request permission from a user click and subscribe to acceleration and gyro data.
  $("throwEnable").addEventListener("click", async () => {
    if (pendingPermission) return;
    if (!window.isSecureContext || typeof DeviceMotionEvent === "undefined") {
      status(
        "Phone motion requires HTTPS and motion sensors. Open this page on your phone, or try the example.",
      );
      return;
    }
    pendingPermission = true;
    $("throwEnable").disabled = true;
    try {
      if (
        typeof DeviceMotionEvent.requestPermission === "function" &&
        (await DeviceMotionEvent.requestPermission()) !== "granted"
      ) {
        throw new Error(
          "Motion permission was declined. Allow motion in your browser to capture a throw, or try the example.",
        );
      }
      window.removeEventListener("devicemotion", receiveMotion);
      window.addEventListener("devicemotion", receiveMotion);
      status("Waiting for acceleration and gyroscope readings…");
      clearTimeout(permissionTimer);
      permissionTimer = setTimeout(() => {
        if (lastSensor === null || performance.now() - lastSensor > 1500) {
          ready = false;
          bias = null;
          cancel(
            "No complete motion readings arrived. Open this page directly in Safari or Chrome on a phone, or try the example.",
          );
        }
      }, 4000);
    } catch (error) {
      status(error.message);
      $("throwEnable").disabled = false;
    } finally {
      pendingPermission = false;
    }
  });

  // Collect a second of still readings and time out if samples stop.
  $("throwCalibrate").addEventListener("click", () => {
    cancel();
    bias = null;
    phase = "calibration";
    calibration = { start: performance.now(), samples: [] };
    setBusy(true);
    status("Keep the phone completely still for one second…");
    timer = setTimeout(
      () => cancel("Calibration timed out. Check motion access and try again."),
      2500,
    );
  });

  // Start the red countdown after verifying calibration and fresh sensor data.
  $("throwGesture").addEventListener("click", () => {
    if (!bias || phase !== "setup") return;
    if (lastSensor === null || performance.now() - lastSensor > 150) {
      ready = false;
      bias = null;
      cancel("Motion readings stopped. Enable phone motion and recalibrate.");
      return;
    }
    onHide();
    phase = "countdown";
    setBusy(true);
    stance = [];
    lastCountdown = 3;
    deadline = performance.now() + 3000;
    $("throwCueCount").textContent = "3";
    $("throwCueSpeed").textContent = "";
    showCue(
      "red",
      "GET READY",
      "Take your stance. Hold still before green. Keep a firm grip on the phone.",
    );
    timer = setTimeout(beginCapture, 3000);
  });
  // Cancel preparation or recording without launching an object.
  $("throwCancel").addEventListener("click", () => {
    cancel("Throw cancelled. You can start again.");
    $("throwGesture").focus();
  });
  // Escape also cancels the colored capture screen.
  document.addEventListener("keydown", (event) => {
    if (event.key === "Escape" && ["countdown", "capture"].includes(phase))
      cancel("Throw cancelled.");
  });
  // Abort capture and invalidate calibration when the user switches away.
  document.addEventListener("visibilitychange", () => {
    if (!document.hidden) return;
    bias = null;
    cancel("Page paused. Recalibrate before another throw.");
    onHide();
  });
  // Stop capture and playback when navigation hides the page.
  window.addEventListener("pagehide", () => {
    bias = null;
    cancel();
    onHide();
  });
  return { cancel };
}
