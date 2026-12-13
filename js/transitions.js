(() => {
  'use strict';

  const {
    COLORS,
    DEFAULT_TRANSITION_DURATION_SEC,
    drawPolygon,
    slides,
    transitions
  } = window.ArcadeMashup;

  function lerp(a, b, t) {
    return a + (b - a) * t;
  }

  function clamp(v, lo, hi) {
    return Math.max(lo, Math.min(hi, v));
  }

  function rotateNormPoint(nx, ny, theta) {
    const dx = nx - 0.5;
    const dy = ny - 0.5;
    const c = Math.cos(theta);
    const s = Math.sin(theta);
    return {
      x: 0.5 + dx * c - dy * s,
      y: 0.5 + dx * s + dy * c
    };
  }

  // =========================================================================
  // 0a. Cutscene 1 -> Cutscene 2 (1.0s)
  // - Shift Cutscene 1 upward as Cutscene 2 enters from bottom (camera pan down)
  // =========================================================================
  transitions['cutscene-1->cutscene-2'] = {
    duration: DEFAULT_TRANSITION_DURATION_SEC,

    prepare() {
      const c1 = slides.cutscene1;
      const c2 = slides.cutscene2;
      const render = (ctx, width, height, progress, eased) => {
        ctx.fillStyle = COLORS.bgMain;
        ctx.fillRect(0, 0, width, height);
        c1.drawCutscene1(ctx, width, height, 1, -eased * height);
        c2.drawCutscene2(ctx, width, height, 0, 0, (1 - eased) * height);
      };
      return { handoff: null, render };
    }
  };

  // =========================================================================
  // 0b. Cutscene 2 -> Cutscene 3 (1.0s)
  // - Shift Cutscene 2 left as Cutscene 3 enters from right (camera pan right)
  // =========================================================================
  transitions['cutscene-2->cutscene-3'] = {
    duration: DEFAULT_TRANSITION_DURATION_SEC,

    prepare() {
      const c2 = slides.cutscene2;
      const c3 = slides.cutscene3;
      const render = (ctx, width, height, progress, eased) => {
        ctx.fillStyle = COLORS.bgMain;
        ctx.fillRect(0, 0, width, height);
        c2.drawCutscene2(ctx, width, height, 1.0, -eased * width, 0);
        c3.drawCutscene3(ctx, width, height, 0, (1 - eased) * width, 0);
      };
      return { handoff: null, render };
    }
  };

  // =========================================================================
  // 0c. Cutscene 3 -> Cutscene 4 (1.0s)
  // - Shift Cutscene 3 downward as Cutscene 4 enters from top (camera pan up)
  // =========================================================================
  transitions['cutscene-3->cutscene-4'] = {
    duration: DEFAULT_TRANSITION_DURATION_SEC,

    prepare() {
      const c3 = slides.cutscene3;
      const c4 = slides.cutscene4;
      const render = (ctx, width, height, progress, eased) => {
        ctx.fillStyle = COLORS.bgMain;
        ctx.fillRect(0, 0, width, height);
        c3.drawCutscene3(ctx, width, height, 1, 0, eased * height);
        c4.drawCutscene4(ctx, width, height, 0, -(1 - eased) * height, false);
      };
      return { handoff: null, render };
    }
  };

  // =========================================================================
  // 0d. Cutscene 4 -> Pinball (1.0s)
  // - Shift Start button downward off the bottom of the screen
  // - Move the white circle from its resting spot behind the Start button
  //   along the invisible arc path into Pinball's shooting lane
  // - Fade in the Pinball playfield (walls, bumpers, targets, flippers, plunger)
  // =========================================================================
  transitions['cutscene-4->pinball'] = {
    duration: DEFAULT_TRANSITION_DURATION_SEC,

    prepare() {
      const c4 = slides.cutscene4;
      const pb = slides.pinball;
      const previewState = window.pinballState
        ? {
            ...window.pinballState,
            plungerCompress: 0,
            leftAngle: pb.LEFT_REST_ANGLE,
            rightAngle: pb.RIGHT_REST_ANGLE
          }
        : pb.createInitialPinballState();

      const handoff = { fromCutscene4: true };

      const render = (ctx, width, height, progress, eased) => {
        ctx.fillStyle = COLORS.bgMain;
        ctx.fillRect(0, 0, width, height);

        // 1. Fade in Pinball environment & resting flippers
        if (eased > 0.01) {
          pb.drawPinballEnvironment(ctx, width, height, previewState, eased);
          ctx.save();
          ctx.globalAlpha = eased;
          const lenPx = pb.FLIPPER_LEN_H * height;
          const rBasePx = pb.FLIPPER_R_BASE_H * height;
          const rTipPx = pb.FLIPPER_R_TIP_H * height;
          pb.drawFlipper(
            ctx,
            pb.LEFT_FLIPPER_PIVOT.x * width,
            pb.LEFT_FLIPPER_PIVOT.y * height,
            pb.LEFT_REST_ANGLE,
            lenPx,
            rBasePx,
            rTipPx,
            COLORS.playerLime
          );
          pb.drawFlipper(
            ctx,
            pb.RIGHT_FLIPPER_PIVOT.x * width,
            pb.RIGHT_FLIPPER_PIVOT.y * height,
            pb.RIGHT_REST_ANGLE,
            lenPx,
            rBasePx,
            rTipPx,
            COLORS.playerLime
          );
          ctx.restore();
        }

        // 2. White ball moves along the invisible arc path into Pinball's shooting lane
        const ballPos = c4.getBallArcPos(eased);
        pb.drawPinballBall(ctx, ballPos.x * width, ballPos.y * height, pb.BALL_RADIUS_NORM * height);

        // 3. Red plastic Start button shifts downward off the bottom of the screen
        c4.drawStartButton(ctx, width, height, 0, eased * height * 0.92);
      };

      return { handoff, render };
    }
  };

  // =========================================================================
  // 0e. Pinball -> Pong (1.0s)
  // Simultaneously:
  // - Move left flipper to left edge, rotate vertical, morph into yellow Pong paddle
  // - Move right flipper to right edge, rotate vertical, shift color to blue Pong paddle
  // - Reduce ball size to Pong ball while keeping its direction and speed
  // - Fade out all other pinball elements (and fade in Pong center dashed line)
  // =========================================================================
  function lerpRgbColor(r0, g0, b0, r1, g1, b1, t) {
    const r = Math.round(lerp(r0, r1, t));
    const g = Math.round(lerp(g0, g1, t));
    const b = Math.round(lerp(b0, b1, t));
    return `rgb(${r}, ${g}, ${b})`;
  }

  function drawMorphingFlipperPaddle(
    ctx,
    cx,
    cy,
    angle,
    lenPx,
    rBasePx,
    rTipPx,
    paddleLenPx,
    paddleThickPx,
    morphT,
    fillColor,
    dotAlpha
  ) {
    ctx.save();
    ctx.translate(cx, cy);
    ctx.rotate(angle);

    // Along local +x axis: flipper runs from -totalHalfLen to +totalHalfLen
    const halfBase = lerp(rBasePx, paddleThickPx / 2, morphT);
    const halfTip = lerp(rTipPx, paddleThickPx / 2, morphT);

    // At morphT = 0: rounded semicircular capsule caps (radius = halfBase / halfTip)
    // At morphT = 1: crisp rectangular Pong paddle corners (corner radius -> 0)
    const capRound = 1 - morphT;
    const leftCap = halfBase * capRound;
    const rightCap = halfTip * capRound;

    // For a clean exact rectangle at morphT = 1, keep total length = paddleLenPx
    const totalHalfLen = lerp(lenPx / 2 + (rBasePx + rTipPx) / 2, paddleLenPx / 2, morphT);
    const xL = -totalHalfLen;
    const xR = totalHalfLen;
    const rL = Math.min(leftCap, totalHalfLen * 0.48);
    const rR = Math.min(rightCap, totalHalfLen * 0.48);

    ctx.beginPath();
    if (morphT >= 0.995) {
      ctx.rect(xL, -halfBase, xR - xL, halfBase * 2);
    } else {
      ctx.moveTo(xL + rL, -halfBase);
      ctx.lineTo(xR - rR, -halfTip);
      ctx.quadraticCurveTo(xR, -halfTip, xR, -halfTip + rR);
      ctx.lineTo(xR, halfTip - rR);
      ctx.quadraticCurveTo(xR, halfTip, xR - rR, halfTip);
      ctx.lineTo(xL + rL, halfBase);
      ctx.quadraticCurveTo(xL, halfBase, xL, halfBase - rL);
      ctx.lineTo(xL, -halfBase + rL);
      ctx.quadraticCurveTo(xL, -halfBase, xL + rL, -halfBase);
      ctx.closePath();
    }
    ctx.fillStyle = fillColor;
    ctx.fill();
    ctx.strokeStyle = COLORS.strokeDark;
    ctx.lineWidth = lerp(1.4, 1.0, morphT);
    ctx.stroke();

    // Orange pivot dot fades out as flipper becomes Pong paddle
    if (dotAlpha > 0.01) {
      ctx.save();
      ctx.globalAlpha *= dotAlpha;
      const dotX = lerp(-lenPx / 2, xL + halfBase, morphT);
      ctx.beginPath();
      ctx.arc(dotX, 0, rBasePx * 0.62 * (1 - morphT * 0.35), 0, Math.PI * 2);
      ctx.fillStyle = '#FFA726';
      ctx.fill();
      ctx.strokeStyle = COLORS.strokeDark;
      ctx.lineWidth = 1;
      ctx.stroke();
      ctx.restore();
    }

    ctx.restore();
  }

  transitions['pinball->pong'] = {
    duration: DEFAULT_TRANSITION_DURATION_SEC,

    prepare(fromEntry, toDef, size) {
      const pb = slides.pinball;
      const pinball = window.pinballState || pb.createInitialPinballState();
      const dur = DEFAULT_TRANSITION_DURATION_SEC;

      const W = size.width;
      const H = size.height;
      const aspect = W / H;

      // Capture Pinball snapshot for fading background elements
      const envSnapshot = {
        plungerCompress: pinball.plungerCompress || 0,
        bumpers: (pinball.bumpers || []).map((b) => ({ x: b.x, y: b.y, pulse: b.pulse || 0 })),
        slingshots: (pinball.slingshots || []).map((s) => ({ a: s.a, b: s.b, c: s.c, pulse: s.pulse || 0 })),
        targetGroups: (pinball.targetGroups || []).map((g) => ({
          resetTimer: g.resetTimer || 0,
          targets: g.targets.map((t) => ({ ...t }))
        }))
      };

      const leftAngle0 = typeof pinball.leftAngle === 'number' ? pinball.leftAngle : pb.LEFT_REST_ANGLE;
      const rightAngle0 = typeof pinball.rightAngle === 'number' ? pinball.rightAngle : pb.RIGHT_REST_ANGLE;

      // Pong paddle targets (matching js/pong.js)
      const pongPaddleW = 0.0185;
      const pongPaddleH = 0.20;
      const pongPlayerX = 0.033;
      const pongPlayerY = (window.pongState && typeof window.pongState.playerY === 'number') ? window.pongState.playerY : 0.28;
      const pongAiX = 0.948;
      const pongAiY = (window.pongState && typeof window.pongState.aiY === 'number') ? window.pongState.aiY : 0.40;

      // Starting flipper geometric centers in normalized playfield space
      const halfLenX_L = (Math.cos(leftAngle0) * pb.FLIPPER_LEN_H * 0.5) / aspect;
      const halfLenY_L = Math.sin(leftAngle0) * pb.FLIPPER_LEN_H * 0.5;
      const leftCx0 = pb.LEFT_FLIPPER_PIVOT.x + halfLenX_L;
      const leftCy0 = pb.LEFT_FLIPPER_PIVOT.y + halfLenY_L;

      const halfLenX_R = (Math.cos(rightAngle0) * pb.FLIPPER_LEN_H * 0.5) / aspect;
      const halfLenY_R = Math.sin(rightAngle0) * pb.FLIPPER_LEN_H * 0.5;
      const rightCx0 = pb.RIGHT_FLIPPER_PIVOT.x + halfLenX_R;
      const rightCy0 = pb.RIGHT_FLIPPER_PIVOT.y + halfLenY_R;

      const leftCx1 = pongPlayerX + pongPaddleW / 2;
      const leftCy1 = pongPlayerY + pongPaddleH / 2;
      const rightCx1 = pongAiX + pongPaddleW / 2;
      const rightCy1 = pongAiY + pongPaddleH / 2;

      // Preserve ball's current direction while smoothly reducing its speed into Pong!
      let vx = typeof pinball.ballVx === 'number' ? pinball.ballVx : -0.52;
      let vy = typeof pinball.ballVy === 'number' ? pinball.ballVy : -0.22;
      let startSpeed = Math.hypot(vx, vy);
      if (startSpeed < 0.08) {
        // Fallback only if user skipped while ball was stationary on plunger
        vx = -0.52;
        vy = -0.20;
        startSpeed = Math.hypot(vx, vy);
      }
      // Avoid pure vertical lockup in Pong while preserving travel direction
      let dirX = vx / startSpeed;
      let dirY = vy / startSpeed;
      if (Math.abs(dirX) < 0.26) {
        const signX = dirX < 0 ? -1 : 1;
        const signY = dirY < 0 ? -1 : 1;
        dirX = signX * 0.34;
        dirY = signY * Math.sqrt(Math.max(0.04, 1 - dirX * dirX));
      }
      const clampedStartSpeed = clamp(startSpeed, 0.56, 1.35);
      const reducedTargetSpeed = clamp(Math.min(clampedStartSpeed * 0.55, 0.50), 0.42, 0.52);

      // Pre-simulate ball motion along preserved direction while smoothly reducing speed
      // (bouncing cleanly off playfield bounds so it arrives smoothly inside Pong!)
      const STEPS = 120;
      const stepDt = dur / STEPS;
      const samples = new Array(STEPS + 1);
      let bx = clamp(pinball.ballX, 0.08, 0.92);
      let by = clamp(pinball.ballY, 0.08, 0.92);
      let curDirX = dirX;
      let curDirY = dirY;
      const r0 = pb.BALL_RADIUS_NORM;
      const r1 = 0.015;

      samples[0] = { x: bx, y: by, r: r0, vx: curDirX * clampedStartSpeed, vy: curDirY * clampedStartSpeed };
      for (let i = 1; i <= STEPS; i++) {
        const f = i / STEPS;
        const curSpd = lerp(clampedStartSpeed, reducedTargetSpeed, f);
        const rY = lerp(r0, r1, f);
        const rX = rY / aspect;
        bx += curDirX * curSpd * stepDt;
        by += curDirY * curSpd * stepDt;

        if (by - rY < 0.01) {
          by = 0.01 + rY;
          curDirY = Math.abs(curDirY);
        } else if (by + rY > 0.99) {
          by = 0.99 - rY;
          curDirY = -Math.abs(curDirY);
        }
        if (bx - rX < pongPlayerX + pongPaddleW + 0.008) {
          bx = pongPlayerX + pongPaddleW + 0.008 + rX;
          curDirX = Math.abs(curDirX);
        } else if (bx + rX > pongAiX - 0.008) {
          bx = pongAiX - 0.008 - rX;
          curDirX = -Math.abs(curDirX);
        }
        samples[i] = { x: bx, y: by, r: rY, vx: curDirX * curSpd, vy: curDirY * curSpd };
      }

      const finalSample = samples[STEPS];
      const handoff = {
        ballX: finalSample.x,
        ballY: finalSample.y,
        ballVx: finalSample.vx,
        ballVy: finalSample.vy,
        ballSpeed: reducedTargetSpeed,
        playerY: pongPlayerY,
        aiY: pongAiY,
        serveTimer: 0
      };

      const render = (ctx, width, height, progress, eased) => {
        ctx.fillStyle = COLORS.bgMain;
        ctx.fillRect(0, 0, width, height);

        // 1. Fade out all other pinball elements (green walls, bumpers, targets, plunger)
        const envAlpha = Math.max(0, 1 - eased);
        if (envAlpha > 0.005) {
          pb.drawPinballEnvironment(ctx, width, height, envSnapshot, envAlpha);
        }

        // 2. Fade in Pong vertical dashed center divider line
        if (eased > 0.01) {
          ctx.save();
          ctx.globalAlpha = eased;
          ctx.strokeStyle = COLORS.accentTeal;
          ctx.lineWidth = Math.max(2, width * 0.0022);
          ctx.setLineDash([height * 0.022, height * 0.018]);
          ctx.beginPath();
          ctx.moveTo(width * 0.464, 0);
          ctx.lineTo(width * 0.464, height);
          ctx.stroke();
          ctx.restore();
        }

        // 3. Morph left flipper -> left vertical yellow Pong paddle
        const lenPx = pb.FLIPPER_LEN_H * height;
        const rBasePx = pb.FLIPPER_R_BASE_H * height;
        const rTipPx = pb.FLIPPER_R_TIP_H * height;
        const paddleLenPx = pongPaddleH * height;
        const paddleThickPx = pongPaddleW * width;
        const dotAlpha = Math.max(0, 1 - eased * 1.35);

        const lCx = lerp(leftCx0, leftCx1, eased) * width;
        const lCy = lerp(leftCy0, leftCy1, eased) * height;
        const lAngle = lerp(leftAngle0, Math.PI / 2, eased);
        const lColor = lerpRgbColor(238, 255, 65, 255, 255, 0, eased); // #EEFF41 -> #FFFF00
        drawMorphingFlipperPaddle(
          ctx,
          lCx,
          lCy,
          lAngle,
          lenPx,
          rBasePx,
          rTipPx,
          paddleLenPx,
          paddleThickPx,
          eased,
          lColor,
          dotAlpha
        );

        // 4. Morph right flipper -> right vertical blue Pong paddle
        const rCx = lerp(rightCx0, rightCx1, eased) * width;
        const rCy = lerp(rightCy0, rightCy1, eased) * height;
        const rAngle = lerp(rightAngle0, Math.PI / 2, eased);
        const rColor = lerpRgbColor(238, 255, 65, 66, 133, 244, eased); // #EEFF41 -> #4285F4
        drawMorphingFlipperPaddle(
          ctx,
          rCx,
          rCy,
          rAngle,
          lenPx,
          rBasePx,
          rTipPx,
          paddleLenPx,
          paddleThickPx,
          eased,
          rColor,
          dotAlpha
        );

        // 5. White ball shrinks smoothly to Pong ball size while keeping its direction & speed
        const fIdx = clamp(progress, 0, 1) * STEPS;
        const i0 = Math.min(STEPS, Math.floor(fIdx));
        const i1 = Math.min(STEPS, i0 + 1);
        const frac = fIdx - i0;
        const bxNow = lerp(samples[i0].x, samples[i1].x, frac);
        const byNow = lerp(samples[i0].y, samples[i1].y, frac);
        const brNow = lerp(r0, r1, eased) * height;
        pb.drawPinballBall(ctx, bxNow * width, byNow * height, brNow);
      };

      return { handoff, render };
    }
  };

  // =========================================================================
  // 1. Pong -> Breakout (0.5s)
  // - Rotate board 90 deg CCW so player's left paddle moves to bottom
  // - Rotate ball velocity 90 deg CCW for Breakout's initial velocity
  // - Shrink computer paddle to size 0
  // - Fade center divider line until invisible
  // - Slide Breakout rows of blocks in from the top
  // =========================================================================
  transitions['pong->breakout'] = {
    duration: DEFAULT_TRANSITION_DURATION_SEC,

    prepare(fromEntry, toDef, size) {
      const pong = window.pongState || {
        paddleW: 0.0185,
        paddleH: 0.20,
        playerX: 0.033,
        playerY: 0.40,
        aiX: 0.948,
        aiY: 0.40,
        ballX: 0.50,
        ballY: 0.50,
        ballR: 0.015,
        ballSpeed: 0.56,
        ballVx: 0.52,
        ballVy: -0.20
      };

      const W = size.width;
      const H = size.height;
      const aspect = W / H;

      const bpW = 0.118;
      const bpH = 0.031;
      const bpY = 0.93;

      const pCx0 = pong.playerX + pong.paddleW / 2;
      const pCy0 = pong.playerY + pong.paddleH / 2;
      const aiCx0 = pong.aiX + pong.paddleW / 2;
      const aiCy0 = pong.aiY + pong.paddleH / 2;

      // 90 deg CCW rotation of (x, y) around (0.5, 0.5) maps (x, y) -> (y, 1 - x)
      const targetPaddleX = clamp(pCy0 - bpW / 2, 0.012, 1 - bpW - 0.012);
      const targetPaddleCx = targetPaddleX + bpW / 2;
      const targetPaddleCy = bpY + bpH / 2;

      const rotBallX = clamp(pong.ballY, 0.04, 0.96);
      const rotBallY = clamp(1 - pong.ballX, 0.28, bpY - pong.ballR - 0.018);

      // Rotate ball velocity 90 deg CCW in screen pixel space: (pvx, pvy) -> (pvy, -pvx)
      const pvx = pong.ballVx * W;
      const pvy = pong.ballVy * H;
      const rotPvx = pvy;
      const rotPvy = -pvx;
      const rawVx = rotPvx / W;
      const rawVy = rotPvy / H;
      const mag = Math.hypot(rawVx * aspect, rawVy) || 1;
      const targetSpeed = clamp(pong.ballSpeed || 0.56, 0.50, 0.72);
      let targetBallVx = (rawVx / mag) * targetSpeed;
      let targetBallVy = (rawVy / mag) * targetSpeed;
      // Avoid near-horizontal stalls in Breakout while keeping the CCW-rotated direction
      if (Math.abs(targetBallVy) < 0.22) {
        const signY = targetBallVy <= 0 ? -1 : 1;
        targetBallVy = signY * 0.34;
      }

      // Use existing Breakout bricks if revisiting with >= 10 alive; otherwise fresh 4x10 wall
      let bricksPreview;
      if (
        window.breakoutState &&
        Array.isArray(window.breakoutState.bricks) &&
        window.breakoutState.bricks.filter((b) => b.alive).length >= 10
      ) {
        bricksPreview = window.breakoutState.bricks.map((b) => ({ ...b }));
      } else {
        bricksPreview = slides.breakout.createBreakoutBricks();
      }

      const handoff = {
        paddleX: targetPaddleX,
        ballX: rotBallX,
        ballY: rotBallY,
        ballVx: targetBallVx,
        ballVy: targetBallVy,
        ballSpeed: targetSpeed
      };

      const render = (ctx, width, height, progress, eased) => {
        ctx.fillStyle = COLORS.bgMain;
        ctx.fillRect(0, 0, width, height);

        const theta = -eased * (Math.PI / 2);

        // 1. Center dashed divider line rotating 90 deg CCW and fading to invisible
        const divAlpha = Math.max(0, 1 - eased);
        if (divAlpha > 0.005) {
          const d0 = rotateNormPoint(0.464, 0, theta);
          const d1 = rotateNormPoint(0.464, 1, theta);
          ctx.save();
          ctx.globalAlpha = divAlpha;
          ctx.strokeStyle = COLORS.accentTeal;
          ctx.lineWidth = Math.max(2, width * 0.0022);
          ctx.setLineDash([height * 0.022, height * 0.018]);
          ctx.beginPath();
          ctx.moveTo(d0.x * width, d0.y * height);
          ctx.lineTo(d1.x * width, d1.y * height);
          ctx.stroke();
          ctx.restore();
        }

        // 2. Breakout brick rows sliding in from above the top edge
        const brickOffsetY = -(1 - eased) * height * 0.34;
        for (let i = 0; i < bricksPreview.length; i++) {
          const b = bricksPreview[i];
          if (!b.alive) continue;
          const rect = slides.breakout.getBrickRect(b.row, b.col);
          const x = rect.x * width;
          const y = rect.y * height + brickOffsetY;
          const w = rect.w * width;
          const h = rect.h * height;
          drawPolygon(
            ctx,
            [[x, y], [x + w, y], [x + w, y + h], [x, y + h]],
            b.color,
            COLORS.strokeDark,
            1
          );
        }

        // 3. Computer blue paddle rotating 90 deg CCW while shrinking to size 0
        const aiScale = Math.max(0, 1 - eased);
        if (aiScale > 0.01) {
          const aiPos = rotateNormPoint(aiCx0, aiCy0, theta);
          const aiW = pong.paddleW * width * aiScale;
          const aiH = pong.paddleH * height * aiScale;
          ctx.save();
          ctx.translate(aiPos.x * width, aiPos.y * height);
          ctx.rotate(theta);
          drawPolygon(
            ctx,
            [[-aiW / 2, -aiH / 2], [aiW / 2, -aiH / 2], [aiW / 2, aiH / 2], [-aiW / 2, aiH / 2]],
            COLORS.blue1,
            COLORS.strokeDark,
            1
          );
          ctx.restore();
        }

        // 4. Player yellow paddle rotating 90 deg CCW from left wall to bottom wall
        const rotP = rotateNormPoint(pCx0, pCy0, theta);
        const endRotP = rotateNormPoint(pCx0, pCy0, -Math.PI / 2);
        const pCx = (rotP.x + (targetPaddleCx - endRotP.x) * eased) * width;
        const pCy = (rotP.y + (targetPaddleCy - endRotP.y) * eased) * height;
        // At theta = 0: width = pong.paddleW*W, height = pong.paddleH*H
        // At theta = -PI/2: rotated local width -> screen height (bpH*H), local height -> screen width (bpW*W)
        const localW = lerp(pong.paddleW * width, bpH * height, eased);
        const localH = lerp(pong.paddleH * height, bpW * width, eased);
        ctx.save();
        ctx.translate(pCx, pCy);
        ctx.rotate(theta);
        drawPolygon(
          ctx,
          [[-localW / 2, -localH / 2], [localW / 2, -localH / 2], [localW / 2, localH / 2], [-localW / 2, localH / 2]],
          COLORS.playerYellow,
          COLORS.strokeDark,
          1
        );
        ctx.restore();

        // 5. White ball rotating 90 deg CCW into Breakout starting position
        const rotB = rotateNormPoint(pong.ballX, pong.ballY, theta);
        const endRotB = rotateNormPoint(pong.ballX, pong.ballY, -Math.PI / 2);
        const bx = (rotB.x + (rotBallX - endRotB.x) * eased) * width;
        const by = (rotB.y + (rotBallY - endRotB.y) * eased) * height;
        const br = pong.ballR * height;
        ctx.beginPath();
        ctx.arc(bx, by, br, 0, Math.PI * 2);
        ctx.fillStyle = COLORS.white;
        ctx.fill();
        ctx.strokeStyle = COLORS.strokeDark;
        ctx.lineWidth = 1;
        ctx.stroke();
      };

      return { handoff, render };
    }
  };

  // =========================================================================
  // 2. Breakout -> Space Invaders (0.5s)
  // - Make overall block group taller & narrower to match Space Invaders grid
  // - Remove invaders corresponding to blocks removed in Breakout
  // - Make player paddle narrower & taller and grow a gun barrel
  // - Fade in the four Space Invaders defensive barriers
  // =========================================================================
  transitions['breakout->space-invaders'] = {
    duration: DEFAULT_TRANSITION_DURATION_SEC,

    prepare() {
      const brk = window.breakoutState || {
        paddleX: 0.11,
        paddleY: 0.93,
        paddleW: 0.118,
        paddleH: 0.031,
        ballX: 0.5,
        ballY: 0.5,
        ballR: 0.015,
        bricks: slides.breakout.createBreakoutBricks()
      };

      const si = slides.spaceInvaders;
      const targetInvaders = si.createInvaderFormation();
      const targetBunkers = si.createBunkers();

      const aliveMatrix = new Array(si.INVADER_ROWS * si.INVADER_COLS).fill(false);
      for (let i = 0; i < brk.bricks.length; i++) {
        const b = brk.bricks[i];
        const idx = b.row * si.INVADER_COLS + b.col;
        if (idx >= 0 && idx < aliveMatrix.length) {
          aliveMatrix[idx] = Boolean(b.alive);
        }
      }
      if (aliveMatrix.every((v) => !v)) {
        aliveMatrix.fill(true);
      }

      const siW = 0.067;
      const siH = 0.092;
      const siY = 0.88;
      const startCx = brk.paddleX + brk.paddleW / 2;
      const targetPlayerX = clamp(startCx - siW / 2, 0.02, 1 - siW - 0.02);
      const targetCx = targetPlayerX + siW / 2;

      const handoff = {
        playerX: targetPlayerX,
        aliveMatrix
      };

      const render = (ctx, width, height, progress, eased) => {
        ctx.fillStyle = COLORS.bgMain;
        ctx.fillRect(0, 0, width, height);

        // 1. Fade in the 4 Space Invaders defensive barriers
        if (eased > 0.005) {
          ctx.save();
          ctx.globalAlpha = eased;
          ctx.fillStyle = COLORS.lightGrey;
          for (let bIdx = 0; bIdx < targetBunkers.length; bIdx++) {
            const b = targetBunkers[bIdx];
            const cellW = (b.w * width) / si.BUNKER_COLS;
            const cellH = (b.h * height) / si.BUNKER_ROWS;
            for (let r = 0; r < si.BUNKER_ROWS; r++) {
              for (let c = 0; c < si.BUNKER_COLS; c++) {
                if (!b.cells[r][c]) continue;
                ctx.fillRect(b.x * width + c * cellW - 0.3, b.y * height + r * cellH - 0.3, cellW + 0.6, cellH + 0.6);
              }
            }
          }
          ctx.restore();
        }

        // 2. Morph surviving Breakout blocks taller & narrower into Space Invaders formation
        for (let i = 0; i < targetInvaders.length; i++) {
          const inv = targetInvaders[i];
          const idx = inv.row * si.INVADER_COLS + inv.col;
          if (!aliveMatrix[idx]) continue;

          const r0 = slides.breakout.getBrickRect(inv.row, inv.col);
          const x = lerp(r0.x, inv.x, eased) * width;
          const y = lerp(r0.y, inv.y, eased) * height;
          const w = lerp(r0.w, inv.w, eased) * width;
          const h = lerp(r0.h, inv.h, eased) * height;

          // Cross-fade smoothly from block rect into invader silhouette
          const invAlpha = clamp((eased - 0.2) / 0.65, 0, 1);
          const rectAlpha = 1 - invAlpha;

          if (rectAlpha > 0.01) {
            ctx.save();
            ctx.globalAlpha = rectAlpha;
            drawPolygon(ctx, [[x, y], [x + w, y], [x + w, y + h], [x, y + h]], inv.color, COLORS.strokeDark, 1);
            ctx.restore();
          }
          if (invAlpha > 0.01) {
            ctx.save();
            ctx.globalAlpha = invAlpha;
            const pts = si.getInvaderPolygon(inv.row, 0, x, y, w, h);
            drawPolygon(ctx, pts, inv.color, COLORS.strokeDark, 1);
            ctx.restore();
          }
        }

        // 3. Fade out Breakout ball cleanly
        const ballAlpha = clamp(1 - eased * 1.4, 0, 1);
        if (ballAlpha > 0.01) {
          ctx.save();
          ctx.globalAlpha = ballAlpha;
          ctx.beginPath();
          ctx.arc(brk.ballX * width, brk.ballY * height, brk.ballR * height, 0, Math.PI * 2);
          ctx.fillStyle = COLORS.white;
          ctx.fill();
          ctx.strokeStyle = COLORS.strokeDark;
          ctx.lineWidth = 1;
          ctx.stroke();
          ctx.restore();
        }

        // 4. Morph yellow paddle narrower & taller and grow central gun barrel into Space Invaders cannon
        const cx = lerp(startCx, targetCx, eased) * width;
        const w = lerp(brk.paddleW, siW, eased) * width;
        const x = cx - w / 2;
        const bottomY = lerp(brk.paddleY + brk.paddleH, siY + siH, eased) * height;
        const baseH = lerp(brk.paddleH, siH * 0.56, eased) * height;
        const barrelH = lerp(0, siH * 0.44, eased) * height;
        const baseTop = bottomY - baseH;
        const tipTop = baseTop - barrelH;
        const chamfer = w * 0.09 * eased;
        const shoulderDrop = siH * height * 0.08 * eased;
        const barrelLeft = x + w * 0.36;
        const barrelRight = x + w * 0.64;
        const tipChamfer = w * 0.08 * eased;
        const tipDrop = barrelH * (0.14 / 0.44);

        const cannonPts = [
          [x, bottomY],
          [x, baseTop + shoulderDrop],
          [x + chamfer, baseTop],
          [barrelLeft, baseTop],
          [barrelLeft, tipTop + tipDrop],
          [barrelLeft + tipChamfer, tipTop],
          [barrelRight - tipChamfer, tipTop],
          [barrelRight, tipTop + tipDrop],
          [barrelRight, baseTop],
          [x + w - chamfer, baseTop],
          [x + w, baseTop + shoulderDrop],
          [x + w, bottomY]
        ];
        drawPolygon(ctx, cannonPts, COLORS.playerYellow, COLORS.strokeDark, 1);
      };

      return { handoff, render };
    }
  };

  // =========================================================================
  // 3a. Space Invaders -> Galaga (1.0s)
  // - Fade out the defensive barriers
  // - Morph the remaining space invaders into Galaga enemies
  // - Morph player cannon into Galaga spaceship, keeping horizontal position
  // =========================================================================
  transitions['space-invaders->galaga'] = {
    duration: DEFAULT_TRANSITION_DURATION_SEC,

    prepare() {
      const siState = window.spaceInvadersState || {
        playerX: 0.45,
        playerY: 0.88,
        playerW: 0.067,
        playerH: 0.092,
        bunkers: slides.spaceInvaders.createBunkers(),
        invaders: [],
        animFrame: 0
      };

      const si = slides.spaceInvaders;
      const gal = slides.galaga;

      const bunkersSnap = siState.bunkers.map((b) => ({
        x: b.x,
        y: b.y,
        w: b.w,
        h: b.h,
        cells: b.cells.map((row) => row.slice())
      }));
      const invadersSnap = siState.invaders.filter((inv) => inv.alive).map((inv) => ({ ...inv }));

      const playerCx = clamp(siState.playerX + siState.playerW / 2, 0.05, 0.95);
      const startPlayerCy = siState.playerY + siState.playerH / 2;

      // Map surviving Space Invaders cleanly into Galaga's 18 non-overlapping formation slots
      // (3 top green bosses, 5 red, 5 red, 5 blue). Extra invaders beyond 18 fade out smoothly.
      const morphPairs = [];
      const fadingExtras = [];
      let targetEnemies;
      if (invadersSnap.length > 0) {
        const byRow = [[], [], [], []];
        for (let i = 0; i < invadersSnap.length; i++) {
          const r = clamp(invadersSnap[i].row, 0, 3);
          byRow[r].push(invadersSnap[i]);
        }
        for (let r = 0; r < 4; r++) {
          byRow[r].sort((a, b) => a.x - b.x);
        }

        const slotsByRow = [[], [], [], []];
        for (let i = 0; i < gal.FORMATION_SLOTS.length; i++) {
          const s = gal.FORMATION_SLOTS[i];
          slotsByRow[s.row].push(s);
        }

        targetEnemies = [];
        for (let r = 0; r < 4; r++) {
          const list = byRow[r];
          const rowSlots = slotsByRow[r];
          if (list.length === 0) continue;
          const cap = Math.min(list.length, rowSlots.length);
          // Pick `cap` evenly spaced invaders from this row to morph into the centered slots
          const pickedIndices = new Set();
          for (let k = 0; k < cap; k++) {
            const idx = cap === 1
              ? Math.floor(list.length / 2)
              : Math.round((k * (list.length - 1)) / (cap - 1));
            pickedIndices.add(idx);
          }
          const picked = [];
          for (let i = 0; i < list.length; i++) {
            if (pickedIndices.has(i)) picked.push(list[i]);
            else fadingExtras.push(list[i]);
          }
          // Center picked invaders within rowSlots
          const slotOffset = Math.floor((rowSlots.length - picked.length) / 2);
          for (let k = 0; k < picked.length; k++) {
            const inv = picked[k];
            const slot = rowSlots[slotOffset + k];
            const enemy = gal.makeGalagaEnemy(slot.x, slot.y, slot.tier, slot.slotIndex);
            targetEnemies.push(enemy);
            morphPairs.push({ inv, enemy });
          }
        }
      } else {
        targetEnemies = gal.createDefaultFormation();
      }

      const handoff = {
        playerX: playerCx,
        enemies: targetEnemies
      };

      const render = (ctx, width, height, progress, eased) => {
        ctx.fillStyle = COLORS.bgMain;
        ctx.fillRect(0, 0, width, height);

        // 1. Fade out the 4 Space Invaders defensive barriers and any extra invaders beyond 18 slots
        const fadeOut = Math.max(0, 1 - eased);
        if (fadeOut > 0.005) {
          ctx.save();
          ctx.globalAlpha = fadeOut;
          ctx.fillStyle = COLORS.lightGrey;
          for (let bIdx = 0; bIdx < bunkersSnap.length; bIdx++) {
            const b = bunkersSnap[bIdx];
            const cellW = (b.w * width) / si.BUNKER_COLS;
            const cellH = (b.h * height) / si.BUNKER_ROWS;
            for (let r = 0; r < si.BUNKER_ROWS; r++) {
              for (let c = 0; c < si.BUNKER_COLS; c++) {
                if (!b.cells[r][c]) continue;
                ctx.fillRect(b.x * width + c * cellW - 0.3, b.y * height + r * cellH - 0.3, cellW + 0.6, cellH + 0.6);
              }
            }
          }
          for (let i = 0; i < fadingExtras.length; i++) {
            const inv = fadingExtras[i];
            const pts = si.getInvaderPolygon(
              inv.row,
              siState.animFrame || 0,
              inv.x * width,
              inv.y * height,
              inv.w * width,
              inv.h * height
            );
            drawPolygon(ctx, pts, inv.color, COLORS.strokeDark, 1);
          }
          ctx.restore();
        }

        // 2. Morph remaining Space Invaders into Galaga enemies
        if (morphPairs.length > 0) {
          for (let i = 0; i < morphPairs.length; i++) {
            const { inv, enemy } = morphPairs[i];
            const ix = inv.x + inv.w / 2;
            const iy = inv.y + inv.h / 2;
            const curX = lerp(ix, enemy.homeX, eased) * width;
            const curY = lerp(iy, enemy.homeY, eased) * height;
            const curW = lerp(inv.w, enemy.w, eased) * width;
            const curH = lerp(inv.h, enemy.h, eased) * height;

            const invAlpha = clamp(1 - eased * 1.35, 0, 1);
            if (invAlpha > 0.01) {
              ctx.save();
              ctx.globalAlpha = invAlpha;
              const pts = si.getInvaderPolygon(
                inv.row,
                siState.animFrame || 0,
                curX - curW / 2,
                curY - curH / 2,
                curW,
                curH
              );
              drawPolygon(ctx, pts, inv.color, COLORS.strokeDark, 1);
              ctx.restore();
            }

            const galAlpha = clamp((eased - 0.12) / 0.88, 0, 1);
            if (galAlpha > 0.01) {
              ctx.save();
              ctx.globalAlpha = galAlpha;
              const pts = gal.getGalagaEnemyPolygon(
                enemy.tier,
                progress * 8,
                curX,
                curY,
                curW,
                curH,
                0
              );
              drawPolygon(ctx, pts, enemy.color, COLORS.strokeDark, 1);
              ctx.restore();
            }
          }
        } else if (eased > 0.01) {
          ctx.save();
          ctx.globalAlpha = eased;
          for (let i = 0; i < targetEnemies.length; i++) {
            const e = targetEnemies[i];
            const pts = gal.getGalagaEnemyPolygon(e.tier, progress * 8, e.homeX * width, e.homeY * height, e.w * width, e.h * height, 0);
            drawPolygon(ctx, pts, e.color, COLORS.strokeDark, 1);
          }
          ctx.restore();
        }

        // 3. Keep player's horizontal position and morph Space Invaders cannon -> Galaga starfighter
        const cx = playerCx * width;
        const cy = lerp(startPlayerCy, gal.PLAYER_Y, eased) * height;

        const cannonAlpha = clamp(1 - eased * 1.4, 0, 1);
        if (cannonAlpha > 0.01) {
          const cw = lerp(siState.playerW, gal.PLAYER_W, eased) * width;
          const ch = lerp(siState.playerH, gal.PLAYER_H, eased) * height;
          ctx.save();
          ctx.globalAlpha = cannonAlpha;
          const pts = si.getPlayerCannonPolygon(cx - cw / 2, cy - ch / 2, cw, ch, 0);
          drawPolygon(ctx, pts, COLORS.playerYellow, COLORS.strokeDark, 1);
          ctx.restore();
        }

        const shipAlpha = clamp((eased - 0.15) / 0.85, 0, 1);
        if (shipAlpha > 0.01) {
          const sw = lerp(siState.playerW, gal.PLAYER_W, eased) * width;
          const sh = lerp(siState.playerH, gal.PLAYER_H, eased) * height;
          ctx.save();
          ctx.globalAlpha = shipAlpha;
          const pts = gal.getGalagaShipPolygon(cx, cy, sw, sh);
          drawPolygon(ctx, pts, COLORS.playerLime, COLORS.strokeDark, 1);
          ctx.restore();
        }
      };

      return { handoff, render };
    }
  };

  // =========================================================================
  // 3b. Galaga -> Asteroids (1.0s)
  // - Morph remaining Galaga enemies into asteroids of various sizes
  // - Morph Galaga starfighter into Asteroids spaceship
  // - Move player upward toward middle of screen and slow to a stop (keep x)
  // =========================================================================
  transitions['galaga->asteroids'] = {
    duration: DEFAULT_TRANSITION_DURATION_SEC,

    prepare() {
      const gal = slides.galaga;
      const ast = slides.asteroids;
      const galState = window.galagaState || {
        playerX: 0.5,
        enemies: gal.createDefaultFormation()
      };

      const enemiesSnap = galState.enemies.filter((e) => e.alive).map((e) => ({ ...e }));
      const shipX = clamp(galState.playerX, 0.05, 0.95);
      const startCy = gal.PLAYER_Y;
      const targetCy = 0.50;

      // Morph each remaining Galaga enemy into an asteroid of varied size (large/medium/small)
      const morphPairs = [];
      let targetAsteroids;
      if (enemiesSnap.length > 0) {
        const count = enemiesSnap.length;
        const largeCount = Math.min(2, Math.max(1, Math.floor(count / 4)));
        const medCount = Math.min(3, Math.max(1, Math.floor(count / 3)));
        const largeStep = count / largeCount;
        const medStep = count / medCount;
        const largeSet = new Set();
        const medSet = new Set();
        for (let k = 0; k < largeCount; k++) largeSet.add(Math.floor((k + 0.5) * largeStep));
        for (let k = 0; k < medCount; k++) {
          let idx = Math.floor((k + 0.25) * medStep);
          while (largeSet.has(idx) && idx + 1 < count) idx++;
          if (!largeSet.has(idx)) medSet.add(idx);
        }

        targetAsteroids = enemiesSnap.map((enemy, idx) => {
          const size = largeSet.has(idx) ? 3 : medSet.has(idx) ? 2 : 1;
          let ax = clamp(enemy.x, 0.08, 0.92);
          let ay = clamp(enemy.y, 0.08, 0.92);
          const dx = ax - shipX;
          const dy = ay - targetCy;
          const dist = Math.hypot(dx, dy);
          const minSafe = ast.ASTEROID_TIERS[size].radius + 0.14;
          if (dist < minSafe) {
            const pushAngle = dist > 0.001 ? Math.atan2(dy, dx) : -Math.PI / 2;
            ax = clamp(shipX + Math.cos(pushAngle) * minSafe, 0.08, 0.92);
            ay = clamp(targetCy + Math.sin(pushAngle) * minSafe, 0.08, 0.92);
          }
          const rock = ast.makeAsteroid(ax, ay, size);
          morphPairs.push({ enemy, rock });
          return rock;
        });
      } else {
        targetAsteroids = ast.createSafeInitialAsteroids(shipX, targetCy);
      }

      const handoff = {
        shipX,
        shipY: targetCy,
        shipVx: 0,
        shipVy: 0,
        shipAngle: -Math.PI / 2,
        asteroids: targetAsteroids
      };

      const render = (ctx, width, height, progress, eased) => {
        ctx.fillStyle = COLORS.bgMain;
        ctx.fillRect(0, 0, width, height);

        // 1. Morph each remaining Galaga enemy directly into its varied-size asteroid!
        if (morphPairs.length > 0) {
          for (let i = 0; i < morphPairs.length; i++) {
            const { enemy, rock } = morphPairs[i];
            const tier = ast.ASTEROID_TIERS[rock.size];
            const curX = lerp(enemy.x, rock.x, eased) * width;
            const curY = lerp(enemy.y, rock.y, eased) * height;

            const enemyAlpha = clamp(1 - eased * 1.35, 0, 1);
            if (enemyAlpha > 0.01) {
              const targetDiamPx = rock.radius * height * 1.65;
              const curW = lerp(enemy.w * width, targetDiamPx, eased);
              const curH = lerp(enemy.h * height, targetDiamPx, eased);
              ctx.save();
              ctx.globalAlpha = enemyAlpha;
              const pts = gal.getGalagaEnemyPolygon(enemy.tier, enemy.phase + progress * 8, curX, curY, curW, curH, enemy.angle * (1 - eased));
              drawPolygon(ctx, pts, enemy.color, COLORS.strokeDark, 1);
              ctx.restore();
            }

            const rockAlpha = clamp((eased - 0.12) / 0.88, 0, 1);
            if (rockAlpha > 0.01) {
              const startR = Math.max(enemy.w * width, enemy.h * height) * 0.48;
              const endR = rock.radius * height;
              const baseR = lerp(startR, endR, eased);
              const spinAngle = rock.angle - (1 - eased) * 0.8;
              const pts = rock.offsets.map((o) => [
                curX + Math.cos(o.a + spinAngle) * baseR * o.r,
                curY + Math.sin(o.a + spinAngle) * baseR * o.r
              ]);
              ctx.save();
              ctx.globalAlpha = rockAlpha;
              drawPolygon(ctx, pts, null, tier.color, tier.lineWidth);
              ctx.restore();
            }
          }
        } else if (eased > 0.01) {
          ctx.save();
          ctx.globalAlpha = eased;
          for (let i = 0; i < targetAsteroids.length; i++) {
            const a = targetAsteroids[i];
            const tier = ast.ASTEROID_TIERS[a.size];
            const ax = a.x * width;
            const ay = a.y * height;
            const baseR = a.radius * height;
            const pts = a.offsets.map((o) => [
              ax + Math.cos(o.a + a.angle) * baseR * o.r,
              ay + Math.sin(o.a + a.angle) * baseR * o.r
            ]);
            drawPolygon(ctx, pts, null, tier.color, tier.lineWidth);
          }
          ctx.restore();
        }

        // 2. Move player upward toward middle of screen with decelerating ease-out (slows to a stop)
        //    Keep horizontal position unchanged and morph Galaga ship (11 pts) -> Asteroids dart (11 pts)
        const moveOut = 1 - Math.pow(1 - progress, 3);
        const cx = shipX * width;
        const cy = lerp(startCy, targetCy, moveOut) * height;

        const gal11 = gal.getGalagaShipPolygon(0, 0, gal.PLAYER_W * width, gal.PLAYER_H * height);
        const len = height * 0.038;
        const nose = [0, -len];
        const rightWing = [len * 0.62, len * 0.85];
        const rearNotch = [0, len * 0.42];
        const leftWing = [-len * 0.62, len * 0.85];
        const ptOn = (p0, p1, f) => [lerp(p0[0], p1[0], f), lerp(p0[1], p1[1], f)];
        const ast11 = [
          nose,
          ptOn(nose, rightWing, 0.35),
          ptOn(nose, rightWing, 0.72),
          rightWing,
          ptOn(rightWing, rearNotch, 0.5),
          rearNotch,
          rearNotch,
          ptOn(rearNotch, leftWing, 0.5),
          leftWing,
          ptOn(leftWing, nose, 0.28),
          ptOn(leftWing, nose, 0.65)
        ];

        const morphed = gal11.map((pt, i) => [
          cx + lerp(pt[0], ast11[i][0], eased),
          cy + lerp(pt[1], ast11[i][1], eased)
        ]);

        // Deceleration thruster glow while gliding upward
        const flameAlpha = Math.sin(progress * Math.PI) * 0.85;
        if (flameAlpha > 0.05) {
          const flameLen = len * (0.5 + 0.35 * Math.sin(progress * 38)) * (1 - progress * 0.5);
          ctx.save();
          ctx.globalAlpha = flameAlpha;
          drawPolygon(
            ctx,
            [
              [cx - len * 0.22, cy + len * 0.45],
              [cx, cy + len * 0.45 + flameLen],
              [cx + len * 0.22, cy + len * 0.45]
            ],
            COLORS.cream,
            COLORS.playerLime,
            1
          );
          ctx.restore();
        }

        drawPolygon(ctx, morphed, COLORS.playerLime, COLORS.strokeDark, 1);
      };

      return { handoff, render };
    }
  };

  // =========================================================================
  // 4a. Asteroids -> Star Castle (1.0s)
  // - Drive the player's ship away from the center of the map
  // - Fade in the Star Castle (2 layers of 12-segment shields + center cannon)
  // =========================================================================
  transitions['asteroids->star-castle'] = {
    duration: DEFAULT_TRANSITION_DURATION_SEC,

    prepare() {
      const ast = slides.asteroids;
      const sc = slides.starCastle;
      const astState = window.asteroidsState || {
        ship: { x: 0.5, y: 0.5, vx: 0, vy: 0, angle: -Math.PI / 2 },
        asteroids: [],
        bullets: []
      };

      const ship0 = { ...astState.ship };
      const asteroidsSnap = (astState.asteroids || []).map((a) => ({ ...a }));
      const bulletsSnap = (astState.bullets || []).map((b) => ({ ...b }));

      // Drive ship away from center (if already far from center, keep its safe outer angle; otherwise drive to lower-left 0.14, 0.72)
      const dx0 = ship0.x - 0.5;
      const dy0 = ship0.y - 0.5;
      const dist0 = Math.hypot(dx0, dy0);
      let targetX = 0.14;
      let targetY = 0.72;
      if (dist0 >= 0.34) {
        targetX = clamp(ship0.x, 0.08, 0.92);
        targetY = clamp(ship0.y, 0.10, 0.88);
      } else if (dist0 > 0.04) {
        const outAngle = Math.atan2(dy0, dx0);
        targetX = clamp(0.5 + Math.cos(outAngle) * 0.38, 0.10, 0.90);
        targetY = clamp(0.5 + Math.sin(outAngle) * 0.36, 0.12, 0.86);
      }
      const targetAngle = Math.atan2(0.5 - targetY, 0.5 - targetX);
      const deltaAngle = Math.atan2(
        Math.sin(targetAngle - ship0.angle),
        Math.cos(targetAngle - ship0.angle)
      );

      const previewRings = sc.createShieldRings();
      const previewCannon = {
        angle: Math.atan2(targetY - 0.5, targetX - 0.5),
        alive: true
      };
      const endRingAngles = previewRings.map(
        (r) => (r.angle + r.rotSpeed * DEFAULT_TRANSITION_DURATION_SEC + Math.PI * 2) % (Math.PI * 2)
      );

      const handoff = {
        ship: {
          x: targetX,
          y: targetY,
          vx: 0,
          vy: 0,
          angle: targetAngle
        },
        ringAngles: endRingAngles
      };

      const render = (ctx, width, height, progress, eased) => {
        ctx.fillStyle = COLORS.bgMain;
        ctx.fillRect(0, 0, width, height);

        // 1. Fade out any remaining asteroids/bullets (e.g. if skipped via N)
        const fadeOut = Math.max(0, 1 - eased);
        if (fadeOut > 0.01) {
          ctx.save();
          ctx.globalAlpha = fadeOut;
          for (let i = 0; i < asteroidsSnap.length; i++) {
            const a = asteroidsSnap[i];
            const tier = ast.ASTEROID_TIERS[a.size];
            const ax = a.x * width;
            const ay = a.y * height;
            const baseR = a.radius * height;
            const pts = a.offsets.map((o) => [
              ax + Math.cos(o.a + a.angle) * baseR * o.r,
              ay + Math.sin(o.a + a.angle) * baseR * o.r
            ]);
            drawPolygon(ctx, pts, null, tier.color, tier.lineWidth);
          }
          const bulletR = Math.max(3.5, height * 0.009);
          for (let i = 0; i < bulletsSnap.length; i++) {
            const b = bulletsSnap[i];
            ctx.beginPath();
            ctx.arc(b.x * width, b.y * height, bulletR, 0, Math.PI * 2);
            ctx.fillStyle = COLORS.playerLime;
            ctx.fill();
          }
          ctx.restore();
        }

        // 2. Fade in the rotating Star Castle (3 layers of 12 segments + center cannon)
        if (eased > 0.01) {
          const animRings = previewRings.map((r) => ({
            ...r,
            angle: r.angle + r.rotSpeed * progress * DEFAULT_TRANSITION_DURATION_SEC
          }));
          sc.drawStarCastle(ctx, width, height, animRings, previewCannon, eased);
        }

        // 3. Drive player ship smoothly away from the center of the map
        const curShip = {
          x: lerp(ship0.x, targetX, eased),
          y: lerp(ship0.y, targetY, eased),
          angle: ship0.angle + deltaAngle * eased,
          thrustPhase: progress * 36
        };
        sc.drawShip(ctx, width, height, curShip, progress < 0.85);
      };

      return { handoff, render };
    }
  };

  // =========================================================================
  // 4b. Star Castle -> Defender (1.0s)
  // - Drive the player's ship to the left or right of the screen facing
  //   horizontally toward the centerline of the screen
  // - Slide Defender's red jagged mountain ground upward from the bottom
  // - Fade out Star Castle shields/cannon and fade in Defender enemies
  // =========================================================================
  transitions['star-castle->defender'] = {
    duration: DEFAULT_TRANSITION_DURATION_SEC,

    prepare() {
      const sc = slides.starCastle;
      const df = slides.defender;
      const scState = window.starCastleState || {
        ship: { x: 0.14, y: 0.72, vx: 0, vy: 0, angle: -Math.PI / 4 },
        rings: sc.createShieldRings(),
        cannon: { angle: 0, alive: false },
        bullets: []
      };

      const ship0 = { ...scState.ship };
      const ringsSnap = (scState.rings || []).map((r) => ({ ...r, segments: r.segments.slice() }));
      const cannonSnap = { ...scState.cannon };
      const bulletsSnap = (scState.bullets || []).map((b) => ({ ...b }));

      // Drive ship to left side facing right OR right side facing left toward centerline
      const onLeft = (ship0.x || 0.14) <= 0.5;
      const facing = onLeft ? 1 : -1;
      const targetX = onLeft ? 0.14 : 0.86;
      const targetY = 0.39;
      const targetAngle = onLeft ? 0 : Math.PI;

      const deltaAngle = Math.atan2(
        Math.sin(targetAngle - ship0.angle),
        Math.cos(targetAngle - ship0.angle)
      );

      const previewState = df.createInitialDefenderState(facing, targetX, targetY);

      const handoff = {
        ship: {
          x: targetX,
          y: targetY,
          facing
        }
      };

      const render = (ctx, width, height, progress, eased) => {
        ctx.fillStyle = COLORS.bgMain;
        ctx.fillRect(0, 0, width, height);

        // 1. Fade out remaining Star Castle shields/cannon/bullets
        const fadeOut = Math.max(0, 1 - eased);
        if (fadeOut > 0.01) {
          sc.drawStarCastle(ctx, width, height, ringsSnap, cannonSnap, fadeOut);
          const bulletR = Math.max(3.5, height * 0.009);
          ctx.save();
          ctx.globalAlpha = fadeOut;
          for (let i = 0; i < bulletsSnap.length; i++) {
            const b = bulletsSnap[i];
            ctx.beginPath();
            ctx.arc(b.x * width, b.y * height, bulletR, 0, Math.PI * 2);
            ctx.fillStyle = COLORS.playerLime;
            ctx.fill();
          }
          ctx.restore();
        }

        // 2. Slide Defender's red jagged mountain terrain upward from bottom
        const groundOffsetY = (1 - eased) * height * 0.34;
        df.drawDefenderTerrain(ctx, width, height, previewState.cameraX, groundOffsetY, 1);

        // 3. Fade in initial visible Defender enemies
        if (eased > 0.01) {
          ctx.save();
          ctx.globalAlpha = eased;
          for (let i = 0; i < previewState.enemies.length; i++) {
            const en = previewState.enemies[i];
            const scrX = df.worldToScreenX(en.worldX, previewState.cameraX);
            if (scrX < -0.1 || scrX > 1.1) continue;
            df.drawDefenderEnemy(ctx, scrX * width, en.y * height, height, en.phase + progress * 3, en.isMutant);
          }
          ctx.restore();
        }

        // 4. Drive player ship smoothly to left/right edge facing horizontally toward center
        const sx = lerp(ship0.x, targetX, eased) * width;
        const sy = lerp(ship0.y, targetY, eased) * height;
        const angle = ship0.angle + deltaAngle * eased;
        df.drawDefenderShip(ctx, width, height, sx, sy, angle, progress < 0.88, progress * 36);
      };

      return { handoff, render };
    }
  };

  // =========================================================================
  // 4c. Defender -> Lunar Lander (1.0s)
  // Simultaneously:
  // - Morph visible Defender red jagged mountains into Lunar Lander red ground + 3 pads
  // - Fade out any remaining Defender enemies/shots/lasers
  // - Move player ship to top-left with small rightward velocity OR top-right
  //   with small leftward velocity (starting state for Lunar Lander)
  // =========================================================================
  transitions['defender->lunar-lander'] = {
    duration: DEFAULT_TRANSITION_DURATION_SEC,

    prepare() {
      const df = slides.defender;
      const ll = slides.lunarLander;
      const dfState = window.defenderState || df.createInitialDefenderState();

      const camX = dfState.cameraX || 0;
      const shipX0 = clamp(df.getShipScreenX(dfState), 0.05, 0.95);
      const shipY0 = clamp(dfState.ship ? dfState.ship.y : 0.39, 0.06, 0.90);
      const facing0 = (dfState.ship && dfState.ship.facing < 0) ? -1 : 1;
      const angle0 = facing0 > 0 ? 0 : Math.PI;
      const vx0 = (dfState.ship && typeof dfState.ship.vx === 'number') ? dfState.ship.vx * 0.35 : 0;
      const vy0 = (dfState.ship && typeof dfState.ship.vy === 'number') ? dfState.ship.vy * 0.35 : 0;

      const enemiesSnap = (dfState.enemies || []).map((e) => ({
        scrX: df.worldToScreenX(e.worldX, camX),
        y: e.y,
        phase: e.phase,
        isMutant: e.isMutant
      }));
      const shotsSnap = (dfState.enemyShots || []).map((s) => ({
        scrX: df.worldToScreenX(s.worldX, camX),
        y: s.y
      }));
      const lasersSnap = (dfState.lasers || []).map((l) => ({
        scrX: df.worldToScreenX(l.worldX, camX),
        y: l.y,
        dir: l.dir,
        len: l.len
      }));

      // Top-left with small rightward velocity OR top-right with small leftward velocity
      const goLeft = shipX0 <= 0.5;
      const targetX = goLeft ? 0.14 : 0.86;
      const targetY = 0.15;
      const targetVx = goLeft ? 0.065 : -0.065;
      const targetVy = 0;
      const targetAngle = goLeft ? 0 : Math.PI;

      const deltaAngle = Math.atan2(
        Math.sin(targetAngle - angle0),
        Math.cos(targetAngle - angle0)
      );

      const D = DEFAULT_TRANSITION_DURATION_SEC;
      const m0x = vx0 * D;
      const m0y = vy0 * D;
      const m1x = targetVx * D;
      const m1y = targetVy * D;

      // Pre-sample visible Defender mountain profile vs Lunar Lander terrain profile across 80 points
      const SAMPLES = 80;
      const defY = new Array(SAMPLES + 1);
      const lunY = new Array(SAMPLES + 1);
      for (let i = 0; i <= SAMPLES; i++) {
        const f = i / SAMPLES;
        const nxDef = f;
        const nxLun = 0.01 + f * 0.98;
        defY[i] = df.terrainHeightAtWorldX(camX + nxDef);
        lunY[i] = ll.getSurfaceAt(nxLun).y;
      }

      const handoff = {
        ship: {
          x: targetX,
          y: targetY,
          vx: targetVx,
          vy: targetVy,
          angle: targetAngle
        }
      };

      const render = (ctx, width, height, progress, eased) => {
        ctx.fillStyle = COLORS.bgMain;
        ctx.fillRect(0, 0, width, height);

        // 1. Morph visible Defender jagged mountains into Lunar Lander red ground + 3 trapezoid pads
        const xMin = lerp(0.0, 0.01, eased);
        const xMax = lerp(1.0, 0.99, eased);
        const botY = lerp(1.005, ll.GROUND_Y + ll.GROUND_BAR_H, eased) * height;
        const pts = [];
        for (let i = 0; i <= SAMPLES; i++) {
          const f = i / SAMPLES;
          const x = lerp(xMin, xMax, f) * width;
          const y = lerp(defY[i], lunY[i], eased) * height;
          pts.push([x, y]);
        }
        pts.push([xMax * width, botY]);
        pts.push([xMin * width, botY]);
        const rCol = Math.round(lerp(255, 204, eased)); // #FF0000 -> #CC0000
        drawPolygon(ctx, pts, `rgb(${rCol}, 0, 0)`, null, 0);

        // 2. Fade out any remaining Defender enemies, plasma shots, and lasers
        const fadeOut = Math.max(0, 1 - eased);
        if (fadeOut > 0.01) {
          ctx.save();
          ctx.globalAlpha = fadeOut;
          for (let i = 0; i < enemiesSnap.length; i++) {
            const en = enemiesSnap[i];
            if (en.scrX < -0.10 || en.scrX > 1.10) continue;
            df.drawDefenderEnemy(ctx, en.scrX * width, en.y * height, height, en.phase, en.isMutant);
          }
          const shotR = Math.max(3.5, height * 0.008);
          for (let i = 0; i < shotsSnap.length; i++) {
            const s = shotsSnap[i];
            if (s.scrX < -0.05 || s.scrX > 1.05) continue;
            const sx = s.scrX * width;
            const sy = s.y * height;
            drawPolygon(ctx, [[sx, sy - shotR], [sx + shotR, sy], [sx, sy + shotR], [sx - shotR, sy]], COLORS.ghostOrange, COLORS.white, 1);
          }
          ctx.strokeStyle = COLORS.playerLime;
          ctx.lineWidth = Math.max(3, height * 0.0055);
          ctx.lineCap = 'round';
          for (let i = 0; i < lasersSnap.length; i++) {
            const lz = lasersSnap[i];
            ctx.beginPath();
            ctx.moveTo(lz.scrX * width, lz.y * height);
            ctx.lineTo((lz.scrX + lz.dir * lz.len) * width, lz.y * height);
            ctx.stroke();
          }
          ctx.restore();
        }

        // 3. Drive player ship along smooth cubic Hermite curve to top-left (+vx) or top-right (-vx)
        const t = progress;
        const t2 = t * t;
        const t3 = t2 * t;
        const h00 = 2 * t3 - 3 * t2 + 1;
        const h10 = t3 - 2 * t2 + t;
        const h01 = -2 * t3 + 3 * t2;
        const h11 = t3 - t2;

        const sx = (h00 * shipX0 + h10 * m0x + h01 * targetX + h11 * m1x) * width;
        const sy = (h00 * shipY0 + h10 * m0y + h01 * targetY + h11 * m1y) * height;
        const angle = angle0 + deltaAngle * eased;
        df.drawDefenderShip(ctx, width, height, sx, sy, angle, true, progress * 36);
      };

      return { handoff, render };
    }
  };

  // =========================================================================
  // 5. Lunar Lander -> Missile Command (0.5s)
  // - Slide all 6 city objects up from the bottom of the screen
  // - Add the missile icons one-by-one to each base
  // - Shrink the landed Asteroids spaceship to missile size (becomes +1 missile)
  // =========================================================================
  transitions['lunar-lander->missile-command'] = {
    duration: DEFAULT_TRANSITION_DURATION_SEC,

    prepare() {
      const llState = window.lunarLanderState || {
        ship: { x: 0.478, y: 0.76, angle: -Math.PI / 2 },
        outcome: null,
        sparks: []
      };
      const mc = slides.missileCommand;
      const citiesPreview = mc.createCities();
      const basesPreview = mc.createBasesState();
      const landed = llState.outcome === 'landed';
      const shipSnap = { ...llState.ship };
      const sparksSnap = (llState.sparks || []).map((s) => ({ ...s }));

      // Target resting position for shrunken landed spaceship (sits cleanly on flat surface as bonus missile)
      const bonusX = clamp(shipSnap.x, 0.04, 0.96);
      const bonusY = clamp(shipSnap.y + 0.014, 0.72, mc.GROUND_Y - 0.018);

      const handoff = {
        bonusShipMissile: landed ? { x: bonusX, y: bonusY, active: true } : null
      };

      const render = (ctx, width, height, progress, eased) => {
        ctx.fillStyle = COLORS.bgMain;
        ctx.fillRect(0, 0, width, height);

        // 1. Slide all 6 city objects up from below the ground bar (clipped neatly above ground)
        const cityOffsetY = (1 - eased) * height * 0.14;
        ctx.save();
        ctx.beginPath();
        ctx.rect(0, 0, width, mc.GROUND_Y * height + 2);
        ctx.clip();
        for (let i = 0; i < citiesPreview.length; i++) {
          const c = citiesPreview[i];
          mc.drawCityCluster(ctx, c.x * width, mc.GROUND_Y * height + cityOffsetY, c.w * width, c.h * height);
        }
        ctx.restore();

        // 2. Red terrain + 3 bases with yellow missile icons popping in one-by-one
        mc.drawBasesAndTerrain(ctx, width, height, basesPreview, progress);

        // 3. Fade out any Lunar Lander crash/touchdown sparks
        const sparkAlpha = Math.max(0, 1 - eased);
        if (sparkAlpha > 0.01 && sparksSnap.length > 0) {
          ctx.save();
          ctx.globalAlpha = sparkAlpha;
          for (let i = 0; i < sparksSnap.length; i++) {
            const s = sparksSnap[i];
            const r = s.size * height * sparkAlpha;
            const cx = s.x * width;
            const cy = s.y * height;
            drawPolygon(ctx, [[cx, cy - r], [cx + r, cy], [cx, cy + r], [cx - r, cy]], s.color, null, 0);
          }
          ctx.restore();
        }

        // 4. Shrink landed spaceship down to exact missile chevron size (or fade out if skipped mid-air)
        if (landed) {
          const sx = lerp(shipSnap.x, bonusX, eased) * width;
          const sy = lerp(shipSnap.y, bonusY, eased) * height;
          const startLen = height * 0.038;
          const endLen = height * 0.019;
          const len = lerp(startLen, endLen, eased);
          const endHalfW = width * 0.0075;
          const halfW = lerp(startLen * 0.62, endHalfW, eased);
          const angle = -Math.PI / 2;
          const cos = Math.cos(angle);
          const sin = Math.sin(angle);
          const toWorld = (lx, ly) => [sx + lx * cos - ly * sin, sy + lx * sin + ly * cos];
          drawPolygon(
            ctx,
            [
              toWorld(len, 0),
              toWorld(-len * 0.9, -halfW),
              toWorld(-len * 0.38, 0),
              toWorld(-len * 0.9, halfW)
            ],
            COLORS.playerLime,
            COLORS.strokeDark,
            Math.max(0, 1 - eased)
          );
        } else if (llState.outcome !== 'crashed') {
          const fadeOut = Math.max(0, 1 - eased);
          if (fadeOut > 0.01) {
            const sx = shipSnap.x * width;
            const sy = shipSnap.y * height;
            const len = height * 0.038 * (0.4 + 0.6 * fadeOut);
            const cos = Math.cos(shipSnap.angle || 0);
            const sin = Math.sin(shipSnap.angle || 0);
            const toWorld = (lx, ly) => [sx + lx * cos - ly * sin, sy + lx * sin + ly * cos];
            ctx.save();
            ctx.globalAlpha = fadeOut;
            drawPolygon(
              ctx,
              [
                toWorld(len, 0),
                toWorld(-len * 0.85, -len * 0.62),
                toWorld(-len * 0.42, 0),
                toWorld(-len * 0.85, len * 0.62)
              ],
              COLORS.playerLime,
              COLORS.strokeDark,
              1
            );
            ctx.restore();
          }
        }

        // 5. Gently fade in Missile Command crosshair
        if (eased > 0.05) {
          ctx.save();
          ctx.globalAlpha = eased;
          mc.drawCrosshair(ctx, 0.245 * width, 0.41 * height, height, 0);
          ctx.restore();
        }
      };

      return { handoff, render };
    }
  };

  // =========================================================================
  // 6a. Missile Command -> Street Fighter (1.0s)
  // - Zoom into one remaining city so it morphs into Street Fighter's close-up buildings & ground
  // - Fade out the bases, crosshairs, and any remaining missiles in the air
  // =========================================================================
  transitions['missile-command->street-fighter'] = {
    duration: DEFAULT_TRANSITION_DURATION_SEC,

    prepare() {
      const mc = slides.missileCommand;
      const sf = slides.streetFighter;
      const mcState = window.missileCommandState || mc.createInitialMissileCommandState();

      // Pick a remaining city (preferring one nearest screen center)
      const aliveCities = mcState.cities.filter((c) => c.alive);
      let chosenCity = aliveCities[0] || mcState.cities[2];
      let bestDist = Infinity;
      for (let i = 0; i < aliveCities.length; i++) {
        const d = Math.abs(aliveCities[i].x - 0.5);
        if (d < bestDist) {
          bestDist = d;
          chosenCity = aliveCities[i];
        }
      }

      const otherCities = mcState.cities.filter((c) => c.alive && c !== chosenCity).map((c) => ({ ...c }));
      const basesSnap = mcState.bases.map((b) => ({ ...b }));
      const enemySnap = (mcState.enemyMissiles || []).map((m) => ({ ...m }));
      const counterSnap = (mcState.counterMissiles || []).map((cm) => ({ ...cm }));
      const crosshairSnap = { x: mcState.crosshairX, y: mcState.crosshairY };
      const bonusSnap = mcState.bonusShipMissile && mcState.bonusShipMissile.active ? { ...mcState.bonusShipMissile } : null;

      const cityLeft = chosenCity.x - chosenCity.w / 2;
      const cityBottom = mc.GROUND_Y;
      const startRects = [
        { x: cityLeft + 0.03 * chosenCity.w, y: cityBottom - 0.59 * chosenCity.h, w: 0.29 * chosenCity.w, h: 0.59 * chosenCity.h },
        { x: cityLeft + 0.355 * chosenCity.w, y: cityBottom - 0.96 * chosenCity.h, w: 0.29 * chosenCity.w, h: 0.96 * chosenCity.h }
      ];
      const sfPreview = sf.createInitialStreetFighterState();
      const handoff = { fresh: true };

      const render = (ctx, width, height, progress, eased) => {
        ctx.fillStyle = COLORS.bgMain;
        ctx.fillRect(0, 0, width, height);

        const fadeOut = Math.max(0, 1 - eased);
        const pivotX = chosenCity.x * width;
        const pivotY = mc.GROUND_Y * height;
        const zoomScale = 1 + eased * 6.5;

        // 1. Fade out Missile Command bases, other cities, crosshairs, and in-air missiles while zooming in
        if (fadeOut > 0.01) {
          ctx.save();
          ctx.globalAlpha = fadeOut;
          ctx.translate(pivotX, pivotY);
          ctx.scale(zoomScale, zoomScale);
          ctx.translate(-pivotX, -pivotY);

          for (let i = 0; i < enemySnap.length; i++) {
            const m = enemySnap[i];
            ctx.strokeStyle = COLORS.blueDark;
            ctx.lineWidth = Math.max(2, width * 0.0022);
            ctx.beginPath();
            ctx.moveTo(m.startX * width, m.startY * height);
            ctx.lineTo(m.x * width, m.y * height);
            ctx.stroke();
          }
          for (let i = 0; i < counterSnap.length; i++) {
            const cm = counterSnap[i];
            ctx.strokeStyle = COLORS.playerLime;
            ctx.lineWidth = Math.max(1.8, width * 0.0018);
            ctx.beginPath();
            ctx.moveTo(cm.startX * width, cm.startY * height);
            ctx.lineTo(cm.x * width, cm.y * height);
            ctx.stroke();
          }
          for (let i = 0; i < otherCities.length; i++) {
            const c = otherCities[i];
            mc.drawCityCluster(ctx, c.x * width, mc.GROUND_Y * height, c.w * width, c.h * height);
          }
          mc.drawBasesAndTerrain(ctx, width, height, basesSnap, 1);
          if (bonusSnap) {
            mc.drawRocketChevron(ctx, bonusSnap.x * width, bonusSnap.y * height, width * 0.015, height * 0.036);
          }
          mc.drawCrosshair(ctx, crosshairSnap.x * width, crosshairSnap.y * height, height, 0);
          ctx.restore();
        }

        // 2. Zoom chosen city's buildings smoothly into Street Fighter's close-up blue & mauve buildings
        for (let bi = 0; bi < sf.SF_BUILDINGS.length; bi++) {
          const r0 = startRects[bi];
          const r1 = sf.SF_BUILDINGS[bi];
          const bx = lerp(r0.x, r1.x, eased) * width;
          const by = lerp(r0.y, r1.y, eased) * height;
          const bw = lerp(r0.w, r1.w, eased) * width;
          const bh = lerp(r0.h, r1.h, eased) * height;

          drawPolygon(ctx, [[bx, by], [bx + bw, by], [bx + bw, by + bh], [bx, by + bh]], r1.color, COLORS.strokeDark, 1.2);

          // Dark windows scale up smoothly with the zooming buildings
          const winW = bw * (0.084 / 0.484);
          const winH = bh * (0.140 / r1.h);
          const padX = bw * (0.029 / 0.484);
          const stepX = bw * (0.1125 / 0.484);
          const stepY = bh * (0.2255 / r1.h);
          const startY = by + bh - bh * (0.188 / r1.h) - winH;
          for (let r = 0; r < r1.floors; r++) {
            const wy = startY - r * stepY;
            if (wy + winH < 0 || wy > height) continue;
            for (let c = 0; c < r1.cols; c++) {
              const wx = bx + padX + c * stepX;
              if (wx > width + 20 || wx + winW < -20) continue;
              drawPolygon(ctx, [[wx, wy], [wx + winW, wy], [wx + winW, wy + winH], [wx, wy + winH]], COLORS.bgMain, COLORS.strokeDark, Math.max(0.4, eased));
            }
          }
        }

        // 3. Morph city red base strip into Street Fighter's red street ground (#CC0000)
        const gx = lerp(cityLeft, 0, eased) * width;
        const gw = lerp(chosenCity.w, 1, eased) * width;
        const gy = lerp(mc.GROUND_Y, sf.GROUND_Y, eased) * height;
        const gh = lerp(0.052, 1 - sf.GROUND_Y, eased) * height;
        drawPolygon(ctx, [[gx, gy], [gx + gw, gy], [gx + gw, gy + gh], [gx, gy + gh]], COLORS.redBase, COLORS.strokeDark, 1.2);

        // 4. Gently fade in Street Fighter banner and two fighters
        if (eased > 0.35) {
          const charAlpha = clamp((eased - 0.35) / 0.65, 0, 1);
          ctx.save();
          ctx.globalAlpha = charAlpha;
          sf.drawStreetFighterBanner(ctx, width, height, 0);
          sf.drawFighter(ctx, sfPreview.enemy, width, height);
          sf.drawFighter(ctx, sfPreview.player, width, height);
          ctx.restore();
        }
      };

      return { handoff, render };
    }
  };

  // =========================================================================
  // 6b. Street Fighter -> Rampage (2.0s, sequential 3-step transition)
  // Step 1 (0.00..0.28): Entire screen shakes like an earthquake
  // Step 2 (0.28..0.58): All characters stop fighting and look to the upper left,
  //                      as the city continues to shake
  // Step 3 (0.58..1.00): Camera zooms out to Rampage building scale & position;
  //                      fighting characters fade out
  // =========================================================================
  transitions['street-fighter->rampage'] = {
    duration: 2.0,

    prepare() {
      const sf = slides.streetFighter;
      const rp = slides.rampage;
      const sfState = window.streetFighterState || sf.createInitialStreetFighterState();
      const playerSnap = { ...sfState.player, y: sf.GROUND_Y, action: 'idle', hitFlashTimer: 0 };
      const enemySnap = { ...sfState.enemy, y: sf.GROUND_Y, action: 'idle', hitFlashTimer: 0 };
      const rampageBldgs = rp.createCityBuildings();

      // Street Fighter close-up building rects (plus 3rd off-screen pink building to zoom in cleanly)
      const sfRects = [
        { x: sf.SF_BUILDINGS[0].x, y: sf.SF_BUILDINGS[0].y, w: sf.SF_BUILDINGS[0].w, h: sf.SF_BUILDINGS[0].h },
        { x: sf.SF_BUILDINGS[1].x, y: sf.SF_BUILDINGS[1].y, w: sf.SF_BUILDINGS[1].w, h: sf.SF_BUILDINGS[1].h },
        { x: 1.48, y: -0.833, w: 0.484, h: 1.710 }
      ];

      const handoff = {
        helicopterX: 0.21,
        helicopterY: 0.17,
        freshCity: true
      };

      const render = (ctx, width, height, progress) => {
        ctx.fillStyle = COLORS.bgMain;
        ctx.fillRect(0, 0, width, height);

        // Sequential timing over 2.0s:
        // Phase 1 (0.00..0.28): Earthquake shake
        // Phase 2 (0.28..0.58): Characters stop fighting & look up-left while city continues shaking!
        // Phase 3 (0.58..1.00): Zoom out buildings to Rampage scale & fade out fighters
        let shakeAmt = 0;
        if (progress < 0.58) {
          shakeAmt = progress < 0.08 ? progress / 0.08 : 1.0;
        } else if (progress < 0.72) {
          shakeAmt = 1.0 - (progress - 0.58) / 0.14;
        }
        const shakeX = shakeAmt > 0 ? Math.sin(progress * 260) * width * 0.011 * shakeAmt : 0;
        const shakeY = shakeAmt > 0 ? Math.cos(progress * 320) * height * 0.013 * shakeAmt : 0;

        const lookUpLeft = progress >= 0.28;
        const zoomRaw = clamp((progress - 0.58) / 0.42, 0, 1);
        const zoomT = zoomRaw < 0.5 ? 2 * zoomRaw * zoomRaw : 1 - Math.pow(-2 * zoomRaw + 2, 2) / 2;
        const fighterAlpha = clamp(1 - zoomRaw * 1.35, 0, 1);
        const bannerAlpha = clamp(1 - clamp((progress - 0.28) / 0.22, 0, 1), 0, 1);

        ctx.save();
        ctx.translate(shakeX, shakeY);

        // 1. Buildings: close-up Street Fighter scale -> Rampage 3-skyscraper scale & positions
        for (let bi = 0; bi < rampageBldgs.length; bi++) {
          const r0 = sfRects[bi];
          const r1 = rampageBldgs[bi];
          const bx = lerp(r0.x, r1.x, zoomT) * width;
          const by = lerp(r0.y, r1.y, zoomT) * height;
          const bw = lerp(r0.w, r1.w, zoomT) * width;
          const bh = lerp(r0.h, r1.h, zoomT) * height;

          drawPolygon(ctx, [[bx, by], [bx + bw, by], [bx + bw, by + bh], [bx, by + bh]], r1.color, COLORS.strokeDark, 1.1);

          // Blend windows seamlessly from Street Fighter dark close-up windows to Rampage grey windows
          const padX = bw * 0.065;
          const stepX = (bw - padX * 2) / r1.cols;
          const topPad = lerp(bh * 0.06, height * 0.02, zoomT);
          const stepY = (bh - topPad - lerp(bh * 0.12, height * 0.015, zoomT)) / r1.floors;
          const winW = stepX * 0.72;
          const winH = stepY * 0.62;
          const winCol = zoomT < 0.45 ? COLORS.bgMain : COLORS.lightGrey;
          for (let r = 0; r < r1.floors; r++) {
            for (let c = 0; c < r1.cols; c++) {
              const wx = bx + padX + c * stepX + (stepX - winW) / 2;
              const wy = by + topPad + r * stepY + (stepY - winH) / 2;
              if (wy + winH < -10 || wy > height + 10 || wx + winW < -10 || wx > width + 10) continue;
              drawPolygon(ctx, [[wx, wy], [wx + winW, wy], [wx + winW, wy + winH], [wx, wy + winH]], winCol, COLORS.strokeDark, 0.9);
            }
          }
        }

        // 2. Red street ground zooms out cleanly from y=0.877 to Rampage's y=0.930
        const gx = lerp(0, 0.014, zoomT) * width;
        const gw = lerp(1, 0.972, zoomT) * width;
        const gy = lerp(sf.GROUND_Y, rp.GROUND_Y, zoomT) * height;
        const gh = lerp(1 - sf.GROUND_Y, 0.044, zoomT) * height;
        drawPolygon(ctx, [[gx, gy], [gx + gw, gy], [gx + gw, gy + gh], [gx, gy + gh]], COLORS.redBase, COLORS.strokeDark, 1.1);

        // 3. Street Fighter banner fades away as earthquake finishes
        if (bannerAlpha > 0.01) {
          ctx.save();
          ctx.globalAlpha = bannerAlpha;
          sf.drawStreetFighterBanner(ctx, width, height, 0);
          ctx.restore();
        }

        // 4. Fighting characters stop, look up-left, then shrink & fade out during zoom-out
        if (fighterAlpha > 0.01) {
          ctx.save();
          ctx.globalAlpha = fighterAlpha;
          const fScale = lerp(1, 0.42, zoomT);
          const fY = lerp(sf.GROUND_Y, rp.GROUND_Y, zoomT) * height;
          for (const fg of [enemySnap, playerSnap]) {
            const fx = lerp(fg.x, 0.203 + (fg.x - 0.065) * (0.191 / 0.484), zoomT) * width;
            ctx.save();
            ctx.translate(fx, fY);
            ctx.scale(fScale, fScale);
            ctx.translate(-fg.x * width, -sf.GROUND_Y * height);
            sf.drawFighter(ctx, fg, width, height, { lookUpLeft });
            ctx.restore();
          }
          ctx.restore();
        }

        // 5. Reveal Rampage giant ape & helicopter as the camera finishes zooming out
        if (zoomRaw > 0.25) {
          const rpAlpha = clamp((zoomRaw - 0.25) / 0.75, 0, 1);
          ctx.save();
          ctx.globalAlpha = rpAlpha;
          rp.drawMonster(ctx, 0.18 * width, 0.72 * height, height * 0.25, 1, 0, 0, 0, 'climb', 0, 0, 1);
          const heliX = lerp(-0.08, 0.21, rpAlpha) * width;
          rp.drawHelicopter(ctx, heliX, 0.17 * height, height * 0.11, 1, progress * 24);
          ctx.restore();
        }

        ctx.restore();
      };

      return { handoff, render };
    }
  };

  // =========================================================================
  // 7. Rampage -> Tetris (0.5s)
  // - Zoom out each remaining building into a 2x2 or 2x3 Tetris block stack
  //   that pre-populates the Tetris well on the next slide
  // - Fade out people, monster, windows, and building damage
  // - If a helicopter is on screen, slide it off the screen to the right
  // =========================================================================
  transitions['rampage->tetris'] = {
    duration: DEFAULT_TRANSITION_DURATION_SEC,

    prepare() {
      const rp = slides.rampage;
      const tet = slides.tetris;
      const rpState = window.rampageState || {
        buildings: rp.createCityBuildings(),
        monster: { x: 0.18, y: 0.72, facing: 1, climbPhase: 0, punchTimer: 0, hitFlashTimer: 0 },
        helicopter: { active: true, x: 0.21, y: 0.17, vx: 0.13, rotorPhase: 0 },
        people: [],
        shots: [],
        debris: []
      };

      // Map each surviving Rampage building to a 2x2 (4-story) or 2x3 (7-story) Tetris block stack
      const stackSpecs = [
        { colStart: 1, cols: 2, rows: 2 }, // Left building (4 floors) -> 2x2 stack
        { colStart: 4, cols: 2, rows: 3 }, // Center building (7 floors) -> 2x3 stack
        { colStart: 7, cols: 2, rows: 3 }  // Right building (7 floors) -> 2x3 stack
      ];

      const prefilledBoard = tet.createEmptyBoard();
      const morphBuildings = [];
      for (let i = 0; i < rpState.buildings.length; i++) {
        const b = rpState.buildings[i];
        if (b.collapsed || b.collapsing) continue;
        const spec = stackSpecs[i] || { colStart: 1 + i * 3, cols: 2, rows: 2 };
        const rowStart = tet.ROWS - spec.rows;
        for (let r = rowStart; r < tet.ROWS; r++) {
          for (let c = spec.colStart; c < spec.colStart + spec.cols; c++) {
            prefilledBoard[r][c] = b.color;
          }
        }
        morphBuildings.push({
          x: b.x,
          y: b.y,
          w: b.w,
          h: b.h,
          baseH: b.baseH,
          floors: b.floors,
          cols: b.cols,
          color: b.color,
          windows: b.windows.map((w) => ({ ...w })),
          targetColStart: spec.colStart,
          targetRowStart: rowStart,
          targetCols: spec.cols,
          targetRows: spec.rows
        });
      }

      const monsterSnap = { ...rpState.monster };
      const heliSnap = rpState.helicopter ? { ...rpState.helicopter } : { active: false };
      const tankSnap = rpState.tank ? { ...rpState.tank } : { active: false };
      const peopleSnap = (rpState.people || []).map((p) => ({ ...p }));

      const handoff = { prefilledBoard };

      const render = (ctx, width, height, progress, eased) => {
        ctx.fillStyle = COLORS.bgMain;
        ctx.fillRect(0, 0, width, height);

        const fadeOut = Math.max(0, 1 - eased);
        const well = tet.getWellGeometry(width, height);

        // 1. Fade in Tetris divider, well grid, Next Piece label & preview, and starting active piece
        if (eased > 0.02) {
          ctx.save();
          ctx.globalAlpha = eased;

          ctx.strokeStyle = COLORS.accentTeal;
          ctx.lineWidth = 1.5;
          ctx.beginPath();
          ctx.moveTo(well.dividerX + 0.5, 0);
          ctx.lineTo(well.dividerX + 0.5, height);
          ctx.stroke();

          ctx.strokeStyle = 'rgba(0, 151, 167, 0.22)';
          ctx.lineWidth = 1;
          for (let c = 1; c < tet.COLS; c++) {
            const gx = well.wellX + c * well.cellSize + 0.5;
            ctx.beginPath();
            ctx.moveTo(gx, well.wellY);
            ctx.lineTo(gx, well.wellY + well.wellH);
            ctx.stroke();
          }
          for (let r = 1; r < tet.ROWS; r++) {
            const gy = well.wellY + r * well.cellSize + 0.5;
            ctx.beginPath();
            ctx.moveTo(well.wellX, gy);
            ctx.lineTo(well.wellX + well.wellW, gy);
            ctx.stroke();
          }
          ctx.strokeStyle = 'rgba(0, 151, 167, 0.6)';
          ctx.strokeRect(well.wellX + 0.5, well.wellY + 0.5, well.wellW - 1, well.wellH - 1);

          // Active starting O-piece at top of well
          const oShape = tet.TETROMINOES.O.shapes[0];
          for (let i = 0; i < oShape.length; i++) {
            const [cx, cy] = oShape[i];
            tet.drawCellPolygon(ctx, well.wellX + (4 + cx) * well.cellSize, well.wellY + cy * well.cellSize, well.cellSize, COLORS.playerLime);
          }

          // Right panel "Next piece:" and L preview
          const rightW = width - well.dividerX;
          ctx.font = `400 ${Math.round(Math.max(16, height * 0.044))}px 'Roboto Mono', monospace`;
          ctx.fillStyle = COLORS.blue2;
          ctx.textAlign = 'center';
          ctx.textBaseline = 'top';
          ctx.fillText('Next piece:', well.dividerX + rightW * 0.5, height * 0.018);

          const nextShape = tet.TETROMINOES.L.shapes[0];
          const previewCell = Math.max(well.cellSize, Math.floor(height * 0.056));
          const previewStartX = well.dividerX + rightW * 0.26;
          const previewStartY = height * 0.135;
          for (let i = 0; i < nextShape.length; i++) {
            const [cx, cy] = nextShape[i];
            tet.drawCellPolygon(ctx, previewStartX + cx * previewCell, previewStartY + cy * previewCell, previewCell, COLORS.blue2);
          }

          ctx.restore();
        }

        // 2. Fade out Rampage red street (#CC0000 matching Slide 10)
        if (fadeOut > 0.01) {
          ctx.save();
          ctx.globalAlpha = fadeOut;
          const gx = width * 0.014;
          const gw = width * 0.972;
          const gy = rp.GROUND_Y * height;
          const gh = height * 0.044;
          drawPolygon(ctx, [[gx, gy], [gx + gw, gy], [gx + gw, gy + gh], [gx, gy + gh]], COLORS.redBase, COLORS.strokeDark, 1);
          ctx.restore();
        }

        // 3. Zoom out each surviving Rampage building into its 2x2 or 2x3 Tetris block stack!
        for (let bi = 0; bi < morphBuildings.length; bi++) {
          const b = morphBuildings[bi];
          const tx = well.wellX + b.targetColStart * well.cellSize;
          const ty = well.wellY + b.targetRowStart * well.cellSize;
          const tw = b.targetCols * well.cellSize;
          const th = b.targetRows * well.cellSize;

          const bx = lerp(b.x * width, tx, eased);
          const by = lerp(b.y * height, ty, eased);
          const bw = lerp(b.w * width, tw, eased);
          const bh = lerp(b.h * height, th, eased);

          // Draw morphing building shell fading into individual Tetris cells
          if (fadeOut > 0.05) {
            ctx.save();
            ctx.globalAlpha = Math.min(1, fadeOut * 1.4);
            drawPolygon(ctx, [[bx, by], [bx + bw, by], [bx + bw, by + bh], [bx, by + bh]], b.color, COLORS.strokeDark, 1);

            // Fade out all windows, cracks, damage holes, and window people
            ctx.globalAlpha = fadeOut;
            const padX = bw * 0.065;
            const stepX = (bw - padX * 2) / b.cols;
            const stepY = ((bh * (b.baseH - 0.035)) / b.baseH) / b.floors;
            const winW = stepX * 0.72;
            const winH = stepY * 0.62;
            for (let wi = 0; wi < b.windows.length; wi++) {
              const win = b.windows[wi];
              const wx = bx + padX + win.col * stepX + (stepX - winW) / 2;
              const wy = by + bh * 0.03 + win.row * stepY + (stepY - winH) / 2;
              if (win.damage >= 2) {
                drawPolygon(ctx, [[wx, wy], [wx + winW, wy], [wx + winW, wy + winH], [wx, wy + winH]], COLORS.bgSidebar, COLORS.strokeDark, 0.8);
              } else {
                drawPolygon(ctx, [[wx, wy], [wx + winW, wy], [wx + winW, wy + winH], [wx, wy + winH]], COLORS.lightGrey, COLORS.strokeDark, 0.8);
              }
            }
            ctx.restore();
          }

          // Cross-fade in the crisp 2x2 or 2x3 Tetris block stack cells
          if (eased > 0.15) {
            const cellAlpha = clamp((eased - 0.15) / 0.85, 0, 1);
            const curCellW = bw / b.targetCols;
            const curCellH = bh / b.targetRows;
            ctx.save();
            ctx.globalAlpha = cellAlpha;
            for (let r = 0; r < b.targetRows; r++) {
              for (let c = 0; c < b.targetCols; c++) {
                const cx = bx + c * curCellW;
                const cy = by + r * curCellH;
                const padX = Math.max(1, curCellW * 0.055);
                const padY = Math.max(1, curCellH * 0.055);
                drawPolygon(
                  ctx,
                  [
                    [cx + padX, cy + padY],
                    [cx + curCellW - padX, cy + padY],
                    [cx + curCellW - padX, cy + curCellH - padY],
                    [cx + padX, cy + curCellH - padY]
                  ],
                  b.color,
                  COLORS.strokeDark,
                  1
                );
              }
            }
            ctx.restore();
          }
        }

        // 4. Fade out Rampage people, tank (if present), and giant yellow King Kong ape
        if (fadeOut > 0.01) {
          ctx.save();
          ctx.globalAlpha = fadeOut;
          for (let i = 0; i < peopleSnap.length; i++) {
            const p = peopleSnap[i];
            let py = rp.GROUND_Y * height;
            if (p.onRoofOf >= 0 && rpState.buildings[p.onRoofOf] && !rpState.buildings[p.onRoofOf].collapsed) {
              py = rpState.buildings[p.onRoofOf].y * height;
            }
            rp.drawPerson(ctx, p.x * width, py, height * 0.065, p.phase);
          }
          if (tankSnap.active && typeof rp.drawTank === 'function') {
            rp.drawTank(ctx, tankSnap.x * width, rp.GROUND_Y * height, height * 0.115, tankSnap.facing || -1, tankSnap.treadPhase || 0, 0, tankSnap.hp);
          }
          rp.drawMonster(
            ctx,
            monsterSnap.x * width,
            monsterSnap.y * height,
            height * 0.25,
            monsterSnap.facing,
            monsterSnap.climbPhase,
            monsterSnap.punchTimer,
            monsterSnap.hitFlashTimer,
            monsterSnap.stance || 'climb',
            monsterSnap.walkPhase || 0,
            monsterSnap.eatTimer || 0,
            monsterSnap.punchHand || 1
          );
          ctx.restore();
        }

        // 5. If helicopter is on screen, slide it off the screen to the right!
        if (heliSnap.active) {
          const hx = lerp(heliSnap.x, 1.16, eased) * width;
          const hy = heliSnap.y * height;
          rp.drawHelicopter(ctx, hx, hy, height * 0.11, 1, (heliSnap.rotorPhase || 0) + progress * 24);
        }
      };

      return { handoff, render };
    }
  };

  // =========================================================================
  // 8. Tetris -> Qix (0.5s)
  // - Shift Tetris well contents to far left edge at bottom of Qix play area
  //   and morph them into solid rectangle shapes that pre-populate Qix board
  // - Fade out the "Next piece:" display
  // =========================================================================
  transitions['tetris->qix'] = {
    duration: DEFAULT_TRANSITION_DURATION_SEC,

    prepare() {
      const tet = slides.tetris;
      const qix = slides.qix;
      const tetState = window.tetrisState || {
        board: tet.createEmptyBoard(),
        active: null,
        nextType: 'L'
      };

      const hexToRgb = (hex) => {
        const clean = (hex || '#3C78D8').replace('#', '');
        const num = parseInt(clean, 16);
        return [(num >> 16) & 255, (num >> 8) & 255, num & 255];
      };

      const mapTetrisColorToQixCode = (color) => {
        if (!color) return 2;
        const c = color.toUpperCase();
        if (c === '#A4C2F4' || c === '#C9DAF8' || c === '#9FC5E8' || c === '#F4CCCC') return 3; // #A4C2F4
        if (c === '#6D9EEB' || c === '#D5A6BD') return 4; // #3D85C6
        return 2; // #3C78D8
      };

      const prefilledCells = qix.createEmptyGrid();
      const blocks = [];
      for (let r = 0; r < tet.ROWS; r++) {
        for (let c = 0; c < tet.COLS; c++) {
          const col = tetState.board[r] && tetState.board[r][c];
          if (!col) continue;
          const qCode = mapTetrisColorToQixCode(col);
          const qx0 = 1 + c * 3;
          const qy0 = (qix.GH - 1) - (tet.ROWS - r) * 2;
          for (let dy = 0; dy < 2; dy++) {
            for (let dx = 0; dx < 3; dx++) {
              const gx = qx0 + dx;
              const gy = qy0 + dy;
              if (gx > 0 && gx < qix.GW - 1 && gy > 0 && gy < qix.GH - 1) {
                prefilledCells[gy * qix.GW + gx] = qCode;
              }
            }
          }
          blocks.push({
            r,
            c,
            qx0,
            qy0,
            startRgb: hexToRgb(col),
            endRgb: hexToRgb(qix.CLAIM_COLORS[qCode])
          });
        }
      }

      const activeSnap = tetState.active ? { ...tetState.active } : null;
      const nextTypeSnap = tetState.nextType || 'L';

      const handoff = { prefilledCells };

      const render = (ctx, width, height, progress, eased) => {
        ctx.fillStyle = COLORS.bgMain;
        ctx.fillRect(0, 0, width, height);

        const fadeOut = Math.max(0, 1 - eased);
        const well = tet.getWellGeometry(width, height);
        const bx = qix.BOX.x * width;
        const by = qix.BOX.y * height;
        const bw = qix.BOX.w * width;
        const bh = qix.BOX.h * height;
        const cw = bw / (qix.GW - 1);
        const ch = bh / (qix.GH - 1);

        // 1. Fade out Tetris vertical divider, well grid, active piece, and "Next piece:" display
        if (fadeOut > 0.01) {
          ctx.save();
          ctx.globalAlpha = fadeOut;

          ctx.strokeStyle = COLORS.accentTeal;
          ctx.lineWidth = 1.5;
          ctx.beginPath();
          ctx.moveTo(well.dividerX + 0.5, 0);
          ctx.lineTo(well.dividerX + 0.5, height);
          ctx.stroke();

          ctx.strokeStyle = 'rgba(0, 151, 167, 0.22)';
          ctx.lineWidth = 1;
          for (let c = 1; c < tet.COLS; c++) {
            const gx = well.wellX + c * well.cellSize + 0.5;
            ctx.beginPath();
            ctx.moveTo(gx, well.wellY);
            ctx.lineTo(gx, well.wellY + well.wellH);
            ctx.stroke();
          }
          for (let r = 1; r < tet.ROWS; r++) {
            const gy = well.wellY + r * well.cellSize + 0.5;
            ctx.beginPath();
            ctx.moveTo(well.wellX, gy);
            ctx.lineTo(well.wellX + well.wellW, gy);
            ctx.stroke();
          }
          ctx.strokeStyle = 'rgba(0, 151, 167, 0.6)';
          ctx.strokeRect(well.wellX + 0.5, well.wellY + 0.5, well.wellW - 1, well.wellH - 1);

          // Active falling piece (if any)
          if (activeSnap && tet.TETROMINOES[activeSnap.type]) {
            const shape = tet.TETROMINOES[activeSnap.type].shapes[activeSnap.rot % 4];
            for (let i = 0; i < shape.length; i++) {
              const ax = activeSnap.x + shape[i][0];
              const ay = activeSnap.y + shape[i][1];
              if (ay >= 0) {
                tet.drawCellPolygon(ctx, well.wellX + ax * well.cellSize, well.wellY + ay * well.cellSize, well.cellSize, COLORS.playerLime);
              }
            }
          }

          // Fade out "Next piece:" heading and preview piece
          const rightW = width - well.dividerX;
          ctx.font = `400 ${Math.round(Math.max(16, height * 0.044))}px 'Roboto Mono', monospace`;
          ctx.fillStyle = COLORS.blue2;
          ctx.textAlign = 'center';
          ctx.textBaseline = 'top';
          ctx.fillText('Next piece:', well.dividerX + rightW * 0.5, height * 0.018);

          const nextShape = tet.TETROMINOES[nextTypeSnap].shapes[0];
          const previewCell = Math.max(well.cellSize, Math.floor(height * 0.056));
          let minCx = 99, maxCx = -99, minCy = 99;
          for (let i = 0; i < nextShape.length; i++) {
            minCx = Math.min(minCx, nextShape[i][0]);
            maxCx = Math.max(maxCx, nextShape[i][0]);
            minCy = Math.min(minCy, nextShape[i][1]);
          }
          const previewW = (maxCx - minCx + 1) * previewCell;
          const previewStartX = well.dividerX + rightW * 0.26 - (previewW - previewCell * 2) * 0.25;
          const previewStartY = height * 0.135;
          for (let i = 0; i < nextShape.length; i++) {
            const [cx, cy] = nextShape[i];
            tet.drawCellPolygon(
              ctx,
              previewStartX + (cx - minCx) * previewCell,
              previewStartY + (cy - minCy) * previewCell,
              previewCell,
              COLORS.blue2
            );
          }

          ctx.restore();
        }

        // 2. Shift Tetris well blocks to far-left bottom of Qix play area & merge into solid rectangles
        for (let i = 0; i < blocks.length; i++) {
          const b = blocks[i];
          const sx = well.wellX + b.c * well.cellSize;
          const sy = well.wellY + b.r * well.cellSize;
          const sw = well.cellSize;
          const sh = well.cellSize;

          const tx = bx + (b.qx0 - 0.5) * cw;
          const ty = by + (b.qy0 - 0.5) * ch;
          const tw = 3 * cw + 0.6;
          const th = 2 * ch + 0.6;

          const pad = Math.max(0, (1 - eased) * Math.max(1, sw * 0.055));
          const x = lerp(sx, tx, eased) + pad;
          const y = lerp(sy, ty, eased) + pad;
          const w = lerp(sw, tw, eased) - pad * 2;
          const h = lerp(sh, th, eased) - pad * 2;

          const cr = Math.round(lerp(b.startRgb[0], b.endRgb[0], eased));
          const cg = Math.round(lerp(b.startRgb[1], b.endRgb[1], eased));
          const cb = Math.round(lerp(b.startRgb[2], b.endRgb[2], eased));
          ctx.fillStyle = `rgb(${cr}, ${cg}, ${cb})`;
          ctx.fillRect(x, y, w, h);

          if (fadeOut > 0.05) {
            ctx.save();
            ctx.globalAlpha = fadeOut;
            ctx.strokeStyle = COLORS.strokeDark;
            ctx.lineWidth = 1;
            ctx.strokeRect(x, y, w, h);
            ctx.restore();
          }
        }

        // 3. Fade in Qix bright green outer border, blue Qix stick, and top-center yellow player diamond
        if (eased > 0.02) {
          ctx.save();
          ctx.globalAlpha = eased;

          ctx.strokeStyle = COLORS.frogGreen;
          ctx.lineWidth = 2.2;
          ctx.strokeRect(bx, by, bw, bh);

          // Blue Qix initial stick in open right area
          ctx.strokeStyle = COLORS.frogBlue;
          ctx.lineWidth = 2.2;
          ctx.beginPath();
          ctx.moveTo(bx + qix.GW * 0.62 * cw, by + qix.GH * 0.28 * ch);
          ctx.lineTo(bx + qix.GW * 0.80 * cw, by + qix.GH * 0.48 * ch);
          ctx.stroke();

          // Yellow player diamond at top center of Qix board
          const px = bx + Math.floor(qix.GW / 2) * cw;
          const py = by;
          const dr = Math.max(10, height * 0.025);
          drawPolygon(
            ctx,
            [[px, py - dr], [px + dr, py], [px, py + dr], [px - dr, py]],
            COLORS.playerLime,
            COLORS.white,
            1.6
          );

          ctx.restore();
        }
      };

      return { handoff, render };
    }
  };

  // =========================================================================
  // 9. Qix -> Targ (1.0s)
  // - Add 9x5 green squares in reading order starting top-left to match Targ buildings
  // - Remove all Qix game objects except player, which morphs into the Targ Wummel
  // - Slide in all 10 red Targs from the top of the screen
  // =========================================================================
  transitions['qix->targ'] = {
    duration: DEFAULT_TRANSITION_DURATION_SEC,

    prepare() {
      const qix = slides.qix;
      const targ = slides.targ;
      const qState = window.qixState || {
        cells: qix.createEmptyGrid(),
        player: { x: Math.floor(qix.GW / 2), y: 0 },
        qix: { x1: qix.GW * 0.62, y1: qix.GH * 0.28, x2: qix.GW * 0.80, y2: qix.GH * 0.48, history: [] }
      };

      const cellsSnap = qState.cells.slice();
      const playerStartNx = qix.BOX.x + (qState.player.x / (qix.GW - 1)) * qix.BOX.w;
      const playerStartNy = qix.BOX.y + (qState.player.y / (qix.GH - 1)) * qix.BOX.h;
      const qixSnap = {
        x1: qState.qix.x1,
        y1: qState.qix.y1,
        x2: qState.qix.x2,
        y2: qState.qix.y2,
        history: (qState.qix.history || []).map((s) => s.slice())
      };

      const targetWummelNx = targ.roadX(5);
      const targetWummelNy = targ.roadY(targ.ROAD_ROWS - 1);
      const totalBuildings = targ.BUILDING_COLS * targ.BUILDING_ROWS;

      const handoff = { freshRound: true };

      const render = (ctx, width, height, progress, eased) => {
        ctx.fillStyle = COLORS.bgMain;
        ctx.fillRect(0, 0, width, height);

        // 1. Fade out all Qix game objects (claimed areas, outer green box, blue Qix lines)
        const qixAlpha = clamp(1 - progress / 0.48, 0, 1);
        if (qixAlpha > 0.01) {
          const bx = qix.BOX.x * width;
          const by = qix.BOX.y * height;
          const bw = qix.BOX.w * width;
          const bh = qix.BOX.h * height;
          const cw = bw / (qix.GW - 1);
          const ch = bh / (qix.GH - 1);

          ctx.save();
          ctx.globalAlpha = qixAlpha;

          // Claimed territory runs
          for (let y = 1; y < qix.GH - 1; y++) {
            let x = 1;
            while (x < qix.GW - 1) {
              const v = cellsSnap[y * qix.GW + x];
              if (v >= 2 && v <= 4) {
                let xEnd = x + 1;
                while (xEnd < qix.GW - 1 && cellsSnap[y * qix.GW + xEnd] === v) xEnd++;
                ctx.fillStyle = qix.CLAIM_COLORS[v];
                ctx.fillRect(bx + (x - 0.5) * cw, by + (y - 0.5) * ch, (xEnd - x) * cw + 0.6, ch + 0.6);
                x = xEnd;
              } else {
                x++;
              }
            }
          }

          // Green outer border box
          ctx.strokeStyle = COLORS.frogGreen;
          ctx.lineWidth = 2.2;
          ctx.strokeRect(bx, by, bw, bh);

          // Blue Qix lines
          ctx.strokeStyle = COLORS.frogBlue;
          ctx.lineWidth = 2.2;
          for (let i = 0; i < qixSnap.history.length; i++) {
            const seg = qixSnap.history[i];
            ctx.beginPath();
            ctx.moveTo(bx + seg[0] * cw, by + seg[1] * ch);
            ctx.lineTo(bx + seg[2] * cw, by + seg[3] * ch);
            ctx.stroke();
          }
          ctx.beginPath();
          ctx.moveTo(bx + qixSnap.x1 * cw, by + qixSnap.y1 * ch);
          ctx.lineTo(bx + qixSnap.x2 * cw, by + qixSnap.y2 * ch);
          ctx.stroke();

          ctx.restore();
        }

        // 2. Add 9x5 green Targ building squares in reading order starting in the top-left!
        const gridPhase = clamp(progress / 0.65, 0, 1);
        for (let br = 0; br < targ.BUILDING_ROWS; br++) {
          for (let bc = 0; bc < targ.BUILDING_COLS; bc++) {
            const orderIdx = br * targ.BUILDING_COLS + bc;
            const appearStart = (orderIdx / totalBuildings) * 0.85;
            const localT = clamp((gridPhase - appearStart) / 0.15, 0, 1);
            if (localT <= 0.01) continue;

            const rect = targ.getBuildingRect(bc, br);
            const cx = (rect.x + rect.w / 2) * width;
            const cy = (rect.y + rect.h / 2) * height;
            const hw = (rect.w * width * localT) / 2;
            const hh = (rect.h * height * localT) / 2;
            drawPolygon(
              ctx,
              [[cx - hw, cy - hh], [cx + hw, cy - hh], [cx + hw, cy + hh], [cx - hw, cy + hh]],
              COLORS.tempestWeb,
              COLORS.strokeDark,
              1
            );
          }
        }

        // 3. Slide all 10 red Targs smoothly down from the top of the screen!
        const targSlideT = clamp((progress - 0.50) / 0.50, 0, 1);
        if (targSlideT > 0.01) {
          const slideEased = 1 - Math.pow(1 - targSlideT, 3);
          const targSize = height * 0.068;
          const targetY = targ.roadY(0);
          for (let c = 0; c < targ.TOTAL_TARGS; c++) {
            const tx = targ.roadX(c) * width;
            const ty = lerp(-0.08, targetY, slideEased) * height;
            targ.drawTarg(ctx, tx, ty, targSize, Math.PI / 2);
          }
        }

        // 4. Morph Qix yellow diamond player into Targ yellow Wummel car while gliding to bottom road
        const morphT = clamp((progress - 0.12) / 0.78, 0, 1);
        const morphEased = morphT < 0.5 ? 2 * morphT * morphT : 1 - Math.pow(-2 * morphT + 2, 2) / 2;
        const px = lerp(playerStartNx, targetWummelNx, morphEased) * width;
        const py = lerp(playerStartNy, targetWummelNy, morphEased) * height;

        // Cross-morph from yellow diamond -> yellow Wummel with 4 black tires
        const diamondAlpha = clamp(1 - morphEased * 1.4, 0, 1);
        if (diamondAlpha > 0.01) {
          const dr = Math.max(10, height * 0.025) * (1 - morphEased * 0.3);
          ctx.save();
          ctx.globalAlpha = diamondAlpha;
          drawPolygon(
            ctx,
            [[px, py - dr], [px + dr, py], [px, py + dr], [px - dr, py]],
            COLORS.playerLime,
            COLORS.white,
            1.6
          );
          ctx.restore();
        }
        const wummelAlpha = clamp((morphEased - 0.15) / 0.75, 0, 1);
        if (wummelAlpha > 0.01) {
          ctx.save();
          ctx.globalAlpha = wummelAlpha;
          targ.drawWummel(ctx, px, py, height * 0.062 * (0.7 + 0.3 * wummelAlpha), Math.PI, 'slow', progress * 18);
          ctx.restore();
        }
      };

      return { handoff, render };
    }
  };

  // =========================================================================
  // 10. High Scores Initials Entry -> High Scores Keep Playing Menu (1.0s)
  // - Slide "Congratulations..." line up off the top of the screen
  // - Slide on-screen keyboard down off the bottom of the screen
  // - Glide high scores list to the left & slide menu choices in from the right
  // =========================================================================
  transitions['high-scores-entry->high-scores-menu'] = {
    duration: DEFAULT_TRANSITION_DURATION_SEC,

    prepare() {
      const hs = slides.highScoresEntry;
      const st = window.highScoresState || {
        initials: ['A', 'A', 'A'],
        keyRow: 2,
        keyCol: 9
      };
      const initialsSnap = st.initials.slice();
      const keyRowSnap = st.keyRow;
      const keyColSnap = st.keyCol;

      const render = (ctx, width, height, progress, eased) => {
        ctx.fillStyle = COLORS.bgMain;
        ctx.fillRect(0, 0, width, height);

        // 1. Slide "Congratulations..." up off top & bring "Want to keep playing?" down into place
        hs.drawBanner(ctx, width, height, 'Congratulations!  You earned a high score!', -eased * height * 0.25);
        hs.drawBanner(ctx, width, height, 'Want to keep playing?', -(1 - eased) * height * 0.25);

        // 2. Slide on-screen keyboard down off bottom of screen
        hs.drawKeyboard(ctx, width, height, keyRowSnap, keyColSnap, eased * height * 0.72);

        // 3. Keep high scores list anchored cleanly on the left (0.045) matching Slides 18 & 19
        hs.drawScoreList(ctx, width, height, initialsSnap, 0.045, -1, 0);

        // 4. Slide the 3 green menu choices (middle "More classics" highlighted) in from the right
        const menuOffsetX = (1 - eased) * width * 0.72;
        hs.drawMenuChoices(ctx, width, height, 1, menuOffsetX, false, 0);
      };

      return { handoff: null, render };
    }
  };

  // Helper: draw Pac-Man maze walls + pellets with arbitrary alpha (reused by targ->pacman and pacman->frogger)
  function drawPacmanMazePreview(ctx, width, height, pm, pellets, alpha) {
    if (alpha <= 0.01) return;
    const { cell, offsetX, offsetY } = pm.getMazeLayout(width, height);
    const wallColor = COLORS.wallGreen;

    ctx.save();
    ctx.globalAlpha = alpha;
    // Draw wall cells cleanly as connected green bars matching Pac-Man's style
    const barThickness = Math.max(3, cell * 0.24);
    ctx.strokeStyle = wallColor;
    ctx.lineWidth = barThickness;
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';

    for (let r = 0; r < pm.ROWS; r++) {
      for (let c = 0; c < pm.COLS; c++) {
        const ch = pm.MAZE_TEMPLATE[r][c];
        if (ch === 'G') {
          ctx.fillStyle = COLORS.lightGrey;
          ctx.fillRect(offsetX + c * cell, offsetY + r * cell + cell * 0.42, cell, Math.max(2, cell * 0.16));
          continue;
        }
        if (ch !== '#') continue;
        const cx = offsetX + (c + 0.5) * cell;
        const cy = offsetY + (r + 0.5) * cell;
        let conn = false;
        if (c + 1 < pm.COLS && pm.MAZE_TEMPLATE[r][c + 1] === '#') {
          ctx.beginPath(); ctx.moveTo(cx, cy); ctx.lineTo(cx + cell, cy); ctx.stroke();
          conn = true;
        }
        if (r + 1 < pm.ROWS && pm.MAZE_TEMPLATE[r + 1][c] === '#') {
          ctx.beginPath(); ctx.moveTo(cx, cy); ctx.lineTo(cx, cy + cell); ctx.stroke();
          conn = true;
        }
        if (!conn) {
          ctx.beginPath(); ctx.arc(cx, cy, barThickness / 2, 0, Math.PI * 2); ctx.fillStyle = wallColor; ctx.fill();
        }
      }
    }

    // White dots & blue power pellets
    const dotR = Math.max(3, cell * 0.16);
    const powerR = Math.max(6, cell * 0.34);
    for (let r = 0; r < pm.ROWS; r++) {
      for (let c = 0; c < pm.COLS; c++) {
        const item = pellets[r] && pellets[r][c];
        if (!item) continue;
        const cx = offsetX + (c + 0.5) * cell;
        const cy = offsetY + (r + 0.5) * cell;
        ctx.beginPath();
        ctx.arc(cx, cy, item === 2 ? powerR : dotR, 0, Math.PI * 2);
        ctx.fillStyle = item === 2 ? COLORS.blue3 : COLORS.white;
        ctx.fill();
      }
    }
    ctx.restore();
  }

  // Helper: draw Frogger map background (banks, river, median, grey highway) with alpha
  function drawFroggerMapPreview(ctx, width, height, fr, alpha) {
    if (alpha <= 0.01) return;
    const shared = window.ArcadeMashup.froggerShared;
    const bx = shared.BAND_LEFT * width;
    const bw = shared.BAND_W * width;
    const laneH = fr.LANE_H * height;

    ctx.save();
    ctx.globalAlpha = alpha;

    // Continuous river water (connecting cleanly from top bank down to middle grass median)
    fr.drawRiverWater(ctx, width, height, 0);

    // Middle grass median (row 3)
    const medY = (fr.ROW_CENTERS[3] - fr.LANE_H * 0.5) * height;
    drawPolygon(ctx, [[bx, medY], [bx + bw, medY], [bx + bw, medY + laneH], [bx, medY + laneH]], COLORS.tempestWeb, COLORS.strokeDark, 1);

    // 4-lane grey highway (rows 4-7)
    const roadTop = (fr.ROW_CENTERS[4] - fr.LANE_H * 0.5) * height;
    const roadBot = (fr.ROW_CENTERS[7] + fr.LANE_H * 0.5) * height;
    ctx.fillStyle = '#666666';
    ctx.fillRect(bx, roadTop, bw, roadBot - roadTop);

    ctx.strokeStyle = COLORS.cream;
    ctx.lineWidth = Math.max(1.5, height * 0.0025);
    ctx.setLineDash([width * 0.025, width * 0.025]);
    for (let r = 4; r <= 6; r++) {
      const ly = ((fr.ROW_CENTERS[r] + fr.ROW_CENTERS[r + 1]) / 2) * height;
      ctx.beginPath(); ctx.moveTo(bx, ly); ctx.lineTo(bx + bw, ly); ctx.stroke();
    }
    ctx.setLineDash([]);

    shared.drawTopLilyBar(ctx, width, height, [false, false, false, false, false], COLORS.playerLime, COLORS.tempestBlue);
    shared.drawBottomBank(ctx, width, height);
    ctx.restore();
  }

  // =========================================================================
  // 11a. Targ -> Rally-X (1.0s)
  // - Morph Targ building grid into Rally-X scrolling map & RADAR
  // - Morph Wummel into yellow Rally-X car keeping it as close as possible
  // - Morph the 3 remaining Targs into the 3 red Rally-X enemy cars
  // =========================================================================
  transitions['targ->rally-x'] = {
    duration: DEFAULT_TRANSITION_DURATION_SEC,

    prepare(fromEntry, toDef, size) {
      const targ = slides.targ;
      const rx = slides.rallyX;
      const tState = window.targState || {
        wummel: { col: 5, row: 5, dir: 'L', speedMode: 'slow', wheelPhase: 0 },
        targs: []
      };

      const W = size.width;
      const H = size.height;
      const wStartNx = targ.roadX(tState.wummel.col);
      const wStartNy = targ.roadY(tState.wummel.row);
      const dirMap = { U: 'up', D: 'down', L: 'left', R: 'right' };
      const wDirAngle = { U: -Math.PI / 2, D: Math.PI / 2, L: Math.PI, R: 0 }[tState.wummel.dir] || Math.PI;
      const rxDir = dirMap[tState.wummel.dir] || 'up';
      const rxDirAngle = rx.DIRS[rxDir].angle;

      // Choose nearest Rally-X road tile to Wummel's screen location in the initial viewport
      const previewState = rx.createInitialRallyState();
      const baseCam = rx.getCameraFor(previewState.player.x, previewState.player.y, W, H);
      const clampedNx = Math.min(rx.VIEW_FRAC - 0.04, Math.max(0.04, wStartNx));
      const pTile = rx.findNearestRoadTile(clampedNx, wStartNy, W, H, baseCam);
      const finalCam = rx.getCameraFor(pTile.x, pTile.y, W, H);

      // Pick up to 3 remaining alive Targs to morph into the 3 red Rally-X enemy cars
      const aliveTargs = (tState.targs || []).filter((t) => t.alive).slice(0, 3);
      while (aliveTargs.length < 3) {
        aliveTargs.push({ col: 2 + aliveTargs.length * 3, row: 1, dir: 'D' });
      }
      const enemyPairs = aliveTargs.map((t, i) => {
        const sx = targ.roadX(t.col);
        const sy = targ.roadY(t.row);
        const targetTile = rx.findNearestRoadTile(
          Math.min(rx.VIEW_FRAC - 0.04, Math.max(0.04, sx)),
          sy,
          W,
          H,
          finalCam,
          { x: pTile.x, y: pTile.y, minDist: 3.5 }
        );
        const eDir = dirMap[t.dir] || 'down';
        return {
          startNx: sx,
          startNy: sy,
          startAngle: { U: -Math.PI / 2, D: Math.PI / 2, L: Math.PI, R: 0 }[t.dir] || Math.PI / 2,
          tileX: targetTile.x,
          tileY: targetTile.y,
          dir: eDir,
          endAngle: rx.DIRS[eDir].angle
        };
      });

      previewState.player.x = pTile.x;
      previewState.player.y = pTile.y;
      previewState.player.dir = rxDir;
      previewState.enemies = enemyPairs.map((ep) => ({ x: ep.tileX, y: ep.tileY, dir: ep.dir }));

      const handoff = {
        playerX: pTile.x,
        playerY: pTile.y,
        playerDir: rxDir,
        enemies: enemyPairs.map((ep) => ({ x: ep.tileX, y: ep.tileY, dir: ep.dir }))
      };

      const render = (ctx, width, height, progress, eased) => {
        ctx.fillStyle = COLORS.bgMain;
        ctx.fillRect(0, 0, width, height);

        const fadeOut = Math.max(0, 1 - eased);
        const curCam = rx.getCameraFor(pTile.x, pTile.y, width, height);

        // 1. Fade/morph Targ's 9x5 green building grid into Rally-X rounded buildings & RADAR
        if (fadeOut > 0.01) {
          ctx.save();
          ctx.globalAlpha = fadeOut;
          const sc = 1 - eased * 0.2;
          for (let br = 0; br < targ.BUILDING_ROWS; br++) {
            for (let bc = 0; bc < targ.BUILDING_COLS; bc++) {
              const rect = targ.getBuildingRect(bc, br);
              const cx = (rect.x + rect.w / 2) * width;
              const cy = (rect.y + rect.h / 2) * height;
              const hw = (rect.w * width * sc) / 2;
              const hh = (rect.h * height * sc) / 2;
              drawPolygon(ctx, [[cx - hw, cy - hh], [cx + hw, cy - hh], [cx + hw, cy + hh], [cx - hw, cy + hh]], COLORS.tempestWeb, COLORS.strokeDark, 1);
            }
          }
          ctx.restore();
        }
        rx.drawRallyMapAndRadar(ctx, width, height, previewState, curCam, eased, progress * 3);

        // 2. Morph the 3 remaining red Targs into the 3 red Rally-X enemy cars!
        const targSize = height * 0.068;
        const carSize = curCam.tileSize * 0.84;
        for (let i = 0; i < enemyPairs.length; i++) {
          const ep = enemyPairs[i];
          const endPos = rx.worldToScreen(ep.tileX, ep.tileY, curCam, width, height);
          const gx = lerp(ep.startNx * width, endPos.x, eased);
          const gy = lerp(ep.startNy * height, endPos.y, eased);

          if (fadeOut > 0.01) {
            ctx.save();
            ctx.globalAlpha = fadeOut;
            targ.drawTarg(ctx, gx, gy, targSize * (1 - eased * 0.15), ep.startAngle);
            ctx.restore();
          }
          if (eased > 0.05) {
            ctx.save();
            ctx.globalAlpha = eased;
            rx.drawRallyCar(ctx, gx, gy, carSize * (0.75 + 0.25 * eased), ep.endAngle, COLORS.brightRed);
            ctx.restore();
          }
        }

        // 3. Morph yellow Wummel into yellow Rally-X car keeping it as close as possible!
        const pEnd = rx.worldToScreen(pTile.x, pTile.y, curCam, width, height);
        const px = lerp(wStartNx * width, pEnd.x, eased);
        const py = lerp(wStartNy * height, pEnd.y, eased);

        if (fadeOut > 0.01) {
          ctx.save();
          ctx.globalAlpha = fadeOut;
          targ.drawWummel(ctx, px, py, height * 0.062, wDirAngle, 'slow', progress * 14);
          ctx.restore();
        }
        if (eased > 0.05) {
          ctx.save();
          ctx.globalAlpha = eased;
          rx.drawRallyCar(ctx, px, py, carSize * (0.75 + 0.25 * eased), rxDirAngle, COLORS.playerLime);
          ctx.restore();
        }
      };

      return { handoff, render };
    }
  };

  // =========================================================================
  // 11b. Rally-X -> Pac-Man (1.0s)
  // - Morph Rally-X map & RADAR into Pac-Man maze
  // - Morph yellow Rally-X car into yellow Pac-Man keeping it as close as possible
  // - Morph the 3 red Rally-X enemy cars into the 3 Pac-Man ghosts
  // =========================================================================
  transitions['rally-x->pacman'] = {
    duration: DEFAULT_TRANSITION_DURATION_SEC,

    prepare(fromEntry, toDef, size) {
      const rx = slides.rallyX;
      const pm = slides.pacman;
      const rState = window.rallyXState || rx.createInitialRallyState();

      const W = size.width;
      const H = size.height;
      const layout = pm.getMazeLayout(W, H);
      const camSnap = rx.getCameraFor(rState.player.x, rState.player.y, W, H);
      const pScreen = rx.worldToScreen(rState.player.x, rState.player.y, camSnap, W, H);
      const pStartNx = clamp(pScreen.x / W, 0.04, rx.VIEW_FRAC - 0.04);
      const pStartNy = clamp(pScreen.y / H, 0.06, 0.94);
      const pStartAngle = rState.player.angle !== undefined ? rState.player.angle : -Math.PI / 2;
      const pmDir = pm.DIRS[rState.player.dir] ? rState.player.dir : 'left';

      // Snapshot Rally-X state for fading background map
      const rxSnap = {
        player: { ...rState.player },
        enemies: (rState.enemies || []).map((e) => ({ ...e })),
        flags: (rState.flags || []).map((f) => ({ ...f })),
        smokes: []
      };

      // Snap Pac-Man to nearest valid corridor tile to the Rally-X car's screen location
      const pmTile = pm.findNearestCorridorTile(pStartNx, pStartNy, W, H);

      // Morph the 3 red Rally-X enemy cars into the 3 Pac-Man ghosts
      const enemiesSrc = (rState.enemies || []).slice(0, 3);
      while (enemiesSrc.length < 3) {
        enemiesSrc.push({ x: 4 + enemiesSrc.length * 6, y: 2, angle: Math.PI / 2 });
      }
      const ghostColors = [COLORS.ghostRed, COLORS.ghostOrange, COLORS.ghostPurple];
      const ghostPairs = enemiesSrc.map((e, i) => {
        const eScr = rx.worldToScreen(e.x, e.y, camSnap, W, H);
        const sx = clamp(eScr.x / W, 0.04, rx.VIEW_FRAC - 0.04);
        const sy = clamp(eScr.y / H, 0.06, 0.94);
        const tile = pm.findNearestCorridorTile(sx, sy, W, H, { x: pmTile.x, y: pmTile.y, minDist: 3.5 });
        return {
          startNx: sx,
          startNy: sy,
          startAngle: e.angle !== undefined ? e.angle : Math.PI / 2,
          tileX: tile.x,
          tileY: tile.y,
          color: ghostColors[i]
        };
      });

      const pelletsPreview = pm.createPellets();
      const handoff = {
        pacmanX: pmTile.x,
        pacmanY: pmTile.y,
        pacmanDir: pmDir,
        ghosts: ghostPairs.map((g) => ({ x: g.tileX, y: g.tileY }))
      };

      const render = (ctx, width, height, progress, eased) => {
        ctx.fillStyle = COLORS.bgMain;
        ctx.fillRect(0, 0, width, height);

        const fadeOut = Math.max(0, 1 - eased);
        const curLayout = pm.getMazeLayout(width, height);
        const curCam = rx.getCameraFor(rxSnap.player.x, rxSnap.player.y, width, height);

        // 1. Cross-morph Rally-X buildings & RADAR into Pac-Man maze & pellets
        rx.drawRallyMapAndRadar(ctx, width, height, rxSnap, curCam, fadeOut, progress * 3);
        drawPacmanMazePreview(ctx, width, height, pm, pelletsPreview, eased);

        // 2. Morph the 3 red Rally-X enemy cars into the 3 Pac-Man ghosts!
        const ghostR = curLayout.cell * 0.44;
        const carSize = curCam.tileSize * 0.84;
        for (let i = 0; i < ghostPairs.length; i++) {
          const gp = ghostPairs[i];
          const endX = curLayout.offsetX + gp.tileX * curLayout.cell;
          const endY = curLayout.offsetY + gp.tileY * curLayout.cell;
          const gx = lerp(gp.startNx * width, endX, eased);
          const gy = lerp(gp.startNy * height, endY, eased);

          if (fadeOut > 0.01) {
            ctx.save();
            ctx.globalAlpha = fadeOut;
            rx.drawRallyCar(ctx, gx, gy, carSize * (1 - eased * 0.2), gp.startAngle, COLORS.brightRed);
            ctx.restore();
          }
          if (eased > 0.05) {
            ctx.save();
            ctx.globalAlpha = eased;
            pm.drawGhostPolygon(ctx, gx, gy, ghostR * (0.7 + 0.3 * eased), gp.color, 'left', progress * 12, false, false, false);
            ctx.restore();
          }
        }

        // 3. Morph yellow Rally-X player car into yellow Pac-Man keeping it as close as possible!
        const pEndX = curLayout.offsetX + pmTile.x * curLayout.cell;
        const pEndY = curLayout.offsetY + pmTile.y * curLayout.cell;
        const px = lerp(pStartNx * width, pEndX, eased);
        const py = lerp(pStartNy * height, pEndY, eased);

        if (fadeOut > 0.01) {
          ctx.save();
          ctx.globalAlpha = fadeOut;
          rx.drawRallyCar(ctx, px, py, carSize, pStartAngle, COLORS.playerLime);
          ctx.restore();
        }
        if (eased > 0.05) {
          ctx.save();
          ctx.globalAlpha = eased;
          pm.drawPacmanPolygon(ctx, px, py, curLayout.cell * 0.44, pm.DIRS[pmDir].angle, 0.22 * Math.PI);
          ctx.restore();
        }
      };

      return { handoff, render };
    }
  };

  // =========================================================================
  // 12. Pac-Man -> Frogger (1.0s)
  // - Morph Pac-Man board into Frogger map
  // - Morph Pac-Man into Frogger frog keeping it as close as possible to its location
  // - Morph Pac-Man ghosts into Frogger cars or logs
  // =========================================================================
  transitions['pacman->frogger'] = {
    duration: DEFAULT_TRANSITION_DURATION_SEC,

    prepare(fromEntry, toDef, size) {
      const pm = slides.pacman;
      const fr = slides.frogger;
      const shared = window.ArcadeMashup.froggerShared;
      const pmState = window.pacmanState || {
        pellets: pm.createPellets(),
        pacman: { x: 10.5, y: 11.5, dir: 'right', mouthPhase: 0.8 },
        ghosts: pm.createGhosts()
      };

      const W = size.width;
      const H = size.height;
      const layout = pm.getMazeLayout(W, H);
      const pelletsSnap = pmState.pellets.map((r) => r.slice());

      const pStartNx = (layout.offsetX + pmState.pacman.x * layout.cell) / W;
      const pStartNy = (layout.offsetY + pmState.pacman.y * layout.cell) / H;

      // Keep frog as close as possible to Pac-Man's horizontal location, placed in bottom safe grass row (row 8)
      const bestRow = 8;
      const frogTargetX = clamp(pStartNx, 0.06, 0.94);
      const frogTargetY = fr.ROW_CENTERS[bestRow];

      const carsPreview = fr.createRoadCars();
      const riverPreview = fr.createRiverItems();

      // Morph the 3 Pac-Man ghosts into 2 Frogger cars and 1 Frogger river log
      const ghostTargets = [
        { kind: 'car', item: carsPreview[0] },
        { kind: 'car', item: carsPreview[4] },
        { kind: 'log', item: riverPreview[1] }
      ];
      const ghostMorphs = (pmState.ghosts || []).slice(0, 3).map((g, i) => {
        const sx = (layout.offsetX + g.x * layout.cell) / W;
        const sy = (layout.offsetY + g.y * layout.cell) / H;
        const tgt = ghostTargets[i];
        return {
          startNx: sx,
          startNy: sy,
          color: g.color,
          dir: g.dir,
          kind: tgt.kind,
          targetX: tgt.item.x,
          targetY: fr.ROW_CENTERS[tgt.item.row],
          targetW: tgt.item.w,
          targetSpeed: tgt.item.speed,
          targetColor: tgt.item.color || COLORS.joustBrown
        };
      });

      const handoff = {
        frogX: frogTargetX,
        frogRow: bestRow,
        cars: carsPreview,
        riverItems: riverPreview
      };

      const render = (ctx, width, height, progress, eased) => {
        ctx.fillStyle = COLORS.bgMain;
        ctx.fillRect(0, 0, width, height);

        const fadeOut = Math.max(0, 1 - eased);
        const curLayout = pm.getMazeLayout(width, height);

        // 1. Cross-morph Pac-Man maze -> Frogger map
        drawPacmanMazePreview(ctx, width, height, pm, pelletsSnap, fadeOut);
        drawFroggerMapPreview(ctx, width, height, fr, eased);

        // Fade in Frogger river items & cars
        if (eased > 0.05) {
          ctx.save();
          ctx.globalAlpha = eased;
          const itemH = fr.LANE_H * height * 0.62;
          for (let i = 0; i < riverPreview.length; i++) {
            const it = riverPreview[i];
            const cx = it.x * width;
            const cy = fr.ROW_CENTERS[it.row] * height;
            const rw = it.w * width;
            if (it.type === 'log') {
              fr.drawLogCylinder(ctx, cx, cy, rw, itemH);
            } else {
              drawPolygon(ctx, [[cx - rw / 2, cy - itemH / 2], [cx + rw / 2, cy - itemH / 2], [cx + rw / 2, cy + itemH / 2], [cx - rw / 2, cy + itemH / 2]], COLORS.frogGreen, COLORS.strokeDark, 1);
            }
          }
          for (let i = 0; i < carsPreview.length; i++) {
            const c = carsPreview[i];
            fr.drawCarPolygon(ctx, c.x * width, fr.ROW_CENTERS[c.row] * height, c.w * width, fr.LANE_H * height * 0.78, c.speed >= 0 ? 1 : -1, c.color);
          }
          ctx.restore();
        }

        // 2. Morph the 3 Pac-Man ghosts into Frogger cars / logs!
        const ghostR = curLayout.cell * 0.44;
        for (let i = 0; i < ghostMorphs.length; i++) {
          const gm = ghostMorphs[i];
          const gx = lerp(gm.startNx, gm.targetX, eased) * width;
          const gy = lerp(gm.startNy, gm.targetY, eased) * height;
          if (fadeOut > 0.01) {
            ctx.save();
            ctx.globalAlpha = fadeOut;
            pm.drawGhostPolygon(ctx, gx, gy, ghostR, gm.color, gm.dir, progress * 12, false, false, false);
            ctx.restore();
          }
          if (eased > 0.05) {
            ctx.save();
            ctx.globalAlpha = eased;
            if (gm.kind === 'car') {
              fr.drawCarPolygon(ctx, gx, gy, gm.targetW * width, fr.LANE_H * height * 0.78, gm.targetSpeed >= 0 ? 1 : -1, gm.targetColor);
            } else {
              fr.drawLogCylinder(ctx, gx, gy, gm.targetW * width, fr.LANE_H * height * 0.62);
            }
            ctx.restore();
          }
        }

        // 3. Morph yellow Pac-Man into yellow Frogger frog keeping it as close as possible!
        const fx = lerp(pStartNx, frogTargetX, eased) * width;
        const fy = lerp(pStartNy, frogTargetY, eased) * height;
        if (fadeOut > 0.01) {
          ctx.save();
          ctx.globalAlpha = fadeOut;
          pm.drawPacmanPolygon(ctx, fx, fy, curLayout.cell * 0.44, pm.DIRS[pmState.pacman.dir].angle, 0.22 * Math.PI);
          ctx.restore();
        }
        if (eased > 0.05) {
          ctx.save();
          ctx.globalAlpha = eased;
          shared.drawFrog(ctx, fx, fy, fr.LANE_H * height * 0.78, COLORS.playerLime, 0, 0);
          ctx.restore();
        }
      };

      return { handoff, render };
    }
  };

  // =========================================================================
  // 13. Frogger -> Joust (1.0s)
  // - Morph frog into player's Joust knight, keeping it as close as possible
  // - Morph Frogger map into the Joust board
  // =========================================================================
  transitions['frogger->joust'] = {
    duration: DEFAULT_TRANSITION_DURATION_SEC,

    prepare() {
      const fr = slides.frogger;
      const js = slides.joust;
      const shared = window.ArcadeMashup.froggerShared;
      const frState = window.froggerState || {
        frog: { row: 0, x: 0.478, angle: 0 },
        occupied: [false, false, true, false, false],
        cars: fr.createRoadCars(),
        riverItems: fr.createRiverItems()
      };

      // Frog position (if center lily pad filled, frog sits right at center lily pad!)
      const frogStartX = frState.occupied && frState.occupied[2] ? shared.LILY_BAYS[2] : frState.frog.x;
      const frogStartY = frState.occupied && frState.occupied[2] ? fr.ROW_CENTERS[0] : fr.ROW_CENTERS[frState.frog.row];
      const targetPlayerX = clamp(frogStartX, 0.08, 0.92);
      const targetPlayerY = clamp(frogStartY, 0.14, 0.72);

      const carsSnap = (frState.cars || []).map((c) => ({ ...c }));
      const riverSnap = (frState.riverItems || []).map((r) => ({ ...r }));

      const handoff = {
        playerX: targetPlayerX,
        playerY: targetPlayerY
      };

      const render = (ctx, width, height, progress, eased) => {
        ctx.fillStyle = COLORS.bgMain;
        ctx.fillRect(0, 0, width, height);

        const fadeOut = Math.max(0, 1 - eased);

        // 1. Fade out Frogger map, cars, and river logs/turtles
        drawFroggerMapPreview(ctx, width, height, fr, fadeOut);
        if (fadeOut > 0.01) {
          ctx.save();
          ctx.globalAlpha = fadeOut;
          for (let i = 0; i < carsSnap.length; i++) {
            const c = carsSnap[i];
            fr.drawCarPolygon(ctx, c.x * width, fr.ROW_CENTERS[c.row] * height, c.w * width, fr.LANE_H * height * 0.78, c.speed >= 0 ? 1 : -1, c.color);
          }
          const itemH = fr.LANE_H * height * 0.62;
          for (let i = 0; i < riverSnap.length; i++) {
            const it = riverSnap[i];
            const cx = it.x * width;
            const cy = fr.ROW_CENTERS[it.row] * height;
            const rw = it.w * width;
            if (it.type === 'log') {
              fr.drawLogCylinder(ctx, cx, cy, rw, itemH);
            } else {
              drawPolygon(ctx, [[cx - rw / 2, cy - itemH / 2], [cx + rw / 2, cy - itemH / 2], [cx + rw / 2, cy + itemH / 2], [cx - rw / 2, cy + itemH / 2]], COLORS.frogGreen, COLORS.strokeDark, 1);
            }
          }
          ctx.restore();
        }

        // 2. Morph/fade in Joust platforms, lava floor, and initial 2 buzzard enemies
        if (eased > 0.01) {
          ctx.save();
          ctx.globalAlpha = eased;
          // Lava floor
          const ly = js.LAVA_Y * height;
          ctx.fillStyle = COLORS.redBase;
          ctx.fillRect(0, ly, width, height - ly);

          // 7 green trapezoid platforms
          for (let i = 0; i < js.PLATFORMS.length; i++) {
            js.drawPlatform(ctx, js.PLATFORMS[i], width, height);
          }

          // Fade in initial 2 enemy buzzard knights
          const riderSize = height * 0.085;
          js.drawRider(ctx, 0.18 * width, 0.37 * height, riderSize, 1, false, Math.sin(progress * 10) * 0.5 + 0.5, 0, false);
          js.drawRider(ctx, 0.75 * width, 0.19 * height, riderSize, 1, false, Math.cos(progress * 10) * 0.5 + 0.5, 0, false);
          ctx.restore();
        }

        // 3. Morph yellow frog into yellow Joust knight keeping it as close as possible!
        const px = lerp(frogStartX, targetPlayerX, eased) * width;
        const py = lerp(frogStartY, targetPlayerY, eased) * height;

        if (fadeOut > 0.01) {
          ctx.save();
          ctx.globalAlpha = fadeOut;
          shared.drawFrog(ctx, px, py, fr.LANE_H * height * 0.78, COLORS.playerLime, 0, 0);
          ctx.restore();
        }
        if (eased > 0.05) {
          ctx.save();
          ctx.globalAlpha = eased;
          js.drawRider(ctx, px, py, height * 0.085, 1, true, Math.sin(progress * 12) * 0.5 + 0.5, 0, false);
          ctx.restore();
        }
      };

      return { handoff, render };
    }
  };

  // =========================================================================
  // 14a. Joust -> Wizard of Wor (1.0s)
  // - Morph player's Joust knight into Wizard of Wor astronaut keeping position
  // - Fade out Joust board, fade in Wizard of Wor green maze, and morph
  //   remaining Joust enemy knights into Wizard of Wor blue Burwor monsters
  // =========================================================================
  transitions['joust->wizard-of-wor'] = {
    duration: DEFAULT_TRANSITION_DURATION_SEC,

    prepare() {
      const js = slides.joust;
      const wow = slides.wizardOfWor;
      const jState = window.joustState || {
        player: { x: 0.5, y: 0.48, facing: -1 },
        enemies: []
      };

      const pStartX = jState.player.x;
      const pStartY = jState.player.y;
      const pCell = wow.nearestOpenCell(pStartX, pStartY);
      const pTarget = wow.cellToNorm(pCell.col, pCell.row);
      const pFacing = jState.player.facing < 0 ? -1 : 1;

      // Morph remaining Joust enemy knights directly into Wizard of Wor blue Burwor monsters
      const enemiesSnap = (jState.enemies || []).map((e) => ({ ...e }));
      const usedCells = new Set([`${pCell.col},${pCell.row}`]);
      const morphedMonsters = enemiesSnap.map((e, idx) => {
        let cell = wow.nearestOpenCell(e.x, e.y);
        if (Math.hypot(cell.col - pCell.col, cell.row - pCell.row) < 1.8 || usedCells.has(`${cell.col},${cell.row}`)) {
          cell = { col: (pCell.col + 3 + idx * 2) % wow.COLS, row: (pCell.row + 2 + idx) % wow.ROWS };
        }
        usedCells.add(`${cell.col},${cell.row}`);
        const targetPos = wow.cellToNorm(cell.col, cell.row);
        return {
          startX: e.x,
          startY: e.y,
          facing: e.facing || 1,
          col: cell.col,
          row: cell.row,
          targetX: targetPos.x,
          targetY: targetPos.y,
          kind: 'burwor'
        };
      });

      const allyCol = (pCell.col === 1 && pCell.row === 4) ? 7 : 1;
      const allyTarget = wow.cellToNorm(allyCol, 4);
      const previewStars = wow.createInitialWizardOfWorState(pCell.col, pCell.row, pFacing).stars;

      const handoff = {
        playerX: pTarget.x,
        playerY: pTarget.y,
        facing: pFacing,
        enemies: morphedMonsters.map((m) => ({ col: m.col, row: m.row, kind: m.kind }))
      };

      const render = (ctx, width, height, progress, eased) => {
        ctx.fillStyle = COLORS.bgMain;
        ctx.fillRect(0, 0, width, height);

        const fadeOut = Math.max(0, 1 - eased);

        // 1. Fade out Joust platforms & lava floor
        if (fadeOut > 0.01) {
          ctx.save();
          ctx.globalAlpha = fadeOut;
          const ly = js.LAVA_Y * height;
          ctx.fillStyle = COLORS.redBase;
          ctx.fillRect(0, ly, width, height - ly);
          for (let i = 0; i < js.PLATFORMS.length; i++) {
            js.drawPlatform(ctx, js.PLATFORMS[i], width, height);
          }
          ctx.restore();
        }

        // 2. Fade in Wizard of Wor starry space background, green dungeon maze, and blue AI astronaut
        if (eased > 0.01) {
          wow.drawStarfield(ctx, width, height, previewStars, progress * 2, eased);
          wow.drawMaze(ctx, width, height, eased);
          ctx.save();
          ctx.globalAlpha = eased;
          wow.drawAstronaut(ctx, allyTarget.x * width, allyTarget.y * height, height * 0.138, 1, 0, 'right', 0, false, wow.BLUE_ASTRONAUT_PALETTE);
          ctx.restore();
        }

        // 3. Morph remaining Joust enemy knights into blue Burwor monsters
        const riderSize = height * 0.085;
        const monsterSize = height * 0.132;
        for (let i = 0; i < morphedMonsters.length; i++) {
          const m = morphedMonsters[i];
          const mx = lerp(m.startX, m.targetX, eased) * width;
          const my = lerp(m.startY, m.targetY, eased) * height;
          if (fadeOut > 0.01) {
            ctx.save();
            ctx.globalAlpha = fadeOut;
            js.drawRider(ctx, mx, my, riderSize, m.facing, false, Math.sin(progress * 12) * 0.5 + 0.5, 0, false);
            ctx.restore();
          }
          if (eased > 0.05) {
            ctx.save();
            ctx.globalAlpha = eased;
            wow.drawWorMonster(ctx, mx, my, monsterSize, COLORS.blue1, m.facing, progress * 8, 1);
            ctx.restore();
          }
        }

        // 4. Morph player's yellow Joust knight into yellow Wizard of Wor astronaut
        const px = lerp(pStartX, pTarget.x, eased) * width;
        const py = lerp(pStartY, pTarget.y, eased) * height;
        if (fadeOut > 0.01) {
          ctx.save();
          ctx.globalAlpha = fadeOut;
          js.drawRider(ctx, px, py, riderSize, pFacing, true, Math.sin(progress * 12) * 0.5 + 0.5, 0, false);
          ctx.restore();
        }
        if (eased > 0.05) {
          ctx.save();
          ctx.globalAlpha = eased;
          wow.drawAstronaut(ctx, px, py, height * 0.138, pFacing, progress * 10, pFacing < 0 ? 'left' : 'right');
          ctx.restore();
        }
      };

      return { handoff, render };
    }
  };

  // =========================================================================
  // 14b. Wizard of Wor -> Robotron: 2048 (1.0s)
  // - Morph player's astronaut into Robotron character keeping position
  // - Fade out Wizard of Wor dungeon maze & remaining enemies
  // =========================================================================
  transitions['wizard-of-wor->robotron'] = {
    duration: DEFAULT_TRANSITION_DURATION_SEC,

    prepare() {
      const wow = slides.wizardOfWor;
      const robShared = window.ArcadeMashup.robotronShared;
      const wState = window.wizardOfWorState || wow.createInitialWizardOfWorState();

      const pPos = wow.gridToNorm(wState.player.gx, wState.player.gy);
      const pStartX = pPos.x;
      const pStartY = pPos.y;
      const pFacing = wState.player.facing < 0 ? -1 : 1;
      const targetPlayerX = clamp(pStartX, 0.06, 0.94);
      const targetPlayerY = clamp(pStartY, 0.16, 0.90);

      const enemiesSnap = (wState.enemies || []).map((e) => {
        const ep = wow.gridToNorm(e.gx, e.gy);
        return { x: ep.x, y: ep.y, color: e.color, facing: e.facing, dir: e.dir, animPhase: e.animPhase, stealthAlpha: e.stealthAlpha };
      });
      const allySnap = wState.ally
        ? { ...wow.gridToNorm(wState.ally.gx, wState.ally.gy), facing: wState.ally.facing, dir: wState.ally.dir, walkPhase: wState.ally.walkPhase }
        : null;
      const starsSnap = wState.stars || [];

      const handoff = {
        playerX: targetPlayerX,
        playerY: targetPlayerY
      };

      const render = (ctx, width, height, progress, eased) => {
        ctx.fillStyle = COLORS.bgMain;
        ctx.fillRect(0, 0, width, height);

        const fadeOut = Math.max(0, 1 - eased);

        // 1. Fade out Wizard of Wor starry background, dungeon maze, blue ally, & remaining monsters
        if (fadeOut > 0.01) {
          wow.drawStarfield(ctx, width, height, starsSnap, (wState.starClock || 0) + progress, fadeOut);
          wow.drawMaze(ctx, width, height, fadeOut);
          ctx.save();
          ctx.globalAlpha = fadeOut;
          const monsterSize = height * 0.132;
          for (let i = 0; i < enemiesSnap.length; i++) {
            const en = enemiesSnap[i];
            wow.drawWorMonster(ctx, en.x * width, en.y * height, monsterSize, en.color, en.facing, en.animPhase, en.stealthAlpha, en.dir);
          }
          if (allySnap) {
            wow.drawAstronaut(ctx, allySnap.x * width, allySnap.y * height, height * 0.138, allySnap.facing, allySnap.walkPhase, allySnap.dir, 0, false, wow.BLUE_ASTRONAUT_PALETTE);
          }
          ctx.restore();
        }

        // 2. Fade in Robotron banner
        if (eased > 0.05) {
          ctx.save();
          ctx.globalAlpha = eased;
          robShared.drawRobotronBanner(ctx, width, height);
          ctx.restore();
        }

        // 3. Morph player's yellow astronaut into yellow Robotron character keeping position!
        const px = lerp(pStartX, targetPlayerX, eased) * width;
        const py = lerp(pStartY, targetPlayerY, eased) * height;
        if (fadeOut > 0.01) {
          ctx.save();
          ctx.globalAlpha = fadeOut;
          wow.drawAstronaut(ctx, px, py, height * 0.138, pFacing, progress * 10, pFacing < 0 ? 'left' : 'right');
          ctx.restore();
        }
        if (eased > 0.05) {
          ctx.save();
          ctx.globalAlpha = eased;
          robShared.drawRobotronHero(ctx, px, py, height * 0.128, progress * 12, pFacing);
          ctx.restore();
        }
      };

      return { handoff, render };
    }
  };

  // =========================================================================
  // 15. Robotron: 2048 -> Track and Field (110m hurdles) (1.0s)
  // Simultaneously:
  // - Morph Robotron yellow player into crouched yellow Track & Field hurdler
  // - Fade out all remaining Robotron enemies (Grunts, Electrodes, Humans, Lasers)
  // - Slide Robotron instructions ("Fire with: ASWD") up off top of screen while
  //   sliding Track & Field instructions down from the top
  // - Fade in the two Track & Field lanes (CPU + Player)
  // =========================================================================
  transitions['robotron->track-and-field'] = {
    duration: DEFAULT_TRANSITION_DURATION_SEC,

    prepare() {
      const rob = slides.robotron;
      const robShared = window.ArcadeMashup.robotronShared;
      const tf = slides.trackAndField;
      const rState = window.robotronState || {
        player: { x: 0.50, y: 0.48, facingX: 1, walkPhase: 0 },
        grunts: [],
        electrodes: [],
        humans: [],
        lasers: []
      };

      const pStartX = rState.player ? rState.player.x : 0.50;
      const pStartY = rState.player ? rState.player.y : 0.48;
      const pFacing = (rState.player && rState.player.facingX < 0) ? -1 : 1;

      const gruntsSnap = (rState.grunts || []).map((g) => ({ ...g }));
      const electrodesSnap = (rState.electrodes || []).map((e) => ({ ...e }));
      const humansSnap = (rState.humans || []).map((h) => ({ ...h }));
      const lasersSnap = (rState.lasers || []).map((l) => ({ ...l }));

      const tfPreview = tf.createInitialTrackState();
      const targetRunnerX = tf.RUNNER_SCREEN_X;
      const targetRunnerGroundY = tf.PLAYER_TRACK_Y + tf.TRACK_H * 0.68;
      const targetRunnerCenterY = targetRunnerGroundY - 0.055; // crouched torso center

      const handoff = { fromRobotron: true };

      const render = (ctx, width, height, progress, eased) => {
        ctx.fillStyle = COLORS.bgMain;
        ctx.fillRect(0, 0, width, height);

        const fadeOut = Math.max(0, 1 - eased);

        // 1. Fade in Track & Field CPU lane (with blue crouched CPU runner) & Player lane (without player yet)
        if (eased > 0.01) {
          ctx.save();
          ctx.globalAlpha = eased;
          tf.drawTrackLane(
            ctx,
            width,
            height,
            tf.CPU_TRACK_Y,
            'CPU',
            0,
            tfPreview.cpu.hurdles,
            COLORS.blue1,
            tfPreview.cpu,
            true
          );
          tf.drawTrackLane(
            ctx,
            width,
            height,
            tf.PLAYER_TRACK_Y,
            'Player',
            0,
            tfPreview.hurdles,
            COLORS.playerLime,
            tfPreview,
            false
          );
          ctx.restore();
        }

        // 2. Fade out all remaining Robotron enemies, electrodes, humans, and lasers
        if (fadeOut > 0.01) {
          ctx.save();
          ctx.globalAlpha = fadeOut;
          const elecR = height * 0.042;
          for (let i = 0; i < electrodesSnap.length; i++) {
            const e = electrodesSnap[i];
            rob.drawElectrode(ctx, e.x * width, e.y * height, elecR, e.phase);
          }
          const humanH = height * 0.095;
          for (let i = 0; i < humansSnap.length; i++) {
            const h = humansSnap[i];
            rob.drawFamilyHuman(ctx, h.x * width, h.y * height, humanH, h.phase);
          }
          const gruntH = height * 0.13;
          for (let i = 0; i < gruntsSnap.length; i++) {
            const g = gruntsSnap[i];
            rob.drawGrunt(ctx, g.x * width, g.y * height, gruntH, g.stepPhase);
          }
          robShared.drawRobotronLasers(ctx, lasersSnap, width, height);
          ctx.restore();
        }

        // 3. Slide Robotron instructions ("Fire with: ASWD") UP off the top of the screen
        if (fadeOut > 0.01) {
          ctx.save();
          ctx.translate(0, -eased * height * 0.24);
          robShared.drawRobotronBanner(ctx, width, height);
          ctx.restore();
        }

        // 4. Slide Track & Field instructions DOWN from above the top of the screen
        tf.drawTrackBanner(ctx, width, height, -(1 - eased) * height * 0.24);

        // 5. Morph yellow Robotron character into crouched yellow Track & Field hurdler at starting line
        const curX = lerp(pStartX, targetRunnerX, eased) * width;
        const curCenterY = lerp(pStartY, targetRunnerCenterY, eased) * height;
        const curGroundY = lerp(pStartY + 0.06, targetRunnerGroundY, eased) * height;
        if (fadeOut > 0.01) {
          ctx.save();
          ctx.globalAlpha = fadeOut;
          robShared.drawRobotronHero(ctx, curX, curCenterY, height * 0.128, progress * 10, pFacing);
          ctx.restore();
        }
        if (eased > 0.05) {
          ctx.save();
          ctx.globalAlpha = eased;
          tf.drawRunnerPolygon(ctx, curX, curGroundY, height * 0.235, 0.4, false, 0, COLORS.playerLime, 0);
          ctx.restore();
        }
      };

      return { handoff, render };
    }
  };

  // =========================================================================
  // Shared helper: Large waving American flag on a short pole passing left -> right
  // =========================================================================
  function drawAmericanFlagOnPole(ctx, poleX, flagTopY, flagW, flagH, wavePhase) {
    const segs = 16;
    const stripeH = flagH / 13;
    const cantonW = flagW * 0.40;
    const cantonH = stripeH * 7;
    const waveAt = (u) => Math.sin(u * Math.PI * 2.4 - wavePhase) * flagH * 0.032 * u;

    ctx.save();

    // 1. Short flag pole extending slightly above & below the flag with golden finial
    const poleW = Math.max(7, flagH * 0.032);
    const poleTop = flagTopY - flagH * 0.06;
    const poleBot = flagTopY + flagH + flagH * 0.24;
    drawPolygon(
      ctx,
      [
        [poleX - poleW / 2, poleTop],
        [poleX + poleW / 2, poleTop],
        [poleX + poleW / 2, poleBot],
        [poleX - poleW / 2, poleBot]
      ],
      '#D9D9D9',
      COLORS.strokeDark,
      1.2
    );
    ctx.beginPath();
    ctx.arc(poleX, poleTop - poleW * 0.55, poleW * 0.85, 0, Math.PI * 2);
    ctx.fillStyle = COLORS.qixGold;
    ctx.fill();
    ctx.strokeStyle = COLORS.strokeDark;
    ctx.lineWidth = 1;
    ctx.stroke();

    // 2. 13 alternating red & white wavy horizontal stripes
    const leftX = poleX + poleW * 0.45;
    for (let s = 0; s < 13; s++) {
      const y0 = flagTopY + s * stripeH;
      const y1 = y0 + stripeH + 0.5;
      ctx.beginPath();
      for (let i = 0; i <= segs; i++) {
        const u = i / segs;
        const px = leftX + u * flagW;
        const py = y0 + waveAt(u);
        if (i === 0) ctx.moveTo(px, py);
        else ctx.lineTo(px, py);
      }
      for (let i = segs; i >= 0; i--) {
        const u = i / segs;
        const px = leftX + u * flagW;
        const py = y1 + waveAt(u);
        ctx.lineTo(px, py);
      }
      ctx.closePath();
      ctx.fillStyle = s % 2 === 0 ? COLORS.redBase : COLORS.white;
      ctx.fill();
    }

    // 3. Navy blue canton covering upper-left 7 stripes
    const cSegs = 8;
    ctx.beginPath();
    for (let i = 0; i <= cSegs; i++) {
      const u = (i / cSegs) * 0.40;
      const px = leftX + u * flagW;
      const py = flagTopY + waveAt(u);
      if (i === 0) ctx.moveTo(px, py);
      else ctx.lineTo(px, py);
    }
    for (let i = cSegs; i >= 0; i--) {
      const u = (i / cSegs) * 0.40;
      const px = leftX + u * flagW;
      const py = flagTopY + cantonH + waveAt(u);
      ctx.lineTo(px, py);
    }
    ctx.closePath();
    ctx.fillStyle = '#0B2D71';
    ctx.fill();

    // 4. Crisp white 5-point star polygons inside the canton (5 rows x 6/5 staggered = classic starry canton)
    const starR = Math.max(3, cantonH * 0.062);
    const drawStar5 = (sx, sy, r) => {
      const pts = [];
      for (let k = 0; k < 10; k++) {
        const rad = k % 2 === 0 ? r : r * 0.42;
        const ang = -Math.PI / 2 + (k * Math.PI) / 5;
        pts.push([sx + Math.cos(ang) * rad, sy + Math.sin(ang) * rad]);
      }
      drawPolygon(ctx, pts, COLORS.white, null, 0);
    };
    const starRows = 5;
    for (let r = 0; r < starRows; r++) {
      const cols = r % 2 === 0 ? 6 : 5;
      const vFrac = (r + 0.75) / (starRows + 0.5);
      for (let c = 0; c < cols; c++) {
        const hFrac = r % 2 === 0 ? (c + 0.65) / 6.3 : (c + 1.15) / 6.3;
        const u = hFrac * 0.40;
        const sx = leftX + u * flagW;
        const sy = flagTopY + vFrac * cantonH + waveAt(u);
        drawStar5(sx, sy, starR);
      }
    }

    // Crisp outer flag outline
    ctx.beginPath();
    for (let i = 0; i <= segs; i++) {
      const u = i / segs;
      const px = leftX + u * flagW;
      const py = flagTopY + waveAt(u);
      if (i === 0) ctx.moveTo(px, py);
      else ctx.lineTo(px, py);
    }
    for (let i = segs; i >= 0; i--) {
      const u = i / segs;
      const px = leftX + u * flagW;
      const py = flagTopY + flagH + waveAt(u);
      ctx.lineTo(px, py);
    }
    ctx.closePath();
    ctx.strokeStyle = COLORS.strokeDark;
    ctx.lineWidth = 1.2;
    ctx.stroke();

    ctx.restore();
  }

  // =========================================================================
  // 17. Track and Field (110m hurdles) -> Track and Field (Long jump) (1.0s)
  // - A large American flag on a short pole passes over the screen from left to right
  // - All elements on the Hurdles slide fade out
  // =========================================================================
  transitions['track-and-field->track-and-field-long-jump'] = {
    duration: DEFAULT_TRANSITION_DURATION_SEC,

    prepare() {
      const tf = slides.trackAndField;
      const lj = slides.trackAndFieldLongJump;
      const src = window.trackAndFieldState || tf.createInitialTrackState();
      const snap = {
        distance: src.distance,
        standUp: src.standUp,
        jumpY: src.jumpY,
        stridePhase: src.stridePhase,
        stumbleTimer: src.stumbleTimer,
        cameraZoom: src.cameraZoom || 1,
        finishFlashTimer: 0,
        hurdles: (src.hurdles || []).map((h) => ({ ...h })),
        cpu: {
          ...src.cpu,
          hurdles: (src.cpu && src.cpu.hurdles ? src.cpu.hurdles : []).map((h) => ({ ...h }))
        }
      };
      const ljPreview = lj.createInitialLongJumpState();
      const handoff = { fresh: true };

      const render = (ctx, width, height, progress, eased) => {
        ctx.fillStyle = COLORS.bgMain;
        ctx.fillRect(0, 0, width, height);

        const fadeOut = Math.max(0, 1 - progress * 1.25);
        const fadeIn = clamp((progress - 0.35) / 0.65, 0, 1);

        // 1. Fade out all elements on the 110m Hurdles slide (preserving its 2x finish zoom)
        if (fadeOut > 0.01) {
          ctx.save();
          ctx.globalAlpha = fadeOut;
          tf.drawTrackScene(ctx, width, height, snap);
          ctx.restore();
        }

        // 2. Gently reveal the incoming Long Jump slide behind the passing flag
        if (fadeIn > 0.01) {
          lj.drawLongJumpScene(ctx, width, height, ljPreview, fadeIn);
        }

        // 3. Large American flag on a short pole passing left -> right over the screen
        const flagH = height * 0.60;
        const flagW = flagH * 1.58;
        const poleX = lerp(-flagW - width * 0.08, width * 1.08, eased);
        drawAmericanFlagOnPole(ctx, poleX, height * 0.14, flagW, flagH, progress * 10);
      };

      return { handoff, render };
    }
  };

  // =========================================================================
  // 18. Track and Field (Long jump) -> Elevator Action (1.0s, sequential 3-step transition)
  // Step 1 (0.00..0.34): All elements other than the player's character fade out
  // Step 2 (0.34..0.66): The player's character pulls out a handgun
  // Step 3 (0.66..1.00): The player's character morphs into the crouched Elevator Action spy
  //                      on the rooftop as the building & rooftop fade in
  // =========================================================================
  transitions['track-and-field-long-jump->elevator-action'] = {
    duration: DEFAULT_TRANSITION_DURATION_SEC,

    prepare() {
      const lj = slides.trackAndFieldLongJump;
      const ea = slides.elevatorAction;
      const src = window.trackAndFieldLongJumpState || lj.createInitialLongJumpState();
      const snap = {
        ...src,
        phase: 'landed',
        landCrouch: 1,
        chargingAngle: false,
        foulTimer: 0,
        cameraZoom: src.cameraZoom || 2.0,
        sandParticles: (src.sandParticles || []).map((p) => ({ ...p }))
      };
      const eaPreview = ea.createInitialElevatorState();
      const handoff = { fresh: true };

      const render = (ctx, width, height, progress) => {
        ctx.fillStyle = COLORS.bgMain;
        ctx.fillRect(0, 0, width, height);

        // Sequential phases:
        // 1 (0.00..0.34): Environment fades out, player's character remains fully visible
        // 2 (0.34..0.66): Player's character pulls out a handgun
        // 3 (0.66..1.00): Player's character morphs & glides into Elevator Action's crouched rooftop spy
        const envFade = 1 - clamp(progress / 0.34, 0, 1);
        const gunDrawFrac = clamp((progress - 0.34) / 0.32, 0, 1);
        const morphT = clamp((progress - 0.66) / 0.34, 0, 1);
        const morphEased = morphT < 0.5 ? 2 * morphT * morphT : 1 - Math.pow(-2 * morphT + 2, 2) / 2;

        // 1. Draw Elevator Action rooftop scene fading in during Step 3 (without player yet)
        if (morphEased > 0.01) {
          ea.drawElevatorActionScene(ctx, width, height, eaPreview, {
            hidePlayer: true,
            alpha: morphEased
          });
        }

        // 2. During Steps 1 & 2, render the Long Jump scene fading out everything except the player + drawing handgun!
        if (morphT <= 0.001) {
          lj.drawLongJumpScene(ctx, width, height, snap, 1, {
            envAlpha: envFade,
            playerAlpha: 1,
            gunDrawFrac
          });
        } else {
          // Step 3: Smoothly morph squatting athlete with handgun -> crouched Elevator Action spy on rooftop!
          const startZoom = snap.cameraZoom || 2.0;
          const startH = height * 0.255 * startZoom;
          const startX = width * 0.5;
          const startGroundY = height * 0.5 + startH * 0.45;

          const eaFloorH = height * ea.FLOOR_H_NORM;
          const endH = eaFloorH * 0.62;
          const endX = eaPreview.player.x * width;
          const endGroundY = ea.floorToScreenY(eaPreview.player.floor, eaPreview.camFloor, height);

          const curX = lerp(startX, endX, morphEased);
          const curGroundY = lerp(startGroundY, endGroundY, morphEased);
          const curH = lerp(startH, endH, morphEased);

          const athleteAlpha = Math.max(0, 1 - morphEased);
          if (athleteAlpha > 0.01) {
            ctx.save();
            ctx.globalAlpha = athleteAlpha;
            lj.drawSandSquatAthlete(ctx, curX, curGroundY, curH, COLORS.playerLime, 1, 1);
            ctx.restore();
          }
          if (morphEased > 0.01) {
            ctx.save();
            ctx.globalAlpha = morphEased;
            ea.drawSpyAgent(ctx, curX, curGroundY, curH, 1, COLORS.playerLime, 0, 1, false, 0);
            ctx.restore();
          }
        }
      };

      return { handoff, render };
    }
  };

  // =========================================================================
  // 19. Elevator Action -> Pre-race cutscene (1.0s, sequential 3-step transition)
  // Step 1 (0.00..0.42): Player walks to the parked yellow sports car on Floor 1 and jumps in
  // Step 2 (0.42..0.78): The yellow sports car drives off the screen to the right
  // Step 3 (0.78..1.00): All elements of Elevator Action fade out into the top-down Pre-race cutscene
  // =========================================================================
  transitions['elevator-action->pre-race-cutscene'] = {
    duration: DEFAULT_TRANSITION_DURATION_SEC,

    prepare() {
      const ea = slides.elevatorAction;
      const prc = slides.preRaceCutscene;
      const src = window.elevatorActionState || ea.createInitialElevatorState();

      // Snapshot the Floor 1 lobby state (yellow sports car is parked on the LEFT side of the elevator!)
      const startPlayerX = Math.max(ea.CAR_PARK_X + 0.14, Math.min(0.75, src.player ? src.player.x : 0.56));
      const snap = {
        ...src,
        camFloor: 2.05,
        missionIncompleteTimer: 0,
        player: {
          ...(src.player || {}),
          x: startPlayerX,
          floor: 1,
          facing: -1,
          crouchFrac: 0,
          jumpH: 0,
          walkPhase: 0,
          shootTimer: 0,
          inDoor: null,
          folderTimer: 0,
          invulnTimer: 0
        },
        elevators: (src.elevators || []).map((el) => ({ ...el })),
        doors: (src.doors || []).map((d) => ({ ...d, openTimer: 0 })),
        lamps: (src.lamps || []).map((lp) => ({ ...lp })),
        enemies: [],
        bullets: [],
        bursts: []
      };
      const handoff = {};

      const render = (ctx, width, height, progress) => {
        ctx.fillStyle = COLORS.bgMain;
        ctx.fillRect(0, 0, width, height);

        // Sequential timing:
        // Phase 1a (0.00..0.28): Player walks LEFT toward the parked yellow sports car on the left of the elevator
        // Phase 1b (0.28..0.42): Player leaps cleanly into the open sports car cockpit
        // Phase 2  (0.42..0.78): Yellow sports car accelerates and drives RIGHT off the right edge of screen
        // Phase 3  (0.78..1.00): All elements of Elevator Action fade out into Pre-race cutscene
        const walkT = clamp(progress / 0.28, 0, 1);
        const jumpT = clamp((progress - 0.28) / 0.14, 0, 1);
        const driveT = clamp((progress - 0.42) / 0.36, 0, 1);
        const fadeT = clamp((progress - 0.78) / 0.22, 0, 1);

        const inCar = progress >= 0.42;
        const approachX = ea.CAR_PARK_X + 0.095;
        if (!inCar) {
          if (progress < 0.28) {
            snap.player.x = lerp(startPlayerX, approachX, walkT);
            snap.player.facing = approachX >= startPlayerX ? 1 : -1;
            snap.player.jumpH = 0;
            snap.player.walkPhase = walkT * 12;
          } else {
            snap.player.x = lerp(approachX, ea.CAR_PARK_X - 0.015, jumpT);
            snap.player.facing = -1;
            snap.player.jumpH = Math.sin(jumpT * Math.PI) * 0.095;
          }
        }

        // Smooth acceleration off the right edge of the screen
        const driveEased = driveT * driveT;
        const carX = lerp(ea.CAR_PARK_X, 1.18, driveEased);
        const wheelSpin = driveEased * 26;
        const sceneAlpha = Math.max(0, 1 - fadeT);

        // Gently reveal Pre-race cutscene city street behind the final fade
        if (fadeT > 0.01 && prc && typeof prc.drawPreRaceCutscene === 'function') {
          ctx.save();
          ctx.globalAlpha = fadeT;
          prc.drawPreRaceCutscene(ctx, width, height, 0);
          ctx.restore();
        }

        if (sceneAlpha > 0.01) {
          ea.drawElevatorActionScene(ctx, width, height, snap, {
            carXOverride: carX,
            hidePlayer: inCar,
            carHasDriver: inCar,
            wheelSpin,
            alpha: sceneAlpha
          });

          // Exhaust smoke puffs trailing behind the sports car as it speeds off right!
          if (driveT > 0.02 && driveT < 0.95) {
            const f1Y = ea.floorToScreenY(1, snap.camFloor, height);
            ctx.save();
            ctx.globalAlpha = sceneAlpha * (1 - driveT) * 0.7;
            ctx.fillStyle = COLORS.lightGrey;
            for (let k = 0; k < 3; k++) {
              const px = (carX - 0.095 - k * 0.028) * width;
              const py = f1Y - height * (0.022 + k * 0.012);
              const pr = height * (0.010 + k * 0.006);
              ctx.beginPath();
              ctx.arc(px, py, pr, 0, Math.PI * 2);
              ctx.fill();
            }
            ctx.restore();
          }
        }
      };

      return { handoff, render };
    }
  };

  // =========================================================================
  // 19b. Pre-race cutscene -> Super Sprint (0.35s seamless grid handoff)
  // Cars are already parked on the exact Super Sprint starting grid; gently bring in the pre-race stoplight!
  // =========================================================================
  transitions['pre-race-cutscene->super-sprint'] = {
    duration: 0.35,

    prepare() {
      const ss = slides.superSprint;
      const trackNoLight = ss.createInitialSuperSprintState();
      trackNoLight.raceClock = 4.0;
      const trackWithLight = ss.createInitialSuperSprintState();
      trackWithLight.raceClock = 0.0;
      const handoff = {};

      const render = (ctx, width, height, progress, eased) => {
        ss.drawSuperSprintScene(ctx, width, height, trackNoLight, 1);
        if (eased > 0.01) {
          ss.drawSuperSprintScene(ctx, width, height, trackWithLight, eased);
        }
      };

      return { handoff, render };
    }
  };

  // Helper: Draw a large waving black-and-white checkered racing flag on a pole
  // dir = -1 when sweeping left (cloth trails to the right), +1 when sweeping right (cloth trails to the left)
  function drawWavingCheckeredFlag(ctx, poleX, topY, flagW, flagH, dir, wavePhase) {
    const cols = 8;
    const rows = 5;
    const trail = -dir; // Cloth trails opposite to sweep direction
    const poleTilt = dir * 0.14;

    ctx.save();
    ctx.translate(poleX, topY + flagH * 0.5);
    ctx.rotate(poleTilt);
    ctx.translate(-poleX, -(topY + flagH * 0.5));

    // Waving checkered cloth mesh (quads with traveling sinusoidal ripple)
    const pt = (cFrac, rFrac) => {
      const waveY = Math.sin(wavePhase - cFrac * 5.2 + rFrac * 0.8) * flagH * 0.095 * cFrac;
      const waveX = Math.cos(wavePhase - cFrac * 4.0) * flagW * 0.025 * cFrac;
      return [
        poleX + trail * (cFrac * flagW) + waveX,
        topY + rFrac * flagH + waveY
      ];
    };

    for (let r = 0; r < rows; r++) {
      for (let c = 0; c < cols; c++) {
        const c0 = c / cols;
        const c1 = (c + 1) / cols;
        const r0 = r / rows;
        const r1 = (r + 1) / rows;
        const p00 = pt(c0, r0);
        const p10 = pt(c1, r0);
        const p11 = pt(c1, r1);
        const p01 = pt(c0, r1);

        ctx.beginPath();
        ctx.moveTo(p00[0], p00[1]);
        ctx.lineTo(p10[0], p10[1]);
        ctx.lineTo(p11[0], p11[1]);
        ctx.lineTo(p01[0], p01[1]);
        ctx.closePath();
        ctx.fillStyle = (r + c) % 2 === 0 ? COLORS.white : '#000000';
        ctx.fill();
      }
    }

    // Crisp outer border around the checkered cloth
    ctx.beginPath();
    for (let c = 0; c <= cols; c++) {
      const p = pt(c / cols, 0);
      if (c === 0) ctx.moveTo(p[0], p[1]);
      else ctx.lineTo(p[0], p[1]);
    }
    for (let r = 1; r <= rows; r++) {
      const p = pt(1, r / rows);
      ctx.lineTo(p[0], p[1]);
    }
    for (let c = cols - 1; c >= 0; c--) {
      const p = pt(c / cols, 1);
      ctx.lineTo(p[0], p[1]);
    }
    ctx.closePath();
    ctx.strokeStyle = COLORS.strokeDark;
    ctx.lineWidth = 2;
    ctx.stroke();

    // Flagpole with gold finial
    const poleW = Math.max(6, flagH * 0.032);
    ctx.fillStyle = '#EEEEEE';
    ctx.strokeStyle = COLORS.strokeDark;
    ctx.lineWidth = 1.5;
    ctx.fillRect(poleX - poleW * 0.5, topY - flagH * 0.06, poleW, flagH * 1.48);
    ctx.strokeRect(poleX - poleW * 0.5, topY - flagH * 0.06, poleW, flagH * 1.48);

    ctx.beginPath();
    ctx.arc(poleX, topY - flagH * 0.08, poleW * 0.95, 0, Math.PI * 2);
    ctx.fillStyle = COLORS.playerYellow;
    ctx.fill();
    ctx.stroke();

    ctx.restore();
  }

  // =========================================================================
  // 20. Super Sprint -> High scores (1.5s, sequential 2-step transition)
  // Step 1 (0.00..0.72): Wave a checkered flag across the screen to the left,
  //                      then to the right, then back to the left
  // Step 2 (0.72..1.00): All elements of Super Sprint fade out into High scores
  // =========================================================================
  transitions['super-sprint->high-scores-entry'] = {
    duration: 1.5,

    prepare() {
      const ss = slides.superSprint;
      const hs = slides.highScoresEntry;
      const src = window.superSprintState || ss.createInitialSuperSprintState();

      // Snapshot finishing positions of all cars on the circuit (with stoplight hidden)
      const snap = {
        ...src,
        raceClock: Math.max(3.5, src.raceClock || 3.5),
        cars: (src.cars || []).map((c) => ({ ...c })),
        sparks: []
      };
      const handoff = {};

      const render = (ctx, width, height, progress) => {
        ctx.fillStyle = COLORS.bgMain;
        ctx.fillRect(0, 0, width, height);

        // Sequential phases:
        // Phase 1 (0.00..0.72): Checkered flag waves LEFT (0.00..0.24), RIGHT (0.24..0.48), LEFT (0.48..0.72)
        // Phase 2 (0.72..1.00): All elements of Super Sprint fade out cleanly into High scores
        const fadeT = clamp((progress - 0.72) / 0.28, 0, 1);
        const sceneAlpha = Math.max(0, 1 - fadeT);

        if (fadeT > 0.01) {
          ctx.save();
          ctx.globalAlpha = fadeT;
          hs.drawBanner(ctx, width, height, 'Congratulations!  You earned a high score!', 0);
          hs.drawScoreList(ctx, width, height, ['A', 'A', 'A'], 0.045, 0, 0);
          hs.drawKeyboard(ctx, width, height, 0, 0, 0);
          ctx.restore();
        }

        if (sceneAlpha > 0.01) {
          ss.drawSuperSprintScene(ctx, width, height, snap, sceneAlpha);
        }

        // Phase 1: Waving checkered flag passes across the screen left -> right -> left
        if (progress < 0.74) {
          const flagH = height * 0.50;
          const flagW = flagH * 1.48;
          const topY = height * 0.22;
          const easeIO = (t) => (t < 0.5 ? 2 * t * t : 1 - Math.pow(-2 * t + 2, 2) / 2);

          let poleX;
          let dir;
          if (progress < 0.24) {
            // Pass 1: Sweep to the LEFT
            const t = easeIO(clamp(progress / 0.24, 0, 1));
            poleX = lerp(width * 1.06, width * 0.06, t);
            dir = -1;
          } else if (progress < 0.48) {
            // Pass 2: Sweep to the RIGHT
            const t = easeIO(clamp((progress - 0.24) / 0.24, 0, 1));
            poleX = lerp(width * 0.06, width * 0.94, t);
            dir = 1;
          } else {
            // Pass 3: Sweep back to the LEFT off-screen
            const t = easeIO(clamp((progress - 0.48) / 0.24, 0, 1));
            poleX = lerp(width * 0.94, -flagW * 1.15, t);
            dir = -1;
          }

          drawWavingCheckeredFlag(ctx, poleX, topY, flagW, flagH, dir, progress * 26);
        }
      };

      return { handoff, render };
    }
  };
})();
