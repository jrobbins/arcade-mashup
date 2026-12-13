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

  const COLS = 21;
  const ROWS = 12;
  const BORDER_FRAC = 0.024;

  // Exact Slide 37 Pengo colors
  const ICE_FILL = '#A4C2F4';
  const ICE_HI = '#D9E8FF';
  const ICE_SHADE = '#6D9EEB';
  const DIAMOND_FILL = '#FFE599';
  const DIAMOND_STROKE = '#F1C232';
  const SNOBEE_RED = '#FF0000';
  const SNOBEE_CREST = '#058DC7';
  const PENGO_FEET = '#BF9000';

  // Exact 21x12 ice-block maze layout from Slide 37 ('#' = ice block, 'D' = diamond block, '.' = open corridor)
  const MAZE_TEMPLATE = [
    '.##########.#########',
    '.#........#.#.......#',
    '.###..###.#.######..#',
    '.#.#..#.#.#.#..###..#',
    '.#.#.##.###.#........',
    '...#.#......#..###..#',
    '####.#..##D###.######',
    '#..#.#..#..........##',
    '#..#.##.#..#######.##',
    '#..#.#..#..##......##',
    '#....##.....#####D###',
    '#####D#####.....#####'
  ];

  // Cell types: 0 = empty, 1 = normal ice block, 2 = indestructible diamond block
  function createInitialGrid() {
    const grid = [];
    for (let r = 0; r < ROWS; r++) {
      const row = new Uint8Array(COLS);
      const line = MAZE_TEMPLATE[r];
      for (let c = 0; c < COLS; c++) {
        const ch = line[c];
        row[c] = ch === 'D' ? 2 : ch === '#' ? 1 : 0;
      }
      grid.push(row);
    }
    return grid;
  }

  function createInitialPengoState() {
    return {
      grid: createInitialGrid(),
      player: {
        x: 11,
        y: 1,
        dirX: 0,
        dirY: 1,
        facingX: 1,
        walkPhase: 0,
        pushAnim: 0,
        invulnTimer: 0.9
      },
      // Exact Slide 37 spawn positions for all 4 Sno-Bees
      enemies: [
        { id: 0, x: 14, y: 1, dirX: 1, dirY: 0, facingX: 1, walkPhase: 0, stunned: 0, meltTimer: 4.5, ridingBlockId: -1, alive: true },
        { id: 1, x: 14, y: 6, dirX: 0, dirY: 1, facingX: -1, walkPhase: 0, stunned: 0, meltTimer: 5.5, ridingBlockId: -1, alive: true },
        { id: 2, x: 2, y: 3, dirX: 0, dirY: 1, facingX: 1, walkPhase: 0, stunned: 0, meltTimer: 4.0, ridingBlockId: -1, alive: true },
        { id: 3, x: 2, y: 8, dirX: 0, dirY: -1, facingX: 1, walkPhase: 0, stunned: 0, meltTimer: 6.0, ridingBlockId: -1, alive: true }
      ],
      totalEnemies: 4,
      slidingBlocks: [], // { id, x, y, dx, dy, type, crushedIds: [] }
      nextSlideId: 1,
      wallShake: { side: null, timer: 0 }, // 'top' | 'bottom' | 'left' | 'right'
      diamondBonusTriggered: false,
      diamondFlashTimer: 0,
      particles: [],
      elapsed: 0,
      finishDelay: 0.45
    };
  }

  function getBoardRect(width, height) {
    const padX = width * BORDER_FRAC;
    const padY = height * BORDER_FRAC;
    const bw = width - padX * 2;
    const bh = height - padY * 2;
    return {
      left: padX,
      top: padY,
      bw,
      bh,
      cellW: bw / COLS,
      cellH: bh / ROWS
    };
  }

  function drawRoundedRect(ctx, x, y, w, h, r, fill, stroke, lineWidth) {
    const rad = Math.min(r, w * 0.5, h * 0.5);
    ctx.beginPath();
    ctx.moveTo(x + rad, y);
    ctx.lineTo(x + w - rad, y);
    ctx.quadraticCurveTo(x + w, y, x + w, y + rad);
    ctx.lineTo(x + w, y + h - rad);
    ctx.quadraticCurveTo(x + w, y + h, x + w - rad, y + h);
    ctx.lineTo(x + rad, y + h);
    ctx.quadraticCurveTo(x, y + h, x, y + h - rad);
    ctx.lineTo(x, y + rad);
    ctx.quadraticCurveTo(x, y, x + rad, y);
    ctx.closePath();
    if (fill) {
      ctx.fillStyle = fill;
      ctx.fill();
    }
    if (stroke && lineWidth > 0) {
      ctx.strokeStyle = stroke;
      ctx.lineWidth = lineWidth;
      ctx.stroke();
    }
  }

  // Draw rounded ice block (#A4C2F4 matching Slide 37) or sparkling golden Diamond Block
  function drawIceBlock(ctx, x, y, w, h, type, elapsed) {
    const pad = Math.max(1.2, Math.min(w, h) * 0.05);
    const bx = x + pad;
    const by = y + pad;
    const bw = w - pad * 2;
    const bh = h - pad * 2;
    const rad = Math.min(bw, bh) * 0.22;

    if (type === 2) {
      // Sparkling Diamond Block
      const pulse = 0.5 + 0.5 * Math.sin(elapsed * 7);
      drawRoundedRect(ctx, bx, by, bw, bh, rad, DIAMOND_FILL, DIAMOND_STROKE, 2.0);
      const cx = bx + bw * 0.5;
      const cy = by + bh * 0.5;
      drawPolygon(
        ctx,
        [[cx, by + bh * 0.14], [bx + bw * 0.84, cy], [cx, by + bh * 0.86], [bx + bw * 0.16, cy]],
        pulse > 0.5 ? COLORS.white : COLORS.playerYellow,
        DIAMOND_STROKE,
        1.2
      );
      return;
    }

    // Classic light-blue rounded ice cube matching Slide 37 (#A4C2F4)
    drawRoundedRect(ctx, bx, by, bw, bh, rad, ICE_FILL, COLORS.strokeDark, 1.1);
    // Crisp top-left icy highlight & bottom-right bevel shade
    ctx.fillStyle = ICE_HI;
    ctx.fillRect(bx + rad * 0.6, by + bh * 0.12, bw - rad * 1.2, Math.max(2, bh * 0.12));
    ctx.fillStyle = ICE_SHADE;
    ctx.fillRect(bx + rad * 0.6, by + bh * 0.78, bw - rad * 1.2, Math.max(2, bh * 0.11));
  }

  // Draw Pengo penguin matching Slide 37 (#EEFF41 body/flippers, #FFFFFF belly/eyes, #BF9000 webbed feet & beak)
  function drawPengo(ctx, cx, cy, size, facingX, walkPhase, pushAnim, invulnTimer) {
    ctx.save();
    if (invulnTimer > 0 && Math.floor(invulnTimer * 16) % 2 === 0) {
      ctx.globalAlpha = 0.45;
    }
    ctx.translate(cx, cy);
    const s = size * 0.48;
    const flip = facingX < 0 ? -1 : 1;
    const waddle = Math.sin(walkPhase) * s * 0.14;
    const lunge = pushAnim > 0 ? s * 0.22 * (pushAnim / 0.16) : 0;

    ctx.save();
    ctx.scale(flip, 1);
    ctx.translate(lunge, 0);

    // Two ochre webbed feet (#BF9000)
    ctx.fillStyle = PENGO_FEET;
    ctx.beginPath();
    ctx.ellipse(-s * 0.30 - waddle, s * 0.82, s * 0.28, s * 0.16, 0, 0, Math.PI * 2);
    ctx.ellipse(s * 0.30 + waddle, s * 0.82, s * 0.28, s * 0.16, 0, 0, Math.PI * 2);
    ctx.fill();

    // Yellow outer penguin body (#EEFF41)
    drawPolygon(
      ctx,
      [[0, -s * 0.92], [s * 0.62, s * 0.72], [-s * 0.62, s * 0.72]],
      COLORS.playerLime,
      COLORS.strokeDark,
      1.1
    );

    // Yellow side flippers
    ctx.fillStyle = COLORS.playerLime;
    ctx.strokeStyle = COLORS.strokeDark;
    ctx.lineWidth = 0.9;
    ctx.fillRect(-s * 0.78, -s * 0.14, s * 0.24, s * 0.56);
    ctx.strokeRect(-s * 0.78, -s * 0.14, s * 0.24, s * 0.56);
    ctx.fillRect(s * 0.54, -s * 0.14 - lunge * 0.4, s * 0.26, s * 0.56);
    ctx.strokeRect(s * 0.54, -s * 0.14 - lunge * 0.4, s * 0.26, s * 0.56);

    // White belly triangle (#FFFFFF)
    drawPolygon(
      ctx,
      [[0, -s * 0.26], [s * 0.36, s * 0.62], [-s * 0.36, s * 0.62]],
      COLORS.white,
      null,
      0
    );

    // Two white eyes with black pupils
    for (const ex of [-s * 0.18, s * 0.22]) {
      ctx.beginPath();
      ctx.ellipse(ex, -s * 0.42, s * 0.17, s * 0.20, 0, 0, Math.PI * 2);
      ctx.fillStyle = COLORS.white;
      ctx.fill();
      ctx.beginPath();
      ctx.arc(ex + s * 0.05, -s * 0.42, s * 0.08, 0, Math.PI * 2);
      ctx.fillStyle = '#000000';
      ctx.fill();
    }

    // Small beak (#BF9000)
    drawPolygon(
      ctx,
      [[s * 0.10, -s * 0.26], [s * 0.48, -s * 0.18], [s * 0.10, -s * 0.10]],
      PENGO_FEET,
      COLORS.strokeDark,
      0.7
    );

    ctx.restore();
    ctx.restore();
  }

  // Draw Sno-Bee matching Slide 37 (#FF0000 round body, #FFFFFF eye, #000000 pupil, #058DC7 cyan crest/horn!)
  function drawSnoBee(ctx, cx, cy, size, facingX, walkPhase, stunned, elapsed) {
    ctx.save();
    ctx.translate(cx, cy);
    const r = size * 0.42;
    const bob = stunned > 0 ? 0 : Math.abs(Math.sin(walkPhase)) * r * 0.14;
    const flip = facingX < 0 ? -1 : 1;

    ctx.save();
    ctx.scale(flip, 1);

    // Small animated feet
    if (stunned <= 0) {
      const step = Math.sin(walkPhase) * r * 0.20;
      ctx.fillStyle = COLORS.playerYellow;
      ctx.fillRect(-r * 0.48 - step, r * 0.68, r * 0.34, r * 0.24);
      ctx.fillRect(r * 0.14 + step, r * 0.68, r * 0.34, r * 0.24);
    }

    // Main red round body (flashes cyan/white when stunned by wall shake or diamond alignment!)
    const stunFlash = stunned > 0 && Math.floor(elapsed * 10) % 2 === 0;
    ctx.beginPath();
    ctx.ellipse(0, -bob, r, r * 0.88, 0, 0, Math.PI * 2);
    ctx.fillStyle = stunFlash ? COLORS.blue4 : stunned > 0 ? SNOBEE_CREST : SNOBEE_RED;
    ctx.fill();
    ctx.strokeStyle = COLORS.strokeDark;
    ctx.lineWidth = 1.2;
    ctx.stroke();

    // Cyan triangular crest/fin on top-back (#058DC7 matching Slide 37 rtTriangle!)
    drawPolygon(
      ctx,
      [[-r * 0.45, -bob - r * 0.65], [r * 0.10, -bob - r * 1.18], [r * 0.22, -bob - r * 0.65]],
      SNOBEE_CREST,
      COLORS.strokeDark,
      1.0
    );

    // Big white eye with black pupil
    ctx.beginPath();
    ctx.ellipse(r * 0.26, -bob - r * 0.14, r * 0.30, r * 0.28, 0, 0, Math.PI * 2);
    ctx.fillStyle = COLORS.white;
    ctx.fill();
    ctx.beginPath();
    ctx.arc(r * 0.34, -bob - r * 0.14, r * 0.13, 0, Math.PI * 2);
    ctx.fillStyle = '#000000';
    ctx.fill();

    ctx.restore();
    ctx.restore();
  }

  function drawPengoScene(ctx, width, height, state, alpha = 1) {
    ctx.save();
    if (alpha < 1) ctx.globalAlpha = Math.max(0, alpha);

    // Playfield background (#134F5C)
    ctx.fillStyle = COLORS.bgMain;
    ctx.fillRect(0, 0, width, height);

    const b = getBoardRect(width, height);

    // 1. Outer perimeter ice-arena walls (shake visibly when Pengo pushes a border wall!)
    const wallColor = state.diamondFlashTimer > 0 && Math.floor(state.elapsed * 16) % 2 === 0
      ? COLORS.playerYellow
      : COLORS.accentTeal;
    const ws = state.wallShake;
    const shakeOff = ws.timer > 0 ? Math.sin(ws.timer * 55) * 4.5 : 0;

    ctx.fillStyle = wallColor;
    // Top wall
    ctx.fillRect(0, (ws.side === 'top' ? shakeOff : 0), width, b.top);
    // Bottom wall
    ctx.fillRect(0, b.top + b.bh + (ws.side === 'bottom' ? shakeOff : 0), width, height - (b.top + b.bh));
    // Left wall
    ctx.fillRect((ws.side === 'left' ? shakeOff : 0), 0, b.left, height);
    // Right wall
    ctx.fillRect(b.left + b.bw + (ws.side === 'right' ? shakeOff : 0), 0, width - (b.left + b.bw), height);

    // 2. Stationary Ice Blocks & Diamond Blocks in the 21x12 grid
    for (let r = 0; r < ROWS; r++) {
      for (let c = 0; c < COLS; c++) {
        const cell = state.grid[r][c];
        if (cell === 0) continue;
        drawIceBlock(ctx, b.left + c * b.cellW, b.top + r * b.cellH, b.cellW, b.cellH, cell, state.elapsed);
      }
    }

    // 3. Sliding Ice Blocks in motion
    for (let i = 0; i < state.slidingBlocks.length; i++) {
      const sb = state.slidingBlocks[i];
      drawIceBlock(ctx, b.left + sb.x * b.cellW, b.top + sb.y * b.cellH, b.cellW, b.cellH, sb.type, state.elapsed);
    }

    // 4. Sno-Bees
    const spriteSize = Math.min(b.cellW, b.cellH) * 0.92;
    for (let i = 0; i < state.enemies.length; i++) {
      const e = state.enemies[i];
      if (!e.alive) continue;
      const ex = b.left + (e.x + 0.5) * b.cellW;
      const ey = b.top + (e.y + 0.5) * b.cellH;
      drawSnoBee(ctx, ex, ey, spriteSize, e.facingX, e.walkPhase, e.stunned, state.elapsed);
    }

    // 5. Pengo player
    const p = state.player;
    const px = b.left + (p.x + 0.5) * b.cellW;
    const py = b.top + (p.y + 0.5) * b.cellH;
    drawPengo(ctx, px, py, spriteSize, p.facingX, p.walkPhase, p.pushAnim, p.invulnTimer);

    // 6. Ice shatter & squash burst particles
    for (let i = 0; i < state.particles.length; i++) {
      const pt = state.particles[i];
      const frac = Math.max(0, pt.life / pt.maxLife);
      ctx.save();
      ctx.globalAlpha = (alpha < 1 ? alpha : 1) * frac;
      ctx.fillStyle = pt.color;
      const r = Math.min(b.cellW, b.cellH) * 0.16 * frac;
      const sx = b.left + (pt.x + 0.5) * b.cellW;
      const sy = b.top + (pt.y + 0.5) * b.cellH;
      ctx.fillRect(sx - r, sy - r, r * 2, r * 2);
      ctx.restore();
    }

    ctx.restore();
  }

  window.ArcadeMashup.slides.pengo = {
    id: 'pengo',
    title: 'Pengo',
    duration: DEFAULT_SLIDE_DURATION_SEC,
    transitionDuration: DEFAULT_TRANSITION_DURATION_SEC,
    stateVarName: 'pengoState',
    COLS,
    ROWS,
    createInitialPengoState,
    drawPengoScene,

    mount(mainEl) {
      const surface = createHiDPICanvas(mainEl);
      const state = createInitialPengoState();
      window.pengoState = state;

      function spawnBurst(gx, gy, color, count) {
        for (let i = 0; i < count; i++) {
          const a = Math.random() * Math.PI * 2;
          const spd = 1.6 + Math.random() * 3.4;
          state.particles.push({
            x: gx,
            y: gy,
            vx: Math.cos(a) * spd,
            vy: Math.sin(a) * spd,
            life: 0.25 + Math.random() * 0.22,
            maxLife: 0.47,
            color
          });
        }
      }

      function isCellBlocked(c, r) {
        if (c < 0 || c >= COLS || r < 0 || r >= ROWS) return true;
        if (state.grid[r][c] !== 0) return true;
        for (let i = 0; i < state.slidingBlocks.length; i++) {
          const sb = state.slidingBlocks[i];
          if (Math.hypot(sb.x - c, sb.y - r) < 0.72) return true;
        }
        return false;
      }

      function checkDiamondAlignment() {
        if (state.diamondBonusTriggered) return;
        const diamonds = [];
        for (let r = 0; r < ROWS; r++) {
          for (let c = 0; c < COLS; c++) {
            if (state.grid[r][c] === 2) diamonds.push({ c, r });
          }
        }
        if (diamonds.length !== 3) return;

        // Check 3 in a contiguous horizontal row or vertical column
        const sameRow = diamonds[0].r === diamonds[1].r && diamonds[1].r === diamonds[2].r;
        const sameCol = diamonds[0].c === diamonds[1].c && diamonds[1].c === diamonds[2].c;
        let aligned = false;
        if (sameRow) {
          const cs = diamonds.map((d) => d.c).sort((a, b) => a - b);
          aligned = cs[1] === cs[0] + 1 && cs[2] === cs[1] + 1;
        } else if (sameCol) {
          const rs = diamonds.map((d) => d.r).sort((a, b) => a - b);
          aligned = rs[1] === rs[0] + 1 && rs[2] === rs[1] + 1;
        }

        if (aligned) {
          state.diamondBonusTriggered = true;
          state.diamondFlashTimer = 1.6;
          for (let i = 0; i < state.enemies.length; i++) {
            if (state.enemies[i].alive) state.enemies[i].stunned = 4.5;
          }
          sound.beep(660, 0.09, 'square', 0.07);
          sound.beep(880, 0.09, 'square', 0.07);
          sound.beep(1175, 0.16, 'square', 0.07);
        }
      }

      function respawnPlayer() {
        const p = state.player;
        spawnBurst(p.x, p.y, COLORS.playerLime, 12);
        sound.beep(150, 0.18, 'sawtooth', 0.06);
        // Respawn at (11, 1) if clear, otherwise nearest open cell
        let rx = 11;
        let ry = 1;
        if (state.grid[ry][rx] !== 0) {
          let bestDist = Infinity;
          for (let r = 0; r < ROWS; r++) {
            for (let c = 0; c < COLS; c++) {
              if (state.grid[r][c] === 0) {
                const d = Math.hypot(c - 11, r - 1);
                if (d < bestDist) {
                  bestDist = d;
                  rx = c;
                  ry = r;
                }
              }
            }
          }
        }
        p.x = rx;
        p.y = ry;
        p.invulnTimer = 1.8;
      }

      function pushAction() {
        const p = state.player;
        p.pushAnim = 0.16;
        const pc = Math.round(p.x);
        const pr = Math.round(p.y);
        const tc = pc + p.dirX;
        const tr = pr + p.dirY;

        // 1. Pushing an outer perimeter wall shakes it and stuns Sno-Bees touching that wall!
        if (tc < 0 || tc >= COLS || tr < 0 || tr >= ROWS) {
          const side = tc < 0 ? 'left' : tc >= COLS ? 'right' : tr < 0 ? 'top' : 'bottom';
          state.wallShake = { side, timer: 0.45 };
          sound.beep(140, 0.14, 'triangle', 0.06);
          for (let i = 0; i < state.enemies.length; i++) {
            const e = state.enemies[i];
            if (!e.alive) continue;
            const touching =
              (side === 'left' && e.x < 1.1) ||
              (side === 'right' && e.x > COLS - 2.1) ||
              (side === 'top' && e.y < 1.1) ||
              (side === 'bottom' && e.y > ROWS - 2.1);
            if (touching) {
              e.stunned = 3.8;
              spawnBurst(e.x, e.y, COLORS.white, 8);
              sound.beep(520, 0.08, 'square', 0.055);
            }
          }
          return;
        }

        // 2. Pushing an adjacent ice block: slide if open behind it, or shatter if backed up!
        const cellType = state.grid[tr][tc];
        if (cellType === 0) return;

        const behindC = tc + p.dirX;
        const behindR = tr + p.dirY;
        const backedUp =
          behindC < 0 ||
          behindC >= COLS ||
          behindR < 0 ||
          behindR >= ROWS ||
          state.grid[behindR][behindC] !== 0;

        if (backedUp) {
          if (cellType === 1) {
            // Shatter normal ice block!
            state.grid[tr][tc] = 0;
            spawnBurst(tc, tr, ICE_FILL, 12);
            spawnBurst(tc, tr, COLORS.white, 5);
            sound.beep(310, 0.07, 'square', 0.05);
          } else {
            // Diamond block is indestructible
            sound.beep(180, 0.05, 'triangle', 0.04);
          }
        } else {
          // Slide ice block swiftly across the corridor!
          state.grid[tr][tc] = 0;
          state.slidingBlocks.push({
            id: state.nextSlideId++,
            x: tc,
            y: tr,
            dx: p.dirX,
            dy: p.dirY,
            type: cellType,
            crushedIds: []
          });
          sound.beep(460, 0.07, 'triangle', 0.05);
        }
      }

      function update(dt) {
        state.elapsed += dt;
        const p = state.player;
        p.invulnTimer = Math.max(0, p.invulnTimer - dt);
        p.pushAnim = Math.max(0, p.pushAnim - dt);
        state.wallShake.timer = Math.max(0, state.wallShake.timer - dt);
        state.diamondFlashTimer = Math.max(0, state.diamondFlashTimer - dt);

        // Update burst particles
        for (let i = state.particles.length - 1; i >= 0; i--) {
          const pt = state.particles[i];
          pt.x += pt.vx * dt;
          pt.y += pt.vy * dt;
          pt.life -= dt;
          if (pt.life <= 0) state.particles.splice(i, 1);
        }

        const aliveCount = state.enemies.filter((e) => e.alive).length;
        if (aliveCount === 0) {
          state.finishDelay = Math.max(0, state.finishDelay - dt);
          return;
        }

        // 1. Player Input & Slow Grid-Aligned Movement
        const leftDown = !!(keys.ArrowLeft || codeDown.KeyA);
        const rightDown = !!(keys.ArrowRight || codeDown.KeyD);
        const upDown = !!(keys.ArrowUp || codeDown.KeyW);
        const downDown = !!(keys.ArrowDown || codeDown.KeyS);
        const pushJust = !!(justPressed.Space || codeJustPressed.Space);

        let moveX = (rightDown ? 1 : 0) - (leftDown ? 1 : 0);
        let moveY = (downDown ? 1 : 0) - (upDown ? 1 : 0);
        if (moveX !== 0 && moveY !== 0) {
          if (p.dirX !== 0) moveX = 0;
          else moveY = 0;
        }

        if (moveX !== 0 || moveY !== 0) {
          p.dirX = moveX;
          p.dirY = moveY;
          if (moveX !== 0) p.facingX = moveX;

          const pSpd = 3.4; // Deliberately slow classic pace!
          if (moveX !== 0) {
            // Safely align Y to the nearest open row center before sliding horizontally
            const curCol = Math.max(0, Math.min(COLS - 1, Math.round(p.x)));
            let targetY = Math.max(0, Math.min(ROWS - 1, Math.round(p.y)));
            if (isCellBlocked(curCol, targetY)) {
              const altY = p.y < targetY ? Math.floor(p.y) : Math.ceil(p.y);
              if (!isCellBlocked(curCol, altY)) targetY = altY;
            }
            const dy = targetY - p.y;
            if (!isCellBlocked(curCol, targetY)) {
              if (Math.abs(dy) <= pSpd * dt * 1.6) p.y = targetY;
              else p.y += Math.sign(dy) * pSpd * dt * 1.6;
            }

            // Only advance horizontally once closely aligned with the row lane
            if (Math.abs(p.y - targetY) <= 0.22) {
              const nextX = Math.max(0, Math.min(COLS - 1, p.x + moveX * pSpd * dt));
              const checkC = moveX > 0 ? Math.ceil(nextX) : Math.floor(nextX);
              if (!isCellBlocked(checkC, targetY)) {
                p.x = nextX;
                p.walkPhase += dt * 11;
              } else {
                // Stop cleanly at the adjacent open cell center — never snap into the blocked ice cell!
                const stopC = moveX > 0 ? checkC - 1 : checkC + 1;
                p.x = Math.max(0, Math.min(COLS - 1, stopC));
              }
            }
          } else {
            // Safely align X to the nearest open column center before sliding vertically
            const curRow = Math.max(0, Math.min(ROWS - 1, Math.round(p.y)));
            let targetX = Math.max(0, Math.min(COLS - 1, Math.round(p.x)));
            if (isCellBlocked(targetX, curRow)) {
              const altX = p.x < targetX ? Math.floor(p.x) : Math.ceil(p.x);
              if (!isCellBlocked(altX, curRow)) targetX = altX;
            }
            const dx = targetX - p.x;
            if (!isCellBlocked(targetX, curRow)) {
              if (Math.abs(dx) <= pSpd * dt * 1.6) p.x = targetX;
              else p.x += Math.sign(dx) * pSpd * dt * 1.6;
            }

            if (Math.abs(p.x - targetX) <= 0.22) {
              const nextY = Math.max(0, Math.min(ROWS - 1, p.y + moveY * pSpd * dt));
              const checkR = moveY > 0 ? Math.ceil(nextY) : Math.floor(nextY);
              if (!isCellBlocked(targetX, checkR)) {
                p.y = nextY;
                p.walkPhase += dt * 11;
              } else {
                const stopR = moveY > 0 ? checkR - 1 : checkR + 1;
                p.y = Math.max(0, Math.min(ROWS - 1, stopR));
              }
            }
          }
        }

        // Push / smash / shake on Spacebar
        if (pushJust) {
          pushAction();
        }

        // 2. Update Sliding Ice Blocks (carry & squash Sno-Bees in their path!)
        const slideSpd = 9.5;
        for (let i = state.slidingBlocks.length - 1; i >= 0; i--) {
          const sb = state.slidingBlocks[i];
          const nextX = sb.x + sb.dx * slideSpd * dt;
          const nextY = sb.y + sb.dy * slideSpd * dt;

          // Catch any Sno-Bee in front of the sliding block!
          for (let ei = 0; ei < state.enemies.length; ei++) {
            const e = state.enemies[ei];
            if (!e.alive) continue;
            if (e.ridingBlockId === sb.id || Math.hypot(e.x - nextX, e.y - nextY) < 0.78) {
              e.ridingBlockId = sb.id;
              e.x = nextX + sb.dx * 0.48;
              e.y = nextY + sb.dy * 0.48;
              if (!sb.crushedIds.includes(e.id)) sb.crushedIds.push(e.id);
            }
          }

          // Check whether next grid cell ahead is occupied or out of bounds
          const aheadC = sb.dx > 0 ? Math.ceil(nextX) : sb.dx < 0 ? Math.floor(nextX) : Math.round(nextX);
          const aheadR = sb.dy > 0 ? Math.ceil(nextY) : sb.dy < 0 ? Math.floor(nextY) : Math.round(nextY);
          const hitStop =
            aheadC < 0 ||
            aheadC >= COLS ||
            aheadR < 0 ||
            aheadR >= ROWS ||
            state.grid[aheadR][aheadC] !== 0;

          if (hitStop) {
            const stopC = Math.max(0, Math.min(COLS - 1, Math.round(sb.x)));
            const stopR = Math.max(0, Math.min(ROWS - 1, Math.round(sb.y)));
            state.grid[stopR][stopC] = sb.type;

            // Squash every Sno-Bee carried by this block!
            for (let k = 0; k < sb.crushedIds.length; k++) {
              const victim = state.enemies.find((e) => e.id === sb.crushedIds[k]);
              if (victim && victim.alive) {
                victim.alive = false;
                victim.ridingBlockId = -1;
                spawnBurst(stopC, stopR, SNOBEE_RED, 14);
                spawnBurst(stopC, stopR, COLORS.white, 8);
                sound.beep(720, 0.09, 'square', 0.07);
                sound.beep(980, 0.13, 'square', 0.07);
              }
            }
            if (sb.crushedIds.length === 0) {
              sound.beep(200, 0.05, 'triangle', 0.04);
            }

            state.slidingBlocks.splice(i, 1);
            if (sb.type === 2) checkDiamondAlignment();
          } else {
            sb.x = nextX;
            sb.y = nextY;
          }
        }

        // 3. Update Sno-Bees (slow corridor chase + periodic ice-block breaking + stunned kick)
        const eSpd = 2.15; // Deliberately slow classic pace!
        for (let i = 0; i < state.enemies.length; i++) {
          const e = state.enemies[i];
          if (!e.alive || e.ridingBlockId >= 0) continue;

          if (e.stunned > 0) {
            e.stunned = Math.max(0, e.stunned - dt);
            // Walking into a stunned Sno-Bee eliminates it cleanly!
            if (Math.hypot(e.x - p.x, e.y - p.y) < 0.72) {
              e.alive = false;
              spawnBurst(e.x, e.y, SNOBEE_RED, 14);
              spawnBurst(e.x, e.y, COLORS.playerYellow, 8);
              sound.beep(840, 0.12, 'square', 0.07);
            }
            continue;
          }

          e.meltTimer -= dt;
          const cx = Math.round(e.x);
          const cy = Math.round(e.y);
          const nearCenter = Math.hypot(e.x - cx, e.y - cy) < eSpd * dt * 1.2 + 0.03;

          if (nearCenter) {
            const dirs = [
              [1, 0],
              [-1, 0],
              [0, 1],
              [0, -1]
            ].filter(([dx, dy]) => !isCellBlocked(cx + dx, cy + dy));

            // Occasionally melt an adjacent normal ice block toward Pengo if blocked or timer expires!
            if (dirs.length === 0 || e.meltTimer <= 0) {
              const wantDx = Math.abs(p.x - cx) >= Math.abs(p.y - cy) ? Math.sign(p.x - cx) : 0;
              const wantDy = wantDx === 0 ? Math.sign(p.y - cy) : 0;
              const mc = cx + wantDx;
              const mr = cy + wantDy;
              if (mc >= 0 && mc < COLS && mr >= 0 && mr < ROWS && state.grid[mr][mc] === 1) {
                state.grid[mr][mc] = 0;
                spawnBurst(mc, mr, ICE_FILL, 8);
                e.meltTimer = 4.5 + Math.random() * 2.5;
              } else {
                e.meltTimer = 2.0;
              }
            }

            if (dirs.length > 0) {
              const nonRev = dirs.filter(([dx, dy]) => !(dx === -e.dirX && dy === -e.dirY));
              const pool = nonRev.length > 0 ? nonRev : dirs;
              let bestDir = pool[0];
              let bestDist = Infinity;
              for (let k = 0; k < pool.length; k++) {
                const [dx, dy] = pool[k];
                const d = Math.hypot(cx + dx - p.x, cy + dy - p.y);
                if (d < bestDist) {
                  bestDist = d;
                  bestDir = [dx, dy];
                }
              }
              if (bestDir[0] !== e.dirX || bestDir[1] !== e.dirY) {
                e.x = cx;
                e.y = cy;
                e.dirX = bestDir[0];
                e.dirY = bestDir[1];
              }
            }
          }

          const nx = Math.max(0, Math.min(COLS - 1, e.x + e.dirX * eSpd * dt));
          const ny = Math.max(0, Math.min(ROWS - 1, e.y + e.dirY * eSpd * dt));
          const aheadC = e.dirX > 0 ? Math.ceil(nx) : e.dirX < 0 ? Math.floor(nx) : Math.round(nx);
          const aheadR = e.dirY > 0 ? Math.ceil(ny) : e.dirY < 0 ? Math.floor(ny) : Math.round(ny);
          if (!isCellBlocked(aheadC, aheadR)) {
            e.x = nx;
            e.y = ny;
          } else {
            e.x = cx;
            e.y = cy;
            e.dirX = -e.dirX;
            e.dirY = -e.dirY;
          }

          if (e.dirX !== 0) e.facingX = e.dirX;
          e.walkPhase += dt * 8;

          // Active Sno-Bee catching Pengo
          if (p.invulnTimer <= 0 && Math.hypot(e.x - p.x, e.y - p.y) < 0.62) {
            respawnPlayer();
          }
        }

        // Safety invariant: Pengo can never remain embedded inside a solid ice block
        const pCol = Math.max(0, Math.min(COLS - 1, Math.round(p.x)));
        const pRow = Math.max(0, Math.min(ROWS - 1, Math.round(p.y)));
        if (state.grid[pRow][pCol] !== 0) {
          let bestC = pCol;
          let bestR = pRow;
          let bestD = Infinity;
          for (let r = 0; r < ROWS; r++) {
            for (let c = 0; c < COLS; c++) {
              if (state.grid[r][c] === 0) {
                const d = Math.hypot(c - p.x, r - p.y);
                if (d < bestD) {
                  bestD = d;
                  bestC = c;
                  bestR = r;
                }
              }
            }
          }
          p.x = bestC;
          p.y = bestR;
        }
      }

      function render() {
        const { ctx } = surface;
        const { width, height } = surface.getSize();
        drawPengoScene(ctx, width, height, state, 1);
      }

      return {
        update,
        getProgress() {
          const alive = state.enemies.filter((e) => e.alive).length;
          const eliminated = state.totalEnemies - alive;
          if (alive === 0) {
            return { progress: 1, completed: state.finishDelay <= 0 };
          }
          return {
            progress: Math.max(0, Math.min(0.99, eliminated / state.totalEnemies)),
            completed: false
          };
        },
        render,
        unmount() {
          if (window.pengoState === state) {
            window.pengoState = null;
          }
          surface.destroy();
        }
      };
    }
  };
})();
