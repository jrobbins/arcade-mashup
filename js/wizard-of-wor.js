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

  const COLS = 9;
  const ROWS = 6;
  const PAD_X = 0.018;
  const PAD_Y = 0.018;
  const TARGET_ROUNDS = 2;
  const WARP_ROW = 3; // Classic Wizard of Wor side teleport tunnel on row 3

  // Exact 28 interior dungeon walls from Slide 23 mapped cleanly onto the 9x6 grid:
  // H_WALLS: horizontal wall along the TOP edge of (row, col), i.e. between (row-1, col) and (row, col)
  const H_WALL_COORDS = [
    [1, 1], [1, 3], [1, 5], [1, 7],
    [2, 0], [2, 4], [2, 6],
    [3, 1], [3, 3], [3, 7],
    [4, 2], [4, 3], [4, 7], [4, 8],
    [5, 2], [5, 5]
  ];

  // V_WALLS: vertical wall along the LEFT edge of (row, col), i.e. between (row, col-1) and (row, col)
  const V_WALL_COORDS = [
    [4, 1], [5, 1],
    [1, 2], [2, 2],
    [1, 3], [2, 3],
    [5, 4],
    [2, 5], [3, 5],
    [2, 6], [3, 6],
    [5, 7],
    [1, 8], [2, 8]
  ];

  const H_WALL_SET = new Set(H_WALL_COORDS.map(([r, c]) => `${r},${c}`));
  const V_WALL_SET = new Set(V_WALL_COORDS.map(([r, c]) => `${r},${c}`));

  // Exact Slide 23 yellow astronaut body polygon (facing left in source, normalized 0..1)
  const ASTRONAUT_BODY_PTS = [
    [0.464, 0.984], [0.268, 0.984], [0.264, 0.901], [0.372, 0.914],
    [0.552, 0.687], [0.586, 0.593], [0.494, 0.584], [0.427, 0.547],
    [0.385, 0.506], [0.251, 0.498], [0.213, 0.490], [0.130, 0.486],
    [0.121, 0.494], [0.000, 0.490], [0.113, 0.461], [0.431, 0.444],
    [0.548, 0.407], [0.573, 0.329], [0.527, 0.280], [0.469, 0.235],
    [0.464, 0.136], [0.494, 0.045], [0.594, 0.000], [0.728, 0.000],
    [0.816, 0.066], [0.808, 0.169], [0.745, 0.239], [0.762, 0.346],
    [0.854, 0.329], [0.900, 0.255], [1.000, 0.288], [0.925, 0.420],
    [0.929, 0.584], [0.854, 0.630], [0.774, 0.523], [0.745, 0.638],
    [0.799, 0.708], [0.854, 0.996], [0.636, 1.000], [0.632, 0.942],
    [0.757, 0.914], [0.699, 0.753], [0.611, 0.757]
  ];

  // Exact Slide 23 blue Burwor / monster body polygon (facing right in source, normalized 0..1)
  const MONSTER_BODY_PTS = [
    [0.067, 0.971], [0.223, 0.854], [0.344, 0.845], [0.268, 0.723],
    [0.344, 0.607], [0.710, 0.602], [0.754, 0.704], [0.679, 0.806],
    [0.826, 0.859], [0.946, 1.000], [1.000, 0.922], [0.826, 0.767],
    [0.915, 0.641], [0.746, 0.519], [0.638, 0.476], [0.629, 0.364],
    [0.746, 0.388], [0.897, 0.383], [0.741, 0.320], [0.732, 0.223],
    [0.830, 0.223], [0.906, 0.252], [0.942, 0.180], [0.839, 0.102],
    [0.772, 0.000], [0.571, 0.000], [0.411, 0.000], [0.455, 0.112],
    [0.371, 0.170], [0.464, 0.301], [0.384, 0.388], [0.482, 0.476],
    [0.402, 0.515], [0.281, 0.403], [0.237, 0.277], [0.272, 0.175],
    [0.170, 0.015], [0.000, 0.101], [0.134, 0.179], [0.161, 0.300],
    [0.107, 0.392], [0.281, 0.489], [0.241, 0.562], [0.129, 0.601],
    [0.089, 0.650], [0.192, 0.781], [0.009, 0.912]
  ];

  const DIRS = {
    left: { dc: -1, dr: 0, dx: -1, dy: 0 },
    right: { dc: 1, dr: 0, dx: 1, dy: 0 },
    up: { dc: 0, dr: -1, dx: 0, dy: -1 },
    down: { dc: 0, dr: 1, dx: 0, dy: 1 }
  };
  const DIR_NAMES = ['left', 'right', 'up', 'down'];

  function clamp(v, lo, hi) {
    return Math.max(lo, Math.min(hi, v));
  }

  function cellToNorm(col, row) {
    const innerW = 1 - PAD_X * 2;
    const innerH = 1 - PAD_Y * 2;
    return {
      x: PAD_X + ((col + 0.5) / COLS) * innerW,
      y: PAD_Y + ((row + 0.5) / ROWS) * innerH
    };
  }

  function normToGrid(nx, ny) {
    const innerW = 1 - PAD_X * 2;
    const innerH = 1 - PAD_Y * 2;
    return {
      gx: clamp(((nx - PAD_X) / innerW) * COLS, 0.3, COLS - 0.3),
      gy: clamp(((ny - PAD_Y) / innerH) * ROWS, 0.3, ROWS - 0.3)
    };
  }

  function gridToNorm(gx, gy) {
    const innerW = 1 - PAD_X * 2;
    const innerH = 1 - PAD_Y * 2;
    return {
      x: PAD_X + (gx / COLS) * innerW,
      y: PAD_Y + (gy / ROWS) * innerH
    };
  }

  function nearestOpenCell(nx, ny) {
    const g = normToGrid(nx, ny);
    return {
      col: clamp(Math.floor(g.gx), 0, COLS - 1),
      row: clamp(Math.floor(g.gy), 0, ROWS - 1)
    };
  }

  function canMoveBetween(col, row, dirName) {
    const d = DIRS[dirName];
    const nc = col + d.dc;
    const nr = row + d.dr;

    // Side warp tunnel on WARP_ROW
    if (nr === WARP_ROW && (nc < 0 || nc >= COLS)) {
      return true;
    }
    if (nc < 0 || nc >= COLS || nr < 0 || nr >= ROWS) {
      return false;
    }
    if (dirName === 'up') return !H_WALL_SET.has(`${row},${col}`);
    if (dirName === 'down') return !H_WALL_SET.has(`${row + 1},${col}`);
    if (dirName === 'left') return !V_WALL_SET.has(`${row},${col}`);
    if (dirName === 'right') return !V_WALL_SET.has(`${row},${col + 1}`);
    return false;
  }

  function hasWallOnSegment(c0, r0, dirName) {
    return !canMoveBetween(c0, r0, dirName);
  }

  // =========================================================================
  // Shared Renderers (also used by joust->wizard-of-wor & wizard-of-wor->robotron)
  // =========================================================================
  function drawMaze(ctx, width, height, alpha = 1) {
    if (alpha <= 0.005) return;
    ctx.save();
    ctx.globalAlpha = alpha;

    const x0 = PAD_X * width;
    const y0 = PAD_Y * height;
    const innerW = (1 - PAD_X * 2) * width;
    const innerH = (1 - PAD_Y * 2) * height;
    const cw = innerW / COLS;
    const ch = innerH / ROWS;
    const wallH = Math.max(7, height * 0.018);
    const wallW = Math.max(7, width * 0.011);

    ctx.fillStyle = COLORS.joustPad; // #B6D7A8 matching Slide 23

    // Subtle outer dungeon frame with side warp tunnel openings on WARP_ROW
    const borderThick = Math.max(4, height * 0.009);
    ctx.fillRect(x0, y0 - borderThick * 0.5, innerW, borderThick);
    ctx.fillRect(x0, y0 + innerH - borderThick * 0.5, innerW, borderThick);
    // Left outer border (gap at WARP_ROW)
    ctx.fillRect(x0 - borderThick * 0.5, y0, borderThick, WARP_ROW * ch);
    ctx.fillRect(x0 - borderThick * 0.5, y0 + (WARP_ROW + 1) * ch, borderThick, (ROWS - WARP_ROW - 1) * ch);
    // Right outer border (gap at WARP_ROW)
    ctx.fillRect(x0 + innerW - borderThick * 0.5, y0, borderThick, WARP_ROW * ch);
    ctx.fillRect(x0 + innerW - borderThick * 0.5, y0 + (WARP_ROW + 1) * ch, borderThick, (ROWS - WARP_ROW - 1) * ch);

    // 16 horizontal interior walls
    for (let i = 0; i < H_WALL_COORDS.length; i++) {
      const [r, c] = H_WALL_COORDS[i];
      const wx = x0 + c * cw - wallW * 0.35;
      const wy = y0 + r * ch - wallH * 0.5;
      ctx.fillRect(wx, wy, cw + wallW * 0.7, wallH);
    }

    // 14 vertical interior walls
    for (let i = 0; i < V_WALL_COORDS.length; i++) {
      const [r, c] = V_WALL_COORDS[i];
      const wx = x0 + c * cw - wallW * 0.5;
      const wy = y0 + r * ch - wallH * 0.35;
      ctx.fillRect(wx, wy, wallW, ch + wallH * 0.7);
    }

    ctx.restore();
  }

  function drawAstronaut(ctx, cx, cy, sizeH, facing = -1, walkPhase = 0, aimDir = 'left') {
    // Source art faces LEFT (scaleX = +1 -> facing left; scaleX = -1 -> facing right)
    const w = sizeH * 0.96;
    const h = sizeH;
    const bob = Math.abs(Math.sin(walkPhase)) * sizeH * 0.035;
    const scaleX = facing > 0 ? -1 : 1;

    ctx.save();
    ctx.translate(cx, cy - bob);
    ctx.scale(scaleX, 1);

    // Subtle rotation when aiming straight up or down
    if (aimDir === 'up') ctx.rotate(0.16);
    else if (aimDir === 'down') ctx.rotate(-0.16);

    // Yellow astronaut suit polygon (#EEFF41 with #595959 stroke)
    const bodyPts = ASTRONAUT_BODY_PTS.map(([px, py]) => [
      (px - 0.5) * w,
      (py - 0.5) * h
    ]);
    drawPolygon(ctx, bodyPts, COLORS.playerLime, COLORS.strokeDark, 1.2);

    // Gold laser rifle barrel (#F1C232) extending forward on the left side
    const gunY = (0.48 - 0.5) * h;
    const gunH = Math.max(3, h * 0.042);
    ctx.fillStyle = '#F1C232';
    ctx.fillRect(-0.50 * w, gunY - gunH * 0.5, 0.54 * w, gunH);
    // Rifle trigger guard / grip highlight
    ctx.fillRect(-0.12 * w, gunY + gunH * 0.2, 0.14 * w, gunH * 0.9);

    // Two-tone gold helmet visor (#F1C232 outer + #FFD966 inner gleam)
    const visX = (0.56 - 0.5) * w;
    const visY = (0.14 - 0.5) * h;
    ctx.beginPath();
    ctx.arc(visX, visY, h * 0.105, Math.PI * 0.55, Math.PI * 1.45);
    ctx.closePath();
    ctx.fillStyle = '#F1C232';
    ctx.fill();

    ctx.beginPath();
    ctx.arc(visX - w * 0.015, visY + h * 0.01, h * 0.068, Math.PI * 0.6, Math.PI * 1.4);
    ctx.closePath();
    ctx.fillStyle = '#FFD966';
    ctx.fill();

    ctx.restore();
  }

  function drawWorMonster(ctx, cx, cy, sizeH, color, facing = 1, animPhase = 0, stealthAlpha = 1) {
    if (stealthAlpha <= 0.04) return;
    const w = sizeH * 1.06;
    const h = sizeH;
    const bob = Math.sin(animPhase) * sizeH * 0.032;
    const scaleX = facing < 0 ? -1 : 1;

    ctx.save();
    ctx.globalAlpha *= stealthAlpha;
    ctx.translate(cx, cy + bob);
    ctx.scale(scaleX, 1);

    // Exact Slide 23 Burwor / dungeon monster polygon
    const bodyPts = MONSTER_BODY_PTS.map(([px, py]) => [
      (px - 0.5) * w,
      (py - 0.5) * h
    ]);
    drawPolygon(ctx, bodyPts, color, COLORS.strokeDark, 1.1);

    // Two crisp white fangs (#FFFFFF) inside open jaws on the right side
    const fx = (0.83 - 0.5) * w;
    const fyTop = (0.24 - 0.5) * h;
    const fyBot = (0.35 - 0.5) * h;
    const fSize = h * 0.068;
    drawPolygon(ctx, [[fx, fyTop], [fx + fSize * 0.7, fyTop + fSize], [fx - fSize * 0.4, fyTop + fSize * 0.7]], COLORS.white, null, 0);
    drawPolygon(ctx, [[fx, fyBot], [fx + fSize * 0.7, fyBot - fSize], [fx - fSize * 0.4, fyBot - fSize * 0.7]], COLORS.white, null, 0);

    // Glowing red eye (#FF0000)
    ctx.beginPath();
    ctx.ellipse((0.68 - 0.5) * w, (0.095 - 0.5) * h, w * 0.048, h * 0.046, 0, 0, Math.PI * 2);
    ctx.fillStyle = '#FF0000';
    ctx.fill();

    ctx.restore();
  }

  function drawZigzagLaser(ctx, x, y, dirName, width, height, phase) {
    const len = dirName === 'left' || dirName === 'right' ? width * 0.062 : height * 0.092;
    const amp = Math.max(4, height * 0.015);
    const segs = 7;

    ctx.save();
    ctx.translate(x, y);
    if (dirName === 'left') ctx.rotate(Math.PI);
    else if (dirName === 'up') ctx.rotate(-Math.PI / 2);
    else if (dirName === 'down') ctx.rotate(Math.PI / 2);

    ctx.strokeStyle = COLORS.playerLime;
    ctx.lineWidth = Math.max(2.5, height * 0.005);
    ctx.lineJoin = 'miter';
    ctx.lineCap = 'round';
    ctx.beginPath();
    for (let i = 0; i <= segs; i++) {
      const lx = -len * 0.5 + (i / segs) * len;
      const ly = i === 0 || i === segs ? 0 : (i % 2 === 1 ? -amp : amp) * (0.75 + 0.25 * Math.sin(phase + i));
      if (i === 0) ctx.moveTo(lx, ly);
      else ctx.lineTo(lx, ly);
    }
    ctx.stroke();
    ctx.restore();
  }

  // =========================================================================
  // Enemy Wave Generator (Round 1: Burwors + Garwors; Round 2: Burwors, Garwors, Thorwors, Wizard)
  // =========================================================================
  function makeMonster(col, row, kind) {
    const specs = {
      burwor: { color: COLORS.blue1, speed: 1.55, stealth: false, fireRate: 2.4 },
      garwor: { color: '#F1C232', speed: 1.95, stealth: true, fireRate: 2.0 },
      thorwor: { color: COLORS.ghostRed, speed: 2.25, stealth: true, fireRate: 1.65 },
      wizard: { color: COLORS.ghostPurple, speed: 2.55, stealth: true, fireRate: 1.35 }
    };
    const sp = specs[kind] || specs.burwor;
    return {
      gx: col + 0.5,
      gy: row + 0.5,
      dir: Math.random() < 0.5 ? 'left' : 'right',
      facing: 1,
      kind,
      color: sp.color,
      speed: sp.speed,
      stealth: sp.stealth,
      stealthTimer: 2.0 + Math.random() * 2.5,
      stealthAlpha: 1,
      fireCooldown: 1.0 + Math.random() * sp.fireRate,
      fireRate: sp.fireRate,
      animPhase: Math.random() * Math.PI * 2,
      lastDecideCell: ''
    };
  }

  function createRoundEnemies(roundNum, playerCell = { col: 8, row: 3 }, customStartCells = null) {
    // Round 1 uses exact Slide 23 blue Burwor starting locations + 2 additional monsters
    const defaultSlots = roundNum === 1
      ? [
          { col: 7, row: 2, kind: 'burwor' },
          { col: 5, row: 2, kind: 'burwor' },
          { col: 3, row: 1, kind: 'burwor' },
          { col: 1, row: 4, kind: 'burwor' },
          { col: 0, row: 0, kind: 'garwor' },
          { col: 4, row: 0, kind: 'burwor' }
        ]
      : [
          { col: 1, row: 1, kind: 'burwor' },
          { col: 7, row: 1, kind: 'garwor' },
          { col: 2, row: 4, kind: 'thorwor' },
          { col: 6, row: 4, kind: 'garwor' },
          { col: 4, row: 0, kind: 'thorwor' },
          { col: 0, row: 2, kind: 'wizard' }
        ];

    const list = [];
    if (Array.isArray(customStartCells) && customStartCells.length > 0) {
      for (let i = 0; i < customStartCells.length; i++) {
        const s = customStartCells[i];
        list.push(makeMonster(s.col, s.row, s.kind || 'burwor'));
      }
      // Ensure at least 4 enemies in Round 1
      for (let i = 0; i < defaultSlots.length && list.length < 5; i++) {
        const d = defaultSlots[i];
        if (Math.hypot(d.col - playerCell.col, d.row - playerCell.row) >= 2) {
          list.push(makeMonster(d.col, d.row, d.kind));
        }
      }
      return list;
    }

    for (let i = 0; i < defaultSlots.length; i++) {
      let { col, row, kind } = defaultSlots[i];
      if (Math.hypot(col - playerCell.col, row - playerCell.row) < 1.8) {
        col = (col + 4) % COLS;
        row = (row + 2) % ROWS;
      }
      list.push(makeMonster(col, row, kind));
    }
    return list;
  }

  function createInitialWizardOfWorState(startCol = 8, startRow = 3, startFacing = -1) {
    const enemies = createRoundEnemies(1, { col: startCol, row: startRow });
    return {
      player: {
        gx: startCol + 0.5,
        gy: startRow + 0.5,
        dir: startFacing < 0 ? 'left' : 'right',
        facing: startFacing < 0 ? -1 : 1,
        walkPhase: 0,
        invulnTimer: 0.9,
        fireCooldown: 0
      },
      round: 1,
      roundsCleared: 0,
      roundInitialCount: enemies.length,
      roundBannerTimer: 0,
      enemies,
      playerLasers: [],
      enemyShots: [],
      sparks: []
    };
  }

  // =========================================================================
  // Slide 23: Wizard of Wor
  // =========================================================================
  window.ArcadeMashup.slides.wizardOfWor = {
    id: 'wizard-of-wor',
    title: 'Wizard of Wor',
    duration: DEFAULT_SLIDE_DURATION_SEC,
    transition: 'slide-from-right',
    transitionDuration: DEFAULT_TRANSITION_DURATION_SEC,
    stateVarName: 'wizardOfWorState',
    COLS,
    ROWS,
    PAD_X,
    PAD_Y,
    cellToNorm,
    gridToNorm,
    normToGrid,
    nearestOpenCell,
    drawMaze,
    drawAstronaut,
    drawWorMonster,
    createRoundEnemies,
    createInitialWizardOfWorState,

    mount(mainEl, handoff) {
      if (!window.wizardOfWorState) {
        window.wizardOfWorState = createInitialWizardOfWorState();
      }
      const state = window.wizardOfWorState;

      if (handoff || state.roundsCleared >= TARGET_ROUNDS) {
        let pCol = 8;
        let pRow = 3;
        let pFacing = -1;
        if (handoff && typeof handoff.playerX === 'number' && typeof handoff.playerY === 'number') {
          const cell = nearestOpenCell(handoff.playerX, handoff.playerY);
          pCol = cell.col;
          pRow = cell.row;
          pFacing = handoff.facing < 0 ? -1 : 1;
        }
        const fresh = createInitialWizardOfWorState(pCol, pRow, pFacing);
        if (handoff && Array.isArray(handoff.enemies) && handoff.enemies.length > 0) {
          fresh.enemies = createRoundEnemies(1, { col: pCol, row: pRow }, handoff.enemies);
          fresh.roundInitialCount = fresh.enemies.length;
        }
        Object.assign(state, fresh);
      } else {
        state.roundsCleared = 0;
        if (state.enemies.length === 0) {
          const pc = { col: Math.floor(state.player.gx), row: Math.floor(state.player.gy) };
          state.enemies = createRoundEnemies(1, pc);
          state.roundInitialCount = state.enemies.length;
        }
      }

      const surface = createHiDPICanvas(mainEl);

      function spawnSparks(gx, gy, color, count = 10) {
        for (let i = 0; i < count; i++) {
          const a = (Math.PI * 2 * i) / count + Math.random() * 0.4;
          const spd = 1.6 + Math.random() * 2.8;
          state.sparks.push({
            gx,
            gy,
            vx: Math.cos(a) * spd,
            vy: Math.sin(a) * spd,
            life: 0.38,
            maxLife: 0.38,
            size: 0.011 + Math.random() * 0.008,
            color
          });
        }
      }

      function hitPlayer() {
        const p = state.player;
        if (p.invulnTimer > 0) return;
        spawnSparks(p.gx, p.gy, COLORS.playerLime, 14);
        p.gx = 8.5;
        p.gy = 3.5;
        p.dir = 'left';
        p.facing = -1;
        p.invulnTimer = 1.5;
        sound.beep(135, 0.22, 'sawtooth', 0.055);
      }

      function moveOnGrid(entity, dirName, speedCellsPerSec, dt) {
        const d = DIRS[dirName];
        const col = clamp(Math.floor(entity.gx), 0, COLS - 1);
        const row = clamp(Math.floor(entity.gy), 0, ROWS - 1);
        const cx = col + 0.5;
        const cy = row + 0.5;
        const step = speedCellsPerSec * dt;

        // Smooth corridor centering on perpendicular axis so turning feels crisp!
        if (d.dc !== 0) {
          const dy = cy - entity.gy;
          const alignStep = Math.min(Math.abs(dy), step * 1.45);
          entity.gy += Math.sign(dy) * alignStep;

          const nextX = entity.gx + d.dc * step;
          // Check wall ahead only when moving past cell center
          const crossingCenter = (d.dc > 0 && nextX > cx) || (d.dc < 0 && nextX < cx);
          if (crossingCenter && hasWallOnSegment(col, row, dirName)) {
            entity.gx = cx;
            return false;
          }
          entity.gx = nextX;
          // Side warp tunnel wrap on WARP_ROW
          if (row === WARP_ROW) {
            if (entity.gx < 0) entity.gx += COLS;
            else if (entity.gx >= COLS) entity.gx -= COLS;
          } else {
            entity.gx = clamp(entity.gx, 0.5, COLS - 0.5);
          }
          return true;
        } else {
          const dx = cx - entity.gx;
          const alignStep = Math.min(Math.abs(dx), step * 1.45);
          entity.gx += Math.sign(dx) * alignStep;

          const nextY = entity.gy + d.dr * step;
          const crossingCenter = (d.dr > 0 && nextY > cy) || (d.dr < 0 && nextY < cy);
          if (crossingCenter && hasWallOnSegment(col, row, dirName)) {
            entity.gy = cy;
            return false;
          }
          entity.gy = clamp(nextY, 0.5, ROWS - 0.5);
          return true;
        }
      }

      function update(dt) {
        const p = state.player;
        p.invulnTimer = Math.max(0, p.invulnTimer - dt);
        p.fireCooldown = Math.max(0, p.fireCooldown - dt);

        // Update sparks always
        for (let i = state.sparks.length - 1; i >= 0; i--) {
          const sp = state.sparks[i];
          sp.life -= dt;
          if (sp.life <= 0) state.sparks.splice(i, 1);
          else {
            sp.gx += sp.vx * dt;
            sp.gy += sp.vy * dt;
          }
        }

        if (state.roundBannerTimer > 0) {
          state.roundBannerTimer = Math.max(0, state.roundBannerTimer - dt);
          return;
        }

        // Player movement (Arrow keys or ASWD)
        let moveDir = null;
        if (keys.ArrowLeft || codeDown.KeyA) moveDir = 'left';
        else if (keys.ArrowRight || codeDown.KeyD) moveDir = 'right';
        else if (keys.ArrowUp || codeDown.KeyW) moveDir = 'up';
        else if (keys.ArrowDown || codeDown.KeyS) moveDir = 'down';

        if (moveDir) {
          p.dir = moveDir;
          if (moveDir === 'left') p.facing = -1;
          else if (moveDir === 'right') p.facing = 1;
          moveOnGrid(p, moveDir, 3.15, dt);
          p.walkPhase += dt * 16;
        }

        // Fire zigzag lightning laser (Spacebar, up to 2 active bolts)
        if ((justPressed.Space || keys.Space) && p.fireCooldown <= 0 && state.playerLasers.length < 2) {
          const d = DIRS[p.dir];
          state.playerLasers.push({
            gx: p.gx + d.dx * 0.34,
            gy: p.gy + d.dy * 0.34,
            dir: p.dir,
            speed: 8.6,
            phase: 0
          });
          p.fireCooldown = 0.19;
          sound.beep(780, 0.055, 'sawtooth', 0.045);
        }

        // Update player zigzag lasers (stop on dungeon walls, destroy monsters!)
        for (let li = state.playerLasers.length - 1; li >= 0; li--) {
          const lz = state.playerLasers[li];
          const d = DIRS[lz.dir];
          const prevCol = clamp(Math.floor(lz.gx), 0, COLS - 1);
          const prevRow = clamp(Math.floor(lz.gy), 0, ROWS - 1);

          lz.gx += d.dx * lz.speed * dt;
          lz.gy += d.dy * lz.speed * dt;
          lz.phase += dt * 42;

          // Out of bounds / warp tunnel wall check
          if (lz.gx < 0 || lz.gx >= COLS || lz.gy < 0 || lz.gy >= ROWS) {
            state.playerLasers.splice(li, 1);
            continue;
          }

          const newCol = clamp(Math.floor(lz.gx), 0, COLS - 1);
          const newRow = clamp(Math.floor(lz.gy), 0, ROWS - 1);
          if ((newCol !== prevCol || newRow !== prevRow) && hasWallOnSegment(prevCol, prevRow, lz.dir)) {
            spawnSparks(lz.gx - d.dx * 0.1, lz.gy - d.dy * 0.1, COLORS.playerLime, 4);
            state.playerLasers.splice(li, 1);
            continue;
          }

          // Monster collision
          let hitIdx = -1;
          for (let ei = 0; ei < state.enemies.length; ei++) {
            const en = state.enemies[ei];
            if (Math.hypot(en.gx - lz.gx, en.gy - lz.gy) < 0.44) {
              hitIdx = ei;
              break;
            }
          }
          if (hitIdx >= 0) {
            const dead = state.enemies[hitIdx];
            spawnSparks(dead.gx, dead.gy, dead.color, 12);
            spawnSparks(dead.gx, dead.gy, COLORS.white, 6);
            state.enemies.splice(hitIdx, 1);
            state.playerLasers.splice(li, 1);
            sound.beep(dead.kind === 'wizard' ? 640 : 420, 0.10, 'square', 0.055);
          }
        }

        // Update monsters (corridor navigation, stealth shimmer, corridor shots)
        const pCol = clamp(Math.floor(p.gx), 0, COLS - 1);
        const pRow = clamp(Math.floor(p.gy), 0, ROWS - 1);
        for (let ei = 0; ei < state.enemies.length; ei++) {
          const en = state.enemies[ei];
          en.animPhase += dt * (en.speed * 3.8);

          // Garwor / Thorwor / Wizard stealth shimmer (visible whenever aligned with player!)
          const aligned = Math.abs(en.gx - p.gx) < 0.55 || Math.abs(en.gy - p.gy) < 0.55;
          if (en.stealth && !aligned) {
            en.stealthTimer -= dt;
            if (en.stealthTimer <= 0) {
              en.stealthAlpha = en.stealthAlpha > 0.5 ? 0.18 : 1.0;
              en.stealthTimer = en.stealthAlpha < 0.5 ? 1.1 : 2.2 + Math.random() * 1.5;
            }
          } else {
            en.stealthAlpha = 1.0;
          }

          const col = clamp(Math.floor(en.gx), 0, COLS - 1);
          const row = clamp(Math.floor(en.gy), 0, ROWS - 1);
          const cx = col + 0.5;
          const cy = row + 0.5;
          const nearCenter = Math.hypot(en.gx - cx, en.gy - cy) < 0.12;
          const cellKey = `${col},${row}`;

          // Choose corridor turn at cell centers
          if (nearCenter && en.lastDecideCell !== cellKey) {
            en.lastDecideCell = cellKey;
            const opp = { left: 'right', right: 'left', up: 'down', down: 'up' }[en.dir];
            const valid = DIR_NAMES.filter((dn) => canMoveBetween(col, row, dn));
            const nonRev = valid.filter((dn) => dn !== opp);
            const choices = nonRev.length > 0 ? nonRev : valid;
            if (choices.length > 0) {
              // Bias toward player when chasing, with random dungeon roaming
              if (Math.random() < (en.kind === 'burwor' ? 0.55 : 0.75)) {
                let best = choices[0];
                let bestDist = Infinity;
                for (let ci = 0; ci < choices.length; ci++) {
                  const dn = choices[ci];
                  const d = DIRS[dn];
                  const dist = Math.hypot(col + d.dc - pCol, row + d.dr - pRow);
                  if (dist < bestDist) {
                    bestDist = dist;
                    best = dn;
                  }
                }
                en.dir = best;
              } else {
                en.dir = choices[Math.floor(Math.random() * choices.length)];
              }
            }
          }

          const moved = moveOnGrid(en, en.dir, en.speed, dt);
          if (!moved) {
            const valid = DIR_NAMES.filter((dn) => canMoveBetween(col, row, dn));
            if (valid.length > 0) {
              en.dir = valid[Math.floor(Math.random() * valid.length)];
            }
            en.lastDecideCell = '';
          }
          if (en.dir === 'left') en.facing = -1;
          else if (en.dir === 'right') en.facing = 1;

          // Fire down corridor when roughly aligned with player
          en.fireCooldown -= dt;
          if (en.fireCooldown <= 0 && aligned && state.enemyShots.length < 4) {
            let shotDir = en.dir;
            if (Math.abs(en.gy - p.gy) < 0.55) {
              shotDir = p.gx < en.gx ? 'left' : 'right';
            } else {
              shotDir = p.gy < en.gy ? 'up' : 'down';
            }
            if (!hasWallOnSegment(col, row, shotDir)) {
              const d = DIRS[shotDir];
              state.enemyShots.push({
                gx: en.gx + d.dx * 0.3,
                gy: en.gy + d.dy * 0.3,
                dir: shotDir,
                speed: 4.5,
                color: en.color
              });
              en.fireCooldown = en.fireRate + Math.random() * 1.1;
              sound.beep(260, 0.05, 'triangle', 0.032);
            }
          }

          // Player collision
          if (Math.hypot(en.gx - p.gx, en.gy - p.gy) < 0.52) {
            hitPlayer();
          }
        }

        // Update enemy corridor shots
        for (let si = state.enemyShots.length - 1; si >= 0; si--) {
          const s = state.enemyShots[si];
          const d = DIRS[s.dir];
          const prevCol = clamp(Math.floor(s.gx), 0, COLS - 1);
          const prevRow = clamp(Math.floor(s.gy), 0, ROWS - 1);

          s.gx += d.dx * s.speed * dt;
          s.gy += d.dy * s.speed * dt;

          if (s.gx < 0 || s.gx >= COLS || s.gy < 0 || s.gy >= ROWS) {
            state.enemyShots.splice(si, 1);
            continue;
          }
          const newCol = clamp(Math.floor(s.gx), 0, COLS - 1);
          const newRow = clamp(Math.floor(s.gy), 0, ROWS - 1);
          if ((newCol !== prevCol || newRow !== prevRow) && hasWallOnSegment(prevCol, prevRow, s.dir)) {
            state.enemyShots.splice(si, 1);
            continue;
          }
          if (Math.hypot(s.gx - p.gx, s.gy - p.gy) < 0.36) {
            state.enemyShots.splice(si, 1);
            hitPlayer();
          }
        }

        // Check round clear -> spawn Round 2 or complete after 2 rounds cleared!
        if (state.enemies.length === 0) {
          state.roundsCleared += 1;
          sound.beep(660, 0.10, 'square', 0.05);
          sound.beep(880, 0.14, 'triangle', 0.05);
          if (state.roundsCleared < TARGET_ROUNDS) {
            state.round += 1;
            state.enemyShots = [];
            state.playerLasers = [];
            state.enemies = createRoundEnemies(state.round, { col: pCol, row: pRow });
            state.roundInitialCount = state.enemies.length;
            state.roundBannerTimer = 0.45;
          }
        }
      }

      function render() {
        const { ctx } = surface;
        const { width, height } = surface.getSize();

        ctx.fillStyle = COLORS.bgMain;
        ctx.fillRect(0, 0, width, height);

        // Green dungeon maze (#B6D7A8)
        drawMaze(ctx, width, height, 1);

        // Enemies (Burwors, Garwors, Thorwors, Wizard)
        const monsterSize = height * 0.132;
        for (let i = 0; i < state.enemies.length; i++) {
          const en = state.enemies[i];
          const pos = gridToNorm(en.gx, en.gy);
          drawWorMonster(
            ctx,
            pos.x * width,
            pos.y * height,
            monsterSize,
            en.color,
            en.facing,
            en.animPhase,
            en.stealthAlpha
          );
        }

        // Enemy bolts
        const shotR = Math.max(4, height * 0.009);
        for (let i = 0; i < state.enemyShots.length; i++) {
          const s = state.enemyShots[i];
          const pos = gridToNorm(s.gx, s.gy);
          const sx = pos.x * width;
          const sy = pos.y * height;
          drawPolygon(
            ctx,
            [[sx, sy - shotR], [sx + shotR, sy], [sx, sy + shotR], [sx - shotR, sy]],
            COLORS.ghostOrange,
            COLORS.white,
            1
          );
        }

        // Player zigzag lightning lasers (#EEFF41 matching Slide 23)
        for (let i = 0; i < state.playerLasers.length; i++) {
          const lz = state.playerLasers[i];
          const pos = gridToNorm(lz.gx, lz.gy);
          drawZigzagLaser(ctx, pos.x * width, pos.y * height, lz.dir, width, height, lz.phase);
        }

        // Sparks
        for (let i = 0; i < state.sparks.length; i++) {
          const sp = state.sparks[i];
          const pos = gridToNorm(sp.gx, sp.gy);
          const alpha = Math.max(0, sp.life / sp.maxLife);
          const cx = pos.x * width;
          const cy = pos.y * height;
          const r = sp.size * height * alpha;
          ctx.save();
          ctx.globalAlpha = alpha;
          drawPolygon(ctx, [[cx, cy - r], [cx + r, cy], [cx, cy + r], [cx - r, cy]], sp.color, null, 0);
          ctx.restore();
        }

        // Player yellow astronaut (#EEFF41 with gold rifle & visor)
        const p = state.player;
        const blinkOff = p.invulnTimer > 0 && Math.floor(p.invulnTimer * 16) % 2 === 0;
        if (!blinkOff) {
          const pos = gridToNorm(p.gx, p.gy);
          drawAstronaut(ctx, pos.x * width, pos.y * height, height * 0.138, p.facing, p.walkPhase, p.dir);
        }
      }

      return {
        update,
        getProgress() {
          if (state.roundsCleared >= TARGET_ROUNDS) {
            return { progress: 1, completed: true };
          }
          const total = Math.max(1, state.roundInitialCount || 6);
          const defeatedThisRound = Math.max(0, total - state.enemies.length);
          const frac = (state.roundsCleared + defeatedThisRound / total) / TARGET_ROUNDS;
          return {
            progress: Math.min(0.99, frac),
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
