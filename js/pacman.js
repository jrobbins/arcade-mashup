(() => {
  'use strict';

  const {
    COLORS,
    DEFAULT_SLIDE_DURATION_SEC,
    DEFAULT_TRANSITION_DURATION_SEC,
    keys,
    codeDown,
    sound,
    createHiDPICanvas,
    drawPolygon
  } = window.ArcadeMashup;

  const MAZE_TEMPLATE = [
    '#####################',
    '#O.................O#',
    '#.##.###.#.#.###.##.#',
    '#.##.#.........#.##.#',
    '#......###G###......#',
    '####.#.#     #.#.####',
    '    ...#######...    ',
    '####.#.........#.####',
    '#O...#.###.###.#...O#',
    '#.##.#.... ....#.##.#',
    '#....###.#.#.###....#',
    '#...................#',
    '#####################'
  ];

  const ROWS = MAZE_TEMPLATE.length;
  const COLS = MAZE_TEMPLATE[0].length;

  const DIRS = {
    left: { dx: -1, dy: 0, angle: Math.PI },
    right: { dx: 1, dy: 0, angle: 0 },
    up: { dx: 0, dy: -1, angle: -Math.PI / 2 },
    down: { dx: 0, dy: 1, angle: Math.PI / 2 }
  };
  const DIR_NAMES = ['left', 'right', 'up', 'down'];
  const OPPOSITE = { left: 'right', right: 'left', up: 'down', down: 'up' };

  function createPellets() {
    const pellets = [];
    for (let r = 0; r < ROWS; r++) {
      const row = [];
      for (let c = 0; c < COLS; c++) {
        const ch = MAZE_TEMPLATE[r][c];
        if (ch === '.') row.push(1);
        else if (ch === 'O') row.push(2);
        else row.push(0);
      }
      pellets.push(row);
    }
    return pellets;
  }

  function createGhosts() {
    return [
      {
        name: 'red',
        color: COLORS.ghostRed,
        x: 8.5,
        y: 5.5,
        dir: 'right',
        mode: 'house', // 'house' | 'exiting' | 'roam' | 'eaten'
        releaseTimer: 0.4,
        skirtPhase: 0,
        needsTurn: false,
        scatterTarget: { x: 19.5, y: 1.5 }
      },
      {
        name: 'orange',
        color: COLORS.ghostOrange,
        x: 10.5,
        y: 5.5,
        dir: 'up',
        mode: 'house',
        releaseTimer: 2.2,
        skirtPhase: 2.1,
        needsTurn: false,
        scatterTarget: { x: 1.5, y: 1.5 }
      },
      {
        name: 'purple',
        color: COLORS.ghostPurple,
        x: 12.5,
        y: 5.5,
        dir: 'left',
        mode: 'house',
        releaseTimer: 4.2,
        skirtPhase: 4.2,
        needsTurn: false,
        scatterTarget: { x: 1.5, y: 11.5 }
      }
    ];
  }

  function createInitialPacmanState() {
    return {
      pellets: createPellets(),
      pacman: {
        x: 10.5,
        y: 9.5,
        dir: 'right',
        nextDir: 'right',
        moving: true,
        mouthPhase: 0.8,
        invulnTimer: 0.6
      },
      ghosts: createGhosts(),
      frightTimer: 0,
      modeClock: 0,
      resetFlashTimer: 0
    };
  }

  const LOWEST_DOT_ROW = ROWS - 2; // Row 11: '#...................#' (19 dots)

  function countLowestRowDots(pellets) {
    let count = 0;
    const row = pellets[LOWEST_DOT_ROW];
    if (!row) return 0;
    for (let c = 0; c < COLS; c++) {
      if (row[c] > 0) count++;
    }
    return count;
  }

  function getMazeLayout(width, height) {
    const cell = Math.floor(Math.min((width * 0.96) / COLS, (height * 0.96) / ROWS));
    const mazeW = cell * COLS;
    const mazeH = cell * ROWS;
    const offsetX = Math.floor((width - mazeW) / 2);
    const offsetY = Math.floor((height - mazeH) / 2);
    return { cell, mazeW, mazeH, offsetX, offsetY };
  }

  function findNearestCorridorTile(nx, ny, width, height, minDistFrom = null) {
    const { cell, offsetX, offsetY } = getMazeLayout(width, height);
    const px = nx * width;
    const py = ny * height;
    let bestC = 10;
    let bestR = 9;
    let bestDist = Infinity;
    for (let r = 1; r < ROWS - 1; r++) {
      for (let c = 1; c < COLS - 1; c++) {
        if (isWall(c, r, false) || isInsideHouse(c, r)) continue;
        if (minDistFrom && Math.hypot(c + 0.5 - minDistFrom.x, r + 0.5 - minDistFrom.y) < minDistFrom.minDist) {
          continue;
        }
        const tx = offsetX + (c + 0.5) * cell;
        const ty = offsetY + (r + 0.5) * cell;
        const d = Math.hypot(tx - px, ty - py);
        if (d < bestDist) {
          bestDist = d;
          bestC = c;
          bestR = r;
        }
      }
    }
    return { x: bestC + 0.5, y: bestR + 0.5 };
  }

  function isWall(c, r, allowGate = false) {
    if (r < 0 || r >= ROWS) return true;
    const wc = ((c % COLS) + COLS) % COLS;
    const ch = MAZE_TEMPLATE[r][wc];
    if (ch === '#') return true;
    if (ch === 'G' && !allowGate) return true;
    return false;
  }

  function isInsideHouse(c, r) {
    return r === 5 && c >= 8 && c <= 12;
  }

  function drawPacmanPolygon(ctx, cx, cy, r, facingAngle, mouthOpenRad) {
    const segments = 24;
    const startA = facingAngle + mouthOpenRad;
    const endA = facingAngle + Math.PI * 2 - mouthOpenRad;
    const pts = [[cx, cy]];
    for (let i = 0; i <= segments; i++) {
      const a = startA + ((endA - startA) * i) / segments;
      pts.push([cx + Math.cos(a) * r, cy + Math.sin(a) * r]);
    }
    drawPolygon(ctx, pts, COLORS.playerLime, COLORS.strokeDark, 1);
  }

  function drawGhostPolygon(ctx, cx, cy, r, color, dirName, skirtPhase, isFrightened, isFlashing, isEaten) {
    if (!isEaten) {
      const pts = [];
      // Domed head polygon
      const domeSegs = 12;
      for (let i = 0; i <= domeSegs; i++) {
        const a = Math.PI + (Math.PI * i) / domeSegs;
        pts.push([cx + Math.cos(a) * r, cy - r * 0.1 + Math.sin(a) * r * 0.9]);
      }
      // Animated wavy 3-leg skirt along bottom
      const skirtSegs = 10;
      for (let i = 0; i <= skirtSegs; i++) {
        const t = i / skirtSegs;
        const bx = cx + r - t * r * 2;
        const wave = Math.sin(t * Math.PI * 3 + skirtPhase) * r * 0.2;
        pts.push([bx, cy + r * 0.78 + wave]);
      }
      const fill = isFrightened ? (isFlashing ? COLORS.blue4 : COLORS.blue1) : color;
      drawPolygon(ctx, pts, fill, COLORS.strokeDark, 1);
    }

    // Eyes (looking in movement direction)
    const d = DIRS[dirName] || DIRS.left;
    const eyeOffX = r * 0.34;
    const eyeY = cy - r * 0.24;
    const eyeR = r * 0.24;
    const pupilR = r * 0.12;
    const lookX = d.dx * r * 0.09;
    const lookY = d.dy * r * 0.09;

    for (const side of [-1, 1]) {
      const ex = cx + side * eyeOffX;
      ctx.beginPath();
      ctx.arc(ex, eyeY, eyeR, 0, Math.PI * 2);
      ctx.fillStyle = COLORS.white;
      ctx.fill();

      ctx.beginPath();
      ctx.arc(ex + lookX, eyeY + lookY, pupilR, 0, Math.PI * 2);
      ctx.fillStyle = '#000000';
      ctx.fill();
    }

    // Frightened wavy mouth
    if (isFrightened && !isEaten) {
      ctx.save();
      ctx.strokeStyle = isFlashing ? COLORS.bgSidebar : COLORS.white;
      ctx.lineWidth = Math.max(1.5, r * 0.1);
      ctx.beginPath();
      for (let i = 0; i <= 4; i++) {
        const mx = cx - r * 0.45 + (r * 0.9 * i) / 4;
        const my = cy + r * 0.26 + (i % 2 === 0 ? -r * 0.07 : r * 0.07);
        if (i === 0) ctx.moveTo(mx, my);
        else ctx.lineTo(mx, my);
      }
      ctx.stroke();
      ctx.restore();
    }
  }

  window.ArcadeMashup.slides.pacman = {
    id: 'pacman',
    title: 'Pac-Man',
    duration: DEFAULT_SLIDE_DURATION_SEC,
    transition: 'slide-from-right',
    transitionDuration: DEFAULT_TRANSITION_DURATION_SEC,
    stateVarName: 'pacmanState',
    MAZE_TEMPLATE,
    ROWS,
    COLS,
    DIRS,
    LOWEST_DOT_ROW,
    getMazeLayout,
    findNearestCorridorTile,
    drawPacmanPolygon,
    drawGhostPolygon,
    createPellets,
    createGhosts,

    mount(mainEl, handoff) {
      if (!window.pacmanState) {
        window.pacmanState = createInitialPacmanState();
      }
      const state = window.pacmanState;

      if (handoff || countLowestRowDots(state.pellets) === 0) {
        const fresh = createInitialPacmanState();
        if (handoff) {
          if (typeof handoff.pacmanX === 'number' && typeof handoff.pacmanY === 'number') {
            fresh.pacman.x = handoff.pacmanX;
            fresh.pacman.y = handoff.pacmanY;
          }
          if (handoff.pacmanDir && DIRS[handoff.pacmanDir]) {
            fresh.pacman.dir = handoff.pacmanDir;
            fresh.pacman.nextDir = handoff.pacmanDir;
          }
          fresh.pacman.invulnTimer = 1.0;
          if (Array.isArray(handoff.ghosts) && handoff.ghosts.length === 3) {
            for (let i = 0; i < 3; i++) {
              fresh.ghosts[i].x = handoff.ghosts[i].x;
              fresh.ghosts[i].y = handoff.ghosts[i].y;
              fresh.ghosts[i].mode = 'roam';
              fresh.ghosts[i].needsTurn = true;
              fresh.ghosts[i].releaseTimer = 0;
            }
          }
        }
        Object.assign(state, fresh);
      }

      const initialLowestDots = Math.max(1, countLowestRowDots(state.pellets));
      const surface = createHiDPICanvas(mainEl);

      function updatePacman(dt) {
        const p = state.pacman;
        p.invulnTimer = Math.max(0, p.invulnTimer - dt);

        // Read directional input (Arrow keys or ASWD)
        if (keys.ArrowLeft || codeDown.KeyA) p.nextDir = 'left';
        else if (keys.ArrowRight || codeDown.KeyD) p.nextDir = 'right';
        else if (keys.ArrowUp || codeDown.KeyW) p.nextDir = 'up';
        else if (keys.ArrowDown || codeDown.KeyS) p.nextDir = 'down';

        // Allow immediate 180-degree reversal
        if (p.nextDir === OPPOSITE[p.dir]) {
          p.dir = p.nextDir;
        }

        const speed = 5.4;
        let remaining = speed * dt;
        let moved = false;

        while (remaining > 0.0001) {
          const col = Math.floor(p.x);
          const row = Math.floor(p.y);
          const cx = col + 0.5;
          const cy = row + 0.5;
          const d = DIRS[p.dir];
          const nd = DIRS[p.nextDir];

          // Check turning when near center of a tile
          const distToCenter = Math.hypot(p.x - cx, p.y - cy);
          if (distToCenter <= 0.14) {
            if (p.nextDir !== p.dir && !isWall(col + nd.dx, row + nd.dy, false)) {
              p.x = cx;
              p.y = cy;
              p.dir = p.nextDir;
            }
          }

          const curD = DIRS[p.dir];
          const nextCol = col + curD.dx;
          const nextRow = row + curD.dy;
          const blocked = isWall(nextCol, nextRow, false);

          if (blocked) {
            const toCenter = (cx - p.x) * curD.dx + (cy - p.y) * curD.dy;
            if (toCenter > 0.001) {
              const step = Math.min(remaining, toCenter);
              p.x += curD.dx * step;
              p.y += curD.dy * step;
              remaining -= step;
              moved = true;
            } else {
              p.x = cx;
              p.y = cy;
              break;
            }
          } else {
            // Move up to next tile center or full remaining distance
            const toCenter = (cx - p.x) * curD.dx + (cy - p.y) * curD.dy;
            const step = toCenter > 0.001 ? Math.min(remaining, toCenter) : Math.min(remaining, 0.25);
            p.x += curD.dx * step;
            p.y += curD.dy * step;
            remaining -= step;
            moved = true;

            // Keep centered on perpendicular axis
            if (curD.dx !== 0) p.y = cy;
            if (curD.dy !== 0) p.x = cx;

            // Wrap around side tunnel
            if (p.x < 0) p.x += COLS;
            if (p.x >= COLS) p.x -= COLS;
          }
        }

        p.moving = moved;
        if (moved) {
          p.mouthPhase += dt * 16;
        }

        // Eat pellets at current tile
        const pc = ((Math.floor(p.x) % COLS) + COLS) % COLS;
        const pr = Math.floor(p.y);
        if (pr >= 0 && pr < ROWS) {
          const item = state.pellets[pr][pc];
          if (item === 1) {
            state.pellets[pr][pc] = 0;
            sound.beep(420 + ((pc + pr) % 2) * 80, 0.03, 'triangle', 0.025);
          } else if (item === 2) {
            state.pellets[pr][pc] = 0;
            state.frightTimer = 7.0;
            for (let i = 0; i < state.ghosts.length; i++) {
              const g = state.ghosts[i];
              if (g.mode === 'roam') {
                g.dir = OPPOSITE[g.dir];
              }
            }
            sound.beep(680, 0.14, 'square', 0.05);
          }
        }

        // Check if all pellets cleared -> seamlessly refill board
        let anyLeft = false;
        for (let r = 0; r < ROWS && !anyLeft; r++) {
          for (let c = 0; c < COLS; c++) {
            if (state.pellets[r][c] > 0) {
              anyLeft = true;
              break;
            }
          }
        }
        if (!anyLeft) {
          state.pellets = createPellets();
          state.resetFlashTimer = 0.25;
          sound.beep(780, 0.15, 'triangle', 0.055);
        }
      }

      function chooseGhostDir(g, col, row) {
        const allowGate = g.mode === 'exiting' || g.mode === 'eaten';
        const candidates = [];
        for (let i = 0; i < DIR_NAMES.length; i++) {
          const dn = DIR_NAMES[i];
          if (dn === OPPOSITE[g.dir]) continue;
          const d = DIRS[dn];
          const nc = col + d.dx;
          const nr = row + d.dy;
          if (!isWall(nc, nr, allowGate)) {
            if (g.mode === 'roam' && isInsideHouse(nc, nr)) continue;
            candidates.push(dn);
          }
        }
        if (candidates.length === 0) {
          return OPPOSITE[g.dir];
        }
        if (candidates.length === 1) {
          return candidates[0];
        }

        // Classic alternating scatter (5s) / chase (15s) cycle
        const isScatter = (state.modeClock % 20) < 5;

        // Pick target tile based on ghost mode & personality
        let tx = state.pacman.x;
        let ty = state.pacman.y;

        if (g.mode === 'eaten') {
          tx = 10.5;
          ty = 5.5;
        } else if (state.frightTimer > 0) {
          // Flee randomly at intersections when frightened
          return candidates[Math.floor(Math.random() * candidates.length)];
        } else if (isScatter && g.scatterTarget) {
          tx = g.scatterTarget.x;
          ty = g.scatterTarget.y;
        } else if (g.name === 'orange') {
          // Ambush: target 4 tiles ahead of Pac-Man
          const pd = DIRS[state.pacman.dir];
          tx = state.pacman.x + pd.dx * 4;
          ty = state.pacman.y + pd.dy * 4;
        } else if (g.name === 'purple') {
          // Patrol/shy: chase when far, retreat to scatter corner when close
          const distToPac = Math.hypot(col + 0.5 - state.pacman.x, row + 0.5 - state.pacman.y);
          if (distToPac < 5 && g.scatterTarget) {
            tx = g.scatterTarget.x;
            ty = g.scatterTarget.y;
          }
        }

        let bestDir = candidates[0];
        let bestDist = Infinity;
        for (let i = 0; i < candidates.length; i++) {
          const dn = candidates[i];
          const d = DIRS[dn];
          const dist = Math.hypot(col + d.dx + 0.5 - tx, row + d.dy + 0.5 - ty);
          if (dist < bestDist) {
            bestDist = dist;
            bestDir = dn;
          }
        }
        return bestDir;
      }

      function updateGhosts(dt) {
        for (let i = 0; i < state.ghosts.length; i++) {
          const g = state.ghosts[i];
          g.skirtPhase += dt * 10;

          if (g.mode === 'house') {
            g.releaseTimer -= dt;
            // Gentle bob inside house
            g.y = 5.5 + Math.sin(g.skirtPhase * 0.6) * 0.12;
            if (g.releaseTimer <= 0) {
              g.mode = 'exiting';
              g.y = 5.5;
            }
            continue;
          }

          if (g.mode === 'exiting') {
            const exitSpeed = 3.2 * dt;
            if (Math.abs(g.x - 10.5) > 0.06) {
              g.x += Math.sign(10.5 - g.x) * Math.min(exitSpeed, Math.abs(10.5 - g.x));
              g.dir = g.x < 10.5 ? 'right' : 'left';
            } else {
              g.x = 10.5;
              g.y -= exitSpeed;
              g.dir = 'up';
              if (g.y <= 3.5) {
                g.y = 3.5;
                g.mode = 'roam';
                g.dir = g.name === 'orange' ? 'right' : 'left';
                g.needsTurn = true;
              }
            }
            continue;
          }

          const baseSpeed = g.mode === 'eaten' ? 7.6 : state.frightTimer > 0 ? 3.1 : 4.2;
          let remaining = baseSpeed * dt;
          let safety = 0;

          while (remaining > 0.0001 && safety++ < 8) {
            const col = ((Math.floor(g.x) % COLS) + COLS) % COLS;
            const row = Math.floor(g.y);
            const cx = col + 0.5;
            const cy = row + 0.5;

            if (g.mode === 'eaten' && Math.hypot(g.x - 10.5, g.y - 5.5) < 0.35) {
              g.x = 10.5;
              g.y = 5.5;
              g.mode = 'exiting';
              g.needsTurn = false;
              break;
            }

            if (g.needsTurn && Math.hypot(g.x - cx, g.y - cy) <= 0.02) {
              g.x = cx;
              g.y = cy;
              g.dir = chooseGhostDir(g, col, row);
              g.needsTurn = false;
            }

            const d = DIRS[g.dir];
            const distToCurCenter = (cx - g.x) * d.dx + (cy - g.y) * d.dy;

            if (distToCurCenter > 0.0001) {
              // Approaching current tile center
              const step = Math.min(remaining, distToCurCenter);
              g.x += d.dx * step;
              g.y += d.dy * step;
              remaining -= step;
              if (Math.abs(distToCurCenter - step) <= 0.0001) {
                g.x = cx;
                g.y = cy;
                g.needsTurn = true;
              }
            } else {
              // At or past current tile center: check next tile isn't blocked
              const allowGate = g.mode === 'eaten';
              if (isWall(col + d.dx, row + d.dy, allowGate)) {
                g.x = cx;
                g.y = cy;
                g.dir = chooseGhostDir(g, col, row);
                g.needsTurn = false;
                continue;
              }
              // Move smoothly toward the next tile's center (never snapping backward)
              const distToNextCenter = 1.0 + distToCurCenter;
              const step = Math.min(remaining, Math.max(0.01, distToNextCenter));
              g.x += d.dx * step;
              g.y += d.dy * step;
              remaining -= step;
              if (d.dx !== 0) g.y = cy;
              if (d.dy !== 0) g.x = cx;
            }

            if (g.x < 0) g.x += COLS;
            if (g.x >= COLS) g.x -= COLS;
          }

          // Check collision with Pac-Man
          const dist = Math.hypot(g.x - state.pacman.x, g.y - state.pacman.y);
          if (dist < 0.62 && g.mode === 'roam') {
            if (state.frightTimer > 0) {
              g.mode = 'eaten';
              g.needsTurn = true;
              sound.beep(840, 0.12, 'triangle', 0.055);
            } else if (state.pacman.invulnTimer <= 0) {
              // Seamless infinite-life respawn of Pac-Man (no lives display, no score)
              state.pacman.x = 10.5;
              state.pacman.y = 9.5;
              state.pacman.dir = 'right';
              state.pacman.nextDir = 'right';
              state.pacman.invulnTimer = 1.4;
              sound.beep(180, 0.22, 'sawtooth', 0.05);
            }
          }
        }
      }

      function update(dt) {
        state.modeClock = (state.modeClock || 0) + dt;
        state.frightTimer = Math.max(0, state.frightTimer - dt);
        state.resetFlashTimer = Math.max(0, state.resetFlashTimer - dt);
        updatePacman(dt);
        updateGhosts(dt);
      }

      function renderWalls(ctx, offsetX, offsetY, cell) {
        const wallColor = COLORS.wallGreen;
        const barThickness = Math.max(6, cell * 0.34);

        // First draw solid 2x2 rounded corner blocks (cols 2-3 & 17-18, rows 2-3) matching Slide 8
        const blockCoords = [[2, 2], [17, 2]];
        const blockSet = new Set();
        for (const [bc, br] of blockCoords) {
          for (let dr = 0; dr < 2; dr++) {
            for (let dc = 0; dc < 2; dc++) {
              blockSet.add(`${bc + dc},${br + dr}`);
            }
          }
          const rx = offsetX + bc * cell + cell * 0.12;
          const ry = offsetY + br * cell + cell * 0.12;
          const rw = cell * 2 - cell * 0.24;
          const rh = cell * 2 - cell * 0.24;
          const rad = cell * 0.32;
          ctx.beginPath();
          ctx.moveTo(rx + rad, ry);
          ctx.lineTo(rx + rw - rad, ry);
          ctx.quadraticCurveTo(rx + rw, ry, rx + rw, ry + rad);
          ctx.lineTo(rx + rw, ry + rh - rad);
          ctx.quadraticCurveTo(rx + rw, ry + rh, rx + rw - rad, ry + rh);
          ctx.lineTo(rx + rad, ry + rh);
          ctx.quadraticCurveTo(rx, ry + rh, rx, ry + rh - rad);
          ctx.lineTo(rx, ry + rad);
          ctx.quadraticCurveTo(rx, ry, rx + rad, ry);
          ctx.closePath();
          ctx.fillStyle = wallColor;
          ctx.fill();
        }

        // Draw rounded pill-bar segments for all other walls matching Slide 8's smooth #B6D7A8 walls
        ctx.save();
        ctx.strokeStyle = wallColor;
        ctx.lineWidth = barThickness;
        ctx.lineCap = 'round';
        ctx.lineJoin = 'round';

        for (let r = 0; r < ROWS; r++) {
          for (let c = 0; c < COLS; c++) {
            if (MAZE_TEMPLATE[r][c] !== '#' || blockSet.has(`${c},${r}`)) continue;
            const cx = offsetX + (c + 0.5) * cell;
            const cy = offsetY + (r + 0.5) * cell;
            let connected = false;

            if (c + 1 < COLS && MAZE_TEMPLATE[r][c + 1] === '#' && !blockSet.has(`${c + 1},${r}`)) {
              ctx.beginPath();
              ctx.moveTo(cx, cy);
              ctx.lineTo(cx + cell, cy);
              ctx.stroke();
              connected = true;
            }
            if (r + 1 < ROWS && MAZE_TEMPLATE[r + 1][c] === '#' && !blockSet.has(`${c},${r + 1}`)) {
              ctx.beginPath();
              ctx.moveTo(cx, cy);
              ctx.lineTo(cx, cy + cell);
              ctx.stroke();
              connected = true;
            }
            if (!connected) {
              const hasLeft = c > 0 && MAZE_TEMPLATE[r][c - 1] === '#' && !blockSet.has(`${c - 1},${r}`);
              const hasUp = r > 0 && MAZE_TEMPLATE[r - 1][c] === '#' && !blockSet.has(`${c},${r - 1}`);
              if (!hasLeft && !hasUp) {
                ctx.beginPath();
                ctx.arc(cx, cy, barThickness / 2, 0, Math.PI * 2);
                ctx.fillStyle = wallColor;
                ctx.fill();
              }
            }
          }
        }
        ctx.restore();
      }

      function render() {
        const { ctx } = surface;
        const { width, height } = surface.getSize();

        ctx.fillStyle = COLORS.bgMain;
        ctx.fillRect(0, 0, width, height);

        const cell = Math.floor(Math.min((width * 0.96) / COLS, (height * 0.96) / ROWS));
        const mazeW = cell * COLS;
        const mazeH = cell * ROWS;
        const offsetX = Math.floor((width - mazeW) / 2);
        const offsetY = Math.floor((height - mazeH) / 2);

        renderWalls(ctx, offsetX, offsetY, cell);

        // White dots & Blue power pellets (#A4C2F4 matching Slide 8)
        const dotR = Math.max(3, cell * 0.16);
        const powerR = Math.max(6, cell * 0.34);
        const pulse = 0.88 + 0.14 * Math.sin(performance.now ? performance.now() / 160 : 0);

        for (let r = 0; r < ROWS; r++) {
          for (let c = 0; c < COLS; c++) {
            const item = state.pellets[r][c];
            if (item === 0) continue;
            const cx = offsetX + (c + 0.5) * cell;
            const cy = offsetY + (r + 0.5) * cell;
            ctx.beginPath();
            if (item === 1) {
              ctx.arc(cx, cy, dotR, 0, Math.PI * 2);
              ctx.fillStyle = COLORS.white;
            } else {
              ctx.arc(cx, cy, powerR * pulse, 0, Math.PI * 2);
              ctx.fillStyle = COLORS.blue3;
            }
            ctx.fill();
          }
        }

        // Ghosts (#E06666, #E69138, #A64D79)
        const ghostR = cell * 0.44;
        const isFrightened = state.frightTimer > 0;
        const isFlashing = state.frightTimer > 0 && state.frightTimer < 2.2 && Math.floor(state.frightTimer * 8) % 2 === 0;
        for (let i = 0; i < state.ghosts.length; i++) {
          const g = state.ghosts[i];
          const gx = offsetX + g.x * cell;
          const gy = offsetY + g.y * cell;
          drawGhostPolygon(
            ctx,
            gx,
            gy,
            ghostR,
            g.color,
            g.dir,
            g.skirtPhase,
            isFrightened && g.mode === 'roam',
            isFlashing,
            g.mode === 'eaten'
          );
        }

        // Yellow Pac-Man polygon with animated chomping mouth (#EEFF41)
        const p = state.pacman;
        const blinkOff = p.invulnTimer > 0 && Math.floor(p.invulnTimer * 16) % 2 === 0;
        if (!blinkOff) {
          const px = offsetX + p.x * cell;
          const py = offsetY + p.y * cell;
          const mouthOpen = 0.05 + Math.abs(Math.sin(p.mouthPhase)) * 0.30 * Math.PI;
          drawPacmanPolygon(ctx, px, py, cell * 0.44, DIRS[p.dir].angle, mouthOpen);
        }

        if (state.resetFlashTimer > 0) {
          ctx.save();
          ctx.fillStyle = `rgba(255, 255, 255, ${(state.resetFlashTimer * 0.8).toFixed(3)})`;
          ctx.fillRect(offsetX, offsetY, mazeW, mazeH);
          ctx.restore();
        }
      }

      return {
        update,
        getProgress() {
          const rem = countLowestRowDots(state.pellets);
          const completed = rem === 0;
          return {
            progress: completed ? 1 : Math.max(0, Math.min(1, (initialLowestDots - rem) / initialLowestDots)),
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
