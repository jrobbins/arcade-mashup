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

  function createInitialPongState() {
    return {
      paddleW: 0.0185,
      paddleH: 0.20,
      playerX: 0.033,
      playerY: 0.28,
      aiX: 0.948,
      aiY: 0.40,
      ballX: 0.660,
      ballY: 0.445,
      ballR: 0.015,
      ballSpeed: 0.56,
      ballVx: -0.52,
      ballVy: 0.20,
      serveTimer: 0.45,
      aiReactionOffset: 0,
      playerPulse: 0,
      aiPulse: 0,
      playerMoveDir: 0,
      aiMoveDir: 0,
      visitHits: 0,
      trail: []
    };
  }

  const TARGET_PLAYER_HITS = 5;

  window.ArcadeMashup.slides.pong = {
    id: 'pong',
    title: 'Pong',
    duration: DEFAULT_SLIDE_DURATION_SEC,
    transition: 'slide-from-right',
    transitionDuration: DEFAULT_TRANSITION_DURATION_SEC,
    stateVarName: 'pongState',

    mount(mainEl, handoff) {
      if (!window.pongState) {
        window.pongState = createInitialPongState();
      }
      const state = window.pongState;
      state.visitHits = 0;
      if (handoff) {
        if (typeof handoff.ballX === 'number') state.ballX = handoff.ballX;
        if (typeof handoff.ballY === 'number') state.ballY = handoff.ballY;
        if (typeof handoff.playerY === 'number') state.playerY = handoff.playerY;
        if (typeof handoff.aiY === 'number') state.aiY = handoff.aiY;
        if (typeof handoff.ballVx === 'number' && typeof handoff.ballVy === 'number') {
          state.ballVx = handoff.ballVx;
          state.ballVy = handoff.ballVy;
          state.ballSpeed = typeof handoff.ballSpeed === 'number'
            ? handoff.ballSpeed
            : Math.max(0.45, Math.min(1.08, Math.hypot(handoff.ballVx, handoff.ballVy)));
          state.serveTimer = typeof handoff.serveTimer === 'number' ? handoff.serveTimer : 0;
        } else {
          state.ballSpeed = 0.56;
          state.ballVx = -0.52;
          state.ballVy = 0.20;
          state.serveTimer = 0.25;
        }
        state.trail = [];
      }
      const surface = createHiDPICanvas(mainEl);

      function resetBall(serveDirection) {
        state.ballX = 0.5;
        state.ballY = 0.25 + Math.random() * 0.5;
        state.ballSpeed = 0.56;
        const angle = Math.random() * 0.55 - 0.275;
        state.ballVx = Math.cos(angle) * state.ballSpeed * serveDirection;
        state.ballVy = Math.sin(angle) * state.ballSpeed * 1.4;
        state.serveTimer = 0.5;
        state.aiReactionOffset = (Math.random() - 0.5) * 0.07;
        state.trail = [];
      }

      function update(dt) {
        const { width, height } = surface.getSize();
        const aspect = width / height;

        // Decay impact pulses
        state.playerPulse = Math.max(0, state.playerPulse - dt * 5);
        state.aiPulse = Math.max(0, state.aiPulse - dt * 5);

        // User controls yellow left paddle (Arrow keys or W/S)
        const playerSpeed = 0.82;
        state.playerMoveDir = 0;
        if (keys.ArrowUp || codeDown.KeyW) {
          state.playerY -= playerSpeed * dt;
          state.playerMoveDir = -1;
        }
        if (keys.ArrowDown || codeDown.KeyS) {
          state.playerY += playerSpeed * dt;
          state.playerMoveDir = 1;
        }
        state.playerY = Math.max(0.015, Math.min(1 - state.paddleH - 0.015, state.playerY));

        // Computer controls blue right paddle
        const prevAiY = state.aiY;
        const aiCenter = state.aiY + state.paddleH / 2;
        const targetY = state.ballVx > 0 ? state.ballY + state.aiReactionOffset : 0.5;
        const diff = targetY - aiCenter;
        const aiMaxSpeed = 0.58;
        if (Math.abs(diff) > 0.012) {
          const step = Math.sign(diff) * Math.min(Math.abs(diff) * 6, aiMaxSpeed) * dt;
          state.aiY += step;
        }
        state.aiY = Math.max(0.015, Math.min(1 - state.paddleH - 0.015, state.aiY));
        state.aiMoveDir = Math.sign(state.aiY - prevAiY);

        if (state.serveTimer > 0) {
          if (justPressed.Space) {
            state.serveTimer = 0;
          } else {
            state.serveTimer = Math.max(0, state.serveTimer - dt);
            return;
          }
        }

        const rY = state.ballR;
        const rX = state.ballR / aspect;

        state.trail.push({ x: state.ballX, y: state.ballY });
        if (state.trail.length > 6) state.trail.shift();

        state.ballX += state.ballVx * dt;
        state.ballY += state.ballVy * dt;

        // Top and bottom walls
        if (state.ballY - rY < 0) {
          state.ballY = rY;
          state.ballVy = Math.abs(state.ballVy);
          sound.beep(320, 0.045, 'square', 0.04);
        } else if (state.ballY + rY > 1) {
          state.ballY = 1 - rY;
          state.ballVy = -Math.abs(state.ballVy);
          sound.beep(320, 0.045, 'square', 0.04);
        }

        // Player yellow paddle bounce
        const pRight = state.playerX + state.paddleW;
        if (
          state.ballVx < 0 &&
          state.ballX - rX <= pRight &&
          state.ballX + rX >= state.playerX &&
          state.ballY + rY >= state.playerY &&
          state.ballY - rY <= state.playerY + state.paddleH
        ) {
          state.ballX = pRight + rX;
          const hitNorm = (state.ballY - (state.playerY + state.paddleH / 2)) / (state.paddleH / 2);
          const clamped = Math.max(-1, Math.min(1, hitNorm));
          state.ballSpeed = Math.min(1.08, state.ballSpeed + 0.035);
          const bounceAngle = clamped * Math.PI * 0.34;
          state.ballVx = Math.cos(bounceAngle) * state.ballSpeed;
          state.ballVy = Math.sin(bounceAngle) * state.ballSpeed * aspect * 0.72;
          state.aiReactionOffset = (Math.random() - 0.5) * 0.09;
          state.playerPulse = 1;
          state.visitHits = (state.visitHits || 0) + 1;
          sound.beep(520, 0.055, 'square', 0.05);
        }

        // Computer blue paddle bounce
        const aiLeft = state.aiX;
        if (
          state.ballVx > 0 &&
          state.ballX + rX >= aiLeft &&
          state.ballX - rX <= state.aiX + state.paddleW &&
          state.ballY + rY >= state.aiY &&
          state.ballY - rY <= state.aiY + state.paddleH
        ) {
          state.ballX = aiLeft - rX;
          const hitNorm = (state.ballY - (state.aiY + state.paddleH / 2)) / (state.paddleH / 2);
          const clamped = Math.max(-1, Math.min(1, hitNorm));
          state.ballSpeed = Math.min(1.08, state.ballSpeed + 0.035);
          const bounceAngle = clamped * Math.PI * 0.34;
          state.ballVx = -Math.cos(bounceAngle) * state.ballSpeed;
          state.ballVy = Math.sin(bounceAngle) * state.ballSpeed * aspect * 0.72;
          state.aiPulse = 1;
          sound.beep(440, 0.055, 'square', 0.05);
        }

        // Seamless re-serve if ball exits left or right (no scores tracked)
        if (state.ballX + rX < 0) {
          sound.beep(180, 0.14, 'sawtooth', 0.045);
          resetBall(1);
        } else if (state.ballX - rX > 1) {
          sound.beep(660, 0.11, 'triangle', 0.05);
          resetBall(-1);
        }
      }

      function drawPaddlePolygon(ctx, x, y, w, h, pulse, moveDir, faceSign, fill) {
        // Subtle flex/skew animation when moving or bouncing
        const flex = pulse * w * 0.25 * faceSign;
        const tilt = moveDir * h * 0.025;
        const pts = [
          [x + (faceSign < 0 ? -flex : 0), y + tilt],
          [x + w + (faceSign > 0 ? flex : 0), y - tilt],
          [x + w + (faceSign > 0 ? flex : 0), y + h - tilt],
          [x + (faceSign < 0 ? -flex : 0), y + h + tilt]
        ];
        drawPolygon(ctx, pts, fill, COLORS.strokeDark, 1);
      }

      function render() {
        const { ctx } = surface;
        const { width, height } = surface.getSize();

        ctx.fillStyle = COLORS.bgMain;
        ctx.fillRect(0, 0, width, height);

        // Center vertical dashed line
        ctx.save();
        ctx.strokeStyle = COLORS.accentTeal;
        ctx.lineWidth = Math.max(2, width * 0.0022);
        ctx.setLineDash([height * 0.022, height * 0.018]);
        ctx.beginPath();
        ctx.moveTo(width * 0.464, 0);
        ctx.lineTo(width * 0.464, height);
        ctx.stroke();
        ctx.restore();

        // Yellow player paddle polygon (left)
        const pw = state.paddleW * width;
        const ph = state.paddleH * height;
        drawPaddlePolygon(
          ctx,
          state.playerX * width,
          state.playerY * height,
          pw,
          ph,
          state.playerPulse,
          state.playerMoveDir,
          1,
          COLORS.playerYellow
        );

        // Blue computer paddle polygon (right)
        drawPaddlePolygon(
          ctx,
          state.aiX * width,
          state.aiY * height,
          pw,
          ph,
          state.aiPulse,
          state.aiMoveDir,
          -1,
          COLORS.blue1
        );

        // Motion trail echo
        const br = state.ballR * height;
        for (let i = 0; i < state.trail.length; i++) {
          const frac = (i + 1) / (state.trail.length + 1);
          ctx.beginPath();
          ctx.arc(state.trail[i].x * width, state.trail[i].y * height, br * (0.4 + frac * 0.45), 0, Math.PI * 2);
          ctx.fillStyle = `rgba(255, 255, 255, ${(frac * 0.16).toFixed(3)})`;
          ctx.fill();
        }

        // White ball
        const bx = state.ballX * width;
        const by = state.ballY * height;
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
          const hits = state.visitHits || 0;
          return {
            progress: Math.min(1, hits / TARGET_PLAYER_HITS),
            completed: hits >= TARGET_PLAYER_HITS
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
