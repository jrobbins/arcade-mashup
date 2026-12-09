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

  const ASTEROID_TIERS = {
    3: { radius: 0.115, color: COLORS.blue1, speed: 0.075, lineWidth: 2.5 },
    2: { radius: 0.058, color: COLORS.blue2, speed: 0.115, lineWidth: 2.2 },
    1: { radius: 0.030, color: COLORS.blue4, speed: 0.165, lineWidth: 2.0 }
  };

  function generateOffsets(n) {
    const offsets = [];
    for (let i = 0; i < n; i++) {
      offsets.push({
        a: (Math.PI * 2 * i) / n + (Math.random() - 0.5) * 0.28,
        r: 0.68 + Math.random() * 0.42
      });
    }
    return offsets;
  }

  function makeAsteroid(x, y, size, vx, vy) {
    const tier = ASTEROID_TIERS[size];
    const angle = Math.random() * Math.PI * 2;
    const spd = tier.speed * (0.75 + Math.random() * 0.5);
    return {
      x, y,
      vx: vx !== undefined ? vx : Math.cos(angle) * spd,
      vy: vy !== undefined ? vy : Math.sin(angle) * spd,
      size,
      radius: tier.radius,
      angle: Math.random() * Math.PI * 2,
      spin: (Math.random() - 0.5) * 1.3,
      offsets: generateOffsets(size === 3 ? 10 : size === 2 ? 8 : 7)
    };
  }

  function createInitialState() {
    return {
      paddleW: 0.158,
      paddleH: 0.052,
      paddleX: 0.21,
      paddleY: 0.916,
      paddlePulse: 0,
      ballX: 0.318,
      ballY: 0.395,
      ballR: 0.015,
      ballSpeed: 0.58,
      ballVx: 0.30,
      ballVy: 0.50,
      launchTimer: 0.35,
      asteroids: [
        makeAsteroid(0.22, 0.30, 3, 0.04, 0.025),
        makeAsteroid(0.75, 0.28, 3, -0.045, 0.03),
        makeAsteroid(0.68, 0.53, 2, -0.055, -0.035),
        makeAsteroid(0.77, 0.62, 2, 0.05, -0.04),
        makeAsteroid(0.66, 0.72, 1, -0.07, 0.04),
        makeAsteroid(0.83, 0.74, 1, 0.065, -0.04)
      ],
      sparks: []
    };
  }

  function spawnWave() {
    return [
      makeAsteroid(0.20, 0.25, 3),
      makeAsteroid(0.55, 0.22, 3),
      makeAsteroid(0.82, 0.32, 3),
      makeAsteroid(0.38, 0.45, 2)
    ];
  }

  window.ArcadeMashup.slides.breakoutAsteroids = {
    id: 'breakout-asteroids',
    title: 'Breakout & Asteroids',
    duration: DEFAULT_SLIDE_DURATION_SEC,
    transition: 'slide-from-right',
    transitionDuration: DEFAULT_TRANSITION_DURATION_SEC,
    stateVarName: 'breakoutAsteroidsState',

    mount(mainEl) {
      if (!window.breakoutAsteroidsState) {
        window.breakoutAsteroidsState = createInitialState();
      }
      const state = window.breakoutAsteroidsState;
      const surface = createHiDPICanvas(mainEl);

      function spawnSparks(x, y, color, count = 6) {
        for (let i = 0; i < count; i++) {
          const a = (Math.PI * 2 * i) / count + Math.random() * 0.4;
          const spd = 0.09 + Math.random() * 0.13;
          state.sparks.push({
            x, y,
            vx: Math.cos(a) * spd,
            vy: Math.sin(a) * spd,
            life: 0.35,
            maxLife: 0.35,
            size: 0.012,
            color
          });
        }
      }

      function resetBallAbovePaddle() {
        state.ballX = state.paddleX + state.paddleW / 2;
        state.ballY = state.paddleY - state.ballR - 0.012;
        state.ballSpeed = 0.58;
        const dir = Math.random() < 0.5 ? -1 : 1;
        state.ballVx = dir * 0.28;
        state.ballVy = -state.ballSpeed;
        state.launchTimer = 0.6;
      }

      function update(dt) {
        const { width, height } = surface.getSize();
        const aspect = width / height;

        state.paddlePulse = Math.max(0, state.paddlePulse - dt * 5);

        // User paddle movement
        if (keys.ArrowLeft || codeDown.KeyA) state.paddleX -= 0.85 * dt;
        if (keys.ArrowRight || codeDown.KeyD) state.paddleX += 0.85 * dt;
        state.paddleX = Math.max(0.012, Math.min(1 - state.paddleW - 0.012, state.paddleX));

        // Update asteroids (wrap horizontally, gently bounce vertically in play zone above paddle)
        for (let i = 0; i < state.asteroids.length; i++) {
          const a = state.asteroids[i];
          a.x += (a.vx / aspect) * dt;
          a.y += a.vy * dt;
          a.angle += a.spin * dt;
          if (a.x < 0) a.x += 1;
          if (a.x >= 1) a.x -= 1;
          if (a.y - a.radius < 0.02) {
            a.y = 0.02 + a.radius;
            a.vy = Math.abs(a.vy);
          } else if (a.y + a.radius > 0.82) {
            a.y = 0.82 - a.radius;
            a.vy = -Math.abs(a.vy);
          }
        }

        // Update sparks
        for (let i = state.sparks.length - 1; i >= 0; i--) {
          const s = state.sparks[i];
          s.life -= dt;
          if (s.life <= 0) state.sparks.splice(i, 1);
          else { s.x += (s.vx / aspect) * dt; s.y += s.vy * dt; }
        }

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
            state.ballVy = -Math.max(0.34, Math.cos(angle) * state.ballSpeed);
            state.paddlePulse = 1;
            sound.beep(480, 0.055, 'square', 0.045);
          }

          // Ball hits Asteroids -> bounces & splits asteroid!
          for (let ai = state.asteroids.length - 1; ai >= 0; ai--) {
            const a = state.asteroids[ai];
            const dx = (state.ballX - a.x) * aspect;
            const dy = state.ballY - a.y;
            const minDist = a.radius + rY;
            if (dx * dx + dy * dy <= minDist * minDist) {
              const dist = Math.hypot(dx, dy) || 0.001;
              const nx = dx / dist;
              const ny = dy / dist;
              // Reflect velocity along surface normal
              const vxIso = state.ballVx * aspect;
              const vyIso = state.ballVy;
              const dot = vxIso * nx + vyIso * ny;
              const rvx = vxIso - 2 * dot * nx;
              let rvy = vyIso - 2 * dot * ny;
              if (Math.abs(rvy) < 0.22) rvy = Math.sign(rvy || -1) * 0.28;
              state.ballVx = rvx / aspect;
              state.ballVy = rvy;

              const tier = ASTEROID_TIERS[a.size];
              spawnSparks(a.x, a.y, tier.color, 6 + a.size * 2);
              state.asteroids.splice(ai, 1);
              if (a.size > 1) {
                const nextSize = a.size - 1;
                for (let k = 0; k < 2; k++) {
                  const splitA = Math.atan2(a.vy, a.vx) + (k === 0 ? 0.7 : -0.7);
                  const nextSpd = ASTEROID_TIERS[nextSize].speed;
                  state.asteroids.push(
                    makeAsteroid(a.x, a.y, nextSize, Math.cos(splitA) * nextSpd, Math.sin(splitA) * nextSpd)
                  );
                }
              }
              sound.beep(220 + (4 - a.size) * 85, 0.075, 'sawtooth', 0.045);
              break;
            }
          }

          if (state.asteroids.length === 0) {
            state.asteroids = spawnWave();
            sound.beep(780, 0.14, 'triangle', 0.05);
          }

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

        // Outlined hollow polygon asteroids
        for (let i = 0; i < state.asteroids.length; i++) {
          const a = state.asteroids[i];
          const tier = ASTEROID_TIERS[a.size];
          const cx = a.x * width;
          const cy = a.y * height;
          const baseR = a.radius * height;
          const pts = a.offsets.map((o) => [
            cx + Math.cos(o.a + a.angle) * baseR * o.r,
            cy + Math.sin(o.a + a.angle) * baseR * o.r
          ]);
          drawPolygon(ctx, pts, null, tier.color, tier.lineWidth);
        }

        // Sparks
        for (let i = 0; i < state.sparks.length; i++) {
          const s = state.sparks[i];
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
            null,
            0
          );
          ctx.restore();
        }

        // Yellow paddle
        const px = state.paddleX * width;
        const py = state.paddleY * height + state.paddlePulse * height * 0.006;
        const pw = state.paddleW * width;
        const ph = state.paddleH * height;
        drawPolygon(ctx, [[px, py], [px + pw, py], [px + pw, py + ph], [px, py + ph]], COLORS.playerYellow, COLORS.strokeDark, 1);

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
