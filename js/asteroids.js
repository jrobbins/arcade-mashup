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

  const ASTEROID_TIERS = {
    3: { radius: 0.115, color: COLORS.blue1, speed: 0.085, lineWidth: 2.5 },
    2: { radius: 0.058, color: COLORS.blue2, speed: 0.135, lineWidth: 2.2 },
    1: { radius: 0.030, color: COLORS.blue4, speed: 0.195, lineWidth: 2.0 }
  };

  function generateAsteroidOffsets(vertexCount = 9) {
    const offsets = [];
    for (let i = 0; i < vertexCount; i++) {
      const baseAngle = (Math.PI * 2 * i) / vertexCount;
      const jitterAngle = (Math.random() - 0.5) * 0.28;
      const radial = 0.68 + Math.random() * 0.42;
      offsets.push({ a: baseAngle + jitterAngle, r: radial });
    }
    return offsets;
  }

  function makeAsteroid(x, y, size, vx, vy) {
    const tier = ASTEROID_TIERS[size];
    const angle = Math.random() * Math.PI * 2;
    const spd = tier.speed * (0.75 + Math.random() * 0.5);
    return {
      x,
      y,
      vx: vx !== undefined ? vx : Math.cos(angle) * spd,
      vy: vy !== undefined ? vy : Math.sin(angle) * spd,
      size,
      radius: tier.radius,
      angle: Math.random() * Math.PI * 2,
      spin: (Math.random() - 0.5) * 1.4,
      offsets: generateAsteroidOffsets(size === 3 ? 10 : size === 2 ? 8 : 7)
    };
  }

  function getAsteroidWorkUnits(list) {
    let total = 0;
    for (let i = 0; i < list.length; i++) {
      const sz = list[i].size;
      total += sz === 3 ? 7 : sz === 2 ? 3 : 1;
    }
    return total;
  }

  function createSafeInitialAsteroids(shipX, shipY) {
    const specs = [
      [0.22, 0.30, 3, 0.045, 0.03],
      [0.75, 0.28, 3, -0.05, 0.035],
      [0.68, 0.53, 2, -0.06, -0.04],
      [0.77, 0.62, 2, 0.055, -0.05],
      [0.66, 0.72, 1, -0.08, 0.06],
      [0.83, 0.74, 1, 0.075, 0.05]
    ];
    return specs.map(([ax, ay, size, vx, vy]) => {
      let x = ax;
      let y = ay;
      if (Math.hypot(x - shipX, y - shipY) < 0.24) {
        x = (shipX + 0.42) % 1;
        y = (shipY + 0.36) % 1;
      }
      return makeAsteroid(x, y, size, vx, vy);
    });
  }

  function createInitialAsteroidsState() {
    const asteroids = createSafeInitialAsteroids(0.42, 0.51);
    return {
      ship: {
        x: 0.42,
        y: 0.51,
        vx: 0,
        vy: 0,
        angle: -Math.PI * 0.28,
        invulnTimer: 0.8,
        thrustPhase: 0,
        hyperspaceCooldown: 0
      },
      bullets: [],
      fireCooldown: 0,
      asteroids,
      initialWorkUnits: getAsteroidWorkUnits(asteroids),
      sparks: []
    };
  }

  function spawnWaveAsteroids(shipX, shipY) {
    const list = [];
    for (let i = 0; i < 4; i++) {
      let x = Math.random();
      let y = Math.random();
      // Keep safe margin from ship
      if (Math.hypot(x - shipX, y - shipY) < 0.26) {
        x = (shipX + 0.45) % 1;
        y = (shipY + 0.45) % 1;
      }
      list.push(makeAsteroid(x, y, 3));
    }
    return list;
  }

  window.ArcadeMashup.slides.asteroids = {
    id: 'asteroids',
    title: 'Asteroids',
    duration: DEFAULT_SLIDE_DURATION_SEC,
    transition: 'slide-from-right',
    transitionDuration: DEFAULT_TRANSITION_DURATION_SEC,
    stateVarName: 'asteroidsState',
    ASTEROID_TIERS,
    makeAsteroid,
    createSafeInitialAsteroids,

    mount(mainEl, handoff) {
      if (!window.asteroidsState) {
        window.asteroidsState = createInitialAsteroidsState();
      }
      const state = window.asteroidsState;

      if (handoff) {
        if (typeof handoff.shipX === 'number') state.ship.x = handoff.shipX;
        if (typeof handoff.shipY === 'number') state.ship.y = handoff.shipY;
        state.ship.vx = typeof handoff.shipVx === 'number' ? handoff.shipVx : 0;
        state.ship.vy = typeof handoff.shipVy === 'number' ? handoff.shipVy : 0;
        if (typeof handoff.shipAngle === 'number') state.ship.angle = handoff.shipAngle;
        state.ship.invulnTimer = 0.8;
        if (Array.isArray(handoff.asteroids) && handoff.asteroids.length > 0) {
          state.asteroids = handoff.asteroids;
        } else if (state.asteroids.length === 0) {
          state.asteroids = createSafeInitialAsteroids(state.ship.x, state.ship.y);
        }
        state.bullets = [];
        state.sparks = [];
        state.initialWorkUnits = Math.max(1, getAsteroidWorkUnits(state.asteroids));
      } else {
        if (state.asteroids.length === 0) {
          state.asteroids = spawnWaveAsteroids(state.ship.x, state.ship.y);
          state.initialWorkUnits = Math.max(1, getAsteroidWorkUnits(state.asteroids));
        } else if (!state.initialWorkUnits) {
          state.initialWorkUnits = Math.max(1, getAsteroidWorkUnits(state.asteroids));
        }
      }

      const surface = createHiDPICanvas(mainEl);

      function spawnSparks(x, y, color, count = 7) {
        for (let i = 0; i < count; i++) {
          const a = (Math.PI * 2 * i) / count + Math.random() * 0.4;
          const spd = 0.09 + Math.random() * 0.14;
          state.sparks.push({
            x,
            y,
            vx: Math.cos(a) * spd,
            vy: Math.sin(a) * spd,
            life: 0.38,
            maxLife: 0.38,
            size: 0.011 + Math.random() * 0.008,
            color
          });
        }
      }

      function wrap(val) {
        if (val < 0) return val + 1;
        if (val >= 1) return val - 1;
        return val;
      }

      function update(dt) {
        const { width, height } = surface.getSize();
        const aspect = width / height;
        const ship = state.ship;

        ship.invulnTimer = Math.max(0, ship.invulnTimer - dt);
        ship.hyperspaceCooldown = Math.max(0, ship.hyperspaceCooldown - dt);
        state.fireCooldown = Math.max(0, state.fireCooldown - dt);

        // Rotate ship (Arrow keys or A/D)
        const rotSpeed = 4.2;
        if (keys.ArrowLeft || codeDown.KeyA) ship.angle -= rotSpeed * dt;
        if (keys.ArrowRight || codeDown.KeyD) ship.angle += rotSpeed * dt;

        // Thrust forward (ArrowUp or W)
        if (keys.ArrowUp || codeDown.KeyW) {
          const accel = 0.62;
          ship.vx += (Math.cos(ship.angle) * accel / aspect) * dt;
          ship.vy += Math.sin(ship.angle) * accel * dt;
          ship.thrustPhase += dt * 36;
        }

        // Hyperspace warp (ArrowDown or S)
        if ((justPressed.ArrowDown || codeJustPressed.KeyS) && ship.hyperspaceCooldown <= 0) {
          spawnSparks(ship.x, ship.y, COLORS.playerLime, 8);
          ship.x = 0.12 + Math.random() * 0.76;
          ship.y = 0.12 + Math.random() * 0.76;
          ship.vx = 0;
          ship.vy = 0;
          ship.invulnTimer = 0.45;
          ship.hyperspaceCooldown = 1.0;
          spawnSparks(ship.x, ship.y, COLORS.playerLime, 8);
          sound.beep(620, 0.09, 'triangle', 0.045);
        }

        // Gentle space drag & speed cap
        const drag = Math.pow(0.58, dt);
        ship.vx *= drag;
        ship.vy *= drag;
        const spd = Math.hypot(ship.vx * aspect, ship.vy);
        if (spd > 0.72) {
          const scale = 0.72 / spd;
          ship.vx *= scale;
          ship.vy *= scale;
        }

        ship.x = wrap(ship.x + ship.vx * dt);
        ship.y = wrap(ship.y + ship.vy * dt);

        // Fire projectiles (Spacebar, limited to 3 active bullets at a time)
        if ((justPressed.Space || keys.Space) && state.fireCooldown <= 0 && state.bullets.length < 3) {
          const noseDist = 0.032;
          const bx = wrap(ship.x + (Math.cos(ship.angle) * noseDist) / aspect);
          const by = wrap(ship.y + Math.sin(ship.angle) * noseDist);
          const bSpeed = 0.92;
          state.bullets.push({
            x: bx,
            y: by,
            vx: ship.vx * 0.35 + (Math.cos(ship.angle) * bSpeed) / aspect,
            vy: ship.vy * 0.35 + Math.sin(ship.angle) * bSpeed,
            life: 1.05
          });
          state.fireCooldown = 0.16;
          sound.beep(780, 0.05, 'square', 0.04);
        }

        // Update bullets
        for (let i = state.bullets.length - 1; i >= 0; i--) {
          const b = state.bullets[i];
          b.life -= dt;
          if (b.life <= 0) {
            state.bullets.splice(i, 1);
          } else {
            b.x = wrap(b.x + b.vx * dt);
            b.y = wrap(b.y + b.vy * dt);
          }
        }

        // Update asteroids
        for (let i = 0; i < state.asteroids.length; i++) {
          const a = state.asteroids[i];
          a.x = wrap(a.x + (a.vx / aspect) * dt);
          a.y = wrap(a.y + a.vy * dt);
          a.angle += a.spin * dt;
        }

        // Bullet vs Asteroid collisions
        for (let bi = state.bullets.length - 1; bi >= 0; bi--) {
          const b = state.bullets[bi];
          let hit = false;
          for (let ai = state.asteroids.length - 1; ai >= 0; ai--) {
            const a = state.asteroids[ai];
            const dx = (b.x - a.x) * aspect;
            const dy = b.y - a.y;
            if (dx * dx + dy * dy <= a.radius * a.radius) {
              hit = true;
              const tier = ASTEROID_TIERS[a.size];
              spawnSparks(a.x, a.y, tier.color, 6 + a.size * 2);
              state.asteroids.splice(ai, 1);
              if (a.size > 1) {
                const nextSize = a.size - 1;
                for (let k = 0; k < 2; k++) {
                  const splitAngle = Math.atan2(a.vy, a.vx) + (k === 0 ? 0.65 : -0.65) + (Math.random() - 0.5) * 0.3;
                  const nextSpd = ASTEROID_TIERS[nextSize].speed * (0.9 + Math.random() * 0.35);
                  state.asteroids.push(
                    makeAsteroid(a.x, a.y, nextSize, Math.cos(splitAngle) * nextSpd, Math.sin(splitAngle) * nextSpd)
                  );
                }
              }
              sound.beep(190 + (4 - a.size) * 80, 0.08, 'sawtooth', 0.045);
              break;
            }
          }
          if (hit) {
            state.bullets.splice(bi, 1);
          }
        }

        // Ship vs Asteroid collisions -> seamless infinite-life respawn
        if (ship.invulnTimer <= 0) {
          const shipR = 0.022;
          for (let ai = 0; ai < state.asteroids.length; ai++) {
            const a = state.asteroids[ai];
            const dx = (ship.x - a.x) * aspect;
            const dy = ship.y - a.y;
            const minDist = a.radius * 0.85 + shipR;
            if (dx * dx + dy * dy <= minDist * minDist) {
              spawnSparks(ship.x, ship.y, COLORS.playerLime, 12);
              ship.x = 0.5;
              ship.y = 0.5;
              ship.vx = 0;
              ship.vy = 0;
              ship.invulnTimer = 1.6;
              sound.beep(130, 0.22, 'sawtooth', 0.05);
              break;
            }
          }
        }

        // Completion criteria: destroy all asteroids, do NOT start a new round
        // Update sparks
        for (let i = state.sparks.length - 1; i >= 0; i--) {
          const s = state.sparks[i];
          s.life -= dt;
          if (s.life <= 0) {
            state.sparks.splice(i, 1);
          } else {
            s.x = wrap(s.x + (s.vx / aspect) * dt);
            s.y = wrap(s.y + s.vy * dt);
          }
        }
      }

      function render() {
        const { ctx } = surface;
        const { width, height } = surface.getSize();

        ctx.fillStyle = COLORS.bgMain;
        ctx.fillRect(0, 0, width, height);

        // Asteroids: hollow jagged polygons outlined in Slide 6 blue shades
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

        // Yellow bullets (#EEFF41) matching Slide 6
        const bulletR = Math.max(3.5, height * 0.009);
        for (let i = 0; i < state.bullets.length; i++) {
          const b = state.bullets[i];
          ctx.beginPath();
          ctx.arc(b.x * width, b.y * height, bulletR, 0, Math.PI * 2);
          ctx.fillStyle = COLORS.playerLime;
          ctx.fill();
          ctx.strokeStyle = COLORS.strokeDark;
          ctx.lineWidth = 1;
          ctx.stroke();
        }

        // Yellow player ship dart polygon (#EEFF41)
        const ship = state.ship;
        const blinkOff = ship.invulnTimer > 0 && Math.floor(ship.invulnTimer * 16) % 2 === 0;
        if (!blinkOff) {
          const sx = ship.x * width;
          const sy = ship.y * height;
          const len = height * 0.038;
          const cos = Math.cos(ship.angle);
          const sin = Math.sin(ship.angle);
          const toWorld = (lx, ly) => [sx + lx * cos - ly * sin, sy + lx * sin + ly * cos];

          // Animated thruster flame polygon when thrusting
          if (keys.ArrowUp || codeDown.KeyW) {
            const flameLen = len * (0.65 + 0.35 * Math.sin(ship.thrustPhase));
            const flamePts = [
              toWorld(-len * 0.45, -len * 0.25),
              toWorld(-len * 0.45 - flameLen, 0),
              toWorld(-len * 0.45, len * 0.25)
            ];
            drawPolygon(ctx, flamePts, COLORS.cream, COLORS.playerLime, 1);
          }

          // Ship dart silhouette matching Slide 6
          const shipPts = [
            toWorld(len, 0),
            toWorld(-len * 0.85, -len * 0.62),
            toWorld(-len * 0.42, 0),
            toWorld(-len * 0.85, len * 0.62)
          ];
          drawPolygon(ctx, shipPts, COLORS.playerLime, COLORS.strokeDark, 1);
        }
      }

      return {
        update,
        getProgress() {
          const remaining = getAsteroidWorkUnits(state.asteroids);
          const total = Math.max(1, state.initialWorkUnits || 1);
          return {
            progress: Math.min(1, (total - remaining) / total),
            completed: state.asteroids.length === 0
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
