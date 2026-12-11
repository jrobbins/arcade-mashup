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

  // 110m hurdles: 10 hurdles spaced at exact 10m intervals (10m..100m), then final 10m to finish line at 110m!
  const COURSE_LENGTH = 110;
  const HURDLE_POSITIONS = [10, 20, 30, 40, 50, 60, 70, 80, 90, 100];
  const FINISH_SLOWMO_START = COURSE_LENGTH - 1.6; // Engage 2x zoom + 5x slow-mo as player crosses finish line
  const FINISH_SLOWMO_SCALE = 0.2; // 5x slow-motion
  const FINISH_CAMERA_ZOOM = 2.0; // 2x camera zoom on player character

  // Two-lane geometry matching updated Slide 25 (CPU top lane + Player bottom lane)
  const TRACK_X = 0.033;
  const TRACK_W = 0.928;
  const TRACK_H = 0.164;
  const CPU_TRACK_Y = 0.382;
  const PLAYER_TRACK_Y = 0.752;
  const RUNNER_SCREEN_X = 0.21;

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
      distance: 0, // Player meters along 110m course
      speed: 0,
      standUp: 0, // 0 = crouched at starting line, 1 = full upright sprint
      lastStepKey: null,
      jumpY: 0,
      jumpVy: 0,
      stridePhase: 0.4,
      stumbleTimer: 0,
      raceStarted: false,
      raceFinished: false,
      finishFlashTimer: 0,
      cameraZoom: 1,
      timeScale: 1,
      hurdles: createHurdles(),
      // Computer-controlled blue hurdler in the top CPU lane
      cpu: {
        distance: 0,
        speed: 0,
        standUp: 0,
        jumpY: 0,
        jumpVy: 0,
        stridePhase: 0.4,
        stumbleTimer: 0,
        startDelay: 0.45,
        targetSpeed: 8.8 + Math.random() * 1.1,
        hurdles: createHurdles()
      }
    };
  }

  function lerp(a, b, t) {
    return a + (b - a) * t;
  }

  // Draw sleek, athletic human polygon sprinter / hurdler supporting crouched start -> standing sprint -> hurdle leap!
  function drawRunnerPolygon(
    ctx,
    cx,
    groundY,
    h,
    stridePhase,
    isAirborne,
    stumbleTimer,
    fillColor = COLORS.playerLime,
    standUp = 1
  ) {
    const headRx = h * 0.088;
    const headRy = h * 0.105;
    const up = Math.max(0, Math.min(1, standUp));
    const isYellow = fillColor === COLORS.playerLime || fillColor === COLORS.playerYellow;
    const farColor = isYellow ? '#C6D82A' : '#2A63C4';
    const accentColor = isYellow ? '#8E9E12' : '#1B458F';

    // Anatomical tapered limb segment with smooth rounded joints (wider muscle belly, slimmer ankle/wrist)
    function drawTaperedLimb(x1, y1, x2, y2, w1, w2, color) {
      const dx = x2 - x1;
      const dy = y2 - y1;
      const len = Math.hypot(dx, dy) || 1;
      const ux = dx / len;
      const uy = dy / len;
      const nx = -uy;
      const ny = ux;
      const r1 = w1 * 0.5;
      const r2 = w2 * 0.5;
      const midT = 0.38;
      const mx = x1 + dx * midT;
      const my = y1 + dy * midT;
      const rMid = Math.max(r1, r2) * 1.06;

      drawPolygon(
        ctx,
        [
          [x1 + nx * r1, y1 + ny * r1],
          [mx + nx * rMid, my + ny * rMid],
          [x2 + nx * r2, y2 + ny * r2],
          [x2 - nx * r2, y2 - ny * r2],
          [mx - nx * rMid * 0.88, my - ny * rMid * 0.88],
          [x1 - nx * r1, y1 - ny * r1]
        ],
        color,
        COLORS.strokeDark,
        0.95
      );

      // Smooth rounded joint caps so knees, elbows, and shoulders never look blocky
      ctx.beginPath();
      ctx.arc(x1, y1, r1 * 0.96, 0, Math.PI * 2);
      ctx.arc(x2, y2, r2 * 0.96, 0, Math.PI * 2);
      ctx.fillStyle = color;
      ctx.fill();
    }

    // Athletic tapered human torso (broad chest/shoulders, tapered waist, curved back, defined hip)
    function drawAthleticTorso(hipX, hipY, shX, shY, color) {
      const dx = shX - hipX;
      const dy = shY - hipY;
      const len = Math.hypot(dx, dy) || 1;
      const ux = dx / len; // spine direction (hip -> shoulder)
      const uy = dy / len;
      // Forward normal (pointing toward chest / front of runner, facing right)
      let fx = -uy;
      let fy = ux;
      if (fx < 0) {
        fx = -fx;
        fy = -fy;
      }

      const chestX = hipX + dx * 0.72;
      const chestY = hipY + dy * 0.72;
      const waistX = hipX + dx * 0.34;
      const waistY = hipY + dy * 0.34;

      const hipFront = h * 0.080;
      const hipBack = h * 0.088;
      const waistFront = h * 0.062;
      const waistBack = h * 0.056;
      const chestFront = h * 0.105;
      const backUpper = h * 0.086;
      const shFront = h * 0.078;
      const shBack = h * 0.072;

      drawPolygon(
        ctx,
        [
          [shX + fx * shFront + ux * h * 0.02, shY + fy * shFront + uy * h * 0.02],
          [chestX + fx * chestFront, chestY + fy * chestFront],
          [waistX + fx * waistFront, waistY + fy * waistFront],
          [hipX + fx * hipFront - ux * h * 0.03, hipY + fy * hipFront - uy * h * 0.03],
          [hipX - fx * hipBack - ux * h * 0.04, hipY - fy * hipBack - uy * h * 0.04],
          [waistX - fx * waistBack, waistY - fy * waistBack],
          [chestX - fx * backUpper, chestY - fy * backUpper],
          [shX - fx * shBack + ux * h * 0.02, shY - fy * shBack + uy * h * 0.02]
        ],
        color,
        COLORS.strokeDark,
        1.0
      );

      // Subtle athletic racing stripe across chest
      ctx.save();
      ctx.strokeStyle = accentColor;
      ctx.lineWidth = Math.max(1.4, h * 0.024);
      ctx.beginPath();
      ctx.moveTo(chestX - fx * backUpper * 0.65, chestY - fy * backUpper * 0.65);
      ctx.lineTo(chestX + fx * chestFront * 0.78, chestY + fy * chestFront * 0.78);
      ctx.stroke();
      ctx.restore();
    }

    // Sleek athletic running shoe polygon
    function drawShoe(ankleX, ankleY, angleRad, color) {
      ctx.save();
      ctx.translate(ankleX, ankleY);
      ctx.rotate(angleRad);
      const len = h * 0.135;
      const thick = h * 0.048;
      drawPolygon(
        ctx,
        [
          [-len * 0.28, -thick * 0.55],
          [len * 0.35, -thick * 0.45],
          [len * 0.78, thick * 0.10],
          [len * 0.75, thick * 0.55],
          [-len * 0.30, thick * 0.55]
        ],
        color,
        COLORS.strokeDark,
        0.9
      );
      ctx.restore();
    }

    // Athletic human head with neck & subtle forward-facing profile
    function drawAthleticHead(shX, shY, headX, headY) {
      // Short tapered neck connecting shoulders to head
      drawTaperedLimb(shX, shY, headX - h * 0.015, headY + headRy * 0.55, h * 0.068, h * 0.056, fillColor);

      ctx.save();
      ctx.translate(headX, headY);
      ctx.rotate(0.14);
      // Slightly oval human head shape
      ctx.beginPath();
      ctx.ellipse(0, 0, headRx, headRy, 0, 0, Math.PI * 2);
      ctx.fillStyle = fillColor;
      ctx.fill();
      ctx.strokeStyle = COLORS.strokeDark;
      ctx.lineWidth = 1;
      ctx.stroke();

      // Athletic headband accent
      ctx.strokeStyle = accentColor;
      ctx.lineWidth = Math.max(1.5, h * 0.026);
      ctx.beginPath();
      ctx.moveTo(-headRx * 0.92, -headRy * 0.25);
      ctx.lineTo(headRx * 0.92, -headRy * 0.15);
      ctx.stroke();
      ctx.restore();
    }

    // Compact runner's hand
    function drawHand(hx, hy, color) {
      ctx.beginPath();
      ctx.arc(hx, hy, h * 0.030, 0, Math.PI * 2);
      ctx.fillStyle = color;
      ctx.fill();
      ctx.strokeStyle = COLORS.strokeDark;
      ctx.lineWidth = 0.8;
      ctx.stroke();
    }

    // Compute pose joints (either crouched->standing blend, hurdle leap, or full sprint)
    let hipX, hipY, shX, shY, headX, headY;
    let baElbX, baElbY, baHandX, baHandY;
    let faElbX, faElbY, faHandX, faHandY;
    let blKneeX, blKneeY, blFootX, blFootY, blShoeAng;
    let flKneeX, flKneeY, flFootX, flFootY, flShoeAng;

    const thighW1 = h * 0.112;
    const thighW2 = h * 0.074;
    const calfW1 = h * 0.072;
    const calfW2 = h * 0.044;
    const armW1 = h * 0.068;
    const armW2 = h * 0.048;
    const foreW1 = h * 0.050;
    const foreW2 = h * 0.036;

    if (isAirborne) {
      // Classic Olympic 110m hurdler form: lead leg extended forward, trail leg tucked, torso leaned over lead thigh
      const lean = stumbleTimer > 0 ? 0.34 : 0.28;
      hipX = cx;
      hipY = groundY - h * 0.45;
      shX = hipX + h * lean * 0.95;
      shY = hipY - h * 0.30;
      headX = shX + h * 0.095;
      headY = shY - headRy * 1.25;

      // Trail arm sweeping back for balance
      baElbX = shX - h * 0.15;
      baElbY = shY + h * 0.07;
      baHandX = baElbX - h * 0.12;
      baHandY = baElbY + h * 0.04;

      // Lead arm reaching forward opposite lead leg
      faElbX = shX + h * 0.14;
      faElbY = shY + h * 0.05;
      faHandX = faElbX + h * 0.14;
      faHandY = faElbY - h * 0.03;

      // Trail leg tucked horizontally behind
      blKneeX = hipX - h * 0.18;
      blKneeY = hipY + h * 0.06;
      blFootX = blKneeX - h * 0.18;
      blFootY = blKneeY + h * 0.09;
      blShoeAng = 0.75;

      // Lead leg extended cleanly forward over hurdle
      flKneeX = hipX + h * 0.25;
      flKneeY = hipY - h * 0.05;
      flFootX = flKneeX + h * 0.23;
      flFootY = flKneeY + h * 0.02;
      flShoeAng = -0.35;
    } else {
      // Upright athletic sprinting pose
      const lean = stumbleTimer > 0 ? 0.34 : 0.18;
      const s = Math.sin(stridePhase);
      const c = Math.cos(stridePhase);
      const bob = Math.abs(c) * h * 0.032;

      const uHipX = cx;
      const uHipY = groundY - h * 0.46 - bob;
      const uShX = uHipX + h * lean * 0.92;
      const uShY = uHipY - h * 0.33;
      const uHeadX = uShX + h * 0.085;
      const uHeadY = uShY - headRy * 1.30;

      // Pumping bent arms (~90° athletic sprint drive)
      const uBaElbX = uShX - s * h * 0.17 - h * 0.04;
      const uBaElbY = uShY + h * 0.13 - Math.max(0, -s) * h * 0.04;
      const uBaHandX = uBaElbX + h * 0.12 - s * h * 0.04;
      const uBaHandY = uBaElbY - h * 0.02 + s * h * 0.05;

      const uFaElbX = uShX + s * h * 0.17 - h * 0.02;
      const uFaElbY = uShY + h * 0.13 - Math.max(0, s) * h * 0.04;
      const uFaHandX = uFaElbX + h * 0.12 + s * h * 0.04;
      const uFaHandY = uFaElbY - h * 0.06 - s * h * 0.03;

      // Athletic high-knee stride legs
      const uBlKneeX = uHipX - s * h * 0.22;
      const uBlKneeY = uHipY + h * 0.22 - Math.max(0, -s) * h * 0.07;
      const uBlFootX = uBlKneeX - (s > 0 ? h * 0.16 : h * 0.05);
      const uBlFootY = uHipY + h * 0.44 - Math.max(0, -s) * h * 0.08;
      const uBlShoeAng = s > 0 ? 0.55 : -0.15;

      const uFlKneeX = uHipX + s * h * 0.24;
      const uFlKneeY = uHipY + h * 0.21 - Math.max(0, s) * h * 0.08;
      const uFlFootX = uFlKneeX - (s > 0 ? h * 0.05 : h * 0.16);
      const uFlFootY = uHipY + h * 0.44 - Math.max(0, s) * h * 0.09;
      const uFlShoeAng = s > 0 ? -0.15 : 0.55;

      if (up < 0.99) {
        // Starting-blocks athletic "set" crouch smoothly blending into full sprint as up: 0 -> 1
        const cHipX = cx - h * 0.14;
        const cHipY = groundY - h * 0.28;
        const cShX = cx + h * 0.14;
        const cShY = groundY - h * 0.25;
        const cHeadX = cShX + h * 0.11;
        const cHeadY = cShY - headRy * 0.55;
        const cHandX = cx + h * 0.22;
        const cHandY = groundY - h * 0.025;

        const cBackKneeX = cx - h * 0.25;
        const cBackKneeY = groundY - h * 0.08;
        const cBackFootX = cx - h * 0.42;
        const cBackFootY = groundY - h * 0.03;

        const cFrontKneeX = cx + h * 0.02;
        const cFrontKneeY = groundY - h * 0.14;
        const cFrontFootX = cx - h * 0.18;
        const cFrontFootY = groundY - h * 0.03;

        hipX = lerp(cHipX, uHipX, up);
        hipY = lerp(cHipY, uHipY, up);
        shX = lerp(cShX, uShX, up);
        shY = lerp(cShY, uShY, up);
        headX = lerp(cHeadX, uHeadX, up);
        headY = lerp(cHeadY, uHeadY, up);

        baElbX = lerp(cShX + h * 0.03, uBaElbX, up);
        baElbY = lerp(cShY + h * 0.12, uBaElbY, up);
        baHandX = lerp(cHandX - h * 0.05, uBaHandX, up);
        baHandY = lerp(cHandY, uBaHandY, up);

        faElbX = lerp(cShX + h * 0.05, uFaElbX, up);
        faElbY = lerp(cShY + h * 0.11, uFaElbY, up);
        faHandX = lerp(cHandX, uFaHandX, up);
        faHandY = lerp(cHandY, uFaHandY, up);

        blKneeX = lerp(cBackKneeX, uBlKneeX, up);
        blKneeY = lerp(cBackKneeY, uBlKneeY, up);
        blFootX = lerp(cBackFootX, uBlFootX, up);
        blFootY = lerp(cBackFootY, uBlFootY, up);
        blShoeAng = lerp(0.85, uBlShoeAng, up);

        flKneeX = lerp(cFrontKneeX, uFlKneeX, up);
        flKneeY = lerp(cFrontKneeY, uFlKneeY, up);
        flFootX = lerp(cFrontFootX, uFlFootX, up);
        flFootY = lerp(cFrontFootY, uFlFootY, up);
        flShoeAng = lerp(0.55, uFlShoeAng, up);
      } else {
        hipX = uHipX;
        hipY = uHipY;
        shX = uShX;
        shY = uShY;
        headX = uHeadX;
        headY = uHeadY;
        baElbX = uBaElbX;
        baElbY = uBaElbY;
        baHandX = uBaHandX;
        baHandY = uBaHandY;
        faElbX = uFaElbX;
        faElbY = uFaElbY;
        faHandX = uFaHandX;
        faHandY = uFaHandY;
        blKneeX = uBlKneeX;
        blKneeY = uBlKneeY;
        blFootX = uBlFootX;
        blFootY = uBlFootY;
        blShoeAng = uBlShoeAng;
        flKneeX = uFlKneeX;
        flKneeY = uFlKneeY;
        flFootX = uFlFootX;
        flFootY = uFlFootY;
        flShoeAng = uFlShoeAng;
      }
    }

    // Painter's order: far arm -> far leg -> athletic torso -> head & neck -> near leg -> near arm
    // 1. Far arm (slightly shaded for clear 3D depth)
    drawTaperedLimb(shX, shY, baElbX, baElbY, armW1, armW2, farColor);
    drawTaperedLimb(baElbX, baElbY, baHandX, baHandY, foreW1, foreW2, farColor);
    drawHand(baHandX, baHandY, farColor);

    // 2. Far leg + shoe
    drawTaperedLimb(hipX, hipY, blKneeX, blKneeY, thighW1, thighW2, farColor);
    drawTaperedLimb(blKneeX, blKneeY, blFootX, blFootY, calfW1, calfW2, farColor);
    drawShoe(blFootX, blFootY, blShoeAng, farColor);

    // 3. Athletic torso
    drawAthleticTorso(hipX, hipY, shX, shY, fillColor);

    // 4. Neck & head
    drawAthleticHead(shX, shY, headX, headY);

    // 5. Near leg + shoe
    drawTaperedLimb(hipX, hipY, flKneeX, flKneeY, thighW1, thighW2, fillColor);
    drawTaperedLimb(flKneeX, flKneeY, flFootX, flFootY, calfW1, calfW2, fillColor);
    drawShoe(flFootX, flFootY, flShoeAng, fillColor);

    // 6. Near arm + hand
    drawTaperedLimb(shX, shY, faElbX, faElbY, armW1, armW2, fillColor);
    drawTaperedLimb(faElbX, faElbY, faHandX, faHandY, foreW1, foreW2, fillColor);
    drawHand(faHandX, faHandY, fillColor);
  }

  // White 3-bar angled hurdle polygon matching Slide 25
  function drawHurdlePolygon(ctx, hx, trackTopY, trackH, knockAngle, labelText) {
    const postW = trackH * 0.14;
    const postH = trackH * 0.68;
    const depthX = trackH * 0.56;
    const depthY = trackH * 0.62;

    if (labelText) {
      ctx.save();
      ctx.font = `600 ${Math.round(Math.max(11, trackH * 0.21))}px 'Roboto Mono', monospace`;
      ctx.fillStyle = COLORS.white;
      ctx.textAlign = 'right';
      ctx.textBaseline = 'bottom';
      ctx.fillText(labelText, hx - depthX * 0.65, trackTopY - trackH * 0.12);
      ctx.restore();
    }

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

  function drawTrackBanner(ctx, width, height, yOffsetPx = 0, bannerText = 'To run: press left, right, left, right, left, right, ...') {
    const bannerX = width * 0.026;
    const bannerY = height * 0.066 + yOffsetPx;
    const bannerW = width * 0.945;
    const bannerH = height * 0.098;
    ctx.save();
    ctx.fillStyle = COLORS.bgSidebar;
    ctx.fillRect(bannerX, bannerY, bannerW, bannerH);

    ctx.font = `400 ${Math.round(Math.max(13, Math.min(width * 0.024, height * 0.044)))}px 'Roboto Mono', monospace`;
    ctx.fillStyle = COLORS.white;
    ctx.textAlign = 'left';
    ctx.textBaseline = 'middle';
    ctx.fillText(
      bannerText,
      bannerX + width * 0.018,
      bannerY + bannerH * 0.52
    );
    ctx.restore();
  }

  function drawTrackLane(ctx, width, height, laneTopNorm, laneLabel, distance, hurdles, runnerColor, runnerProps, showRunner = true) {
    const trackX = width * 0.016;
    const trackY = height * laneTopNorm;
    const trackW = width * 0.962;
    const trackH = height * TRACK_H;
    const skew = trackH * 0.34; // Slanted parallelogram perspective matching updated Slide 26
    const runnerScreenX = width * RUNNER_SCREEN_X;
    const pixelsPerMeter = width * 0.056;
    const meterToX = (m) => runnerScreenX + (m - distance) * pixelsPerMeter;

    // Red clay running track parallelogram (#DD7E6B matching updated Slide 26)
    drawPolygon(
      ctx,
      [
        [trackX + skew, trackY],
        [trackX + trackW, trackY],
        [trackX + trackW - skew, trackY + trackH],
        [trackX, trackY + trackH]
      ],
      COLORS.trackRed,
      COLORS.strokeDark,
      1
    );

    // Subtle scrolling white distance tick marks every 5m along track bottom edge
    ctx.save();
    ctx.strokeStyle = 'rgba(255, 255, 255, 0.35)';
    ctx.lineWidth = 2;
    const firstTick = Math.max(0, Math.floor((distance - 6) / 5) * 5);
    for (let m = firstTick; m <= COURSE_LENGTH; m += 5) {
      const tx = meterToX(m);
      if (tx < trackX || tx > trackX + trackW) continue;
      ctx.beginPath();
      ctx.moveTo(tx, trackY + trackH - 8);
      ctx.lineTo(tx, trackY + trackH);
      ctx.stroke();
    }
    ctx.restore();

    // Starting line & grey trapezoid lane block ("CPU" or "Player" matching Slide 25)
    const startLineX = meterToX(0);
    if (startLineX > trackX - width * 0.22 && startLineX < trackX + trackW) {
      ctx.save();
      ctx.strokeStyle = COLORS.white;
      ctx.lineWidth = Math.max(4, width * 0.006);
      ctx.beginPath();
      ctx.moveTo(startLineX, trackY);
      ctx.lineTo(startLineX + width * 0.024, trackY + trackH);
      ctx.stroke();
      ctx.restore();

      const blockRight = startLineX - width * 0.088;
      const blockW = width * 0.095;
      const blockTop = trackY + trackH * 0.14;
      const blockBot = trackY + trackH * 0.76;
      const inset = blockW * 0.14;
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
        ctx.font = `600 ${Math.round(Math.max(12, Math.min(blockW * 0.22, trackH * 0.24)))}px 'Roboto Mono', monospace`;
        ctx.fillStyle = '#000000';
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillText(laneLabel, blockRight - blockW / 2, (blockTop + blockBot) / 2);
        ctx.restore();
      }
    }

    // Checkered white finish line at 110m (slanted to match parallelogram track)
    const finishX = meterToX(COURSE_LENGTH);
    if (finishX >= trackX && finishX <= trackX + trackW) {
      const sq = trackH / 6;
      for (let r = 0; r < 6; r++) {
        const rowSkew = -skew * (r / 6);
        for (let c = 0; c < 2; c++) {
          ctx.fillStyle = (r + c) % 2 === 0 ? COLORS.white : COLORS.bgSidebar;
          ctx.fillRect(finishX + rowSkew + c * sq, trackY + r * sq, sq, sq);
        }
      }
    }

    // White 3-bar hurdles at 10m intervals (10m..100m) with meter labels
    for (let i = 0; i < hurdles.length; i++) {
      const h = hurdles[i];
      const hx = meterToX(h.meters);
      if (hx < trackX - width * 0.10 || hx > trackX + trackW + width * 0.05) continue;
      drawHurdlePolygon(ctx, hx, trackY, trackH, h.knockAngle, `${h.meters}m`);
    }

    // Articulated runner / hurdler
    if (showRunner && runnerProps) {
      const runnerGroundY = trackY + trackH * 0.68 - runnerProps.jumpY * height;
      const runnerH = height * 0.235;
      drawRunnerPolygon(
        ctx,
        runnerScreenX,
        runnerGroundY,
        runnerH,
        runnerProps.stridePhase,
        runnerProps.jumpY > 0.005,
        runnerProps.stumbleTimer,
        runnerColor,
        runnerProps.standUp
      );
    }
  }

  function drawTrackScene(ctx, width, height, state) {
    const z = state.cameraZoom || 1;
    const zFrac = Math.max(0, Math.min(1, (z - 1) / (FINISH_CAMERA_ZOOM - 1)));
    const runnerH = height * 0.235;
    const focusX = width * RUNNER_SCREEN_X;
    const focusY = height * (PLAYER_TRACK_Y + TRACK_H * 0.68) - (state.jumpY || 0) * height - runnerH * 0.48;
    const camTargetX = lerp(width * 0.5, focusX, zFrac);
    const camTargetY = lerp(height * 0.5, focusY, zFrac);

    ctx.save();
    if (z > 1.001) {
      ctx.translate(width * 0.5, height * 0.5);
      ctx.scale(z, z);
      ctx.translate(-camTargetX, -camTargetY);
    }

    // Top instruction banner matching Slide 26
    drawTrackBanner(ctx, width, height, 0);

    // Top lane: CPU (blue runner)
    const cpu = state.cpu;
    if (cpu) {
      drawTrackLane(
        ctx,
        width,
        height,
        CPU_TRACK_Y,
        'CPU',
        cpu.distance,
        cpu.hurdles,
        COLORS.blue1,
        cpu,
        true
      );
    }

    // Bottom lane: Player (yellow runner)
    drawTrackLane(
      ctx,
      width,
      height,
      PLAYER_TRACK_Y,
      'Player',
      state.distance,
      state.hurdles,
      COLORS.playerLime,
      state,
      true
    );

    // Subtle photo-finish flash as player crosses 110m
    if (state.finishFlashTimer > 0.55) {
      const flashAlpha = ((state.finishFlashTimer - 0.55) / 0.45) * 0.35;
      ctx.fillStyle = `rgba(255, 255, 255, ${flashAlpha.toFixed(3)})`;
      ctx.fillRect(width * TRACK_X, height * PLAYER_TRACK_Y, width * TRACK_W, height * TRACK_H);
    }

    ctx.restore();
  }

  window.ArcadeMashup.slides.trackAndField = {
    id: 'track-and-field',
    title: 'Track and Field (110m hurdles)',
    duration: DEFAULT_SLIDE_DURATION_SEC,
    transition: 'slide-from-right',
    transitionDuration: DEFAULT_TRANSITION_DURATION_SEC,
    stateVarName: 'trackAndFieldState',
    COURSE_LENGTH,
    HURDLE_POSITIONS,
    CPU_TRACK_Y,
    PLAYER_TRACK_Y,
    TRACK_H,
    RUNNER_SCREEN_X,
    createInitialTrackState,
    drawTrackBanner,
    drawTrackLane,
    drawTrackScene,
    drawRunnerPolygon,

    mount(mainEl, handoff) {
      if (!window.trackAndFieldState || handoff || window.trackAndFieldState.raceFinished) {
        window.trackAndFieldState = createInitialTrackState();
      }
      const state = window.trackAndFieldState;
      const surface = createHiDPICanvas(mainEl);

      function update(dt) {
        // Engage 2x camera zoom and 5x slow-motion as the player crosses the finish line!
        const inFinishSlowMo = state.raceFinished || state.distance >= FINISH_SLOWMO_START;
        state.timeScale = inFinishSlowMo ? FINISH_SLOWMO_SCALE : 1;
        const simDt = dt * state.timeScale;
        if (inFinishSlowMo) {
          state.cameraZoom = Math.min(FINISH_CAMERA_ZOOM, (state.cameraZoom || 1) + dt * 4.5);
        } else {
          state.cameraZoom = Math.max(1, (state.cameraZoom || 1) - dt * 4.0);
        }

        state.stumbleTimer = Math.max(0, state.stumbleTimer - simDt);
        state.finishFlashTimer = Math.max(0, state.finishFlashTimer - dt);

        if (state.raceFinished) {
          // Coast gracefully through the finish line in 5x slow-motion and 2x close-up zoom
          state.speed = Math.max(0, state.speed * Math.pow(0.45, simDt));
          state.distance += state.speed * simDt;
          if (state.speed > 0.1) state.stridePhase += state.speed * simDt * 2.1;
          return;
        }

        // Alternating Left / Right (or A / D) key presses propel the player forward
        const pressedLeft = justPressed.ArrowLeft || codeJustPressed.KeyA;
        const pressedRight = justPressed.ArrowRight || codeJustPressed.KeyD;

        if (pressedLeft && state.lastStepKey !== 'ArrowLeft') {
          state.lastStepKey = 'ArrowLeft';
          state.raceStarted = true;
          const boost = state.stumbleTimer > 0 ? 1.5 : 3.0;
          state.speed = Math.min(13.5, state.speed + boost);
          sound.beep(310, 0.025, 'triangle', 0.03);
        } else if (pressedRight && state.lastStepKey !== 'ArrowRight') {
          state.lastStepKey = 'ArrowRight';
          state.raceStarted = true;
          const boost = state.stumbleTimer > 0 ? 1.5 : 3.0;
          state.speed = Math.min(13.5, state.speed + boost);
          sound.beep(360, 0.025, 'triangle', 0.03);
        }

        // Jump over hurdles on Spacebar (or ArrowUp / W)
        if ((justPressed.Space || justPressed.ArrowUp || codeJustPressed.KeyW) && state.jumpY <= 0.001) {
          state.raceStarted = true;
          state.standUp = 1;
          state.jumpVy = 0.88;
          if (state.speed < 4.5) state.speed = Math.max(state.speed, 4.5);
          sound.beep(540, 0.07, 'square', 0.045);
        }

        // Rise smoothly from crouched starting stance to full upright sprint as running starts!
        if (state.raceStarted || state.speed > 0.1 || state.distance > 0.05) {
          state.standUp = Math.min(1, (state.standUp || 0) + simDt * 2.6);
        }

        // Player jump arc physics
        if (state.jumpY > 0 || state.jumpVy !== 0) {
          state.jumpY += state.jumpVy * simDt;
          state.jumpVy -= 2.45 * simDt;
          if (state.jumpY <= 0) {
            state.jumpY = 0;
            state.jumpVy = 0;
          }
        }

        // Natural friction/deceleration when not alternating keys
        const drag = state.jumpY > 0 ? 0.86 : 0.42;
        state.speed = Math.max(0, state.speed * Math.pow(drag, simDt));
        if (state.speed < 0.08) state.speed = 0;

        // Advance player along track
        state.distance += state.speed * simDt;
        if (state.jumpY <= 0.001 && state.speed > 0.1) {
          state.stridePhase += state.speed * simDt * 2.1;
        }

        // Player hurdle collisions & tip-over animations
        for (let i = 0; i < state.hurdles.length; i++) {
          const h = state.hurdles[i];
          if (h.knocked) {
            h.knockAngle = Math.min(Math.PI * 0.46, h.knockAngle + simDt * 5.2);
            continue;
          }
          const delta = h.meters - state.distance;
          if (Math.abs(delta) < 0.65 && !h.cleared) {
            if (state.jumpY < 0.095) {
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

        // Update computer-controlled blue hurdler in the top CPU lane!
        const cpu = state.cpu;
        if (cpu) {
          cpu.stumbleTimer = Math.max(0, cpu.stumbleTimer - simDt);
          if (state.raceStarted) {
            cpu.startDelay = 0;
          } else if (cpu.startDelay > 0) {
            cpu.startDelay = Math.max(0, cpu.startDelay - simDt);
          }

          if (cpu.startDelay <= 0 && cpu.distance < COURSE_LENGTH + 3) {
            cpu.standUp = Math.min(1, cpu.standUp + simDt * 2.4);
            const desired = cpu.distance < COURSE_LENGTH ? cpu.targetSpeed : 0;
            cpu.speed += (desired - cpu.speed) * Math.min(1, simDt * 2.2);
            cpu.distance += cpu.speed * simDt;
            if (cpu.jumpY <= 0.001 && cpu.speed > 0.1) {
              cpu.stridePhase += cpu.speed * simDt * 2.1;
            }
            // CPU leaps cleanly over approaching hurdles
            if (cpu.jumpY <= 0.001) {
              for (let i = 0; i < cpu.hurdles.length; i++) {
                const h = cpu.hurdles[i];
                const d = h.meters - cpu.distance;
                if (!h.cleared && !h.knocked && d > 0.8 && d < 2.2) {
                  cpu.jumpVy = 0.86;
                  break;
                }
              }
            }
            if (cpu.jumpY > 0 || cpu.jumpVy !== 0) {
              cpu.jumpY += cpu.jumpVy * simDt;
              cpu.jumpVy -= 2.45 * simDt;
              if (cpu.jumpY <= 0) {
                cpu.jumpY = 0;
                cpu.jumpVy = 0;
              }
            }
            for (let i = 0; i < cpu.hurdles.length; i++) {
              const h = cpu.hurdles[i];
              if (h.knocked) {
                h.knockAngle = Math.min(Math.PI * 0.46, h.knockAngle + simDt * 5.2);
                continue;
              }
              if (Math.abs(h.meters - cpu.distance) < 0.65 && !h.cleared) {
                if (cpu.jumpY < 0.085) {
                  h.knocked = true;
                  cpu.speed = Math.min(cpu.speed, 4.0);
                } else {
                  h.cleared = true;
                }
              }
            }
          }
        }

        // Complete the 110m hurdles race when player crosses the finish line!
        if (state.distance >= COURSE_LENGTH) {
          state.raceFinished = true;
          state.finishFlashTimer = 1.0; // Dramatic 1s photo-finish hold in 2x zoom + 5x slow-mo
          sound.beep(660, 0.09, 'triangle', 0.05);
          sound.beep(880, 0.18, 'triangle', 0.055);
        }
      }

      function render() {
        const { ctx } = surface;
        const { width, height } = surface.getSize();

        ctx.fillStyle = COLORS.bgMain;
        ctx.fillRect(0, 0, width, height);

        drawTrackScene(ctx, width, height, state);
      }

      return {
        update,
        getProgress() {
          if (state.raceFinished) {
            return { progress: 1, completed: state.finishFlashTimer <= 0 };
          }
          return {
            progress: Math.max(0, Math.min(0.99, state.distance / COURSE_LENGTH)),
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
