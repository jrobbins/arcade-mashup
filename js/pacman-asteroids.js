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

  // Same symmetric Pac-Man maze as Slide 8 (all dots white, no power pellets matching Slide 18)
  const MAZE_TEMPLATE = [
    '#####################',
    '#...................#',
    '#.##.###.#.#.###.##.#',
    '#.##.#.........#.##.#',
    '#......###G###......#',
    '####.#.#     #.#.####',
    '    ...#######...    ',
    '####.#.........#.####',
    '#....#.###.###.#....#',
    '#.##.#.... ....#.##.#',
    '#....###.#.#.###....#',
    '#...................#',
    '#####################'
  ];

  const ROWS = MAZE_TEMPLATE.length;
  const COLS = MAZE_TEMPLATE[0].length;

  const DIRS = {
    left: { dx: -1, dy: 0 },
    right: { dx: 1, dy: 0 },
    up: { dx: 0, dy: -1 },
    down: { dx: 0, dy: 1 }
  };
  const DIR_NAMES = ['left', 'right', 'up', 'down'];
  const OPPOSITE = { left: 'right', right: 'left', up: 'down', down: 'up' };

  function createDots() {
    const dots = [];
    for (let r = 0; r < ROWS; r++) {
      const row = [];
      for (let c = 0; c < COLS; c++) {
        row.push(MAZE_TEMPLATE[r][c] === '.' ? 1 : 0);
      }
      dots.push(row);
    }
    return dots;
  }

  function createGhosts() {
    return [
      {
        name: 'red',
        color: COLORS.ghostRed,
        x: 8.5, y: 5.5,
        dir: 'right',
        mode: 'house',
        releaseTimer: 0.5,
        skirtPhase: 0,
        needsTurn: false,
        scatterTarget: { x: 19.5, y: 1.5 }
      },
      {
        name: 'orange',
        color: COLORS.ghostOrange,
        x: 10.5, y: 5.5,
        dir: 'up',
        mode: 'house',
        releaseTimer: 2.3,
        skirtPhase: 2.1,
        needsTurn: false,
        scatterTarget: { x: 1.5, y: 1.5 }
      },
      {
        name: 'purple',
        color: COLORS.ghostPurple,
        x: 12.5, y: 5.5,
        dir: 'left',
        mode: 'house',
        releaseTimer: 4.1,
        skirtPhase: 4.2,
        needsTurn: false,
        scatterTarget: { x: 1.5, y: 11.5 }
      }
    ];
  }

  function createInitialState() {
    return {
      dots: createDots(),
      ship: {
        x: 10.5,
        y: 9.5,
        vx: 0,
        vy: 0,
        angle: -Math.PI * 0.25, // up-right matching Slide 18
        thrustPhase: 0,
        invulnTimer: 0.9
      },
      bullets: [],
      fireCooldown: 0,
      ghosts: createGhosts(),
      modeClock: 0,
      bursts: [],
      resetFlashTimer: 0
    };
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

  function drawGhostPolygon(ctx, cx, cy, r, color, dirName, skirtPhase, isEaten) {
    if (!isEaten) {
      const pts = [];
      for (let i = 0; i <= 12; i++) {
        const a = Math.PI + (Math.PI * i) / 12;
        pts.push([cx + Math.cos(a) * r, cy - r * 0.1 + Math.sin(a) * r * 0.9]);
      }
      for (let i = 0; i <= 10; i++) {
        const t = i / 10;
        const bx = cx + r - t * r * 2;
        const wave = Math.sin(t * Math.PI * 3 + skirtPhase) * r * 0.2;
        pts.push([bx, cy + r * 0.78 + wave]);
      }
      drawPolygon(ctx, pts, color, COLORS.strokeDark, 1);
    }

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
  }

  window.ArcadeMashup.slides.pacmanAsteroids = {
    id: 'pacman-asteroids',
    title: 'Pac-Man & Asteroids',
    duration: DEFAULT_SLIDE_DURATION_SEC,
    transition: 'slide-from-right',
    transitionDuration: DEFAULT_TRANSITION_DURATION_SEC,
    stateVarName: 'pacmanAsteroidsState',

    mount(mainEl) {
      if (!window.pacmanAsteroidsState) {
        window.pacmanAsteroidsState = createInitialState();
      }
      const state = window.pacmanAsteroidsState;
      const surface = createHiDPICanvas(mainEl);

      function spawnBurst(x, y, color, count = 6) {
        for (let i = 0; i < count; i++) {
          const a = (Math.PI * 2 * i) / count + Math.random() * 0.4;
          const spd = 1.8 + Math.random() * 2.5;
          state.bursts.push({
            x, y,
            vx: Math.cos(a) * spd,
            vy: Math.sin(a) * spd,
            life: 0.32,
            maxLife: 0.32,
            color
          });
        }
      }

      function collidesWithMaze(nx, ny, radius) {
        const minC = Math.floor(nx - radius);
        const maxC = Math.floor(nx + radius);
        const minR = Math.floor(ny - radius);
        const maxR = Math.floor(ny + radius);
        for (let r = minR; r <= maxR; r++) {
          for (let c = minC; c <= maxC; c++) {
            if (!isWall(c, r, false)) continue;
            const closestX = Math.max(c, Math.min(nx, c + 1));
            const closestY = Math.max(r, Math.min(ny, r + 1));
            const dx = nx - closestX;
            const dy = ny - closestY;
            if (dx * dx + dy * dy < radius * radius) return true;
          }
        }
        return false;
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
        if (candidates.length === 0) return OPPOSITE[g.dir];
        if (candidates.length === 1) return candidates[0];

        const isScatter = (state.modeClock % 20) < 5;
        let tx = state.ship.x;
        let ty = state.ship.y;

        if (g.mode === 'eaten') {
          tx = 10.5;
          ty = 5.5;
        } else if (isScatter && g.scatterTarget) {
          tx = g.scatterTarget.x;
          ty = g.scatterTarget.y;
        } else if (g.name === 'orange') {
          tx = state.ship.x + Math.cos(state.ship.angle) * 3;
          ty = state.ship.y + Math.sin(state.ship.angle) * 3;
        } else if (g.name === 'purple') {
          const distToShip = Math.hypot(col + 0.5 - state.ship.x, row + 0.5 - state.ship.y);
          if (distToShip < 5 && g.scatterTarget) {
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

      function update(dt) {
        state.modeClock += dt;
        state.resetFlashTimer = Math.max(0, state.resetFlashTimer - dt);
        state.fireCooldown = Math.max(0, state.fireCooldown - dt);

        const ship = state.ship;
        ship.invulnTimer = Math.max(0, ship.invulnTimer - dt);

        // Rotate and thrust spaceship (Arrow keys or ASWD)
        if (keys.ArrowLeft || codeDown.KeyA) ship.angle -= 4.3 * dt;
        if (keys.ArrowRight || codeDown.KeyD) ship.angle += 4.3 * dt;
        if (keys.ArrowUp || codeDown.KeyW) {
          const thrust = 11.5;
          ship.vx += Math.cos(ship.angle) * thrust * dt;
          ship.vy += Math.sin(ship.angle) * thrust * dt;
          ship.thrustPhase += dt * 36;
        }

        const drag = Math.pow(0.28, dt);
        ship.vx *= drag;
        ship.vy *= drag;
        const spd = Math.hypot(ship.vx, ship.vy);
        if (spd > 6.6) {
          ship.vx = (ship.vx / spd) * 6.6;
          ship.vy = (ship.vy / spd) * 6.6;
        }

        // Move ship with elastic wall bouncing off green maze walls
        const shipR = 0.34;
        const nextX = ship.x + ship.vx * dt;
        if (collidesWithMaze(nextX, ship.y, shipR)) {
          ship.vx = -ship.vx * 0.65;
          sound.beep(260, 0.03, 'square', 0.03);
        } else {
          ship.x = nextX;
        }
        const nextY = ship.y + ship.vy * dt;
        if (collidesWithMaze(ship.x, nextY, shipR)) {
          ship.vy = -ship.vy * 0.65;
          sound.beep(260, 0.03, 'square', 0.03);
        } else {
          ship.y = nextY;
        }

        // Wrap through side tunnels
        if (ship.x < 0) ship.x += COLS;
        if (ship.x >= COLS) ship.x -= COLS;

        // Collect dots
        const sc = ((Math.floor(ship.x) % COLS) + COLS) % COLS;
        const sr = Math.floor(ship.y);
        if (sr >= 0 && sr < ROWS && state.dots[sr][sc] === 1) {
          state.dots[sr][sc] = 0;
          sound.beep(440 + ((sc + sr) % 2) * 70, 0.03, 'triangle', 0.025);
        }

        // Refill dots if all collected
        let anyDot = false;
        for (let r = 0; r < ROWS && !anyDot; r++) {
          for (let c = 0; c < COLS; c++) {
            if (state.dots[r][c] === 1) { anyDot = true; break; }
          }
        }
        if (!anyDot) {
          state.dots = createDots();
          state.resetFlashTimer = 0.25;
          sound.beep(780, 0.15, 'triangle', 0.055);
        }

        // Fire bullets (max 4 active; bounce off walls; travel distance = height of screen = ROWS tiles)
        if ((justPressed.Space || keys.Space) && state.fireCooldown <= 0 && state.bullets.length < 4) {
          const bSpd = 12.5;
          const noseX = ship.x + Math.cos(ship.angle) * 0.40;
          const noseY = ship.y + Math.sin(ship.angle) * 0.40;
          const startInWall = collidesWithMaze(noseX, noseY, 0.14);
          state.bullets.push({
            x: startInWall ? ship.x : noseX,
            y: startInWall ? ship.y : noseY,
            vx: Math.cos(ship.angle) * bSpd,
            vy: Math.sin(ship.angle) * bSpd,
            distTraveled: 0,
            maxDist: ROWS
          });
          state.fireCooldown = 0.16;
          sound.beep(780, 0.045, 'square', 0.04);
        }

        // Update bullets: bounce off maze walls, travel screen height distance (ROWS), turn ghosts into eyes
        const bulletR = 0.14;
        const bSubsteps = 2;
        const bSubDt = dt / bSubsteps;
        for (let i = state.bullets.length - 1; i >= 0; i--) {
          const b = state.bullets[i];
          let hitGhost = false;
          let expired = false;

          for (let s = 0; s < bSubsteps; s++) {
            const nx = b.x + b.vx * bSubDt;
            if (collidesWithMaze(nx, b.y, bulletR)) {
              b.vx = -b.vx;
              sound.beep(520, 0.025, 'square', 0.02);
            } else {
              b.x = nx;
            }

            const ny = b.y + b.vy * bSubDt;
            if (collidesWithMaze(b.x, ny, bulletR)) {
              b.vy = -b.vy;
              sound.beep(520, 0.025, 'square', 0.02);
            } else {
              b.y = ny;
            }

            if (b.x < 0) b.x += COLS;
            if (b.x >= COLS) b.x -= COLS;

            b.distTraveled = (b.distTraveled || 0) + Math.hypot(b.vx, b.vy) * bSubDt;
            if (b.distTraveled >= (b.maxDist || ROWS)) {
              expired = true;
              break;
            }

            for (let gi = 0; gi < state.ghosts.length; gi++) {
              const g = state.ghosts[gi];
              if (g.mode === 'roam' && Math.hypot(b.x - g.x, b.y - g.y) < 0.56) {
                g.mode = 'eaten';
                g.needsTurn = true;
                spawnBurst(g.x, g.y, g.color, 7);
                sound.beep(840, 0.11, 'triangle', 0.055);
                hitGhost = true;
                break;
              }
            }
            if (hitGhost) break;
          }

          if (hitGhost || expired) {
            state.bullets.splice(i, 1);
          }
        }

        // Update ghosts (rock-solid tile-center movement)
        for (let i = 0; i < state.ghosts.length; i++) {
          const g = state.ghosts[i];
          g.skirtPhase += dt * 10;

          if (g.mode === 'house') {
            g.releaseTimer -= dt;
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

          const baseSpeed = g.mode === 'eaten' ? 7.6 : 4.0;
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
              const allowGate = g.mode === 'eaten';
              if (isWall(col + d.dx, row + d.dy, allowGate)) {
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

          // Ghost hits player spaceship -> seamless respawn
          if (g.mode === 'roam' && ship.invulnTimer <= 0 && Math.hypot(g.x - ship.x, g.y - ship.y) < 0.6) {
            spawnBurst(ship.x, ship.y, COLORS.playerLime, 10);
            ship.x = 10.5;
            ship.y = 9.5;
            ship.vx = 0;
            ship.vy = 0;
            ship.invulnTimer = 1.5;
            sound.beep(150, 0.2, 'sawtooth', 0.05);
          }
        }

        // Bursts
        for (let i = state.bursts.length - 1; i >= 0; i--) {
          const b = state.bursts[i];
          b.life -= dt;
          if (b.life <= 0) state.bursts.splice(i, 1);
          else { b.x += b.vx * dt; b.y += b.vy * dt; }
        }
      }

      function renderWalls(ctx, offsetX, offsetY, cell) {
        const wallColor = COLORS.wallGreen;
        const barThickness = Math.max(6, cell * 0.34);

        const blockCoords = [[2, 2], [17, 2]];
        const blockSet = new Set();
        for (const [bc, br] of blockCoords) {
          for (let dr = 0; dr < 2; dr++) {
            for (let dc = 0; dc < 2; dc++) blockSet.add(`${bc + dc},${br + dr}`);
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
              ctx.beginPath(); ctx.moveTo(cx, cy); ctx.lineTo(cx + cell, cy); ctx.stroke();
              connected = true;
            }
            if (r + 1 < ROWS && MAZE_TEMPLATE[r + 1][c] === '#' && !blockSet.has(`${c},${r + 1}`)) {
              ctx.beginPath(); ctx.moveTo(cx, cy); ctx.lineTo(cx, cy + cell); ctx.stroke();
              connected = true;
            }
            if (!connected) {
              const hasLeft = c > 0 && MAZE_TEMPLATE[r][c - 1] === '#' && !blockSet.has(`${c - 1},${r}`);
              const hasUp = r > 0 && MAZE_TEMPLATE[r - 1][c] === '#' && !blockSet.has(`${c},${r - 1}`);
              if (!hasLeft && !hasUp) {
                ctx.beginPath(); ctx.arc(cx, cy, barThickness / 2, 0, Math.PI * 2);
                ctx.fillStyle = wallColor; ctx.fill();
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

        // White dots
        const dotR = Math.max(3, cell * 0.16);
        for (let r = 0; r < ROWS; r++) {
          for (let c = 0; c < COLS; c++) {
            if (!state.dots[r][c]) continue;
            ctx.beginPath();
            ctx.arc(offsetX + (c + 0.5) * cell, offsetY + (r + 0.5) * cell, dotR, 0, Math.PI * 2);
            ctx.fillStyle = COLORS.white;
            ctx.fill();
          }
        }

        // Ghosts (or eyes when shot!)
        const ghostR = cell * 0.44;
        for (let i = 0; i < state.ghosts.length; i++) {
          const g = state.ghosts[i];
          drawGhostPolygon(ctx, offsetX + g.x * cell, offsetY + g.y * cell, ghostR, g.color, g.dir, g.skirtPhase, g.mode === 'eaten');
        }

        // Yellow bullets
        const bulletR = Math.max(3, cell * 0.13);
        for (let i = 0; i < state.bullets.length; i++) {
          const b = state.bullets[i];
          ctx.beginPath();
          ctx.arc(offsetX + b.x * cell, offsetY + b.y * cell, bulletR, 0, Math.PI * 2);
          ctx.fillStyle = COLORS.playerLime;
          ctx.fill();
          ctx.strokeStyle = COLORS.strokeDark;
          ctx.lineWidth = 1;
          ctx.stroke();
        }

        // Bursts
        for (let i = 0; i < state.bursts.length; i++) {
          const b = state.bursts[i];
          const alpha = Math.max(0, b.life / b.maxLife);
          const r = cell * 0.16 * alpha;
          ctx.save();
          ctx.globalAlpha = alpha;
          const bx = offsetX + b.x * cell;
          const by = offsetY + b.y * cell;
          drawPolygon(ctx, [[bx, by - r], [bx + r, by], [bx, by + r], [bx - r, by]], b.color, null, 0);
          ctx.restore();
        }

        // Yellow Asteroids spaceship inside the Pac-Man maze
        const ship = state.ship;
        const blinkOff = ship.invulnTimer > 0 && Math.floor(ship.invulnTimer * 16) % 2 === 0;
        if (!blinkOff) {
          const sx = offsetX + ship.x * cell;
          const sy = offsetY + ship.y * cell;
          const len = cell * 0.44;
          const cos = Math.cos(ship.angle);
          const sin = Math.sin(ship.angle);
          const toW = (lx, ly) => [sx + lx * cos - ly * sin, sy + lx * sin + ly * cos];

          if (keys.ArrowUp || codeDown.KeyW) {
            const flameLen = len * (0.6 + 0.35 * Math.sin(ship.thrustPhase));
            drawPolygon(
              ctx,
              [toW(-len * 0.4, -len * 0.25), toW(-len * 0.4 - flameLen, 0), toW(-len * 0.4, len * 0.25)],
              COLORS.cream,
              COLORS.playerLime,
              1
            );
          }

          drawPolygon(
            ctx,
            [toW(len, 0), toW(-len * 0.82, -len * 0.62), toW(-len * 0.4, 0), toW(-len * 0.82, len * 0.62)],
            COLORS.playerLime,
            COLORS.strokeDark,
            1
          );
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
        render,
        unmount() {
          surface.destroy();
        }
      };
    }
  };
})();
