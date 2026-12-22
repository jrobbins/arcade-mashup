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

  // Fixed Sun at center of screen + 3 planets in nearly circular orbits matching Slide 48
  const SUN = {
    x: 0.482,
    y: 0.445,
    radiusH: 0.038,
    mass: 0.044, // Dominant central gravitational pull
    softening: 0.072
  };

  function createPlanets() {
    // 3 nearly circular orbits matching Slide 48's concentric teal rings & mauve planets (#D5A6BD)
    return [
      {
        rxH: 0.090,
        ryH: 0.086,
        tilt: 0.08,
        angle: Math.PI * 0.52,
        omega: 1.55,
        radiusH: 0.0155,
        mass: 0.012,
        softening: 0.045,
        color: COLORS.bldgMauve
      },
      {
        rxH: 0.192,
        ryH: 0.182,
        tilt: -0.10,
        angle: Math.PI * 0.35,
        omega: 0.96,
        radiusH: 0.0165,
        mass: 0.015,
        softening: 0.048,
        color: COLORS.bldgMauve
      },
      {
        rxH: 0.282,
        ryH: 0.266,
        tilt: -0.22,
        angle: -Math.PI * 0.32,
        omega: 0.62,
        radiusH: 0.023,
        mass: 0.024,
        softening: 0.055,
        color: COLORS.bldgMauve
      }
    ];
  }

  function getPlanetPos(planet, aspect) {
    const lx = Math.cos(planet.angle) * planet.rxH;
    const ly = Math.sin(planet.angle) * planet.ryH;
    const cosT = Math.cos(planet.tilt);
    const sinT = Math.sin(planet.tilt);
    const rx = lx * cosT - ly * sinT;
    const ry = lx * sinT + ly * cosT;
    return {
      x: SUN.x + rx / aspect,
      y: SUN.y + ry
    };
  }

  function createInitialState() {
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
      ballSpeed: 0.58,
      ballVx: -0.54,
      ballVy: 0.16,
      serveTimer: 0.45,
      aiReactionOffset: 0,
      playerPulse: 0,
      aiPulse: 0,
      planets: createPlanets(),
      sunPhase: 0,
      trail: [],
      centerTrapTimer: 0
    };
  }

  function drawSunStar(ctx, cx, cy, outerR, phase) {
    const points = 12;
    const innerR = outerR * 0.62;
    const pts = [];
    for (let i = 0; i < points * 2; i++) {
      const a = phase + (Math.PI * i) / points;
      const r = i % 2 === 0 ? outerR : innerR;
      pts.push([cx + Math.cos(a) * r, cy + Math.sin(a) * r]);
    }
    drawPolygon(ctx, pts, COLORS.cream, COLORS.strokeDark, 1);
  }

  window.ArcadeMashup.slides.pongSolarSystem = {
    id: 'pong-solar-system',
    title: 'Pong in a solar system',
    duration: DEFAULT_SLIDE_DURATION_SEC,
    transition: 'slide-from-right',
    transitionDuration: DEFAULT_TRANSITION_DURATION_SEC,
    stateVarName: 'pongSolarSystemState',

    mount(mainEl) {
      if (!window.pongSolarSystemState) {
        window.pongSolarSystemState = createInitialState();
      }
      const state = window.pongSolarSystemState;
      const surface = createHiDPICanvas(mainEl);

      function resetBall(serveDirection) {
        state.ballX = serveDirection > 0 ? 0.18 : 0.82;
        state.ballY = 0.22 + Math.random() * 0.56;
        state.ballSpeed = 0.58;
        const angle = (Math.random() - 0.5) * 0.55;
        state.ballVx = Math.cos(angle) * state.ballSpeed * serveDirection;
        state.ballVy = Math.sin(angle) * state.ballSpeed * 1.25;
        state.serveTimer = 0.45;
        state.aiReactionOffset = (Math.random() - 0.5) * 0.08;
        state.trail = [];
        state.centerTrapTimer = 0;
      }

      function update(dt) {
        const { width, height } = surface.getSize();
        const aspect = width / height;

        state.playerPulse = Math.max(0, state.playerPulse - dt * 5);
        state.aiPulse = Math.max(0, state.aiPulse - dt * 5);
        state.sunPhase += dt * 0.22;

        // Orbit the 3 planets smoothly around the fixed sun
        for (let i = 0; i < state.planets.length; i++) {
          state.planets[i].angle += state.planets[i].omega * dt;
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
          state.aiY += Math.sign(diff) * Math.min(Math.abs(diff) * 5.8, 0.58) * dt;
        }
        state.aiY = Math.max(0.015, Math.min(1 - state.paddleH - 0.015, state.aiY));

        if (state.serveTimer > 0) {
          if (justPressed.Space) state.serveTimer = 0;
          else {
            state.serveTimer = Math.max(0, state.serveTimer - dt);
            return;
          }
        }

        // Precompute planet world positions for gravity integration
        const bodies = [{ x: SUN.x, y: SUN.y, mass: SUN.mass, softening: SUN.softening }];
        for (let i = 0; i < state.planets.length; i++) {
          const pl = state.planets[i];
          const pos = getPlanetPos(pl, aspect);
          bodies.push({ x: pos.x, y: pos.y, mass: pl.mass, softening: pl.softening });
        }

        const rY = state.ballR;
        const rX = state.ballR / aspect;
        const substeps = 4;
        const subDt = dt / substeps;

        for (let step = 0; step < substeps; step++) {
          // Gravitational acceleration from the fixed sun and all 3 orbiting planets (ball never collides with them!)
          let axH = 0;
          let ayH = 0;
          for (let bi = 0; bi < bodies.length; bi++) {
            const b = bodies[bi];
            const dxH = (b.x - state.ballX) * aspect;
            const dyH = b.y - state.ballY;
            const distSq = dxH * dxH + dyH * dyH + b.softening * b.softening;
            const invDist3 = 1 / (distSq * Math.sqrt(distSq));
            axH += b.mass * dxH * invDist3;
            ayH += b.mass * dyH * invDist3;
          }

          // Integrate velocity in height-normalized units and softly bound speed to stay playable
          let vxH = state.ballVx * aspect + axH * subDt;
          let vyH = state.ballVy + ayH * subDt;
          const spdH = Math.hypot(vxH, vyH);
          const minSpdH = 0.52;
          const maxSpdH = 1.48;
          if (spdH > maxSpdH) {
            vxH = (vxH * maxSpdH) / spdH;
            vyH = (vyH * maxSpdH) / spdH;
          } else if (spdH < minSpdH && spdH > 0.0001) {
            vxH = (vxH * minSpdH) / spdH;
            vyH = (vyH * minSpdH) / spdH;
          }

          state.ballVx = vxH / aspect;
          state.ballVy = vyH;
          state.ballX += state.ballVx * subDt;
          state.ballY += state.ballVy * subDt;

          // Guard against permanent orbit capture around the sun: nudge ball back into rally after 3s in center
          if (state.ballX > 0.22 && state.ballX < 0.78) {
            state.centerTrapTimer += subDt;
            if (state.centerTrapTimer > 3.2) {
              const dir = state.ballVx >= 0 ? 1 : -1;
              state.ballVx += dir * 0.45 * subDt;
            }
          } else {
            state.centerTrapTimer = 0;
          }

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
            state.ballSpeed = Math.min(0.95, state.ballSpeed + 0.025);
            const bounceAngle = hitNorm * Math.PI * 0.34;
            state.ballVx = Math.cos(bounceAngle) * state.ballSpeed;
            state.ballVy = Math.sin(bounceAngle) * state.ballSpeed * aspect * 0.72;
            state.playerPulse = 1;
            state.centerTrapTimer = 0;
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
            state.ballSpeed = Math.min(0.95, state.ballSpeed + 0.025);
            const bounceAngle = hitNorm * Math.PI * 0.34;
            state.ballVx = -Math.cos(bounceAngle) * state.ballSpeed;
            state.ballVy = Math.sin(bounceAngle) * state.ballSpeed * aspect * 0.72;
            state.aiPulse = 1;
            state.centerTrapTimer = 0;
            sound.beep(440, 0.05, 'square', 0.045);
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

        // Record short glowing trail so gravitational curves are clearly visible
        state.trail.push({ x: state.ballX, y: state.ballY });
        if (state.trail.length > 26) {
          state.trail.shift();
        }
      }

      function render() {
        const { ctx } = surface;
        const { width, height } = surface.getSize();
        const aspect = width / height;

        ctx.fillStyle = COLORS.bgMain;
        ctx.fillRect(0, 0, width, height);

        const sunX = SUN.x * width;
        const sunY = SUN.y * height;

        // Draw 3 nearly circular teal orbit rings matching Slide 48 (#0097A7)
        ctx.save();
        ctx.strokeStyle = COLORS.accentTeal;
        for (let i = 0; i < state.planets.length; i++) {
          const pl = state.planets[i];
          ctx.lineWidth = i === 2 ? 2.2 : 1.6;
          ctx.beginPath();
          ctx.ellipse(sunX, sunY, pl.rxH * height, pl.ryH * height, pl.tilt, 0, Math.PI * 2);
          ctx.stroke();
        }
        ctx.restore();

        // Subtle curved trajectory trail behind the Pong ball
        if (state.trail.length > 1) {
          ctx.save();
          ctx.lineCap = 'round';
          for (let i = 1; i < state.trail.length; i++) {
            const p0 = state.trail[i - 1];
            const p1 = state.trail[i];
            const alpha = (i / state.trail.length) * 0.32;
            ctx.strokeStyle = `rgba(255, 255, 255, ${alpha.toFixed(3)})`;
            ctx.lineWidth = Math.max(1.2, state.ballR * height * 0.55 * (i / state.trail.length));
            ctx.beginPath();
            ctx.moveTo(p0.x * width, p0.y * height);
            ctx.lineTo(p1.x * width, p1.y * height);
            ctx.stroke();
          }
          ctx.restore();
        }

        // Fixed 12-point star Sun in the center (#FFF2CC matching Slide 48)
        drawSunStar(ctx, sunX, sunY, SUN.radiusH * height, state.sunPhase);

        // 3 orbiting planets (#D5A6BD matching Slide 48)
        for (let i = 0; i < state.planets.length; i++) {
          const pl = state.planets[i];
          const pos = getPlanetPos(pl, aspect);
          ctx.beginPath();
          ctx.arc(pos.x * width, pos.y * height, pl.radiusH * height, 0, Math.PI * 2);
          ctx.fillStyle = pl.color;
          ctx.fill();
          ctx.strokeStyle = COLORS.strokeDark;
          ctx.lineWidth = 1;
          ctx.stroke();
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

        // White Pong ball (rendered on top so it glides cleanly over sun & planets without colliding)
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
