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

  const MAP_COLS = 15;
  const MAP_ROWS = 27;
  const VIEW_FRAC = 0.795; // Left 79.5% shows the entire map width (vertical scrolling only); right 20.5% is RADAR panel
  const TOTAL_FLAGS = 5;
  const CAR_SPEED = 4.2; // Constant speed (tiles/sec) shared by player and red enemy cars
  const TURN_45_DUR = 0.11; // Brief duration to show 45-degree angle when turning

  const DIRS = {
    up: { dx: 0, dy: -1, angle: -Math.PI / 2, opp: 'down' },
    down: { dx: 0, dy: 1, angle: Math.PI / 2, opp: 'up' },
    left: { dx: -1, dy: 0, angle: Math.PI, opp: 'right' },
    right: { dx: 1, dy: 0, angle: 0, opp: 'left' }
  };
  const DIR_NAMES = ['up', 'down', 'left', 'right'];

  // Green rounded-rectangle buildings (col, row, w, h) inside the 15x27 Rally-X map.
  // Entire width fits in the main view so only vertical scrolling occurs!
  const BUILDINGS = [
    // Perimeter walls
    { c: 0, r: 0, w: 15, h: 1, border: true },
    { c: 0, r: 26, w: 15, h: 1, border: true },
    { c: 0, r: 1, w: 1, h: 25, border: true },
    { c: 14, r: 1, w: 1, h: 25, border: true },

    // Upper region (rows 2..9) — row 1 is the open top avenue where red enemy cars start in a row
    { c: 2, r: 2, w: 3, h: 2 },
    { c: 6, r: 2, w: 3, h: 2 },
    { c: 10, r: 2, w: 3, h: 2 },

    { c: 2, r: 5, w: 2, h: 4 },
    { c: 5, r: 5, w: 5, h: 2 },
    { c: 11, r: 5, w: 2, h: 4 },

    { c: 5, r: 8, w: 2, h: 2 },
    { c: 8, r: 8, w: 2, h: 2 },

    // Mid-upper region (rows 11..16)
    { c: 2, r: 11, w: 3, h: 2 },
    { c: 6, r: 11, w: 3, h: 3 },
    { c: 10, r: 11, w: 3, h: 2 },

    { c: 2, r: 14, w: 2, h: 3 },
    { c: 5, r: 15, w: 5, h: 2 },
    { c: 11, r: 14, w: 2, h: 3 },

    // Mid-lower region (rows 18..22)
    { c: 2, r: 18, w: 4, h: 2 },
    { c: 7, r: 18, w: 1, h: 3 },
    { c: 9, r: 18, w: 4, h: 2 },

    { c: 2, r: 21, w: 3, h: 2 },
    { c: 6, r: 22, w: 3, h: 2 },
    { c: 10, r: 21, w: 3, h: 2 },

    // Lower region (row 24) — row 25 is the wide bottom starting avenue
    { c: 2, r: 24, w: 3, h: 1 },
    { c: 10, r: 24, w: 3, h: 1 }
  ];

  // Build occupancy lookup grid (1 = building/wall, 0 = open road)
  const GRID = new Uint8Array(MAP_COLS * MAP_ROWS);
  for (let i = 0; i < BUILDINGS.length; i++) {
    const b = BUILDINGS[i];
    for (let r = b.r; r < b.r + b.h; r++) {
      for (let c = b.c; c < b.c + b.w; c++) {
        if (c >= 0 && c < MAP_COLS && r >= 0 && r < MAP_ROWS) {
          GRID[r * MAP_COLS + c] = 1;
        }
      }
    }
  }

  function isRoad(col, row) {
    if (col < 0 || col >= MAP_COLS || row < 0 || row >= MAP_ROWS) return false;
    return GRID[row * MAP_COLS + col] === 0;
  }

  // 5 well-spaced white flag locations across the vertical Rally-X map (all open road tiles)
  const FLAG_SPOTS = [
    { x: 5, y: 4 },
    { x: 13, y: 7 },
    { x: 7, y: 10 },
    { x: 4, y: 17 },
    { x: 10, y: 20 }
  ];

  const PLAYER_START = { x: 7, y: 25, dir: 'up' };
  // Red enemy cars start in a clean horizontal row near the top of the map
  const ENEMY_STARTS = [
    { x: 4, y: 1, dir: 'right' },
    { x: 7, y: 1, dir: 'down' },
    { x: 10, y: 1, dir: 'left' }
  ];

  function getTurnMidAngle(oldAngle, newAngle) {
    let diff = newAngle - oldAngle;
    while (diff > Math.PI) diff -= Math.PI * 2;
    while (diff < -Math.PI) diff += Math.PI * 2;
    if (Math.abs(Math.abs(diff) - Math.PI) < 0.05) {
      // 180-degree reversal: briefly show 45 degrees off the new heading
      return newAngle - Math.PI / 4;
    }
    return oldAngle + diff * 0.5;
  }

  function createEnemy(x, y, dir, idx) {
    return {
      x,
      y,
      dir,
      angle: DIRS[dir].angle,
      turnAngle: DIRS[dir].angle,
      turnTimer: 0,
      spinTimer: 0,
      spinAngle: 0,
      lastTurnCell: '',
      personality: idx
    };
  }

  function createInitialRallyState() {
    return {
      player: {
        x: PLAYER_START.x,
        y: PLAYER_START.y,
        dir: PLAYER_START.dir,
        desiredDir: PLAYER_START.dir,
        angle: DIRS[PLAYER_START.dir].angle,
        turnAngle: DIRS[PLAYER_START.dir].angle,
        turnTimer: 0,
        lastTurnCell: '',
        smokeCooldown: 0,
        invulnTimer: 1.0
      },
      enemies: ENEMY_STARTS.map((s, i) => createEnemy(s.x, s.y, s.dir, i)),
      flags: FLAG_SPOTS.map((f) => ({ x: f.x, y: f.y, collected: false })),
      smokes: [],
      bursts: [],
      winFlashTimer: 0
    };
  }

  function getCameraFor(playerX, playerY, width, height) {
    const viewW = width * VIEW_FRAC;
    // Show the entire width of the map in the main view; only vertical scrolling occurs!
    const tileSize = viewW / MAP_COLS;
    const visCols = MAP_COLS;
    const visRows = height / tileSize;

    const camX = (MAP_COLS - 1) / 2;
    const minCamY = visRows / 2 - 0.5;
    const maxCamY = MAP_ROWS - 0.5 - visRows / 2;

    const camY = maxCamY > minCamY
      ? Math.max(minCamY, Math.min(maxCamY, playerY))
      : (MAP_ROWS - 1) / 2;

    return { camX, camY, tileSize, viewW, visCols, visRows };
  }

  function worldToScreen(wx, wy, cam, width, height) {
    return {
      x: cam.viewW / 2 + (wx - cam.camX) * cam.tileSize,
      y: height / 2 + (wy - cam.camY) * cam.tileSize
    };
  }

  function findNearestRoadTile(screenNx, screenNy, width, height, cam, avoid) {
    const sx = screenNx * width;
    const sy = screenNy * height;
    const wx = cam.camX + (sx - cam.viewW / 2) / cam.tileSize;
    const wy = cam.camY + (sy - height / 2) / cam.tileSize;
    let best = { x: PLAYER_START.x, y: PLAYER_START.y };
    let bestDist = Infinity;
    for (let r = 1; r < MAP_ROWS - 1; r++) {
      for (let c = 1; c < MAP_COLS - 1; c++) {
        if (!isRoad(c, r)) continue;
        if (avoid && Math.hypot(c - avoid.x, r - avoid.y) < (avoid.minDist || 3.5)) continue;
        const d = Math.hypot(c - wx, r - wy);
        if (d < bestDist) {
          bestDist = d;
          best = { x: c, y: r };
        }
      }
    }
    return best;
  }

  function drawRoundedRect(ctx, x, y, w, h, r, fill, stroke, lineWidth) {
    const rad = Math.min(r, w / 2, h / 2);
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

  // Formula-1 / Rally-X car polygon matching Slide 20 (front wing, 4 black tires, tapered chassis, blue cockpit)
  // Default heading angle = 0 points RIGHT; angle = -Math.PI/2 points UP.
  function drawRallyCar(ctx, cx, cy, size, angleRad, bodyColor) {
    ctx.save();
    ctx.translate(cx, cy);
    ctx.rotate(angleRad + Math.PI / 2); // local -Y is nose (front of car)

    const bodyH = size * 0.92;
    const bodyW = size * 0.44;
    const halfH = bodyH * 0.5;
    const halfW = bodyW * 0.5;

    // 1. Front axle / wing bar across the nose
    drawPolygon(
      ctx,
      [
        [-size * 0.34, -halfH * 0.58],
        [size * 0.34, -halfH * 0.58],
        [size * 0.34, -halfH * 0.42],
        [-size * 0.34, -halfH * 0.42]
      ],
      '#263238',
      COLORS.strokeDark,
      0.8
    );

    // 2. 4 black rounded tires (front pair & rear pair)
    const tireW = size * 0.17;
    const tireH = size * 0.25;
    const tirePositions = [
      [-halfW - tireW * 0.55, -halfH * 0.56],
      [halfW - tireW * 0.45, -halfH * 0.56],
      [-halfW - tireW * 0.55, halfH * 0.32],
      [halfW - tireW * 0.45, halfH * 0.32]
    ];
    for (let i = 0; i < tirePositions.length; i++) {
      const [tx, ty] = tirePositions[i];
      drawRoundedRect(ctx, tx, ty, tireW, tireH, tireW * 0.35, '#000000', COLORS.strokeDark, 0.8);
    }

    // 3. Tapered trapezoid formula car body (#EEFF41 yellow for player, #FF0000 red for enemies)
    drawPolygon(
      ctx,
      [
        [-halfW * 0.55, -halfH],
        [halfW * 0.55, -halfH],
        [halfW * 1.05, halfH],
        [-halfW * 1.05, halfH]
      ],
      bodyColor,
      COLORS.strokeDark,
      1.0
    );

    // 4. Light-blue cockpit / windshield trapezoid (#C9DAF8 matching Slide 20)
    drawPolygon(
      ctx,
      [
        [-halfW * 0.38, -halfH * 0.08],
        [halfW * 0.38, -halfH * 0.08],
        [halfW * 0.56, halfH * 0.42],
        [-halfW * 0.56, halfH * 0.42]
      ],
      COLORS.blue4,
      COLORS.strokeDark,
      0.85
    );

    ctx.restore();
  }

  // White pennant flag on pole with base matching Slide 20
  function drawRallyFlag(ctx, cx, cy, size, pulse = 0) {
    const h = size * 0.78;
    const w = size * 0.48;
    const poleX = cx - w * 0.18;
    const topY = cy - h * 0.48;
    const botY = cy + h * 0.44;
    const wave = Math.sin(pulse * 7) * size * 0.04;

    // Small rectangular base
    drawPolygon(
      ctx,
      [
        [poleX - size * 0.13, botY - size * 0.08],
        [poleX + size * 0.16, botY - size * 0.08],
        [poleX + size * 0.16, botY + size * 0.06],
        [poleX - size * 0.13, botY + size * 0.06]
      ],
      COLORS.white,
      COLORS.strokeDark,
      0.9
    );

    // Vertical flagpole
    const pw = Math.max(2, size * 0.065);
    drawPolygon(
      ctx,
      [
        [poleX - pw / 2, topY],
        [poleX + pw / 2, topY],
        [poleX + pw / 2, botY],
        [poleX - pw / 2, botY]
      ],
      COLORS.white,
      COLORS.strokeDark,
      0.8
    );

    // Triangular white flag pennant pointing right
    drawPolygon(
      ctx,
      [
        [poleX + pw * 0.3, topY],
        [poleX + w, topY + h * 0.24 + wave],
        [poleX + pw * 0.3, topY + h * 0.48]
      ],
      COLORS.white,
      COLORS.strokeDark,
      0.95
    );
  }

  function drawRallyMapAndRadar(ctx, width, height, state, cam, alpha = 1, pulse = 0) {
    if (alpha <= 0.01) return;
    ctx.save();
    ctx.globalAlpha = alpha;

    // 1. Clipped left scrolling playfield with rounded-rectangle green buildings
    ctx.save();
    ctx.beginPath();
    ctx.rect(0, 0, cam.viewW, height);
    ctx.clip();

    const ts = cam.tileSize;
    const pad = ts * 0.08;
    const cornerR = ts * 0.28;
    const borderW = Math.max(2, ts * 0.065);

    for (let i = 0; i < BUILDINGS.length; i++) {
      const b = BUILDINGS[i];
      const topLeft = worldToScreen(b.c - 0.5, b.r - 0.5, cam, width, height);
      const bw = b.w * ts;
      const bh = b.h * ts;
      if (topLeft.x + bw < -ts || topLeft.x > cam.viewW + ts || topLeft.y + bh < -ts || topLeft.y > height + ts) {
        continue;
      }
      if (b.border) {
        drawRoundedRect(ctx, topLeft.x, topLeft.y, bw, bh, cornerR * 0.4, COLORS.joustGreen, COLORS.tempestWeb, borderW);
      } else {
        drawRoundedRect(
          ctx,
          topLeft.x + pad,
          topLeft.y + pad,
          bw - pad * 2,
          bh - pad * 2,
          cornerR,
          COLORS.joustGreen,
          COLORS.tempestWeb,
          borderW
        );
      }
    }

    // White flags on the main playfield
    if (state && state.flags) {
      for (let i = 0; i < state.flags.length; i++) {
        const fl = state.flags[i];
        if (fl.collected) continue;
        const pos = worldToScreen(fl.x, fl.y, cam, width, height);
        if (pos.x < -ts || pos.x > cam.viewW + ts || pos.y < -ts || pos.y > height + ts) continue;
        drawRallyFlag(ctx, pos.x, pos.y, ts * 0.85, pulse + i * 1.1);
      }
    }

    // Smokescreen puffs
    if (state && state.smokes) {
      for (let i = 0; i < state.smokes.length; i++) {
        const sm = state.smokes[i];
        const pos = worldToScreen(sm.x, sm.y, cam, width, height);
        const frac = Math.max(0, sm.life / sm.maxLife);
        const r = ts * (0.28 + (1 - frac) * 0.22);
        ctx.save();
        ctx.globalAlpha = alpha * Math.min(0.85, frac * 1.25);
        ctx.fillStyle = COLORS.lightGrey;
        for (const [ox, oy, sr] of [[0, 0, 1], [-0.45, -0.25, 0.72], [0.42, 0.22, 0.76], [0.22, -0.35, 0.65]]) {
          ctx.beginPath();
          ctx.arc(pos.x + ox * r, pos.y + oy * r, r * sr, 0, Math.PI * 2);
          ctx.fill();
        }
        ctx.restore();
      }
    }

    ctx.restore();

    // 2. Right-side RADAR panel matching Slide 20
    const panelX = cam.viewW;
    const panelW = width - panelX;
    ctx.fillStyle = '#0A2C35';
    ctx.fillRect(panelX, 0, panelW, height);
    ctx.strokeStyle = COLORS.accentTeal;
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.moveTo(panelX, 0);
    ctx.lineTo(panelX, height);
    ctx.stroke();

    // "RADAR" title label (#FFFFFF matching Slide 20)
    const radarX = width * 0.808;
    const radarY = height * 0.311;
    const radarW = width * 0.175;
    const radarH = height * 0.496;

    ctx.font = `700 ${Math.round(Math.max(15, Math.min(panelW * 0.21, height * 0.048)))}px 'Roboto Mono', monospace`;
    ctx.fillStyle = COLORS.white;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText('RADAR', radarX + radarW / 2, height * 0.265);

    // Radar screen box
    ctx.fillStyle = '#061A20';
    ctx.fillRect(radarX, radarY, radarW, radarH);
    ctx.strokeStyle = COLORS.tempestWeb;
    ctx.lineWidth = 1.6;
    ctx.strokeRect(radarX, radarY, radarW, radarH);

    const cellW = radarW / MAP_COLS;
    const cellH = radarH / MAP_ROWS;

    // Subtle building silhouettes inside radar
    ctx.fillStyle = 'rgba(56, 118, 29, 0.34)';
    for (let i = 0; i < BUILDINGS.length; i++) {
      const b = BUILDINGS[i];
      if (b.border) continue;
      ctx.fillRect(radarX + b.c * cellW, radarY + b.r * cellH, b.w * cellW, b.h * cellH);
    }

    // Subtle camera viewport window frame on radar
    const vx0 = radarX + Math.max(0, (cam.camX - cam.visCols / 2 + 0.5) * cellW);
    const vy0 = radarY + Math.max(0, (cam.camY - cam.visRows / 2 + 0.5) * cellH);
    const vw = Math.min(radarW, cam.visCols * cellW);
    const vh = Math.min(radarH, cam.visRows * cellH);
    ctx.strokeStyle = 'rgba(201, 218, 248, 0.28)';
    ctx.lineWidth = 1;
    ctx.strokeRect(vx0, vy0, vw, vh);

    // Blips on radar (white flags, red enemy cars, yellow player car)
    const dotW = Math.max(4, width * 0.0115);
    const dotH = Math.max(4, height * 0.020);
    const drawDot = (wx, wy, color) => {
      const dx = radarX + (wx + 0.5) * cellW - dotW / 2;
      const dy = radarY + (wy + 0.5) * cellH - dotH / 2;
      ctx.fillStyle = color;
      ctx.fillRect(dx, dy, dotW, dotH);
    };

    if (state && state.flags) {
      for (let i = 0; i < state.flags.length; i++) {
        if (!state.flags[i].collected) {
          drawDot(state.flags[i].x, state.flags[i].y, COLORS.white);
        }
      }
    }
    if (state && state.enemies) {
      for (let i = 0; i < state.enemies.length; i++) {
        drawDot(state.enemies[i].x, state.enemies[i].y, COLORS.brightRed);
      }
    }
    if (state && state.player) {
      drawDot(state.player.x, state.player.y, COLORS.playerLime);
    }

    ctx.restore();
  }

  window.ArcadeMashup.slides.rallyX = {
    id: 'rally-x',
    title: 'Rally-X',
    duration: DEFAULT_SLIDE_DURATION_SEC,
    transition: 'slide-from-right',
    transitionDuration: DEFAULT_TRANSITION_DURATION_SEC,
    stateVarName: 'rallyXState',
    MAP_COLS,
    MAP_ROWS,
    VIEW_FRAC,
    TOTAL_FLAGS,
    BUILDINGS,
    DIRS,
    isRoad,
    getCameraFor,
    worldToScreen,
    findNearestRoadTile,
    drawRallyCar,
    drawRallyFlag,
    drawRallyMapAndRadar,
    createInitialRallyState,

    mount(mainEl, handoff) {
      if (!window.rallyXState) {
        window.rallyXState = createInitialRallyState();
      }
      const state = window.rallyXState;

      const allCollected = state.flags && state.flags.every((f) => f.collected);
      if (handoff || allCollected) {
        const fresh = createInitialRallyState();
        if (handoff) {
          if (typeof handoff.playerX === 'number' && typeof handoff.playerY === 'number') {
            fresh.player.x = handoff.playerX;
            fresh.player.y = handoff.playerY;
            if (handoff.playerDir && DIRS[handoff.playerDir]) {
              fresh.player.dir = handoff.playerDir;
              fresh.player.desiredDir = handoff.playerDir;
              fresh.player.angle = DIRS[handoff.playerDir].angle;
              fresh.player.turnAngle = fresh.player.angle;
            }
          }
          if (Array.isArray(handoff.enemies) && handoff.enemies.length > 0) {
            fresh.enemies = handoff.enemies.map((e, i) =>
              createEnemy(e.x, e.y, e.dir && DIRS[e.dir] ? e.dir : 'down', i)
            );
          }
        }
        Object.assign(state, fresh);
      }

      const surface = createHiDPICanvas(mainEl);
      let pulseClock = 0;

      function spawnBurst(x, y, color, count = 8) {
        for (let i = 0; i < count; i++) {
          const a = (Math.PI * 2 * i) / count + Math.random() * 0.35;
          const spd = 1.8 + Math.random() * 2.2;
          state.bursts.push({
            x,
            y,
            vx: Math.cos(a) * spd,
            vy: Math.sin(a) * spd,
            life: 0.36,
            maxLife: 0.36,
            color
          });
        }
      }

      function readDesiredDir() {
        if (justPressed.ArrowUp || codeJustPressed.KeyW) return 'up';
        if (justPressed.ArrowDown || codeJustPressed.KeyS) return 'down';
        if (justPressed.ArrowLeft || codeJustPressed.KeyA) return 'left';
        if (justPressed.ArrowRight || codeJustPressed.KeyD) return 'right';
        if (keys.ArrowUp || codeDown.KeyW) return 'up';
        if (keys.ArrowDown || codeDown.KeyS) return 'down';
        if (keys.ArrowLeft || codeDown.KeyA) return 'left';
        if (keys.ArrowRight || codeDown.KeyD) return 'right';
        return null;
      }

      function changeCarDirection(car, newDir) {
        if (newDir === car.dir) return;
        const oldAngle = DIRS[car.dir].angle;
        const newAngle = DIRS[newDir].angle;
        car.turnAngle = getTurnMidAngle(oldAngle, newAngle);
        car.turnTimer = TURN_45_DUR;
        car.dir = newDir;
        car.angle = newAngle;
      }

      function stepCarOnMaze(car, dt, chooseDirAtCenter) {
        if (car.turnTimer > 0) {
          car.turnTimer = Math.max(0, car.turnTimer - dt);
        }

        let rem = CAR_SPEED * dt;
        let guard = 0;
        while (rem > 0.0001 && guard < 4) {
          guard++;
          const d = DIRS[car.dir];
          const curCol = Math.round(car.x);
          const curRow = Math.round(car.y);
          const distToCenter = Math.hypot(curCol - car.x, curRow - car.y);
          const cellKey = `${curCol},${curRow}`;

          // Check if we are at or crossing a tile center
          const movingTowardCenter =
            (d.dx !== 0 && (curCol - car.x) * d.dx > 0) ||
            (d.dy !== 0 && (curRow - car.y) * d.dy > 0);

          if (distToCenter < 0.04 && car.lastTurnCell !== cellKey) {
            car.x = curCol;
            car.y = curRow;
            car.lastTurnCell = cellKey;
            const nextDir = chooseDirAtCenter(curCol, curRow);
            if (nextDir && nextDir !== car.dir) {
              changeCarDirection(car, nextDir);
            }
            const nd = DIRS[car.dir];
            if (!isRoad(curCol + nd.dx, curRow + nd.dy)) {
              break;
            }
          } else if (movingTowardCenter && distToCenter <= rem) {
            car.x = curCol;
            car.y = curRow;
            rem -= distToCenter;
            car.lastTurnCell = cellKey;
            const nextDir = chooseDirAtCenter(curCol, curRow);
            if (nextDir && nextDir !== car.dir) {
              changeCarDirection(car, nextDir);
            }
            const nd = DIRS[car.dir];
            if (!isRoad(curCol + nd.dx, curRow + nd.dy)) {
              break;
            }
            continue;
          }

          const md = DIRS[car.dir];
          const nx = car.x + md.dx * rem;
          const ny = car.y + md.dy * rem;
          const aheadCol = md.dx > 0 ? Math.ceil(nx) : md.dx < 0 ? Math.floor(nx) : curCol;
          const aheadRow = md.dy > 0 ? Math.ceil(ny) : md.dy < 0 ? Math.floor(ny) : curRow;
          if (!isRoad(aheadCol, aheadRow)) {
            car.x = curCol;
            car.y = curRow;
            const fallbackDir = chooseDirAtCenter(curCol, curRow);
            if (fallbackDir && fallbackDir !== car.dir) {
              changeCarDirection(car, fallbackDir);
            }
            break;
          }
          car.x = nx;
          car.y = ny;
          if (Math.hypot(curCol - car.x, curRow - car.y) > 0.25) {
            car.lastTurnCell = '';
          }
          rem = 0;
        }
      }

      function resetAfterHit() {
        const p = state.player;
        spawnBurst(p.x, p.y, COLORS.playerLime, 10);
        sound.beep(150, 0.20, 'sawtooth', 0.055);
        p.x = PLAYER_START.x;
        p.y = PLAYER_START.y;
        p.dir = PLAYER_START.dir;
        p.desiredDir = PLAYER_START.dir;
        p.angle = DIRS[p.dir].angle;
        p.turnAngle = p.angle;
        p.turnTimer = 0;
        p.lastTurnCell = '';
        p.invulnTimer = 1.4;
        state.smokes.length = 0;
        state.enemies = ENEMY_STARTS.map((s, i) => createEnemy(s.x, s.y, s.dir, i));
      }

      function update(dt) {
        pulseClock += dt;
        if (state.winFlashTimer > 0) {
          state.winFlashTimer = Math.max(0, state.winFlashTimer - dt);
          return;
        }

        const p = state.player;
        p.invulnTimer = Math.max(0, (p.invulnTimer || 0) - dt);
        p.smokeCooldown = Math.max(0, (p.smokeCooldown || 0) - dt);

        // Read desired direction (arrow keys / WASD set desired direction of travel)
        const reqDir = readDesiredDir();
        if (reqDir) {
          p.desiredDir = reqDir;
          // Allow immediate 180-degree reversal along a straight road
          if (reqDir === DIRS[p.dir].opp) {
            const c = Math.round(p.x);
            const r = Math.round(p.y);
            const rd = DIRS[reqDir];
            if (isRoad(c + rd.dx, r + rd.dy) || Math.hypot(p.x - c, p.y - r) > 0.05) {
              changeCarDirection(p, reqDir);
              p.lastTurnCell = '';
            }
          }
        }

        // Classic Rally-X smokescreen on Spacebar (no fuel penalty per slide notes)
        if (justPressed.Space && p.smokeCooldown <= 0) {
          const pd = DIRS[p.dir];
          state.smokes.push({
            x: p.x - pd.dx * 0.72,
            y: p.y - pd.dy * 0.72,
            life: 2.6,
            maxLife: 2.6
          });
          p.smokeCooldown = 0.45;
          sound.beep(220, 0.07, 'triangle', 0.04);
        }

        // Move player car at constant speed
        stepCarOnMaze(p, dt, (col, row) => {
          const want = DIRS[p.desiredDir];
          if (want && isRoad(col + want.dx, row + want.dy)) {
            return p.desiredDir;
          }
          const cur = DIRS[p.dir];
          if (isRoad(col + cur.dx, row + cur.dy)) {
            return p.dir;
          }
          // Auto-turn at dead-end / corner so the car maintains constant speed smoothly
          const open = DIR_NAMES.filter((name) => {
            if (name === DIRS[p.dir].opp) return false;
            const d = DIRS[name];
            return isRoad(col + d.dx, row + d.dy);
          });
          if (open.length > 0) return open[0];
          return DIRS[p.dir].opp;
        });

        // Update smokescreens
        for (let i = state.smokes.length - 1; i >= 0; i--) {
          state.smokes[i].life -= dt;
          if (state.smokes[i].life <= 0) {
            state.smokes.splice(i, 1);
          }
        }

        // Collect white flags
        let remainingFlags = 0;
        for (let i = 0; i < state.flags.length; i++) {
          const fl = state.flags[i];
          if (fl.collected) continue;
          if (Math.hypot(p.x - fl.x, p.y - fl.y) < 0.72) {
            fl.collected = true;
            spawnBurst(fl.x, fl.y, COLORS.white, 9);
            sound.beep(780, 0.08, 'triangle', 0.05);
            sound.beep(980, 0.11, 'triangle', 0.05);
          } else {
            remainingFlags++;
          }
        }
        if (remainingFlags === 0) {
          state.winFlashTimer = 0.25;
          sound.beep(1040, 0.18, 'triangle', 0.06);
          return;
        }

        // Update red enemy cars (same constant speed as player car!)
        for (let i = 0; i < state.enemies.length; i++) {
          const e = state.enemies[i];
          if (e.spinTimer > 0) {
            e.spinTimer = Math.max(0, e.spinTimer - dt);
            e.spinAngle += dt * 16;
            continue;
          }

          // Check smokescreen spin-out
          let hitSmoke = false;
          for (let s = 0; s < state.smokes.length; s++) {
            if (Math.hypot(e.x - state.smokes[s].x, e.y - state.smokes[s].y) < 0.72) {
              e.spinTimer = 1.35;
              e.spinAngle = e.angle;
              hitSmoke = true;
              sound.beep(310, 0.09, 'sawtooth', 0.04);
              break;
            }
          }
          if (hitSmoke) continue;

          stepCarOnMaze(e, dt, (col, row) => {
            const opp = DIRS[e.dir].opp;
            const choices = DIR_NAMES.filter((name) => {
              if (name === opp) return false;
              const d = DIRS[name];
              return isRoad(col + d.dx, row + d.dy);
            });
            if (choices.length === 0) return opp;
            if (choices.length === 1) return choices[0];

            // Slight flanking target offset per enemy car so they spread out instead of stacking
            const pd = DIRS[p.dir];
            const targetX = e.personality === 0 ? p.x : e.personality === 1 ? p.x + pd.dx * 3 : p.x - pd.dy * 2;
            const targetY = e.personality === 0 ? p.y : e.personality === 1 ? p.y + pd.dy * 3 : p.y + pd.dx * 2;

            let bestDir = choices[0];
            let bestScore = Infinity;
            for (let k = 0; k < choices.length; k++) {
              const name = choices[k];
              const d = DIRS[name];
              const nx = col + d.dx;
              const ny = row + d.dy;
              let score = Math.hypot(targetX - nx, targetY - ny);
              // Gentle repulsion from other red cars so they don't completely overlap
              for (let j = 0; j < state.enemies.length; j++) {
                if (j === i) continue;
                const dOther = Math.hypot(state.enemies[j].x - nx, state.enemies[j].y - ny);
                if (dOther < 2.2) score += (2.2 - dOther) * 1.4;
              }
              if (score < bestScore) {
                bestScore = score;
                bestDir = name;
              }
            }
            return bestDir;
          });

          // Enemy-player collision
          if (p.invulnTimer <= 0 && Math.hypot(e.x - p.x, e.y - p.y) < 0.62) {
            resetAfterHit();
            break;
          }
        }

        // Update bursts
        for (let i = state.bursts.length - 1; i >= 0; i--) {
          const b = state.bursts[i];
          b.life -= dt;
          if (b.life <= 0) state.bursts.splice(i, 1);
          else {
            b.x += b.vx * dt;
            b.y += b.vy * dt;
          }
        }
      }

      function render() {
        const { ctx } = surface;
        const { width, height } = surface.getSize();

        ctx.fillStyle = COLORS.bgMain;
        ctx.fillRect(0, 0, width, height);

        const cam = getCameraFor(state.player.x, state.player.y, width, height);
        drawRallyMapAndRadar(ctx, width, height, state, cam, 1, pulseClock);

        // Clipped cars & bursts inside scrolling left playfield
        ctx.save();
        ctx.beginPath();
        ctx.rect(0, 0, cam.viewW, height);
        ctx.clip();

        const carSize = cam.tileSize * 0.84;

        // Red enemy cars
        for (let i = 0; i < state.enemies.length; i++) {
          const e = state.enemies[i];
          const pos = worldToScreen(e.x, e.y, cam, width, height);
          if (pos.x < -carSize || pos.x > cam.viewW + carSize || pos.y < -carSize || pos.y > height + carSize) continue;
          const drawAng = e.spinTimer > 0 ? e.spinAngle : e.turnTimer > 0 ? e.turnAngle : e.angle;
          drawRallyCar(ctx, pos.x, pos.y, carSize, drawAng, COLORS.brightRed);
        }

        // Yellow player car (briefly shown at 45-degree angle while turning!)
        const p = state.player;
        const blinkOff = p.invulnTimer > 0 && Math.floor(p.invulnTimer * 16) % 2 === 0;
        if (!blinkOff) {
          const pPos = worldToScreen(p.x, p.y, cam, width, height);
          const pAng = p.turnTimer > 0 ? p.turnAngle : p.angle;
          drawRallyCar(ctx, pPos.x, pPos.y, carSize, pAng, COLORS.playerLime);
        }

        // Bursts
        for (let i = 0; i < state.bursts.length; i++) {
          const b = state.bursts[i];
          const pos = worldToScreen(b.x, b.y, cam, width, height);
          const alpha = Math.max(0, b.life / b.maxLife);
          const r = cam.tileSize * 0.16 * alpha;
          ctx.save();
          ctx.globalAlpha = alpha;
          drawPolygon(
            ctx,
            [[pos.x, pos.y - r], [pos.x + r, pos.y], [pos.x, pos.y + r], [pos.x - r, pos.y]],
            b.color,
            null,
            0
          );
          ctx.restore();
        }

        if (state.winFlashTimer > 0) {
          ctx.fillStyle = `rgba(255, 255, 255, ${(state.winFlashTimer * 0.7).toFixed(3)})`;
          ctx.fillRect(0, 0, cam.viewW, height);
        }

        ctx.restore();
      }

      return {
        update,
        getProgress() {
          const collected = state.flags.filter((f) => f.collected).length;
          if (collected >= TOTAL_FLAGS) {
            return { progress: 1, completed: state.winFlashTimer <= 0 };
          }
          return {
            progress: Math.min(0.99, collected / TOTAL_FLAGS),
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
