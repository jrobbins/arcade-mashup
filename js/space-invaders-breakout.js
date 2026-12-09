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

  const INV_ROWS = 3;
  const INV_COLS = 8;

  function createInvaderWave() {
    const invaders = [];
    const startX = 0.51;
    const startY = 0.052;
    const colSpacing = 0.0595;
    const rowSpacing = 0.11;
    const w = 0.048;
    const h = 0.062;
    for (let r = 0; r < INV_ROWS; r++) {
      for (let c = 0; c < INV_COLS; c++) {
        invaders.push({
          row: r,
          col: c,
          x: startX + c * colSpacing,
          y: startY + r * rowSpacing,
          w,
          h,
          alive: true,
          color: COLORS.blueRows[r]
        });
      }
    }
    return invaders;
  }

  function createInitialState() {
    return {
      paddleW: 0.158,
      paddleH: 0.052,
      paddleX: 0.21,
      paddleY: 0.916,
      paddlePulse: 0,
      paddleInvulnTimer: 0,
      ballX: 0.318,
      ballY: 0.395,
      ballR: 0.015,
      ballSpeed: 0.56,
      ballVx: 0.32,
      ballVy: 0.48,
      launchTimer: 0.35,
      invaders: createInvaderWave(),
      invaderDir: -1,
      stepTimer: 0,
      animFrame: 0,
      alienShots: [],
      alienFireTimer: 1.4,
      shards: []
    };
  }

  function getInvaderPolygon(row, frame, x, y, w, h) {
    const f = frame % 2;
    if (row === 0) {
      const legOut = f === 0 ? 0.08 : -0.06;
      return [
        [x + w * 0.5, y],
        [x + w * 0.85, y + h * 0.25],
        [x + w * 0.95, y + h * 0.65],
        [x + w * (0.88 + legOut), y + h],
        [x + w * 0.68, y + h * 0.72],
        [x + w * 0.5, y + h * (f === 0 ? 0.95 : 0.78)],
        [x + w * 0.32, y + h * 0.72],
        [x + w * (0.12 - legOut), y + h],
        [x + w * 0.05, y + h * 0.65],
        [x + w * 0.15, y + h * 0.25]
      ];
    }
    if (row === 1) {
      const armY = f === 0 ? 0.15 : 0.75;
      const footIn = f === 0 ? 0.15 : 0.28;
      return [
        [x + w * 0.22, y],
        [x + w * 0.35, y + h * 0.18],
        [x + w * 0.65, y + h * 0.18],
        [x + w * 0.78, y],
        [x + w * 0.85, y + h * 0.32],
        [x + w, y + h * armY],
        [x + w, y + h * (armY + 0.22)],
        [x + w * 0.84, y + h * 0.68],
        [x + w * (1 - footIn), y + h],
        [x + w * 0.62, y + h * 0.78],
        [x + w * 0.38, y + h * 0.78],
        [x + w * footIn, y + h],
        [x + w * 0.16, y + h * 0.68],
        [x, y + h * (armY + 0.22)],
        [x, y + h * armY],
        [x + w * 0.15, y + h * 0.32]
      ];
    }
    const shift = f === 0 ? 0.07 : -0.07;
    return [
      [x + w * 0.2, y],
      [x + w * 0.8, y],
      [x + w, y + h * 0.35],
      [x + w, y + h * 0.68],
      [x + w * (0.85 + shift), y + h],
      [x + w * 0.66, y + h * 0.72],
      [x + w * (0.5 + shift * 0.5), y + h],
      [x + w * 0.34, y + h * 0.72],
      [x + w * (0.15 + shift), y + h],
      [x, y + h * 0.68],
      [x, y + h * 0.35]
    ];
  }

  window.ArcadeMashup.slides.spaceInvadersBreakout = {
    id: 'space-invaders-breakout',
    title: 'Space Invaders & Breakout',
    duration: DEFAULT_SLIDE_DURATION_SEC,
    transition: 'slide-from-right',
    transitionDuration: DEFAULT_TRANSITION_DURATION_SEC,
    stateVarName: 'spaceInvadersBreakoutState',

    mount(mainEl) {
      if (!window.spaceInvadersBreakoutState) {
        window.spaceInvadersBreakoutState = createInitialState();
      }
      const state = window.spaceInvadersBreakoutState;
      const surface = createHiDPICanvas(mainEl);

      function spawnShards(x, y, color, count = 5) {
        for (let i = 0; i < count; i++) {
          const a = (Math.PI * 2 * i) / count + Math.random() * 0.4;
          const spd = 0.08 + Math.random() * 0.12;
          state.shards.push({
            x, y,
            vx: Math.cos(a) * spd,
            vy: Math.sin(a) * spd,
            size: 0.015,
            life: 0.34,
            maxLife: 0.34,
            color
          });
        }
      }

      function resetBallAbovePaddle() {
        state.ballX = state.paddleX + state.paddleW / 2;
        state.ballY = state.paddleY - state.ballR - 0.012;
        state.ballSpeed = 0.56;
        const dir = Math.random() < 0.5 ? -1 : 1;
        state.ballVx = dir * 0.28;
        state.ballVy = -state.ballSpeed;
        state.launchTimer = 0.6;
      }

      function update(dt) {
        const { width, height } = surface.getSize();
        const aspect = width / height;

        state.paddlePulse = Math.max(0, state.paddlePulse - dt * 5);
        state.paddleInvulnTimer = Math.max(0, state.paddleInvulnTimer - dt);

        // Update shatter shards
        for (let i = state.shards.length - 1; i >= 0; i--) {
          const s = state.shards[i];
          s.life -= dt;
          if (s.life <= 0) state.shards.splice(i, 1);
          else { s.x += (s.vx / aspect) * dt; s.y += s.vy * dt; }
        }

        // User moves yellow Breakout paddle
        const paddleSpeed = 0.85;
        if (keys.ArrowLeft || codeDown.KeyA) state.paddleX -= paddleSpeed * dt;
        if (keys.ArrowRight || codeDown.KeyD) state.paddleX += paddleSpeed * dt;
        state.paddleX = Math.max(0.012, Math.min(1 - state.paddleW - 0.012, state.paddleX));

        // March living Space Invaders
        const living = state.invaders.filter((inv) => inv.alive);
        if (living.length === 0) {
          state.invaders = createInvaderWave();
          state.invaderDir = -1;
          state.alienShots = [];
          sound.beep(780, 0.15, 'triangle', 0.055);
        } else {
          const ratio = living.length / (INV_ROWS * INV_COLS);
          const stepInterval = 0.10 + ratio * 0.48;
          state.stepTimer += dt;
          if (state.stepTimer >= stepInterval) {
            state.stepTimer -= stepInterval;
            state.animFrame = (state.animFrame + 1) % 2;

            let minX = 1, maxX = 0, maxY = 0;
            for (let i = 0; i < living.length; i++) {
              minX = Math.min(minX, living[i].x);
              maxX = Math.max(maxX, living[i].x + living[i].w);
              maxY = Math.max(maxY, living[i].y + living[i].h);
            }

            const stepX = 0.018;
            const stepY = 0.036;
            const hitEdge =
              (state.invaderDir < 0 && minX - stepX < 0.025) ||
              (state.invaderDir > 0 && maxX + stepX > 0.975);

            if (hitEdge) {
              state.invaderDir *= -1;
              for (let i = 0; i < living.length; i++) living[i].y += stepY;
            } else {
              for (let i = 0; i < living.length; i++) living[i].x += state.invaderDir * stepX;
            }

            if (maxY >= state.paddleY - 0.01) {
              spawnShards(state.paddleX + state.paddleW / 2, state.paddleY, COLORS.playerYellow, 8);
              state.invaders = createInvaderWave();
              state.invaderDir = -1;
              state.alienShots = [];
              state.paddleInvulnTimer = 1.0;
              sound.beep(150, 0.2, 'sawtooth', 0.05);
            }
          }

          // Periodic alien shots
          state.alienFireTimer -= dt;
          if (state.alienFireTimer <= 0 && state.alienShots.length < 2) {
            const bottomByCol = new Map();
            for (let i = 0; i < living.length; i++) {
              const inv = living[i];
              const prev = bottomByCol.get(inv.col);
              if (!prev || inv.row > prev.row) bottomByCol.set(inv.col, inv);
            }
            const shooters = Array.from(bottomByCol.values());
            if (shooters.length > 0) {
              const chosen = shooters[Math.floor(Math.random() * shooters.length)];
              state.alienShots.push({
                x: chosen.x + chosen.w / 2,
                y: chosen.y + chosen.h,
                vy: 0.40,
                phase: 0
              });
            }
            state.alienFireTimer = 1.0 + Math.random() * 1.1;
          }
        }

        // Update alien shots
        for (let i = state.alienShots.length - 1; i >= 0; i--) {
          const shot = state.alienShots[i];
          shot.y += shot.vy * dt;
          shot.phase += dt * 20;
          if (shot.y > 1) {
            state.alienShots.splice(i, 1);
            continue;
          }
          if (
            state.paddleInvulnTimer <= 0 &&
            shot.x >= state.paddleX &&
            shot.x <= state.paddleX + state.paddleW &&
            shot.y >= state.paddleY &&
            shot.y <= state.paddleY + state.paddleH
          ) {
            spawnShards(shot.x, state.paddleY, COLORS.playerYellow, 8);
            state.alienShots.splice(i, 1);
            state.paddleInvulnTimer = 1.1;
            sound.beep(160, 0.16, 'sawtooth', 0.045);
          }
        }

        // Ball launch pause
        if (state.launchTimer > 0) {
          if (state.ballY > state.paddleY - 0.08) {
            state.ballX = state.paddleX + state.paddleW / 2;
            state.ballY = state.paddleY - state.ballR - 0.012;
          }
          if (justPressed.Space) state.launchTimer = 0;
          else {
            state.launchTimer = Math.max(0, state.launchTimer - dt);
            return;
          }
        }

        // Ball physics & invader collisions
        const rY = state.ballR;
        const rX = state.ballR / aspect;
        const substeps = 2;
        const subDt = dt / substeps;

        for (let step = 0; step < substeps; step++) {
          state.ballX += state.ballVx * subDt;
          state.ballY += state.ballVy * subDt;

          if (state.ballX - rX < 0) {
            state.ballX = rX;
            state.ballVx = Math.abs(state.ballVx);
            sound.beep(300, 0.04, 'square', 0.035);
          } else if (state.ballX + rX > 1) {
            state.ballX = 1 - rX;
            state.ballVx = -Math.abs(state.ballVx);
            sound.beep(300, 0.04, 'square', 0.035);
          }

          if (state.ballY - rY < 0) {
            state.ballY = rY;
            state.ballVy = Math.abs(state.ballVy);
            sound.beep(340, 0.04, 'square', 0.035);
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
            const hitNorm = Math.max(-1, Math.min(1, (state.ballX - (state.paddleX + state.paddleW / 2)) / (state.paddleW / 2)));
            const angle = hitNorm * Math.PI * 0.36;
            state.ballVx = (Math.sin(angle) * state.ballSpeed / aspect) * 1.35;
            state.ballVy = -Math.max(0.32, Math.cos(angle) * state.ballSpeed);
            state.paddlePulse = 1;
            sound.beep(480, 0.055, 'square', 0.045);
          }

          // Ball hits marching Space Invaders!
          for (let i = 0; i < state.invaders.length; i++) {
            const inv = state.invaders[i];
            if (!inv.alive) continue;
            const closestX = Math.max(inv.x, Math.min(state.ballX, inv.x + inv.w));
            const closestY = Math.max(inv.y, Math.min(state.ballY, inv.y + inv.h));
            const dx = (state.ballX - closestX) * aspect;
            const dy = state.ballY - closestY;
            if (dx * dx + dy * dy <= rY * rY) {
              inv.alive = false;
              spawnShards(inv.x + inv.w / 2, inv.y + inv.h / 2, inv.color, 6);

              const overlapL = state.ballX + rX - inv.x;
              const overlapR = inv.x + inv.w - (state.ballX - rX);
              const overlapT = state.ballY + rY - inv.y;
              const overlapB = inv.y + inv.h - (state.ballY - rY);
              if (Math.min(overlapL, overlapR) * aspect < Math.min(overlapT, overlapB)) {
                state.ballVx = -state.ballVx;
              } else {
                state.ballVy = -state.ballVy;
              }
              sound.beep(680 - inv.row * 90, 0.06, 'triangle', 0.05);
              break;
            }
          }

          // Missed ball -> infinite lives seamless reset
          if (state.ballY - rY > 1) {
            sound.beep(160, 0.15, 'sawtooth', 0.045);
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

        // Marching Space Invader polygons (3 rows x 8 cols matching Slide 16)
        for (let i = 0; i < state.invaders.length; i++) {
          const inv = state.invaders[i];
          if (!inv.alive) continue;
          const pts = getInvaderPolygon(
            inv.row,
            state.animFrame,
            inv.x * width,
            inv.y * height,
            inv.w * width,
            inv.h * height
          );
          drawPolygon(ctx, pts, inv.color, COLORS.strokeDark, 1);
        }

        // Alien zig-zag bolts
        for (let i = 0; i < state.alienShots.length; i++) {
          const shot = state.alienShots[i];
          const sx = shot.x * width;
          const sy = shot.y * height;
          const amp = Math.max(3, width * 0.004);
          const seg = height * 0.011;
          const flip = Math.sin(shot.phase) >= 0 ? 1 : -1;
          ctx.save();
          ctx.strokeStyle = COLORS.white;
          ctx.lineWidth = Math.max(2, width * 0.0022);
          ctx.beginPath();
          ctx.moveTo(sx, sy - seg * 2);
          ctx.lineTo(sx + amp * flip, sy - seg);
          ctx.lineTo(sx - amp * flip, sy);
          ctx.lineTo(sx + amp * flip, sy + seg);
          ctx.lineTo(sx, sy + seg * 2);
          ctx.stroke();
          ctx.restore();
        }

        // Shards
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

        // Yellow Breakout paddle
        const blinkOff = state.paddleInvulnTimer > 0 && Math.floor(state.paddleInvulnTimer * 16) % 2 === 0;
        if (!blinkOff) {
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
        }

        // White Breakout ball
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
