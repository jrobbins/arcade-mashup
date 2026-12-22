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

  // Same symmetric green Pac-Man maze matching Slide 44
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

  const GHOST_TEMPLATES = [
    { name: 'red', color: COLORS.ghostRed, scatterTarget: { x: 19.5, y: 1.5 } },
    { name: 'orange', color: COLORS.ghostOrange, scatterTarget: { x: 1.5, y: 1.5 } },
    { name: 'purple', color: COLORS.ghostPurple, scatterTarget: { x: 1.5, y: 11.5 } }
  ];

  const GROWTH_PER_DOT = 0.48; // Tiles of snake length added per dot eaten
  const SEGMENT_SPACING = 0.42; // Visual overlap spacing matching Slide 44
  const FRIGHT_DURATION_SEC = 7.5;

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

  function countDots(pellets) {
    let count = 0;
    for (let r = 0; r < ROWS; r++) {
      for (let c = 0; c < COLS; c++) {
        if (pellets[r][c] === 1) count++;
      }
    }
    return count;
  }

  function createInitialState() {
    const pellets = createPellets();
    return {
      pellets,
      initialDots: countDots(pellets),
      pacman: {
        x: 10.5,
        y: 9.5,
        dir: 'right',
        nextDir: 'right',
        moving: true,
        mouthPhase: 0.8,
        invulnTimer: 0.75,
        tailLength: 0,
        targetTailLength: 0,
        trail: [{ x: 10.5, y: 9.5, angle: 0, dist: 0 }]
      },
      ghosts: [], // No ghosts initially
      modeClock: 0,
      bursts: [],
      resetFlashTimer: 0,
      playerConsumed: false,
      allDotsConsumed: false,
      finishTimer: 0
    };
  }

  function toroidalDeltaX(x1, x2) {
    let dx = x1 - x2;
    if (dx > COLS * 0.5) dx -= COLS;
    if (dx < -COLS * 0.5) dx += COLS;
    return dx;
  }

  function toroidalDist(x1, y1, x2, y2) {
    return Math.hypot(toroidalDeltaX(x1, x2), y1 - y2);
  }

  function sampleTrailPoints(trail, tailLength, spacing) {
    const pts = [];
    if (!trail.length || tailLength <= 0.05) return pts;
    const headDist = trail[0].dist;
    let targetOffset = spacing;
    let idx = 0;
    while (targetOffset <= tailLength + 0.001 && idx < trail.length - 1) {
      const targetDist = headDist - targetOffset;
      while (idx < trail.length - 2 && trail[idx + 1].dist > targetDist) {
        idx++;
      }
      const a = trail[idx];
      const b = trail[idx + 1];
      const span = a.dist - b.dist;
      const frac = span > 0.0001 ? Math.max(0, Math.min(1, (a.dist - targetDist) / span)) : 0;
      const dx = toroidalDeltaX(b.x, a.x);
      let sx = a.x + dx * frac;
      if (sx < 0) sx += COLS;
      if (sx >= COLS) sx -= COLS;
      const sy = a.y + (b.y - a.y) * frac;
      pts.push({ x: sx, y: sy, angle: a.angle, offset: targetOffset });
      targetOffset += spacing;
    }
    return pts;
  }

  function drawPacmanPolygon(ctx, cx, cy, r, facingAngle, mouthOpenRad) {
    const segments = 22;
    const startA = facingAngle + mouthOpenRad;
    const endA = facingAngle + Math.PI * 2 - mouthOpenRad;
    const pts = [[cx, cy]];
    for (let i = 0; i <= segments; i++) {
      const a = startA + ((endA - startA) * i) / segments;
      pts.push([cx + Math.cos(a) * r, cy + Math.sin(a) * r]);
    }
    drawPolygon(ctx, pts, COLORS.playerLime, COLORS.strokeDark, 1);
  }

  function drawSnakeSegment(ctx, cx, cy, r, facingAngle) {
    // Matching Slide 44's overlapping yellow pie/circle segments along the snake tail
    const segments = 18;
    const mouthGap = 0.22;
    const startA = facingAngle + mouthGap;
    const endA = facingAngle + Math.PI * 2 - mouthGap;
    const pts = [[cx, cy]];
    for (let i = 0; i <= segments; i++) {
      const a = startA + ((endA - startA) * i) / segments;
      pts.push([cx + Math.cos(a) * r, cy + Math.sin(a) * r]);
    }
    drawPolygon(ctx, pts, COLORS.playerLime, COLORS.strokeDark, 1);
  }

  function drawGhostPolygon(ctx, cx, cy, r, color, dirName, skirtPhase, isFrightened, isFlashing) {
    const pts = [];
    const domeSegs = 12;
    for (let i = 0; i <= domeSegs; i++) {
      const a = Math.PI + (Math.PI * i) / domeSegs;
      pts.push([cx + Math.cos(a) * r, cy - r * 0.1 + Math.sin(a) * r * 0.9]);
    }
    const skirtSegs = 10;
    for (let i = 0; i <= skirtSegs; i++) {
      const t = i / skirtSegs;
      const bx = cx + r - t * r * 2;
      const wave = Math.sin(t * Math.PI * 3 + skirtPhase) * r * 0.2;
      pts.push([bx, cy + r * 0.78 + wave]);
    }
    const fill = isFrightened ? (isFlashing ? COLORS.blue4 : COLORS.blue1) : color;
    drawPolygon(ctx, pts, fill, COLORS.strokeDark, 1);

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

    if (isFrightened) {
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

  function renderWalls(ctx, offsetX, offsetY, cell) {
    const wallColor = COLORS.wallGreen;
    const barThickness = Math.max(6, cell * 0.34);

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

  function findOpenDir(c, r, preferOppositeOf) {
    const valid = [];
    for (let i = 0; i < DIR_NAMES.length; i++) {
      const dn = DIR_NAMES[i];
      const d = DIRS[dn];
      if (!isWall(c + d.dx, r + d.dy, false) && !isInsideHouse(c + d.dx, r + d.dy)) {
        valid.push(dn);
      }
    }
    if (valid.length === 0) return 'left';
    if (preferOppositeOf && valid.includes(OPPOSITE[preferOppositeOf])) {
      return OPPOSITE[preferOppositeOf];
    }
    return valid[Math.floor(Math.random() * valid.length)];
  }

  window.ArcadeMashup.slides.pacmanSnake = {
    id: 'pacman-snake',
    title: 'Pac-Man Snake',
    duration: DEFAULT_SLIDE_DURATION_SEC,
    transition: 'slide-from-right',
    transitionDuration: DEFAULT_TRANSITION_DURATION_SEC,
    stateVarName: 'pacmanSnakeState',

    mount(mainEl) {
      if (!window.pacmanSnakeState) {
        window.pacmanSnakeState = createInitialState();
      }
      const state = window.pacmanSnakeState;
      if (state.playerConsumed || state.allDotsConsumed || countDots(state.pellets) === 0) {
        Object.assign(state, createInitialState());
      }
      const surface = createHiDPICanvas(mainEl);

      function spawnBurst(x, y, color, count = 8) {
        for (let i = 0; i < count; i++) {
          const a = (Math.PI * 2 * i) / count + Math.random() * 0.35;
          const spd = 1.8 + Math.random() * 2.5;
          state.bursts.push({
            x,
            y,
            vx: Math.cos(a) * spd,
            vy: Math.sin(a) * spd,
            life: 0.34,
            maxLife: 0.34,
            color
          });
        }
      }

      function restartSnakeRound() {
        const p = state.pacman;
        spawnBurst(p.x, p.y, COLORS.playerLime, 12);
        sound.beep(170, 0.22, 'sawtooth', 0.055);
        const fresh = createInitialState();
        Object.assign(state, fresh);
        state.resetFlashTimer = 0.25;
      }

      function spawnThreeFrightenedGhostsFromTail() {
        const p = state.pacman;
        const segments = sampleTrailPoints(p.trail, p.tailLength, SEGMENT_SPACING);

        // Visual burst along the detached tail
        for (let i = 0; i < segments.length; i += Math.max(1, Math.floor(segments.length / 8))) {
          spawnBurst(segments[i].x, segments[i].y, COLORS.blue3, 5);
        }

        // Pick 3 corridor tile centers along the detached tail (fallback: nearby corridor tiles)
        const spawnCoords = [];
        if (segments.length > 0) {
          const picks = [
            segments[Math.floor(segments.length * 0.25)] || segments[0],
            segments[Math.floor(segments.length * 0.6)] || segments[0],
            segments[segments.length - 1]
          ];
          for (let i = 0; i < picks.length; i++) {
            const c = ((Math.floor(picks[i].x) % COLS) + COLS) % COLS;
            const r = Math.max(1, Math.min(ROWS - 2, Math.floor(picks[i].y)));
            if (!isWall(c, r, false) && !isInsideHouse(c, r)) {
              spawnCoords.push({ x: c + 0.5, y: r + 0.5 });
            }
          }
        }

        // Fallback corridor positions if tail was short/empty
        const fallbackTiles = [
          { x: 10.5, y: 3.5 },
          { x: 6.5, y: 7.5 },
          { x: 14.5, y: 7.5 },
          { x: 10.5, y: 11.5 }
        ];
        let fbIdx = 0;
        while (spawnCoords.length < 3 && fbIdx < fallbackTiles.length) {
          const cand = fallbackTiles[fbIdx++];
          if (toroidalDist(cand.x, cand.y, p.x, p.y) > 1.5) {
            spawnCoords.push(cand);
          }
        }
        while (spawnCoords.length < 3) {
          spawnCoords.push({ x: 10.5, y: 3.5 });
        }

        // Break off the snake's tail!
        p.tailLength = 0;
        p.targetTailLength = 0;
        p.trail = [{ x: p.x, y: p.y, angle: DIRS[p.dir].angle, dist: 0 }];

        // Refresh fright on any existing ghosts too
        for (let i = 0; i < state.ghosts.length; i++) {
          state.ghosts[i].frightTimer = FRIGHT_DURATION_SEC;
          state.ghosts[i].dir = OPPOSITE[state.ghosts[i].dir];
        }

        // Immediately spawn 3 frightened ghosts from the broken tail
        for (let i = 0; i < 3; i++) {
          const tpl = GHOST_TEMPLATES[i % GHOST_TEMPLATES.length];
          const sc = spawnCoords[i];
          const col = ((Math.floor(sc.x) % COLS) + COLS) % COLS;
          const row = Math.floor(sc.y);
          state.ghosts.push({
            name: tpl.name,
            color: tpl.color,
            scatterTarget: tpl.scatterTarget,
            x: sc.x,
            y: sc.y,
            dir: findOpenDir(col, row, p.dir),
            frightTimer: FRIGHT_DURATION_SEC,
            skirtPhase: i * 2.1,
            needsTurn: true
          });
          spawnBurst(sc.x, sc.y, COLORS.blue2, 7);
        }
      }

      function updatePacman(dt) {
        if (state.playerConsumed || state.allDotsConsumed) return;
        const p = state.pacman;
        p.invulnTimer = Math.max(0, p.invulnTimer - dt);

        if (keys.ArrowLeft || codeDown.KeyA) p.nextDir = 'left';
        else if (keys.ArrowRight || codeDown.KeyD) p.nextDir = 'right';
        else if (keys.ArrowUp || codeDown.KeyW) p.nextDir = 'up';
        else if (keys.ArrowDown || codeDown.KeyS) p.nextDir = 'down';

        // Allow instant 180 reversal only when head-only (no snake tail behind it)
        if (p.nextDir === OPPOSITE[p.dir] && p.tailLength < 0.35) {
          p.dir = p.nextDir;
        }

        const speed = 5.2;
        let remaining = speed * dt;
        let movedDist = 0;

        while (remaining > 0.0001) {
          const col = ((Math.floor(p.x) % COLS) + COLS) % COLS;
          const row = Math.floor(p.y);
          const cx = col + 0.5;
          const cy = row + 0.5;
          const nd = DIRS[p.nextDir];

          const distToCenter = Math.hypot(p.x - cx, p.y - cy);
          if (distToCenter <= 0.14) {
            const allowTurn = p.nextDir !== p.dir && (p.tailLength < 0.35 || p.nextDir !== OPPOSITE[p.dir]);
            if (allowTurn && !isWall(col + nd.dx, row + nd.dy, false)) {
              p.x = cx;
              p.y = cy;
              p.dir = p.nextDir;
            }
          }

          const curD = DIRS[p.dir];
          const blocked = isWall(col + curD.dx, row + curD.dy, false);
          if (blocked) {
            const toCenter = (cx - p.x) * curD.dx + (cy - p.y) * curD.dy;
            if (toCenter > 0.001) {
              const step = Math.min(remaining, toCenter);
              p.x += curD.dx * step;
              p.y += curD.dy * step;
              remaining -= step;
              movedDist += step;
            } else {
              p.x = cx;
              p.y = cy;
              break;
            }
          } else {
            const toCenter = (cx - p.x) * curD.dx + (cy - p.y) * curD.dy;
            const step = toCenter > 0.001 ? Math.min(remaining, toCenter) : Math.min(remaining, 0.25);
            p.x += curD.dx * step;
            p.y += curD.dy * step;
            remaining -= step;
            movedDist += step;

            if (curD.dx !== 0) p.y = cy;
            if (curD.dy !== 0) p.x = cx;

            if (p.x < 0) p.x += COLS;
            if (p.x >= COLS) p.x -= COLS;
          }
        }

        p.moving = movedDist > 0.0001;
        if (p.moving) {
          p.mouthPhase += dt * 16;
          // Smoothly grow actual tail length toward target length as snake moves
          if (p.tailLength < p.targetTailLength) {
            p.tailLength = Math.min(p.targetTailLength, p.tailLength + movedDist * 0.9);
          }

          const headDist = (p.trail.length > 0 ? p.trail[0].dist : 0) + movedDist;
          const prev = p.trail[0];
          if (!prev || headDist - prev.dist >= 0.05) {
            p.trail.unshift({ x: p.x, y: p.y, angle: DIRS[p.dir].angle, dist: headDist });
          } else {
            prev.x = p.x;
            prev.y = p.y;
            prev.angle = DIRS[p.dir].angle;
            prev.dist = headDist;
          }

          // Trim stale trail points beyond needed tail length
          const maxKeep = p.targetTailLength + 2.0;
          while (p.trail.length > 2 && headDist - p.trail[p.trail.length - 1].dist > maxKeep) {
            p.trail.pop();
          }
        }

        // Self-collision: if head hits its own tail, die and start over
        if (p.invulnTimer <= 0 && p.tailLength >= 1.25) {
          const headDist = p.trail[0].dist;
          for (let i = 1; i < p.trail.length; i++) {
            const pt = p.trail[i];
            const arcOffset = headDist - pt.dist;
            if (arcOffset < 1.35) continue;
            if (arcOffset > p.tailLength) break;
            if (toroidalDist(p.x, p.y, pt.x, pt.y) < 0.40) {
              restartSnakeRound();
              return;
            }
          }
        }

        // Eat dots or energizer pills
        const pc = ((Math.floor(p.x) % COLS) + COLS) % COLS;
        const pr = Math.floor(p.y);
        if (pr >= 0 && pr < ROWS) {
          const item = state.pellets[pr][pc];
          if (item === 1) {
            state.pellets[pr][pc] = 0;
            p.targetTailLength += GROWTH_PER_DOT;
            sound.beep(420 + ((pc + pr) % 2) * 80, 0.03, 'triangle', 0.025);
            if (countDots(state.pellets) === 0) {
              state.allDotsConsumed = true;
              state.finishTimer = 0.55;
              sound.beep(880, 0.18, 'triangle', 0.055);
            }
          } else if (item === 2) {
            state.pellets[pr][pc] = 0;
            sound.beep(680, 0.14, 'square', 0.05);
            spawnThreeFrightenedGhostsFromTail();
          }
        }
      }

      function chooseGhostDir(g, col, row) {
        const candidates = [];
        for (let i = 0; i < DIR_NAMES.length; i++) {
          const dn = DIR_NAMES[i];
          if (dn === OPPOSITE[g.dir]) continue;
          const d = DIRS[dn];
          const nc = col + d.dx;
          const nr = row + d.dy;
          if (!isWall(nc, nr, false) && !isInsideHouse(nc, nr)) {
            candidates.push(dn);
          }
        }
        if (candidates.length === 0) return OPPOSITE[g.dir];
        if (candidates.length === 1) return candidates[0];

        if (g.frightTimer > 0) {
          return candidates[Math.floor(Math.random() * candidates.length)];
        }

        const isScatter = (state.modeClock % 20) < 4;
        let tx = state.pacman.x;
        let ty = state.pacman.y;
        if (isScatter && g.scatterTarget) {
          tx = g.scatterTarget.x;
          ty = g.scatterTarget.y;
        } else if (g.name === 'orange') {
          const pd = DIRS[state.pacman.dir];
          tx = state.pacman.x + pd.dx * 3.5;
          ty = state.pacman.y + pd.dy * 3.5;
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
        const p = state.pacman;
        const segments = sampleTrailPoints(p.trail, p.tailLength, SEGMENT_SPACING);

        for (let i = state.ghosts.length - 1; i >= 0; i--) {
          const g = state.ghosts[i];
          g.skirtPhase += dt * 10;
          g.frightTimer = Math.max(0, g.frightTimer - dt);

          const baseSpeed = g.frightTimer > 0 ? 3.1 : 4.2;
          let remaining = baseSpeed * dt;
          let safety = 0;

          while (remaining > 0.0001 && safety++ < 6) {
            const col = ((Math.floor(g.x) % COLS) + COLS) % COLS;
            const row = Math.floor(g.y);
            const cx = col + 0.5;
            const cy = row + 0.5;

            if (g.needsTurn && Math.hypot(g.x - cx, g.y - cy) <= 0.02) {
              g.x = cx;
              g.y = cy;
              g.dir = chooseGhostDir(g, col, row);
              g.needsTurn = false;
            }

            const d = DIRS[g.dir];
            const distToCurCenter = (cx - g.x) * d.dx + (cy - g.y) * d.dy;

            if (distToCurCenter > 0.0001) {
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
              if (isWall(col + d.dx, row + d.dy, false) || isInsideHouse(col + d.dx, row + d.dy)) {
                g.x = cx;
                g.y = cy;
                g.dir = chooseGhostDir(g, col, row);
                g.needsTurn = false;
                continue;
              }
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

          if (state.playerConsumed || state.allDotsConsumed) continue;

          // Check collision with Pac-Man head
          if (toroidalDist(g.x, g.y, p.x, p.y) < 0.62) {
            if (g.frightTimer > 0) {
              spawnBurst(g.x, g.y, COLORS.blue3, 10);
              sound.beep(840, 0.12, 'triangle', 0.055);
              state.ghosts.splice(i, 1);
              continue;
            } else if (p.invulnTimer <= 0) {
              state.playerConsumed = true;
              state.finishTimer = 0.55;
              spawnBurst(p.x, p.y, COLORS.playerLime, 14);
              sound.beep(180, 0.24, 'sawtooth', 0.055);
              break;
            }
          }

          // Non-frightened ghost touching ANY part of the snake tail kills player
          if (g.frightTimer <= 0 && p.invulnTimer <= 0) {
            let hitTail = false;
            for (let s = 0; s < segments.length; s++) {
              if (toroidalDist(g.x, g.y, segments[s].x, segments[s].y) < 0.56) {
                hitTail = true;
                break;
              }
            }
            if (hitTail) {
              state.playerConsumed = true;
              state.finishTimer = 0.55;
              spawnBurst(g.x, g.y, COLORS.playerLime, 14);
              sound.beep(180, 0.24, 'sawtooth', 0.055);
              break;
            }
          }
        }
      }

      function update(dt) {
        state.modeClock += dt;
        state.resetFlashTimer = Math.max(0, state.resetFlashTimer - dt);
        if (state.playerConsumed || state.allDotsConsumed) {
          state.finishTimer = Math.max(0, state.finishTimer - dt);
        }

        updatePacman(dt);
        updateGhosts(dt);

        for (let i = state.bursts.length - 1; i >= 0; i--) {
          const b = state.bursts[i];
          b.life -= dt;
          if (b.life <= 0) {
            state.bursts.splice(i, 1);
          } else {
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

        const cell = Math.floor(Math.min((width * 0.96) / COLS, (height * 0.96) / ROWS));
        const mazeW = cell * COLS;
        const mazeH = cell * ROWS;
        const offsetX = Math.floor((width - mazeW) / 2);
        const offsetY = Math.floor((height - mazeH) / 2);

        renderWalls(ctx, offsetX, offsetY, cell);

        // White dots & Blue energizer pills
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

        // Bursts
        for (let i = 0; i < state.bursts.length; i++) {
          const b = state.bursts[i];
          const alpha = Math.max(0, b.life / b.maxLife);
          const bx = offsetX + b.x * cell;
          const by = offsetY + b.y * cell;
          const sr = cell * 0.16 * alpha;
          ctx.save();
          ctx.globalAlpha = alpha;
          drawPolygon(
            ctx,
            [[bx, by - sr], [bx + sr, by], [bx, by + sr], [bx - sr, by]],
            b.color,
            null,
            0
          );
          ctx.restore();
        }

        // Ghosts (spawned when energizer pill breaks off the snake's tail)
        const ghostR = cell * 0.44;
        for (let i = 0; i < state.ghosts.length; i++) {
          const g = state.ghosts[i];
          const isFrightened = g.frightTimer > 0;
          const isFlashing = isFrightened && g.frightTimer < 2.2 && Math.floor(g.frightTimer * 8) % 2 === 0;
          drawGhostPolygon(
            ctx,
            offsetX + g.x * cell,
            offsetY + g.y * cell,
            ghostR,
            g.color,
            g.dir,
            g.skirtPhase,
            isFrightened,
            isFlashing
          );
        }

        // Pac-Man Snake (draw tail from back to front, then animated Pac-Man head on top)
        const p = state.pacman;
        const blinkOff = p.invulnTimer > 0 && Math.floor(p.invulnTimer * 16) % 2 === 0;
        if (!state.playerConsumed && !blinkOff) {
          const segments = sampleTrailPoints(p.trail, p.tailLength, SEGMENT_SPACING);
          const bodyR = cell * 0.43;
          for (let i = segments.length - 1; i >= 0; i--) {
            const seg = segments[i];
            const taper = i === segments.length - 1 ? 0.90 : 0.97;
            drawSnakeSegment(
              ctx,
              offsetX + seg.x * cell,
              offsetY + seg.y * cell,
              bodyR * taper,
              seg.angle
            );
          }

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
          if (state.playerConsumed || state.allDotsConsumed) {
            return {
              progress: 1,
              completed: state.finishTimer <= 0
            };
          }
          const total = Math.max(1, state.initialDots || 1);
          const rem = countDots(state.pellets);
          return {
            progress: Math.max(0, Math.min(0.99, (total - rem) / total)),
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
