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

  const GROUND_Y = 0.916;
  const GROUND_BAR_H = 0.052;

  // 3 Red trapezoid bases matching Slides 8 (Lunar Lander) and 9 (Missile Command)
  const BASES = [
    { cx: 0.155, topY: 0.822, wTop: 0.052, wBot: 0.080, maxAmmo: 10 },
    { cx: 0.478, topY: 0.793, wTop: 0.075, wBot: 0.115, maxAmmo: 13 },
    { cx: 0.822, topY: 0.847, wTop: 0.052, wBot: 0.080, maxAmmo: 9 }
  ];

  // 3-row stacked chevron offsets [ox, oy] relative to each base's (cx, topY) matching Slide 9
  const BASE_AMMO_SLOTS = [
    // Left base (10 missiles: 3 top, 3 middle, 4 bottom)
    [
      [-0.017, 0.008], [0.0, 0.008], [0.017, 0.008],
      [-0.020, 0.042], [0.0, 0.042], [0.020, 0.042],
      [-0.027, 0.076], [-0.009, 0.076], [0.009, 0.076], [0.027, 0.076]
    ],
    // Center base (13 missiles: 4 top, 4 middle, 5 bottom)
    [
      [-0.027, 0.006], [-0.009, 0.006], [0.009, 0.006], [0.027, 0.006],
      [-0.030, 0.048], [-0.010, 0.048], [0.010, 0.048], [0.030, 0.048],
      [-0.040, 0.092], [-0.020, 0.092], [0.0, 0.092], [0.020, 0.092], [0.040, 0.092]
    ],
    // Right base (9 missiles: 3 top, 3 middle, 3 bottom)
    [
      [-0.017, 0.004], [0.0, 0.004], [0.017, 0.004],
      [-0.020, 0.032], [0.0, 0.032], [0.020, 0.032],
      [-0.023, 0.058], [0.0, 0.058], [0.023, 0.058]
    ]
  ];

  function createCities() {
    // 6 miniature Rampage-style 3-building cities arranged around the 3 bases (matching Slide 7)
    const xs = [0.063, 0.240, 0.373, 0.575, 0.700, 0.920];
    return xs.map((x) => ({ x, y: GROUND_Y, w: 0.072, h: 0.080, alive: true }));
  }

  function createBasesState() {
    return BASES.map((b, idx) => ({
      cx: b.cx,
      topY: b.topY,
      wTop: b.wTop,
      wBot: b.wBot,
      maxAmmo: b.maxAmmo,
      ammo: b.maxAmmo,
      slots: BASE_AMMO_SLOTS[idx]
    }));
  }

  function spawnEnemyMissile(cities, bases, startX, elapsedTime = 0) {
    const aliveTargets = cities.filter((c) => c.alive).map((c) => ({ x: c.x, y: GROUND_Y }));
    for (let i = 0; i < bases.length; i++) {
      if (bases[i].ammo > 0) {
        aliveTargets.push({ x: bases[i].cx, y: bases[i].topY + 0.03 });
      }
    }
    if (aliveTargets.length === 0) {
      aliveTargets.push({ x: 0.5, y: GROUND_Y });
    }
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
    const bases = createBasesState();
    const m1 = spawnEnemyMissile(cities, bases, 0.08, 0);
    m1.x = 0.11; m1.y = 0.14;
    const m2 = spawnEnemyMissile(cities, bases, 0.88, 0);
    m2.x = 0.855; m2.y = 0.11;
    const totalAmmo = bases.reduce((sum, b) => sum + b.ammo, 0);

    return {
      crosshairX: 0.245,
      crosshairY: 0.41,
      crosshairPulse: 0,
      bases,
      bonusShipMissile: null, // { x, y, active: true } if landed safely on Lunar Lander
      initialTotalAmmo: totalAmmo,
      cities,
      enemyMissiles: [m1, m2],
      elapsedTime: 0,
      spawnTimer: 1.8,
      counterMissiles: [],
      explosions: []
    };
  }

  // Miniature 3-building Rampage city cluster matching Slide 7 groups
  function drawCityCluster(ctx, cx, bottomY, w, h) {
    const left = cx - w / 2;
    // 3 skyscrapers in the exact Rampage proportions (4-story blue, 7-story mauve, 7-story pink)
    const specs = [
      { rx: 0.03, rw: 0.29, rh: 0.59, floors: 4, color: COLORS.bldgBlue },
      { rx: 0.355, rw: 0.29, rh: 0.96, floors: 7, color: COLORS.bldgMauve },
      { rx: 0.68, rw: 0.29, rh: 0.96, floors: 7, color: COLORS.bldgPink }
    ];
    for (let i = 0; i < specs.length; i++) {
      const s = specs[i];
      const bx = left + s.rx * w;
      const bw = s.rw * w;
      const bh = s.rh * h;
      const by = bottomY - bh;
      drawPolygon(ctx, [[bx, by], [bx + bw, by], [bx + bw, bottomY], [bx, bottomY]], s.color, COLORS.strokeDark, 0.7);

      // Tiny grey window grid
      const cols = 4;
      const padX = bw * 0.08;
      const stepX = (bw - padX * 2) / cols;
      const stepY = (bh * 0.92) / s.floors;
      const winW = Math.max(1, stepX * 0.68);
      const winH = Math.max(1, stepY * 0.58);
      ctx.fillStyle = COLORS.lightGrey;
      for (let r = 0; r < s.floors; r++) {
        for (let c = 0; c < cols; c++) {
          const wx = bx + padX + c * stepX + (stepX - winW) / 2;
          const wy = by + bh * 0.05 + r * stepY + (stepY - winH) / 2;
          ctx.fillRect(wx, wy, winW, winH);
        }
      }
    }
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

  function drawBasesAndTerrain(ctx, width, height, bases, missileRevealFrac = 1) {
    // 3 Red trapezoid bases (#CC0000)
    for (let i = 0; i < bases.length; i++) {
      const b = bases[i];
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

    // Stacked yellow missile chevrons on each base (supports one-by-one reveal during transition)
    const chevW = width * 0.0125;
    const chevH = height * 0.028;
    for (let bi = 0; bi < bases.length; bi++) {
      const b = bases[bi];
      const total = Math.min(b.ammo, b.slots.length);
      const visibleFloat = total * Math.max(0, Math.min(1, missileRevealFrac));
      for (let i = 0; i < total; i++) {
        const slotProg = Math.max(0, Math.min(1, visibleFloat - i));
        if (slotProg <= 0.01) continue;
        const [ox, oy] = b.slots[i];
        const scale = 0.35 + 0.65 * slotProg;
        drawRocketChevron(
          ctx,
          (b.cx + ox) * width,
          (b.topY + oy) * height,
          chevW * scale,
          chevH * scale
        );
      }
    }
  }

  function drawCrosshair(ctx, cx, cy, height, pulse = 0) {
    const arm = height * (0.032 + pulse * 0.01);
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
    GROUND_Y,
    BASES,
    BASE_AMMO_SLOTS,
    createCities,
    createBasesState,
    createInitialMissileCommandState,
    drawCityCluster,
    drawRocketChevron,
    drawBasesAndTerrain,
    drawCrosshair,

    mount(mainEl, handoff) {
      if (!window.missileCommandState) {
        window.missileCommandState = createInitialMissileCommandState();
      }
      const state = window.missileCommandState;

      // Reset fresh round when arriving via Lunar Lander transition or when previously completed
      const totalAmmoNow =
        state.bases.reduce((sum, b) => sum + b.ammo, 0) +
        (state.bonusShipMissile && state.bonusShipMissile.active ? 1 : 0);
      const aliveCitiesNow = state.cities.filter((c) => c.alive).length;

      if (handoff || totalAmmoNow <= 0 || aliveCitiesNow <= 1) {
        const fresh = createInitialMissileCommandState();
        Object.assign(state, fresh);
        if (handoff && handoff.bonusShipMissile) {
          state.bonusShipMissile = { ...handoff.bonusShipMissile, active: true };
          state.initialTotalAmmo += 1;
        }
      }

      const surface = createHiDPICanvas(mainEl);

      function getRemainingAmmo() {
        let sum = 0;
        for (let i = 0; i < state.bases.length; i++) {
          sum += state.bases[i].ammo;
        }
        if (state.bonusShipMissile && state.bonusShipMissile.active) {
          sum += 1;
        }
        return sum;
      }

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

        // Move yellow crosshair with arrow keys or ASWD
        const moveSpeed = 0.62;
        if (keys.ArrowLeft || codeDown.KeyA) state.crosshairX -= moveSpeed * dt;
        if (keys.ArrowRight || codeDown.KeyD) state.crosshairX += moveSpeed * dt;
        if (keys.ArrowUp || codeDown.KeyW) state.crosshairY -= moveSpeed * dt;
        if (keys.ArrowDown || codeDown.KeyS) state.crosshairY += moveSpeed * dt;
        state.crosshairX = Math.max(0.03, Math.min(0.97, state.crosshairX));
        state.crosshairY = Math.max(0.05, Math.min(0.76, state.crosshairY));

        // Launch counter-missile on Spacebar from nearest base (or landed Lunar Lander bonus missile!)
        if (justPressed.Space && getRemainingAmmo() > 0) {
          let bestSource = null;
          let bestDist = Infinity;

          for (let i = 0; i < state.bases.length; i++) {
            const b = state.bases[i];
            if (b.ammo <= 0) continue;
            const d = Math.abs(b.cx - state.crosshairX);
            if (d < bestDist) {
              bestDist = d;
              bestSource = { type: 'base', base: b, x: b.cx, y: b.topY };
            }
          }
          if (state.bonusShipMissile && state.bonusShipMissile.active) {
            const d = Math.abs(state.bonusShipMissile.x - state.crosshairX);
            if (d <= bestDist) {
              bestDist = d;
              bestSource = {
                type: 'bonus',
                x: state.bonusShipMissile.x,
                y: state.bonusShipMissile.y
              };
            }
          }

          if (bestSource) {
            const sx = bestSource.x;
            const sy = bestSource.y;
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
            if (bestSource.type === 'base') {
              bestSource.base.ammo -= 1;
            } else {
              state.bonusShipMissile.active = false;
            }
            state.crosshairPulse = 1;
            sound.beep(bestSource.type === 'bonus' ? 760 : 640, 0.06, 'square', 0.045);
          }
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
          state.enemyMissiles.push(spawnEnemyMissile(state.cities, state.bases, undefined, state.elapsedTime));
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
            const child = spawnEnemyMissile(state.cities, state.bases, m.x, state.elapsedTime);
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
              if (city.alive && Math.abs(m.x - city.x) < city.w * 0.72) {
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
      }

      function render() {
        const { ctx } = surface;
        const { width, height } = surface.getSize();

        ctx.fillStyle = COLORS.bgMain;
        ctx.fillRect(0, 0, width, height);

        // Incoming enemy missiles: blue trail + circular warhead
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

        // 6 miniature Rampage-style 3-building cities sitting along the red ground bar
        for (let i = 0; i < state.cities.length; i++) {
          const c = state.cities[i];
          if (!c.alive) continue;
          drawCityCluster(ctx, c.x * width, GROUND_Y * height, c.w * width, c.h * height);
        }

        // 3 Red trapezoid bases, red ground bar, and stacked yellow missiles
        drawBasesAndTerrain(ctx, width, height, state.bases, 1);

        // Bonus shrunken Asteroids spaceship missile (earned from safe Lunar Lander touchdown!)
        if (state.bonusShipMissile && state.bonusShipMissile.active) {
          drawRocketChevron(
            ctx,
            state.bonusShipMissile.x * width,
            state.bonusShipMissile.y * height,
            width * 0.015,
            height * 0.036
          );
        }

        // Yellow crosshair (#EEFF41)
        drawCrosshair(ctx, state.crosshairX * width, state.crosshairY * height, height, state.crosshairPulse);
      }

      return {
        update,
        getProgress() {
          const ammoLeft = getRemainingAmmo();
          const aliveCities = state.cities.filter((c) => c.alive).length;
          const ammoProg = 1 - ammoLeft / Math.max(1, state.initialTotalAmmo || 32);
          const cityProg = Math.min(1, (6 - aliveCities) / 5);
          const completed = ammoLeft <= 0 || aliveCities <= 1;
          return {
            progress: completed ? 1 : Math.max(0, Math.min(1, Math.max(ammoProg, cityProg))),
            completed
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
