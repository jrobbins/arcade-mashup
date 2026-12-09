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
  const INV_ROWS = 3;
  const INV_COLS = 8;

  function createCities() {
    const xs = [0.105, 0.228, 0.360, 0.608, 0.731, 0.863];
    return xs.map((x) => ({ x, y: 0.905, w: 0.062, h: 0.087, alive: true }));
  }

  function createInvaderWave() {
    const invaders = [];
    const startX = 0.51;
    const startY = 0.052;
    const colSpacing = 0.0595;
    const rowSpacing = 0.11;
    const w = 0.048;
    const h = 0.062;
    for (let r = 0; r < INV_ROWS; r++) {
      for (let c = 0; c < INV_COLS; c++) {
        invaders.push({
          row: r,
          col: c,
          x: startX + c * colSpacing,
          y: startY + r * rowSpacing,
          w,
          h,
          alive: true,
          color: COLORS.blueRows[r]
        });
      }
    }
    return invaders;
  }

  function createInitialState() {
    return {
      crosshairX: 0.245,
      crosshairY: 0.41,
      crosshairPulse: 0,
      ammo: MAX_AMMO,
      reloadTimer: 0,
      cities: createCities(),
      invaders: createInvaderWave(),
      invaderDir: -1,
      stepTimer: 0,
      animFrame: 0,
      alienShots: [],
      alienFireTimer: 1.2,
      counterMissiles: [],
      explosions: [],
      rebuildFlashTimer: 0
    };
  }

  function getInvaderPolygon(row, frame, x, y, w, h) {
    const f = frame % 2;
    if (row === 0) {
      const legOut = f === 0 ? 0.08 : -0.06;
      return [
        [x + w * 0.5, y],
        [x + w * 0.85, y + h * 0.25],
        [x + w * 0.95, y + h * 0.65],
        [x + w * (0.88 + legOut), y + h],
        [x + w * 0.68, y + h * 0.72],
        [x + w * 0.5, y + h * (f === 0 ? 0.95 : 0.78)],
        [x + w * 0.32, y + h * 0.72],
        [x + w * (0.12 - legOut), y + h],
        [x + w * 0.05, y + h * 0.65],
        [x + w * 0.15, y + h * 0.25]
      ];
    }
    if (row === 1) {
      const armY = f === 0 ? 0.15 : 0.75;
      const footIn = f === 0 ? 0.15 : 0.28;
      return [
        [x + w * 0.22, y],
        [x + w * 0.35, y + h * 0.18],
        [x + w * 0.65, y + h * 0.18],
        [x + w * 0.78, y],
        [x + w * 0.85, y + h * 0.32],
        [x + w, y + h * armY],
        [x + w, y + h * (armY + 0.22)],
        [x + w * 0.84, y + h * 0.68],
        [x + w * (1 - footIn), y + h],
        [x + w * 0.62, y + h * 0.78],
        [x + w * 0.38, y + h * 0.78],
        [x + w * footIn, y + h],
        [x + w * 0.16, y + h * 0.68],
        [x, y + h * (armY + 0.22)],
        [x, y + h * armY],
        [x + w * 0.15, y + h * 0.32]
      ];
    }
    const shift = f === 0 ? 0.07 : -0.07;
    return [
      [x + w * 0.2, y],
      [x + w * 0.8, y],
      [x + w, y + h * 0.35],
      [x + w, y + h * 0.68],
      [x + w * (0.85 + shift), y + h],
      [x + w * 0.66, y + h * 0.72],
      [x + w * (0.5 + shift * 0.5), y + h],
      [x + w * 0.34, y + h * 0.72],
      [x + w * (0.15 + shift), y + h],
      [x, y + h * 0.68],
      [x, y + h * 0.35]
    ];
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

  window.ArcadeMashup.slides.spaceInvadersMissileCommand = {
    id: 'space-invaders-missile-command',
    title: 'Space Invaders & Missile Command',
    duration: DEFAULT_SLIDE_DURATION_SEC,
    transition: 'slide-from-right',
    transitionDuration: DEFAULT_TRANSITION_DURATION_SEC,
    stateVarName: 'spaceInvadersMissileCommandState',

    mount(mainEl) {
      if (!window.spaceInvadersMissileCommandState) {
        window.spaceInvadersMissileCommandState = createInitialState();
      }
      const state = window.spaceInvadersMissileCommandState;
      const surface = createHiDPICanvas(mainEl);

      function spawnExplosion(x, y, maxR, isEnemy = false) {
        state.explosions.push({
          x, y,
          r: 0.008,
          maxR,
          age: 0,
          duration: isEnemy ? 0.7 : 1.0,
          isEnemy,
          phase: Math.random() * Math.PI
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

        // Automatic silo reload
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
          const speed = 1.08;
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
            spawnExplosion(cm.targetX, cm.targetY, 0.09, false);
            state.counterMissiles.splice(i, 1);
            sound.beep(220, 0.14, 'sawtooth', 0.045);
          } else {
            cm.x += cm.vx * dt;
            cm.y += cm.vy * dt;
          }
        }

        // March Space Invaders
        const living = state.invaders.filter((inv) => inv.alive);
        if (living.length === 0) {
          state.invaders = createInvaderWave();
          state.invaderDir = -1;
          state.alienShots = [];
          sound.beep(760, 0.14, 'triangle', 0.05);
        } else {
          const ratio = living.length / (INV_ROWS * INV_COLS);
          const stepInterval = 0.12 + ratio * 0.46;
          state.stepTimer += dt;
          if (state.stepTimer >= stepInterval) {
            state.stepTimer -= stepInterval;
            state.animFrame = (state.animFrame + 1) % 2;

            let minX = 1, maxX = 0, maxY = 0;
            for (let i = 0; i < living.length; i++) {
              minX = Math.min(minX, living[i].x);
              maxX = Math.max(maxX, living[i].x + living[i].w);
              maxY = Math.max(maxY, living[i].y + living[i].h);
            }

            const stepX = 0.018;
            const stepY = 0.036;
            const hitEdge =
              (state.invaderDir < 0 && minX - stepX < 0.025) ||
              (state.invaderDir > 0 && maxX + stepX > 0.975);

            if (hitEdge) {
              state.invaderDir *= -1;
              for (let i = 0; i < living.length; i++) living[i].y += stepY;
            } else {
              for (let i = 0; i < living.length; i++) living[i].x += state.invaderDir * stepX;
            }

            if (maxY >= SILO_TOP_Y - 0.02) {
              // Invaders reached cities -> reset wave & rebuild cities seamlessly
              state.cities = createCities();
              state.invaders = createInvaderWave();
              state.invaderDir = -1;
              state.alienShots = [];
              state.rebuildFlashTimer = 0.35;
              sound.beep(140, 0.2, 'sawtooth', 0.05);
            }
          }

          // Invaders drop bombs toward cities
          state.alienFireTimer -= dt;
          if (state.alienFireTimer <= 0 && state.alienShots.length < 3) {
            const bottomByCol = new Map();
            for (let i = 0; i < living.length; i++) {
              const inv = living[i];
              const prev = bottomByCol.get(inv.col);
              if (!prev || inv.row > prev.row) bottomByCol.set(inv.col, inv);
            }
            const shooters = Array.from(bottomByCol.values());
            if (shooters.length > 0) {
              const chosen = shooters[Math.floor(Math.random() * shooters.length)];
              state.alienShots.push({
                x: chosen.x + chosen.w / 2,
                y: chosen.y + chosen.h,
                vy: 0.22 + (1 - ratio) * 0.10,
                phase: 0
              });
            }
            state.alienFireTimer = 0.95 + Math.random() * 0.95;
          }
        }

        // Update explosions and check hits on invaders & alien shots
        for (let i = state.explosions.length - 1; i >= 0; i--) {
          const ex = state.explosions[i];
          ex.age += dt;
          ex.phase += dt * 4;
          const frac = ex.age / ex.duration;
          if (frac >= 1) {
            state.explosions.splice(i, 1);
            continue;
          }
          ex.r = frac < 0.55 ? ex.maxR * (frac / 0.55) : ex.maxR * (1 - (frac - 0.55) / 0.45);

          if (!ex.isEnemy) {
            // Destroy invaders touched by blast
            for (let k = 0; k < state.invaders.length; k++) {
              const inv = state.invaders[k];
              if (!inv.alive) continue;
              const dx = (inv.x + inv.w / 2 - ex.x) * aspect;
              const dy = inv.y + inv.h / 2 - ex.y;
              if (dx * dx + dy * dy <= (ex.r + 0.03) * (ex.r + 0.03)) {
                inv.alive = false;
                sound.beep(520 - inv.row * 60, 0.06, 'triangle', 0.045);
              }
            }
          }
        }

        // Update alien shots
        for (let i = state.alienShots.length - 1; i >= 0; i--) {
          const shot = state.alienShots[i];
          shot.y += shot.vy * dt;
          shot.phase += dt * 20;

          // Intercepted by player explosion
          let intercepted = false;
          for (let ei = 0; ei < state.explosions.length; ei++) {
            const ex = state.explosions[ei];
            if (ex.isEnemy) continue;
            const dx = (shot.x - ex.x) * aspect;
            const dy = shot.y - ex.y;
            if (dx * dx + dy * dy <= ex.r * ex.r) {
              intercepted = true;
              break;
            }
          }
          if (intercepted) {
            state.alienShots.splice(i, 1);
            continue;
          }

          if (shot.y >= GROUND_Y - 0.01) {
            spawnExplosion(shot.x, GROUND_Y - 0.01, 0.065, true);
            sound.beep(130, 0.16, 'sawtooth', 0.045);
            for (let ci = 0; ci < state.cities.length; ci++) {
              const c = state.cities[ci];
              if (c.alive && Math.abs(shot.x - c.x) < c.w * 0.85) c.alive = false;
            }
            state.alienShots.splice(i, 1);
          }
        }

        // All cities destroyed -> rebuild seamlessly
        if (state.cities.every((c) => !c.alive)) {
          state.cities = createCities();
          state.ammo = MAX_AMMO;
          state.rebuildFlashTimer = 0.35;
          sound.beep(580, 0.16, 'triangle', 0.05);
        }
      }

      function render() {
        const { ctx } = surface;
        const { width, height } = surface.getSize();

        ctx.fillStyle = COLORS.bgMain;
        ctx.fillRect(0, 0, width, height);

        // Marching invaders
        for (let i = 0; i < state.invaders.length; i++) {
          const inv = state.invaders[i];
          if (!inv.alive) continue;
          const pts = getInvaderPolygon(
            inv.row,
            state.animFrame,
            inv.x * width,
            inv.y * height,
            inv.w * width,
            inv.h * height
          );
          drawPolygon(ctx, pts, inv.color, COLORS.strokeDark, 1);
        }

        // Alien zig-zag shots
        for (let i = 0; i < state.alienShots.length; i++) {
          const shot = state.alienShots[i];
          const sx = shot.x * width;
          const sy = shot.y * height;
          const amp = Math.max(3, width * 0.004);
          const seg = height * 0.011;
          const flip = Math.sin(shot.phase) >= 0 ? 1 : -1;
          ctx.save();
          ctx.strokeStyle = COLORS.white;
          ctx.lineWidth = Math.max(2, width * 0.0022);
          ctx.beginPath();
          ctx.moveTo(sx, sy - seg * 2);
          ctx.lineTo(sx + amp * flip, sy - seg);
          ctx.lineTo(sx - amp * flip, sy);
          ctx.lineTo(sx + amp * flip, sy + seg);
          ctx.lineTo(sx, sy + seg * 2);
          ctx.stroke();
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

        // Stacked ammo chevrons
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
