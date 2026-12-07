(() => {
  'use strict';

  const {
    COLORS,
    DEFAULT_SLIDE_DURATION_SEC,
    DEFAULT_TRANSITION_DURATION_SEC,
    keys,
    justPressed,
    getRobotronMoveVector,
    getRobotronFireVector,
    sound,
    createHiDPICanvas,
    drawPolygon
  } = window.ArcadeMashup;

  const ASTEROID_TIERS = {
    3: { radius: 0.115, color: COLORS.blue1, speed: 0.085, lineWidth: 2.5 },
    2: { radius: 0.058, color: COLORS.blue2, speed: 0.135, lineWidth: 2.2 },
    1: { radius: 0.030, color: COLORS.blue4, speed: 0.195, lineWidth: 2.0 }
  };

  function generateOffsets(vertexCount) {
    const offsets = [];
    for (let i = 0; i < vertexCount; i++) {
      const baseAngle = (Math.PI * 2 * i) / vertexCount;
      offsets.push({
        a: baseAngle + (Math.random() - 0.5) * 0.28,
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
      player: {
        x: 0.50,
        y: 0.48,
        facingX: 1,
        aimDx: 1,
        aimDy: 0,
        walkPhase: 0,
        invulnTimer: 0.9
      },
      lasers: [],
      fireCooldown: 0,
      asteroids: [
        makeAsteroid(0.22, 0.30, 3, 0.045, 0.03),
        makeAsteroid(0.75, 0.28, 3, -0.05, 0.035),
        makeAsteroid(0.68, 0.53, 2, -0.06, -0.04),
        makeAsteroid(0.77, 0.62, 2, 0.055, -0.05),
        makeAsteroid(0.66, 0.72, 1, -0.08, 0.06),
        makeAsteroid(0.83, 0.74, 1, 0.075, 0.05)
      ],
      sparks: []
    };
  }

  function spawnWave(px, py) {
    const list = [];
    for (let i = 0; i < 4; i++) {
      let x = Math.random();
      let y = Math.random();
      if (Math.hypot(x - px, y - py) < 0.26) {
        x = (px + 0.45) % 1;
        y = (py + 0.45) % 1;
      }
      list.push(makeAsteroid(x, y, 3));
    }
    return list;
  }

  window.ArcadeMashup.slides.robotronAsteroids = {
    id: 'robotron-asteroids',
    title: 'Robotron: 2048 & Asteroids',
    duration: DEFAULT_SLIDE_DURATION_SEC,
    transition: 'slide-from-right',
    transitionDuration: DEFAULT_TRANSITION_DURATION_SEC,
    stateVarName: 'robotronAsteroidsState',

    mount(mainEl) {
      if (!window.robotronAsteroidsState) {
        window.robotronAsteroidsState = createInitialState();
      }
      const state = window.robotronAsteroidsState;
      const surface = createHiDPICanvas(mainEl);

      function wrap(v) {
        if (v < 0) return v + 1;
        if (v >= 1) return v - 1;
        return v;
      }

      function spawnSparks(x, y, color, count = 7) {
        for (let i = 0; i < count; i++) {
          const a = (Math.PI * 2 * i) / count + Math.random() * 0.4;
          const spd = 0.09 + Math.random() * 0.14;
          state.sparks.push({
            x, y,
            vx: Math.cos(a) * spd,
            vy: Math.sin(a) * spd,
            life: 0.36,
            maxLife: 0.36,
            size: 0.011 + Math.random() * 0.008,
            color
          });
        }
      }

      function update(dt) {
        const { width, height } = surface.getSize();
        const aspect = width / height;
        const p = state.player;

        p.invulnTimer = Math.max(0, p.invulnTimer - dt);
        state.fireCooldown = Math.max(0, state.fireCooldown - dt);

        // 8-way Robotron movement (walking human)
        const mv = getRobotronMoveVector();
        if (mv.dx !== 0 || mv.dy !== 0) {
          const moveSpeed = 0.46;
          p.x = Math.max(0.03, Math.min(0.97, p.x + (mv.dx * moveSpeed / aspect) * dt));
          p.y = Math.max(0.12, Math.min(0.95, p.y + mv.dy * moveSpeed * dt));
          if (mv.dx !== 0) p.facingX = mv.dx > 0 ? 1 : -1;
          p.aimDx = mv.dx;
          p.aimDy = mv.dy;
          p.walkPhase += dt * 16;
        }

        // 8-way Robotron firing
        let fv = getRobotronFireVector();
        if (fv.dx === 0 && fv.dy === 0 && (keys.Space || justPressed.Space)) {
          fv = { dx: p.aimDx, dy: p.aimDy };
        }
        if ((fv.dx !== 0 || fv.dy !== 0) && state.fireCooldown <= 0 && state.lasers.length < 18) {
          const speed = 1.25;
          state.lasers.push({
            x: p.x + (fv.dx * 0.025) / aspect,
            y: p.y + fv.dy * 0.025,
            dx: fv.dx,
            dy: fv.dy,
            vx: (fv.dx * speed) / aspect,
            vy: fv.dy * speed
          });
          state.fireCooldown = 0.095;
          sound.beep(780, 0.035, 'square', 0.035);
        }

        // Update lasers
        for (let i = state.lasers.length - 1; i >= 0; i--) {
          const l = state.lasers[i];
          l.x += l.vx * dt;
          l.y += l.vy * dt;
          if (l.x < 0 || l.x > 1 || l.y < 0 || l.y > 1) {
            state.lasers.splice(i, 1);
            continue;
          }

          let hit = false;
          for (let ai = state.asteroids.length - 1; ai >= 0; ai--) {
            const a = state.asteroids[ai];
            const dx = (l.x - a.x) * aspect;
            const dy = l.y - a.y;
            if (dx * dx + dy * dy <= a.radius * a.radius) {
              hit = true;
              const tier = ASTEROID_TIERS[a.size];
              spawnSparks(a.x, a.y, tier.color, 6 + a.size * 2);
              state.asteroids.splice(ai, 1);
              if (a.size > 1) {
                const nextSize = a.size - 1;
                for (let k = 0; k < 2; k++) {
                  const splitA = Math.atan2(a.vy, a.vx) + (k === 0 ? 0.65 : -0.65) + (Math.random() - 0.5) * 0.3;
                  const nextSpd = ASTEROID_TIERS[nextSize].speed * (0.9 + Math.random() * 0.35);
                  state.asteroids.push(
                    makeAsteroid(a.x, a.y, nextSize, Math.cos(splitA) * nextSpd, Math.sin(splitA) * nextSpd)
                  );
                }
              }
              sound.beep(190 + (4 - a.size) * 80, 0.08, 'sawtooth', 0.045);
              break;
            }
          }
          if (hit) state.lasers.splice(i, 1);
        }

        // Update wrapping asteroids
        for (let i = 0; i < state.asteroids.length; i++) {
          const a = state.asteroids[i];
          a.x = wrap(a.x + (a.vx / aspect) * dt);
          a.y = wrap(a.y + a.vy * dt);
          a.angle += a.spin * dt;
        }

        // Human vs Asteroid collision -> seamless infinite-life respawn
        if (p.invulnTimer <= 0) {
          for (let ai = 0; ai < state.asteroids.length; ai++) {
            const a = state.asteroids[ai];
            const dx = (p.x - a.x) * aspect;
            const dy = p.y - a.y;
            const minDist = a.radius * 0.85 + 0.025;
            if (dx * dx + dy * dy <= minDist * minDist) {
              spawnSparks(p.x, p.y, COLORS.playerLime, 12);
              p.x = 0.5;
              p.y = 0.5;
              p.invulnTimer = 1.6;
              sound.beep(130, 0.22, 'sawtooth', 0.05);
              break;
            }
          }
        }

        if (state.asteroids.length === 0) {
          state.asteroids = spawnWave(p.x, p.y);
          sound.beep(520, 0.14, 'triangle', 0.05);
        }

        for (let i = state.sparks.length - 1; i >= 0; i--) {
          const s = state.sparks[i];
          s.life -= dt;
          if (s.life <= 0) state.sparks.splice(i, 1);
          else {
            s.x = wrap(s.x + (s.vx / aspect) * dt);
            s.y = wrap(s.y + s.vy * dt);
          }
        }
      }

      function render() {
        const { ctx } = surface;
        const { width, height } = surface.getSize();
        const { drawRobotronHero, drawRobotronBanner, drawRobotronLasers } = window.ArcadeMashup.robotronShared;

        ctx.fillStyle = COLORS.bgMain;
        ctx.fillRect(0, 0, width, height);

        drawRobotronBanner(ctx, width, height);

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

        drawRobotronLasers(ctx, state.lasers, width, height);

        const p = state.player;
        const blinkOff = p.invulnTimer > 0 && Math.floor(p.invulnTimer * 16) % 2 === 0;
        if (!blinkOff) {
          drawRobotronHero(ctx, p.x * width, p.y * height, height * 0.098, p.walkPhase, p.facingX);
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
