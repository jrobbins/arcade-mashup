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

  function pickValidTargetBay(startBay, occupied, reserved) {
    // Must be unoccupied AND not directly above its starting position
    const open = [];
    const openUnreserved = [];
    for (let i = 0; i < 5; i++) {
      if (i === startBay) continue;
      if (!occupied[i]) {
        open.push(i);
        if (!reserved.has(i)) openUnreserved.push(i);
      }
    }
    const pool = openUnreserved.length > 0 ? openUnreserved : open;
    if (pool.length === 0) return -1;
    return pool[Math.floor(Math.random() * pool.length)];
  }

  function spawnFrogWave(occupied, lilyBays) {
    const frogs = [];
    const reserved = new Set();
    for (let i = 0; i < 5; i++) {
      const targetBay = pickValidTargetBay(i, occupied, reserved);
      if (targetBay === -1) continue;
      reserved.add(targetBay);
      frogs.push({
        startBay: i,
        targetBay,
        x: lilyBays[i],
        y: 0.926,
        fromX: lilyBays[i],
        fromY: 0.926,
        toX: lilyBays[i],
        toY: 0.926,
        hopT: 1,
        angle: 0,
        waitTimer: 0.4 + i * 0.55 + Math.random() * 0.35
      });
    }
    return frogs;
  }

  function createInitialState(lilyBays) {
    const occupied = [false, false, false, false, false];
    return {
      occupied,
      frogs: spawnFrogWave(occupied, lilyBays),
      paddleW: 0.0185,
      paddleH: 0.19,
      leftX: 0.033,
      leftY: 0.28,
      rightX: 0.948,
      rightY: 0.40,
      ballX: 0.71,
      ballY: 0.445,
      ballR: 0.015,
      ballSpeed: 0.56,
      ballVx: -0.52,
      ballVy: 0.19,
      serveTimer: 0.35,
      bursts: [],
      resetFlashTimer: 0
    };
  }

  window.ArcadeMashup.slides.pongFrogger = {
    id: 'pong-frogger',
    title: 'Pong & Frogger',
    duration: DEFAULT_SLIDE_DURATION_SEC,
    transition: 'slide-from-right',
    transitionDuration: DEFAULT_TRANSITION_DURATION_SEC,
    stateVarName: 'pongFroggerState',

    mount(mainEl) {
      const { LILY_BAYS, TOP_BAR, BOT_BAR, drawFrog, drawTopLilyBar, drawBottomBank } =
        window.ArcadeMashup.froggerShared;

      if (!window.pongFroggerState) {
        window.pongFroggerState = createInitialState(LILY_BAYS);
      }
      const state = window.pongFroggerState;
      const surface = createHiDPICanvas(mainEl);

      function spawnBurst(x, y, color, count = 8) {
        for (let i = 0; i < count; i++) {
          const a = (Math.PI * 2 * i) / count + Math.random() * 0.3;
          const spd = 0.08 + Math.random() * 0.12;
          state.bursts.push({
            x, y,
            vx: Math.cos(a) * spd,
            vy: Math.sin(a) * spd,
            life: 0.36,
            maxLife: 0.36,
            color
          });
        }
      }

      function resetBall(dir) {
        state.ballX = 0.5;
        state.ballY = 0.3 + Math.random() * 0.4;
        state.ballSpeed = 0.56;
        const a = (Math.random() - 0.5) * 0.55;
        state.ballVx = Math.cos(a) * state.ballSpeed * dir;
        state.ballVy = Math.sin(a) * state.ballSpeed * 1.35;
        state.serveTimer = 0.45;
      }

      function update(dt) {
        const { width, height } = surface.getSize();
        const aspect = width / height;

        state.resetFlashTimer = Math.max(0, state.resetFlashTimer - dt);

        const arenaTop = TOP_BAR.y + TOP_BAR.h + 0.01;
        const arenaBot = BOT_BAR.y - 0.01;
        const paddleSpeed = 0.84;

        // Player controls LEFT yellow paddle with ASWD (W = up, S = down)
        if (codeDown.KeyW) state.leftY -= paddleSpeed * dt;
        if (codeDown.KeyS) state.leftY += paddleSpeed * dt;
        state.leftY = Math.max(arenaTop, Math.min(arenaBot - state.paddleH, state.leftY));

        // Player controls RIGHT yellow paddle with Arrow keys (ArrowUp / ArrowDown)
        if (keys.ArrowUp) state.rightY -= paddleSpeed * dt;
        if (keys.ArrowDown) state.rightY += paddleSpeed * dt;
        state.rightY = Math.max(arenaTop, Math.min(arenaBot - state.paddleH, state.rightY));

        // Update computer-controlled blue frogs seeking unoccupied non-direct lily pads
        for (let i = state.frogs.length - 1; i >= 0; i--) {
          const frog = state.frogs[i];

          // Re-validate target lily pad if another frog just occupied it
          if (frog.targetBay === -1 || state.occupied[frog.targetBay]) {
            const reserved = new Set(state.frogs.filter((o) => o !== frog && o.targetBay >= 0).map((o) => o.targetBay));
            frog.targetBay = pickValidTargetBay(frog.startBay, state.occupied, reserved);
            if (frog.targetBay === -1) {
              // No legal non-direct lily pad left -> remove frog cleanly
              state.frogs.splice(i, 1);
              continue;
            }
          }

          if (frog.hopT < 1) {
            frog.hopT = Math.min(1, frog.hopT + dt / 0.24);
            frog.x = frog.fromX + (frog.toX - frog.fromX) * frog.hopT;
            frog.y = frog.fromY + (frog.toY - frog.fromY) * frog.hopT;
            if (frog.hopT >= 1) {
              frog.x = frog.toX;
              frog.y = frog.toY;
              // Reached target lily pad!
              if (frog.y <= TOP_BAR.y + TOP_BAR.h + 0.01) {
                if (!state.occupied[frog.targetBay]) {
                  state.occupied[frog.targetBay] = true;
                  sound.beep(380, 0.08, 'triangle', 0.04);
                }
                state.frogs.splice(i, 1);
              }
            }
          } else {
            frog.waitTimer -= dt;
            if (frog.waitTimer <= 0) {
              const targetX = LILY_BAYS[frog.targetBay];
              const targetY = TOP_BAR.y + TOP_BAR.h * 0.54;
              const dx = targetX - frog.x;
              const dy = targetY - frog.y;
              const dist = Math.hypot(dx, dy) || 0.001;
              const hopLen = Math.min(dist, 0.095);
              frog.fromX = frog.x;
              frog.fromY = frog.y;
              frog.toX = frog.x + (dx / dist) * hopLen;
              frog.toY = frog.y + (dy / dist) * hopLen;
              // Orient frog toward hop vector (angle 0 = up / -Y)
              frog.angle = Math.atan2(dx, -dy);
              frog.hopT = 0;
              frog.waitTimer = 0.45 + Math.random() * 0.35;
            }
          }
        }

        // Update white Pong ball
        const rY = state.ballR;
        const rX = state.ballR / aspect;
        if (state.serveTimer > 0) {
          if (justPressed.Space) state.serveTimer = 0;
          else state.serveTimer = Math.max(0, state.serveTimer - dt);
        } else {
          state.ballX += state.ballVx * dt;
          state.ballY += state.ballVy * dt;

          if (state.ballY - rY < arenaTop) {
            state.ballY = arenaTop + rY;
            state.ballVy = Math.abs(state.ballVy);
            sound.beep(320, 0.04, 'square', 0.035);
          } else if (state.ballY + rY > arenaBot) {
            state.ballY = arenaBot - rY;
            state.ballVy = -Math.abs(state.ballVy);
            sound.beep(320, 0.04, 'square', 0.035);
          }

          // Left yellow paddle bounce
          if (
            state.ballVx < 0 &&
            state.ballX - rX <= state.leftX + state.paddleW &&
            state.ballX + rX >= state.leftX &&
            state.ballY + rY >= state.leftY &&
            state.ballY - rY <= state.leftY + state.paddleH
          ) {
            state.ballX = state.leftX + state.paddleW + rX;
            const hitNorm = Math.max(-1, Math.min(1, (state.ballY - (state.leftY + state.paddleH / 2)) / (state.paddleH / 2)));
            state.ballSpeed = Math.min(0.98, state.ballSpeed + 0.025);
            const a = hitNorm * Math.PI * 0.34;
            state.ballVx = Math.cos(a) * state.ballSpeed;
            state.ballVy = Math.sin(a) * state.ballSpeed * aspect * 0.72;
            sound.beep(520, 0.05, 'square', 0.045);
          }

          // Right yellow paddle bounce
          if (
            state.ballVx > 0 &&
            state.ballX + rX >= state.rightX &&
            state.ballX - rX <= state.rightX + state.paddleW &&
            state.ballY + rY >= state.rightY &&
            state.ballY - rY <= state.rightY + state.paddleH
          ) {
            state.ballX = state.rightX - rX;
            const hitNorm = Math.max(-1, Math.min(1, (state.ballY - (state.rightY + state.paddleH / 2)) / (state.paddleH / 2)));
            state.ballSpeed = Math.min(0.98, state.ballSpeed + 0.025);
            const a = hitNorm * Math.PI * 0.34;
            state.ballVx = -Math.cos(a) * state.ballSpeed;
            state.ballVy = Math.sin(a) * state.ballSpeed * aspect * 0.72;
            sound.beep(480, 0.05, 'square', 0.045);
          }

          // Hitting a blue frog with the ball removes that frog!
          for (let i = state.frogs.length - 1; i >= 0; i--) {
            const frog = state.frogs[i];
            const dx = (frog.x - state.ballX) * aspect;
            const dy = frog.y - state.ballY;
            if (dx * dx + dy * dy <= (0.042 + rY) * (0.042 + rY)) {
              spawnBurst(frog.x, frog.y, COLORS.frogBlue, 8);
              state.frogs.splice(i, 1);
              sound.beep(720, 0.075, 'triangle', 0.05);
            }
          }

          if (state.ballX + rX < 0) {
            sound.beep(180, 0.13, 'sawtooth', 0.045);
            resetBall(1);
          } else if (state.ballX - rX > 1) {
            sound.beep(180, 0.13, 'sawtooth', 0.045);
            resetBall(-1);
          }
        }

        // If all 5 lily pads are occupied OR no active frogs remain, seamlessly start next wave
        const allOccupied = state.occupied.every(Boolean);
        if (allOccupied || state.frogs.length === 0) {
          if (allOccupied) {
            state.occupied = [false, false, false, false, false];
            state.resetFlashTimer = 0.35;
          }
          state.frogs = spawnFrogWave(state.occupied, LILY_BAYS);
          if (state.frogs.length === 0) {
            state.occupied = [false, false, false, false, false];
            state.frogs = spawnFrogWave(state.occupied, LILY_BAYS);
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

        drawTopLilyBar(ctx, width, height, state.occupied, COLORS.frogBlue);
        drawBottomBank(ctx, width, height);

        // Both paddles are YELLOW (#EEFF41) because user controls both!
        const pw = state.paddleW * width;
        const ph = state.paddleH * height;
        const lx = state.leftX * width;
        const ly = state.leftY * height;
        drawPolygon(ctx, [[lx, ly], [lx + pw, ly], [lx + pw, ly + ph], [lx, ly + ph]], COLORS.playerLime, COLORS.strokeDark, 1);

        const rx = state.rightX * width;
        const ry = state.rightY * height;
        drawPolygon(ctx, [[rx, ry], [rx + pw, ry], [rx + pw, ry + ph], [rx, ry + ph]], COLORS.playerLime, COLORS.strokeDark, 1);

        // White Pong ball
        ctx.beginPath();
        ctx.arc(state.ballX * width, state.ballY * height, state.ballR * height, 0, Math.PI * 2);
        ctx.fillStyle = COLORS.white;
        ctx.fill();
        ctx.strokeStyle = COLORS.strokeDark;
        ctx.lineWidth = 1;
        ctx.stroke();

        // Blue computer-controlled frogs (#4A86E8 matching Slide 26)
        for (let i = 0; i < state.frogs.length; i++) {
          const frog = state.frogs[i];
          const hopArc = frog.hopT < 1 ? Math.sin(frog.hopT * Math.PI) : 0;
          drawFrog(ctx, frog.x * width, frog.y * height, height * 0.088, COLORS.frogBlue, frog.angle, hopArc);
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

        if (state.resetFlashTimer > 0) {
          ctx.save();
          ctx.fillStyle = `rgba(74, 134, 232, ${(state.resetFlashTimer * 0.5).toFixed(3)})`;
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
