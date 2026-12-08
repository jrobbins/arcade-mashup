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

  const WALL = {
    cols: 10,
    rows: 4,
    marginLeft: 0.032,
    marginRight: 0.015,
    marginTop: 0.039,
    gapX: 0.0185,
    gapY: 0.028,
    brickH: 0.0315
  };

  const TARGET_REMAINING_BLOCKS = 30;

  function getBrickRect(row, col) {
    const totalW = 1 - WALL.marginLeft - WALL.marginRight;
    const brickW = (totalW - WALL.gapX * (WALL.cols - 1)) / WALL.cols;
    return {
      x: WALL.marginLeft + col * (brickW + WALL.gapX),
      y: WALL.marginTop + row * (WALL.brickH + WALL.gapY),
      w: brickW,
      h: WALL.brickH
    };
  }

  function createBreakoutBricks() {
    const bricks = [];
    for (let r = 0; r < 4; r++) {
      for (let c = 0; c < 10; c++) {
        bricks.push({
          row: r,
          col: c,
          alive: true,
          color: COLORS.blueRows[r]
        });
      }
    }
    return bricks;
  }

  function createInitialBreakoutState() {
    return {
      paddleW: 0.118,
      paddleH: 0.031,
      paddleX: 0.11,
      paddleY: 0.93,
      ballX: 0.71,
      ballY: 0.445,
      ballR: 0.015,
      ballSpeed: 0.54,
      ballVx: -0.28,
      ballVy: 0.56,
      launchTimer: 0.35,
      bricks: createBreakoutBricks(),
      wave: 1,
      bricksDestroyed: 0,
      visitBricksBroken: 0,
      paddlePulse: 0,
      shards: []
    };
  }

  window.ArcadeMashup.slides.breakout = {
    id: 'breakout',
    title: 'Breakout',
    duration: DEFAULT_SLIDE_DURATION_SEC,
    transition: 'slide-from-right',
    transitionDuration: DEFAULT_TRANSITION_DURATION_SEC,
    stateVarName: 'breakoutState',
    WALL,
    getBrickRect,
    createBreakoutBricks,

    mount(mainEl, handoff) {
      if (!window.breakoutState) {
        window.breakoutState = createInitialBreakoutState();
      }
      const state = window.breakoutState;
      state.visitBricksBroken = 0;

      // Ensure > 30 bricks are alive so completion is achievable on a revisit
      const aliveCount = state.bricks.filter((b) => b.alive).length;
      if (aliveCount <= TARGET_REMAINING_BLOCKS) {
        state.bricks = createBreakoutBricks();
        state.bricksDestroyed = 0;
      }
      state.initialAliveBricks = state.bricks.filter((b) => b.alive).length;

      if (handoff) {
        if (typeof handoff.paddleX === 'number') state.paddleX = handoff.paddleX;
        if (typeof handoff.ballX === 'number') state.ballX = handoff.ballX;
        if (typeof handoff.ballY === 'number') state.ballY = handoff.ballY;
        if (typeof handoff.ballVx === 'number') state.ballVx = handoff.ballVx;
        if (typeof handoff.ballVy === 'number') state.ballVy = handoff.ballVy;
        if (typeof handoff.ballSpeed === 'number') state.ballSpeed = handoff.ballSpeed;
        state.launchTimer = 0;
        state.shards = [];
      }

      const surface = createHiDPICanvas(mainEl);

      function spawnBrickShards(rect, color) {
        const cx = rect.x + rect.w / 2;
        const cy = rect.y + rect.h / 2;
        for (let i = 0; i < 4; i++) {
          const sx = i % 2 === 0 ? -1 : 1;
          const sy = i < 2 ? -1 : 1;
          state.shards.push({
            x: cx + sx * rect.w * 0.2,
            y: cy + sy * rect.h * 0.2,
            vx: sx * (0.09 + Math.random() * 0.09),
            vy: sy * (0.08 + Math.random() * 0.1) - 0.04,
            w: rect.w * 0.34,
            h: rect.h * 0.42,
            angle: (Math.random() - 0.5) * 0.6,
            vAngle: (Math.random() - 0.5) * 8,
            life: 0.35,
            maxLife: 0.35,
            color
          });
        }
      }

      function resetBallAbovePaddle() {
        state.ballX = state.paddleX + state.paddleW / 2;
        state.ballY = state.paddleY - state.ballR - 0.012;
        state.ballSpeed = Math.min(0.74, 0.54 + (state.wave - 1) * 0.04);
        const dir = Math.random() < 0.5 ? -1 : 1;
        state.ballVx = dir * 0.28;
        state.ballVy = -state.ballSpeed;
        state.launchTimer = 0.65;
      }

      function update(dt) {
        const { width, height } = surface.getSize();
        const aspect = width / height;

        state.paddlePulse = Math.max(0, state.paddlePulse - dt * 5);

        // Animate brick shatter shards
        for (let i = state.shards.length - 1; i >= 0; i--) {
          const s = state.shards[i];
          s.life -= dt;
          if (s.life <= 0) {
            state.shards.splice(i, 1);
          } else {
            s.x += s.vx * dt;
            s.y += s.vy * dt;
            s.vy += 0.45 * dt;
            s.angle += s.vAngle * dt;
          }
        }

        // User controls yellow bottom paddle (Arrow keys or A/D)
        const paddleSpeed = 0.85;
        if (keys.ArrowLeft || codeDown.KeyA) state.paddleX -= paddleSpeed * dt;
        if (keys.ArrowRight || codeDown.KeyD) state.paddleX += paddleSpeed * dt;
        state.paddleX = Math.max(0.012, Math.min(1 - state.paddleW - 0.012, state.paddleX));

        if (state.launchTimer > 0) {
          if (state.ballY > state.paddleY - 0.08) {
            state.ballX = state.paddleX + state.paddleW / 2;
            state.ballY = state.paddleY - state.ballR - 0.012;
          }
          if (justPressed.Space) {
            state.launchTimer = 0;
          } else {
            state.launchTimer = Math.max(0, state.launchTimer - dt);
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

          // Left / right walls
          if (state.ballX - rX < 0) {
            state.ballX = rX;
            state.ballVx = Math.abs(state.ballVx);
            sound.beep(300, 0.04, 'square', 0.04);
          } else if (state.ballX + rX > 1) {
            state.ballX = 1 - rX;
            state.ballVx = -Math.abs(state.ballVx);
            sound.beep(300, 0.04, 'square', 0.04);
          }

          // Top wall
          if (state.ballY - rY < 0) {
            state.ballY = rY;
            state.ballVy = Math.abs(state.ballVy);
            sound.beep(340, 0.04, 'square', 0.04);
          }

          // Yellow paddle bounce
          if (
            state.ballVy > 0 &&
            state.ballY + rY >= state.paddleY &&
            state.ballY - rY <= state.paddleY + state.paddleH &&
            state.ballX + rX >= state.paddleX &&
            state.ballX - rX <= state.paddleX + state.paddleW
          ) {
            state.ballY = state.paddleY - rY;
            const hitNorm = (state.ballX - (state.paddleX + state.paddleW / 2)) / (state.paddleW / 2);
            const clamped = Math.max(-1, Math.min(1, hitNorm));
            const angle = clamped * Math.PI * 0.36;
            const speedY = Math.cos(angle) * state.ballSpeed;
            const speedX = (Math.sin(angle) * state.ballSpeed / aspect) * 1.35;
            state.ballVx = speedX;
            state.ballVy = -Math.max(0.32, speedY);
            state.paddlePulse = 1;
            sound.beep(480, 0.055, 'square', 0.05);
          }

          // Brick collisions
          let hitBrick = false;
          for (let i = 0; i < state.bricks.length; i++) {
            const b = state.bricks[i];
            if (!b.alive) continue;
            const rect = getBrickRect(b.row, b.col);

            const closestX = Math.max(rect.x, Math.min(state.ballX, rect.x + rect.w));
            const closestY = Math.max(rect.y, Math.min(state.ballY, rect.y + rect.h));
            const dx = (state.ballX - closestX) * aspect;
            const dy = state.ballY - closestY;

            if (dx * dx + dy * dy <= rY * rY) {
              b.alive = false;
              state.bricksDestroyed += 1;
              state.visitBricksBroken = (state.visitBricksBroken || 0) + 1;
              spawnBrickShards(rect, b.color);

              const targetSpeed = Math.min(
                0.86,
                0.54 + (state.wave - 1) * 0.04 + state.bricksDestroyed * 0.004 + (b.row === 0 ? 0.04 : 0)
              );
              if (targetSpeed > state.ballSpeed) {
                const ratio = targetSpeed / state.ballSpeed;
                state.ballSpeed = targetSpeed;
                state.ballVx *= ratio;
                state.ballVy *= ratio;
              }

              const overlapLeft = state.ballX + rX - rect.x;
              const overlapRight = rect.x + rect.w - (state.ballX - rX);
              const overlapTop = state.ballY + rY - rect.y;
              const overlapBottom = rect.y + rect.h - (state.ballY - rY);
              const minOverlapX = Math.min(overlapLeft, overlapRight) * aspect;
              const minOverlapY = Math.min(overlapTop, overlapBottom);

              if (minOverlapX < minOverlapY) {
                state.ballVx = -state.ballVx;
              } else {
                state.ballVy = -state.ballVy;
              }

              const toneByRow = [780, 680, 580, 480];
              sound.beep(toneByRow[b.row] || 540, 0.055, 'triangle', 0.055);
              hitBrick = true;
              break;
            }
          }

          if (hitBrick && state.bricks.every((b) => !b.alive)) {
            state.wave += 1;
            state.bricks = createBreakoutBricks();
            state.bricksDestroyed = 0;
            sound.beep(880, 0.16, 'triangle', 0.06);
            resetBallAbovePaddle();
            break;
          }

          // Missed ball -> infinite lives, give another ball immediately (no lives display)
          if (state.ballY - rY > 1) {
            sound.beep(160, 0.16, 'sawtooth', 0.045);
            resetBallAbovePaddle();
            break;
          }
        }
      }

      function render() {
        const { ctx } = surface;
        const { width, height } = surface.getSize();

        ctx.fillStyle = COLORS.bgMain;
        ctx.fillRect(0, 0, width, height);

        // 4 rows x 10 columns of blue brick polygons
        for (let i = 0; i < state.bricks.length; i++) {
          const b = state.bricks[i];
          if (!b.alive) continue;
          const rect = getBrickRect(b.row, b.col);
          const x = rect.x * width;
          const y = rect.y * height;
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

        // Animated brick shatter shards
        for (let i = 0; i < state.shards.length; i++) {
          const s = state.shards[i];
          const alpha = Math.max(0, s.life / s.maxLife);
          const cx = s.x * width;
          const cy = s.y * height;
          const hw = (s.w * width * alpha) / 2;
          const hh = (s.h * height * alpha) / 2;
          const cos = Math.cos(s.angle);
          const sin = Math.sin(s.angle);
          const corners = [[-hw, -hh], [hw, -hh], [hw, hh], [-hw, hh]].map(([px, py]) => [
            cx + px * cos - py * sin,
            cy + px * sin + py * cos
          ]);
          ctx.save();
          ctx.globalAlpha = alpha;
          drawPolygon(ctx, corners, s.color, COLORS.strokeDark, 1);
          ctx.restore();
        }

        // Yellow player paddle polygon with bounce flex
        const px = state.paddleX * width;
        const py = state.paddleY * height + state.paddlePulse * height * 0.006;
        const pw = state.paddleW * width;
        const ph = state.paddleH * height;
        drawPolygon(
          ctx,
          [[px, py], [px + pw, py], [px + pw, py + ph], [px, py + ph]],
          COLORS.playerYellow,
          COLORS.strokeDark,
          1
        );

        // White ball
        const bx = state.ballX * width;
        const by = state.ballY * height;
        const br = state.ballR * height;
        ctx.beginPath();
        ctx.arc(bx, by, br, 0, Math.PI * 2);
        ctx.fillStyle = COLORS.white;
        ctx.fill();
        ctx.strokeStyle = COLORS.strokeDark;
        ctx.lineWidth = 1;
        ctx.stroke();
      }

      return {
        update,
        getProgress() {
          const alive = state.bricks.filter((b) => b.alive).length;
          const startAlive = Math.max(TARGET_REMAINING_BLOCKS + 1, state.initialAliveBricks || 40);
          const completed = alive <= TARGET_REMAINING_BLOCKS;
          const prog = completed ? 1 : Math.max(0, Math.min(1, (startAlive - alive) / (startAlive - TARGET_REMAINING_BLOCKS)));
          return { progress: prog, completed };
        },
        render,
        unmount() {
          surface.destroy();
        }
      };
    }
  };
})();
