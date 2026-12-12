(() => {
  'use strict';

  const {
    COLORS,
    DEFAULT_SLIDE_DURATION_SEC,
    DEFAULT_TRANSITION_DURATION_SEC,
    keys,
    justPressed,
    codeDown,
    codeJustPressed,
    sound,
    createHiDPICanvas,
    drawPolygon
  } = window.ArcadeMashup;

  // 60m clay runway up to the fault line, followed immediately by the ochre sand pit
  const RUNWAY_LENGTH = 60;
  const SAND_PIT_LENGTH = 16;
  const ANGLE_SWEEP_SEC = 2.0; // 90 deg -> 0 deg over 2 seconds while holding Space / Up Arrow
  const JUMP_SLOWMO_SCALE = 0.2; // 5x slow-motion once the player starts the jump
  const JUMP_CAMERA_ZOOM = 2.0; // 2x zoom focused on the jumping character
  const POST_JUMP_HOLD_SEC = 3.0; // Complete slide 3 seconds after landing the jump

  const TRACK_Y = 0.752;
  const TRACK_H = 0.164;
  const SAND_Y = 0.696;
  const SAND_H = 0.265;
  const RUNNER_SCREEN_X = 0.24;

  function createInitialLongJumpState() {
    return {
      distance: 0, // meters from starting line (0..60 runway, 60+ sand pit)
      speed: 0,
      standUp: 0, // 0 = crouched at starting line, 1 = upright sprint
      lastStepKey: null,
      stridePhase: 0.4,
      phase: 'runway', // 'runway' | 'airborne' | 'landed' | 'foul'
      chargingAngle: false,
      chargeElapsed: 0,
      jumpAngleDeg: 90,
      launchAngleDeg: 45,
      jumpY: 0, // normalized canvas height above ground
      airVx: 0, // meters/sec
      airVy: 0, // height-units/sec
      landCrouch: 0, // 0 -> 1 drop into crouching sand-landing pose
      landedHoldTimer: 0,
      foulTimer: 0,
      cameraZoom: 1,
      timeScale: 1,
      sandParticles: []
    };
  }

  function lerp(a, b, t) {
    return a + (b - a) * t;
  }

  // Draw the overlaid 90° -> 0° protractor angle measurement graphic centered on the athlete
  function drawAngleOverlay(ctx, ox, oy, radius, angleDeg) {
    const clampedDeg = Math.max(0, Math.min(90, angleDeg));
    const rad = (clampedDeg * Math.PI) / 180;

    ctx.save();

    // Translucent dark quarter-circle protractor backing (0° right to 90° up)
    ctx.beginPath();
    ctx.moveTo(ox, oy);
    ctx.arc(ox, oy, radius, -Math.PI / 2, 0, false);
    ctx.closePath();
    ctx.fillStyle = 'rgba(12, 52, 61, 0.70)';
    ctx.fill();
    ctx.strokeStyle = 'rgba(255, 255, 255, 0.55)';
    ctx.lineWidth = 1.6;
    ctx.stroke();

    // Filled bright yellow active angle sector (0° up to current angleDeg)
    if (clampedDeg > 0.5) {
      ctx.beginPath();
      ctx.moveTo(ox, oy);
      ctx.arc(ox, oy, radius * 0.94, -rad, 0, false);
      ctx.closePath();
      ctx.fillStyle = 'rgba(238, 255, 65, 0.32)';
      ctx.fill();
    }

    // Reference rays & tick marks at 0°, 30°, 45°, 60°, 90°
    ctx.strokeStyle = 'rgba(255, 255, 255, 0.65)';
    ctx.lineWidth = 1.4;
    for (const deg of [0, 30, 45, 60, 90]) {
      const r = (deg * Math.PI) / 180;
      const inner = deg === 0 || deg === 90 ? 0 : deg === 45 ? radius * 0.72 : radius * 0.84;
      ctx.beginPath();
      ctx.moveTo(ox + Math.cos(r) * inner, oy - Math.sin(r) * inner);
      ctx.lineTo(ox + Math.cos(r) * radius, oy - Math.sin(r) * radius);
      ctx.stroke();
    }

    // Active sweeping angle arrow pointing along angleDeg
    const tipX = ox + Math.cos(rad) * radius * 1.06;
    const tipY = oy - Math.sin(rad) * radius * 1.06;
    ctx.strokeStyle = COLORS.playerLime;
    ctx.lineWidth = Math.max(3, radius * 0.045);
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(ox, oy);
    ctx.lineTo(tipX, tipY);
    ctx.stroke();

    // Arrowhead at vector tip
    const headLen = Math.max(8, radius * 0.14);
    drawPolygon(
      ctx,
      [
        [tipX, tipY],
        [tipX - Math.cos(rad - 0.42) * headLen, tipY + Math.sin(rad - 0.42) * headLen],
        [tipX - Math.cos(rad + 0.42) * headLen, tipY + Math.sin(rad + 0.42) * headLen]
      ],
      COLORS.playerLime,
      COLORS.strokeDark,
      0.8
    );

    // Clear numeric angle readout
    ctx.font = `700 ${Math.round(Math.max(15, radius * 0.25))}px 'Roboto Mono', monospace`;
    ctx.fillStyle = COLORS.playerLime;
    ctx.textAlign = 'left';
    ctx.textBaseline = 'middle';
    ctx.fillText(`${Math.round(clampedDeg)}°`, ox + radius * 0.42, oy - radius * 0.76);

    ctx.restore();
  }

  // Dedicated athletic sand-landing squat pose (upright-leaning torso, knees bent deeply over planted feet, arms forward for balance)
  function drawSandSquatAthlete(ctx, cx, groundY, h, fillColor, squatFrac, gunDrawFrac = 0) {
    const sq = Math.max(0, Math.min(1, squatFrac));
    const isYellow = fillColor === COLORS.playerLime || fillColor === COLORS.playerYellow;
    const farColor = isYellow ? '#C6D82A' : '#2A63C4';
    const accentColor = isYellow ? '#8E9E12' : '#1B458F';

    function drawLimb(x1, y1, x2, y2, w1, w2, col) {
      const dx = x2 - x1;
      const dy = y2 - y1;
      const len = Math.hypot(dx, dy) || 1;
      const nx = -dy / len;
      const ny = dx / len;
      const r1 = w1 * 0.5;
      const r2 = w2 * 0.5;
      const mx = x1 + dx * 0.4;
      const my = y1 + dy * 0.4;
      const rMid = Math.max(r1, r2) * 1.06;
      drawPolygon(
        ctx,
        [
          [x1 + nx * r1, y1 + ny * r1],
          [mx + nx * rMid, my + ny * rMid],
          [x2 + nx * r2, y2 + ny * r2],
          [x2 - nx * r2, y2 - ny * r2],
          [mx - nx * rMid * 0.9, my - ny * rMid * 0.9],
          [x1 - nx * r1, y1 - ny * r1]
        ],
        col,
        COLORS.strokeDark,
        0.95
      );
      ctx.beginPath();
      ctx.arc(x1, y1, r1 * 0.95, 0, Math.PI * 2);
      ctx.arc(x2, y2, r2 * 0.95, 0, Math.PI * 2);
      ctx.fillStyle = col;
      ctx.fill();
    }

    function drawShoe(ax, ay, col) {
      const len = h * 0.135;
      const thick = h * 0.048;
      drawPolygon(
        ctx,
        [
          [ax - len * 0.25, ay - thick * 0.5],
          [ax + len * 0.35, ay - thick * 0.42],
          [ax + len * 0.78, ay + thick * 0.12],
          [ax + len * 0.75, ay + thick * 0.52],
          [ax - len * 0.28, ay + thick * 0.52]
        ],
        col,
        COLORS.strokeDark,
        0.9
      );
    }

    // Smoothly drop hips down into a deep athletic squat while keeping feet planted in sand
    const hipX = cx - h * (0.04 + sq * 0.08);
    const hipY = groundY - h * (0.44 - sq * 0.20);
    const shX = hipX + h * (0.08 + sq * 0.14);
    const shY = hipY - h * (0.33 - sq * 0.04);
    const headX = shX + h * 0.07;
    const headY = shY - h * 0.13;

    // Feet planted side-by-side in the sand, knees bent forward cleanly
    const blFootX = cx - h * 0.06;
    const blFootY = groundY - h * 0.025;
    const blKneeX = cx + h * (0.04 + sq * 0.11);
    const blKneeY = groundY - h * (0.24 - sq * 0.02);

    const flFootX = cx + h * 0.03;
    const flFootY = groundY - h * 0.02;
    const flKneeX = cx + h * (0.08 + sq * 0.14);
    const flKneeY = groundY - h * (0.23 - sq * 0.02);

    // Arms reaching forward for balance in the squat!
    const baElbX = shX + h * (0.10 + sq * 0.08);
    const baElbY = shY + h * (0.11 - sq * 0.02);
    const baHandX = baElbX + h * (0.11 + sq * 0.08);
    const baHandY = baElbY + h * 0.02;

    const faElbX = shX + h * (0.12 + sq * 0.10);
    const faElbY = shY + h * (0.13 - sq * 0.02);
    const faHandX = faElbX + h * (0.12 + sq * 0.09);
    const faHandY = faElbY + h * 0.01;

    // Far arm & far leg
    drawLimb(shX, shY, baElbX, baElbY, h * 0.068, h * 0.048, farColor);
    drawLimb(baElbX, baElbY, baHandX, baHandY, h * 0.050, h * 0.036, farColor);
    drawLimb(hipX, hipY, blKneeX, blKneeY, h * 0.112, h * 0.074, farColor);
    drawLimb(blKneeX, blKneeY, blFootX, blFootY, h * 0.072, h * 0.044, farColor);
    drawShoe(blFootX, blFootY, farColor);

    // Contoured athletic torso
    const dx = shX - hipX;
    const dy = shY - hipY;
    const len = Math.hypot(dx, dy) || 1;
    let fx = -dy / len;
    let fy = dx / len;
    if (fx < 0) { fx = -fx; fy = -fy; }
    const chestX = hipX + dx * 0.72;
    const chestY = hipY + dy * 0.72;
    const waistX = hipX + dx * 0.34;
    const waistY = hipY + dy * 0.34;
    drawPolygon(
      ctx,
      [
        [shX + fx * h * 0.078, shY + fy * h * 0.078],
        [chestX + fx * h * 0.105, chestY + fy * h * 0.105],
        [waistX + fx * h * 0.062, waistY + fy * h * 0.062],
        [hipX + fx * h * 0.080, hipY + fy * h * 0.080],
        [hipX - fx * h * 0.088, hipY - fy * h * 0.088],
        [waistX - fx * h * 0.056, waistY - fy * h * 0.056],
        [chestX - fx * h * 0.086, chestY - fy * h * 0.086],
        [shX - fx * h * 0.072, shY - fy * h * 0.072]
      ],
      fillColor,
      COLORS.strokeDark,
      1
    );

    // Neck & head with headband
    drawLimb(shX, shY, headX - h * 0.015, headY + h * 0.055, h * 0.068, h * 0.056, fillColor);
    ctx.save();
    ctx.translate(headX, headY);
    ctx.rotate(0.18);
    ctx.beginPath();
    ctx.ellipse(0, 0, h * 0.088, h * 0.105, 0, 0, Math.PI * 2);
    ctx.fillStyle = fillColor;
    ctx.fill();
    ctx.strokeStyle = COLORS.strokeDark;
    ctx.lineWidth = 1;
    ctx.stroke();
    ctx.strokeStyle = accentColor;
    ctx.lineWidth = Math.max(1.5, h * 0.026);
    ctx.beginPath();
    ctx.moveTo(-h * 0.08, -h * 0.026);
    ctx.lineTo(h * 0.08, -h * 0.016);
    ctx.stroke();
    ctx.restore();

    // Near leg & near arm
    drawLimb(hipX, hipY, flKneeX, flKneeY, h * 0.112, h * 0.074, fillColor);
    drawLimb(flKneeX, flKneeY, flFootX, flFootY, h * 0.072, h * 0.044, fillColor);
    drawShoe(flFootX, flFootY, fillColor);
    drawLimb(shX, shY, faElbX, faElbY, h * 0.068, h * 0.048, fillColor);
    drawLimb(faElbX, faElbY, faHandX, faHandY, h * 0.050, h * 0.036, fillColor);
    ctx.beginPath();
    ctx.arc(faHandX, faHandY, h * 0.030, 0, Math.PI * 2);
    ctx.fillStyle = fillColor;
    ctx.fill();
    ctx.strokeStyle = COLORS.strokeDark;
    ctx.lineWidth = 0.8;
    ctx.stroke();

    // Optional handgun drawn out during Long Jump -> Elevator Action transition!
    if (gunDrawFrac > 0.01) {
      const g = Math.max(0, Math.min(1, gunDrawFrac));
      const barrelLen = h * 0.145 * g;
      const barrelH = Math.max(3, h * 0.038);
      const gripH = h * 0.078 * g;
      const gx = faHandX + h * 0.01;
      const gy = faHandY - barrelH * 0.6;
      // Pistol grip
      drawPolygon(
        ctx,
        [
          [gx, gy],
          [gx + barrelH * 1.15, gy],
          [gx + barrelH * 0.75, gy + gripH],
          [gx - barrelH * 0.35, gy + gripH]
        ],
        '#222222',
        COLORS.strokeDark,
        0.9
      );
      // Pistol slide / barrel
      drawPolygon(
        ctx,
        [
          [gx - barrelH * 0.2, gy - barrelH * 0.9],
          [gx + barrelLen, gy - barrelH * 0.9],
          [gx + barrelLen, gy + barrelH * 0.25],
          [gx - barrelH * 0.2, gy + barrelH * 0.25]
        ],
        '#263238',
        COLORS.strokeDark,
        0.95
      );
    }
  }

  function drawLongJumpScene(ctx, width, height, state, alpha = 1, opts = {}) {
    if (alpha <= 0.01) return;
    const { envAlpha = 1, playerAlpha = 1, gunDrawFrac = 0, hidePlayer = false } = opts;
    const tf = window.ArcadeMashup.slides.trackAndField;

    ctx.save();
    ctx.globalAlpha = alpha;

    const trackY = height * TRACK_Y;
    const trackH = height * TRACK_H;
    const trackSkew = trackH * 0.34;
    const sandY = height * SAND_Y;
    const sandH = height * SAND_H;
    const sandSkew = sandH * 0.28;

    const pixelsPerMeter = width * 0.044;
    // Scroll smoothly along the 60m runway; stop camera nicely once the sand pit fills the right side
    const maxCameraDist = RUNWAY_LENGTH + 2.5;
    const cameraDist = Math.min(maxCameraDist, state.distance);
    const baseRunnerX = width * RUNNER_SCREEN_X;
    const meterToX = (m) => baseRunnerX + (m - cameraDist) * pixelsPerMeter;

    const athleteX = meterToX(state.distance);
    const groundY = trackY + trackH * 0.68;
    const runnerY = groundY - state.jumpY * height;
    const runnerH = height * 0.255;

    // 2x camera zoom centered smoothly on the jumping athlete
    const z = state.cameraZoom || 1;
    if (z > 1.001) {
      const zFrac = Math.max(0, Math.min(1, (z - 1) / (JUMP_CAMERA_ZOOM - 1)));
      const focusX = athleteX;
      const focusY = runnerY - runnerH * 0.45;
      const camTargetX = lerp(width * 0.5, focusX, zFrac);
      const camTargetY = lerp(height * 0.5, focusY, zFrac);
      ctx.translate(width * 0.5, height * 0.5);
      ctx.scale(z, z);
      ctx.translate(-camTargetX, -camTargetY);
    }

    // Top instruction banner & environment (supports independent envAlpha fade for Long Jump -> Elevator Action!)
    if (envAlpha > 0.01) {
      ctx.save();
      ctx.globalAlpha = alpha * envAlpha;

      // Top instruction banner matching Slide 28
      tf.drawTrackBanner(ctx, width, height, 0, 'To jump: press and hold space to determine angle');

      const faultX = meterToX(RUNWAY_LENGTH);
      const runwayLeftX = Math.max(-width * 0.05, meterToX(-5));
      const runwayRightX = Math.min(width * 1.05, faultX);

      // 1. Ochre sand pit parallelogram (#BF9000 matching Slide 28) starting right after the 60m fault line
      const sandLeftX = faultX;
      const sandRightX = Math.max(sandLeftX + SAND_PIT_LENGTH * pixelsPerMeter, width * 1.06);
      if (sandLeftX < width * 1.08) {
        drawPolygon(
          ctx,
          [
            [sandLeftX + sandSkew, sandY],
            [sandRightX + sandSkew, sandY],
            [sandRightX, sandY + sandH],
            [sandLeftX, sandY + sandH]
          ],
          COLORS.qixOchre,
          COLORS.strokeDark,
          1.2
        );

        ctx.save();
        ctx.strokeStyle = 'rgba(255, 242, 204, 0.32)';
        ctx.lineWidth = 1.5;
        for (let sm = 2; sm <= 12; sm += 2) {
          const sx = meterToX(RUNWAY_LENGTH + sm);
          if (sx < 0 || sx > width) continue;
          ctx.beginPath();
          ctx.moveTo(sx + sandSkew * 0.85, sandY + 4);
          ctx.lineTo(sx + sandSkew * 0.72, sandY + 18);
          ctx.stroke();
        }
        ctx.restore();
      }

      // 2. Red clay runway parallelogram (#DD7E6B matching Slide 28) leading up to the 60m fault line
      if (runwayRightX > -width * 0.08) {
        drawPolygon(
          ctx,
          [
            [runwayLeftX + trackSkew, trackY],
            [runwayRightX + trackSkew, trackY],
            [runwayRightX, trackY + trackH],
            [runwayLeftX, trackY + trackH]
          ],
          COLORS.trackRed,
          COLORS.strokeDark,
          1.1
        );

        ctx.save();
        ctx.font = `600 ${Math.round(Math.max(12, trackH * 0.22))}px 'Roboto Mono', monospace`;
        ctx.textAlign = 'center';
        ctx.textBaseline = 'bottom';
        for (let m = 10; m < RUNWAY_LENGTH; m += 10) {
          const mx = meterToX(m);
          if (mx < -40 || mx > width + 40) continue;
          ctx.strokeStyle = 'rgba(255, 255, 255, 0.55)';
          ctx.lineWidth = 2;
          ctx.beginPath();
          ctx.moveTo(mx + trackSkew, trackY);
          ctx.lineTo(mx, trackY + trackH);
          ctx.stroke();

          ctx.fillStyle = COLORS.white;
          ctx.fillText(`${m}m`, mx + trackSkew, trackY - 6);
        }
        ctx.restore();
      }

      // 3. Starting line at 0m
      const startX = meterToX(0);
      if (startX > -width * 0.1 && startX < width + 20) {
        ctx.save();
        ctx.strokeStyle = COLORS.white;
        ctx.lineWidth = Math.max(4, width * 0.006);
        ctx.beginPath();
        ctx.moveTo(startX + trackSkew, trackY);
        ctx.lineTo(startX, trackY + trackH);
        ctx.stroke();
        ctx.restore();
      }

      // 4. Crisp white takeoff board + red foul strip at the 60m fault line
      if (faultX > -width * 0.1 && faultX < width + 40) {
        const boardW = Math.max(8, pixelsPerMeter * 0.26);
        drawPolygon(
          ctx,
          [
            [faultX - boardW + trackSkew, trackY],
            [faultX + trackSkew, trackY],
            [faultX, trackY + trackH],
            [faultX - boardW, trackY + trackH]
          ],
          COLORS.white,
          COLORS.strokeDark,
          1
        );
        const foulW = Math.max(4, boardW * 0.4);
        drawPolygon(
          ctx,
          [
            [faultX + trackSkew, trackY],
            [faultX + foulW + trackSkew, trackY],
            [faultX + foulW, trackY + trackH],
            [faultX, trackY + trackH]
          ],
          COLORS.brightRed,
          COLORS.strokeDark,
          0.8
        );

        ctx.save();
        ctx.font = `700 ${Math.round(Math.max(12, trackH * 0.22))}px 'Roboto Mono', monospace`;
        ctx.fillStyle = COLORS.white;
        ctx.textAlign = 'center';
        ctx.textBaseline = 'bottom';
        ctx.fillText(`${RUNWAY_LENGTH}m`, faultX + trackSkew, trackY - 6);
        ctx.restore();
      }

      // 5. Sand spray particles on landing
      if (state.sandParticles && state.sandParticles.length > 0) {
        for (let i = 0; i < state.sandParticles.length; i++) {
          const sp = state.sandParticles[i];
          const px = meterToX(sp.m);
          const py = trackY + trackH * 0.68 - sp.y * height;
          const lifeFrac = Math.max(0, sp.life / sp.maxLife);
          const r = Math.max(2.5, height * 0.008 * lifeFrac);
          ctx.save();
          ctx.globalAlpha = alpha * envAlpha * lifeFrac;
          drawPolygon(
            ctx,
            [[px, py - r], [px + r, py], [px, py + r], [px - r, py]],
            sp.color,
            null,
            0
          );
          ctx.restore();
        }
      }

      ctx.restore();
    }

    // 6. Athletic yellow human jumper
    if (!hidePlayer && playerAlpha > 0.01) {
      ctx.save();
      ctx.globalAlpha = alpha * playerAlpha;
      if (state.phase === 'landed' || gunDrawFrac > 0) {
        drawSandSquatAthlete(ctx, athleteX, groundY, runnerH, COLORS.playerLime, state.landCrouch || 1, gunDrawFrac);
      } else {
        tf.drawRunnerPolygon(
          ctx,
          athleteX,
          runnerY,
          runnerH,
          state.stridePhase,
          state.phase === 'airborne',
          0,
          COLORS.playerLime,
          state.standUp
        );
      }
      ctx.restore();
    }

    // 7. Angle measurement graphic overlaid on the athlete while holding Space / Up Arrow!
    if (state.chargingAngle && state.phase === 'runway') {
      drawAngleOverlay(
        ctx,
        athleteX + runnerH * 0.06,
        runnerY - runnerH * 0.42,
        height * 0.165,
        state.jumpAngleDeg
      );
    }

    // Brief FOUL indicator if the athlete crosses 60m without jumping
    if (state.foulTimer > 0) {
      ctx.save();
      ctx.font = `700 ${Math.round(Math.max(28, height * 0.085))}px 'Roboto Mono', monospace`;
      ctx.fillStyle = COLORS.brightRed;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText('FOUL', width * 0.5, height * 0.42);
      ctx.restore();
    }

    ctx.restore();
  }

  window.ArcadeMashup.slides.trackAndFieldLongJump = {
    id: 'track-and-field-long-jump',
    title: 'Track and Field (Long jump)',
    duration: DEFAULT_SLIDE_DURATION_SEC,
    transition: 'slide-from-right',
    transitionDuration: DEFAULT_TRANSITION_DURATION_SEC,
    stateVarName: 'trackAndFieldLongJumpState',
    RUNWAY_LENGTH,
    ANGLE_SWEEP_SEC,
    createInitialLongJumpState,
    drawAngleOverlay,
    drawSandSquatAthlete,
    drawLongJumpScene,

    mount(mainEl, handoff) {
      if (
        !window.trackAndFieldLongJumpState ||
        handoff ||
        window.trackAndFieldLongJumpState.phase === 'landed'
      ) {
        window.trackAndFieldLongJumpState = createInitialLongJumpState();
      }
      const state = window.trackAndFieldLongJumpState;
      const surface = createHiDPICanvas(mainEl);

      function spawnSandBurst(distMeters) {
        for (let i = 0; i < 14; i++) {
          const ang = -Math.PI * (0.15 + Math.random() * 0.70);
          const spd = 2.0 + Math.random() * 4.5;
          state.sandParticles.push({
            m: distMeters + (Math.random() - 0.5) * 0.5,
            y: 0.01,
            vm: Math.cos(ang) * spd,
            vy: -Math.sin(ang) * (0.18 + Math.random() * 0.24),
            life: 0.55 + Math.random() * 0.25,
            maxLife: 0.75,
            color: i % 2 === 0 ? COLORS.goldCity : COLORS.qixOchre
          });
        }
      }

      function launchJump(angleDeg) {
        const clampedDeg = Math.max(4, Math.min(86, angleDeg));
        const rad = (clampedDeg * Math.PI) / 180;
        const launchSpd = Math.max(7.2, state.speed * 1.15);

        state.chargingAngle = false;
        state.launchAngleDeg = clampedDeg;
        state.phase = 'airborne';
        state.standUp = 1;
        state.airVx = launchSpd * 1.16 * Math.max(0.18, Math.cos(rad));
        state.airVy = 0.94 * Math.sin(rad) * (0.68 + 0.32 * Math.min(1, launchSpd / 12.5));
        sound.beep(520 + clampedDeg * 3.5, 0.11, 'triangle', 0.05);
      }

      function update(dt) {
        // Engage 2x camera zoom and 5x slow-motion as soon as the player starts the jump (and through landing)
        const inJumpSlowMo = state.phase === 'airborne' || state.phase === 'landed';
        state.timeScale = inJumpSlowMo ? JUMP_SLOWMO_SCALE : 1;
        const simDt = dt * state.timeScale;
        if (inJumpSlowMo) {
          state.cameraZoom = Math.min(JUMP_CAMERA_ZOOM, (state.cameraZoom || 1) + dt * 4.5);
        } else {
          state.cameraZoom = Math.max(1, (state.cameraZoom || 1) - dt * 4.0);
        }

        // Update sand spray particles (dramatic slow-motion sand spray on landing!)
        for (let i = state.sandParticles.length - 1; i >= 0; i--) {
          const sp = state.sandParticles[i];
          sp.life -= simDt;
          if (sp.life <= 0) {
            state.sandParticles.splice(i, 1);
          } else {
            sp.m += sp.vm * simDt;
            sp.vy -= 0.95 * simDt;
            sp.y = Math.max(0, sp.y + sp.vy * simDt);
          }
        }

        if (state.phase === 'foul') {
          state.foulTimer = Math.max(0, state.foulTimer - dt);
          if (state.foulTimer <= 0) {
            Object.assign(state, createInitialLongJumpState());
          }
          return;
        }

        if (state.phase === 'landed') {
          state.landCrouch = Math.min(1, state.landCrouch + simDt * 10.0);
          // Hold for 3 full real seconds after completing the jump
          state.landedHoldTimer = Math.max(0, state.landedHoldTimer - dt);
          return;
        }

        if (state.phase === 'airborne') {
          state.distance += state.airVx * simDt;
          state.jumpY += state.airVy * simDt;
          state.airVy -= 1.68 * simDt;

          if (state.jumpY <= 0) {
            state.jumpY = 0;
            if (state.distance >= RUNWAY_LENGTH) {
              // Landed cleanly in the sand pit -> drop into crouched landing position + 3s completion hold!
              state.phase = 'landed';
              state.speed = 0;
              state.landCrouch = 0.25;
              state.landedHoldTimer = POST_JUMP_HOLD_SEC;
              spawnSandBurst(state.distance);
              sound.beep(260, 0.09, 'triangle', 0.045);
              sound.beep(780, 0.16, 'triangle', 0.055);
            } else {
              // Jumped way too early and landed back on the clay runway -> keep running!
              state.phase = 'runway';
              state.speed = Math.max(2.0, state.speed * 0.45);
              sound.beep(220, 0.07, 'square', 0.035);
            }
          }
          return;
        }

        // Press and hold Spacebar or Up Arrow to sweep jump angle from 90° -> 0° over 0.5s; release to jump!
        const jumpKeyDown = Boolean(keys.Space || keys.ArrowUp || codeDown.KeyW);
        const jumpKeyPressed = Boolean(justPressed.Space || justPressed.ArrowUp || codeJustPressed.KeyW);

        if (!state.chargingAngle && jumpKeyPressed) {
          state.chargingAngle = true;
          state.chargeElapsed = 0;
          state.jumpAngleDeg = 90;
          state.standUp = 1;
          sound.beep(480, 0.04, 'triangle', 0.035);
          return;
        }

        if (state.chargingAngle) {
          // Athlete plants takeoff foot cleanly while dialing in jump angle (preserving sprint momentum for launch!)
          if (jumpKeyDown) {
            state.chargeElapsed += dt;
            state.jumpAngleDeg = Math.max(0, 90 - (state.chargeElapsed / ANGLE_SWEEP_SEC) * 90);
            if (state.chargeElapsed >= ANGLE_SWEEP_SEC) {
              // Reached 0 degrees -> automatically jump
              launchJump(state.jumpAngleDeg);
            }
          } else {
            // Released Spacebar / Up Arrow -> jump at the selected angle!
            launchJump(state.jumpAngleDeg);
          }
          return;
        }

        // Phase: 'runway' — alternating Left/Right (or A/D) accelerates along the 60m clay track
        const pressedLeft = justPressed.ArrowLeft || codeJustPressed.KeyA;
        const pressedRight = justPressed.ArrowRight || codeJustPressed.KeyD;

        if (pressedLeft && state.lastStepKey !== 'ArrowLeft') {
          state.lastStepKey = 'ArrowLeft';
          state.speed = Math.min(13.8, state.speed + 3.0);
          sound.beep(310, 0.025, 'triangle', 0.03);
        } else if (pressedRight && state.lastStepKey !== 'ArrowRight') {
          state.lastStepKey = 'ArrowRight';
          state.speed = Math.min(13.8, state.speed + 3.0);
          sound.beep(360, 0.025, 'triangle', 0.03);
        }

        // Smoothly stand up from crouched starting stance once the player begins running
        if (state.speed > 0.2 || state.distance > 0.05) {
          state.standUp = Math.min(1, state.standUp + dt * 3.8);
        }

        // Friction decay & forward motion along the 60m runway
        state.speed = Math.max(0, state.speed - dt * 2.5);
        state.distance += state.speed * dt;
        if (state.speed > 0.2) {
          state.stridePhase += state.speed * dt * 2.25;
        }

        // Foul check: ran past the 60m fault line without pressing jump
        if (state.distance > RUNWAY_LENGTH + 0.65) {
          state.chargingAngle = false;
          state.phase = 'foul';
          state.foulTimer = 0.7;
          state.speed = 0;
          sound.beep(150, 0.20, 'sawtooth', 0.055);
        }
      }

      function render() {
        const { ctx } = surface;
        const { width, height } = surface.getSize();

        ctx.fillStyle = COLORS.bgMain;
        ctx.fillRect(0, 0, width, height);

        drawLongJumpScene(ctx, width, height, state, 1);
      }

      return {
        update,
        getProgress() {
          if (state.phase === 'landed') {
            const holdFrac = Math.max(0, Math.min(1, 1 - state.landedHoldTimer / POST_JUMP_HOLD_SEC));
            return {
              progress: 0.85 + holdFrac * 0.15,
              completed: state.landedHoldTimer <= 0
            };
          }
          if (state.phase === 'airborne') {
            return { progress: 0.85, completed: false };
          }
          return {
            progress: Math.max(0, Math.min(0.75, (state.distance / RUNWAY_LENGTH) * 0.75)),
            completed: false
          };
        },
        render,
        unmount() {
          surface.destroy();
        }
      };
    }
  };
})();
