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

  const BRICK_W = 0.019;
  const BRICK_H = 0.128;
  const BRICK_SPEED = 0.072; // Slow vertical conveyor movement

  function createCenterBricks() {
    // 4 columns matching updated Slide 14: alternating UP / DOWN / UP / DOWN across all 4 blue shades
    const cols = [
      { x: 0.372, color: COLORS.blue4, dir: -1, yOffset: 0.015 },
      { x: 0.440, color: COLORS.blue3, dir: 1, yOffset: 0.055 },
      { x: 0.508, color: COLORS.blue2, dir: -1, yOffset: 0.015 },
      { x: 0.576, color: COLORS.blue1, dir: 1, yOffset: 0.055 }
    ];
    const bricks = [];
    for (let c = 0; c < cols.length; c++) {
      for (let i = 0; i < 5; i++) {
        bricks.push({
          x: cols[c].x,
          y: (cols[c].yOffset + i * 0.20) % 1.0,
          w: BRICK_W,
          h: BRICK_H,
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
      const surface = createHiDPICanvas(mainEl);

      function spawnShards(x, y, w, h, color) {
        const cx = x + w / 2;
        const cy = y + h / 2;
        for (let i = 0; i < 4; i++) {
          const sx = i % 2 === 0 ? -1 : 1;
          const sy = i < 2 ? -1 : 1;
          state.shards.push({
            x: cx, y: cy,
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
        // Serve from open side away from the center brick wall
        state.ballX = serveDirection > 0 ? 0.25 : 0.75;
        state.ballY = 0.25 + Math.random() * 0.5;
        state.ballSpeed = 0.56;
        const angle = Math.random() * 0.5 - 0.25;
        state.ballVx = Math.cos(angle) * state.ballSpeed * serveDirection;
        state.ballVy = Math.sin(angle) * state.ballSpeed * 1.35;
        state.serveTimer = 0.45;
        state.aiReactionOffset = (Math.random() - 0.5) * 0.07;
      }

      // Return 1 or 2 vertical segments for a brick that may wrap across y=0/y=1
      function getBrickSegments(b) {
        if (b.y + b.h <= 1.0) {
          return [{ x: b.x, y: b.y, w: b.w, h: b.h }];
        }
        return [
          { x: b.x, y: b.y, w: b.w, h: 1.0 - b.y },
          { x: b.x, y: 0, w: b.w, h: b.y + b.h - 1.0 }
        ];
      }

      function update(dt) {
        const { width, height } = surface.getSize();
        const aspect = width / height;

        state.playerPulse = Math.max(0, state.playerPulse - dt * 5);
        state.aiPulse = Math.max(0, state.aiPulse - dt * 5);

        // Move center bricks vertically in opposite-direction wrapping loops
        for (let i = 0; i < state.bricks.length; i++) {
          const b = state.bricks[i];
          b.y = (b.y + b.dir * BRICK_SPEED * dt) % 1.0;
          if (b.y < 0) b.y += 1.0;
        }

        // Update shards
        for (let i = state.shards.length - 1; i >= 0; i--) {
          const s = state.shards[i];
          s.life -= dt;
          if (s.life <= 0) state.shards.splice(i, 1);
          else { s.x += s.vx * dt; s.y += s.vy * dt; }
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

          // Center moving Breakout bricks collision
          let brickHit = false;
          for (let i = 0; i < state.bricks.length && !brickHit; i++) {
            const b = state.bricks[i];
            if (!b.alive) continue;
            const segs = getBrickSegments(b);
            for (let si = 0; si < segs.length; si++) {
              const rect = segs[si];
              const closestX = Math.max(rect.x, Math.min(state.ballX, rect.x + rect.w));
              const closestY = Math.max(rect.y, Math.min(state.ballY, rect.y + rect.h));
              const dx = (state.ballX - closestX) * aspect;
              const dy = state.ballY - closestY;
              if (dx * dx + dy * dy <= rY * rY) {
                b.alive = false;
                spawnShards(rect.x, rect.y, rect.w, rect.h, b.color);

                const overlapL = state.ballX + rX - rect.x;
                const overlapR = rect.x + rect.w - (state.ballX - rX);
                const overlapT = state.ballY + rY - rect.y;
                const overlapB = rect.y + rect.h - (state.ballY - rY);
                if (Math.min(overlapL, overlapR) * aspect < Math.min(overlapT, overlapB)) {
                  state.ballVx = -state.ballVx;
                } else {
                  state.ballVy = -state.ballVy;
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

        ctx.fillStyle = COLORS.bgMain;
        ctx.fillRect(0, 0, width, height);

        // 3 moving columns of blue bricks (wrapping cleanly top <-> bottom)
        for (let i = 0; i < state.bricks.length; i++) {
          const b = state.bricks[i];
          if (!b.alive) continue;
          const segs = getBrickSegments(b);
          for (let si = 0; si < segs.length; si++) {
            const r = segs[si];
            const x = r.x * width;
            const y = r.y * height;
            const w = r.w * width;
            const h = r.h * height;
            drawPolygon(
              ctx,
              [[x, y], [x + w, y], [x + w, y + h], [x, y + h]],
              b.color,
              COLORS.strokeDark,
              1
            );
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
