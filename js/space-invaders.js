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

  const INVADER_ROWS = 4;
  const INVADER_COLS = 10;
  const TARGET_REMAINING_INVADERS = 18;
  const MAX_PLAYER_SHOTS = 2;
  const BUNKER_COLS = 12;
  const BUNKER_ROWS = 8;

  // Arch silhouette matching Slide 4 bunkers (chamfered top corners + bottom arch cutout)
  function isCellInBunkerArch(r, c) {
    // Chamfer top-left and top-right corners
    if (r === 0 && (c < 2 || c > BUNKER_COLS - 3)) return false;
    if (r === 1 && (c < 1 || c > BUNKER_COLS - 2)) return false;
    // Bottom inverted arch cutout
    if (r === BUNKER_ROWS - 1 && c >= 2 && c <= BUNKER_COLS - 3) return false;
    if (r === BUNKER_ROWS - 2 && c >= 2 && c <= BUNKER_COLS - 3) return false;
    if (r === BUNKER_ROWS - 3 && c >= 3 && c <= BUNKER_COLS - 4) return false;
    return true;
  }

  function createBunkers() {
    const xs = [0.102, 0.305, 0.500, 0.703];
    const w = 0.115;
    const h = 0.155;
    const y = 0.688;
    return xs.map((x) => {
      const cells = [];
      for (let r = 0; r < BUNKER_ROWS; r++) {
        const row = [];
        for (let c = 0; c < BUNKER_COLS; c++) {
          row.push(isCellInBunkerArch(r, c) ? 1 : 0);
        }
        cells.push(row);
      }
      return { x, y, w, h, cells };
    });
  }

  function createInvaderFormation() {
    const invaders = [];
    const startX = 0.398;
    const startY = 0.048;
    const colSpacing = 0.0595;
    const rowSpacing = 0.108;
    const w = 0.044;
    const h = 0.062;
    for (let r = 0; r < INVADER_ROWS; r++) {
      for (let c = 0; c < INVADER_COLS; c++) {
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

  function createInitialSpaceInvadersState() {
    return {
      playerX: 0.125,
      playerY: 0.88,
      playerW: 0.067,
      playerH: 0.092,
      playerRecoil: 0,
      playerInvulnTimer: 0,
      playerFireCooldown: 0,
      playerShots: [], // up to 2 active bolts: [{ x, y, vy }]
      invaders: createInvaderFormation(),
      initialInvaderCount: INVADER_ROWS * INVADER_COLS,
      visitInvadersEliminated: 0,
      invaderDir: -1, // starts on right side matching Slide 4, marches left first
      stepTimer: 0,
      animFrame: 0,
      alienShots: [], // [{ x, y, vy, phase }]
      alienFireTimer: 0.9,
      bunkers: createBunkers(),
      saucer: null, // { x, y, vx, w, h, phase }
      saucerTimer: 8.5,
      bursts: [] // polygon explosion bursts
    };
  }

  // Animated polygonal invader silhouettes (2 poses per row type)
  function getInvaderPolygon(row, frame, x, y, w, h) {
    const f = frame % 2;
    if (row === 0) {
      // Top row: pointed squid polygon with animated tentacles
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
    if (row === 1 || row === 2) {
      // Middle rows: crab polygon with animated raised/lowered arms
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
    // Bottom row: wide octopus polygon with animated shifting legs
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

  // Player yellow cannon polygon matching Slide 4 silhouette
  function getPlayerCannonPolygon(x, y, w, h, recoilY) {
    const baseTop = y + h * 0.44 + recoilY;
    const tipTop = y + recoilY;
    const chamfer = w * 0.09;
    const barrelLeft = x + w * 0.36;
    const barrelRight = x + w * 0.64;
    const tipChamfer = w * 0.08;
    return [
      [x, y + h],
      [x, baseTop + h * 0.08],
      [x + chamfer, baseTop],
      [barrelLeft, baseTop],
      [barrelLeft, tipTop + h * 0.14],
      [barrelLeft + tipChamfer, tipTop],
      [barrelRight - tipChamfer, tipTop],
      [barrelRight, tipTop + h * 0.14],
      [barrelRight, baseTop],
      [x + w - chamfer, baseTop],
      [x + w, baseTop + h * 0.08],
      [x + w, y + h]
    ];
  }

  window.ArcadeMashup.slides.spaceInvaders = {
    id: 'space-invaders',
    title: 'Space Invaders',
    duration: DEFAULT_SLIDE_DURATION_SEC,
    transition: 'slide-from-right',
    transitionDuration: DEFAULT_TRANSITION_DURATION_SEC,
    stateVarName: 'spaceInvadersState',
    INVADER_ROWS,
    INVADER_COLS,
    BUNKER_ROWS,
    BUNKER_COLS,
    createInvaderFormation,
    createBunkers,
    getInvaderPolygon,
    getPlayerCannonPolygon,

    mount(mainEl, handoff) {
      if (!window.spaceInvadersState) {
        window.spaceInvadersState = createInitialSpaceInvadersState();
      }
      const state = window.spaceInvadersState;
      state.visitInvadersEliminated = 0;

      if (handoff) {
        if (typeof handoff.playerX === 'number') {
          state.playerX = Math.max(0.02, Math.min(1 - state.playerW - 0.02, handoff.playerX));
        }
        state.invaders = createInvaderFormation();
        if (Array.isArray(handoff.aliveMatrix)) {
          for (let i = 0; i < state.invaders.length; i++) {
            const inv = state.invaders[i];
            const idx = inv.row * INVADER_COLS + inv.col;
            if (idx < handoff.aliveMatrix.length) {
              inv.alive = Boolean(handoff.aliveMatrix[idx]);
            }
          }
        }
        // Fallback safety: if somehow all invaders were already removed, keep formation alive
        if (state.invaders.every((inv) => !inv.alive)) {
          state.invaders = createInvaderFormation();
        }
        state.initialInvaderCount = state.invaders.filter((inv) => inv.alive).length;
        state.invaderDir = -1;
        state.stepTimer = 0;
        state.animFrame = 0;
        state.playerShots = [];
        state.playerFireCooldown = 0;
        state.alienShots = [];
        state.bunkers = createBunkers();
        state.saucer = null;
        state.bursts = [];
      } else {
        const aliveNow = state.invaders.filter((inv) => inv.alive).length;
        if (aliveNow <= TARGET_REMAINING_INVADERS) {
          state.invaders = createInvaderFormation();
          state.initialInvaderCount = INVADER_ROWS * INVADER_COLS;
          state.invaderDir = -1;
          state.alienShots = [];
          state.bunkers = createBunkers();
        } else if (!state.initialInvaderCount || state.initialInvaderCount <= TARGET_REMAINING_INVADERS) {
          state.initialInvaderCount = aliveNow;
        }
      }

      const surface = createHiDPICanvas(mainEl);

      function spawnBurst(cx, cy, color, count = 6) {
        for (let i = 0; i < count; i++) {
          const a = (Math.PI * 2 * i) / count + Math.random() * 0.4;
          const spd = 0.08 + Math.random() * 0.12;
          state.bursts.push({
            x: cx,
            y: cy,
            vx: Math.cos(a) * spd,
            vy: Math.sin(a) * spd,
            size: 0.012 + Math.random() * 0.008,
            life: 0.3,
            maxLife: 0.3,
            color
          });
        }
      }

      function damageBunkerAt(px, py, radiusCells = 1) {
        for (let bIdx = 0; bIdx < state.bunkers.length; bIdx++) {
          const b = state.bunkers[bIdx];
          if (px < b.x || px > b.x + b.w || py < b.y || py > b.y + b.h) continue;
          const col = Math.floor(((px - b.x) / b.w) * BUNKER_COLS);
          const row = Math.floor(((py - b.y) / b.h) * BUNKER_ROWS);
          if (row >= 0 && row < BUNKER_ROWS && col >= 0 && col < BUNKER_COLS && b.cells[row][col]) {
            for (let dr = -radiusCells; dr <= radiusCells; dr++) {
              for (let dc = -radiusCells; dc <= radiusCells; dc++) {
                const rr = row + dr;
                const cc = col + dc;
                if (
                  rr >= 0 && rr < BUNKER_ROWS &&
                  cc >= 0 && cc < BUNKER_COLS &&
                  Math.abs(dr) + Math.abs(dc) <= radiusCells + 1
                ) {
                  b.cells[rr][cc] = 0;
                }
              }
            }
            return true;
          }
        }
        return false;
      }

      function erodeBunkersUnderInvaders() {
        for (let i = 0; i < state.invaders.length; i++) {
          const inv = state.invaders[i];
          if (!inv.alive) continue;
          for (let bIdx = 0; bIdx < state.bunkers.length; bIdx++) {
            const b = state.bunkers[bIdx];
            if (
              inv.x + inv.w < b.x || inv.x > b.x + b.w ||
              inv.y + inv.h < b.y || inv.y > b.y + b.h
            ) continue;
            const cellW = b.w / BUNKER_COLS;
            const cellH = b.h / BUNKER_ROWS;
            for (let r = 0; r < BUNKER_ROWS; r++) {
              for (let c = 0; c < BUNKER_COLS; c++) {
                if (!b.cells[r][c]) continue;
                const cx = b.x + (c + 0.5) * cellW;
                const cy = b.y + (r + 0.5) * cellH;
                if (cx >= inv.x && cx <= inv.x + inv.w && cy >= inv.y && cy <= inv.y + inv.h) {
                  b.cells[r][c] = 0;
                }
              }
            }
          }
        }
      }

      function update(dt) {
        state.playerRecoil = Math.max(0, state.playerRecoil - dt * 6);
        state.playerInvulnTimer = Math.max(0, state.playerInvulnTimer - dt);
        state.playerFireCooldown = Math.max(0, (state.playerFireCooldown || 0) - dt);
        if (!Array.isArray(state.playerShots)) state.playerShots = [];

        // Update bursts
        for (let i = state.bursts.length - 1; i >= 0; i--) {
          const p = state.bursts[i];
          p.life -= dt;
          if (p.life <= 0) {
            state.bursts.splice(i, 1);
          } else {
            p.x += p.vx * dt;
            p.y += p.vy * dt;
          }
        }

        // Player movement (Arrow keys or A/D)
        const playerSpeed = 0.52;
        if (keys.ArrowLeft || codeDown.KeyA) state.playerX -= playerSpeed * dt;
        if (keys.ArrowRight || codeDown.KeyD) state.playerX += playerSpeed * dt;
        state.playerX = Math.max(0.02, Math.min(1 - state.playerW - 0.02, state.playerX));

        // Player firing (Spacebar, up to 2 bullets in flight at a time)
        if ((justPressed.Space || keys.Space) && state.playerFireCooldown <= 0 && state.playerShots.length < MAX_PLAYER_SHOTS) {
          state.playerShots.push({
            x: state.playerX + state.playerW / 2,
            y: state.playerY - 0.015,
            vy: -1.15
          });
          state.playerFireCooldown = 0.16;
          state.playerRecoil = 1;
          sound.beep(720, 0.06, 'square', 0.045);
        }

        // Update player shots (up to 2 active)
        for (let si = state.playerShots.length - 1; si >= 0; si--) {
          const shot = state.playerShots[si];
          shot.y += shot.vy * dt;

          if (shot.y < 0) {
            state.playerShots.splice(si, 1);
          } else if (damageBunkerAt(shot.x, shot.y, 1)) {
            spawnBurst(shot.x, shot.y, COLORS.lightGrey, 4);
            state.playerShots.splice(si, 1);
            sound.beep(260, 0.04, 'square', 0.03);
          } else if (
            state.saucer &&
            shot.x >= state.saucer.x &&
            shot.x <= state.saucer.x + state.saucer.w &&
            shot.y >= state.saucer.y &&
            shot.y <= state.saucer.y + state.saucer.h
          ) {
            spawnBurst(state.saucer.x + state.saucer.w / 2, state.saucer.y + state.saucer.h / 2, COLORS.blue3, 8);
            state.saucer = null;
            state.playerShots.splice(si, 1);
            sound.beep(880, 0.14, 'triangle', 0.055);
          } else {
            // Check invader hit
            for (let i = 0; i < state.invaders.length; i++) {
              const inv = state.invaders[i];
              if (!inv.alive) continue;
              if (
                shot.x >= inv.x &&
                shot.x <= inv.x + inv.w &&
                shot.y >= inv.y &&
                shot.y <= inv.y + inv.h
              ) {
                inv.alive = false;
                state.visitInvadersEliminated = (state.visitInvadersEliminated || 0) + 1;
                spawnBurst(inv.x + inv.w / 2, inv.y + inv.h / 2, inv.color, 6);
                state.playerShots.splice(si, 1);
                sound.beep(520 - inv.row * 60, 0.07, 'square', 0.05);
                break;
              }
            }
          }
        }

        // Update mystery saucer
        if (state.saucer) {
          state.saucer.x += state.saucer.vx * dt;
          state.saucer.phase += dt * 10;
          if (state.saucer.x < -0.12 || state.saucer.x > 1.12) {
            state.saucer = null;
          }
        } else {
          state.saucerTimer -= dt;
          if (state.saucerTimer <= 0) {
            const fromLeft = Math.random() < 0.5;
            state.saucer = {
              x: fromLeft ? -0.08 : 1.02,
              y: 0.014,
              vx: fromLeft ? 0.16 : -0.16,
              w: 0.068,
              h: 0.028,
              phase: 0
            };
            state.saucerTimer = 11 + Math.random() * 6;
          }
        }

        // Count living invaders (Completion criteria: eliminate all invaders, do NOT start a new round)
        const living = state.invaders.filter((inv) => inv.alive);
        if (living.length === 0) {
          return;
        }

        // Invader march cadence speeds up as fewer invaders remain
        const ratio = living.length / (INVADER_ROWS * INVADER_COLS);
        const stepInterval = 0.08 + ratio * 0.46;
        state.stepTimer += dt;
        if (state.stepTimer >= stepInterval) {
          state.stepTimer -= stepInterval;
          state.animFrame = (state.animFrame + 1) % 2;

          let minX = 1;
          let maxX = 0;
          let maxY = 0;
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
            for (let i = 0; i < living.length; i++) {
              living[i].y += stepY;
            }
          } else {
            for (let i = 0; i < living.length; i++) {
              living[i].x += state.invaderDir * stepX;
            }
          }

          erodeBunkersUnderInvaders();
          sound.beep(state.animFrame === 0 ? 110 : 95, 0.04, 'triangle', 0.03);

          // If invaders reach player line -> give player another life by resetting formation & bunkers
          if (maxY >= state.playerY - 0.01) {
            spawnBurst(state.playerX + state.playerW / 2, state.playerY + state.playerH / 2, COLORS.playerYellow, 10);
            state.invaders = createInvaderFormation();
            state.invaderDir = -1;
            state.alienShots = [];
            state.bunkers = createBunkers();
            state.playerInvulnTimer = 1.0;
            sound.beep(140, 0.22, 'sawtooth', 0.05);
          }
        }

        // Alien firing from bottom-most living invaders per column
        state.alienFireTimer -= dt;
        if (state.alienFireTimer <= 0 && state.alienShots.length < 3) {
          const bottomByCol = new Map();
          for (let i = 0; i < living.length; i++) {
            const inv = living[i];
            const prev = bottomByCol.get(inv.col);
            if (!prev || inv.row > prev.row) {
              bottomByCol.set(inv.col, inv);
            }
          }
          const shooters = Array.from(bottomByCol.values());
          if (shooters.length > 0) {
            const chosen = shooters[Math.floor(Math.random() * shooters.length)];
            state.alienShots.push({
              x: chosen.x + chosen.w / 2,
              y: chosen.y + chosen.h,
              vy: 0.44 + (1 - ratio) * 0.16,
              phase: 0
            });
          }
          state.alienFireTimer = 0.55 + Math.random() * 0.75;
        }

        // Update alien shots
        for (let i = state.alienShots.length - 1; i >= 0; i--) {
          const shot = state.alienShots[i];
          shot.y += shot.vy * dt;
          shot.phase += dt * 22;

          if (shot.y > 1) {
            state.alienShots.splice(i, 1);
            continue;
          }

          if (damageBunkerAt(shot.x, shot.y, 1)) {
            spawnBurst(shot.x, shot.y, COLORS.lightGrey, 4);
            state.alienShots.splice(i, 1);
            continue;
          }

          // Hit player cannon -> seamlessly give another life (invulnerability blink, no lives display)
          if (
            state.playerInvulnTimer <= 0 &&
            shot.x >= state.playerX &&
            shot.x <= state.playerX + state.playerW &&
            shot.y >= state.playerY &&
            shot.y <= state.playerY + state.playerH
          ) {
            spawnBurst(state.playerX + state.playerW / 2, state.playerY + state.playerH / 2, COLORS.playerYellow, 10);
            state.alienShots.splice(i, 1);
            state.playerInvulnTimer = 1.1;
            sound.beep(150, 0.2, 'sawtooth', 0.05);
          }
        }
      }

      function render() {
        const { ctx } = surface;
        const { width, height } = surface.getSize();

        ctx.fillStyle = COLORS.bgMain;
        ctx.fillRect(0, 0, width, height);

        // Mystery saucer polygon (when active)
        if (state.saucer) {
          const s = state.saucer;
          const sx = s.x * width;
          const sy = s.y * height;
          const sw = s.w * width;
          const sh = s.h * height;
          const wobble = Math.sin(s.phase) * sh * 0.08;
          drawPolygon(
            ctx,
            [
              [sx + sw * 0.28, sy + wobble],
              [sx + sw * 0.72, sy - wobble],
              [sx + sw * 0.85, sy + sh * 0.45],
              [sx + sw, sy + sh * 0.65],
              [sx + sw * 0.8, sy + sh],
              [sx + sw * 0.2, sy + sh],
              [sx, sy + sh * 0.65],
              [sx + sw * 0.15, sy + sh * 0.45]
            ],
            COLORS.blue3,
            COLORS.strokeDark,
            1
          );
        }

        // Animated polygonal invaders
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

        // 4 Destructible arch bunkers (#EEEEEE)
        for (let bIdx = 0; bIdx < state.bunkers.length; bIdx++) {
          const b = state.bunkers[bIdx];
          const cellW = (b.w * width) / BUNKER_COLS;
          const cellH = (b.h * height) / BUNKER_ROWS;
          ctx.fillStyle = COLORS.lightGrey;
          for (let r = 0; r < BUNKER_ROWS; r++) {
            for (let c = 0; c < BUNKER_COLS; c++) {
              if (!b.cells[r][c]) continue;
              const cx = b.x * width + c * cellW;
              const cy = b.y * height + r * cellH;
              ctx.fillRect(cx - 0.3, cy - 0.3, cellW + 0.6, cellH + 0.6);
            }
          }
        }

        // Player laser bolts (#EEFF41 matching Slide 4, up to 2 in flight)
        const shots = state.playerShots || [];
        for (let si = 0; si < shots.length; si++) {
          const lx = shots[si].x * width;
          const ly = shots[si].y * height;
          const lw = Math.max(3, width * 0.003);
          const lh = height * 0.052;
          drawPolygon(
            ctx,
            [
              [lx, ly - lh * 0.2],
              [lx + lw / 2, ly],
              [lx + lw / 2, ly + lh],
              [lx - lw / 2, ly + lh],
              [lx - lw / 2, ly]
            ],
            COLORS.playerLime,
            null,
            0
          );
        }

        // Alien zig-zag laser bolts (white polygon)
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

        // Explosion polygon bursts
        for (let i = 0; i < state.bursts.length; i++) {
          const p = state.bursts[i];
          const alpha = Math.max(0, p.life / p.maxLife);
          const cx = p.x * width;
          const cy = p.y * height;
          const r = p.size * height * alpha;
          ctx.save();
          ctx.globalAlpha = alpha;
          drawPolygon(
            ctx,
            [
              [cx, cy - r],
              [cx + r, cy],
              [cx, cy + r],
              [cx - r, cy]
            ],
            p.color,
            COLORS.strokeDark,
            1
          );
          ctx.restore();
        }

        // Player yellow laser cannon polygon (blinks briefly during post-respawn invulnerability)
        const blinkOff = state.playerInvulnTimer > 0 && Math.floor(state.playerInvulnTimer * 16) % 2 === 0;
        if (!blinkOff) {
          const recoilPx = state.playerRecoil * height * 0.01;
          const pts = getPlayerCannonPolygon(
            state.playerX * width,
            state.playerY * height,
            state.playerW * width,
            state.playerH * height,
            recoilPx
          );
          drawPolygon(ctx, pts, COLORS.playerYellow, COLORS.strokeDark, 1);
        }
      }

      return {
        update,
        getProgress() {
          const alive = state.invaders.filter((inv) => inv.alive).length;
          const startAlive = Math.max(TARGET_REMAINING_INVADERS + 1, state.initialInvaderCount || INVADER_ROWS * INVADER_COLS);
          const completed = alive <= TARGET_REMAINING_INVADERS;
          return {
            progress: completed ? 1 : Math.max(0, Math.min(1, (startAlive - alive) / (startAlive - TARGET_REMAINING_INVADERS))),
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
