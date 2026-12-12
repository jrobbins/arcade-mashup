(() => {
  'use strict';

  const {
    COLORS,
    DEFAULT_SLIDE_DURATION_SEC,
    DEFAULT_TRANSITION_DURATION_SEC,
    keys,
    justPressed,
    codeJustPressed,
    sound,
    createHiDPICanvas,
    drawPolygon
  } = window.ArcadeMashup;

  const BUILDING_COLS = 9;
  const BUILDING_ROWS = 5;
  const ROAD_COLS = 10; // 0..9
  const ROAD_ROWS = 6;  // 0..5
  const TOTAL_TARGS = 10;
  const TARGET_REMAINING_TARGS = 3;
  const MAX_BULLETS = 1; // Only one arrow-shaped missile on screen at a time

  const SLOW_SPEED = 1.65; // road intersections per second (1x)
  const FAST_SPEED = SLOW_SPEED * 1.3; // 1.3x slow speed
  const MISSILE_SPEED = FAST_SPEED * 1.2; // Only slightly faster than fast Wummel speed

  const DIRS = {
    U: { dx: 0, dy: -1, opp: 'D', angle: -Math.PI / 2 },
    D: { dx: 0, dy: 1, opp: 'U', angle: Math.PI / 2 },
    L: { dx: -1, dy: 0, opp: 'R', angle: Math.PI },
    R: { dx: 1, dy: 0, opp: 'L', angle: 0 }
  };
  const DIR_KEYS = ['U', 'D', 'L', 'R'];

  function roadX(col) {
    return 0.038 + (col / (ROAD_COLS - 1)) * 0.924;
  }

  function roadY(row) {
    return 0.050 + (row / (ROAD_ROWS - 1)) * 0.900;
  }

  function getBuildingRect(bc, br) {
    const cx = (roadX(bc) + roadX(bc + 1)) / 2;
    const cy = (roadY(br) + roadY(br + 1)) / 2;
    const w = 0.058;
    const h = 0.102;
    return { x: cx - w / 2, y: cy - h / 2, w, h };
  }

  function inRoadBounds(col, row) {
    return col >= 0 && col < ROAD_COLS && row >= 0 && row < ROAD_ROWS;
  }

  // Draw the player's yellow Wummel car with 4 black tires (matching Slide 11)
  function drawWummel(ctx, cx, cy, size, angle, speedMode, wheelPhase) {
    const bodyL = size * 1.05;
    const bodyW = size * 0.56;
    const tireL = bodyL * 0.28;
    const tireW = bodyW * 0.24;
    const wobble = Math.sin(wheelPhase || 0) * 0.5;

    ctx.save();
    ctx.translate(cx, cy);
    ctx.rotate(angle);

    // 4 black tires on the sides
    ctx.fillStyle = '#111111';
    const tireXs = [-bodyL * 0.28, bodyL * 0.22];
    const tireYs = [-bodyW * 0.5 - tireW * 0.55, bodyW * 0.5 + tireW * 0.55];
    for (let i = 0; i < 2; i++) {
      for (let j = 0; j < 2; j++) {
        ctx.fillRect(tireXs[i] - tireL / 2 + wobble, tireYs[j] - tireW / 2, tireL, tireW);
      }
    }

    // Yellow Wummel body + subtle front nose/cannon
    drawPolygon(
      ctx,
      [
        [-bodyL * 0.48, -bodyW * 0.48],
        [bodyL * 0.34, -bodyW * 0.48],
        [bodyL * 0.54, -bodyW * 0.20],
        [bodyL * 0.54, bodyW * 0.20],
        [bodyL * 0.34, bodyW * 0.48],
        [-bodyL * 0.48, bodyW * 0.48]
      ],
      COLORS.playerLime,
      COLORS.strokeDark,
      1.2
    );

    // Fast-mode exhaust spark indicator at rear
    if (speedMode === 'fast') {
      const fLen = bodyL * (0.28 + 0.16 * Math.sin((wheelPhase || 0) * 2.5));
      drawPolygon(
        ctx,
        [
          [-bodyL * 0.48, -bodyW * 0.2],
          [-bodyL * 0.48 - fLen, 0],
          [-bodyL * 0.48, bodyW * 0.2]
        ],
        COLORS.cream,
        COLORS.playerLime,
        0.8
      );
    }

    ctx.restore();
  }

  // Draw the player's arrow-shaped missile pointing in its direction of travel (matching Slide 20)
  function drawMissile(ctx, cx, cy, size, angle) {
    const len = size * 0.72;
    const headW = size * 0.34;
    const shaftW = size * 0.13;
    ctx.save();
    ctx.translate(cx, cy);
    ctx.rotate(angle);
    drawPolygon(
      ctx,
      [
        [len * 0.58, 0],
        [len * 0.04, -headW],
        [len * 0.04, -shaftW],
        [-len * 0.56, -shaftW],
        [-len * 0.56, shaftW],
        [len * 0.04, shaftW],
        [len * 0.04, headW]
      ],
      COLORS.playerLime,
      COLORS.strokeDark,
      1
    );
    ctx.restore();
  }

  // Draw a red Targ dart polygon (matching Slide 11 red arrow silhouette)
  function drawTarg(ctx, cx, cy, size, angle) {
    const len = size * 0.58;
    const halfW = size * 0.42;
    ctx.save();
    ctx.translate(cx, cy);
    ctx.rotate(angle);
    drawPolygon(
      ctx,
      [
        [len, 0],
        [-len * 0.85, -halfW],
        [-len * 0.38, 0],
        [-len * 0.85, halfW]
      ],
      COLORS.brightRed,
      COLORS.strokeDark,
      1
    );
    ctx.restore();
  }

  function createCenteredTopTargs(count) {
    const list = [];
    const startCol = Math.floor((ROAD_COLS - count) / 2);
    for (let i = 0; i < count; i++) {
      const col = Math.max(0, Math.min(ROAD_COLS - 1, startCol + i));
      list.push({
        col,
        row: 0,
        dir: 'D',
        lastNodeCol: col,
        lastNodeRow: 0,
        spreadTimer: 3.4 + (i % 3) * 0.35,
        speedFactor: 0.90 + (i % 5) * 0.05, // subtle per-Targ speed spread prevents persistent overlap
        alive: true
      });
    }
    return list;
  }

  function createInitialTargState() {
    return {
      wummel: {
        col: 5,
        row: ROAD_ROWS - 1,
        dir: 'L',
        speedMode: 'slow',
        pendingTurn: null,
        lastNodeCol: 5,
        lastNodeRow: ROAD_ROWS - 1,
        wheelPhase: 0,
        invulnTimer: 0.6
      },
      targs: createCenteredTopTargs(TOTAL_TARGS),
      bullets: [],
      bursts: [],
      elapsedTime: 0,
      resetFlashTimer: 0
    };
  }

  window.ArcadeMashup.slides.targ = {
    id: 'targ',
    title: 'Targ',
    duration: DEFAULT_SLIDE_DURATION_SEC,
    transition: 'slide-from-right',
    transitionDuration: DEFAULT_TRANSITION_DURATION_SEC,
    stateVarName: 'targState',
    BUILDING_COLS,
    BUILDING_ROWS,
    ROAD_COLS,
    ROAD_ROWS,
    TOTAL_TARGS,
    SLOW_SPEED,
    FAST_SPEED,
    MISSILE_SPEED,
    MAX_BULLETS,
    roadX,
    roadY,
    getBuildingRect,
    drawWummel,
    drawTarg,
    drawMissile,

    mount(mainEl, handoff) {
      if (!window.targState) {
        window.targState = createInitialTargState();
      }
      const state = window.targState;
      const aliveCount = state.targs.filter((t) => t.alive).length;
      if ((handoff && handoff.freshRound) || aliveCount <= TARGET_REMAINING_TARGS) {
        Object.assign(state, createInitialTargState());
      }

      const surface = createHiDPICanvas(mainEl);

      function spawnBurst(nx, ny, color, count = 8) {
        for (let i = 0; i < count; i++) {
          const a = (Math.PI * 2 * i) / count + Math.random() * 0.35;
          const spd = 0.08 + Math.random() * 0.14;
          state.bursts.push({
            x: nx,
            y: ny,
            vx: Math.cos(a) * spd,
            vy: Math.sin(a) * spd,
            size: 0.011 + Math.random() * 0.008,
            life: 0.35,
            maxLife: 0.35,
            color
          });
        }
      }

      function resetAfterPlayerDeath() {
        const w = state.wummel;
        spawnBurst(roadX(w.col), roadY(w.row), COLORS.playerLime, 12);
        sound.beep(130, 0.24, 'sawtooth', 0.055);

        const remainingCount = state.targs.filter((t) => t.alive).length;
        state.targs = createCenteredTopTargs(remainingCount);
        state.wummel = {
          col: 5,
          row: ROAD_ROWS - 1,
          dir: 'L',
          speedMode: 'slow',
          pendingTurn: null,
          lastNodeCol: 5,
          lastNodeRow: ROAD_ROWS - 1,
          wheelPhase: 0,
          invulnTimer: 0.9
        };
        state.bullets = [];
        state.resetFlashTimer = 0.3;
      }

      function applyWummelDirectionInput(reqDir) {
        const w = state.wummel;
        const cur = DIRS[w.dir];
        if (reqDir === w.dir) {
          // Pressing same direction as a slow wummel makes it go fast
          if (w.speedMode === 'slow') {
            w.speedMode = 'fast';
            sound.beep(520, 0.04, 'triangle', 0.03);
          }
          w.pendingTurn = null;
          return;
        }
        if (reqDir === cur.opp) {
          // Opposite direction: fast -> slow; slow -> slow in opposite direction
          if (w.speedMode === 'fast') {
            w.speedMode = 'slow';
            sound.beep(320, 0.04, 'triangle', 0.03);
          } else {
            w.dir = reqDir;
            w.speedMode = 'slow';
            w.lastNodeCol = -1;
            w.lastNodeRow = -1;
            sound.beep(380, 0.04, 'triangle', 0.03);
          }
          w.pendingTurn = null;
          return;
        }
        // Perpendicular 90-degree turn (allowed at any speed)
        w.pendingTurn = reqDir;
        const nc = Math.round(w.col);
        const nr = Math.round(w.row);
        const distToNode = Math.hypot(w.col - nc, w.row - nr);
        const td = DIRS[reqDir];
        if (distToNode <= 0.24 && inRoadBounds(nc + td.dx, nr + td.dy)) {
          w.col = nc;
          w.row = nr;
          w.dir = reqDir;
          w.pendingTurn = null;
          w.lastNodeCol = nc;
          w.lastNodeRow = nr;
        }
      }

      function pickTargDirection(t, idx) {
        const ic = Math.round(t.col);
        const ir = Math.round(t.row);
        const opp = DIRS[t.dir].opp;
        let options = [];
        for (let i = 0; i < DIR_KEYS.length; i++) {
          const dk = DIR_KEYS[i];
          if (dk === opp) continue;
          const d = DIRS[dk];
          if (inRoadBounds(ic + d.dx, ir + d.dy)) {
            options.push(dk);
          }
        }
        if (options.length === 0) {
          // Corner/dead-end fallback
          for (let i = 0; i < DIR_KEYS.length; i++) {
            const dk = DIR_KEYS[i];
            const d = DIRS[dk];
            if (inRoadBounds(ic + d.dx, ir + d.dy)) options.push(dk);
          }
        }
        if (options.length === 1) return options[0];

        if (t.spreadTimer > 0) {
          // Phase 1: spread out across the city away from other Targs
          let bestDir = options[0];
          let bestScore = -Infinity;
          for (let i = 0; i < options.length; i++) {
            const dk = options[i];
            const d = DIRS[dk];
            const nc = ic + d.dx;
            const nr = ir + d.dy;
            let minOtherDist = 99;
            for (let j = 0; j < state.targs.length; j++) {
              if (j === idx || !state.targs[j].alive) continue;
              const dist = Math.hypot(nc - state.targs[j].col, nr - state.targs[j].row);
              if (dist < minOtherDist) minOtherDist = dist;
            }
            // Prefer moving downward off row 0 initially + maximizing spacing from other Targs
            const downwardBonus = nr > ir ? 0.55 : 0;
            const score = minOtherDist + downwardBonus + Math.random() * 0.45;
            if (score > bestScore) {
              bestScore = score;
              bestDir = dk;
            }
          }
          return bestDir;
        }

        // Phase 2: seek the Wummel while avoiding overlapping other Targs along the same street
        const w = state.wummel;
        let bestDir = options[0];
        let bestScore = Infinity;
        for (let i = 0; i < options.length; i++) {
          const dk = options[i];
          const d = DIRS[dk];
          const nc = ic + d.dx;
          const nr = ir + d.dy;
          let crowdPenalty = 0;
          for (let j = 0; j < state.targs.length; j++) {
            if (j === idx || !state.targs[j].alive) continue;
            const other = state.targs[j];
            const distToNext = Math.hypot(nc - other.col, nr - other.row);
            if (distToNext < 0.85) {
              crowdPenalty += other.dir === dk ? 2.6 : 1.1;
            } else if (Math.hypot(ic - other.col, ir - other.row) < 0.5 && other.dir === dk) {
              crowdPenalty += 3.0;
            }
          }
          const dist = Math.hypot(nc - w.col, nr - w.row) + crowdPenalty + Math.random() * 0.35;
          if (dist < bestScore) {
            bestScore = dist;
            bestDir = dk;
          }
        }
        return bestDir;
      }

      function update(dt) {
        state.elapsedTime = (state.elapsedTime || 0) + dt;
        state.resetFlashTimer = Math.max(0, state.resetFlashTimer - dt);

        const w = state.wummel;
        w.invulnTimer = Math.max(0, w.invulnTimer - dt);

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

        // Handle absolute direction presses (Arrow keys or ASWD)
        if (justPressed.ArrowUp || codeJustPressed.KeyW) applyWummelDirectionInput('U');
        else if (justPressed.ArrowDown || codeJustPressed.KeyS) applyWummelDirectionInput('D');
        else if (justPressed.ArrowLeft || codeJustPressed.KeyA) applyWummelDirectionInput('L');
        else if (justPressed.ArrowRight || codeJustPressed.KeyD) applyWummelDirectionInput('R');

        // Fire arrow-shaped missile (Spacebar, max 1 on screen at a time, slightly faster than fast Wummel)
        if (justPressed.Space && state.bullets.length < MAX_BULLETS) {
          const d = DIRS[w.dir];
          state.bullets.push({
            col: d.dy !== 0 ? Math.round(w.col) : w.col + d.dx * 0.25,
            row: d.dx !== 0 ? Math.round(w.row) : w.row + d.dy * 0.25,
            dir: w.dir,
            speed: MISSILE_SPEED
          });
          sound.beep(760, 0.05, 'square', 0.045);
        }

        // Move Wummel continuously along the road grid (never stops!)
        const wSpeed = w.speedMode === 'fast' ? FAST_SPEED : SLOW_SPEED;
        w.wheelPhase += dt * wSpeed * 9;
        const wd = DIRS[w.dir];
        const prevCol = w.col;
        const prevRow = w.row;
        w.col += wd.dx * wSpeed * dt;
        w.row += wd.dy * wSpeed * dt;

        // Detect crossing or reaching an intersection along travel axis
        let hitNode = false;
        let nodeC = Math.round(w.col);
        let nodeR = Math.round(w.row);
        if (wd.dx > 0 && Math.floor(prevCol) < Math.floor(w.col)) {
          nodeC = Math.floor(w.col);
          nodeR = Math.round(w.row);
          hitNode = true;
        } else if (wd.dx < 0 && Math.ceil(prevCol) > Math.ceil(w.col)) {
          nodeC = Math.ceil(w.col);
          nodeR = Math.round(w.row);
          hitNode = true;
        } else if (wd.dy > 0 && Math.floor(prevRow) < Math.floor(w.row)) {
          nodeC = Math.round(w.col);
          nodeR = Math.floor(w.row);
          hitNode = true;
        } else if (wd.dy < 0 && Math.ceil(prevRow) > Math.ceil(w.row)) {
          nodeC = Math.round(w.col);
          nodeR = Math.ceil(w.row);
          hitNode = true;
        }

        // Clamp to edges if reaching outer border
        if (w.col <= 0 && wd.dx < 0) { nodeC = 0; nodeR = Math.round(w.row); hitNode = true; }
        else if (w.col >= ROAD_COLS - 1 && wd.dx > 0) { nodeC = ROAD_COLS - 1; nodeR = Math.round(w.row); hitNode = true; }
        if (w.row <= 0 && wd.dy < 0) { nodeC = Math.round(w.col); nodeR = 0; hitNode = true; }
        else if (w.row >= ROAD_ROWS - 1 && wd.dy > 0) { nodeC = Math.round(w.col); nodeR = ROAD_ROWS - 1; hitNode = true; }

        if (hitNode && (nodeC !== w.lastNodeCol || nodeR !== w.lastNodeRow)) {
          nodeC = Math.max(0, Math.min(ROAD_COLS - 1, nodeC));
          nodeR = Math.max(0, Math.min(ROAD_ROWS - 1, nodeR));
          const canContinue = inRoadBounds(nodeC + wd.dx, nodeR + wd.dy);

          // Execute queued 90-degree turn if valid
          if (w.pendingTurn) {
            const pd = DIRS[w.pendingTurn];
            if (inRoadBounds(nodeC + pd.dx, nodeR + pd.dy)) {
              w.col = nodeC;
              w.row = nodeR;
              w.dir = w.pendingTurn;
              w.pendingTurn = null;
              w.lastNodeCol = nodeC;
              w.lastNodeRow = nodeR;
            } else if (!canContinue) {
              w.pendingTurn = null;
            }
          }

          // If reached edge of board without turning, randomly turn to an available direction
          const curD = DIRS[w.dir];
          if (!inRoadBounds(nodeC + curD.dx, nodeR + curD.dy)) {
            w.col = nodeC;
            w.row = nodeR;
            const opp = curD.opp;
            const perpOptions = DIR_KEYS.filter((dk) => {
              if (dk === w.dir || dk === opp) return false;
              const d = DIRS[dk];
              return inRoadBounds(nodeC + d.dx, nodeR + d.dy);
            });
            const pool = perpOptions.length > 0 ? perpOptions : [opp];
            w.dir = pool[Math.floor(Math.random() * pool.length)];
            w.lastNodeCol = nodeC;
            w.lastNodeRow = nodeR;
          }
        }

        // Keep exact alignment on orthogonal road axis
        if (DIRS[w.dir].dx !== 0) w.row = Math.round(w.row);
        if (DIRS[w.dir].dy !== 0) w.col = Math.round(w.col);
        w.col = Math.max(0, Math.min(ROAD_COLS - 1, w.col));
        w.row = Math.max(0, Math.min(ROAD_ROWS - 1, w.row));

        // Update bullets (fly until hitting a Targ or exiting board edges)
        for (let bi = state.bullets.length - 1; bi >= 0; bi--) {
          const b = state.bullets[bi];
          const bd = DIRS[b.dir];
          b.col += bd.dx * b.speed * dt;
          b.row += bd.dy * b.speed * dt;

          if (b.col < -0.3 || b.col > ROAD_COLS - 0.7 || b.row < -0.3 || b.row > ROAD_ROWS - 0.7) {
            state.bullets.splice(bi, 1);
            continue;
          }

          let hitTarg = false;
          for (let ti = 0; ti < state.targs.length; ti++) {
            const t = state.targs[ti];
            if (!t.alive) continue;
            if (Math.hypot(b.col - t.col, b.row - t.row) < 0.42) {
              t.alive = false;
              hitTarg = true;
              spawnBurst(roadX(t.col), roadY(t.row), COLORS.brightRed, 10);
              sound.beep(580, 0.09, 'sawtooth', 0.05);
              break;
            }
          }
          if (hitTarg) {
            state.bullets.splice(bi, 1);
          }
        }

        // Update Targs: start slower than slow Wummel (0.72) and gradually speed up (up to 1.48)
        const aliveTargs = state.targs.filter((t) => t.alive);
        const killedFrac = (TOTAL_TARGS - aliveTargs.length) / TOTAL_TARGS;
        const timeRamp = Math.min(1, state.elapsedTime / 45);
        const targSpeed = Math.min(SLOW_SPEED * 0.90, 0.72 + timeRamp * 0.42 + killedFrac * 0.36);

        for (let ti = 0; ti < state.targs.length; ti++) {
          const t = state.targs[ti];
          if (!t.alive) continue;
          t.spreadTimer = Math.max(0, t.spreadTimer - dt);

          const td = DIRS[t.dir];
          const pCol = t.col;
          const pRow = t.row;
          const mySpeed = Math.min(SLOW_SPEED * 0.94, targSpeed * (t.speedFactor || 1));
          t.col += td.dx * mySpeed * dt;
          t.row += td.dy * mySpeed * dt;

          let reachedNode = false;
          let nc = Math.round(t.col);
          let nr = Math.round(t.row);
          if (td.dx > 0 && Math.floor(pCol) < Math.floor(t.col)) { nc = Math.floor(t.col); reachedNode = true; }
          else if (td.dx < 0 && Math.ceil(pCol) > Math.ceil(t.col)) { nc = Math.ceil(t.col); reachedNode = true; }
          else if (td.dy > 0 && Math.floor(pRow) < Math.floor(t.row)) { nr = Math.floor(t.row); reachedNode = true; }
          else if (td.dy < 0 && Math.ceil(pRow) > Math.ceil(t.row)) { nr = Math.ceil(t.row); reachedNode = true; }

          if (t.col <= 0 && td.dx < 0) { nc = 0; reachedNode = true; }
          else if (t.col >= ROAD_COLS - 1 && td.dx > 0) { nc = ROAD_COLS - 1; reachedNode = true; }
          if (t.row <= 0 && td.dy < 0) { nr = 0; reachedNode = true; }
          else if (t.row >= ROAD_ROWS - 1 && td.dy > 0) { nr = ROAD_ROWS - 1; reachedNode = true; }

          if (reachedNode && (nc !== t.lastNodeCol || nr !== t.lastNodeRow)) {
            nc = Math.max(0, Math.min(ROAD_COLS - 1, nc));
            nr = Math.max(0, Math.min(ROAD_ROWS - 1, nr));
            t.col = nc;
            t.row = nr;
            t.dir = pickTargDirection(t, ti);
            t.lastNodeCol = nc;
            t.lastNodeRow = nr;
          }

          if (DIRS[t.dir].dx !== 0) t.row = Math.round(t.row);
          if (DIRS[t.dir].dy !== 0) t.col = Math.round(t.col);
          t.col = Math.max(0, Math.min(ROAD_COLS - 1, t.col));
          t.row = Math.max(0, Math.min(ROAD_ROWS - 1, t.row));

          // Check Targ touching Wummel -> player dies & board resets with remaining Targs at top center
          if (w.invulnTimer <= 0 && Math.hypot(t.col - w.col, t.row - w.row) < 0.36) {
            resetAfterPlayerDeath();
            break;
          }
        }
      }

      function render() {
        const { ctx } = surface;
        const { width, height } = surface.getSize();

        ctx.fillStyle = COLORS.bgMain;
        ctx.fillRect(0, 0, width, height);

        // Bright green outer border frame (#00FF00 matching Slide 13)
        ctx.save();
        ctx.strokeStyle = COLORS.frogGreen;
        ctx.lineWidth = 2.2;
        ctx.strokeRect(width * 0.008, height * 0.014, width * 0.984, height * 0.972);
        ctx.restore();

        // 9 x 5 grid of green Targ building squares (#93C47D matching Slide 13)
        for (let br = 0; br < BUILDING_ROWS; br++) {
          for (let bc = 0; bc < BUILDING_COLS; bc++) {
            const rect = getBuildingRect(bc, br);
            const x = rect.x * width;
            const y = rect.y * height;
            const w = rect.w * width;
            const h = rect.h * height;
            drawPolygon(
              ctx,
              [[x, y], [x + w, y], [x + w, y + h], [x, y + h]],
              COLORS.tempestWeb,
              COLORS.strokeDark,
              1
            );
          }
        }

        // Arrow-shaped missile (#EEFF41 matching updated Slide 20)
        const missileSize = height * 0.046;
        for (let i = 0; i < state.bullets.length; i++) {
          const b = state.bullets[i];
          drawMissile(ctx, roadX(b.col) * width, roadY(b.row) * height, missileSize, DIRS[b.dir].angle);
        }

        // Red Targ enemies (#FF0000 matching Slide 11)
        const targSize = height * 0.068;
        for (let i = 0; i < state.targs.length; i++) {
          const t = state.targs[i];
          if (!t.alive) continue;
          drawTarg(ctx, roadX(t.col) * width, roadY(t.row) * height, targSize, DIRS[t.dir].angle);
        }

        // Explosion bursts
        for (let i = 0; i < state.bursts.length; i++) {
          const b = state.bursts[i];
          const alpha = Math.max(0, b.life / b.maxLife);
          const r = b.size * height * alpha;
          const cx = b.x * width;
          const cy = b.y * height;
          ctx.save();
          ctx.globalAlpha = alpha;
          drawPolygon(ctx, [[cx, cy - r], [cx + r, cy], [cx, cy + r], [cx - r, cy]], b.color, null, 0);
          ctx.restore();
        }

        // Yellow Wummel player car with 4 black tires
        const w = state.wummel;
        const blinkOff = w.invulnTimer > 0 && Math.floor(w.invulnTimer * 16) % 2 === 0;
        if (!blinkOff) {
          drawWummel(
            ctx,
            roadX(w.col) * width,
            roadY(w.row) * height,
            height * 0.062,
            DIRS[w.dir].angle,
            w.speedMode,
            w.wheelPhase
          );
        }

        // Brief flash on death reset
        if (state.resetFlashTimer > 0) {
          ctx.save();
          ctx.fillStyle = `rgba(255, 0, 0, ${(state.resetFlashTimer * 0.65).toFixed(3)})`;
          ctx.fillRect(0, 0, width, height);
          ctx.restore();
        }
      }

      return {
        update,
        getProgress() {
          const alive = state.targs.filter((t) => t.alive).length;
          const completed = alive <= TARGET_REMAINING_TARGS;
          const needed = TOTAL_TARGS - TARGET_REMAINING_TARGS;
          return {
            progress: completed ? 1 : Math.max(0, Math.min(1, (TOTAL_TARGS - alive) / needed)),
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
