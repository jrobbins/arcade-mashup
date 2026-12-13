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
  const SKY_TOP = 0.042;
  const BOARD_BOT = 0.980;

  // Exact Slide 35 dirt layer colors & enemy colors
  const LAYER_COLORS = ['#F9CB9C', '#E69138', '#E06666']; // rows 0-3, 4-7, 8-11
  const ROCK_COLOR = '#783F04';
  const PUMP_COLOR = '#BF9000';
  const ENEMY_CYAN = '#058DC7';
  const GOGGLE_NAVY = '#073763';

  function getLayerColor(row) {
    if (row < 4) return LAYER_COLORS[0];
    if (row < 8) return LAYER_COLORS[1];
    return LAYER_COLORS[2];
  }

  function createInitialGrid() {
    // 1 = solid dirt, 0 = dug black tunnel
    const grid = [];
    for (let r = 0; r < ROWS; r++) {
      const row = new Uint8Array(COLS);
      row.fill(1);
      grid.push(row);
    }

    // Exact Slide 35 pre-dug tunnels:
    // 1. Center vertical entry shaft (col 10, rows 0..6)
    for (let r = 0; r <= 6; r++) grid[r][10] = 0;
    // 2. Center starting chamber (row 6, cols 8..12)
    for (let c = 8; c <= 12; c++) grid[6][c] = 0;
    // 3. Upper-left Fygar chamber (row 4, cols 1..5)
    for (let c = 1; c <= 5; c++) grid[4][c] = 0;
    // 4. Upper-right Pooka chamber (row 2, cols 14..17)
    for (let c = 14; c <= 17; c++) grid[2][c] = 0;
    // 5. Lower-right Pooka vertical chamber (col 15, rows 6..9)
    for (let r = 6; r <= 9; r++) grid[r][15] = 0;

    return grid;
  }

  function createInitialDigDugState() {
    return {
      grid: createInitialGrid(),
      player: {
        x: 10,
        y: 6,
        dirX: 1,
        dirY: 0,
        facingX: 1,
        walkPhase: 0,
        digging: false,
        invulnTimer: 0.6,
        pump: {
          active: false,
          dirX: 1,
          dirY: 0,
          len: 0,
          maxLen: 2.6,
          retracting: false,
          latchedEnemyId: -1,
          holdPulseTimer: 0
        }
      },
      // Exact Slide 35 boulders (3 dark brown decagon rocks)
      rocks: [
        { id: 0, x: 7, y: 2, state: 'rest', timer: 0, vy: 0, fallDist: 0, crushedCount: 0 },
        { id: 1, x: 6, y: 6, state: 'rest', timer: 0, vy: 0, fallDist: 0, crushedCount: 0 },
        { id: 2, x: 16, y: 6, state: 'rest', timer: 0, vy: 0, fallDist: 0, crushedCount: 0 }
      ],
      // Exact Slide 35 enemies in the 3 pre-dug chambers
      enemies: [
        {
          id: 0,
          type: 'fygar',
          x: 2.5,
          y: 4,
          dirX: 1,
          dirY: 0,
          facingX: 1,
          walkPhase: 0,
          ghost: false,
          ghostTimer: 4.5,
          inflate: 0, // 0..3 (4 = POP!)
          deflateTimer: 0,
          fireState: 'none', // 'none' | 'charge' | 'breath'
          fireTimer: 0,
          fireCooldown: 2.2,
          fireDirX: 1,
          fireLen: 0,
          alive: true
        },
        {
          id: 1,
          type: 'pooka',
          x: 15,
          y: 8,
          dirX: 0,
          dirY: -1,
          facingX: -1,
          walkPhase: 0,
          ghost: false,
          ghostTimer: 5.8,
          inflate: 0,
          deflateTimer: 0,
          fireState: 'none',
          fireTimer: 0,
          fireCooldown: 0,
          fireDirX: -1,
          fireLen: 0,
          alive: true
        },
        {
          id: 2,
          type: 'pooka',
          x: 15.5,
          y: 2,
          dirX: -1,
          dirY: 0,
          facingX: -1,
          walkPhase: 0,
          ghost: false,
          ghostTimer: 7.0,
          inflate: 0,
          deflateTimer: 0,
          fireState: 'none',
          fireTimer: 0,
          fireCooldown: 0,
          fireDirX: -1,
          fireLen: 0,
          alive: true
        }
      ],
      totalEnemies: 3,
      particles: [],
      elapsed: 0,
      finishDelay: 0.45
    };
  }

  function cellToScreen(cx, cy, width, height) {
    const cellW = width / COLS;
    const boardTop = SKY_TOP * height;
    const boardH = (BOARD_BOT - SKY_TOP) * height;
    const cellH = boardH / ROWS;
    return {
      x: (cx + 0.5) * cellW,
      y: boardTop + (cy + 0.5) * cellH,
      cellW,
      cellH,
      boardTop,
      boardH
    };
  }

  function isDirt(grid, col, row) {
    if (col < 0 || col >= COLS || row < 0 || row >= ROWS) return true;
    return grid[row][col] === 1;
  }

  function hasRestingRockAt(rocks, col, row, ignoreId = -1) {
    for (let i = 0; i < rocks.length; i++) {
      const rk = rocks[i];
      if (rk.id === ignoreId) continue;
      if (rk.state === 'rest' || rk.state === 'wobble') {
        if (Math.round(rk.x) === col && Math.round(rk.y) === row) return true;
      }
    }
    return false;
  }

  // Draw decagon boulder matching Slide 35 (#783F04)
  function drawRock(ctx, cx, cy, rx, ry, wobbleOffset, crackFrac) {
    ctx.save();
    ctx.translate(cx + wobbleOffset, cy);
    const pts = [];
    const sides = 10;
    for (let i = 0; i < sides; i++) {
      const a = (i / sides) * Math.PI * 2 - Math.PI / 2;
      const rMod = i % 2 === 0 ? 1.0 : 0.93;
      pts.push([Math.cos(a) * rx * rMod, Math.sin(a) * ry * rMod]);
    }
    drawPolygon(ctx, pts, ROCK_COLOR, COLORS.strokeDark, 1.4);

    // Subtle upper-left facet highlight
    drawPolygon(
      ctx,
      [
        [-rx * 0.52, -ry * 0.44],
        [rx * 0.14, -ry * 0.62],
        [rx * 0.25, -ry * 0.14],
        [-rx * 0.36, -ry * 0.04]
      ],
      '#9B5A1A',
      null,
      0
    );

    if (crackFrac > 0) {
      ctx.strokeStyle = '#000000';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.moveTo(-rx * 0.35, -ry * 0.45);
      ctx.lineTo(0, 0);
      ctx.lineTo(rx * 0.38, ry * 0.42);
      ctx.moveTo(0, 0);
      ctx.lineTo(-rx * 0.25, ry * 0.40);
      ctx.stroke();
    }
    ctx.restore();
  }

  // Deterministic pseudo-random helper in [0, 1) for stable gritty dirt dots & wavy edges
  function cellHash(a, b, c = 0) {
    let n = (a * 374761393 + b * 668265263 + c * 2147483647) | 0;
    n = (n ^ (n >> 13)) * 1274126177;
    n = n ^ (n >> 16);
    return ((n >>> 0) % 10000) / 10000;
  }

  // Helper: rough-edged polygon approximating an ellipse/circle with subtle organic jitter
  function buildRoughOvalPts(cx, cy, rx, ry, sides, seed, jitterFrac = 0.08) {
    const pts = [];
    for (let i = 0; i < sides; i++) {
      const a = (i / sides) * Math.PI * 2;
      const j = 1 + (cellHash(seed, i, 17) - 0.5) * 2 * jitterFrac;
      pts.push([cx + Math.cos(a) * rx * j, cy + Math.sin(a) * ry * j]);
    }
    return pts;
  }

  // Helper: rough-edged rectangle polygon with slightly notched/wavy perimeter
  function buildRoughRectPts(x0, y0, w, h, seed, jitterFrac = 0.06) {
    const jx = w * jitterFrac;
    const jy = h * jitterFrac;
    const hVal = (k) => (cellHash(seed, k, 31) - 0.5) * 2;
    return [
      [x0 + hVal(0) * jx, y0 + hVal(1) * jy],
      [x0 + w * 0.5 + hVal(2) * jx, y0 + hVal(3) * jy],
      [x0 + w + hVal(4) * jx, y0 + hVal(5) * jy],
      [x0 + w + hVal(6) * jx, y0 + h * 0.5 + hVal(7) * jy],
      [x0 + w + hVal(8) * jx, y0 + h + hVal(9) * jy],
      [x0 + w * 0.5 + hVal(10) * jx, y0 + h + hVal(11) * jy],
      [x0 + hVal(12) * jx, y0 + h + hVal(13) * jy],
      [x0 + hVal(14) * jx, y0 + h * 0.5 + hVal(15) * jy]
    ];
  }

  // Draw small white flower growing from the top dirt surface at far upper right (classic Dig Dug stage flower!)
  function drawSurfaceFlower(ctx, baseX, baseY, unit) {
    ctx.save();
    const stemH = unit * 0.92;
    // Green stem & tiny leaves
    ctx.strokeStyle = COLORS.wallGreen;
    ctx.lineWidth = Math.max(2, unit * 0.11);
    ctx.beginPath();
    ctx.moveTo(baseX, baseY + 1);
    ctx.quadraticCurveTo(baseX - unit * 0.10, baseY - stemH * 0.5, baseX, baseY - stemH);
    ctx.stroke();

    // Two small green leaves sprouting from stem
    drawPolygon(
      ctx,
      [[baseX - unit * 0.02, baseY - stemH * 0.36], [baseX - unit * 0.36, baseY - stemH * 0.56], [baseX - unit * 0.14, baseY - stemH * 0.24]],
      COLORS.wallGreen,
      COLORS.strokeDark,
      0.7
    );
    drawPolygon(
      ctx,
      [[baseX + unit * 0.02, baseY - stemH * 0.42], [baseX + unit * 0.34, baseY - stemH * 0.62], [baseX + unit * 0.14, baseY - stemH * 0.28]],
      COLORS.wallGreen,
      COLORS.strokeDark,
      0.7
    );

    // 5 crisp white petals around a yellow center
    const fx = baseX;
    const fy = baseY - stemH;
    const pr = unit * 0.22;
    ctx.fillStyle = COLORS.white;
    for (let i = 0; i < 5; i++) {
      const a = (i / 5) * Math.PI * 2 - Math.PI / 2;
      ctx.beginPath();
      ctx.arc(fx + Math.cos(a) * pr * 0.92, fy + Math.sin(a) * pr * 0.92, pr * 0.66, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.beginPath();
    ctx.arc(fx, fy, pr * 0.48, 0, Math.PI * 2);
    ctx.fillStyle = COLORS.playerYellow;
    ctx.fill();
    ctx.restore();
  }

  // Draw Dig Dug hero matching Slide 36 (#EEFF41 yellow humanoid + #BF9000 pump, slightly rough-edged silhouette)
  function drawDigDugPlayer(ctx, cx, cy, size, dirX, dirY, facingX, walkPhase, invulnTimer) {
    ctx.save();
    ctx.translate(cx, cy);
    if (invulnTimer > 0 && Math.floor(invulnTimer * 16) % 2 === 0) {
      ctx.globalAlpha = 0.45;
    }

    const s = size * 0.5;
    const flip = facingX < 0 ? -1 : 1;
    const stride = Math.sin(walkPhase) * s * 0.24;

    ctx.save();
    ctx.scale(flip, 1);

    // Back leg & front leg (rough-edged polygons)
    drawPolygon(
      ctx,
      buildRoughRectPts(-s * 0.36 - stride, s * 0.34, s * 0.30, s * 0.58, 11, 0.09),
      '#C6D82A',
      COLORS.strokeDark,
      1.0
    );
    drawPolygon(
      ctx,
      buildRoughRectPts(s * 0.04 + stride, s * 0.34, s * 0.30, s * 0.58, 13, 0.09),
      COLORS.playerLime,
      COLORS.strokeDark,
      1.0
    );

    // Torso / spacesuit body with slightly rough edges
    drawPolygon(
      ctx,
      buildRoughRectPts(-s * 0.42, -s * 0.22, s * 0.82, s * 0.64, 17, 0.08),
      COLORS.playerLime,
      COLORS.strokeDark,
      1.1
    );

    // Helmet head with slightly rough polygonal contour
    drawPolygon(
      ctx,
      buildRoughOvalPts(0, -s * 0.52, s * 0.40, s * 0.38, 12, 19, 0.09),
      COLORS.playerLime,
      COLORS.strokeDark,
      1.1
    );

    // Visor cutout on front of helmet
    drawPolygon(
      ctx,
      buildRoughRectPts(s * 0.04, -s * 0.66, s * 0.33, s * 0.24, 23, 0.08),
      COLORS.bgSidebar,
      COLORS.strokeDark,
      0.8
    );

    // Air pump nozzle held in front (#BF9000)
    ctx.save();
    if (dirY !== 0) {
      ctx.rotate((dirY > 0 ? Math.PI / 2 : -Math.PI / 2) * flip);
    }
    drawPolygon(
      ctx,
      buildRoughRectPts(s * 0.16, -s * 0.05, s * 0.72, s * 0.22, 29, 0.08),
      PUMP_COLOR,
      COLORS.strokeDark,
      1.0
    );
    ctx.restore();

    ctx.restore();
    ctx.restore();
  }

  // Draw Pooka matching Slide 36 (#058DC7 rough-edged round body + #073763 goggles + white pupils + small feet)
  function drawPooka(ctx, cx, cy, size, facingX, walkPhase, ghost, inflate) {
    ctx.save();
    ctx.translate(cx, cy);
    const scale = 1 + inflate * 0.24;
    ctx.scale(scale, scale);

    const r = size * 0.42;
    const bob = Math.abs(Math.sin(walkPhase)) * size * 0.05;

    if (ghost) {
      ctx.globalAlpha = 0.55;
      drawPolygon(ctx, buildRoughOvalPts(0, -bob, r * 0.95, r * 0.82, 12, 41, 0.10), COLORS.blue4, null, 0);
    } else {
      // Small animated feet beneath Pooka
      if (inflate < 3) {
        const step = Math.sin(walkPhase) * r * 0.22;
        drawPolygon(
          ctx,
          buildRoughRectPts(-r * 0.50 - step, r * 0.70, r * 0.34, r * 0.24, 43, 0.08),
          COLORS.playerYellow,
          COLORS.strokeDark,
          0.85
        );
        drawPolygon(
          ctx,
          buildRoughRectPts(r * 0.16 + step, r * 0.70, r * 0.34, r * 0.24, 47, 0.08),
          COLORS.playerYellow,
          COLORS.strokeDark,
          0.85
        );
      }

      // Main cyan-blue rough-edged round body
      drawPolygon(
        ctx,
        buildRoughOvalPts(0, -bob, r, r * (0.94 + inflate * 0.03), 14, 53, 0.085),
        inflate >= 3 ? '#38BDF8' : ENEMY_CYAN,
        COLORS.strokeDark,
        1.2
      );
    }

    // Iconic big navy goggles (#073763) + white eyes (#FFFFFF)
    const dirOff = facingX * r * 0.14;
    const eyeY = -bob - r * 0.14;
    for (let k = 0; k < 2; k++) {
      const ex = (k === 0 ? -r * 0.30 : r * 0.30) + dirOff;
      drawPolygon(ctx, buildRoughOvalPts(ex, eyeY, r * 0.34, r * 0.30, 10, 59 + k, 0.07), GOGGLE_NAVY, null, 0);
      ctx.beginPath();
      ctx.ellipse(ex + facingX * r * 0.08, eyeY, r * 0.14, r * 0.16, 0, 0, Math.PI * 2);
      ctx.fillStyle = COLORS.white;
      ctx.fill();
    }

    ctx.restore();
  }

  // Draw Fygar dragon matching Slide 36 (#058DC7 rough-edged dragon + wing + teeth + eye + small feet)
  function drawFygar(ctx, cx, cy, size, facingX, walkPhase, ghost, inflate, fireState) {
    ctx.save();
    ctx.translate(cx, cy);
    const scale = 1 + inflate * 0.24;
    ctx.scale(facingX < 0 ? -scale : scale, scale);

    const r = size * 0.43;
    const bob = Math.abs(Math.sin(walkPhase)) * size * 0.05;

    if (ghost) {
      ctx.globalAlpha = 0.55;
      drawPolygon(ctx, buildRoughOvalPts(0, -bob, r * 0.86, r * 0.82, 12, 61, 0.10), COLORS.blue4, null, 0);
      ctx.beginPath();
      ctx.arc(r * 0.22, -bob - r * 0.22, r * 0.18, 0, Math.PI * 2);
      ctx.fillStyle = COLORS.white;
      ctx.fill();
      ctx.restore();
      return;
    }

    // Small animated feet beneath Fygar
    if (inflate < 3) {
      const step = Math.sin(walkPhase) * r * 0.22;
      drawPolygon(
        ctx,
        buildRoughRectPts(-r * 0.44 - step, r * 0.70, r * 0.32, r * 0.24, 67, 0.08),
        COLORS.playerYellow,
        COLORS.strokeDark,
        0.85
      );
      drawPolygon(
        ctx,
        buildRoughRectPts(r * 0.12 + step, r * 0.70, r * 0.32, r * 0.24, 71, 0.08),
        COLORS.playerYellow,
        COLORS.strokeDark,
        0.85
      );
    }

    // Back wing / tail polygon with rough edge
    drawPolygon(
      ctx,
      [
        [-r * 0.94, -bob + r * 0.10],
        [-r * 0.64, -bob - r * 0.24],
        [-r * 0.28, -bob - r * 0.60],
        [-r * 0.06, -bob + r * 0.68],
        [-r * 0.54, -bob + r * 0.46]
      ],
      inflate >= 3 ? '#38BDF8' : ENEMY_CYAN,
      COLORS.strokeDark,
      1.1
    );

    // Rough-edged pie dragon head/body with open jaws facing right
    const mouthOpen = fireState !== 'none' ? 0.46 : 0.28;
    const bodyPts = [[r * 0.05, -bob]];
    const steps = 12;
    for (let i = 0; i <= steps; i++) {
      const a = mouthOpen + (i / steps) * (Math.PI * 2 - mouthOpen * 2);
      const j = 1 + (cellHash(73, i, 11) - 0.5) * 0.14;
      bodyPts.push([Math.cos(a) * r * j, -bob + Math.sin(a) * r * j]);
    }
    drawPolygon(
      ctx,
      bodyPts,
      fireState === 'charge' ? '#F6B26B' : inflate >= 3 ? '#38BDF8' : ENEMY_CYAN,
      COLORS.strokeDark,
      1.2
    );

    // Two sharp white teeth inside jaw
    drawPolygon(
      ctx,
      [[r * 0.55, -bob - r * 0.28], [r * 0.72, -bob - r * 0.08], [r * 0.42, -bob - r * 0.10]],
      COLORS.white,
      null,
      0
    );
    drawPolygon(
      ctx,
      [[r * 0.55, -bob + r * 0.28], [r * 0.72, -bob + r * 0.08], [r * 0.42, -bob + r * 0.10]],
      COLORS.white,
      null,
      0
    );

    // White eye with dark pupil
    ctx.beginPath();
    ctx.ellipse(r * 0.16, -bob - r * 0.34, r * 0.16, r * 0.18, 0, 0, Math.PI * 2);
    ctx.fillStyle = COLORS.white;
    ctx.fill();
    ctx.beginPath();
    ctx.arc(r * 0.22, -bob - r * 0.34, r * 0.07, 0, Math.PI * 2);
    ctx.fillStyle = GOGGLE_NAVY;
    ctx.fill();

    ctx.restore();
  }

  function drawDigDugScene(ctx, width, height, state, alpha = 1) {
    ctx.save();
    if (alpha < 1) ctx.globalAlpha = Math.max(0, alpha);

    // 1. Teal sky strip above the earth (#134F5C)
    ctx.fillStyle = COLORS.bgMain;
    ctx.fillRect(0, 0, width, height);

    const cellW = width / COLS;
    const boardTop = SKY_TOP * height;
    const boardH = (BOARD_BOT - SKY_TOP) * height;
    const cellH = boardH / ROWS;

    // 2. Solid black underground backdrop (revealed wherever tunnels are dug!)
    ctx.fillStyle = '#000000';
    ctx.fillRect(0, boardTop, width, boardH);

    // 3. Draw undug stratified dirt blocks (#F9CB9C, #E69138, #E06666) with wavy rough edges & gritty white dots
    const dotSize = Math.max(1.5, Math.min(cellW, cellH) * 0.048);
    for (let r = 0; r < ROWS; r++) {
      const layerCol = getLayerColor(r);
      const y0 = boardTop + r * cellH;
      for (let c = 0; c < COLS; c++) {
        if (state.grid[r][c] !== 1) continue;
        const x0 = c * cellW;

        // Check which edges border dug tunnels or layer transitions -> give those edges rough/wavy jaggedness!
        const openTop = r === 0 || state.grid[r - 1][c] === 0 || getLayerColor(r - 1) !== layerCol;
        const openBot = r === ROWS - 1 || state.grid[r + 1][c] === 0 || getLayerColor(r + 1) !== layerCol;
        const openLeft = c > 0 && state.grid[r][c - 1] === 0;
        const openRight = c < COLS - 1 && state.grid[r][c + 1] === 0;

        const wvX = cellW * 0.085;
        const wvY = cellH * 0.085;
        const pad = 0.75; // Slight bleed into neighboring dirt so solid earth has no gaps
        const topJ = (k) => (openTop ? (cellHash(c, r, k) - 0.45) * wvY : -pad);
        const botJ = (k) => (openBot ? (cellHash(c, r, k) - 0.55) * wvY : pad);
        const leftJ = (k) => (openLeft ? (cellHash(c, r, k) - 0.45) * wvX : -pad);
        const rightJ = (k) => (openRight ? (cellHash(c, r, k) - 0.55) * wvX : pad);

        const dirtPts = [
          [x0 + leftJ(1), y0 + topJ(2)],
          [x0 + cellW * 0.33, y0 + topJ(3)],
          [x0 + cellW * 0.67, y0 + topJ(4)],
          [x0 + cellW + rightJ(5), y0 + topJ(6)],
          [x0 + cellW + rightJ(7), y0 + cellH * 0.35],
          [x0 + cellW + rightJ(8), y0 + cellH * 0.68],
          [x0 + cellW + rightJ(9), y0 + cellH + botJ(10)],
          [x0 + cellW * 0.67, y0 + cellH + botJ(11)],
          [x0 + cellW * 0.33, y0 + cellH + botJ(12)],
          [x0 + leftJ(13), y0 + cellH + botJ(14)],
          [x0 + leftJ(15), y0 + cellH * 0.68],
          [x0 + leftJ(16), y0 + cellH * 0.35]
        ];
        drawPolygon(ctx, dirtPts, layerCol, null, 0);

        // Scattered gritty white dots across every dirt square (deterministic per cell)
        ctx.fillStyle = 'rgba(255, 255, 255, 0.72)';
        for (let d = 0; d < 7; d++) {
          const dx = x0 + (0.12 + cellHash(c, r, 40 + d * 2) * 0.76) * cellW;
          const dy = y0 + (0.12 + cellHash(c, r, 41 + d * 2) * 0.76) * cellH;
          const ds = dotSize * (0.75 + cellHash(c, r, 80 + d) * 0.65);
          ctx.fillRect(dx, dy, ds, ds);
        }
        // A couple darker earth grit specks for depth
        ctx.fillStyle = 'rgba(89, 55, 25, 0.24)';
        for (let d = 0; d < 3; d++) {
          const dx = x0 + (0.14 + cellHash(c, r, 95 + d * 2) * 0.72) * cellW;
          const dy = y0 + (0.14 + cellHash(c, r, 96 + d * 2) * 0.72) * cellH;
          ctx.fillRect(dx, dy, dotSize * 1.1, dotSize * 1.1);
        }
      }
    }

    // 3b. Small white flower growing from the ground at the far upper right!
    drawSurfaceFlower(ctx, width * 0.962, boardTop, Math.min(cellW, cellH) * 0.56);

    // 4. Draw Fygar fire breath jets
    for (let i = 0; i < state.enemies.length; i++) {
      const e = state.enemies[i];
      if (!e.alive || e.type !== 'fygar' || e.fireState !== 'breath' || e.fireLen <= 0.05) continue;
      const pos = cellToScreen(e.x, e.y, width, height);
      const dir = e.fireDirX;
      const fx0 = pos.x + dir * cellW * 0.42;
      const fx1 = pos.x + dir * (e.fireLen + 0.42) * cellW;
      const fh = cellH * (0.34 + 0.08 * Math.sin(state.elapsed * 32));
      drawPolygon(
        ctx,
        [
          [fx0, pos.y - fh * 0.35],
          [fx0 + (fx1 - fx0) * 0.55, pos.y - fh],
          [fx1, pos.y - fh * 0.45],
          [fx1 + dir * cellW * 0.18, pos.y],
          [fx1, pos.y + fh * 0.45],
          [fx0 + (fx1 - fx0) * 0.55, pos.y + fh],
          [fx0, pos.y + fh * 0.35]
        ],
        COLORS.brightRed,
        COLORS.playerYellow,
        1.5
      );
      drawPolygon(
        ctx,
        [
          [fx0, pos.y - fh * 0.18],
          [fx0 + (fx1 - fx0) * 0.65, pos.y - fh * 0.45],
          [fx1, pos.y],
          [fx0 + (fx1 - fx0) * 0.65, pos.y + fh * 0.45],
          [fx0, pos.y + fh * 0.18]
        ],
        COLORS.playerYellow,
        null,
        0
      );
    }

    // 5. Draw Dig Dug's air pump hose / harpoon when firing or latched!
    const p = state.player;
    if (p.pump.active && p.pump.len > 0.05) {
      const pPos = cellToScreen(p.x, p.y, width, height);
      const endX = pPos.x + p.pump.dirX * p.pump.len * cellW;
      const endY = pPos.y + p.pump.dirY * p.pump.len * cellH;

      ctx.save();
      ctx.strokeStyle = PUMP_COLOR;
      ctx.lineWidth = Math.max(3, Math.min(cellW, cellH) * 0.11);
      ctx.beginPath();
      ctx.moveTo(pPos.x, pPos.y);
      ctx.lineTo(endX, endY);
      ctx.stroke();

      // Harpoon tip triangle
      const tipS = Math.min(cellW, cellH) * 0.22;
      const ang = Math.atan2(p.pump.dirY, p.pump.dirX);
      ctx.translate(endX, endY);
      ctx.rotate(ang);
      drawPolygon(
        ctx,
        [[tipS, 0], [-tipS * 0.6, -tipS * 0.65], [-tipS * 0.6, tipS * 0.65]],
        COLORS.white,
        COLORS.strokeDark,
        1.0
      );
      ctx.restore();
    }

    // 6. Draw 3 brown rocks (wobbling, falling, or crumbling)
    for (let i = 0; i < state.rocks.length; i++) {
      const rk = state.rocks[i];
      if (rk.state === 'gone') continue;
      const rPos = cellToScreen(rk.x, rk.y, width, height);
      const wob = rk.state === 'wobble' ? Math.sin(rk.timer * 42) * cellW * 0.08 : 0;
      const crack = rk.state === 'crumble' ? 1 : 0;
      drawRock(ctx, rPos.x, rPos.y, cellW * 0.46, cellH * 0.46, wob, crack);
    }

    // 7. Draw enemies (Pookas & Fygars)
    const spriteSize = Math.min(cellW, cellH) * 0.92;
    for (let i = 0; i < state.enemies.length; i++) {
      const e = state.enemies[i];
      if (!e.alive) continue;
      const ePos = cellToScreen(e.x, e.y, width, height);
      if (e.type === 'pooka') {
        drawPooka(ctx, ePos.x, ePos.y, spriteSize, e.facingX, e.walkPhase, e.ghost, e.inflate);
      } else {
        drawFygar(ctx, ePos.x, ePos.y, spriteSize, e.facingX, e.walkPhase, e.ghost, e.inflate, e.fireState);
      }
    }

    // 8. Draw Dig Dug player
    const pPos = cellToScreen(p.x, p.y, width, height);
    drawDigDugPlayer(ctx, pPos.x, pPos.y, spriteSize, p.dirX, p.dirY, p.facingX, p.walkPhase, p.invulnTimer);

    // 9. Pop / crumble burst particles
    for (let i = 0; i < state.particles.length; i++) {
      const pt = state.particles[i];
      const frac = Math.max(0, pt.life / pt.maxLife);
      const sPos = cellToScreen(pt.x, pt.y, width, height);
      const r = Math.min(cellW, cellH) * 0.16 * frac;
      ctx.save();
      ctx.globalAlpha = (alpha < 1 ? alpha : 1) * frac;
      ctx.fillStyle = pt.color;
      ctx.fillRect(sPos.x - r, sPos.y - r, r * 2, r * 2);
      ctx.restore();
    }

    ctx.restore();
  }

  window.ArcadeMashup.slides.digDug = {
    id: 'dig-dug',
    title: 'Dig Dug',
    duration: DEFAULT_SLIDE_DURATION_SEC,
    transitionDuration: DEFAULT_TRANSITION_DURATION_SEC,
    stateVarName: 'digDugState',
    COLS,
    ROWS,
    createInitialDigDugState,
    drawDigDugScene,

    mount(mainEl) {
      const surface = createHiDPICanvas(mainEl);
      const state = createInitialDigDugState();
      window.digDugState = state;

      function spawnBurst(cx, cy, color, count) {
        for (let i = 0; i < count; i++) {
          const a = Math.random() * Math.PI * 2;
          const spd = 1.4 + Math.random() * 3.2;
          state.particles.push({
            x: cx,
            y: cy,
            vx: Math.cos(a) * spd,
            vy: Math.sin(a) * spd,
            life: 0.28 + Math.random() * 0.22,
            maxLife: 0.50,
            color
          });
        }
      }

      function respawnPlayer() {
        const p = state.player;
        spawnBurst(p.x, p.y, COLORS.playerLime, 12);
        sound.beep(160, 0.18, 'sawtooth', 0.06);
        p.x = 10;
        p.y = 6;
        p.dirX = 1;
        p.dirY = 0;
        p.facingX = 1;
        p.invulnTimer = 1.8;
        p.pump.active = false;
        p.pump.latchedEnemyId = -1;
        p.pump.len = 0;
      }

      function pumpEnemy(enemy) {
        enemy.inflate += 1;
        enemy.deflateTimer = 1.25;
        enemy.ghost = false;
        enemy.fireState = 'none';
        enemy.fireLen = 0;
        if (enemy.inflate >= 4) {
          enemy.alive = false;
          state.player.pump.active = false;
          state.player.pump.latchedEnemyId = -1;
          state.player.pump.len = 0;
          spawnBurst(enemy.x, enemy.y, ENEMY_CYAN, 16);
          spawnBurst(enemy.x, enemy.y, COLORS.white, 8);
          sound.beep(660, 0.08, 'square', 0.07);
          sound.beep(990, 0.14, 'square', 0.07);
        } else {
          sound.beep(360 + enemy.inflate * 110, 0.06, 'triangle', 0.055);
        }
      }

      function update(dt) {
        state.elapsed += dt;
        const p = state.player;
        p.invulnTimer = Math.max(0, p.invulnTimer - dt);

        // Update particles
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

        // Player Input
        const leftDown = !!(keys.ArrowLeft || codeDown.KeyA);
        const rightDown = !!(keys.ArrowRight || codeDown.KeyD);
        const upDown = !!(keys.ArrowUp || codeDown.KeyW);
        const downDown = !!(keys.ArrowDown || codeDown.KeyS);
        const fireDown = !!(keys.Space || codeDown.Space);
        const fireJust = !!(justPressed.Space || codeJustPressed.Space);

        let moveX = (rightDown ? 1 : 0) - (leftDown ? 1 : 0);
        let moveY = (downDown ? 1 : 0) - (upDown ? 1 : 0);
        if (moveX !== 0 && moveY !== 0) {
          // Prefer whichever axis isn't already active for crisp 4-way digging
          if (p.dirX !== 0) moveX = 0;
          else moveY = 0;
        }

        // Moving detaches pump immediately so player can always dodge!
        if (moveX !== 0 || moveY !== 0) {
          p.pump.active = false;
          p.pump.latchedEnemyId = -1;
          p.pump.len = 0;
        }

        // Fire / pump harpoon on Spacebar
        if (fireJust) {
          if (p.pump.active && p.pump.latchedEnemyId >= 0) {
            const target = state.enemies.find((e) => e.id === p.pump.latchedEnemyId && e.alive);
            if (target) {
              pumpEnemy(target);
              p.pump.holdPulseTimer = 0.26;
            } else {
              p.pump.active = false;
              p.pump.latchedEnemyId = -1;
            }
          } else if (!p.pump.active) {
            p.pump.active = true;
            p.pump.dirX = p.dirX;
            p.pump.dirY = p.dirY;
            p.pump.len = 0.25;
            p.pump.retracting = false;
            p.pump.latchedEnemyId = -1;
            p.pump.holdPulseTimer = 0.26;
            sound.beep(520, 0.05, 'square', 0.045);
          }
        } else if (fireDown && p.pump.active && p.pump.latchedEnemyId >= 0) {
          // Holding Spacebar auto-pumps rhythmically!
          p.pump.holdPulseTimer -= dt;
          if (p.pump.holdPulseTimer <= 0) {
            const target = state.enemies.find((e) => e.id === p.pump.latchedEnemyId && e.alive);
            if (target) {
              pumpEnemy(target);
              p.pump.holdPulseTimer = 0.26;
            } else {
              p.pump.active = false;
              p.pump.latchedEnemyId = -1;
            }
          }
        }

        // Update active pump hose extension / retraction (deliberately slow pace)
        if (p.pump.active) {
          if (p.pump.latchedEnemyId >= 0) {
            const target = state.enemies.find((e) => e.id === p.pump.latchedEnemyId && e.alive);
            if (!target) {
              p.pump.active = false;
              p.pump.latchedEnemyId = -1;
            } else {
              p.pump.len = Math.hypot(target.x - p.x, target.y - p.y);
            }
          } else if (!p.pump.retracting) {
            p.pump.len += 9.5 * dt;
            const tipX = p.x + p.pump.dirX * p.pump.len;
            const tipY = p.y + p.pump.dirY * p.pump.len;

            // Check enemy hit along hose tip
            for (let i = 0; i < state.enemies.length; i++) {
              const e = state.enemies[i];
              if (!e.alive) continue;
              if (Math.hypot(tipX - e.x, tipY - e.y) < 0.72) {
                p.pump.latchedEnemyId = e.id;
                pumpEnemy(e);
                break;
              }
            }

            // Stop at deep solid dirt or board boundary or maxLen
            const tc = Math.round(tipX);
            const tr = Math.round(tipY);
            const hitRock = hasRestingRockAt(state.rocks, tc, tr);
            const hitWall = tipX < -0.2 || tipX > COLS - 0.8 || tipY < -0.2 || tipY > ROWS - 0.8;
            // Allow piercing a short bit of dirt (up to 0.75 tiles) just like classic Dig Dug
            const hitSolidDirt = p.pump.len > 0.75 && isDirt(state.grid, tc, tr);
            if (p.pump.latchedEnemyId < 0 && (p.pump.len >= p.pump.maxLen || hitWall || hitRock || hitSolidDirt)) {
              p.pump.retracting = true;
            }
          } else {
            p.pump.len -= 11.5 * dt;
            if (p.pump.len <= 0.1) {
              p.pump.active = false;
              p.pump.len = 0;
            }
          }
        }

        // Move Dig Dug player smoothly on grid lanes & dig dirt (slow relaxed pace)
        if (!p.pump.active && (moveX !== 0 || moveY !== 0)) {
          p.dirX = moveX;
          p.dirY = moveY;
          if (moveX !== 0) p.facingX = moveX;

          const aheadCol = Math.max(0, Math.min(COLS - 1, Math.round(p.x + moveX * 0.55)));
          const aheadRow = Math.max(0, Math.min(ROWS - 1, Math.round(p.y + moveY * 0.55)));
          const blockedByRock = hasRestingRockAt(state.rocks, aheadCol, aheadRow);

          if (!blockedByRock) {
            const diggingFresh = isDirt(state.grid, aheadCol, aheadRow);
            p.digging = diggingFresh;
            const spd = diggingFresh ? 3.2 : 4.0;

            if (moveX !== 0) {
              // Snap smoothly toward nearest row center while moving horizontally
              const targetY = Math.round(p.y);
              const dy = targetY - p.y;
              if (Math.abs(dy) < spd * dt) p.y = targetY;
              else p.y += Math.sign(dy) * spd * dt;
              p.x = Math.max(0, Math.min(COLS - 1, p.x + moveX * spd * dt));
            } else {
              // Snap smoothly toward nearest col center while moving vertically
              const targetX = Math.round(p.x);
              const dx = targetX - p.x;
              if (Math.abs(dx) < spd * dt) p.x = targetX;
              else p.x += Math.sign(dx) * spd * dt;
              p.y = Math.max(0, Math.min(ROWS - 1, p.y + moveY * spd * dt));
            }

            p.walkPhase += dt * (diggingFresh ? 12 : 16);

            // Carve dirt at player's current cell!
            const curC = Math.max(0, Math.min(COLS - 1, Math.round(p.x)));
            const curR = Math.max(0, Math.min(ROWS - 1, Math.round(p.y)));
            if (state.grid[curR][curC] === 1) {
              state.grid[curR][curC] = 0;
              spawnBurst(curC, curR, getLayerColor(curR), 3);
            }
          }
        } else {
          p.digging = false;
        }

        // Update Rocks (wobble when undermined -> fall -> crush enemies/player -> crumble!)
        for (let i = 0; i < state.rocks.length; i++) {
          const rk = state.rocks[i];
          if (rk.state === 'gone') continue;

          if (rk.state === 'rest') {
            const c = Math.round(rk.x);
            const r = Math.round(rk.y);
            // Trigger wobble as soon as dirt directly underneath is dug out
            if (r + 1 < ROWS && state.grid[r + 1][c] === 0) {
              rk.state = 'wobble';
              rk.timer = 0.70;
              sound.beep(180, 0.08, 'triangle', 0.05);
            }
          } else if (rk.state === 'wobble') {
            rk.timer -= dt;
            if (rk.timer <= 0) {
              rk.state = 'falling';
              rk.vy = 6.0;
              rk.fallDist = 0;
              // Clear rock's starting tile to black tunnel
              const sc = Math.round(rk.x);
              const sr = Math.round(rk.y);
              if (sr >= 0 && sr < ROWS && sc >= 0 && sc < COLS) state.grid[sr][sc] = 0;
              sound.beep(130, 0.14, 'sawtooth', 0.05);
            }
          } else if (rk.state === 'falling') {
            const stepY = rk.vy * dt;
            rk.y += stepY;
            rk.fallDist += stepY;

            const c = Math.round(rk.x);
            const rNow = Math.min(ROWS - 1, Math.floor(rk.y + 0.35));
            if (rNow >= 0 && rNow < ROWS) {
              state.grid[rNow][c] = 0;
            }

            // Crush any enemies in the rock's path!
            for (let j = 0; j < state.enemies.length; j++) {
              const e = state.enemies[j];
              if (!e.alive) continue;
              if (Math.hypot(e.x - rk.x, e.y - rk.y) < 0.78) {
                e.alive = false;
                rk.crushedCount += 1;
                if (p.pump.latchedEnemyId === e.id) {
                  p.pump.active = false;
                  p.pump.latchedEnemyId = -1;
                }
                spawnBurst(e.x, e.y, ENEMY_CYAN, 14);
                sound.beep(780, 0.12, 'square', 0.07);
              }
            }

            // Crush player if standing right under the falling rock!
            if (p.invulnTimer <= 0 && Math.hypot(p.x - rk.x, p.y - rk.y) < 0.65) {
              respawnPlayer();
            }

            // Stop and crumble when hitting solid dirt below (after falling >= 1 tile) or bottom row
            const nextRow = Math.floor(rk.y + 0.55);
            const hitFloor = rk.y >= ROWS - 1;
            const hitSolidBelow = rk.fallDist >= 1.0 && nextRow < ROWS && state.grid[nextRow][c] === 1;
            if (hitFloor || hitSolidBelow) {
              rk.y = hitFloor ? ROWS - 1 : nextRow - 1;
              rk.state = 'crumble';
              rk.timer = 0.32;
              spawnBurst(rk.x, rk.y, ROCK_COLOR, 10);
              sound.beep(110, 0.12, 'square', 0.055);
            }
          } else if (rk.state === 'crumble') {
            rk.timer -= dt;
            if (rk.timer <= 0) {
              rk.state = 'gone';
            }
          }
        }

        // Update Enemies (Pookas & Fygars)
        const lastEnemyBoost = aliveCount === 1 ? 1.18 : 1.0;
        for (let i = 0; i < state.enemies.length; i++) {
          const e = state.enemies[i];
          if (!e.alive) continue;

          // Inflated enemies are stunned and slowly deflate if unlatched
          if (e.inflate > 0) {
            if (p.pump.active && p.pump.latchedEnemyId === e.id) {
              e.deflateTimer = 1.25;
            } else {
              e.deflateTimer -= dt;
              if (e.deflateTimer <= 0) {
                e.inflate = Math.max(0, e.inflate - 1);
                e.deflateTimer = 1.05;
              }
            }
            continue;
          }

          // Fygar fire breath state machine
          if (e.type === 'fygar' && e.fireState !== 'none') {
            e.fireTimer -= dt;
            if (e.fireState === 'charge') {
              if (e.fireTimer <= 0) {
                e.fireState = 'breath';
                e.fireTimer = 0.60;
                e.fireLen = 0.3;
                sound.beep(220, 0.14, 'sawtooth', 0.05);
              }
            } else if (e.fireState === 'breath') {
              // Extend flame through open tunnel space up to 2.4 tiles
              const maxFire = 2.4;
              const nextLen = Math.min(maxFire, e.fireLen + 9.0 * dt);
              const tipC = Math.round(e.x + e.fireDirX * (nextLen + 0.35));
              const tipR = Math.round(e.y);
              if (tipC >= 0 && tipC < COLS && !isDirt(state.grid, tipC, tipR)) {
                e.fireLen = nextLen;
              }
              // Check if flame hits player
              if (p.invulnTimer <= 0 && Math.abs(p.y - e.y) < 0.55) {
                const relX = (p.x - e.x) * e.fireDirX;
                if (relX > 0.1 && relX <= e.fireLen + 0.55) {
                  respawnPlayer();
                }
              }
              if (e.fireTimer <= 0) {
                e.fireState = 'none';
                e.fireLen = 0;
                e.fireCooldown = 2.6 + Math.random() * 1.4;
              }
            }
            continue;
          }

          e.fireCooldown = Math.max(0, e.fireCooldown - dt);
          e.ghostTimer -= dt;

          // Check if Fygar should start breathing fire at horizontally aligned player
          if (
            e.type === 'fygar' &&
            !e.ghost &&
            e.fireCooldown <= 0 &&
            Math.abs(p.y - e.y) < 0.45 &&
            Math.abs(p.x - e.x) >= 0.8 &&
            Math.abs(p.x - e.x) <= 3.1
          ) {
            const wantDir = p.x >= e.x ? 1 : -1;
            const checkC = Math.round(e.x + wantDir);
            const checkR = Math.round(e.y);
            if (!isDirt(state.grid, checkC, checkR)) {
              e.fireDirX = wantDir;
              e.facingX = wantDir;
              e.fireState = 'charge';
              e.fireTimer = 0.28;
              continue;
            }
          }

          if (e.ghost) {
            // Ghost directly through dirt toward player until reaching an open tunnel tile!
            const gSpd = 1.55 * lastEnemyBoost;
            const dx = p.x - e.x;
            const dy = p.y - e.y;
            const dist = Math.hypot(dx, dy) || 1;
            e.x = Math.max(0, Math.min(COLS - 1, e.x + (dx / dist) * gSpd * dt));
            e.y = Math.max(0, Math.min(ROWS - 1, e.y + (dy / dist) * gSpd * dt));
            if (Math.abs(dx) > 0.05) e.facingX = dx >= 0 ? 1 : -1;
            e.walkPhase += dt * 6;

            // Re-solidify once inside a dug tunnel tile (after leaving original start spot)
            const rc = Math.round(e.x);
            const rr = Math.round(e.y);
            if (e.ghostTimer <= -1.0 && !isDirt(state.grid, rc, rr) && Math.hypot(e.x - rc, e.y - rr) < 0.25) {
              e.x = rc;
              e.y = rr;
              e.ghost = false;
              e.ghostTimer = 5.4 + Math.random() * 2.4;
            }
          } else {
            // Normal tunnel patrol & chase AI (deliberately slow pace)
            const spd = (e.type === 'fygar' ? 1.95 : 2.10) * lastEnemyBoost;
            const cx = Math.round(e.x);
            const cy = Math.round(e.y);
            const nearCenter = Math.hypot(e.x - cx, e.y - cy) < spd * dt * 1.15 + 0.03;

            const canStep = (dx, dy) => {
              const nc = cx + dx;
              const nr = cy + dy;
              if (nc < 0 || nc >= COLS || nr < 0 || nr >= ROWS) return false;
              if (state.grid[nr][nc] !== 0) return false;
              if (hasRestingRockAt(state.rocks, nc, nr)) return false;
              return true;
            };

            if (nearCenter) {
              const dirs = [
                [1, 0],
                [-1, 0],
                [0, 1],
                [0, -1]
              ].filter(([dx, dy]) => canStep(dx, dy));

              if (dirs.length === 0) {
                e.ghost = true;
                e.ghostTimer = 0;
              } else {
                // Prefer non-reversing direction when options exist
                const nonRev = dirs.filter(([dx, dy]) => !(dx === -e.dirX && dy === -e.dirY));
                const pool = nonRev.length > 0 ? nonRev : dirs;

                // Pick direction that moves closest to player (with slight arcade variety)
                let bestDir = pool[0];
                let bestScore = Infinity;
                for (let d = 0; d < pool.length; d++) {
                  const [dx, dy] = pool[d];
                  const distToP = Math.hypot(cx + dx - p.x, cy + dy - p.y);
                  if (distToP < bestScore) {
                    bestScore = distToP;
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

            // Advance along current tunnel direction
            const nextX = e.x + e.dirX * spd * dt;
            const nextY = e.y + e.dirY * spd * dt;
            const aheadC = Math.round(nextX + e.dirX * 0.42);
            const aheadR = Math.round(nextY + e.dirY * 0.42);
            if (
              aheadC >= 0 &&
              aheadC < COLS &&
              aheadR >= 0 &&
              aheadR < ROWS &&
              state.grid[aheadR][aheadC] === 0 &&
              !hasRestingRockAt(state.rocks, aheadC, aheadR)
            ) {
              e.x = nextX;
              e.y = nextY;
            } else {
              e.x = cx;
              e.y = cy;
              e.dirX = -e.dirX;
              e.dirY = -e.dirY;
            }

            if (e.dirX !== 0) e.facingX = e.dirX;
            e.walkPhase += dt * 10;

            // Periodically enter ghost mode to phase through dirt toward Dig Dug!
            if (e.ghostTimer <= 0) {
              e.ghost = true;
              e.ghostTimer = 0;
            }
          }

          // Enemy touching player (harmless while inflated!)
          if (e.inflate === 0 && p.invulnTimer <= 0 && Math.hypot(e.x - p.x, e.y - p.y) < 0.62) {
            respawnPlayer();
          }
        }
      }

      function render() {
        const { ctx } = surface;
        const { width, height } = surface.getSize();
        drawDigDugScene(ctx, width, height, state, 1);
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
          if (window.digDugState === state) {
            window.digDugState = null;
          }
          surface.destroy();
        }
      };
    }
  };
})();
