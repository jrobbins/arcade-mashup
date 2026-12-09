(() => {
  'use strict';

  const {
    COLORS,
    DEFAULT_SLIDE_DURATION_SEC,
    DEFAULT_TRANSITION_DURATION_SEC,
    keys,
    justPressed,
    codeDown,
    codeJustPressed,
    sound,
    createHiDPICanvas,
    drawPolygon
  } = window.ArcadeMashup;

  // Full 360-degree closed stepped Tempest web matching Slide 20 (24 closed loop lanes)
  const PIT_CENTER = { x: 0.525, y: 0.50 };
  const RIM_POINTS = [
    // Top horizontal
    { x: 0.470, y: 0.025 },
    { x: 0.580, y: 0.025 },
    // Upper-right steps
    { x: 0.580, y: 0.120 },
    { x: 0.690, y: 0.120 },
    { x: 0.690, y: 0.220 },
    { x: 0.800, y: 0.220 },
    { x: 0.800, y: 0.320 },
    { x: 0.905, y: 0.320 },
    // Right outer vertical
    { x: 0.905, y: 0.680 },
    // Lower-right steps
    { x: 0.800, y: 0.680 },
    { x: 0.800, y: 0.780 },
    { x: 0.690, y: 0.780 },
    { x: 0.690, y: 0.880 },
    { x: 0.580, y: 0.880 },
    { x: 0.580, y: 0.975 },
    // Bottom horizontal
    { x: 0.470, y: 0.975 },
    // Lower-left steps
    { x: 0.470, y: 0.880 },
    { x: 0.360, y: 0.880 },
    { x: 0.360, y: 0.780 },
    { x: 0.250, y: 0.780 },
    { x: 0.250, y: 0.680 },
    { x: 0.145, y: 0.680 },
    // Left outer vertical
    { x: 0.145, y: 0.320 },
    // Upper-left steps
    { x: 0.250, y: 0.320 },
    { x: 0.250, y: 0.220 },
    { x: 0.360, y: 0.220 },
    { x: 0.360, y: 0.120 },
    { x: 0.470, y: 0.120 }
  ];
  const LANE_COUNT = RIM_POINTS.length; // 28 closed loop lanes

  const PIT_POINTS = RIM_POINTS.map((p) => {
    const dx = p.x - PIT_CENTER.x;
    const dy = p.y - PIT_CENTER.y;
    const dist = Math.hypot(dx, dy) || 1;
    const pitScale = 0.036 / dist;
    return {
      x: PIT_CENTER.x + dx * pitScale,
      y: PIT_CENTER.y + dy * pitScale
    };
  });

  function lanePoint(lane, z, side = 0.5) {
    const i0 = ((lane % LANE_COUNT) + LANE_COUNT) % LANE_COUNT;
    const i1 = (i0 + 1) % LANE_COUNT;
    const pz = 0.06 + 0.94 * (z * z);
    const pA = PIT_POINTS[i0];
    const pB = PIT_POINTS[i1];
    const rA = RIM_POINTS[i0];
    const rB = RIM_POINTS[i1];

    const ax = pA.x + (rA.x - pA.x) * pz;
    const ay = pA.y + (rA.y - pA.y) * pz;
    const bx = pB.x + (rB.x - pB.x) * pz;
    const by = pB.y + (rB.y - pB.y) * pz;

    return {
      x: ax + (bx - ax) * side,
      y: ay + (by - ay) * side,
      ax, ay, bx, by,
      scale: 0.20 + 0.80 * pz
    };
  }

  const ASTEROID_TIERS = {
    3: { radius: 0.115, color: COLORS.blue1, speed: 0.075, lineWidth: 2.5 },
    2: { radius: 0.058, color: COLORS.blue2, speed: 0.12, lineWidth: 2.2 },
    1: { radius: 0.030, color: COLORS.blue4, speed: 0.17, lineWidth: 2.0 }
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
      spin: (Math.random() - 0.5) * 1.4,
      offsets: generateOffsets(size === 3 ? 10 : size === 2 ? 8 : 7)
    };
  }

  function createInitialState() {
    return {
      playerLane: 10, // lower-right lane matching Slide 20
      moveRepeatDir: 0,
      moveRepeatTimer: 0,
      fireCooldown: 0,
      invulnTimer: 0.9,
      shots: [],
      asteroids: [
        makeAsteroid(0.84, 0.27, 3, -0.05, 0.03),
        makeAsteroid(0.68, 0.37, 2, -0.06, 0.04),
        makeAsteroid(0.61, 0.49, 1, -0.07, -0.04),
        makeAsteroid(0.22, 0.28, 3, 0.05, 0.035),
        makeAsteroid(0.26, 0.72, 2, 0.06, -0.045)
      ],
      sparks: []
    };
  }

  function spawnWave() {
    return [
      makeAsteroid(0.15, 0.20, 3),
      makeAsteroid(0.85, 0.22, 3),
      makeAsteroid(0.85, 0.80, 3),
      makeAsteroid(0.18, 0.80, 2)
    ];
  }

  window.ArcadeMashup.slides.tempestAsteroids = {
    id: 'tempest-asteroids',
    title: 'Tempest & Asteroids',
    duration: DEFAULT_SLIDE_DURATION_SEC,
    transition: 'slide-from-right',
    transitionDuration: DEFAULT_TRANSITION_DURATION_SEC,
    stateVarName: 'tempestAsteroidsState',

    mount(mainEl) {
      if (!window.tempestAsteroidsState) {
        window.tempestAsteroidsState = createInitialState();
      }
      const state = window.tempestAsteroidsState;
      const surface = createHiDPICanvas(mainEl);

      function wrap(v) {
        if (v < 0) return v + 1;
        if (v >= 1) return v - 1;
        return v;
      }

      function spawnSparks(x, y, color, count = 6) {
        for (let i = 0; i < count; i++) {
          const a = (Math.PI * 2 * i) / count + Math.random() * 0.4;
          const spd = 0.08 + Math.random() * 0.13;
          state.sparks.push({
            x, y,
            vx: Math.cos(a) * spd,
            vy: Math.sin(a) * spd,
            life: 0.34,
            maxLife: 0.34,
            size: 0.012,
            color
          });
        }
      }

      function movePlayer(dir) {
        state.playerLane = (state.playerLane + dir + LANE_COUNT) % LANE_COUNT;
        sound.beep(360 + (state.playerLane % 12) * 18, 0.025, 'square', 0.025);
      }

      function update(dt) {
        const { width, height } = surface.getSize();
        const aspect = width / height;

        state.fireCooldown = Math.max(0, state.fireCooldown - dt);
        state.invulnTimer = Math.max(0, state.invulnTimer - dt);

        // Move claw 360 degrees around the closed web rim
        const desiredDir = ((keys.ArrowRight || codeDown.KeyD) ? 1 : 0) - ((keys.ArrowLeft || codeDown.KeyA) ? 1 : 0);
        if (justPressed.ArrowLeft || codeJustPressed.KeyA) {
          movePlayer(-1);
          state.moveRepeatDir = -1;
          state.moveRepeatTimer = 0.14;
        } else if (justPressed.ArrowRight || codeJustPressed.KeyD) {
          movePlayer(1);
          state.moveRepeatDir = 1;
          state.moveRepeatTimer = 0.14;
        } else if (desiredDir !== 0 && desiredDir === state.moveRepeatDir) {
          state.moveRepeatTimer -= dt;
          if (state.moveRepeatTimer <= 0) {
            movePlayer(desiredDir);
            state.moveRepeatTimer = 0.065;
          }
        } else {
          state.moveRepeatDir = desiredDir;
          state.moveRepeatTimer = 0.14;
        }

        // Fire shots inward along the active lane (Spacebar)
        if ((justPressed.Space || keys.Space) && state.fireCooldown <= 0 && state.shots.length < 8) {
          state.shots.push({ lane: state.playerLane, z: 0.96, speed: 1.55 });
          state.fireCooldown = 0.12;
          sound.beep(760, 0.04, 'square', 0.04);
        }

        // Update asteroids drifting across the web
        for (let i = 0; i < state.asteroids.length; i++) {
          const a = state.asteroids[i];
          a.x = wrap(a.x + (a.vx / aspect) * dt);
          a.y = wrap(a.y + a.vy * dt);
          a.angle += a.spin * dt;
        }

        // Update inward player shots & check asteroid hits
        for (let i = state.shots.length - 1; i >= 0; i--) {
          const s = state.shots[i];
          s.z -= s.speed * dt;
          if (s.z <= 0.03) {
            state.shots.splice(i, 1);
            continue;
          }
          const pt = lanePoint(s.lane, s.z, 0.5);
          let hit = false;
          for (let ai = state.asteroids.length - 1; ai >= 0; ai--) {
            const a = state.asteroids[ai];
            const dx = (pt.x - a.x) * aspect;
            const dy = pt.y - a.y;
            if (dx * dx + dy * dy <= a.radius * a.radius) {
              hit = true;
              const tier = ASTEROID_TIERS[a.size];
              spawnSparks(a.x, a.y, tier.color, 6 + a.size * 2);
              state.asteroids.splice(ai, 1);
              if (a.size > 1) {
                const nextSize = a.size - 1;
                for (let k = 0; k < 2; k++) {
                  const splitA = Math.atan2(a.vy, a.vx) + (k === 0 ? 0.65 : -0.65);
                  const nextSpd = ASTEROID_TIERS[nextSize].speed;
                  state.asteroids.push(
                    makeAsteroid(a.x, a.y, nextSize, Math.cos(splitA) * nextSpd, Math.sin(splitA) * nextSpd)
                  );
                }
              }
              sound.beep(200 + (4 - a.size) * 80, 0.075, 'sawtooth', 0.045);
              break;
            }
          }
          if (hit) state.shots.splice(i, 1);
        }

        // Check asteroid hitting the player's claw on the rim -> seamless respawn blink
        if (state.invulnTimer <= 0) {
          const clawPt = lanePoint(state.playerLane, 1.0, 0.5);
          for (let ai = 0; ai < state.asteroids.length; ai++) {
            const a = state.asteroids[ai];
            const dx = (clawPt.x - a.x) * aspect;
            const dy = clawPt.y - a.y;
            if (dx * dx + dy * dy <= (a.radius * 0.8 + 0.025) * (a.radius * 0.8 + 0.025)) {
              spawnSparks(clawPt.x, clawPt.y, COLORS.playerLime, 10);
              state.invulnTimer = 1.4;
              sound.beep(140, 0.18, 'sawtooth', 0.045);
              break;
            }
          }
        }

        if (state.asteroids.length === 0) {
          state.asteroids = spawnWave();
          sound.beep(560, 0.14, 'triangle', 0.05);
        }

        for (let i = state.sparks.length - 1; i >= 0; i--) {
          const s = state.sparks[i];
          s.life -= dt;
          if (s.life <= 0) state.sparks.splice(i, 1);
          else { s.x = wrap(s.x + (s.vx / aspect) * dt); s.y = wrap(s.y + s.vy * dt); }
        }
      }

      function drawClaw(ctx, lane, width, height) {
        const pt = lanePoint(lane, 1.0, 0.5);
        const ax = pt.ax * width;
        const ay = pt.ay * height;
        const bx = pt.bx * width;
        const by = pt.by * height;
        const dx = bx - ax;
        const dy = by - ay;
        const segLen = Math.hypot(dx, dy) || 1;
        const tx = dx / segLen;
        const ty = dy / segLen;

        const mx = (ax + bx) / 2;
        const my = (ay + by) / 2;
        const toPitX = PIT_CENTER.x * width - mx;
        const toPitY = PIT_CENTER.y * height - my;
        const pitLen = Math.hypot(toPitX, toPitY) || 1;
        const nx = toPitX / pitLen;
        const ny = toPitY / pitLen;

        const halfW = Math.min(segLen * 0.45, height * 0.06);
        const depthIn = Math.min(width, height) * 0.045;
        const depthOut = Math.min(width, height) * 0.02;
        const p = (u, v) => [mx + tx * u + nx * v, my + ty * u + ny * v];

        drawPolygon(
          ctx,
          [
            p(-halfW, depthIn * 0.35),
            p(-halfW * 0.65, -depthOut),
            p(halfW * 0.65, -depthOut),
            p(halfW, depthIn * 0.35),
            p(halfW * 0.55, depthIn),
            p(halfW * 0.25, depthIn * 0.35),
            p(halfW * 0.35, 0),
            p(-halfW * 0.35, 0),
            p(-halfW * 0.25, depthIn * 0.35),
            p(-halfW * 0.55, depthIn)
          ],
          COLORS.playerLime,
          COLORS.strokeDark,
          1
        );
      }

      function render() {
        const { ctx } = surface;
        const { width, height } = surface.getSize();

        ctx.fillStyle = COLORS.bgMain;
        ctx.fillRect(0, 0, width, height);

        // Full 360-degree closed green stepped Tempest web (#93C47D)
        ctx.save();
        ctx.strokeStyle = COLORS.tempestWeb;
        ctx.lineWidth = 1.6;
        for (let i = 0; i < LANE_COUNT; i++) {
          ctx.beginPath();
          ctx.moveTo(PIT_POINTS[i].x * width, PIT_POINTS[i].y * height);
          ctx.lineTo(RIM_POINTS[i].x * width, RIM_POINTS[i].y * height);
          ctx.stroke();
        }
        for (let i = 0; i < LANE_COUNT; i++) {
          const iNext = (i + 1) % LANE_COUNT;
          const isPlayer = i === state.playerLane;
          ctx.strokeStyle = isPlayer ? COLORS.playerLime : COLORS.tempestWeb;
          ctx.lineWidth = isPlayer ? 3.2 : 1.6;
          ctx.beginPath();
          ctx.moveTo(RIM_POINTS[i].x * width, RIM_POINTS[i].y * height);
          ctx.lineTo(RIM_POINTS[iNext].x * width, RIM_POINTS[iNext].y * height);
          ctx.stroke();
        }
        ctx.restore();

        // Highlight active lane rails subtly
        ctx.save();
        ctx.strokeStyle = 'rgba(238, 255, 65, 0.35)';
        ctx.lineWidth = 1.6;
        for (const idx of [state.playerLane, (state.playerLane + 1) % LANE_COUNT]) {
          ctx.beginPath();
          ctx.moveTo(PIT_POINTS[idx].x * width, PIT_POINTS[idx].y * height);
          ctx.lineTo(RIM_POINTS[idx].x * width, RIM_POINTS[idx].y * height);
          ctx.stroke();
        }
        ctx.restore();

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

        // Inward yellow shots
        for (let i = 0; i < state.shots.length; i++) {
          const s = state.shots[i];
          const pt = lanePoint(s.lane, s.z, 0.5);
          const r = Math.max(2.5, height * 0.011 * pt.scale);
          ctx.beginPath();
          ctx.arc(pt.x * width, pt.y * height, r, 0, Math.PI * 2);
          ctx.fillStyle = COLORS.playerLime;
          ctx.fill();
          ctx.strokeStyle = COLORS.strokeDark;
          ctx.lineWidth = 1;
          ctx.stroke();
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

        const blinkOff = state.invulnTimer > 0 && Math.floor(state.invulnTimer * 16) % 2 === 0;
        if (!blinkOff) {
          drawClaw(ctx, state.playerLane, width, height);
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
