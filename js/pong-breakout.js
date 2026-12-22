(() => {
  'use strict';

  const {
    COLORS,
    DEFAULT_SLIDE_DURATION_SEC,
    DEFAULT_TRANSITION_DURATION_SEC,
    keys,
    justPressed,
    codeDown,
    sound,
    createHiDPICanvas,
    drawPolygon
  } = window.ArcadeMashup;

  // Center bricks arranged in 4 angled (-15 deg) conveyor columns matching Slide 48
  const BRICK_W_H = 0.032; // Brick thickness in height-normalized units
  const BRICK_H_H = 0.130; // Brick length in height-normalized units
  const BRICK_SPEED = 0.072; // Slow vertical conveyor movement along slanted axis
  const TILT_RAD = (15 * Math.PI) / 180; // -15 deg visual rotation (top leans left, bottom leans right)
  const COS_TILT = Math.cos(-TILT_RAD);
  const SIN_TILT = Math.sin(-TILT_RAD);
  const TAN_TILT = Math.tan(TILT_RAD);

  function createCenterBricks() {
    // 4 slanted columns matching Slide 48: alternating UP / DOWN / UP / DOWN across all 4 blue shades
    const cols = [
      { baseX: 0.365, color: COLORS.blue4, dir: -1, tOffset: 0.07 },
      { baseX: 0.438, color: COLORS.blue3, dir: 1,  tOffset: 0.09 },
      { baseX: 0.502, color: COLORS.blue2, dir: -1, tOffset: 0.02 },
      { baseX: 0.576, color: COLORS.blue1, dir: 1,  tOffset: 0.04 }
    ];
    const bricks = [];
    for (let c = 0; c < cols.length; c++) {
      for (let i = 0; i < 5; i++) {
        bricks.push({
          baseX: cols[c].baseX,
          t: (cols[c].tOffset + i * 0.20) % 1.0,
          color: cols[c].color,
          dir: cols[c].dir,
          alive: true
        });
      }
    }
    return bricks;
  }

  function createInitialPongBreakoutState() {
    return {
      paddleW: 0.0185,
      paddleH: 0.20,
      playerX: 0.033,
      playerY: 0.28,
      aiX: 0.948,
      aiY: 0.40,
      ballX: 0.71,
      ballY: 0.445,
      ballR: 0.015,
      ballSpeed: 0.56,
      ballVx: -0.52,
      ballVy: 0.18,
      serveTimer: 0.45,
      aiReactionOffset: 0,
      playerPulse: 0,
      aiPulse: 0,
      bricks: createCenterBricks(),
      shards: []
    };
  }

  // Return 1 or 2 brick center instances (in normalized coords) for clean wrapping across top/bottom edges
  function getBrickInstances(b, aspect) {
    const out = [];
    const ts = [b.t];
    if (b.t < 0.15) ts.push(b.t + 1.0);
    if (b.t > 0.85) ts.push(b.t - 1.0);
    for (let i = 0; i < ts.length; i++) {
      const cy = ts[i];
      const cx = b.baseX + ((cy - 0.5) * TAN_TILT) / aspect;
      out.push({ cx, cy });
    }
    return out;
  }

  function getOrientedBrickCorners(cxPx, cyPx, halfWPx, halfHPx) {
    const corners = [
      [-halfWPx, -halfHPx],
      [halfWPx, -halfHPx],
      [halfWPx, halfHPx],
      [-halfWPx, halfHPx]
    ];
    return corners.map(([lx, ly]) => [
      cxPx + lx * COS_TILT - ly * SIN_TILT,
      cyPx + lx * SIN_TILT + ly * COS_TILT
    ]);
  }

  window.ArcadeMashup.slides.pongBreakout = {
    id: 'pong-breakout',
    title: 'Pong & Breakout',
    duration: DEFAULT_SLIDE_DURATION_SEC,
    transition: 'slide-from-right',
    transitionDuration: DEFAULT_TRANSITION_DURATION_SEC,
    stateVarName: 'pongBreakoutState',

    mount(mainEl) {
      if (!window.pongBreakoutState) {
        window.pongBreakoutState = createInitialPongBreakoutState();
      }
      const state = window.pongBreakoutState;
      // Migrate older vertical bricks if needed
      if (state.bricks && state.bricks.length > 0 && state.bricks[0].baseX === undefined) {
        state.bricks = createCenterBricks();
      }
      const surface = createHiDPICanvas(mainEl);

      function spawnShards(cx, cy, color) {
        for (let i = 0; i < 4; i++) {
          const sx = i % 2 === 0 ? -1 : 1;
          const sy = i < 2 ? -1 : 1;
          state.shards.push({
            x: cx,
            y: cy,
            vx: sx * (0.09 + Math.random() * 0.1),
            vy: sy * (0.09 + Math.random() * 0.1),
            size: 0.016,
            life: 0.34,
            maxLife: 0.34,
            color
          });
        }
      }

      function resetBall(serveDirection) {
        state.ballX = serveDirection > 0 ? 0.22 : 0.78;
        state.ballY = 0.25 + Math.random() * 0.5;
        state.ballSpeed = 0.56;
        const angle = Math.random() * 0.5 - 0.25;
        state.ballVx = Math.cos(angle) * state.ballSpeed * serveDirection;
        state.ballVy = Math.sin(angle) * state.ballSpeed * 1.35;
        state.serveTimer = 0.45;
        state.aiReactionOffset = (Math.random() - 0.5) * 0.07;
      }

      function update(dt) {
        const { width, height } = surface.getSize();
        const aspect = width / height;

        state.playerPulse = Math.max(0, state.playerPulse - dt * 5);
        state.aiPulse = Math.max(0, state.aiPulse - dt * 5);

        // Move center bricks smoothly in opposite-direction wrapping loops along their angled columns
        for (let i = 0; i < state.bricks.length; i++) {
          const b = state.bricks[i];
          b.t = (b.t + b.dir * BRICK_SPEED * dt) % 1.0;
          if (b.t < 0) b.t += 1.0;
        }

        // Update shards
        for (let i = state.shards.length - 1; i >= 0; i--) {
          const s = state.shards[i];
          s.life -= dt;
          if (s.life <= 0) state.shards.splice(i, 1);
          else {
            s.x += s.vx * dt;
            s.y += s.vy * dt;
          }
        }

        // User controls yellow left paddle
        const playerSpeed = 0.82;
        if (keys.ArrowUp || codeDown.KeyW) state.playerY -= playerSpeed * dt;
        if (keys.ArrowDown || codeDown.KeyS) state.playerY += playerSpeed * dt;
        state.playerY = Math.max(0.015, Math.min(1 - state.paddleH - 0.015, state.playerY));

        // Computer controls blue right paddle
        const aiCenter = state.aiY + state.paddleH / 2;
        const targetY = state.ballVx > 0 ? state.ballY + state.aiReactionOffset : 0.5;
        const diff = targetY - aiCenter;
        if (Math.abs(diff) > 0.012) {
          state.aiY += Math.sign(diff) * Math.min(Math.abs(diff) * 6, 0.58) * dt;
        }
        state.aiY = Math.max(0.015, Math.min(1 - state.paddleH - 0.015, state.aiY));

        if (state.serveTimer > 0) {
          if (justPressed.Space) state.serveTimer = 0;
          else {
            state.serveTimer = Math.max(0, state.serveTimer - dt);
            return;
          }
        }

        const rY = state.ballR;
        const rX = state.ballR / aspect;
        const halfW = BRICK_W_H * 0.5;
        const halfH = BRICK_H_H * 0.5;
        const substeps = 2;
        const subDt = dt / substeps;

        for (let step = 0; step < substeps; step++) {
          state.ballX += state.ballVx * subDt;
          state.ballY += state.ballVy * subDt;

          // Top / bottom walls
          if (state.ballY - rY < 0) {
            state.ballY = rY;
            state.ballVy = Math.abs(state.ballVy);
            sound.beep(320, 0.04, 'square', 0.035);
          } else if (state.ballY + rY > 1) {
            state.ballY = 1 - rY;
            state.ballVy = -Math.abs(state.ballVy);
            sound.beep(320, 0.04, 'square', 0.035);
          }

          // Left yellow paddle bounce
          const pRight = state.playerX + state.paddleW;
          if (
            state.ballVx < 0 &&
            state.ballX - rX <= pRight &&
            state.ballX + rX >= state.playerX &&
            state.ballY + rY >= state.playerY &&
            state.ballY - rY <= state.playerY + state.paddleH
          ) {
            state.ballX = pRight + rX;
            const hitNorm = Math.max(-1, Math.min(1, (state.ballY - (state.playerY + state.paddleH / 2)) / (state.paddleH / 2)));
            state.ballSpeed = Math.min(1.04, state.ballSpeed + 0.028);
            const bounceAngle = hitNorm * Math.PI * 0.34;
            state.ballVx = Math.cos(bounceAngle) * state.ballSpeed;
            state.ballVy = Math.sin(bounceAngle) * state.ballSpeed * aspect * 0.72;
            state.playerPulse = 1;
            sound.beep(520, 0.05, 'square', 0.045);
          }

          // Right blue paddle bounce
          if (
            state.ballVx > 0 &&
            state.ballX + rX >= state.aiX &&
            state.ballX - rX <= state.aiX + state.paddleW &&
            state.ballY + rY >= state.aiY &&
            state.ballY - rY <= state.aiY + state.paddleH
          ) {
            state.ballX = state.aiX - rX;
            const hitNorm = Math.max(-1, Math.min(1, (state.ballY - (state.aiY + state.paddleH / 2)) / (state.paddleH / 2)));
            state.ballSpeed = Math.min(1.04, state.ballSpeed + 0.028);
            const bounceAngle = hitNorm * Math.PI * 0.34;
            state.ballVx = -Math.cos(bounceAngle) * state.ballSpeed;
            state.ballVy = Math.sin(bounceAngle) * state.ballSpeed * aspect * 0.72;
            state.aiPulse = 1;
            sound.beep(440, 0.05, 'square', 0.045);
          }

          // Center angled moving Breakout bricks (exact circle-vs-OBB collision)
          let brickHit = false;
          for (let i = 0; i < state.bricks.length && !brickHit; i++) {
            const b = state.bricks[i];
            if (!b.alive) continue;
            const insts = getBrickInstances(b, aspect);
            for (let si = 0; si < insts.length; si++) {
              const inst = insts[si];
              // Vector from brick center to ball in height-normalized units
              const relX = (state.ballX - inst.cx) * aspect;
              const relY = state.ballY - inst.cy;

              // Rotate into brick-local frame (inverse of -TILT_RAD is +TILT_RAD)
              const localX = relX * COS_TILT + relY * SIN_TILT;
              const localY = -relX * SIN_TILT + relY * COS_TILT;

              const clampedX = Math.max(-halfW, Math.min(halfW, localX));
              const clampedY = Math.max(-halfH, Math.min(halfH, localY));
              const dx = localX - clampedX;
              const dy = localY - clampedY;

              if (dx * dx + dy * dy <= rY * rY) {
                b.alive = false;
                spawnShards(inst.cx, inst.cy, b.color);

                // Compute surface normal in local frame, then rotate back to height-normalized world frame
                let nLocalX;
                let nLocalY;
                const dLen = Math.hypot(dx, dy);
                if (dLen > 0.0001) {
                  nLocalX = dx / dLen;
                  nLocalY = dy / dLen;
                } else {
                  const penX = halfW - Math.abs(localX);
                  const penY = halfH - Math.abs(localY);
                  if (penX < penY) {
                    nLocalX = localX >= 0 ? 1 : -1;
                    nLocalY = 0;
                  } else {
                    nLocalX = 0;
                    nLocalY = localY >= 0 ? 1 : -1;
                  }
                }

                const nx = nLocalX * COS_TILT - nLocalY * SIN_TILT;
                const ny = nLocalX * SIN_TILT + nLocalY * COS_TILT;

                // Reflect velocity in height-normalized space
                const vxH = state.ballVx * aspect;
                const vyH = state.ballVy;
                const dot = vxH * nx + vyH * ny;
                if (dot < 0) {
                  const rvxH = vxH - 2 * dot * nx;
                  const rvyH = vyH - 2 * dot * ny;
                  state.ballVx = rvxH / aspect;
                  state.ballVy = rvyH;
                } else {
                  state.ballVx = -state.ballVx;
                }

                // Prevent near-vertical stall
                if (Math.abs(state.ballVx) < 0.16) {
                  state.ballVx = Math.sign(state.ballVx || 1) * 0.22;
                }

                sound.beep(640, 0.055, 'triangle', 0.05);
                brickHit = true;
                break;
              }
            }
          }

          if (brickHit && state.bricks.every((b) => !b.alive)) {
            state.bricks = createCenterBricks();
            sound.beep(840, 0.14, 'triangle', 0.055);
          }

          // Exited left or right -> seamless re-serve
          if (state.ballX + rX < 0) {
            sound.beep(180, 0.13, 'sawtooth', 0.045);
            resetBall(1);
            break;
          } else if (state.ballX - rX > 1) {
            sound.beep(660, 0.11, 'triangle', 0.045);
            resetBall(-1);
            break;
          }
        }
      }

      function render() {
        const { ctx } = surface;
        const { width, height } = surface.getSize();
        const aspect = width / height;

        ctx.fillStyle = COLORS.bgMain;
        ctx.fillRect(0, 0, width, height);

        // 4 angled (-15 deg) moving columns of blue bricks wrapping cleanly top <-> bottom
        const halfWPx = BRICK_W_H * height * 0.5;
        const halfHPx = BRICK_H_H * height * 0.5;
        for (let i = 0; i < state.bricks.length; i++) {
          const b = state.bricks[i];
          if (!b.alive) continue;
          const insts = getBrickInstances(b, aspect);
          for (let si = 0; si < insts.length; si++) {
            const inst = insts[si];
            const corners = getOrientedBrickCorners(inst.cx * width, inst.cy * height, halfWPx, halfHPx);
            drawPolygon(ctx, corners, b.color, COLORS.strokeDark, 1);
          }
        }

        // Brick shatter shards
        for (let i = 0; i < state.shards.length; i++) {
          const s = state.shards[i];
          const alpha = Math.max(0, s.life / s.maxLife);
          const r = s.size * height * alpha;
          ctx.save();
          ctx.globalAlpha = alpha;
          drawPolygon(
            ctx,
            [
              [s.x * width, s.y * height - r],
              [s.x * width + r, s.y * height],
              [s.x * width, s.y * height + r],
              [s.x * width - r, s.y * height]
            ],
            s.color,
            COLORS.strokeDark,
            1
          );
          ctx.restore();
        }

        // Yellow player paddle (left)
        const pw = state.paddleW * width;
        const ph = state.paddleH * height;
        const px = state.playerX * width + state.playerPulse * pw * 0.2;
        const py = state.playerY * height;
        drawPolygon(
          ctx,
          [[px, py], [px + pw, py], [px + pw, py + ph], [px, py + ph]],
          COLORS.playerYellow,
          COLORS.strokeDark,
          1
        );

        // Blue AI paddle (right)
        const ax = state.aiX * width - state.aiPulse * pw * 0.2;
        const ay = state.aiY * height;
        drawPolygon(
          ctx,
          [[ax, ay], [ax + pw, ay], [ax + pw, ay + ph], [ax, ay + ph]],
          COLORS.blue1,
          COLORS.strokeDark,
          1
        );

        // White ball
        ctx.beginPath();
        ctx.arc(state.ballX * width, state.ballY * height, state.ballR * height, 0, Math.PI * 2);
        ctx.fillStyle = COLORS.white;
        ctx.fill();
        ctx.strokeStyle = COLORS.strokeDark;
        ctx.lineWidth = 1;
        ctx.stroke();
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
