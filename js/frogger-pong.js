(() => {
  'use strict';

  const {
    COLORS,
    DEFAULT_SLIDE_DURATION_SEC,
    DEFAULT_TRANSITION_DURATION_SEC,
    sound,
    createHiDPICanvas,
    drawPolygon
  } = window.ArcadeMashup;

  function createInitialBalls() {
    // 4 independent white Pong balls matching Slide 57's opening layout
    return [
      { x: 0.72, y: 0.43, speed: 0.58, vx: -0.54, vy: 0.20 },
      { x: 0.49, y: 0.46, speed: 0.54, vx: 0.48,  vy: -0.26 },
      { x: 0.24, y: 0.49, speed: 0.62, vx: 0.56,  vy: 0.24 },
      { x: 0.31, y: 0.65, speed: 0.56, vx: -0.50, vy: -0.22 }
    ];
  }

  function createInitialState() {
    return {
      occupied: [false, false, false, false, false],
      frog: {
        x: 0.478,
        y: 0.926,
        fromX: 0.478,
        fromY: 0.926,
        toX: 0.478,
        toY: 0.926,
        hopT: 1,
        angle: 0
      },
      // Two blue AI Pong paddles rallying 4 independent white balls across the middle arena
      paddleW: 0.0185,
      paddleH: 0.19,
      leftX: 0.033,
      leftY: 0.28,
      rightX: 0.948,
      rightY: 0.40,
      ballR: 0.015,
      balls: createInitialBalls(),
      bursts: [],
      winFlashTimer: 0
    };
  }

  window.ArcadeMashup.slides.froggerPong = {
    id: 'frogger-pong',
    title: 'Frogger & Pong',
    duration: DEFAULT_SLIDE_DURATION_SEC,
    transition: 'slide-from-right',
    transitionDuration: DEFAULT_TRANSITION_DURATION_SEC,
    stateVarName: 'froggerPongState',

    mount(mainEl) {
      if (!window.froggerPongState) {
        window.froggerPongState = createInitialState();
      }
      const state = window.froggerPongState;
      // Migrate older ball counts if present
      if (!Array.isArray(state.balls) || state.balls.length !== 4) {
        state.balls = createInitialBalls();
      }
      const surface = createHiDPICanvas(mainEl);
      const { LILY_BAYS, LILY_W, TOP_BAR, BOT_BAR, drawFrog, drawTopLilyBar, drawBottomBank, readFrogHopInput } =
        window.ArcadeMashup.froggerShared;

      function spawnBurst(x, y, color, count = 8) {
        for (let i = 0; i < count; i++) {
          const a = (Math.PI * 2 * i) / count + Math.random() * 0.3;
          const spd = 0.08 + Math.random() * 0.12;
          state.bursts.push({
            x, y,
            vx: Math.cos(a) * spd,
            vy: Math.sin(a) * spd,
            life: 0.35,
            maxLife: 0.35,
            color
          });
        }
      }

      function resetFrog(withBurst = false) {
        const f = state.frog;
        if (withBurst) {
          spawnBurst(f.x, f.y, COLORS.playerLime, 9);
          sound.beep(150, 0.18, 'sawtooth', 0.05);
        }
        f.x = 0.478; f.y = 0.926;
        f.fromX = 0.478; f.fromY = 0.926;
        f.toX = 0.478; f.toY = 0.926;
        f.hopT = 1;
        f.angle = 0;
      }

      function respawnBallAwayFromFrog(ball, aspect, arenaTop, arenaBot) {
        const f = state.frog;
        let bestX = 0.5;
        let bestY = 0.45;
        let bestDist = -1;
        // Sample random locations inside the arena and pick one well away from the frog
        for (let t = 0; t < 24; t++) {
          const cx = 0.15 + Math.random() * 0.70;
          const cy = arenaTop + 0.05 + Math.random() * Math.max(0.1, arenaBot - arenaTop - 0.10);
          const dist = Math.hypot((cx - f.x) * aspect, cy - f.y);
          if (dist >= 0.34) {
            bestX = cx;
            bestY = cy;
            bestDist = dist;
            break;
          }
          if (dist > bestDist) {
            bestDist = dist;
            bestX = cx;
            bestY = cy;
          }
        }
        ball.x = bestX;
        ball.y = bestY;
        ball.speed = 0.54 + Math.random() * 0.10;
        const dir = Math.random() < 0.5 ? -1 : 1;
        const angle = (Math.random() - 0.5) * 0.72;
        ball.vx = Math.cos(angle) * ball.speed * dir;
        ball.vy = Math.sin(angle) * ball.speed * 1.45;
        spawnBurst(ball.x, ball.y, COLORS.white, 5);
        sound.beep(560, 0.05, 'triangle', 0.03);
      }

      function pickPaddleTargetY(paddleX, incomingDir) {
        let bestY = 0.49;
        let bestTime = Infinity;
        for (let i = 0; i < state.balls.length; i++) {
          const b = state.balls[i];
          if (incomingDir < 0 && b.vx < -0.01) {
            const dist = Math.max(0, b.x - paddleX);
            const t = dist / Math.abs(b.vx);
            if (t < bestTime) {
              bestTime = t;
              bestY = b.y;
            }
          } else if (incomingDir > 0 && b.vx > 0.01) {
            const dist = Math.max(0, paddleX - b.x);
            const t = dist / Math.abs(b.vx);
            if (t < bestTime) {
              bestTime = t;
              bestY = b.y;
            }
          }
        }
        return bestY;
      }

      function update(dt) {
        const { width, height } = surface.getSize();
        const aspect = width / height;

        if (state.winFlashTimer > 0) {
          state.winFlashTimer -= dt;
          if (state.winFlashTimer <= 0) {
            state.occupied = [false, false, false, false, false];
          }
          return;
        }

        const arenaTop = TOP_BAR.y + TOP_BAR.h + 0.01;
        const arenaBot = BOT_BAR.y - 0.01;

        // Both computer-controlled blue paddles track the most urgent incoming ball
        const trackPaddle = (py, targetY) => {
          const diff = targetY - (py + state.paddleH / 2);
          if (Math.abs(diff) > 0.008) {
            py += Math.sign(diff) * Math.min(Math.abs(diff) * 7.5, 0.72) * dt;
          }
          return Math.max(arenaTop, Math.min(arenaBot - state.paddleH, py));
        };
        state.leftY = trackPaddle(state.leftY, pickPaddleTargetY(state.leftX + state.paddleW, -1));
        state.rightY = trackPaddle(state.rightY, pickPaddleTargetY(state.rightX, 1));

        // Advance all 4 independent white Pong balls
        const rY = state.ballR;
        const rX = state.ballR / aspect;
        for (let i = 0; i < state.balls.length; i++) {
          const b = state.balls[i];
          b.x += b.vx * dt;
          b.y += b.vy * dt;

          if (b.y - rY < arenaTop) {
            b.y = arenaTop + rY;
            b.vy = Math.abs(b.vy);
            sound.beep(320, 0.035, 'square', 0.025);
          } else if (b.y + rY > arenaBot) {
            b.y = arenaBot - rY;
            b.vy = -Math.abs(b.vy);
            sound.beep(320, 0.035, 'square', 0.025);
          }

          // Left AI paddle bounce
          if (
            b.vx < 0 &&
            b.x - rX <= state.leftX + state.paddleW &&
            b.x + rX >= state.leftX &&
            b.y + rY >= state.leftY &&
            b.y - rY <= state.leftY + state.paddleH
          ) {
            b.x = state.leftX + state.paddleW + rX;
            const hitNorm = Math.max(-1, Math.min(1, (b.y - (state.leftY + state.paddleH / 2)) / (state.paddleH / 2)));
            b.speed = Math.min(0.88, b.speed + 0.015);
            const a = hitNorm * Math.PI * 0.34 + (Math.random() - 0.5) * 0.16;
            b.vx = Math.cos(a) * b.speed;
            b.vy = Math.sin(a) * b.speed * aspect * 0.72;
            sound.beep(480, 0.04, 'square', 0.03);
          }

          // Right AI paddle bounce
          if (
            b.vx > 0 &&
            b.x + rX >= state.rightX &&
            b.x - rX <= state.rightX + state.paddleW &&
            b.y + rY >= state.rightY &&
            b.y - rY <= state.rightY + state.paddleH
          ) {
            b.x = state.rightX - rX;
            const hitNorm = Math.max(-1, Math.min(1, (b.y - (state.rightY + state.paddleH / 2)) / (state.paddleH / 2)));
            b.speed = Math.min(0.88, b.speed + 0.015);
            const a = hitNorm * Math.PI * 0.34 + (Math.random() - 0.5) * 0.16;
            b.vx = -Math.cos(a) * b.speed;
            b.vy = Math.sin(a) * b.speed * aspect * 0.72;
            sound.beep(440, 0.04, 'square', 0.03);
          }

          // Missed ball -> immediately appears in a random location away from the frog
          if (b.x < -0.025 || b.x > 1.025) {
            respawnBallAwayFromFrog(b, aspect, arenaTop, arenaBot);
          }
        }

        // User-controlled yellow frog hopping (no weapons!)
        const f = state.frog;
        if (f.hopT < 1) {
          f.hopT = Math.min(1, f.hopT + dt / 0.14);
          f.x = f.fromX + (f.toX - f.fromX) * f.hopT;
          f.y = f.fromY + (f.toY - f.fromY) * f.hopT;

          if (f.hopT >= 1 && f.y <= TOP_BAR.y + TOP_BAR.h) {
            let landedBay = -1;
            for (let i = 0; i < LILY_BAYS.length; i++) {
              if (!state.occupied[i] && Math.abs(f.x - LILY_BAYS[i]) < LILY_W * 0.68) {
                landedBay = i;
                break;
              }
            }
            if (landedBay >= 0) {
              state.occupied[landedBay] = true;
              spawnBurst(LILY_BAYS[landedBay], TOP_BAR.y + TOP_BAR.h * 0.5, COLORS.playerLime, 7);
              sound.beep(760, 0.12, 'triangle', 0.055);
              if (state.occupied.every(Boolean)) {
                state.winFlashTimer = 0.65;
                sound.beep(920, 0.18, 'triangle', 0.06);
              }
              resetFrog(false);
            } else {
              resetFrog(true);
            }
          }
        } else {
          const dir = readFrogHopInput();
          if (dir) {
            let nx = f.x;
            let ny = f.y;
            if (dir === 'up') { ny = Math.max(0.053, f.y - 0.109); f.angle = 0; }
            else if (dir === 'down') { ny = Math.min(0.926, f.y + 0.109); f.angle = Math.PI; }
            else if (dir === 'left') { nx = Math.max(0.07, f.x - 0.078); f.angle = -Math.PI / 2; }
            else if (dir === 'right') { nx = Math.min(0.93, f.x + 0.078); f.angle = Math.PI / 2; }

            if (nx !== f.x || ny !== f.y) {
              f.fromX = f.x; f.fromY = f.y;
              f.toX = nx; f.toY = ny;
              f.hopT = 0;
              sound.beep(460, 0.04, 'triangle', 0.035);
            }
          }
        }

        // Check frog hit by ANY of the 4 white Pong balls
        if (f.y < BOT_BAR.y - 0.01 && f.y > TOP_BAR.y + TOP_BAR.h) {
          for (let i = 0; i < state.balls.length; i++) {
            const b = state.balls[i];
            const dx = (f.x - b.x) * aspect;
            const dy = f.y - b.y;
            if (dx * dx + dy * dy <= (0.034 + rY) * (0.034 + rY)) {
              resetFrog(true);
              break;
            }
          }
        }

        for (let i = state.bursts.length - 1; i >= 0; i--) {
          const b = state.bursts[i];
          b.life -= dt;
          if (b.life <= 0) state.bursts.splice(i, 1);
          else { b.x += (b.vx / aspect) * dt; b.y += b.vy * dt; }
        }
      }

      function render() {
        const { ctx } = surface;
        const { width, height } = surface.getSize();

        ctx.fillStyle = COLORS.bgMain;
        ctx.fillRect(0, 0, width, height);

        drawTopLilyBar(ctx, width, height, state.occupied, COLORS.playerLime);
        drawBottomBank(ctx, width, height);

        // Two blue AI paddles (left #6D9EEB, right #4285F4 matching Slide 58)
        const pw = state.paddleW * width;
        const ph = state.paddleH * height;
        const lx = state.leftX * width;
        const ly = state.leftY * height;
        drawPolygon(ctx, [[lx, ly], [lx + pw, ly], [lx + pw, ly + ph], [lx, ly + ph]], COLORS.blue2, COLORS.strokeDark, 1);

        const rx = state.rightX * width;
        const ry = state.rightY * height;
        drawPolygon(ctx, [[rx, ry], [rx + pw, ry], [rx + pw, ry + ph], [rx, ry + ph]], COLORS.blue1, COLORS.strokeDark, 1);

        // 4 independent white Pong balls
        for (let i = 0; i < state.balls.length; i++) {
          const b = state.balls[i];
          ctx.beginPath();
          ctx.arc(b.x * width, b.y * height, state.ballR * height, 0, Math.PI * 2);
          ctx.fillStyle = COLORS.white;
          ctx.fill();
          ctx.strokeStyle = COLORS.strokeDark;
          ctx.lineWidth = 1;
          ctx.stroke();
        }

        // Bursts
        for (let i = 0; i < state.bursts.length; i++) {
          const b = state.bursts[i];
          const alpha = Math.max(0, b.life / b.maxLife);
          const r = height * 0.013 * alpha;
          ctx.save();
          ctx.globalAlpha = alpha;
          drawPolygon(
            ctx,
            [[b.x * width, b.y * height - r], [b.x * width + r, b.y * height], [b.x * width, b.y * height + r], [b.x * width - r, b.y * height]],
            b.color,
            null,
            0
          );
          ctx.restore();
        }

        // Yellow player frog
        const f = state.frog;
        const hopArc = f.hopT < 1 ? Math.sin(f.hopT * Math.PI) : 0;
        drawFrog(ctx, f.x * width, f.y * height, height * 0.088, COLORS.playerLime, f.angle, hopArc);

        if (state.winFlashTimer > 0) {
          ctx.save();
          ctx.fillStyle = `rgba(238, 255, 65, ${(state.winFlashTimer * 0.45).toFixed(3)})`;
          ctx.fillRect(0, TOP_BAR.y * height, width, TOP_BAR.h * height);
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
