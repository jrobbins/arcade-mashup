(() => {
  'use strict';

  const {
    COLORS,
    DEFAULT_SLIDE_DURATION_SEC,
    DEFAULT_TRANSITION_DURATION_SEC,
    justPressed,
    codeJustPressed,
    sound,
    createHiDPICanvas,
    drawPolygon
  } = window.ArcadeMashup;

  const COURSE_LENGTH = 110; // meters
  const HURDLE_POSITIONS = [13.7, 22.8, 31.9, 41.0, 50.1, 59.2, 68.3, 77.4, 86.5, 95.6];

  function createHurdles() {
    return HURDLE_POSITIONS.map((m) => ({
      meters: m,
      knocked: false,
      knockAngle: 0,
      cleared: false
    }));
  }

  function createInitialTrackState() {
    return {
      distance: 0, // meters along the 110m course
      speed: 0, // meters per second
      lastStepKey: null, // 'ArrowLeft' | 'ArrowRight'
      jumpY: 0, // height above track in normalized units
      jumpVy: 0,
      stridePhase: 0.4,
      stumbleTimer: 0,
      finishFlashTimer: 0,
      hurdles: createHurdles()
    };
  }

  // Draw articulated yellow polygon sprinter / hurdler matching Slide 10
  function drawRunnerPolygon(ctx, cx, groundY, h, stridePhase, isAirborne, stumbleTimer) {
    const headR = h * 0.125;
    const limbW = h * 0.115;
    const lean = stumbleTimer > 0 ? 0.34 : isAirborne ? 0.24 : 0.16;

    // Helper for rounded thick polygon limb segment
    function drawLimb(x1, y1, x2, y2, w) {
      const dx = x2 - x1;
      const dy = y2 - y1;
      const len = Math.hypot(dx, dy) || 1;
      const nx = (-dy / len) * (w / 2);
      const ny = (dx / len) * (w / 2);
      drawPolygon(
        ctx,
        [
          [x1 + nx, y1 + ny],
          [x2 + nx, y2 + ny],
          [x2 - nx, y2 - ny],
          [x1 - nx, y1 - ny]
        ],
        COLORS.playerLime,
        COLORS.strokeDark,
        1
      );
    }

    const hipX = cx;
    const hipY = groundY - h * 0.42;
    const shX = hipX + h * lean * 0.9;
    const shY = hipY - h * 0.34;

    if (isAirborne) {
      // Hurdle-clearing leap pose: lead leg stretched forward, trail leg tucked
      // Back arm
      drawLimb(shX, shY, shX - h * 0.24, shY + h * 0.08, limbW * 0.85);
      // Trail leg tucked
      const k2X = hipX - h * 0.16;
      const k2Y = hipY + h * 0.08;
      drawLimb(hipX, hipY, k2X, k2Y, limbW);
      drawLimb(k2X, k2Y, k2X - h * 0.18, k2Y + h * 0.12, limbW * 0.9);
      // Torso
      drawLimb(hipX, hipY, shX, shY, limbW * 1.45);
      // Lead leg extended forward over hurdle
      const k1X = hipX + h * 0.28;
      const k1Y = hipY - h * 0.04;
      drawLimb(hipX, hipY, k1X, k1Y, limbW);
      drawLimb(k1X, k1Y, k1X + h * 0.22, k1Y + h * 0.04, limbW * 0.9);
      // Front arm reaching forward
      drawLimb(shX, shY, shX + h * 0.24, shY + h * 0.02, limbW * 0.85);
    } else {
      const s = Math.sin(stridePhase);
      const c = Math.cos(stridePhase);
      const bob = Math.abs(c) * h * 0.035;
      const hY = hipY - bob;
      const sY = shY - bob;

      // Back arm
      const baElbowX = shX - s * h * 0.16 - h * 0.05;
      const baElbowY = sY + h * 0.12;
      drawLimb(shX, sY, baElbowX, baElbowY, limbW * 0.85);
      drawLimb(baElbowX, baElbowY, baElbowX + h * 0.12, baElbowY + h * 0.06, limbW * 0.78);

      // Back leg
      const blKneeX = hipX - s * h * 0.22;
      const blKneeY = hY + h * 0.21;
      const blFootX = blKneeX - (s > 0 ? h * 0.16 : h * 0.04);
      const blFootY = hY + h * 0.41;
      drawLimb(hipX, hY, blKneeX, blKneeY, limbW);
      drawLimb(blKneeX, blKneeY, blFootX, blFootY, limbW * 0.9);

      // Torso
      drawLimb(hipX, hY, shX, sY, limbW * 1.45);

      // Front leg
      const flKneeX = hipX + s * h * 0.24;
      const flKneeY = hY + h * 0.19 - Math.max(0, s) * h * 0.06;
      const flFootX = flKneeX - (s > 0 ? h * 0.06 : h * 0.16);
      const flFootY = hY + h * 0.41 - Math.max(0, s) * h * 0.08;
      drawLimb(hipX, hY, flKneeX, flKneeY, limbW);
      drawLimb(flKneeX, flKneeY, flFootX, flFootY, limbW * 0.9);

      // Front arm
      const faElbowX = shX + s * h * 0.16;
      const faElbowY = sY + h * 0.12;
      drawLimb(shX, sY, faElbowX, faElbowY, limbW * 0.85);
      drawLimb(faElbowX, faElbowY, faElbowX + h * 0.12, faElbowY - h * 0.05, limbW * 0.78);
    }

    // Head
    const headX = shX + h * 0.09;
    const headY = shY - headR * 1.25;
    ctx.beginPath();
    ctx.arc(headX, headY, headR, 0, Math.PI * 2);
    ctx.fillStyle = COLORS.playerLime;
    ctx.fill();
    ctx.strokeStyle = COLORS.strokeDark;
    ctx.lineWidth = 1;
    ctx.stroke();
  }

  // White 3-bar angled hurdle polygon matching Slide 10
  function drawHurdlePolygon(ctx, hx, trackTopY, trackH, knockAngle) {
    const postW = trackH * 0.14;
    const postH = trackH * 0.68;
    const depthX = trackH * 0.56;
    const depthY = trackH * 0.62;

    ctx.save();
    ctx.translate(hx, trackTopY + trackH * 0.78);
    ctx.rotate(knockAngle);

    // Back-left vertical post
    const bx = -depthX * 0.5;
    const by = -depthY - postH * 0.55;
    drawPolygon(
      ctx,
      [[bx, by], [bx + postW, by], [bx + postW, by + postH], [bx, by + postH]],
      COLORS.white,
      COLORS.strokeDark,
      1
    );

    // Front-right vertical post
    const fx = depthX * 0.5;
    const fy = -postH * 0.65;
    drawPolygon(
      ctx,
      [[fx, fy], [fx + postW, fy], [fx + postW, fy + postH], [fx, fy + postH]],
      COLORS.white,
      COLORS.strokeDark,
      1
    );

    // Angled top crossbar connecting back post to front post
    const barThick = postW * 0.85;
    drawPolygon(
      ctx,
      [
        [bx + postW * 0.5, by + postH * 0.16],
        [fx + postW * 0.5, fy + postH * 0.14],
        [fx + postW * 0.5, fy + postH * 0.14 + barThick],
        [bx + postW * 0.5, by + postH * 0.16 + barThick]
      ],
      COLORS.white,
      COLORS.strokeDark,
      1
    );

    ctx.restore();
  }

  window.ArcadeMashup.slides.trackAndField = {
    id: 'track-and-field',
    title: 'Track and Field (110m hurdles)',
    duration: DEFAULT_SLIDE_DURATION_SEC,
    transition: 'slide-from-right',
    transitionDuration: DEFAULT_TRANSITION_DURATION_SEC,
    stateVarName: 'trackAndFieldState',

    mount(mainEl) {
      if (!window.trackAndFieldState) {
        window.trackAndFieldState = createInitialTrackState();
      }
      const state = window.trackAndFieldState;
      const surface = createHiDPICanvas(mainEl);

      function update(dt) {
        state.stumbleTimer = Math.max(0, state.stumbleTimer - dt);
        state.finishFlashTimer = Math.max(0, state.finishFlashTimer - dt);

        // Alternating Left / Right (or A / D) key presses propel the runner forward
        const pressedLeft = justPressed.ArrowLeft || codeJustPressed.KeyA;
        const pressedRight = justPressed.ArrowRight || codeJustPressed.KeyD;

        if (pressedLeft && state.lastStepKey !== 'ArrowLeft') {
          state.lastStepKey = 'ArrowLeft';
          const boost = state.stumbleTimer > 0 ? 1.4 : 2.9;
          state.speed = Math.min(13.5, state.speed + boost);
          sound.beep(310, 0.025, 'triangle', 0.03);
        } else if (pressedRight && state.lastStepKey !== 'ArrowRight') {
          state.lastStepKey = 'ArrowRight';
          const boost = state.stumbleTimer > 0 ? 1.4 : 2.9;
          state.speed = Math.min(13.5, state.speed + boost);
          sound.beep(360, 0.025, 'triangle', 0.03);
        }

        // Jump over hurdles on Spacebar (or ArrowUp / W)
        if ((justPressed.Space || justPressed.ArrowUp || codeJustPressed.KeyW) && state.jumpY <= 0.001) {
          state.jumpVy = 0.88;
          // Small forward push if jumping from near standstill so hurdle jumps feel responsive
          if (state.speed < 4.5) state.speed = Math.max(state.speed, 4.5);
          sound.beep(540, 0.07, 'square', 0.045);
        }

        // Jump arc physics
        if (state.jumpY > 0 || state.jumpVy !== 0) {
          state.jumpY += state.jumpVy * dt;
          state.jumpVy -= 2.45 * dt;
          if (state.jumpY <= 0) {
            state.jumpY = 0;
            state.jumpVy = 0;
          }
        }

        // Natural friction/deceleration when not alternating keys
        const drag = state.jumpY > 0 ? 0.86 : 0.42;
        state.speed = Math.max(0, state.speed * Math.pow(drag, dt));
        if (state.speed < 0.08) state.speed = 0;

        // Advance along track
        state.distance += state.speed * dt;
        if (state.jumpY <= 0.001 && state.speed > 0.1) {
          state.stridePhase += state.speed * dt * 2.1;
        }

        // Check hurdle collisions & tip-over animations
        for (let i = 0; i < state.hurdles.length; i++) {
          const h = state.hurdles[i];
          if (h.knocked) {
            h.knockAngle = Math.min(Math.PI * 0.46, h.knockAngle + dt * 5.2);
            continue;
          }
          const delta = h.meters - state.distance;
          if (Math.abs(delta) < 0.65 && !h.cleared) {
            if (state.jumpY < 0.095) {
              // Clipped hurdle -> knock it down and briefly stumble, then keep running
              h.knocked = true;
              state.stumbleTimer = 0.45;
              state.speed = Math.min(state.speed, 3.2);
              sound.beep(150, 0.12, 'sawtooth', 0.05);
            } else {
              h.cleared = true;
              sound.beep(680, 0.05, 'triangle', 0.035);
            }
          }
        }

        // Seamless new 110m race after crossing finish line
        if (state.distance >= COURSE_LENGTH + 4) {
          state.distance = 0;
          state.hurdles = createHurdles();
          state.finishFlashTimer = 0.35;
          sound.beep(840, 0.16, 'triangle', 0.055);
        }
      }

      function render() {
        const { ctx } = surface;
        const { width, height } = surface.getSize();

        ctx.fillStyle = COLORS.bgMain;
        ctx.fillRect(0, 0, width, height);

        // Top instruction banner matching Slide 10
        const bannerX = width * 0.026;
        const bannerY = height * 0.066;
        const bannerW = width * 0.945;
        const bannerH = height * 0.098;
        ctx.fillStyle = COLORS.bgSidebar;
        ctx.fillRect(bannerX, bannerY, bannerW, bannerH);

        ctx.save();
        ctx.font = `400 ${Math.round(Math.max(13, Math.min(width * 0.024, height * 0.044)))}px 'Roboto Mono', monospace`;
        ctx.fillStyle = COLORS.white;
        ctx.textAlign = 'left';
        ctx.textBaseline = 'middle';
        ctx.fillText(
          'To run: press left, right, left, right, left, right, ...',
          bannerX + width * 0.018,
          bannerY + bannerH * 0.52
        );
        ctx.restore();

        // Track geometry matching Slide 10 (#DD7E6B)
        const trackX = width * 0.033;
        const trackY = height * 0.752;
        const trackW = width * 0.928;
        const trackH = height * 0.164;

        drawPolygon(
          ctx,
          [
            [trackX, trackY],
            [trackX + trackW, trackY],
            [trackX + trackW, trackY + trackH],
            [trackX, trackY + trackH]
          ],
          COLORS.trackRed,
          COLORS.strokeDark,
          1
        );

        // Camera projection: runner fixed at ~20% across playfield, 1m = pixelsPerMeter
        const runnerScreenX = width * 0.21;
        const pixelsPerMeter = width * 0.047;
        const meterToX = (m) => runnerScreenX + (m - state.distance) * pixelsPerMeter;

        // Subtle scrolling white distance stripes along track bottom edge
        ctx.save();
        ctx.strokeStyle = 'rgba(255, 255, 255, 0.35)';
        ctx.lineWidth = 2;
        const firstTick = Math.max(0, Math.floor((state.distance - 6) / 5) * 5);
        for (let m = firstTick; m <= COURSE_LENGTH; m += 5) {
          const tx = meterToX(m);
          if (tx < trackX || tx > trackX + trackW) continue;
          ctx.beginPath();
          ctx.moveTo(tx, trackY + trackH - 8);
          ctx.lineTo(tx, trackY + trackH);
          ctx.stroke();
        }
        ctx.restore();

        // Starting line & Lane 1 trapezoid marker (visible at start of race, matching Slide 10)
        const startLineX = meterToX(0);
        if (startLineX > trackX - width * 0.2 && startLineX < trackX + trackW) {
          // Slanted white starting line
          ctx.save();
          ctx.strokeStyle = COLORS.white;
          ctx.lineWidth = Math.max(4, width * 0.006);
          ctx.beginPath();
          ctx.moveTo(startLineX, trackY);
          ctx.lineTo(startLineX + width * 0.025, trackY + trackH);
          ctx.stroke();
          ctx.restore();

          // Grey trapezoid block labeled "1" to the left of the start line
          const blockRight = startLineX - width * 0.095;
          const blockW = width * 0.078;
          const blockTop = trackY + trackH * 0.14;
          const blockBot = trackY + trackH * 0.74;
          const inset = blockW * 0.16;
          if (blockRight > trackX - blockW) {
            drawPolygon(
              ctx,
              [
                [blockRight - blockW + inset, blockTop],
                [blockRight - inset, blockTop],
                [blockRight, blockBot],
                [blockRight - blockW, blockBot]
              ],
              COLORS.lightGrey,
              COLORS.strokeDark,
              1
            );
            ctx.save();
            ctx.font = `600 ${Math.round(Math.max(14, trackH * 0.24))}px 'Roboto Mono', monospace`;
            ctx.fillStyle = '#000000';
            ctx.textAlign = 'center';
            ctx.textBaseline = 'middle';
            ctx.fillText('1', blockRight - blockW / 2, (blockTop + blockBot) / 2);
            ctx.restore();
          }
        }

        // Checkered white finish line at 110m
        const finishX = meterToX(COURSE_LENGTH);
        if (finishX >= trackX && finishX <= trackX + trackW) {
          const sq = trackH / 6;
          for (let r = 0; r < 6; r++) {
            for (let c = 0; c < 2; c++) {
              ctx.fillStyle = (r + c) % 2 === 0 ? COLORS.white : COLORS.bgSidebar;
              ctx.fillRect(finishX + c * sq, trackY + r * sq, sq, sq);
            }
          }
        }

        // White 3-bar hurdles scrolling along the track
        for (let i = 0; i < state.hurdles.length; i++) {
          const h = state.hurdles[i];
          const hx = meterToX(h.meters);
          if (hx < trackX - width * 0.1 || hx > trackX + trackW + width * 0.05) continue;
          drawHurdlePolygon(ctx, hx, trackY, trackH, h.knockAngle);
        }

        // Yellow runner / hurdler polygon
        const runnerGroundY = trackY + trackH * 0.66 - state.jumpY * height;
        const runnerH = height * 0.255;
        drawRunnerPolygon(
          ctx,
          runnerScreenX,
          runnerGroundY,
          runnerH,
          state.stridePhase,
          state.jumpY > 0.005,
          state.stumbleTimer
        );

        // Brief flash when completing a 110m lap
        if (state.finishFlashTimer > 0) {
          ctx.save();
          ctx.fillStyle = `rgba(255, 255, 255, ${(state.finishFlashTimer * 0.9).toFixed(3)})`;
          ctx.fillRect(trackX, trackY, trackW, trackH);
          ctx.restore();
        }
      }

      return {
        update,
        render,
        unmount() {
          surface.destroy();
        }
      };
    }
  };
})();
