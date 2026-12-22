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

  const CELL = 0.0115; // Grid cell size in height-normalized units
  const TINY_RADIUS = 0.048; // Tiny asteroids are destroyed instantly by the laser
  const MIN_COMPONENT_CELLS = 14; // Tiny leftover slivers below this vaporize into sparks
  const LASER_BEAM_FRAC = 0.60; // 60% of the smallest dimension of the screen
  const LASER_FLASH_DURATION = 0.13; // Brief solid flash of laser energy
  const LASER_COOLDOWN = 0.25;
  const KERF_HALF_WIDTH_CELLS = 0.85; // Clean razor-thin laser cut width

  function wrap(val) {
    if (val < 0) return val + 1;
    if (val >= 1) return val - 1;
    return val;
  }

  function wrapDelta(a, b) {
    let d = a - b;
    if (d > 0.5) d -= 1;
    if (d < -0.5) d += 1;
    return d;
  }

  function pointInPoly(px, py, poly) {
    let inside = false;
    for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
      const xi = poly[i][0];
      const yi = poly[i][1];
      const xj = poly[j][0];
      const yj = poly[j][1];
      const intersect = ((yi > py) !== (yj > py)) && (px < ((xj - xi) * (py - yi)) / (yj - yi + 1e-12) + xi);
      if (intersect) inside = !inside;
    }
    return inside;
  }

  function simplifyClosedLoop(pts, eps) {
    if (pts.length <= 6) return pts;

    let idxA = 0;
    let idxB = Math.floor(pts.length / 2);
    let maxD = -1;
    for (let i = 0; i < pts.length; i++) {
      const j = (i + Math.floor(pts.length / 2)) % pts.length;
      const d = Math.hypot(pts[i][0] - pts[j][0], pts[i][1] - pts[j][1]);
      if (d > maxD) {
        maxD = d;
        idxA = i;
        idxB = j;
      }
    }

    function rdpOpen(arr) {
      if (arr.length <= 2) return arr;
      const a = arr[0];
      const b = arr[arr.length - 1];
      const abx = b[0] - a[0];
      const aby = b[1] - a[1];
      const abLen = Math.hypot(abx, aby) || 1;
      let bestIdx = -1;
      let bestDist = -1;
      for (let i = 1; i < arr.length - 1; i++) {
        const d = Math.abs(aby * (arr[i][0] - a[0]) - abx * (arr[i][1] - a[1])) / abLen;
        if (d > bestDist) {
          bestDist = d;
          bestIdx = i;
        }
      }
      if (bestDist > eps && bestIdx > 0) {
        const left = rdpOpen(arr.slice(0, bestIdx + 1));
        const right = rdpOpen(arr.slice(bestIdx));
        return left.slice(0, -1).concat(right);
      }
      return [a, b];
    }

    const chain1 = [];
    let cur = idxA;
    while (cur !== idxB) {
      chain1.push(pts[cur]);
      cur = (cur + 1) % pts.length;
    }
    chain1.push(pts[idxB]);

    const chain2 = [];
    cur = idxB;
    while (cur !== idxA) {
      chain2.push(pts[cur]);
      cur = (cur + 1) % pts.length;
    }
    chain2.push(pts[idxA]);

    const s1 = rdpOpen(chain1);
    const s2 = rdpOpen(chain2);
    const merged = s1.slice(0, -1).concat(s2.slice(0, -1));
    return merged.length >= 4 ? merged : pts;
  }

  function smoothClosedLoop(pts, passes) {
    let cur = pts;
    for (let p = 0; p < passes; p++) {
      const n = cur.length;
      if (n < 4) break;
      const next = new Array(n);
      for (let i = 0; i < n; i++) {
        const prev = cur[(i - 1 + n) % n];
        const curr = cur[i];
        const nxt = cur[(i + 1) % n];
        next[i] = [
          prev[0] * 0.25 + curr[0] * 0.5 + nxt[0] * 0.25,
          prev[1] * 0.25 + curr[1] * 0.5 + nxt[1] * 0.25
        ];
      }
      cur = next;
    }
    return cur;
  }

  function extractContours(grid, gw, gh, cx, cy) {
    const adj = new Map();
    const stride = gw + 2;
    const vKey = (x, y) => y * stride + x;

    function addEdge(x1, y1, x2, y2, dir) {
      const k = vKey(x1, y1);
      let list = adj.get(k);
      if (!list) {
        list = [];
        adj.set(k, list);
      }
      list.push({ x1, y1, x2, y2, dir, used: false });
    }

    for (let y = 0; y < gh; y++) {
      for (let x = 0; x < gw; x++) {
        if (!grid[y * gw + x]) continue;
        if (y === 0 || !grid[(y - 1) * gw + x]) addEdge(x, y, x + 1, y, 0);
        if (x === gw - 1 || !grid[y * gw + (x + 1)]) addEdge(x + 1, y, x + 1, y + 1, 1);
        if (y === gh - 1 || !grid[(y + 1) * gw + x]) addEdge(x + 1, y + 1, x, y + 1, 2);
        if (x === 0 || !grid[y * gw + (x - 1)]) addEdge(x, y + 1, x, y, 3);
      }
    }

    const loops = [];
    for (const [, edges] of adj) {
      for (let ei = 0; ei < edges.length; ei++) {
        const startEdge = edges[ei];
        if (startEdge.used) continue;

        const rawLoop = [];
        let edge = startEdge;
        let safety = 0;
        const maxSteps = gw * gh * 4 + 16;

        while (edge && !edge.used && safety++ < maxSteps) {
          edge.used = true;
          rawLoop.push([edge.x1, edge.y1]);
          const nextList = adj.get(vKey(edge.x2, edge.y2));
          if (!nextList || nextList.length === 0) break;

          let chosen = null;
          const prefOrder = [(edge.dir + 1) % 4, edge.dir, (edge.dir + 3) % 4, (edge.dir + 2) % 4];
          for (let pi = 0; pi < prefOrder.length && !chosen; pi++) {
            const wantDir = prefOrder[pi];
            for (let k = 0; k < nextList.length; k++) {
              if (!nextList[k].used && nextList[k].dir === wantDir) {
                chosen = nextList[k];
                break;
              }
            }
          }
          edge = chosen;
        }

        if (rawLoop.length >= 4) {
          // Single light smooth pass + crisp RDP keeps laser-bisected edges razor-straight
          const smoothed = smoothClosedLoop(rawLoop, 1);
          const simplified = simplifyClosedLoop(smoothed, 0.36);
          const localPts = simplified.map(([vx, vy]) => [(vx - cx) * CELL, (vy - cy) * CELL]);
          loops.push(localPts);
        }
      }
    }

    return loops;
  }

  function colorForRadius(equivRadius) {
    if (equivRadius > 0.18) return COLORS.blue1;
    if (equivRadius > 0.105) return COLORS.blue2;
    if (equivRadius > 0.055) return COLORS.blue3;
    return COLORS.blue4;
  }

  function lineWidthForRadius(equivRadius) {
    // Border thickness matches the asteroid's size
    return Math.max(1.8, Math.min(7.5, equivRadius * 23));
  }

  function buildAsteroidFromGrid(grid, gw, gh, worldX, worldY, vx, vy, angle, spin, scars = []) {
    let areaCells = 0;
    let sumX = 0;
    let sumY = 0;
    for (let y = 0; y < gh; y++) {
      for (let x = 0; x < gw; x++) {
        if (grid[y * gw + x]) {
          areaCells++;
          sumX += x + 0.5;
          sumY += y + 0.5;
        }
      }
    }
    if (areaCells === 0) return null;

    const cx = sumX / areaCells;
    const cy = sumY / areaCells;
    const contours = extractContours(grid, gw, gh, cx, cy);
    if (contours.length === 0) return null;

    let maxR = 0;
    for (let li = 0; li < contours.length; li++) {
      const loop = contours[li];
      for (let i = 0; i < loop.length; i++) {
        const d = Math.hypot(loop[i][0], loop[i][1]);
        if (d > maxR) maxR = d;
      }
    }

    const equivRadius = Math.sqrt(areaCells / Math.PI) * CELL;
    return {
      x: wrap(worldX),
      y: wrap(worldY),
      vx,
      vy,
      angle,
      spin,
      grid,
      gw,
      gh,
      cx,
      cy,
      areaCells,
      equivRadius,
      boundingRadius: Math.max(equivRadius, maxR),
      lineWidth: lineWidthForRadius(equivRadius),
      color: colorForRadius(equivRadius),
      contours,
      scars, // Permanent laser scar lines in local height-normalized coords: [{ x1, y1, x2, y2, heat }]
      hitFlash: 0
    };
  }

  function createPolygonAsteroid(worldX, worldY, rx, ry, vertexCount, vx, vy, spin) {
    const poly = [];
    for (let i = 0; i < vertexCount; i++) {
      const a = (Math.PI * 2 * i) / vertexCount + (Math.random() - 0.5) * 0.22;
      const jitter = 0.78 + Math.random() * 0.28;
      poly.push([Math.cos(a) * rx * jitter, Math.sin(a) * ry * jitter]);
    }

    const halfCells = Math.ceil((Math.max(rx, ry) * 1.2) / CELL) + 2;
    const gw = halfCells * 2;
    const gh = halfCells * 2;
    const grid = new Uint8Array(gw * gh);
    let minX = gw;
    let maxX = -1;
    let minY = gh;
    let maxY = -1;

    for (let y = 0; y < gh; y++) {
      const py = (y + 0.5 - halfCells) * CELL;
      for (let x = 0; x < gw; x++) {
        const px = (x + 0.5 - halfCells) * CELL;
        if (pointInPoly(px, py, poly)) {
          grid[y * gw + x] = 1;
          if (x < minX) minX = x;
          if (x > maxX) maxX = x;
          if (y < minY) minY = y;
          if (y > maxY) maxY = y;
        }
      }
    }

    if (maxX < minX) return null;
    const cropW = maxX - minX + 3;
    const cropH = maxY - minY + 3;
    const cropped = new Uint8Array(cropW * cropH);
    for (let y = minY; y <= maxY; y++) {
      for (let x = minX; x <= maxX; x++) {
        cropped[(y - minY + 1) * cropW + (x - minX + 1)] = grid[y * gw + x];
      }
    }

    return buildAsteroidFromGrid(
      cropped,
      cropW,
      cropH,
      worldX,
      worldY,
      vx,
      vy,
      Math.random() * Math.PI * 2,
      spin,
      []
    );
  }

  function createInitialState() {
    // Matches Slide 46 framing: one very large, oblong asteroid on the right, player ship aiming at it
    const giant = createPolygonAsteroid(0.75, 0.44, 0.21, 0.35, 14, -0.015, 0.011, 0.11);
    const asteroids = giant ? [giant] : [];
    const initialArea = asteroids.reduce((acc, a) => acc + a.areaCells, 0);
    return {
      ship: {
        x: 0.24,
        y: 0.54,
        vx: 0,
        vy: 0,
        angle: -Math.PI * 0.12,
        invulnTimer: 0.9,
        thrustPhase: 0,
        hyperspaceCooldown: 0
      },
      laser: {
        timer: 0,
        cooldown: 0,
        x0: 0,
        y0: 0,
        x1: 0,
        y1: 0
      },
      asteroids,
      initialArea: Math.max(1, initialArea),
      sparks: []
    };
  }

  function isCellFilled(a, ix, iy) {
    return ix >= 0 && ix < a.gw && iy >= 0 && iy < a.gh && a.grid[iy * a.gw + ix] === 1;
  }

  function hitTestAsteroid(a, wx, wy, aspect, radiusCells = 0) {
    const dx = wrapDelta(wx, a.x) * aspect;
    const dy = wrapDelta(wy, a.y);
    const maxR = a.boundingRadius + (radiusCells + 1) * CELL;
    if (dx * dx + dy * dy > maxR * maxR) return false;

    const cos = Math.cos(-a.angle);
    const sin = Math.sin(-a.angle);
    const lx = dx * cos - dy * sin;
    const ly = dx * sin + dy * cos;
    const gx = lx / CELL + a.cx;
    const gy = ly / CELL + a.cy;

    const ix = Math.floor(gx);
    const iy = Math.floor(gy);
    const r = Math.ceil(radiusCells);
    for (let oy = -r; oy <= r; oy++) {
      for (let ox = -r; ox <= r; ox++) {
        if (ox * ox + oy * oy <= (radiusCells + 0.5) * (radiusCells + 0.5)) {
          if (isCellFilled(a, ix + ox, iy + oy)) return true;
        }
      }
    }
    return false;
  }

  function findConnectedComponents(grid, gw, gh) {
    const visited = new Uint8Array(gw * gh);
    const components = [];
    const queue = new Int32Array(gw * gh);

    for (let y = 0; y < gh; y++) {
      for (let x = 0; x < gw; x++) {
        const start = y * gw + x;
        if (!grid[start] || visited[start]) continue;

        let head = 0;
        let tail = 0;
        queue[tail++] = start;
        visited[start] = 1;

        let minX = x;
        let maxX = x;
        let minY = y;
        let maxY = y;
        let sumX = 0;
        let sumY = 0;
        const cells = [];

        while (head < tail) {
          const idx = queue[head++];
          const cx = idx % gw;
          const cy = (idx - cx) / gw;
          cells.push(idx);
          sumX += cx + 0.5;
          sumY += cy + 0.5;
          if (cx < minX) minX = cx;
          if (cx > maxX) maxX = cx;
          if (cy < minY) minY = cy;
          if (cy > maxY) maxY = cy;

          if (cx > 0) {
            const ni = idx - 1;
            if (grid[ni] && !visited[ni]) { visited[ni] = 1; queue[tail++] = ni; }
          }
          if (cx + 1 < gw) {
            const ni = idx + 1;
            if (grid[ni] && !visited[ni]) { visited[ni] = 1; queue[tail++] = ni; }
          }
          if (cy > 0) {
            const ni = idx - gw;
            if (grid[ni] && !visited[ni]) { visited[ni] = 1; queue[tail++] = ni; }
          }
          if (cy + 1 < gh) {
            const ni = idx + gw;
            if (grid[ni] && !visited[ni]) { visited[ni] = 1; queue[tail++] = ni; }
          }
        }

        components.push({
          cells,
          count: cells.length,
          minX,
          maxX,
          minY,
          maxY,
          cx: sumX / cells.length,
          cy: sumY / cells.length
        });
      }
    }

    return components;
  }

  // Distance from point (px, py) to segment (ax, ay)-(bx, by)
  function pointToSegmentDist(px, py, ax, ay, bx, by) {
    const abx = bx - ax;
    const aby = by - ay;
    const lenSq = abx * abx + aby * aby;
    if (lenSq < 1e-9) return Math.hypot(px - ax, py - ay);
    const t = Math.max(0, Math.min(1, ((px - ax) * abx + (py - ay) * aby) / lenSq));
    return Math.hypot(px - (ax + abx * t), py - (ay + aby * t));
  }

  // Clip a local-space scar segment against a grid so only portions strictly inside the body are kept
  function clipScarToGrid(x1, y1, x2, y2, heat, grid, gw, gh, cx, cy) {
    const gx1 = x1 / CELL + cx;
    const gy1 = y1 / CELL + cy;
    const gx2 = x2 / CELL + cx;
    const gy2 = y2 / CELL + cy;
    const segLen = Math.hypot(gx2 - gx1, gy2 - gy1);
    const steps = Math.max(8, Math.ceil(segLen * 3));
    const clipped = [];
    let inBody = false;
    let startT = 0;

    function isInsideBody(gx, gy) {
      const ix = Math.floor(gx);
      const iy = Math.floor(gy);
      return ix >= 0 && ix < gw && iy >= 0 && iy < gh && grid[iy * gw + ix] === 1;
    }

    for (let s = 0; s <= steps; s++) {
      const t = s / steps;
      const inside = isInsideBody(gx1 + (gx2 - gx1) * t, gy1 + (gy2 - gy1) * t);
      if (inside && !inBody) {
        inBody = true;
        startT = t;
      } else if (!inside && inBody) {
        inBody = false;
        const endT = (s - 1) / steps;
        if ((endT - startT) * segLen >= 0.45) {
          clipped.push({
            x1: x1 + (x2 - x1) * startT,
            y1: y1 + (y2 - y1) * startT,
            x2: x1 + (x2 - x1) * endT,
            y2: y1 + (y2 - y1) * endT,
            heat
          });
        }
      }
    }
    if (inBody) {
      const endT = 1.0;
      if ((endT - startT) * segLen >= 0.45) {
        clipped.push({
          x1: x1 + (x2 - x1) * startT,
          y1: y1 + (y2 - y1) * startT,
          x2: x1 + (x2 - x1) * endT,
          y2: y1 + (y2 - y1) * endT,
          heat
        });
      }
    }
    return clipped;
  }

  window.ArcadeMashup.slides.laserAsteroids = {
    id: 'laser-asteroids',
    title: 'Laser Asteroids',
    duration: DEFAULT_SLIDE_DURATION_SEC,
    transition: 'slide-from-right',
    transitionDuration: DEFAULT_TRANSITION_DURATION_SEC,
    stateVarName: 'laserAsteroidsState',

    mount(mainEl) {
      if (!window.laserAsteroidsState) {
        window.laserAsteroidsState = createInitialState();
      }
      const state = window.laserAsteroidsState;
      if (state.asteroids.length === 0) {
        Object.assign(state, createInitialState());
      }
      const surface = createHiDPICanvas(mainEl);

      function spawnSparks(x, y, color, count = 7) {
        for (let i = 0; i < count; i++) {
          const a = (Math.PI * 2 * i) / count + Math.random() * 0.45;
          const spd = 0.08 + Math.random() * 0.16;
          state.sparks.push({
            x: wrap(x),
            y: wrap(y),
            vx: Math.cos(a) * spd,
            vy: Math.sin(a) * spd,
            life: 0.36,
            maxLife: 0.36,
            size: 0.009 + Math.random() * 0.007,
            color
          });
        }
      }

      // Fire a stationary laser line starting at the tip of the ship extending 40% of min(width, height)
      function fireLaser(aspect) {
        const ship = state.ship;
        const beamLenH = LASER_BEAM_FRAC * Math.min(1, aspect);
        const noseOffsetH = 0.038;
        const dirX = Math.cos(ship.angle);
        const dirY = Math.sin(ship.angle);

        const tipX = ship.x + (dirX * noseOffsetH) / aspect;
        const tipY = ship.y + dirY * noseOffsetH;
        const endX = tipX + (dirX * beamLenH) / aspect;
        const endY = tipY + dirY * beamLenH;

        state.laser.timer = LASER_FLASH_DURATION;
        state.laser.cooldown = LASER_COOLDOWN;
        state.laser.x0 = tipX;
        state.laser.y0 = tipY;
        state.laser.x1 = endX;
        state.laser.y1 = endY;

        sound.beep(940, 0.075, 'sawtooth', 0.045);

        const midX = (tipX + endX) * 0.5;
        const midY = (tipY + endY) * 0.5;
        const halfBeamH = beamLenH * 0.5;

        const nextAsteroids = [];
        let anyBisected = false;
        let anyVaporized = false;
        let anyScarred = false;

        for (let ai = 0; ai < state.asteroids.length; ai++) {
          const a = state.asteroids[ai];

          // Quick bounding-circle reject in toroidal space using beam midpoint
          const mdxH = wrapDelta(midX, a.x) * aspect;
          const mdyH = wrapDelta(midY, a.y);
          const maxReach = a.boundingRadius + halfBeamH + CELL * 2;
          if (mdxH * mdxH + mdyH * mdyH > maxReach * maxReach) {
            nextAsteroids.push(a);
            continue;
          }

          // Express beam endpoints relative to asteroid's nearest toroidal copy
          const p0xH = mdxH - dirX * halfBeamH;
          const p0yH = mdyH - dirY * halfBeamH;
          const p1xH = mdxH + dirX * halfBeamH;
          const p1yH = mdyH + dirY * halfBeamH;

          // Transform into asteroid's unrotated local height-normalized frame
          const cosM = Math.cos(-a.angle);
          const sinM = Math.sin(-a.angle);
          const lx0 = p0xH * cosM - p0yH * sinM;
          const ly0 = p0xH * sinM + p0yH * cosM;
          const lx1 = p1xH * cosM - p1yH * sinM;
          const ly1 = p1xH * sinM + p1yH * cosM;

          const gx0 = lx0 / CELL + a.cx;
          const gy0 = ly0 / CELL + a.cy;
          const gx1 = lx1 / CELL + a.cx;
          const gy1 = ly1 / CELL + a.cy;

          // Sample finely along beam segment to detect entry/exit intervals inside asteroid
          const segCells = Math.hypot(gx1 - gx0, gy1 - gy0);
          const steps = Math.max(12, Math.ceil(segCells * 3));
          const spans = [];
          let inSolid = false;
          let spanStart = 0;
          let startWasOutside = !isCellFilled(a, Math.floor(gx0), Math.floor(gy0));
          let endIsOutside = !isCellFilled(a, Math.floor(gx1), Math.floor(gy1));

          for (let s = 0; s <= steps; s++) {
            const t = s / steps;
            const gx = gx0 + (gx1 - gx0) * t;
            const gy = gy0 + (gy1 - gy0) * t;
            const filled = isCellFilled(a, Math.floor(gx), Math.floor(gy));
            if (filled && !inSolid) {
              inSolid = true;
              spanStart = t;
            } else if (!filled && inSolid) {
              inSolid = false;
              spans.push({ t0: spanStart, t1: t, exited: true });
            }
          }
          if (inSolid) {
            spans.push({ t0: spanStart, t1: 1.0, exited: false });
          }

          if (spans.length === 0) {
            nextAsteroids.push(a);
            continue;
          }

          // Tiny asteroid: destroyed instantly on any beam hit!
          if (a.equivRadius <= TINY_RADIUS) {
            spawnSparks(a.x, a.y, a.color, 10);
            anyVaporized = true;
            continue;
          }

          // Determine if the beam reached entirely through the asteroid (entered from outside & exited to outside)
          const reachedAllWayThrough = startWasOutside && endIsOutside && spans.some((sp) => sp.exited && (sp.t1 - sp.t0) * segCells >= 1.2);

          if (reachedAllWayThrough) {
            // Test bisecting a copy of the grid along the exact beam line
            const testGrid = new Uint8Array(a.grid);
            const minGX = Math.max(0, Math.floor(Math.min(gx0, gx1)) - 2);
            const maxGX = Math.min(a.gw - 1, Math.ceil(Math.max(gx0, gx1)) + 2);
            const minGY = Math.max(0, Math.floor(Math.min(gy0, gy1)) - 2);
            const maxGY = Math.min(a.gh - 1, Math.ceil(Math.max(gy0, gy1)) + 2);

            for (let y = minGY; y <= maxGY; y++) {
              for (let x = minGX; x <= maxGX; x++) {
                if (!testGrid[y * a.gw + x]) continue;
                const d = pointToSegmentDist(x + 0.5, y + 0.5, gx0, gy0, gx1, gy1);
                if (d <= KERF_HALF_WIDTH_CELLS) {
                  testGrid[y * a.gw + x] = 0;
                }
              }
            }

            const comps = findConnectedComponents(testGrid, a.gw, a.gh);
            const validComps = comps.filter((c) => c.count >= MIN_COMPONENT_CELLS);

            if (validComps.length >= 2) {
              // Cleanly bisected into 2+ smaller asteroids along the beam!
              const cosA = Math.cos(a.angle);
              const sinA = Math.sin(a.angle);
              // Beam perpendicular in world height-normalized space for crisp visual separation
              const perpX = -dirY;
              const perpY = dirX;

              for (let ci = 0; ci < validComps.length; ci++) {
                const comp = validComps[ci];
                const dLocalX = (comp.cx - a.cx) * CELL;
                const dLocalY = (comp.cy - a.cy) * CELL;
                const dWorldXH = dLocalX * cosA - dLocalY * sinA;
                const dWorldYH = dLocalX * sinA + dLocalY * cosA;
                const wx = wrap(a.x + dWorldXH / aspect);
                const wy = wrap(a.y + dWorldYH);

                const cropW = comp.maxX - comp.minX + 3;
                const cropH = comp.maxY - comp.minY + 3;
                const cropGrid = new Uint8Array(cropW * cropH);
                for (let k = 0; k < comp.cells.length; k++) {
                  const idx = comp.cells[k];
                  const ox = idx % a.gw;
                  const oy = (idx - ox) / a.gw;
                  cropGrid[(oy - comp.minY + 1) * cropW + (ox - comp.minX + 1)] = 1;
                }

                // Clip every parent scar strictly to this child asteroid's body so matching scar portions move with each child
                const childScars = [];
                const childCx = comp.cx - comp.minX + 1;
                const childCy = comp.cy - comp.minY + 1;
                for (let si = 0; si < a.scars.length; si++) {
                  const sc = a.scars[si];
                  const sx1 = sc.x1 - dLocalX;
                  const sy1 = sc.y1 - dLocalY;
                  const sx2 = sc.x2 - dLocalX;
                  const sy2 = sc.y2 - dLocalY;
                  const parts = clipScarToGrid(sx1, sy1, sx2, sy2, sc.heat, cropGrid, cropW, cropH, childCx, childCy);
                  for (let pi = 0; pi < parts.length; pi++) {
                    childScars.push(parts[pi]);
                  }
                }

                // Push each half gently apart perpendicular to the laser beam
                const sideSign = (dWorldXH - mdxH) * perpX + (dWorldYH - mdyH) * perpY >= 0 ? 1 : -1;
                const sepSpd = 0.045;
                const tanXH = -a.spin * dWorldYH * 0.4;
                const tanYH = a.spin * dWorldXH * 0.4;
                const nvx = a.vx + (tanXH + perpX * sideSign * sepSpd) / aspect;
                const nvy = a.vy + (tanYH + perpY * sideSign * sepSpd);
                const nSpin = Math.max(-2.0, Math.min(2.0, a.spin + sideSign * (0.22 + Math.random() * 0.35)));

                const child = buildAsteroidFromGrid(cropGrid, cropW, cropH, wx, wy, nvx, nvy, a.angle, nSpin, childScars);
                if (child) {
                  child.hitFlash = 0.16;
                  nextAsteroids.push(child);
                }
              }

              // Sparks along the laser cut line
              for (let si = 0; si < spans.length; si++) {
                const sp = spans[si];
                const tm = (sp.t0 + sp.t1) * 0.5;
                spawnSparks(wrap(tipX + (endX - tipX) * tm), wrap(tipY + (endY - tipY) * tm), COLORS.playerLime, 6);
              }
              anyBisected = true;
              continue;
            }
          }

          // Beam did NOT bisect the asteroid -> leave a permanent scar strictly contained within the asteroid body
          for (let si = 0; si < spans.length; si++) {
            const sp = spans[si];
            const sx1 = lx0 + (lx1 - lx0) * sp.t0;
            const sy1 = ly0 + (ly1 - ly0) * sp.t0;
            const sx2 = lx0 + (lx1 - lx0) * sp.t1;
            const sy2 = ly0 + (ly1 - ly0) * sp.t1;
            const clippedParts = clipScarToGrid(sx1, sy1, sx2, sy2, 1.0, a.grid, a.gw, a.gh, a.cx, a.cy);
            for (let pi = 0; pi < clippedParts.length; pi++) {
              a.scars.push(clippedParts[pi]);
              if (a.scars.length > 32) a.scars.shift();
            }
            spawnSparks(wrap(tipX + (endX - tipX) * sp.t0), wrap(tipY + (endY - tipY) * sp.t0), COLORS.playerLime, 4);
          }
          a.hitFlash = 0.10;
          anyScarred = true;
          nextAsteroids.push(a);
        }

        state.asteroids = nextAsteroids;

        if (anyBisected) {
          sound.beep(210, 0.14, 'sawtooth', 0.055);
          sound.beep(420, 0.11, 'triangle', 0.045);
        } else if (anyVaporized) {
          sound.beep(540, 0.09, 'triangle', 0.05);
        } else if (anyScarred) {
          sound.beep(310, 0.07, 'square', 0.038);
        }
      }

      function update(dt) {
        const { width, height } = surface.getSize();
        const aspect = width / height;
        const ship = state.ship;

        ship.invulnTimer = Math.max(0, ship.invulnTimer - dt);
        ship.hyperspaceCooldown = Math.max(0, ship.hyperspaceCooldown - dt);
        state.laser.timer = Math.max(0, state.laser.timer - dt);
        state.laser.cooldown = Math.max(0, state.laser.cooldown - dt);

        // Rotate ship
        const rotSpeed = 4.3;
        if (keys.ArrowLeft || codeDown.KeyA) ship.angle -= rotSpeed * dt;
        if (keys.ArrowRight || codeDown.KeyD) ship.angle += rotSpeed * dt;

        // Thrust forward
        if (keys.ArrowUp || codeDown.KeyW) {
          const accel = 0.65;
          ship.vx += (Math.cos(ship.angle) * accel / aspect) * dt;
          ship.vy += Math.sin(ship.angle) * accel * dt;
          ship.thrustPhase += dt * 36;
        }

        // Hyperspace warp
        if ((justPressed.ArrowDown || codeJustPressed.KeyS) && ship.hyperspaceCooldown <= 0) {
          spawnSparks(ship.x, ship.y, COLORS.playerLime, 8);
          ship.x = 0.12 + Math.random() * 0.76;
          ship.y = 0.12 + Math.random() * 0.76;
          ship.vx = 0;
          ship.vy = 0;
          ship.invulnTimer = 0.6;
          ship.hyperspaceCooldown = 1.0;
          spawnSparks(ship.x, ship.y, COLORS.playerLime, 8);
          sound.beep(620, 0.09, 'triangle', 0.045);
        }

        // Fire brief solid laser beam (Spacebar)
        if ((justPressed.Space || keys.Space) && state.laser.cooldown <= 0) {
          fireLaser(aspect);
        }

        // Mild space drag & toroidal ship movement
        const drag = Math.pow(0.985, dt * 60);
        ship.vx *= drag;
        ship.vy *= drag;
        const maxSpd = 0.58;
        const sSpd = Math.hypot(ship.vx * aspect, ship.vy);
        if (sSpd > maxSpd) {
          ship.vx = (ship.vx * maxSpd) / sSpd;
          ship.vy = (ship.vy * maxSpd) / sSpd;
        }
        ship.x = wrap(ship.x + ship.vx * dt);
        ship.y = wrap(ship.y + ship.vy * dt);

        // Advance asteroids & cool down scar heat
        for (let i = 0; i < state.asteroids.length; i++) {
          const a = state.asteroids[i];
          a.x = wrap(a.x + a.vx * dt);
          a.y = wrap(a.y + a.vy * dt);
          a.angle += a.spin * dt;
          a.hitFlash = Math.max(0, a.hitFlash - dt);
          for (let si = 0; si < a.scars.length; si++) {
            if (a.scars[si].heat > 0) {
              a.scars[si].heat = Math.max(0, a.scars[si].heat - dt * 1.4);
            }
          }
        }

        // Ship vs asteroid collision
        if (ship.invulnTimer <= 0) {
          const cos = Math.cos(ship.angle);
          const sin = Math.sin(ship.angle);
          const samplePts = [
            [ship.x, ship.y],
            [wrap(ship.x + (cos * 0.028) / aspect), wrap(ship.y + sin * 0.028)],
            [wrap(ship.x + (-cos * 0.018 - sin * 0.015) / aspect), wrap(ship.y + (-sin * 0.018 + cos * 0.015))],
            [wrap(ship.x + (-cos * 0.018 + sin * 0.015) / aspect), wrap(ship.y + (-sin * 0.018 - cos * 0.015))]
          ];
          let shipHit = false;
          for (let ai = 0; ai < state.asteroids.length && !shipHit; ai++) {
            const a = state.asteroids[ai];
            for (let si = 0; si < samplePts.length; si++) {
              if (hitTestAsteroid(a, samplePts[si][0], samplePts[si][1], aspect, 0.4)) {
                shipHit = true;
                break;
              }
            }
          }
          if (shipHit) {
            spawnSparks(ship.x, ship.y, COLORS.playerLime, 12);
            sound.beep(150, 0.22, 'sawtooth', 0.055);
            let bestX = 0.22;
            let bestY = 0.55;
            let bestMinD = -1;
            for (let t = 0; t < 16; t++) {
              const cx = 0.12 + Math.random() * 0.76;
              const cy = 0.12 + Math.random() * 0.76;
              let minD = Infinity;
              for (let ai = 0; ai < state.asteroids.length; ai++) {
                const a = state.asteroids[ai];
                const d = Math.hypot(wrapDelta(cx, a.x) * aspect, wrapDelta(cy, a.y)) - a.boundingRadius;
                if (d < minD) minD = d;
              }
              if (minD > bestMinD) {
                bestMinD = minD;
                bestX = cx;
                bestY = cy;
              }
            }
            ship.x = bestX;
            ship.y = bestY;
            ship.vx = 0;
            ship.vy = 0;
            ship.invulnTimer = 1.6;
          }
        }

        // Update sparks
        for (let i = state.sparks.length - 1; i >= 0; i--) {
          const sp = state.sparks[i];
          sp.life -= dt;
          if (sp.life <= 0) {
            state.sparks.splice(i, 1);
          } else {
            sp.x = wrap(sp.x + (sp.vx / aspect) * dt);
            sp.y = wrap(sp.y + sp.vy * dt);
          }
        }
      }

      function renderAsteroid(ctx, a, width, height) {
        const strokeColor = a.hitFlash > 0 ? COLORS.white : a.color;
        const offsets = [[0, 0]];
        const radX = a.boundingRadius * (height / width);
        const radY = a.boundingRadius;
        if (a.x - radX < 0) offsets.push([width, 0]);
        if (a.x + radX > 1) offsets.push([-width, 0]);
        if (a.y - radY < 0) offsets.push([0, height]);
        if (a.y + radY > 1) offsets.push([0, -height]);
        if (a.x - radX < 0 && a.y - radY < 0) offsets.push([width, height]);
        if (a.x + radX > 1 && a.y - radY < 0) offsets.push([-width, height]);
        if (a.x - radX < 0 && a.y + radY > 1) offsets.push([width, -height]);
        if (a.x + radX > 1 && a.y + radY > 1) offsets.push([-width, -height]);

        const cos = Math.cos(a.angle);
        const sin = Math.sin(a.angle);

        for (let oi = 0; oi < offsets.length; oi++) {
          const ox = a.x * width + offsets[oi][0];
          const oy = a.y * height + offsets[oi][1];
          for (let li = 0; li < a.contours.length; li++) {
            const loop = a.contours[li];
            const pts = new Array(loop.length);
            for (let i = 0; i < loop.length; i++) {
              const lx = loop[i][0];
              const ly = loop[i][1];
              pts[i] = [
                ox + (lx * cos - ly * sin) * height,
                oy + (lx * sin + ly * cos) * height
              ];
            }
            drawPolygon(ctx, pts, null, strokeColor, a.lineWidth);
          }

          // Render permanent laser scars strictly clipped within the asteroid's body contours
          if (a.scars && a.scars.length > 0) {
            ctx.save();
            ctx.beginPath();
            for (let li = 0; li < a.contours.length; li++) {
              const loop = a.contours[li];
              if (!loop.length) continue;
              ctx.moveTo(
                ox + (loop[0][0] * cos - loop[0][1] * sin) * height,
                oy + (loop[0][0] * sin + loop[0][1] * cos) * height
              );
              for (let i = 1; i < loop.length; i++) {
                ctx.lineTo(
                  ox + (loop[i][0] * cos - loop[i][1] * sin) * height,
                  oy + (loop[i][0] * sin + loop[i][1] * cos) * height
                );
              }
              ctx.closePath();
            }
            ctx.clip('evenodd');

            ctx.lineCap = 'round';
            for (let si = 0; si < a.scars.length; si++) {
              const sc = a.scars[si];
              const p1x = ox + (sc.x1 * cos - sc.y1 * sin) * height;
              const p1y = oy + (sc.x1 * sin + sc.y1 * cos) * height;
              const p2x = ox + (sc.x2 * cos - sc.y2 * sin) * height;
              const p2y = oy + (sc.x2 * sin + sc.y2 * cos) * height;

              ctx.beginPath();
              ctx.moveTo(p1x, p1y);
              ctx.lineTo(p2x, p2y);
              if (sc.heat > 0.05) {
                ctx.strokeStyle = COLORS.playerLime;
                ctx.globalAlpha = 0.55 + sc.heat * 0.45;
                ctx.lineWidth = Math.max(2, a.lineWidth * 0.48);
                ctx.stroke();
              } else {
                ctx.strokeStyle = COLORS.blue4;
                ctx.globalAlpha = 0.65;
                ctx.lineWidth = Math.max(1.5, a.lineWidth * 0.34);
                ctx.stroke();
              }
            }
            ctx.restore();
          }
        }
      }

      function render() {
        const { ctx } = surface;
        const { width, height } = surface.getSize();
        const aspect = width / height;

        ctx.fillStyle = COLORS.bgMain;
        ctx.fillRect(0, 0, width, height);

        // Draw asteroids and their laser scars
        ctx.save();
        ctx.lineJoin = 'round';
        for (let i = 0; i < state.asteroids.length; i++) {
          renderAsteroid(ctx, state.asteroids[i], width, height);
        }
        ctx.restore();

        // Sparks
        for (let i = 0; i < state.sparks.length; i++) {
          const sp = state.sparks[i];
          const alpha = Math.max(0, sp.life / sp.maxLife);
          const r = sp.size * height * alpha;
          ctx.save();
          ctx.globalAlpha = alpha;
          drawPolygon(
            ctx,
            [
              [sp.x * width, sp.y * height - r],
              [sp.x * width + r, sp.y * height],
              [sp.x * width, sp.y * height + r],
              [sp.x * width - r, sp.y * height]
            ],
            sp.color,
            null,
            0
          );
          ctx.restore();
        }

        // Brief solid line of laser energy extending 40% of smallest screen dimension from the ship's tip
        const ship = state.ship;
        if (state.laser.timer > 0) {
          const frac = Math.min(1, state.laser.timer / LASER_FLASH_DURATION);
          const beamLenPx = LASER_BEAM_FRAC * Math.min(width, height);
          const nosePx = height * 0.038;
          const dirX = Math.cos(ship.angle);
          const dirY = Math.sin(ship.angle);
          const x0 = ship.x * width + dirX * nosePx;
          const y0 = ship.y * height + dirY * nosePx;
          const x1 = x0 + dirX * beamLenPx;
          const y1 = y0 + dirY * beamLenPx;

          ctx.save();
          ctx.lineCap = 'round';
          // Outer subtle glow
          ctx.strokeStyle = COLORS.playerLime;
          ctx.globalAlpha = frac * 0.35;
          ctx.lineWidth = Math.max(6, height * 0.012);
          ctx.beginPath();
          ctx.moveTo(x0, y0);
          ctx.lineTo(x1, y1);
          ctx.stroke();

          // Crisp solid laser line matching Slide 46 (#EEFF41)
          ctx.strokeStyle = COLORS.playerLime;
          ctx.globalAlpha = Math.min(1, frac * 1.15);
          ctx.lineWidth = Math.max(2.5, height * 0.0045);
          ctx.beginPath();
          ctx.moveTo(x0, y0);
          ctx.lineTo(x1, y1);
          ctx.stroke();

          // Bright white core
          ctx.strokeStyle = COLORS.white;
          ctx.globalAlpha = frac * 0.85;
          ctx.lineWidth = Math.max(1.2, height * 0.002);
          ctx.beginPath();
          ctx.moveTo(x0, y0);
          ctx.lineTo(x1, y1);
          ctx.stroke();
          ctx.restore();
        }

        // Player spaceship (#EEFF41 matching Slide 46)
        const blinkOff = ship.invulnTimer > 0 && Math.floor(ship.invulnTimer * 16) % 2 === 0;
        if (!blinkOff) {
          const sx = ship.x * width;
          const sy = ship.y * height;
          const sz = height * 0.036;
          const cos = Math.cos(ship.angle);
          const sin = Math.sin(ship.angle);
          const toWorld = (lx, ly) => [sx + lx * cos - ly * sin, sy + lx * sin + ly * cos];

          if (keys.ArrowUp || codeDown.KeyW) {
            const flameLen = sz * (0.65 + 0.35 * Math.abs(Math.sin(ship.thrustPhase)));
            drawPolygon(
              ctx,
              [toWorld(-sz * 0.55, -sz * 0.28), toWorld(-sz * 0.55 - flameLen, 0), toWorld(-sz * 0.55, sz * 0.28)],
              COLORS.cream,
              null,
              0
            );
          }

          drawPolygon(
            ctx,
            [
              toWorld(sz * 1.15, 0),
              toWorld(-sz * 0.85, -sz * 0.68),
              toWorld(-sz * 0.45, 0),
              toWorld(-sz * 0.85, sz * 0.68)
            ],
            COLORS.playerLime,
            COLORS.strokeDark,
            1
          );
        }
      }

      return {
        update,
        getProgress() {
          const completed = state.asteroids.length === 0;
          if (completed) {
            return { progress: 1, completed: true };
          }
          let curArea = 0;
          for (let i = 0; i < state.asteroids.length; i++) {
            curArea += state.asteroids[i].areaCells;
          }
          const initial = Math.max(1, state.initialArea || 1);
          const prog = Math.max(0, Math.min(0.99, (initial - curArea) / initial));
          return { progress: prog, completed: false };
        },
        render,
        unmount() {
          surface.destroy();
        }
      };
    }
  };
})();
