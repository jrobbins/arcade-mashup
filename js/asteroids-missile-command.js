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

  const SILO_X = 0.478;
  const SILO_TOP_Y = 0.793;
  const GROUND_Y = 0.916;
  const MAX_AMMO = 10;

  const ASTEROID_TIERS = {
    3: { radius: 0.105, color: COLORS.blue1, speed: 0.048, lineWidth: 2.5 },
    2: { radius: 0.056, color: COLORS.blue2, speed: 0.062, lineWidth: 2.2 },
    1: { radius: 0.030, color: COLORS.blue4, speed: 0.078, lineWidth: 2.0 }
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

  function createCities() {
    const xs = [0.105, 0.228, 0.360, 0.608, 0.731, 0.863];
    return xs.map((x) => ({ x, y: 0.905, w: 0.062, h: 0.087, alive: true }));
  }

  function makeFallingAsteroid(state, cities, size, x, y, vx, vy) {
    const tier = ASTEROID_TIERS[size];
    const aliveTargets = cities.filter((c) => c.alive);
    const target = aliveTargets.length > 0
      ? aliveTargets[Math.floor(Math.random() * aliveTargets.length)]
      : { x: SILO_X };
    const sx = x !== undefined ? x : 0.08 + Math.random() * 0.84;
    const sy = y !== undefined ? y : -tier.radius * 0.6;
    const dx = target.x - sx;
    const dy = GROUND_Y - sy;
    const dist = Math.hypot(dx, dy) || 1;
    const spd = tier.speed * (0.85 + Math.random() * 0.35);
    const id = state.nextAsteroidId++;
    return {
      id,
      x: sx,
      y: sy,
      vx: vx !== undefined ? vx : (dx / dist) * spd,
      vy: vy !== undefined ? vy : (dy / dist) * spd,
      size,
      radius: tier.radius,
      angle: Math.random() * Math.PI * 2,
      spin: (Math.random() - 0.5) * 1.1,
      offsets: generateOffsets(size === 3 ? 10 : size === 2 ? 8 : 7)
    };
  }

  function createInitialState() {
    const cities = createCities();
    const state = {
      nextAsteroidId: 1,
      crosshairX: 0.245,
      crosshairY: 0.41,
      crosshairPulse: 0,
      ammo: MAX_AMMO,
      reloadTimer: 0,
      cities,
      asteroids: [],
      spawnTimer: 2.0,
      counterMissiles: [],
      explosions: [],
      sparks: [],
      rebuildFlashTimer: 0
    };
    // Opening asteroids matching Slide 21 (large, medium, small descending from upper-right)
    state.asteroids.push(makeFallingAsteroid(state, cities, 3, 0.84, 0.09));
    state.asteroids.push(makeFallingAsteroid(state, cities, 2, 0.69, 0.21));
    state.asteroids.push(makeFallingAsteroid(state, cities, 1, 0.61, 0.24));
    return state;
  }

  function drawCityPolygon(ctx, cx, bottomY, w, h) {
    const left = cx - w / 2;
    drawPolygon(
      ctx,
      [
        [left, bottomY],
        [left + w * 0.04, bottomY - h * 0.78],
        [left + w * 0.20, bottomY - h * 0.42],
        [left + w * 0.34, bottomY - h * 0.98],
        [left + w * 0.49, bottomY - h * 0.42],
        [left + w * 0.65, bottomY - h * 0.96],
        [left + w * 0.79, bottomY - h * 0.44],
        [left + w * 0.92, bottomY - h * 0.78],
        [left + w, bottomY]
      ],
      COLORS.goldCity,
      COLORS.strokeDark,
      1
    );
  }

  function drawRocketChevron(ctx, cx, cy, w, h) {
    drawPolygon(
      ctx,
      [
        [cx, cy - h * 0.55],
        [cx + w * 0.5, cy + h * 0.55],
        [cx, cy + h * 0.2],
        [cx - w * 0.5, cy + h * 0.55]
      ],
      COLORS.playerLime,
      null,
      0
    );
  }

  function drawExplosionPolygon(ctx, cx, cy, radius, phase, color) {
    const sides = 10;
    const pts = [];
    for (let i = 0; i < sides; i++) {
      const a = (Math.PI * 2 * i) / sides + phase;
      const r = radius * (i % 2 === 0 ? 1.0 : 0.78);
      pts.push([cx + Math.cos(a) * r, cy + Math.sin(a) * r]);
    }
    drawPolygon(ctx, pts, color, COLORS.white, 1);
  }

  window.ArcadeMashup.slides.asteroidsMissileCommand = {
    id: 'asteroids-missile-command',
    title: 'Asteroids & Missile Command',
    duration: DEFAULT_SLIDE_DURATION_SEC,
    transition: 'slide-from-right',
    transitionDuration: DEFAULT_TRANSITION_DURATION_SEC,
    stateVarName: 'asteroidsMissileCommandState',

    mount(mainEl) {
      if (!window.asteroidsMissileCommandState) {
        window.asteroidsMissileCommandState = createInitialState();
      }
      const state = window.asteroidsMissileCommandState;
      const surface = createHiDPICanvas(mainEl);

      function spawnSparks(x, y, color, count = 6) {
        for (let i = 0; i < count; i++) {
          const a = (Math.PI * 2 * i) / count + Math.random() * 0.4;
          const spd = 0.08 + Math.random() * 0.13;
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

      function spawnExplosion(x, y, maxR, isEnemy = false) {
        state.explosions.push({
          x, y,
          r: 0.008,
          maxR,
          age: 0,
          duration: isEnemy ? 0.72 : 1.0,
          isEnemy,
          phase: Math.random() * Math.PI,
          hitIds: []
        });
      }

      function update(dt) {
        const { width, height } = surface.getSize();
        const aspect = width / height;

        state.crosshairPulse = Math.max(0, state.crosshairPulse - dt * 5);
        state.rebuildFlashTimer = Math.max(0, state.rebuildFlashTimer - dt);

        // Move yellow crosshair
        const moveSpeed = 0.62;
        if (keys.ArrowLeft || codeDown.KeyA) state.crosshairX -= moveSpeed * dt;
        if (keys.ArrowRight || codeDown.KeyD) state.crosshairX += moveSpeed * dt;
        if (keys.ArrowUp || codeDown.KeyW) state.crosshairY -= moveSpeed * dt;
        if (keys.ArrowDown || codeDown.KeyS) state.crosshairY += moveSpeed * dt;
        state.crosshairX = Math.max(0.03, Math.min(0.97, state.crosshairX));
        state.crosshairY = Math.max(0.05, Math.min(0.76, state.crosshairY));

        if (state.ammo <= 0) {
          state.reloadTimer -= dt;
          if (state.reloadTimer <= 0) {
            state.ammo = MAX_AMMO;
            sound.beep(540, 0.08, 'triangle', 0.04);
          }
        }

        // Launch counter-missile
        if (justPressed.Space && state.ammo > 0) {
          const sx = SILO_X;
          const sy = SILO_TOP_Y;
          const dx = state.crosshairX - sx;
          const dy = state.crosshairY - sy;
          const dist = Math.hypot(dx * aspect, dy) || 0.001;
          const speed = 1.05;
          state.counterMissiles.push({
            startX: sx,
            startY: sy,
            x: sx,
            y: sy,
            targetX: state.crosshairX,
            targetY: state.crosshairY,
            vx: (dx / dist) * speed,
            vy: (dy / dist) * speed,
            remaining: dist / speed
          });
          state.ammo -= 1;
          if (state.ammo <= 0) state.reloadTimer = 0.9;
          state.crosshairPulse = 1;
          sound.beep(640, 0.06, 'square', 0.045);
        }

        // Update counter-missiles
        for (let i = state.counterMissiles.length - 1; i >= 0; i--) {
          const cm = state.counterMissiles[i];
          cm.remaining -= dt;
          if (cm.remaining <= 0) {
            spawnExplosion(cm.targetX, cm.targetY, 0.095, false);
            state.counterMissiles.splice(i, 1);
            sound.beep(220, 0.14, 'sawtooth', 0.045);
          } else {
            cm.x += cm.vx * dt;
            cm.y += cm.vy * dt;
          }
        }

        // Spawn various-sized asteroids entering at the top
        state.spawnTimer -= dt;
        if (state.spawnTimer <= 0 && state.asteroids.length < 8) {
          const sizes = [3, 3, 2, 2, 1];
          const chosenSize = sizes[Math.floor(Math.random() * sizes.length)];
          state.asteroids.push(makeFallingAsteroid(state, state.cities, chosenSize));
          state.spawnTimer = 1.6 + Math.random() * 1.4;
        }

        // Update explosions: each player explosion breaks touched asteroids down by ONE size step
        for (let ei = state.explosions.length - 1; ei >= 0; ei--) {
          const ex = state.explosions[ei];
          ex.age += dt;
          ex.phase += dt * 4;
          const frac = ex.age / ex.duration;
          if (frac >= 1) {
            state.explosions.splice(ei, 1);
            continue;
          }
          ex.r = frac < 0.55 ? ex.maxR * (frac / 0.55) : ex.maxR * (1 - (frac - 0.55) / 0.45);

          if (!ex.isEnemy) {
            const spawned = [];
            for (let ai = state.asteroids.length - 1; ai >= 0; ai--) {
              const a = state.asteroids[ai];
              if (ex.hitIds.includes(a.id)) continue;
              const dx = (a.x - ex.x) * aspect;
              const dy = a.y - ex.y;
              const minDist = ex.r + a.radius;
              if (dx * dx + dy * dy <= minDist * minDist) {
                ex.hitIds.push(a.id);
                const tier = ASTEROID_TIERS[a.size];
                spawnSparks(a.x, a.y, tier.color, 5 + a.size * 2);
                state.asteroids.splice(ai, 1);
                if (a.size > 1) {
                  const nextSize = a.size - 1;
                  const nextSpd = ASTEROID_TIERS[nextSize].speed;
                  for (const spread of [-0.45, 0.45]) {
                    const baseA = Math.atan2(Math.max(0.03, a.vy), a.vx) + spread;
                    const child = makeFallingAsteroid(
                      state,
                      state.cities,
                      nextSize,
                      a.x + Math.cos(baseA) * 0.02,
                      a.y,
                      Math.cos(baseA) * nextSpd,
                      Math.max(0.035, Math.sin(baseA) * nextSpd)
                    );
                    // Mark child as already processed by THIS explosion so one blast breaks 1 tier
                    ex.hitIds.push(child.id);
                    spawned.push(child);
                  }
                }
                sound.beep(220 + (4 - a.size) * 80, 0.08, 'triangle', 0.045);
              }
            }
            for (let k = 0; k < spawned.length; k++) state.asteroids.push(spawned[k]);
          }
        }

        // Update descending asteroids & city impacts
        for (let i = state.asteroids.length - 1; i >= 0; i--) {
          const a = state.asteroids[i];
          a.x += (a.vx / aspect) * dt;
          a.y += a.vy * dt;
          a.angle += a.spin * dt;

          // Keep softly inside horizontal sky bounds
          if (a.x < 0.02) { a.x = 0.02; a.vx = Math.abs(a.vx); }
          if (a.x > 0.98) { a.x = 0.98; a.vx = -Math.abs(a.vx); }

          if (a.y + a.radius * 0.65 >= GROUND_Y) {
            spawnExplosion(a.x, GROUND_Y - 0.01, 0.068, true);
            sound.beep(130, 0.18, 'sawtooth', 0.05);
            for (let ci = 0; ci < state.cities.length; ci++) {
              const city = state.cities[ci];
              if (city.alive && Math.abs(a.x - city.x) < city.w * 0.85 + a.radius * 0.5) {
                city.alive = false;
              }
            }
            state.asteroids.splice(i, 1);
          }
        }

        // Rebuild cities seamlessly if all destroyed
        if (state.cities.every((c) => !c.alive)) {
          state.cities = createCities();
          state.ammo = MAX_AMMO;
          state.asteroids = [];
          state.rebuildFlashTimer = 0.35;
          sound.beep(580, 0.16, 'triangle', 0.05);
        }

        // Sparks
        for (let i = state.sparks.length - 1; i >= 0; i--) {
          const s = state.sparks[i];
          s.life -= dt;
          if (s.life <= 0) state.sparks.splice(i, 1);
          else { s.x += (s.vx / aspect) * dt; s.y += s.vy * dt; }
        }
      }

      function render() {
        const { ctx } = surface;
        const { width, height } = surface.getSize();

        ctx.fillStyle = COLORS.bgMain;
        ctx.fillRect(0, 0, width, height);

        // Descending hollow blue-outlined asteroids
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

        // Player counter-missiles
        for (let i = 0; i < state.counterMissiles.length; i++) {
          const cm = state.counterMissiles[i];
          ctx.save();
          ctx.strokeStyle = COLORS.playerLime;
          ctx.lineWidth = Math.max(1.8, width * 0.0018);
          ctx.beginPath();
          ctx.moveTo(cm.startX * width, cm.startY * height);
          ctx.lineTo(cm.x * width, cm.y * height);
          ctx.stroke();
          const tx = cm.targetX * width;
          const ty = cm.targetY * height;
          const m = Math.max(4, height * 0.009);
          ctx.strokeStyle = COLORS.cream;
          ctx.lineWidth = 1.5;
          ctx.beginPath();
          ctx.moveTo(tx - m, ty - m); ctx.lineTo(tx + m, ty + m);
          ctx.moveTo(tx + m, ty - m); ctx.lineTo(tx - m, ty + m);
          ctx.stroke();
          ctx.restore();
        }

        // Explosions
        for (let i = 0; i < state.explosions.length; i++) {
          const ex = state.explosions[i];
          const color = ex.isEnemy
            ? (Math.floor(ex.age * 20) % 2 === 0 ? COLORS.redBase : COLORS.goldCity)
            : (Math.floor(ex.age * 18) % 2 === 0 ? COLORS.playerLime : COLORS.goldCity);
          drawExplosionPolygon(ctx, ex.x * width, ex.y * height, ex.r * height, ex.phase, color);
        }

        // Cities
        for (let i = 0; i < state.cities.length; i++) {
          const c = state.cities[i];
          if (!c.alive) continue;
          drawCityPolygon(ctx, c.x * width, GROUND_Y * height + 2, c.w * width, c.h * height);
        }

        // Central red silo
        const siloWTop = width * 0.075;
        const siloWBot = width * 0.115;
        const siloCx = SILO_X * width;
        const siloTop = SILO_TOP_Y * height;
        const siloBot = GROUND_Y * height + 4;
        drawPolygon(
          ctx,
          [
            [siloCx - siloWTop / 2, siloTop],
            [siloCx + siloWTop / 2, siloTop],
            [siloCx + siloWBot / 2, siloBot],
            [siloCx - siloWBot / 2, siloBot]
          ],
          COLORS.redBase,
          null,
          0
        );

        // Red ground bar
        const barMargin = width * 0.01;
        const barH = height * 0.052;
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

        const ammoSlots = [
          [-0.025, 0.027], [-0.0085, 0.027], [0.0085, 0.027], [0.025, 0.027],
          [-0.036, 0.085], [-0.0215, 0.085], [-0.007, 0.085], [0.007, 0.085], [0.0215, 0.085], [0.036, 0.085]
        ];
        for (let i = 0; i < Math.min(state.ammo, ammoSlots.length); i++) {
          const [ox, oy] = ammoSlots[i];
          drawRocketChevron(ctx, (SILO_X + ox) * width, (SILO_TOP_Y + oy) * height, width * 0.014, height * 0.035);
        }

        // Yellow crosshair
        const cx = state.crosshairX * width;
        const cy = state.crosshairY * height;
        const arm = height * (0.032 + state.crosshairPulse * 0.01);
        const gap = height * 0.008;
        ctx.save();
        ctx.strokeStyle = COLORS.playerLime;
        ctx.lineWidth = Math.max(2.5, height * 0.005);
        ctx.beginPath();
        ctx.moveTo(cx - arm, cy); ctx.lineTo(cx - gap, cy);
        ctx.moveTo(cx + gap, cy); ctx.lineTo(cx + arm, cy);
        ctx.moveTo(cx, cy - arm); ctx.lineTo(cx, cy - gap);
        ctx.moveTo(cx, cy + gap); ctx.lineTo(cx, cy + arm);
        ctx.stroke();
        ctx.restore();

        if (state.rebuildFlashTimer > 0) {
          ctx.save();
          ctx.fillStyle = `rgba(255, 229, 153, ${(state.rebuildFlashTimer * 0.7).toFixed(3)})`;
          ctx.fillRect(0, 0, width, height);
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
