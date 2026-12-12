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

  const BOX = { x: 0.058, y: 0.088, w: 0.896, h: 0.852 };
  const GW = 96;
  const GH = 56;
  const QIX_MIN_X = 1.0;
  const QIX_MAX_X = GW - 2.0;
  const QIX_MIN_Y = 1.0;
  const QIX_MAX_Y = GH - 2.0;
  // Cell codes: 0=unclaimed, 1=border, 2=#3C78D8, 3=#A4C2F4, 4=#3D85C6 (Slide 10 blue palette), 9=active stix
  const CLAIM_COLORS = {
    2: '#3C78D8',
    3: '#A4C2F4',
    4: '#3D85C6'
  };
  const TARGET_CLAIM_FRACTION = 0.75;

  function computeClaimedFraction(cells) {
    let claimed = 0;
    const totalInterior = (GW - 2) * (GH - 2);
    for (let y = 1; y < GH - 1; y++) {
      for (let x = 1; x < GW - 1; x++) {
        const v = cells[y * GW + x];
        if (v >= 2 && v <= 4) claimed++;
      }
    }
    return claimed / totalInterior;
  }

  function createEmptyGrid() {
    const cells = new Array(GW * GH).fill(0);
    for (let x = 0; x < GW; x++) {
      cells[x] = 1;
      cells[(GH - 1) * GW + x] = 1;
    }
    for (let y = 0; y < GH; y++) {
      cells[y * GW] = 1;
      cells[y * GW + (GW - 1)] = 1;
    }
    return cells;
  }

  function createInitialState() {
    const cells = createEmptyGrid();
    // Seed 3 small starter claimed rectangles in bottom-left matching Slide 16's look!
    const fillRect = (x0, y0, x1, y1, val) => {
      for (let y = y0; y <= y1; y++) {
        for (let x = x0; x <= x1; x++) {
          if (x > 0 && x < GW - 1 && y > 0 && y < GH - 1) {
            cells[y * GW + x] = val;
          }
        }
      }
    };
    fillRect(1, 38, 16, GH - 2, 2);
    fillRect(9, 25, 16, 37, 3);
    fillRect(17, 30, 27, GH - 2, 4);

    const startFrac = computeClaimedFraction(cells);
    const topCenterX = Math.floor(GW / 2);

    return {
      cells,
      player: {
        x: topCenterX,
        y: 0,
        startX: topCenterX,
        startY: 0,
        drawing: false,
        slowDraw: false,
        moveAccum: 0,
        trail: [],
        invulnTimer: 0.9
      },
      qix: {
        x1: GW * 0.62,
        y1: GH * 0.28,
        vx1: 18,
        vy1: -14,
        x2: GW * 0.80,
        y2: GH * 0.48,
        vx2: -15,
        vy2: 16,
        history: [],
        histTimer: 0
      },
      sparx: [
        { pos: 0.15, speed: 0.14 },
        { pos: 0.65, speed: -0.14 }
      ],
      colorToggle: 0,
      bursts: [],
      claimedFraction: startFrac,
      initialClaimedFraction: startFrac,
      roundCompleted: false,
      winFlashTimer: 0
    };
  }

  function cellAt(cells, x, y) {
    if (x < 0 || x >= GW || y < 0 || y >= GH) return 1;
    return cells[y * GW + x];
  }

  function isSafeEdgeCell(cells, x, y) {
    const v = cellAt(cells, x, y);
    if (v === 0 || v === 9) return false;
    // Safe edge cell must be adjacent (8-way) to at least one unclaimed cell
    for (let dy = -1; dy <= 1; dy++) {
      for (let dx = -1; dx <= 1; dx++) {
        if (dx === 0 && dy === 0) continue;
        const nx = x + dx;
        const ny = y + dy;
        if (nx >= 0 && nx < GW && ny >= 0 && ny < GH && cells[ny * GW + nx] === 0) {
          return true;
        }
      }
    }
    return false;
  }

  function isPlayableEdgeCell(cells, x, y) {
    if (!isSafeEdgeCell(cells, x, y)) return false;
    // Must have at least one valid 4-way cardinal move (into unclaimed space or onto a safe edge)
    const dirs = [[1, 0], [-1, 0], [0, 1], [0, -1]];
    for (let i = 0; i < 4; i++) {
      const nx = x + dirs[i][0];
      const ny = y + dirs[i][1];
      if (nx < 0 || nx >= GW || ny < 0 || ny >= GH) continue;
      if (cells[ny * GW + nx] === 0 || isSafeEdgeCell(cells, nx, ny)) {
        return true;
      }
    }
    return false;
  }

  function findNearestPlayableEdgeCell(cells, fromX, fromY) {
    // Find the closest border/claimed cell directly 4-way adjacent to the open unclaimed region
    let bestX = fromX;
    let bestY = fromY;
    let bestDistSq = Infinity;
    let found = false;

    for (let y = 0; y < GH; y++) {
      for (let x = 0; x < GW; x++) {
        const v = cells[y * GW + x];
        if (v < 1 || v > 4) continue;
        let touchesUnclaimed4Way = false;
        if (x > 0 && cells[y * GW + (x - 1)] === 0) touchesUnclaimed4Way = true;
        else if (x < GW - 1 && cells[y * GW + (x + 1)] === 0) touchesUnclaimed4Way = true;
        else if (y > 0 && cells[(y - 1) * GW + x] === 0) touchesUnclaimed4Way = true;
        else if (y < GH - 1 && cells[(y + 1) * GW + x] === 0) touchesUnclaimed4Way = true;
        if (!touchesUnclaimed4Way) continue;

        const dSq = (x - fromX) * (x - fromX) + (y - fromY) * (y - fromY);
        if (dSq < bestDistSq) {
          bestDistSq = dSq;
          bestX = x;
          bestY = y;
          found = true;
        }
      }
    }
    return found ? { x: bestX, y: bestY } : { x: fromX, y: fromY };
  }

  // Distance from grid point (px, py) to segment (x1,y1)-(x2,y2)
  function pointToSegDistSq(px, py, x1, y1, x2, y2) {
    const dx = x2 - x1;
    const dy = y2 - y1;
    const lenSq = dx * dx + dy * dy;
    if (lenSq < 0.0001) return (px - x1) * (px - x1) + (py - y1) * (py - y1);
    const t = Math.max(0, Math.min(1, ((px - x1) * dx + (py - y1) * dy) / lenSq));
    const projX = x1 + t * dx;
    const projY = y1 + t * dy;
    return (px - projX) * (px - projX) + (py - projY) * (py - projY);
  }

  // Map perimeter fraction [0..1) around outer green border to (x, y) grid coords
  function perimeterPoint(t) {
    const p = ((t % 1) + 1) % 1;
    const perim = 2 * (GW - 1) + 2 * (GH - 1);
    let d = p * perim;
    if (d < GW - 1) return { x: d, y: 0 };
    d -= GW - 1;
    if (d < GH - 1) return { x: GW - 1, y: d };
    d -= GH - 1;
    if (d < GW - 1) return { x: GW - 1 - d, y: GH - 1 };
    d -= GW - 1;
    return { x: 0, y: GH - 1 - d };
  }

  window.ArcadeMashup.slides.qix = {
    id: 'qix',
    title: 'Qix',
    duration: DEFAULT_SLIDE_DURATION_SEC,
    transition: 'slide-from-right',
    transitionDuration: DEFAULT_TRANSITION_DURATION_SEC,
    stateVarName: 'qixState',
    BOX,
    GW,
    GH,
    CLAIM_COLORS,
    createEmptyGrid,

    mount(mainEl, handoff) {
      if (!window.qixState) {
        window.qixState = createInitialState();
      }
      const state = window.qixState;

      if (handoff && Array.isArray(handoff.prefilledCells)) {
        const fresh = createInitialState();
        fresh.cells = handoff.prefilledCells.slice();
        const frac = computeClaimedFraction(fresh.cells);
        fresh.claimedFraction = frac;
        fresh.initialClaimedFraction = frac;
        fresh.roundCompleted = false;
        fresh.winFlashTimer = 0;
        Object.assign(state, fresh);
      } else if (state.roundCompleted) {
        Object.assign(state, createInitialState());
      } else {
        const frac = computeClaimedFraction(state.cells);
        state.claimedFraction = frac;
        if (typeof state.initialClaimedFraction !== 'number') {
          state.initialClaimedFraction = frac;
        }
      }

      const surface = createHiDPICanvas(mainEl);

      function spawnBurst(gx, gy, color, count = 8) {
        const nx = BOX.x + (gx / (GW - 1)) * BOX.w;
        const ny = BOX.y + (gy / (GH - 1)) * BOX.h;
        for (let i = 0; i < count; i++) {
          const a = (Math.PI * 2 * i) / count + Math.random() * 0.3;
          const spd = 0.08 + Math.random() * 0.12;
          state.bursts.push({
            x: nx, y: ny,
            vx: Math.cos(a) * spd,
            vy: Math.sin(a) * spd,
            life: 0.36,
            maxLife: 0.36,
            color
          });
        }
      }

      function cancelStixAndReset() {
        const p = state.player;
        spawnBurst(p.x, p.y, COLORS.playerLime, 10);
        for (let i = 0; i < p.trail.length; i++) {
          const [tx, ty] = p.trail[i];
          if (state.cells[ty * GW + tx] === 9) {
            state.cells[ty * GW + tx] = 0;
          }
        }
        p.trail = [];
        p.drawing = false;
        p.x = p.startX;
        p.y = p.startY;
        if (!isPlayableEdgeCell(state.cells, p.x, p.y)) {
          const safe = findNearestPlayableEdgeCell(state.cells, p.x, p.y);
          p.x = safe.x;
          p.y = safe.y;
        }
        p.invulnTimer = 1.2;
        sound.beep(150, 0.2, 'sawtooth', 0.05);
      }

      function completeStix() {
        const p = state.player;
        const cells = state.cells;
        const fillCode = p.slowDraw ? 3 : (state.colorToggle++ % 2 === 0 ? 4 : 2);

        // Convert active Stix trail into claimed boundary
        for (let i = 0; i < p.trail.length; i++) {
          const [tx, ty] = p.trail[i];
          cells[ty * GW + tx] = fillCode;
        }
        p.trail = [];
        p.drawing = false;

        // Find an unclaimed seed cell near the Qix center
        const q = state.qix;
        let seedX = Math.max(1, Math.min(GW - 2, Math.round((q.x1 + q.x2) / 2)));
        let seedY = Math.max(1, Math.min(GH - 2, Math.round((q.y1 + q.y2) / 2)));
        if (cells[seedY * GW + seedX] !== 0) {
          // Search outward for nearest unclaimed cell
          let found = false;
          for (let rad = 1; rad < Math.max(GW, GH) && !found; rad++) {
            for (let dy = -rad; dy <= rad && !found; dy++) {
              for (let dx = -rad; dx <= rad && !found; dx++) {
                const nx = seedX + dx;
                const ny = seedY + dy;
                if (nx > 0 && nx < GW - 1 && ny > 0 && ny < GH - 1 && cells[ny * GW + nx] === 0) {
                  seedX = nx;
                  seedY = ny;
                  found = true;
                }
              }
            }
          }
        }

        // BFS flood-fill from Qix's side to identify remaining unclaimed area
        const reachable = new Uint8Array(GW * GH);
        const queue = [];
        if (cells[seedY * GW + seedX] === 0) {
          const startIdx = seedY * GW + seedX;
          reachable[startIdx] = 1;
          queue.push(startIdx);
        }
        let head = 0;
        while (head < queue.length) {
          const idx = queue[head++];
          const cx = idx % GW;
          const cy = (idx - cx) / GW;
          const neighbors = [
            [cx + 1, cy], [cx - 1, cy], [cx, cy + 1], [cx, cy - 1]
          ];
          for (let i = 0; i < 4; i++) {
            const nx = neighbors[i][0];
            const ny = neighbors[i][1];
            if (nx > 0 && nx < GW - 1 && ny > 0 && ny < GH - 1) {
              const nIdx = ny * GW + nx;
              if (!reachable[nIdx] && cells[nIdx] === 0) {
                reachable[nIdx] = 1;
                queue.push(nIdx);
              }
            }
          }
        }

        // Every unclaimed cell NOT reachable by Qix becomes claimed!
        let claimedCount = 0;
        const totalInterior = (GW - 2) * (GH - 2);
        for (let y = 1; y < GH - 1; y++) {
          for (let x = 1; x < GW - 1; x++) {
            const idx = y * GW + x;
            if (cells[idx] === 0 && !reachable[idx]) {
              cells[idx] = fillCode;
            }
            if (cells[idx] >= 2 && cells[idx] <= 4) {
              claimedCount++;
            }
          }
        }

        // Keep both Qix endpoints safely inside unclaimed space and drop any history overlapping claimed cells
        if (cellAt(cells, Math.round(q.x1), Math.round(q.y1)) !== 0) {
          q.x1 = seedX;
          q.y1 = seedY;
        }
        if (cellAt(cells, Math.round(q.x2), Math.round(q.y2)) !== 0) {
          q.x2 = seedX;
          q.y2 = seedY;
        }
        q.history = q.history.filter(
          (seg) => !segmentTouchesBlocked(cells, seg[0], seg[1], seg[2], seg[3])
        );

        sound.beep(p.slowDraw ? 740 : 580, 0.11, 'triangle', 0.055);

        // Update claimed fraction; >= 75% completes the round (do NOT start a new round)
        state.claimedFraction = claimedCount / totalInterior;
        if (state.claimedFraction >= TARGET_CLAIM_FRACTION) {
          state.roundCompleted = true;
          state.winFlashTimer = 0.30;
          sound.beep(880, 0.2, 'triangle', 0.06);
        } else if (!isPlayableEdgeCell(cells, p.x, p.y)) {
          // If finishing the box embedded the player inside completed boxes, move them to the nearest active edge!
          const safe = findNearestPlayableEdgeCell(cells, p.x, p.y);
          p.x = safe.x;
          p.y = safe.y;
          p.startX = safe.x;
          p.startY = safe.y;
          spawnBurst(p.x, p.y, COLORS.playerLime, 6);
        }
      }

      function isBlockedForQix(cells, x, y) {
        if (x < QIX_MIN_X || x > QIX_MAX_X || y < QIX_MIN_Y || y > QIX_MAX_Y) {
          return true;
        }
        const ix = Math.round(x);
        const iy = Math.round(y);
        if (ix <= 0 || ix >= GW - 1 || iy <= 0 || iy >= GH - 1) return true;
        const v = cells[iy * GW + ix];
        return v >= 1 && v <= 4;
      }

      function segmentTouchesBlocked(cells, x1, y1, x2, y2) {
        const steps = Math.max(8, Math.ceil(Math.hypot(x2 - x1, y2 - y1) * 2));
        for (let i = 0; i <= steps; i++) {
          const t = i / steps;
          if (isBlockedForQix(cells, x1 + (x2 - x1) * t, y1 + (y2 - y1) * t)) {
            return true;
          }
        }
        return false;
      }

      function stepQixEndpoint(x, y, vx, vy, dt) {
        let nx = x + vx * dt;
        let ny = y + vy * dt;

        // Bounce off outer green border AND completed areas (including diagonal corners!)
        if (isBlockedForQix(state.cells, nx, y)) {
          vx = -vx;
          nx = x;
        }
        if (isBlockedForQix(state.cells, nx, ny)) {
          vy = -vy;
          ny = y;
        }
        if (isBlockedForQix(state.cells, nx, ny)) {
          vx = -vx;
          vy = -vy;
          nx = x;
          ny = y;
        }

        // Subtle organic drift while maintaining lively Qix speed (no gravity)
        vx += (Math.random() - 0.5) * 18 * dt;
        vy += (Math.random() - 0.5) * 18 * dt;
        const spd = Math.hypot(vx, vy) || 1;
        const targetSpd = Math.max(15, Math.min(26, spd));
        vx = (vx / spd) * targetSpd;
        vy = (vy / spd) * targetSpd;

        // Safety clamp matched to exact bounce bounds with guaranteed inward velocity
        if (nx <= QIX_MIN_X) { nx = QIX_MIN_X; vx = Math.abs(vx); }
        else if (nx >= QIX_MAX_X) { nx = QIX_MAX_X; vx = -Math.abs(vx); }
        if (ny <= QIX_MIN_Y) { ny = QIX_MIN_Y; vy = Math.abs(vy); }
        else if (ny >= QIX_MAX_Y) { ny = QIX_MAX_Y; vy = -Math.abs(vy); }

        return { x: nx, y: ny, vx, vy };
      }

      function update(dt) {
        if (state.roundCompleted) {
          state.winFlashTimer = Math.max(0, state.winFlashTimer - dt);
          return;
        }

        const p = state.player;
        p.invulnTimer = Math.max(0, p.invulnTimer - dt);

        // Safeguard: ensure the player can never remain embedded inside completed boxes
        if (!p.drawing && !isPlayableEdgeCell(state.cells, p.x, p.y)) {
          const safe = findNearestPlayableEdgeCell(state.cells, p.x, p.y);
          p.x = safe.x;
          p.y = safe.y;
        }

        // Read single cardinal movement direction (Arrow keys or WASD)
        let dx = 0;
        let dy = 0;
        if (keys.ArrowLeft || codeDown.KeyA) dx = -1;
        else if (keys.ArrowRight || codeDown.KeyD) dx = 1;
        else if (keys.ArrowUp || codeDown.KeyW) dy = -1;
        else if (keys.ArrowDown || codeDown.KeyS) dy = 1;

        const cellsPerSec = p.drawing && keys.Space ? 18 : 30;
        if (dx !== 0 || dy !== 0) {
          p.moveAccum += cellsPerSec * dt;
          while (p.moveAccum >= 1) {
            p.moveAccum -= 1;
            const nx = p.x + dx;
            const ny = p.y + dy;
            if (nx < 0 || nx >= GW || ny < 0 || ny >= GH) break;

            const destVal = state.cells[ny * GW + nx];
            if (!p.drawing) {
              if (isSafeEdgeCell(state.cells, nx, ny)) {
                p.x = nx;
                p.y = ny;
              } else if (destVal === 0) {
                // Step off safe border into unclaimed space -> begin drawing Stix!
                p.startX = p.x;
                p.startY = p.y;
                p.drawing = true;
                p.slowDraw = keys.Space;
                p.trail = [[nx, ny]];
                state.cells[ny * GW + nx] = 9;
                p.x = nx;
                p.y = ny;
                sound.beep(420, 0.03, 'square', 0.025);
              }
            } else {
              if (keys.Space) p.slowDraw = true;
              if (destVal === 0) {
                state.cells[ny * GW + nx] = 9;
                p.trail.push([nx, ny]);
                p.x = nx;
                p.y = ny;
              } else if (destVal >= 1 && destVal <= 4) {
                // Reconnected Stix to safe border/claimed territory -> claim area!
                p.x = nx;
                p.y = ny;
                completeStix();
                break;
              }
            }
          }
        } else {
          p.moveAccum = 0;
        }

        // Update Qix animated blue line group (bounces off outer walls AND completed areas!)
        const q = state.qix;
        const prevX1 = q.x1, prevY1 = q.y1, prevX2 = q.x2, prevY2 = q.y2;
        const prevVx1 = q.vx1, prevVy1 = q.vy1, prevVx2 = q.vx2, prevVy2 = q.vy2;
        const e1 = stepQixEndpoint(q.x1, q.y1, q.vx1, q.vy1, dt);
        const e2 = stepQixEndpoint(q.x2, q.y2, q.vx2, q.vy2, dt);

        // Ensure the entire connecting line segment stays outside completed areas
        if (segmentTouchesBlocked(state.cells, e1.x, e1.y, e2.x, e2.y)) {
          const ok1 = !segmentTouchesBlocked(state.cells, e1.x, e1.y, prevX2, prevY2);
          const ok2 = !segmentTouchesBlocked(state.cells, prevX1, prevY1, e2.x, e2.y);
          if (ok1 && !ok2) {
            q.x1 = e1.x; q.y1 = e1.y; q.vx1 = e1.vx; q.vy1 = e1.vy;
            q.x2 = prevX2; q.y2 = prevY2; q.vx2 = -prevVx2; q.vy2 = -prevVy2;
          } else if (ok2 && !ok1) {
            q.x1 = prevX1; q.y1 = prevY1; q.vx1 = -prevVx1; q.vy1 = -prevVy1;
            q.x2 = e2.x; q.y2 = e2.y; q.vx2 = e2.vx; q.vy2 = e2.vy;
          } else {
            const deflect = (vx, vy) => {
              const a = Math.atan2(-vy, -vx) + (Math.random() - 0.5) * 0.55;
              const spd = Math.max(15, Math.min(26, Math.hypot(vx, vy) || 18));
              return [Math.cos(a) * spd, Math.sin(a) * spd];
            };
            const [nvx1, nvy1] = deflect(prevVx1, prevVy1);
            const [nvx2, nvy2] = deflect(prevVx2, prevVy2);
            q.x1 = prevX1; q.y1 = prevY1; q.vx1 = nvx1; q.vy1 = nvy1;
            q.x2 = prevX2; q.y2 = prevY2; q.vx2 = nvx2; q.vy2 = nvy2;
          }
        } else {
          q.x1 = e1.x; q.y1 = e1.y; q.vx1 = e1.vx; q.vy1 = e1.vy;
          q.x2 = e2.x; q.y2 = e2.y; q.vx2 = e2.vx; q.vy2 = e2.vy;
        }

        // Keep the two Qix endpoints at a lively stick length (~8..26 grid cells) without entering claimed cells
        const d12 = Math.hypot(q.x2 - q.x1, q.y2 - q.y1) || 1;
        if (d12 > 26) {
          const pull = (d12 - 26) * 0.25;
          const candX2 = q.x2 - ((q.x2 - q.x1) / d12) * pull;
          const candY2 = q.y2 - ((q.y2 - q.y1) / d12) * pull;
          if (!segmentTouchesBlocked(state.cells, q.x1, q.y1, candX2, candY2)) {
            q.x2 = candX2;
            q.y2 = candY2;
          }
        } else if (d12 < 8) {
          const push = (8 - d12) * 0.25;
          const candX2 = q.x2 + ((q.x2 - q.x1) / d12) * push;
          const candY2 = q.y2 + ((q.y2 - q.y1) / d12) * push;
          if (!segmentTouchesBlocked(state.cells, q.x1, q.y1, candX2, candY2)) {
            q.x2 = candX2;
            q.y2 = candY2;
          }
        }

        q.histTimer += dt;
        if (q.histTimer >= 0.04) {
          q.histTimer = 0;
          q.history.push([q.x1, q.y1, q.x2, q.y2]);
          if (q.history.length > 7) q.history.shift();
        }

        // Kill player (cancel line-in-progress & grant another life) if ANY blue Qix line touches the active Stix!
        if (p.drawing && p.trail.length > 0) {
          const qixLines = [[q.x1, q.y1, q.x2, q.y2], ...q.history];
          let hitTrail = false;
          for (let li = 0; li < qixLines.length && !hitTrail; li++) {
            const [lx1, ly1, lx2, ly2] = qixLines[li];
            for (let i = 0; i < p.trail.length; i++) {
              const [tx, ty] = p.trail[i];
              if (pointToSegDistSq(tx, ty, lx1, ly1, lx2, ly2) <= 2.4) {
                hitTrail = true;
                break;
              }
            }
          }
          if (hitTrail) {
            cancelStixAndReset();
          }
        }

        // Update perimeter Sparx
        for (let i = 0; i < state.sparx.length; i++) {
          const sp = state.sparx[i];
          sp.pos = (sp.pos + sp.speed * dt + 1) % 1;
          const pt = perimeterPoint(sp.pos);
          if (!p.drawing && p.invulnTimer <= 0 && Math.hypot(pt.x - p.x, pt.y - p.y) < 1.8) {
            spawnBurst(p.x, p.y, COLORS.playerLime, 8);
            p.invulnTimer = 1.4;
            sound.beep(170, 0.16, 'sawtooth', 0.045);
          }
        }

        // Update bursts
        for (let i = state.bursts.length - 1; i >= 0; i--) {
          const b = state.bursts[i];
          b.life -= dt;
          if (b.life <= 0) state.bursts.splice(i, 1);
          else { b.x += b.vx * dt; b.y += b.vy * dt; }
        }
      }

      function render() {
        const { ctx } = surface;
        const { width, height } = surface.getSize();

        ctx.fillStyle = COLORS.bgMain;
        ctx.fillRect(0, 0, width, height);

        const bx = BOX.x * width;
        const by = BOX.y * height;
        const bw = BOX.w * width;
        const bh = BOX.h * height;
        const cw = bw / (GW - 1);
        const ch = bh / (GH - 1);

        // Render claimed territory runs (fast horizontal scanline batching!)
        for (let y = 1; y < GH - 1; y++) {
          let x = 1;
          while (x < GW - 1) {
            const v = state.cells[y * GW + x];
            if (v >= 2 && v <= 4) {
              let xEnd = x + 1;
              while (xEnd < GW - 1 && state.cells[y * GW + xEnd] === v) xEnd++;
              ctx.fillStyle = CLAIM_COLORS[v];
              ctx.fillRect(
                bx + (x - 0.5) * cw,
                by + (y - 0.5) * ch,
                (xEnd - x) * cw + 0.6,
                ch + 0.6
              );
              x = xEnd;
            } else {
              x++;
            }
          }
        }

        // Crisp dark edges separating claimed polygons from unclaimed space
        ctx.fillStyle = COLORS.strokeDark;
        for (let y = 1; y < GH - 1; y++) {
          for (let x = 1; x < GW - 1; x++) {
            const v = state.cells[y * GW + x];
            if (v >= 2 && v <= 4) {
              if (state.cells[y * GW + (x + 1)] !== v) {
                ctx.fillRect(bx + (x + 0.5) * cw - 0.7, by + (y - 0.5) * ch, 1.5, ch + 0.5);
              }
              if (state.cells[(y + 1) * GW + x] !== v) {
                ctx.fillRect(bx + (x - 0.5) * cw, by + (y + 0.5) * ch - 0.7, cw + 0.5, 1.5);
              }
            }
          }
        }

        // Bright green outer border box (#00FF00 matching Slide 16)
        ctx.strokeStyle = COLORS.frogGreen;
        ctx.lineWidth = 2.2;
        ctx.strokeRect(bx, by, bw, bh);

        // Active yellow Stix trail (#EEFF41 matching Slide 16)
        const p = state.player;
        if (p.drawing && p.trail.length > 0) {
          ctx.save();
          ctx.strokeStyle = COLORS.playerLime;
          ctx.lineWidth = 2.6;
          ctx.beginPath();
          ctx.moveTo(bx + p.startX * cw, by + p.startY * ch);
          for (let i = 0; i < p.trail.length; i++) {
            ctx.lineTo(bx + p.trail[i][0] * cw, by + p.trail[i][1] * ch);
          }
          ctx.stroke();
          ctx.restore();
        }

        // The Qix: blue oscillating fan of trailing sticks (#4A86E8 matching Slide 16)
        const q = state.qix;
        ctx.save();
        ctx.lineWidth = 2.2;
        for (let i = 0; i < q.history.length; i++) {
          const seg = q.history[i];
          const alpha = 0.35 + (0.65 * (i + 1)) / (q.history.length + 1);
          ctx.strokeStyle = COLORS.frogBlue;
          ctx.globalAlpha = alpha;
          ctx.beginPath();
          ctx.moveTo(bx + seg[0] * cw, by + seg[1] * ch);
          ctx.lineTo(bx + seg[2] * cw, by + seg[3] * ch);
          ctx.stroke();
        }
        ctx.globalAlpha = 1;
        ctx.strokeStyle = COLORS.frogBlue;
        ctx.beginPath();
        ctx.moveTo(bx + q.x1 * cw, by + q.y1 * ch);
        ctx.lineTo(bx + q.x2 * cw, by + q.y2 * ch);
        ctx.stroke();
        ctx.restore();

        // Perimeter Sparx
        for (let i = 0; i < state.sparx.length; i++) {
          const pt = perimeterPoint(state.sparx[i].pos);
          const sx = bx + pt.x * cw;
          const sy = by + pt.y * ch;
          const sr = Math.max(5, height * 0.011);
          drawPolygon(
            ctx,
            [[sx, sy - sr], [sx + sr, sy], [sx, sy + sr], [sx - sr, sy]],
            COLORS.white,
            COLORS.brightRed,
            1.4
          );
        }

        // Bursts
        for (let i = 0; i < state.bursts.length; i++) {
          const b = state.bursts[i];
          const alpha = Math.max(0, b.life / b.maxLife);
          const r = height * 0.013 * alpha;
          ctx.save();
          ctx.globalAlpha = alpha;
          drawPolygon(
            ctx,
            [[b.x * width, b.y * height - r], [b.x * width + r, b.y * height], [b.x * width, b.y * height + r], [b.x * width - r, b.y * height]],
            b.color,
            null,
            0
          );
          ctx.restore();
        }

        // Yellow diamond player marker (#EEFF41 with white outline matching Slide 16)
        const blinkOff = p.invulnTimer > 0 && Math.floor(p.invulnTimer * 16) % 2 === 0;
        if (!blinkOff) {
          const px = bx + p.x * cw;
          const py = by + p.y * ch;
          const dr = Math.max(10, height * 0.025);
          drawPolygon(
            ctx,
            [[px, py - dr], [px + dr, py], [px, py + dr], [px - dr, py]],
            COLORS.playerLime,
            COLORS.white,
            1.6
          );
        }

        if (state.winFlashTimer > 0) {
          ctx.save();
          ctx.fillStyle = `rgba(238, 255, 65, ${(state.winFlashTimer * 0.45).toFixed(3)})`;
          ctx.fillRect(bx, by, bw, bh);
          ctx.restore();
        }
      }

      return {
        update,
        getProgress() {
          if (state.roundCompleted) {
            return {
              progress: 1,
              completed: state.winFlashTimer <= 0
            };
          }
          const base = state.initialClaimedFraction || 0;
          const span = Math.max(0.05, TARGET_CLAIM_FRACTION - base);
          const prog = Math.max(0, Math.min(0.99, ((state.claimedFraction || base) - base) / span));
          return {
            progress: prog,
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
