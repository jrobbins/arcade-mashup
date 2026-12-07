(() => {
  'use strict';

  const {
    COLORS,
    DEFAULT_SLIDE_DURATION_SEC,
    DEFAULT_TRANSITION_DURATION_SEC,
    keys,
    justPressed,
    sound,
    createHiDPICanvas,
    drawPolygon
  } = window.ArcadeMashup;

  const SILO_X = 0.478;
  const SILO_TOP_Y = 0.793;
  const GROUND_Y = 0.916;
  const MAX_AMMO = 10;

  function createCities() {
    const xs = [0.105, 0.228, 0.360, 0.608, 0.731, 0.863];
    return xs.map((x) => ({ x, y: 0.905, w: 0.062, h: 0.087, alive: true }));
  }

  function spawnEnemyMissile(cities, startX, elapsedTime = 0) {
    const aliveTargets = cities.filter((c) => c.alive).map((c) => ({ x: c.x, y: GROUND_Y }));
    aliveTargets.push({ x: SILO_X, y: SILO_TOP_Y + 0.04 });
    const target = aliveTargets[Math.floor(Math.random() * aliveTargets.length)];
    const sx = startX !== undefined ? startX : 0.04 + Math.random() * 0.92;
    const dx = target.x - sx;
    const dy = target.y;
    const dist = Math.hypot(dx, dy) || 1;
    // Incoming missiles start slow and gradually speed up over time
    const ramp = Math.min(1, elapsedTime / 55);
    const baseSpeed = 0.045 + ramp * 0.095;
    const speed = baseSpeed + Math.random() * 0.022;
    return {
      startX: sx,
      startY: 0,
      x: sx,
      y: 0,
      vx: (dx / dist) * speed,
      vy: (dy / dist) * speed,
      targetX: target.x,
      targetY: target.y,
      canSplit: Math.random() < 0.22,
      splitY: 0.28 + Math.random() * 0.22
    };
  }

  function createInitialMissileCommandState() {
    const cities = createCities();
    // Start with 2 slow descending blue missiles matching Slide 7
    const m1 = spawnEnemyMissile(cities, 0.04, 0);
    m1.x = 0.068; m1.y = 0.145;
    const m2 = spawnEnemyMissile(cities, 0.88, 0);
    m2.x = 0.865; m2.y = 0.11;

    return {
      crosshairX: 0.245,
      crosshairY: 0.41,
      crosshairPulse: 0,
      ammo: MAX_AMMO,
      reloadTimer: 0,
      cities,
      enemyMissiles: [m1, m2],
      elapsedTime: 0,
      spawnTimer: 1.8,
      counterMissiles: [],
      explosions: [],
      rebuildFlashTimer: 0
    };
  }

  function drawCityPolygon(ctx, cx, bottomY, w, h) {
    const left = cx - w / 2;
    const pts = [
      [left, bottomY],
      [left + w * 0.04, bottomY - h * 0.78],
      [left + w * 0.20, bottomY - h * 0.42],
      [left + w * 0.34, bottomY - h * 0.98],
      [left + w * 0.49, bottomY - h * 0.42],
      [left + w * 0.65, bottomY - h * 0.96],
      [left + w * 0.79, bottomY - h * 0.44],
      [left + w * 0.92, bottomY - h * 0.78],
      [left + w, bottomY]
    ];
    drawPolygon(ctx, pts, COLORS.goldCity, COLORS.strokeDark, 1);
  }

  function drawRocketChevron(ctx, cx, cy, w, h) {
    const pts = [
      [cx, cy - h * 0.55],
      [cx + w * 0.5, cy + h * 0.55],
      [cx, cy + h * 0.2],
      [cx - w * 0.5, cy + h * 0.55]
    ];
    drawPolygon(ctx, pts, COLORS.playerLime, null, 0);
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

  window.ArcadeMashup.slides.missileCommand = {
    id: 'missile-command',
    title: 'Missile Command',
    duration: DEFAULT_SLIDE_DURATION_SEC,
    transition: 'slide-from-right',
    transitionDuration: DEFAULT_TRANSITION_DURATION_SEC,
    stateVarName: 'missileCommandState',

    mount(mainEl) {
      if (!window.missileCommandState) {
        window.missileCommandState = createInitialMissileCommandState();
      }
      const state = window.missileCommandState;
      const surface = createHiDPICanvas(mainEl);

      function spawnExplosion(x, y, maxR, isEnemy = false) {
        state.explosions.push({
          x,
          y,
          r: 0.008,
          maxR,
          age: 0,
          duration: isEnemy ? 0.75 : 1.05,
          isEnemy,
          phase: Math.random() * Math.PI
        });
      }

      function update(dt) {
        const { width, height } = surface.getSize();
        const aspect = width / height;

        state.elapsedTime = (state.elapsedTime || 0) + dt;
        state.crosshairPulse = Math.max(0, state.crosshairPulse - dt * 5);
        state.rebuildFlashTimer = Math.max(0, state.rebuildFlashTimer - dt);

        // Move yellow crosshair with arrow keys
        const moveSpeed = 0.62;
        if (keys.ArrowLeft) state.crosshairX -= moveSpeed * dt;
        if (keys.ArrowRight) state.crosshairX += moveSpeed * dt;
        if (keys.ArrowUp) state.crosshairY -= moveSpeed * dt;
        if (keys.ArrowDown) state.crosshairY += moveSpeed * dt;
        state.crosshairX = Math.max(0.03, Math.min(0.97, state.crosshairX));
        state.crosshairY = Math.max(0.05, Math.min(0.76, state.crosshairY));

        // Automatic silo reload if empty
        if (state.ammo <= 0) {
          state.reloadTimer -= dt;
          if (state.reloadTimer <= 0) {
            state.ammo = MAX_AMMO;
            sound.beep(540, 0.08, 'triangle', 0.04);
          }
        }

        // Launch counter-missile on Spacebar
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
          if (state.ammo <= 0) {
            state.reloadTimer = 0.9;
          }
          state.crosshairPulse = 1;
          sound.beep(640, 0.06, 'square', 0.045);
        }

        // Update player counter-missiles
        for (let i = state.counterMissiles.length - 1; i >= 0; i--) {
          const cm = state.counterMissiles[i];
          cm.remaining -= dt;
          if (cm.remaining <= 0) {
            spawnExplosion(cm.targetX, cm.targetY, 0.085, false);
            state.counterMissiles.splice(i, 1);
            sound.beep(220, 0.14, 'sawtooth', 0.045);
          } else {
            cm.x += cm.vx * dt;
            cm.y += cm.vy * dt;
          }
        }

        // Spawn incoming blue ballistic missiles (starting slow and gradually speeding up)
        state.spawnTimer -= dt;
        if (state.spawnTimer <= 0 && state.enemyMissiles.length < 7) {
          state.enemyMissiles.push(spawnEnemyMissile(state.cities, undefined, state.elapsedTime));
          const ramp = Math.min(1, state.elapsedTime / 55);
          state.spawnTimer = Math.max(0.75, 1.85 - ramp * 0.85) + Math.random() * 0.9;
        }

        // Update incoming enemy missiles
        for (let i = state.enemyMissiles.length - 1; i >= 0; i--) {
          const m = state.enemyMissiles[i];
          m.x += m.vx * dt;
          m.y += m.vy * dt;

          // MIRV split mid-air
          if (m.canSplit && m.y >= m.splitY && state.enemyMissiles.length < 9) {
            m.canSplit = false;
            const child = spawnEnemyMissile(state.cities, m.x, state.elapsedTime);
            child.startX = m.x;
            child.startY = m.y;
            child.x = m.x;
            child.y = m.y;
            child.canSplit = false;
            state.enemyMissiles.push(child);
          }

          // Check interception by active explosions
          let intercepted = false;
          for (let ei = 0; ei < state.explosions.length; ei++) {
            const ex = state.explosions[ei];
            const dx = (m.x - ex.x) * aspect;
            const dy = m.y - ex.y;
            if (dx * dx + dy * dy <= ex.r * ex.r) {
              intercepted = true;
              spawnExplosion(m.x, m.y, 0.065, false);
              sound.beep(480, 0.09, 'triangle', 0.045);
              break;
            }
          }
          if (intercepted) {
            state.enemyMissiles.splice(i, 1);
            continue;
          }

          // Impact with ground / cities
          if (m.y >= GROUND_Y - 0.01) {
            spawnExplosion(m.x, GROUND_Y - 0.01, 0.068, true);
            sound.beep(130, 0.18, 'sawtooth', 0.05);
            for (let ci = 0; ci < state.cities.length; ci++) {
              const city = state.cities[ci];
              if (city.alive && Math.abs(m.x - city.x) < city.w * 0.85) {
                city.alive = false;
              }
            }
            state.enemyMissiles.splice(i, 1);
          }
        }

        // Update explosions (expand for 55% of duration, then contract)
        for (let i = state.explosions.length - 1; i >= 0; i--) {
          const ex = state.explosions[i];
          ex.age += dt;
          ex.phase += dt * 4;
          const frac = ex.age / ex.duration;
          if (frac >= 1) {
            state.explosions.splice(i, 1);
          } else if (frac < 0.55) {
            ex.r = ex.maxR * (frac / 0.55);
          } else {
            ex.r = ex.maxR * (1 - (frac - 0.55) / 0.45);
          }
        }

        // If all cities are destroyed -> give player another life by rebuilding seamlessly
        if (state.cities.every((c) => !c.alive)) {
          state.cities = createCities();
          state.ammo = MAX_AMMO;
          state.enemyMissiles = [];
          state.rebuildFlashTimer = 0.35;
          sound.beep(580, 0.16, 'triangle', 0.05);
        }
      }

      function render() {
        const { ctx } = surface;
        const { width, height } = surface.getSize();

        ctx.fillStyle = COLORS.bgMain;
        ctx.fillRect(0, 0, width, height);

        // Incoming enemy missiles: blue trail + circular warhead matching Slide 7
        for (let i = 0; i < state.enemyMissiles.length; i++) {
          const m = state.enemyMissiles[i];
          ctx.save();
          ctx.strokeStyle = COLORS.blueDark;
          ctx.lineWidth = Math.max(2, width * 0.0022);
          ctx.beginPath();
          ctx.moveTo(m.startX * width, m.startY * height);
          ctx.lineTo(m.x * width, m.y * height);
          ctx.stroke();

          ctx.beginPath();
          ctx.arc(m.x * width, m.y * height, Math.max(4, height * 0.009), 0, Math.PI * 2);
          ctx.fillStyle = COLORS.blueDark;
          ctx.fill();
          ctx.strokeStyle = COLORS.blue2;
          ctx.lineWidth = 1;
          ctx.stroke();
          ctx.restore();
        }

        // Player counter-missiles: yellow trail + target X marker
        for (let i = 0; i < state.counterMissiles.length; i++) {
          const cm = state.counterMissiles[i];
          ctx.save();
          ctx.strokeStyle = COLORS.playerLime;
          ctx.lineWidth = Math.max(1.8, width * 0.0018);
          ctx.beginPath();
          ctx.moveTo(cm.startX * width, cm.startY * height);
          ctx.lineTo(cm.x * width, cm.y * height);
          ctx.stroke();

          // Small target marker at destination
          const tx = cm.targetX * width;
          const ty = cm.targetY * height;
          const m = Math.max(4, height * 0.009);
          ctx.strokeStyle = COLORS.cream;
          ctx.lineWidth = 1.5;
          ctx.beginPath();
          ctx.moveTo(tx - m, ty - m);
          ctx.lineTo(tx + m, ty + m);
          ctx.moveTo(tx + m, ty - m);
          ctx.lineTo(tx - m, ty + m);
          ctx.stroke();
          ctx.restore();
        }

        // Polygonal explosions
        for (let i = 0; i < state.explosions.length; i++) {
          const ex = state.explosions[i];
          const color = ex.isEnemy
            ? (Math.floor(ex.age * 20) % 2 === 0 ? COLORS.redBase : COLORS.goldCity)
            : (Math.floor(ex.age * 18) % 2 === 0 ? COLORS.playerLime : COLORS.goldCity);
          drawExplosionPolygon(ctx, ex.x * width, ex.y * height, ex.r * height, ex.phase, color);
        }

        // 6 Gold cities (#FFE599) sitting on the red ground bar
        for (let i = 0; i < state.cities.length; i++) {
          const c = state.cities[i];
          if (!c.alive) continue;
          drawCityPolygon(ctx, c.x * width, GROUND_Y * height + 2, c.w * width, c.h * height);
        }

        // Central red trapezoid missile battery (#CC0000)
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

        // Red ground bar (#CC0000)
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

        // Stacked yellow missile chevrons inside the central red battery (up to 10)
        const ammoSlots = [
          // Top row (4)
          [-0.025, 0.027], [-0.0085, 0.027], [0.0085, 0.027], [0.025, 0.027],
          // Bottom row (6)
          [-0.036, 0.085], [-0.0215, 0.085], [-0.007, 0.085], [0.007, 0.085], [0.0215, 0.085], [0.036, 0.085]
        ];
        const chevW = width * 0.014;
        const chevH = height * 0.035;
        for (let i = 0; i < Math.min(state.ammo, ammoSlots.length); i++) {
          const [ox, oy] = ammoSlots[i];
          drawRocketChevron(ctx, (SILO_X + ox) * width, (SILO_TOP_Y + oy) * height, chevW, chevH);
        }

        // Yellow crosshair (#EEFF41 matching Slide 7)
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

        // Brief flash when cities rebuild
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
