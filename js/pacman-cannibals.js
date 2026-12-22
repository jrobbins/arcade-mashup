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

  // Same symmetric green Pac-Man maze matching Slide 43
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

  // Colored hunter enemy Pac-Man colors directly matching Slide 43 shapes
  const ENEMY_COLORS = {
    red: '#FF0000',
    purple: '#C27BA0',
    orange: '#F6B26B'
  };

  // Discrete Pac-Man size tiers: XS (0 - dot enemies), S (1), M (2 - initial), L (3), XL (4), XXL (5), XXXL (6)
  const SIZE_TIERS = [
    { label: 'XS',   scale: 0.42 },
    { label: 'S',    scale: 0.66 },
    { label: 'M',    scale: 0.94 },
    { label: 'L',    scale: 1.22 },
    { label: 'XL',   scale: 1.52 },
    { label: 'XXL',  scale: 1.86 },
    { label: 'XXXL', scale: 2.26 }
  ];
  const SIZE_XS = 0;
  const SIZE_S = 1;
  const SIZE_M = 2;
  const SIZE_XL = 4;
  const SIZE_XXXL = 6;
  const XXXL_DURATION_SEC = 4.0; // Short time limit for energizer pill XXXL boost
  const SPLIT_SPIN_DURATION_SEC = 1.15; // Duration for 3 full rotations before splitting into 4 S-sized Pac-Men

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

  function createPills() {
    const pills = [];
    for (let r = 0; r < ROWS; r++) {
      const row = [];
      for (let c = 0; c < COLS; c++) {
        row.push(MAZE_TEMPLATE[r][c] === 'O' ? 1 : 0);
      }
      pills.push(row);
    }
    return pills;
  }

  function pickInitialCorridorDir(c, r) {
    const valid = [];
    for (let i = 0; i < DIR_NAMES.length; i++) {
      const dn = DIR_NAMES[i];
      const d = DIRS[dn];
      if (!isWall(c + d.dx, r + d.dy, false) && !isInsideHouse(c + d.dx, r + d.dy)) {
        valid.push(dn);
      }
    }
    if (valid.length === 0) return 'right';
    return valid[Math.floor(Math.random() * valid.length)];
  }

  function createEnemies() {
    const enemies = [
      // 3 colored Pac-Man enemies starting in the central house at initial size M
      {
        name: 'red',
        kind: 'hunter',
        color: ENEMY_COLORS.red,
        x: 8.5,
        y: 5.5,
        dir: 'right',
        mode: 'house', // 'house' | 'exiting' | 'roam'
        releaseTimer: 0.4,
        mouthPhase: 0.2,
        needsTurn: false,
        sizeIndex: SIZE_M,
        spinTimer: 0,
        spinBaseAngle: 0,
        scatterTarget: { x: 19.5, y: 1.5 }
      },
      {
        name: 'purple',
        kind: 'hunter',
        color: ENEMY_COLORS.purple,
        x: 10.5,
        y: 5.5,
        dir: 'up',
        mode: 'house',
        releaseTimer: 1.8,
        mouthPhase: 1.7,
        needsTurn: false,
        sizeIndex: SIZE_M,
        spinTimer: 0,
        spinBaseAngle: 0,
        scatterTarget: { x: 1.5, y: 11.5 }
      },
      {
        name: 'orange',
        kind: 'hunter',
        color: ENEMY_COLORS.orange,
        x: 12.5,
        y: 5.5,
        dir: 'left',
        mode: 'house',
        releaseTimer: 3.2,
        mouthPhase: 3.1,
        needsTurn: false,
        sizeIndex: SIZE_M,
        spinTimer: 0,
        spinBaseAngle: 0,
        scatterTarget: { x: 1.5, y: 1.5 }
      }
    ];

    // Every dot on the Pac-Man board is an XS enemy Pac-Man!
    for (let r = 0; r < ROWS; r++) {
      for (let c = 0; c < COLS; c++) {
        if (MAZE_TEMPLATE[r][c] === '.') {
          enemies.push({
            name: 'dot',
            kind: 'dot',
            color: COLORS.white,
            x: c + 0.5,
            y: r + 0.5,
            dir: pickInitialCorridorDir(c, r),
            mode: 'roam',
            releaseTimer: 0,
            mouthPhase: Math.random() * Math.PI * 2,
            needsTurn: false,
            sizeIndex: SIZE_XS,
            spinTimer: 0,
            spinBaseAngle: 0,
            scatterTarget: null
          });
        }
      }
    }

    return enemies;
  }

  function createInitialState() {
    const enemies = createEnemies();
    return {
      pills: createPills(),
      player: {
        x: 10.5,
        y: 9.5,
        dir: 'right',
        nextDir: 'right',
        moving: true,
        mouthPhase: 0.8,
        invulnTimer: 0.9,
        sizeIndex: SIZE_M,
        xxxlTimer: 0
      },
      enemies,
      initialEnemyCount: enemies.length,
      playerConsumed: false,
      allOthersConsumed: false,
      finishTimer: 0,
      bursts: [],
      modeClock: 0
    };
  }

  function getEffectiveSizeIndex(entity, isPlayer) {
    if (isPlayer && entity.xxxlTimer > 0) return SIZE_XXXL;
    return entity.sizeIndex;
  }

  function getEffectiveScale(entity, isPlayer) {
    return SIZE_TIERS[getEffectiveSizeIndex(entity, isPlayer)].scale;
  }

  // Player grows to the next larger size on consume; once reaching XL, stays at XL
  function advancePlayerSizeOnConsume(player) {
    if (player.sizeIndex < SIZE_XL) {
      player.sizeIndex += 1;
    }
  }

  // Enemy grows to the next larger size up to XXXL; eating one more at XXXL triggers 3-turn spin then split into 4 S-sized Pac-Men
  function advanceEnemySizeOnConsume(enemy) {
    if (enemy.sizeIndex < SIZE_XXXL) {
      enemy.sizeIndex += 1;
      return false;
    }
    enemy.mode = 'splitting';
    enemy.spinTimer = 0;
    enemy.spinBaseAngle = DIRS[enemy.dir].angle;
    return true;
  }

  function getVisualRadius(scale, cell) {
    return cell * 0.42 * scale;
  }

  function drawPacmanEntity(ctx, cx, cy, r, color, facingAngle, mouthOpenRad, isXxl, isXxlFlashing, segments = 22) {
    if (isXxl) {
      ctx.save();
      ctx.beginPath();
      ctx.arc(cx, cy, r * 1.14, 0, Math.PI * 2);
      ctx.strokeStyle = isXxlFlashing ? COLORS.white : COLORS.blue3;
      ctx.lineWidth = Math.max(2, r * 0.11);
      ctx.globalAlpha = isXxlFlashing ? 0.92 : 0.72;
      ctx.stroke();
      ctx.restore();
    }

    const startA = facingAngle + mouthOpenRad;
    const endA = facingAngle + Math.PI * 2 - mouthOpenRad;
    const pts = [[cx, cy]];
    for (let i = 0; i <= segments; i++) {
      const a = startA + ((endA - startA) * i) / segments;
      pts.push([cx + Math.cos(a) * r, cy + Math.sin(a) * r]);
    }
    drawPolygon(ctx, pts, color, COLORS.strokeDark, segments <= 12 ? 0.8 : 1);
  }

  function renderWalls(ctx, offsetX, offsetY, cell) {
    const wallColor = COLORS.wallGreen;
    const barThickness = Math.max(6, cell * 0.34);

    // Solid 2x2 rounded corner blocks matching Pac-Man slide style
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

  window.ArcadeMashup.slides.pacmanCannibals = {
    id: 'pacman-cannibals',
    title: 'Pac-Man Cannibals',
    duration: DEFAULT_SLIDE_DURATION_SEC,
    transition: 'slide-from-right',
    transitionDuration: DEFAULT_TRANSITION_DURATION_SEC,
    stateVarName: 'pacmanCannibalsState',

    mount(mainEl) {
      if (!window.pacmanCannibalsState) {
        window.pacmanCannibalsState = createInitialState();
      }
      const state = window.pacmanCannibalsState;
      // Reset cleanly when revisiting after completion (consumed or cleared all others)
      if (state.playerConsumed || state.allOthersConsumed || state.enemies.length === 0) {
        Object.assign(state, createInitialState());
      }
      const surface = createHiDPICanvas(mainEl);

      function spawnBurst(x, y, color, count = 8) {
        for (let i = 0; i < count; i++) {
          const a = (Math.PI * 2 * i) / count + Math.random() * 0.35;
          const spd = 1.8 + Math.random() * 2.6;
          state.bursts.push({
            x,
            y,
            vx: Math.cos(a) * spd,
            vy: Math.sin(a) * spd,
            life: 0.32,
            maxLife: 0.32,
            color
          });
        }
      }

      function updatePlayer(dt) {
        if (state.playerConsumed) return;
        const p = state.player;
        p.invulnTimer = Math.max(0, p.invulnTimer - dt);
        p.xxxlTimer = Math.max(0, p.xxxlTimer - dt);

        if (keys.ArrowLeft || codeDown.KeyA) p.nextDir = 'left';
        else if (keys.ArrowRight || codeDown.KeyD) p.nextDir = 'right';
        else if (keys.ArrowUp || codeDown.KeyW) p.nextDir = 'up';
        else if (keys.ArrowDown || codeDown.KeyS) p.nextDir = 'down';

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
          const nd = DIRS[p.nextDir];

          const distToCenter = Math.hypot(p.x - cx, p.y - cy);
          if (distToCenter <= 0.15) {
            if (p.nextDir !== p.dir && !isWall(col + nd.dx, row + nd.dy, false)) {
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
              moved = true;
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
            moved = true;

            if (curD.dx !== 0) p.y = cy;
            if (curD.dy !== 0) p.x = cx;

            if (p.x < 0) p.x += COLS;
            if (p.x >= COLS) p.x -= COLS;
          }
        }

        p.moving = moved;
        if (moved) {
          p.mouthPhase += dt * 16;
        }

        // Player consumes blue energizer pills -> temporary XXXL size with a short time limit
        const pc = ((Math.floor(p.x) % COLS) + COLS) % COLS;
        const pr = Math.floor(p.y);
        if (pr >= 0 && pr < ROWS && state.pills[pr][pc] === 1) {
          state.pills[pr][pc] = 0;
          p.xxxlTimer = XXXL_DURATION_SEC;
          spawnBurst(p.x, p.y, COLORS.blue3, 10);
          sound.beep(680, 0.14, 'square', 0.05);
        }
      }

      function chooseEnemyDir(e, col, row, predators) {
        const allowGate = e.mode === 'exiting';
        const candidates = [];
        for (let i = 0; i < DIR_NAMES.length; i++) {
          const dn = DIR_NAMES[i];
          if (dn === OPPOSITE[e.dir]) continue;
          const d = DIRS[dn];
          const nc = col + d.dx;
          const nr = row + d.dy;
          if (!isWall(nc, nr, allowGate)) {
            if (e.mode === 'roam' && isInsideHouse(nc, nr)) continue;
            candidates.push(dn);
          }
        }
        if (candidates.length === 0) return OPPOSITE[e.dir];
        if (candidates.length === 1) return candidates[0];

        const myTier = e.sizeIndex;

        // Check nearby strictly-larger predators to flee from
        let threat = null;
        let threatDist = e.kind === 'dot' ? 3.8 : 6.2;
        for (let i = 0; i < predators.length; i++) {
          const pred = predators[i];
          if (pred.entity === e) continue;
          if (pred.tier > myTier) {
            const dist = Math.hypot(col + 0.5 - pred.x, row + 0.5 - pred.y);
            if (dist < threatDist) {
              threat = pred;
              threatDist = dist;
            }
          }
        }

        if (threat) {
          let bestDir = candidates[0];
          let maxDist = -Infinity;
          for (let i = 0; i < candidates.length; i++) {
            const dn = candidates[i];
            const d = DIRS[dn];
            const dist = Math.hypot(col + d.dx + 0.5 - threat.x, row + d.dy + 0.5 - threat.y);
            if (dist > maxDist) {
              maxDist = dist;
              bestDir = dn;
            }
          }
          return bestDir;
        }

        // XS dot-Pac-Men wander playfully through corridors when not fleeing
        if (e.kind === 'dot') {
          return candidates[Math.floor(Math.random() * candidates.length)];
        }

        // Larger hunter enemies chase smaller Pac-Men (player if smaller, else nearest smaller enemy)
        let targetX = state.player.x;
        let targetY = state.player.y;
        const playerTier = getEffectiveSizeIndex(state.player, true);
        const isHuntPlayer = !state.playerConsumed && myTier > playerTier && (state.modeClock % 12) >= 3;

        if (isHuntPlayer) {
          if (e.name === 'orange') {
            const pd = DIRS[state.player.dir];
            targetX = state.player.x + pd.dx * 3;
            targetY = state.player.y + pd.dy * 3;
          }
        } else {
          let bestPreyDist = Infinity;
          let foundPrey = false;
          for (let i = 0; i < state.enemies.length; i++) {
            const other = state.enemies[i];
            if (other === e || other.mode !== 'roam') continue;
            if (myTier > other.sizeIndex) {
              const dist = Math.hypot(col + 0.5 - other.x, row + 0.5 - other.y);
              if (dist < bestPreyDist) {
                bestPreyDist = dist;
                targetX = other.x;
                targetY = other.y;
                foundPrey = true;
              }
            }
          }
          if (!foundPrey && e.scatterTarget) {
            targetX = e.scatterTarget.x;
            targetY = e.scatterTarget.y;
          }
        }

        let bestDir = candidates[0];
        let bestDist = Infinity;
        for (let i = 0; i < candidates.length; i++) {
          const dn = candidates[i];
          const d = DIRS[dn];
          const dist = Math.hypot(col + d.dx + 0.5 - targetX, row + d.dy + 0.5 - targetY);
          if (dist < bestDist) {
            bestDist = dist;
            bestDir = dn;
          }
        }
        return bestDir;
      }

      function updateEnemies(dt) {
        // Build compact list of active predators (non-XS Pac-Men) for fast O(N) threat queries
        const predators = [];
        if (!state.playerConsumed) {
          predators.push({
            entity: state.player,
            x: state.player.x,
            y: state.player.y,
            tier: getEffectiveSizeIndex(state.player, true)
          });
        }
        for (let i = 0; i < state.enemies.length; i++) {
          const e = state.enemies[i];
          if (e.mode === 'roam' && e.sizeIndex > SIZE_XS) {
            predators.push({ entity: e, x: e.x, y: e.y, tier: e.sizeIndex });
          }
        }

        const splitReplacements = [];
        for (let i = state.enemies.length - 1; i >= 0; i--) {
          const e = state.enemies[i];
          e.mouthPhase += dt * (e.kind === 'dot' ? 11 : 14);

          if (e.mode === 'splitting') {
            e.spinTimer += dt;
            if (e.spinTimer >= SPLIT_SPIN_DURATION_SEC) {
              const col = ((Math.floor(e.x) % COLS) + COLS) % COLS;
              const row = Math.max(1, Math.min(ROWS - 2, Math.floor(e.y)));
              const cx = col + 0.5;
              const cy = row + 0.5;
              const openDirs = [];
              for (let di = 0; di < DIR_NAMES.length; di++) {
                const dn = DIR_NAMES[di];
                const d = DIRS[dn];
                if (!isWall(col + d.dx, row + d.dy, false) && !isInsideHouse(col + d.dx, row + d.dy)) {
                  openDirs.push(dn);
                }
              }
              if (openDirs.length === 0) openDirs.push('left', 'right');

              spawnBurst(e.x, e.y, e.color, 14);
              sound.beep(520, 0.14, 'sawtooth', 0.05);
              for (let k = 0; k < 4; k++) {
                const dir = openDirs[k % openDirs.length];
                const d = DIRS[dir];
                const spread = 0.18 + Math.floor(k / openDirs.length) * 0.22;
                let sx = cx + d.dx * spread;
                let sy = cy + d.dy * spread;
                if (sx < 0) sx += COLS;
                if (sx >= COLS) sx -= COLS;
                splitReplacements.push({
                  name: e.name,
                  kind: 'hunter',
                  color: e.color === COLORS.white ? ENEMY_COLORS.orange : e.color,
                  x: sx,
                  y: sy,
                  dir,
                  mode: 'roam',
                  releaseTimer: 0,
                  mouthPhase: k * 1.1,
                  needsTurn: true,
                  sizeIndex: SIZE_S,
                  spinTimer: 0,
                  spinBaseAngle: 0,
                  scatterTarget: e.scatterTarget || { x: 10.5, y: 3.5 }
                });
              }
              state.enemies.splice(i, 1);
            }
            continue;
          }

          if (e.mode === 'house') {
            e.releaseTimer -= dt;
            e.y = 5.5 + Math.sin(e.mouthPhase * 0.45) * 0.1;
            if (e.releaseTimer <= 0) {
              e.mode = 'exiting';
              e.y = 5.5;
            }
            continue;
          }

          if (e.mode === 'exiting') {
            const exitSpeed = 3.2 * dt;
            if (Math.abs(e.x - 10.5) > 0.06) {
              e.x += Math.sign(10.5 - e.x) * Math.min(exitSpeed, Math.abs(10.5 - e.x));
              e.dir = e.x < 10.5 ? 'right' : 'left';
            } else {
              e.x = 10.5;
              e.y -= exitSpeed;
              e.dir = 'up';
              if (e.y <= 3.5) {
                e.y = 3.5;
                e.mode = 'roam';
                e.dir = e.name === 'orange' ? 'right' : 'left';
                e.needsTurn = true;
              }
            }
            continue;
          }

          const baseSpeed = e.kind === 'dot' ? 1.85 : 4.25;
          let remaining = baseSpeed * dt;
          let safety = 0;

          while (remaining > 0.0001 && safety++ < 6) {
            const col = ((Math.floor(e.x) % COLS) + COLS) % COLS;
            const row = Math.floor(e.y);
            const cx = col + 0.5;
            const cy = row + 0.5;

            if (e.needsTurn && Math.hypot(e.x - cx, e.y - cy) <= 0.02) {
              e.x = cx;
              e.y = cy;
              e.dir = chooseEnemyDir(e, col, row, predators);
              e.needsTurn = false;
            }

            const d = DIRS[e.dir];
            const distToCurCenter = (cx - e.x) * d.dx + (cy - e.y) * d.dy;

            if (distToCurCenter > 0.0001) {
              const step = Math.min(remaining, distToCurCenter);
              e.x += d.dx * step;
              e.y += d.dy * step;
              remaining -= step;
              if (Math.abs(distToCurCenter - step) <= 0.0001) {
                e.x = cx;
                e.y = cy;
                e.needsTurn = true;
              }
            } else {
              if (isWall(col + d.dx, row + d.dy, false)) {
                e.x = cx;
                e.y = cy;
                e.dir = chooseEnemyDir(e, col, row, predators);
                e.needsTurn = false;
                continue;
              }
              const distToNextCenter = 1.0 + distToCurCenter;
              const step = Math.min(remaining, Math.max(0.01, distToNextCenter));
              e.x += d.dx * step;
              e.y += d.dy * step;
              remaining -= step;
              if (d.dx !== 0) e.y = cy;
              if (d.dy !== 0) e.x = cx;
            }

            if (e.x < 0) e.x += COLS;
            if (e.x >= COLS) e.x -= COLS;
          }
        }

        for (let i = 0; i < splitReplacements.length; i++) {
          state.enemies.push(splitReplacements[i]);
        }
      }

      function resolveCannibalCollisions() {
        const p = state.player;
        const deadIndices = new Set();

        // 1. Player vs all roaming enemies
        if (!state.playerConsumed) {
          for (let i = 0; i < state.enemies.length; i++) {
            const e = state.enemies[i];
            if (e.mode !== 'roam') continue;
            const pTier = getEffectiveSizeIndex(p, true);
            const pRad = getEffectiveScale(p, true) * 0.42;
            const eTier = e.sizeIndex;
            const eRad = SIZE_TIERS[eTier].scale * 0.42;
            const dist = Math.hypot(e.x - p.x, e.y - p.y);
            if (dist < (pRad + eRad) * 0.72) {
              if (pTier > eTier) {
                // Player consumes smaller enemy -> enemy disappears, player grows up to XL
                deadIndices.add(i);
                advancePlayerSizeOnConsume(p);
                spawnBurst(e.x, e.y, e.color, e.kind === 'dot' ? 4 : 10);
                if (e.kind === 'dot') {
                  sound.beep(420 + (p.sizeIndex * 65), 0.035, 'triangle', 0.025);
                } else {
                  sound.beep(840, 0.12, 'triangle', 0.055);
                }
              } else if (eTier > pTier && p.invulnTimer <= 0) {
                // Larger enemy consumes player -> completion!
                advanceEnemySizeOnConsume(e);
                state.playerConsumed = true;
                state.finishTimer = 0.55;
                spawnBurst(p.x, p.y, COLORS.playerLime, 14);
                sound.beep(180, 0.24, 'sawtooth', 0.055);
                break;
              }
            }
          }
        }

        // 2. Non-XS enemies vs smaller roaming enemies (enemies cannibalize XS dots and smaller colored enemies)
        const hunterIndices = [];
        for (let i = 0; i < state.enemies.length; i++) {
          if (deadIndices.has(i)) continue;
          const e = state.enemies[i];
          if (e.mode === 'roam' && e.sizeIndex > SIZE_XS) {
            hunterIndices.push(i);
          }
        }

        for (let hi = 0; hi < hunterIndices.length; hi++) {
          const ai = hunterIndices[hi];
          if (deadIndices.has(ai)) continue;
          const a = state.enemies[ai];

          for (let bi = 0; bi < state.enemies.length; bi++) {
            if (bi === ai || deadIndices.has(bi)) continue;
            const b = state.enemies[bi];
            if (b.mode !== 'roam') continue;
            if (a.sizeIndex <= b.sizeIndex) continue;

            const aRad = SIZE_TIERS[a.sizeIndex].scale * 0.42;
            const bRad = SIZE_TIERS[b.sizeIndex].scale * 0.42;
            const dist = Math.hypot(a.x - b.x, a.y - b.y);
            if (dist < (aRad + bRad) * 0.68) {
              deadIndices.add(bi);
              const startedSplit = advanceEnemySizeOnConsume(a);
              if (startedSplit) {
                sound.beep(720, 0.14, 'square', 0.045);
                break;
              }
              if (b.kind !== 'dot') {
                spawnBurst(b.x, b.y, b.color, 8);
                sound.beep(620, 0.08, 'triangle', 0.035);
              }
            }
          }
        }

        // Remove all consumed enemies (when an enemy is consumed, it disappears)
        if (deadIndices.size > 0) {
          const sorted = Array.from(deadIndices).sort((x, y) => y - x);
          for (let k = 0; k < sorted.length; k++) {
            state.enemies.splice(sorted[k], 1);
          }
        }

        // Check if all other Pac-Men have been consumed!
        if (!state.playerConsumed && !state.allOthersConsumed && state.enemies.length === 0) {
          state.allOthersConsumed = true;
          state.finishTimer = 0.55;
          sound.beep(880, 0.18, 'triangle', 0.055);
        }
      }

      function update(dt) {
        state.modeClock += dt;
        if (state.playerConsumed || state.allOthersConsumed) {
          state.finishTimer = Math.max(0, state.finishTimer - dt);
        }
        updatePlayer(dt);
        updateEnemies(dt);
        resolveCannibalCollisions();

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

        // Blue energizer pills (#A4C2F4)
        const powerR = Math.max(6, cell * 0.34);
        const pulse = 0.88 + 0.14 * Math.sin(performance.now ? performance.now() / 160 : 0);
        for (let r = 0; r < ROWS; r++) {
          for (let c = 0; c < COLS; c++) {
            if (state.pills[r][c] === 0) continue;
            const cx = offsetX + (c + 0.5) * cell;
            const cy = offsetY + (r + 0.5) * cell;
            ctx.beginPath();
            ctx.arc(cx, cy, powerR * pulse, 0, Math.PI * 2);
            ctx.fillStyle = COLORS.blue3;
            ctx.fill();
          }
        }

        // Bursts
        for (let i = 0; i < state.bursts.length; i++) {
          const b = state.bursts[i];
          const alpha = Math.max(0, b.life / b.maxLife);
          const bx = offsetX + b.x * cell;
          const by = offsetY + b.y * cell;
          const sr = cell * 0.15 * alpha;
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

        // Draw XS dot-Pac-Men first (smallest tier), then larger enemies & player sorted smallest-to-largest
        const largerQueue = [];
        for (let i = 0; i < state.enemies.length; i++) {
          const e = state.enemies[i];
          if (e.sizeIndex === SIZE_XS) {
            const ex = offsetX + e.x * cell;
            const ey = offsetY + e.y * cell;
            const r = Math.max(4.5, getVisualRadius(SIZE_TIERS[SIZE_XS].scale, cell));
            const mouthOpen = 0.08 + Math.abs(Math.sin(e.mouthPhase)) * 0.28 * Math.PI;
            drawPacmanEntity(ctx, ex, ey, r, e.color, DIRS[e.dir].angle, mouthOpen, false, false, 10);
          } else {
            largerQueue.push({
              kind: 'enemy',
              entity: e,
              scale: SIZE_TIERS[e.sizeIndex].scale
            });
          }
        }

        const p = state.player;
        const playerBlinkOff = p.invulnTimer > 0 && Math.floor(p.invulnTimer * 16) % 2 === 0;
        if (!state.playerConsumed && !playerBlinkOff) {
          largerQueue.push({
            kind: 'player',
            entity: p,
            scale: getEffectiveScale(p, true)
          });
        }

        largerQueue.sort((a, b) => a.scale - b.scale);

        for (let i = 0; i < largerQueue.length; i++) {
          const item = largerQueue[i];
          if (item.kind === 'enemy') {
            const e = item.entity;
            const ex = offsetX + e.x * cell;
            const ey = offsetY + e.y * cell;
            const r = getVisualRadius(SIZE_TIERS[e.sizeIndex].scale, cell);
            const mouthOpen = 0.06 + Math.abs(Math.sin(e.mouthPhase)) * 0.28 * Math.PI;
            let angle = DIRS[e.dir].angle;
            let isSplitting = false;
            if (e.mode === 'splitting') {
              const frac = Math.min(1, e.spinTimer / SPLIT_SPIN_DURATION_SEC);
              angle = (e.spinBaseAngle || 0) + frac * Math.PI * 6; // 3 full spins in place
              isSplitting = true;
            }
            drawPacmanEntity(ctx, ex, ey, r, e.color, angle, mouthOpen, isSplitting, isSplitting && Math.floor(e.spinTimer * 14) % 2 === 0, 22);
          } else {
            const px = offsetX + p.x * cell;
            const py = offsetY + p.y * cell;
            const r = getVisualRadius(getEffectiveScale(p, true), cell);
            const mouthOpen = 0.05 + Math.abs(Math.sin(p.mouthPhase)) * 0.30 * Math.PI;
            const isXxxl = p.xxxlTimer > 0;
            const isXxxlFlashing = isXxxl && p.xxxlTimer < 1.5 && Math.floor(p.xxxlTimer * 10) % 2 === 0;
            drawPacmanEntity(ctx, px, py, r, COLORS.playerLime, DIRS[p.dir].angle, mouthOpen, isXxxl, isXxxlFlashing, 24);
          }
        }
      }

      return {
        update,
        getProgress() {
          if (state.playerConsumed || state.allOthersConsumed) {
            return {
              progress: 1,
              completed: state.finishTimer <= 0
            };
          }
          const total = Math.max(1, state.initialEnemyCount || 1);
          const remaining = state.enemies.length;
          return {
            progress: Math.max(0, Math.min(0.99, (total - remaining) / total)),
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
