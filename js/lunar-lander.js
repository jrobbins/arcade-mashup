(() => {
  'use strict';

  const {
    COLORS,
    DEFAULT_SLIDE_DURATION_SEC,
    DEFAULT_TRANSITION_DURATION_SEC,
    keys,
    codeDown,
    sound,
    createHiDPICanvas,
    drawPolygon
  } = window.ArcadeMashup;

  const GROUND_Y = 0.916;
  const GROUND_BAR_H = 0.052;
  const BASES = [
    { cx: 0.155, topY: 0.822, wTop: 0.052, wBot: 0.080 },
    { cx: 0.478, topY: 0.793, wTop: 0.075, wBot: 0.115 },
    { cx: 0.822, topY: 0.847, wTop: 0.052, wBot: 0.080 }
  ];

  // Weak lunar gravity tuned so an untouched drop from y=0.15 takes ~6 seconds before crashing
  const GRAVITY = 0.034;
  const THRUST = 0.115;
  const ROT_SPEED = 2.8;
  // Convert normalized vy to meters/second (1.0 norm/s = 40 m/s -> g ≈ 1.36 m/s²)
  const MPS_SCALE = 40;
  const SAFE_LANDING_MPS = 4.5; // <= 4.5 m/s -> green (safe landing)
  const HARD_LANDING_MPS = 7.2; // 4.5..7.2 m/s -> orange (hard landing); > 7.2 m/s -> red (crash)

  function drawLunarTerrain(ctx, width, height, yOffsetPx = 0) {
    ctx.save();
    if (yOffsetPx !== 0) {
      ctx.translate(0, yOffsetPx);
    }

    // 3 red trapezoid hills / future missile bases (#CC0000 matching Slides 6 & 7)
    for (let i = 0; i < BASES.length; i++) {
      const b = BASES[i];
      const cx = b.cx * width;
      const topY = b.topY * height;
      const botY = GROUND_Y * height + 4;
      const halfTop = (b.wTop * width) / 2;
      const halfBot = (b.wBot * width) / 2;
      drawPolygon(
        ctx,
        [
          [cx - halfTop, topY],
          [cx + halfTop, topY],
          [cx + halfBot, botY],
          [cx - halfBot, botY]
        ],
        COLORS.redBase,
        null,
        0
      );
    }

    // Red ground bar (#CC0000)
    const barMargin = width * 0.01;
    const barH = height * GROUND_BAR_H;
    drawPolygon(
      ctx,
      [
        [barMargin, GROUND_Y * height],
        [width - barMargin, GROUND_Y * height],
        [width - barMargin, GROUND_Y * height + barH],
        [barMargin, GROUND_Y * height + barH]
      ],
      COLORS.redBase,
      null,
      0
    );

    ctx.restore();
  }

  // Exact terrain surface height & flatness query at normalized x
  function getSurfaceAt(nx) {
    for (let i = 0; i < BASES.length; i++) {
      const b = BASES[i];
      const leftBot = b.cx - b.wBot / 2;
      const leftTop = b.cx - b.wTop / 2;
      const rightTop = b.cx + b.wTop / 2;
      const rightBot = b.cx + b.wBot / 2;

      if (nx >= leftTop && nx <= rightTop) {
        return { y: b.topY, flat: true, padIndex: i };
      }
      if (nx >= leftBot && nx < leftTop) {
        const f = (nx - leftBot) / (leftTop - leftBot);
        return { y: GROUND_Y + (b.topY - GROUND_Y) * f, flat: false, padIndex: -1 };
      }
      if (nx > rightTop && nx <= rightBot) {
        const f = (nx - rightTop) / (rightBot - rightTop);
        return { y: b.topY + (GROUND_Y - b.topY) * f, flat: false, padIndex: -1 };
      }
    }
    return { y: GROUND_Y, flat: true, padIndex: -1 };
  }

  function createInitialLunarLanderState() {
    return {
      ship: {
        x: 0.14,
        y: 0.15,
        vx: 0.065,
        vy: 0,
        angle: 0,
        thrusting: false,
        thrustPhase: 0
      },
      startY: 0.15,
      outcome: null, // null | 'landed' | 'crashed'
      landedPadIndex: -1,
      settleTimer: 0,
      thrustSoundTimer: 0,
      sparks: []
    };
  }

  window.ArcadeMashup.slides.lunarLander = {
    id: 'lunar-lander',
    title: 'Lunar Lander',
    duration: DEFAULT_SLIDE_DURATION_SEC,
    transition: 'slide-from-right',
    transitionDuration: DEFAULT_TRANSITION_DURATION_SEC,
    stateVarName: 'lunarLanderState',
    GROUND_Y,
    GROUND_BAR_H,
    BASES,
    getSurfaceAt,
    drawLunarTerrain,

    mount(mainEl, handoff) {
      if (!window.lunarLanderState) {
        window.lunarLanderState = createInitialLunarLanderState();
      }
      const state = window.lunarLanderState;

      // Reset round if arriving via handoff or if previous visit already ended
      if (handoff && handoff.ship) {
        state.ship.x = handoff.ship.x;
        state.ship.y = handoff.ship.y;
        state.ship.vx = handoff.ship.vx;
        state.ship.vy = handoff.ship.vy || 0;
        state.ship.angle = handoff.ship.angle;
        state.ship.thrusting = false;
        state.startY = handoff.ship.y;
        state.outcome = null;
        state.landedPadIndex = -1;
        state.settleTimer = 0;
        state.sparks = [];
      } else if (state.outcome !== null) {
        const fresh = createInitialLunarLanderState();
        Object.assign(state, fresh);
      }

      const surface = createHiDPICanvas(mainEl);

      function spawnSparks(x, y, color, count = 14) {
        for (let i = 0; i < count; i++) {
          const a = (Math.PI * 2 * i) / count + Math.random() * 0.35;
          const spd = 0.07 + Math.random() * 0.18;
          state.sparks.push({
            x,
            y,
            vx: Math.cos(a) * spd,
            vy: Math.sin(a) * spd - 0.05,
            size: 0.011 + Math.random() * 0.01,
            life: 0.45,
            maxLife: 0.45,
            color
          });
        }
      }

      function update(dt) {
        const { width, height } = surface.getSize();
        const aspect = width / height;
        const ship = state.ship;

        // Update explosion / touchdown sparks
        for (let i = state.sparks.length - 1; i >= 0; i--) {
          const s = state.sparks[i];
          s.life -= dt;
          if (s.life <= 0) {
            state.sparks.splice(i, 1);
          } else {
            s.x += (s.vx / aspect) * dt;
            s.y += s.vy * dt;
            s.vy += 0.25 * dt;
          }
        }

        if (state.outcome !== null) {
          state.settleTimer = Math.max(0, state.settleTimer - dt);
          return;
        }

        // Rotate ship (ArrowLeft/ArrowRight or A/D)
        if (keys.ArrowLeft || codeDown.KeyA) ship.angle -= ROT_SPEED * dt;
        if (keys.ArrowRight || codeDown.KeyD) ship.angle += ROT_SPEED * dt;

        // Main thruster (ArrowUp, W, or Spacebar)
        ship.thrusting = Boolean(keys.ArrowUp || codeDown.KeyW || keys.Space);
        if (ship.thrusting) {
          ship.vx += (Math.cos(ship.angle) * THRUST / aspect) * dt;
          ship.vy += Math.sin(ship.angle) * THRUST * dt;
          ship.thrustPhase += dt * 38;
          state.thrustSoundTimer -= dt;
          if (state.thrustSoundTimer <= 0) {
            sound.beep(115, 0.05, 'sawtooth', 0.025);
            state.thrustSoundTimer = 0.07;
          }
        } else {
          state.thrustSoundTimer = 0;
        }

        // Lunar gravity
        ship.vy += GRAVITY * dt;

        // Gentle speed cap
        ship.vx = Math.max(-0.55, Math.min(0.55, ship.vx));
        ship.vy = Math.max(-0.55, Math.min(0.65, ship.vy));

        ship.x += ship.vx * dt;
        ship.y += ship.vy * dt;

        // Keep ship within side & top bounds
        if (ship.x < 0.03) {
          ship.x = 0.03;
          ship.vx = Math.abs(ship.vx) * 0.4;
        } else if (ship.x > 0.97) {
          ship.x = 0.97;
          ship.vx = -Math.abs(ship.vx) * 0.4;
        }
        if (ship.y < 0.04) {
          ship.y = 0.04;
          ship.vy = Math.max(0, ship.vy);
        }

        // Check contact with lunar terrain across ship base width
        const shipHalfH = 0.032;
        const shipFootSpan = 0.014;
        const leftSurf = getSurfaceAt(ship.x - shipFootSpan);
        const midSurf = getSurfaceAt(ship.x);
        const rightSurf = getSurfaceAt(ship.x + shipFootSpan);
        const highestY = Math.min(leftSurf.y, midSurf.y, rightSurf.y);

        if (ship.y + shipHalfH >= highestY) {
          const onFlatArea =
            midSurf.flat &&
            leftSurf.flat &&
            rightSurf.flat &&
            Math.abs(leftSurf.y - rightSurf.y) < 0.002;

          // Upright check: nose pointing straight up (-PI/2) within ~32 deg
          const uprightErr = Math.abs(
            Math.atan2(Math.sin(ship.angle - (-Math.PI / 2)), Math.cos(ship.angle - (-Math.PI / 2)))
          );
          const downMps = ship.vy * MPS_SCALE;
          const survivableSpeed = downMps <= HARD_LANDING_MPS && Math.abs(ship.vx) <= 0.18;

          if (onFlatArea && uprightErr <= 0.56 && survivableSpeed) {
            const isHard = downMps > SAFE_LANDING_MPS;
            // Safe or hard landing (both survive and grant bonus missile on next slide!)
            ship.y = midSurf.y - shipHalfH;
            ship.vx = 0;
            ship.vy = 0;
            ship.angle = -Math.PI / 2;
            ship.thrusting = false;
            state.outcome = 'landed';
            state.hardLanding = isHard;
            state.landedPadIndex = midSurf.padIndex;
            state.settleTimer = 0.25;
            spawnSparks(ship.x, midSurf.y, isHard ? COLORS.ghostOrange : COLORS.playerLime, isHard ? 14 : 10);
            sound.beep(isHard ? 440 : 660, 0.14, 'triangle', 0.055);
          } else {
            // Crash!
            ship.y = highestY - shipHalfH * 0.5;
            ship.vx = 0;
            ship.vy = 0;
            ship.thrusting = false;
            state.outcome = 'crashed';
            state.settleTimer = 0.38;
            spawnSparks(ship.x, highestY, COLORS.playerLime, 12);
            spawnSparks(ship.x, highestY, COLORS.redBase, 10);
            sound.beep(110, 0.28, 'sawtooth', 0.06);
          }
        }
      }

      function render() {
        const { ctx } = surface;
        const { width, height } = surface.getSize();

        ctx.fillStyle = COLORS.bgMain;
        ctx.fillRect(0, 0, width, height);

        // Lunar red ground & 3 red trapezoid pads
        drawLunarTerrain(ctx, width, height, 0);

        // Sparks / crash debris
        for (let i = 0; i < state.sparks.length; i++) {
          const s = state.sparks[i];
          const alpha = Math.max(0, s.life / s.maxLife);
          const cx = s.x * width;
          const cy = s.y * height;
          const r = s.size * height * alpha;
          ctx.save();
          ctx.globalAlpha = alpha;
          drawPolygon(
            ctx,
            [[cx, cy - r], [cx + r, cy], [cx, cy + r], [cx - r, cy]],
            s.color,
            null,
            0
          );
          ctx.restore();
        }

        // Yellow Asteroids spaceship (#EEFF41) unless crashed
        if (state.outcome !== 'crashed') {
          const ship = state.ship;
          const sx = ship.x * width;
          const sy = ship.y * height;
          const len = height * 0.038;
          const cos = Math.cos(ship.angle);
          const sin = Math.sin(ship.angle);
          const toWorld = (lx, ly) => [sx + lx * cos - ly * sin, sy + lx * sin + ly * cos];

          if (ship.thrusting) {
            const flameLen = len * (0.7 + 0.35 * Math.sin(ship.thrustPhase));
            drawPolygon(
              ctx,
              [
                toWorld(-len * 0.45, -len * 0.25),
                toWorld(-len * 0.45 - flameLen, 0),
                toWorld(-len * 0.45, len * 0.25)
              ],
              COLORS.cream,
              COLORS.playerLime,
              1
            );
          }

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

          // Downward velocity readout in m/s (1 decimal place) next to the ship (matching Slide 6)
          // Green = safe landing, Orange = hard landing, Red = crash
          const downMps = ship.vy * MPS_SCALE;
          const displayMps = Math.abs(downMps) < 0.05 ? 0 : downMps;
          const velColor =
            downMps <= SAFE_LANDING_MPS
              ? COLORS.frogGreen
              : downMps <= HARD_LANDING_MPS
                ? COLORS.ghostOrange
                : COLORS.brightRed;
          const fontSize = Math.round(Math.max(15, height * 0.032));
          ctx.save();
          ctx.font = `600 ${fontSize}px 'Roboto Mono', monospace`;
          ctx.fillStyle = velColor;
          ctx.textBaseline = 'middle';
          const onRight = sx < width * 0.82;
          ctx.textAlign = onRight ? 'left' : 'right';
          const labelX = onRight ? sx + len * 1.45 : sx - len * 1.45;
          const labelY = Math.max(fontSize, Math.min(height - fontSize, sy));
          ctx.fillText(`${displayMps.toFixed(1)} m/s`, labelX, labelY);
          ctx.restore();
        }
      }

      return {
        update,
        getProgress() {
          if (state.outcome !== null) {
            return {
              progress: 1,
              completed: state.settleTimer <= 0
            };
          }
          const descentSpan = Math.max(0.1, GROUND_Y - 0.05 - state.startY);
          const altProg = Math.max(0, Math.min(0.92, (state.ship.y - state.startY) / descentSpan));
          return {
            progress: altProg,
            completed: false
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
