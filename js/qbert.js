(() => {
  'use strict';

  const {
    COLORS,
    DEFAULT_SLIDE_DURATION_SEC,
    DEFAULT_TRANSITION_DURATION_SEC,
    justPressed,
    codeJustPressed,
    sound,
    createHiDPICanvas,
    drawPolygon
  } = window.ArcadeMashup;

  const PYRAMID_ROWS = 5;

  function createCubes() {
    const cubes = [];
    for (let r = 0; r < PYRAMID_ROWS; r++) {
      const row = [];
      for (let c = 0; c <= r; c++) {
        // Top cube starts flipped to light grey matching Slide 9
        row.push(r === 0 && c === 0 ? 1 : 0);
      }
      cubes.push(row);
    }
    return cubes;
  }

  function createDiscs() {
    return [
      { side: 'left', row: 2, col: -1, available: true, spin: 0 },
      { side: 'right', row: 2, col: 3, available: true, spin: 0 }
    ];
  }

  function createInitialQbertState() {
    return {
      cubes: createCubes(),
      discs: createDiscs(),
      qbert: {
        row: 0,
        col: 0,
        fromRow: 0,
        fromCol: 0,
        toRow: 0,
        toCol: 0,
        hopT: 1, // 1 = landed
        hopDuration: 0.24,
        facing: 1, // 1 = right, -1 = left
        falling: false,
        fallTimer: 0,
        ridingDisc: null, // { startRow, startCol, t }
        invulnTimer: 0.8,
        swearTimer: 0
      },
      coily: {
        active: true,
        row: 4,
        col: 0,
        fromRow: 4,
        fromCol: 0,
        toRow: 4,
        toCol: 0,
        hopT: 1,
        hopDuration: 0.34,
        waitTimer: 1.0,
        falling: false,
        fallTimer: 0,
        respawnTimer: 0,
        coilPhase: 0
      },
      balls: [],
      ballSpawnTimer: 3.2,
      winFlashTimer: 0
    };
  }

  function isOnPyramid(r, c) {
    return r >= 0 && r < PYRAMID_ROWS && c >= 0 && c <= r;
  }

  function getMetrics(width, height) {
    const tileW = Math.min(width * 0.115, height * 0.19);
    const tileH = tileW * 0.56;
    const sideH = tileW * 0.48;
    const totalH = PYRAMID_ROWS * (tileH * 0.5 + sideH) + tileH * 0.5;
    const originX = width * 0.47;
    const originY = (height - totalH) * 0.5 + tileH * 0.72;
    return { tileW, tileH, sideH, originX, originY };
  }

  function cubeCenter(r, c, m) {
    return {
      x: m.originX + (c - r / 2) * m.tileW,
      y: m.originY + r * (m.tileH * 0.5 + m.sideH)
    };
  }

  function drawCube(ctx, cx, cy, m, flipped, winFlash) {
    const hw = m.tileW / 2;
    const hh = m.tileH / 2;
    const sh = m.sideH;

    // Top diamond face
    let topColor = flipped ? COLORS.lightGrey : COLORS.blue1;
    if (winFlash) {
      topColor = Math.floor(winFlash * 16) % 2 === 0 ? COLORS.playerLime : COLORS.lightGrey;
    }
    drawPolygon(
      ctx,
      [
        [cx, cy - hh],
        [cx + hw, cy],
        [cx, cy + hh],
        [cx - hw, cy]
      ],
      topColor,
      COLORS.strokeDark,
      1.2
    );

    // Left vertical face (#76A5AF)
    drawPolygon(
      ctx,
      [
        [cx - hw, cy],
        [cx, cy + hh],
        [cx, cy + hh + sh],
        [cx - hw, cy + sh]
      ],
      COLORS.cubeSide,
      COLORS.strokeDark,
      1.2
    );

    // Right vertical face (subtle shade)
    drawPolygon(
      ctx,
      [
        [cx + hw, cy],
        [cx, cy + hh],
        [cx, cy + hh + sh],
        [cx + hw, cy + sh]
      ],
      COLORS.cubeSideDark,
      COLORS.strokeDark,
      1.2
    );
  }

  function drawQbertPolygon(ctx, cx, cy, scale, facing, hopArc, swearTimer) {
    const r = scale * 0.25;
    const f = facing; // 1 = right, -1 = left
    const legStretch = hopArc > 0.05 ? r * 0.35 : 0;

    // Two yellow legs (animated during jump)
    const legW = r * 0.34;
    const legH = r * 0.72 + legStretch;
    for (const lxOff of [-r * 0.36, r * 0.22]) {
      const lx = cx + lxOff * f;
      const ly = cy - r * 0.2;
      drawPolygon(
        ctx,
        [
          [lx - legW * 0.4, ly],
          [lx + legW * 0.5, ly],
          [lx + legW * 0.4 + f * r * 0.2, ly + legH],
          [lx - legW * 0.4, ly + legH]
        ],
        COLORS.playerLime,
        COLORS.strokeDark,
        1
      );
    }

    // Round body + protruding tubular snout polygon (matching Slide 9)
    const bodyY = cy - r * 0.72;
    const pts = [];
    const segs = 16;
    for (let i = 0; i <= segs; i++) {
      const a = Math.PI * 0.25 + (Math.PI * 1.55 * i) / segs;
      const ang = f === 1 ? a : Math.PI - a;
      pts.push([cx + Math.cos(ang) * r, bodyY + Math.sin(ang) * r]);
    }
    // Snout extension
    pts.push([cx + f * r * 1.62, bodyY + r * 0.36]);
    pts.push([cx + f * r * 1.48, bodyY + r * 0.72]);
    pts.push([cx + f * r * 0.75, bodyY + r * 0.62]);
    drawPolygon(ctx, pts, COLORS.playerLime, COLORS.strokeDark, 1);

    // Dark snout opening
    ctx.beginPath();
    ctx.ellipse(cx + f * r * 1.55, bodyY + r * 0.54, r * 0.16, r * 0.22, f * 0.3, 0, Math.PI * 2);
    ctx.fillStyle = '#000000';
    ctx.fill();

    // Two white eyes with black pupils
    const eyeY = bodyY - r * 0.26;
    for (const ox of [-r * 0.22, r * 0.32]) {
      const ex = cx + ox * f;
      ctx.beginPath();
      ctx.ellipse(ex, eyeY, r * 0.22, r * 0.27, 0, 0, Math.PI * 2);
      ctx.fillStyle = COLORS.white;
      ctx.fill();
      ctx.strokeStyle = COLORS.strokeDark;
      ctx.lineWidth = 0.8;
      ctx.stroke();

      ctx.beginPath();
      ctx.arc(ex + f * r * 0.08, eyeY + r * 0.03, r * 0.11, 0, Math.PI * 2);
      ctx.fillStyle = '#000000';
      ctx.fill();
    }

    // Classic cartoon swear bubble when hit
    if (swearTimer > 0) {
      const bx = cx;
      const by = bodyY - r * 1.9;
      const bw = r * 2.8;
      const bh = r * 1.1;
      drawPolygon(
        ctx,
        [
          [bx - bw / 2, by - bh / 2],
          [bx + bw / 2, by - bh / 2],
          [bx + bw / 2, by + bh / 2],
          [bx + r * 0.2, by + bh / 2],
          [bx, by + bh / 2 + r * 0.45],
          [bx - r * 0.2, by + bh / 2],
          [bx - bw / 2, by + bh / 2]
        ],
        COLORS.white,
        COLORS.strokeDark,
        1
      );
      ctx.save();
      ctx.font = `700 ${Math.round(Math.max(11, r * 0.65))}px 'Roboto Mono', monospace`;
      ctx.fillStyle = '#000000';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText('@!#?@!', bx, by);
      ctx.restore();
    }
  }

  // Coily red S-curve snake polygon matching Slide 9
  function drawCoilyPolygon(ctx, cx, cy, scale, hopArc, coilPhase) {
    const r = scale * 0.28;
    const stretch = 1 + hopArc * 0.45 + Math.sin(coilPhase) * 0.07;
    const h = r * 2.1 * stretch;
    const w = r * 0.72;
    const thick = Math.max(4, r * 0.34);

    ctx.save();
    ctx.strokeStyle = COLORS.redBase;
    ctx.lineWidth = thick;
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    ctx.beginPath();
    ctx.moveTo(cx + w * 0.1, cy);
    ctx.bezierCurveTo(
      cx - w * 1.1, cy - h * 0.12,
      cx - w * 0.9, cy - h * 0.44,
      cx + w * 0.1, cy - h * 0.50
    );
    ctx.bezierCurveTo(
      cx + w * 1.1, cy - h * 0.56,
      cx + w * 0.95, cy - h * 0.9,
      cx - w * 0.15, cy - h
    );
    ctx.stroke();

    // Eyes on top coil head
    const headX = cx - w * 0.15;
    const headY = cy - h;
    ctx.beginPath();
    ctx.arc(headX, headY, thick * 0.65, 0, Math.PI * 2);
    ctx.fillStyle = COLORS.redBase;
    ctx.fill();

    for (const ox of [-thick * 0.28, thick * 0.28]) {
      ctx.beginPath();
      ctx.arc(headX + ox, headY - thick * 0.1, thick * 0.22, 0, Math.PI * 2);
      ctx.fillStyle = COLORS.white;
      ctx.fill();
      ctx.beginPath();
      ctx.arc(headX + ox, headY - thick * 0.08, thick * 0.1, 0, Math.PI * 2);
      ctx.fillStyle = '#000000';
      ctx.fill();
    }
    ctx.restore();
  }

  window.ArcadeMashup.slides.qbert = {
    id: 'qbert',
    title: 'Q*bert',
    duration: DEFAULT_SLIDE_DURATION_SEC,
    transition: 'slide-from-right',
    transitionDuration: DEFAULT_TRANSITION_DURATION_SEC,
    stateVarName: 'qbertState',

    mount(mainEl) {
      if (!window.qbertState) {
        window.qbertState = createInitialQbertState();
      }
      const state = window.qbertState;
      const surface = createHiDPICanvas(mainEl);

      function allCubesFlipped() {
        for (let r = 0; r < PYRAMID_ROWS; r++) {
          for (let c = 0; c <= r; c++) {
            if (!state.cubes[r][c]) return false;
          }
        }
        return true;
      }

      function triggerQbertHit() {
        state.qbert.swearTimer = 0.65;
        state.qbert.invulnTimer = 1.6;
        state.balls = [];
        // Reset Coily back to bottom-left so Q*bert gets clean breathing room
        state.coily.row = 4;
        state.coily.col = 0;
        state.coily.fromRow = 4;
        state.coily.fromCol = 0;
        state.coily.toRow = 4;
        state.coily.toCol = 0;
        state.coily.hopT = 1;
        state.coily.waitTimer = 1.4;
        sound.beep(150, 0.2, 'sawtooth', 0.05);
      }

      function startQbertHop(dr, dc) {
        const q = state.qbert;
        const nr = q.row + dr;
        const nc = q.col + dc;
        q.fromRow = q.row;
        q.fromCol = q.col;
        q.toRow = nr;
        q.toCol = nc;
        q.hopT = 0;
        q.facing = dc === 0 ? (dr < 0 ? 1 : -1) : dc > 0 ? 1 : -1;
        sound.beep(480, 0.055, 'triangle', 0.045);

        // Check flying discs
        const disc = state.discs.find((d) => d.available && d.row === nr && d.col === nc);
        if (disc) {
          disc.available = false;
          q.ridingDisc = { startRow: nr, startCol: nc, t: 0 };
          sound.beep(720, 0.14, 'triangle', 0.05);
          return;
        }

        if (!isOnPyramid(nr, nc)) {
          q.falling = true;
          q.fallTimer = 0;
          sound.beep(200, 0.22, 'sawtooth', 0.045);
        }
      }

      function update(dt) {
        const q = state.qbert;

        // Spin discs
        for (let i = 0; i < state.discs.length; i++) {
          state.discs[i].spin += dt * 4.5;
        }

        // Win flash between completed pyramids
        if (state.winFlashTimer > 0) {
          state.winFlashTimer -= dt;
          if (state.winFlashTimer <= 0) {
            state.cubes = createCubes();
            state.discs = createDiscs();
            q.row = 0; q.col = 0; q.fromRow = 0; q.fromCol = 0; q.toRow = 0; q.toCol = 0; q.hopT = 1;
            state.coily.row = 4; state.coily.col = 0; state.coily.hopT = 1; state.coily.waitTimer = 1.2;
            state.balls = [];
          }
          return;
        }

        q.invulnTimer = Math.max(0, q.invulnTimer - dt);
        q.swearTimer = Math.max(0, q.swearTimer - dt);

        // Q*bert disc ride back to top
        if (q.ridingDisc) {
          q.ridingDisc.t += dt / 0.9;
          if (q.ridingDisc.t >= 1) {
            q.ridingDisc = null;
            q.row = 0; q.col = 0;
            q.fromRow = 0; q.fromCol = 0;
            q.toRow = 0; q.toCol = 0;
            q.hopT = 1;
            state.cubes[0][0] = 1;
            // If Coily was chasing near the edge, send Coily off too!
            if (state.coily.active && state.coily.row <= 2) {
              state.coily.falling = true;
              state.coily.fallTimer = 0;
              sound.beep(660, 0.18, 'triangle', 0.05);
            }
          }
        } else if (q.falling) {
          q.hopT = Math.min(1, q.hopT + dt / q.hopDuration);
          q.fallTimer += dt;
          if (q.fallTimer >= 0.55) {
            // Seamless infinite-life respawn at top cube
            q.falling = false;
            q.row = 0; q.col = 0;
            q.fromRow = 0; q.fromCol = 0;
            q.toRow = 0; q.toCol = 0;
            q.hopT = 1;
            q.invulnTimer = 1.2;
          }
        } else if (q.hopT < 1) {
          q.hopT = Math.min(1, q.hopT + dt / q.hopDuration);
          if (q.hopT >= 1) {
            q.row = q.toRow;
            q.col = q.toCol;
            if (isOnPyramid(q.row, q.col)) {
              if (!state.cubes[q.row][q.col]) {
                state.cubes[q.row][q.col] = 1;
                sound.beep(620, 0.05, 'square', 0.04);
                if (allCubesFlipped()) {
                  state.winFlashTimer = 0.75;
                  sound.beep(880, 0.2, 'triangle', 0.06);
                }
              }
            }
          }
        } else {
          // Read 4-way isometric hop input (Arrow keys or ASWD)
          if (justPressed.ArrowUp || codeJustPressed.KeyW) startQbertHop(-1, 0);          // Up-Right
          else if (justPressed.ArrowLeft || codeJustPressed.KeyA) startQbertHop(-1, -1);  // Up-Left
          else if (justPressed.ArrowDown || codeJustPressed.KeyS) startQbertHop(1, 0);    // Down-Left
          else if (justPressed.ArrowRight || codeJustPressed.KeyD) startQbertHop(1, 1);   // Down-Right
        }

        // Update Coily snake enemy
        const coily = state.coily;
        coily.coilPhase += dt * 7;
        if (!coily.active) {
          coily.respawnTimer -= dt;
          if (coily.respawnTimer <= 0) {
            coily.active = true;
            coily.falling = false;
            coily.row = 4; coily.col = 0;
            coily.fromRow = 4; coily.fromCol = 0;
            coily.toRow = 4; coily.toCol = 0;
            coily.hopT = 1;
            coily.waitTimer = 1.0;
          }
        } else if (coily.falling) {
          coily.fallTimer += dt;
          if (coily.fallTimer >= 0.55) {
            coily.active = false;
            coily.falling = false;
            coily.respawnTimer = 3.0;
          }
        } else if (coily.hopT < 1) {
          coily.hopT = Math.min(1, coily.hopT + dt / coily.hopDuration);
          if (coily.hopT >= 1) {
            coily.row = coily.toRow;
            coily.col = coily.toCol;
          }
        } else {
          coily.waitTimer -= dt;
          if (coily.waitTimer <= 0) {
            // Pick legal diagonal move closest to Q*bert
            const moves = [[-1, 0], [-1, -1], [1, 0], [1, 1]].filter(([dr, dc]) =>
              isOnPyramid(coily.row + dr, coily.col + dc)
            );
            if (moves.length > 0) {
              let best = moves[0];
              let bestDist = Infinity;
              for (const [dr, dc] of moves) {
                const nr = coily.row + dr;
                const nc = coily.col + dc;
                const dist = Math.hypot((nc - nr / 2) - (q.col - q.row / 2), nr - q.row);
                if (dist < bestDist) {
                  bestDist = dist;
                  best = [dr, dc];
                }
              }
              coily.fromRow = coily.row;
              coily.fromCol = coily.col;
              coily.toRow = coily.row + best[0];
              coily.toCol = coily.col + best[1];
              coily.hopT = 0;
              coily.waitTimer = 0.85;
              sound.beep(260, 0.04, 'triangle', 0.03);
            }
          }
        }

        // Periodic red bouncing balls dropping down the pyramid
        state.ballSpawnTimer -= dt;
        if (state.ballSpawnTimer <= 0 && state.balls.length < 2) {
          const startCol = Math.random() < 0.5 ? 0 : 1;
          state.balls.push({
            row: 1,
            col: startCol,
            fromRow: 0,
            fromCol: 0,
            toRow: 1,
            toCol: startCol,
            hopT: 0,
            hopDuration: 0.34,
            waitTimer: 0.45
          });
          state.ballSpawnTimer = 3.4 + Math.random() * 2.0;
        }

        for (let i = state.balls.length - 1; i >= 0; i--) {
          const b = state.balls[i];
          if (b.hopT < 1) {
            b.hopT = Math.min(1, b.hopT + dt / b.hopDuration);
            if (b.hopT >= 1) {
              b.row = b.toRow;
              b.col = b.toCol;
              if (b.row >= PYRAMID_ROWS) {
                state.balls.splice(i, 1);
              }
            }
          } else {
            b.waitTimer -= dt;
            if (b.waitTimer <= 0) {
              const dc = Math.random() < 0.5 ? 0 : 1;
              b.fromRow = b.row;
              b.fromCol = b.col;
              b.toRow = b.row + 1;
              b.toCol = b.col + dc;
              b.hopT = 0;
              b.waitTimer = 0.45;
            }
          }
        }

        // Collisions with Coily or red balls
        if (!q.falling && !q.ridingDisc && q.invulnTimer <= 0 && q.hopT >= 0.7) {
          if (coily.active && !coily.falling && coily.hopT >= 0.7 && coily.row === q.row && coily.col === q.col) {
            triggerQbertHit();
          } else {
            for (let i = 0; i < state.balls.length; i++) {
              const b = state.balls[i];
              if (b.hopT >= 0.7 && b.row === q.row && b.col === q.col) {
                triggerQbertHit();
                break;
              }
            }
          }
        }
      }

      function interpEntityPos(ent, m, jumpHeightFactor = 0.65) {
        const p0 = cubeCenter(ent.fromRow, ent.fromCol, m);
        const p1 = cubeCenter(ent.toRow, ent.toCol, m);
        const t = ent.hopT;
        const arc = Math.sin(t * Math.PI);
        return {
          x: p0.x + (p1.x - p0.x) * t,
          y: p0.y + (p1.y - p0.y) * t - arc * m.tileW * jumpHeightFactor,
          arc
        };
      }

      function render() {
        const { ctx } = surface;
        const { width, height } = surface.getSize();

        ctx.fillStyle = COLORS.bgMain;
        ctx.fillRect(0, 0, width, height);

        const m = getMetrics(width, height);

        // Spinning flying discs flanking the pyramid
        for (let i = 0; i < state.discs.length; i++) {
          const d = state.discs[i];
          if (!d.available) continue;
          const pos = cubeCenter(d.row, d.col, m);
          const rx = m.tileW * 0.28;
          const ry = m.tileH * 0.24;
          const pts = [];
          for (let k = 0; k < 8; k++) {
            const a = (Math.PI * 2 * k) / 8 + d.spin;
            pts.push([pos.x + Math.cos(a) * rx, pos.y + Math.sin(a) * ry]);
          }
          drawPolygon(ctx, pts, COLORS.blue2, COLORS.lightGrey, 2);
        }

        // 5-row isometric pyramid drawn back to front
        for (let r = 0; r < PYRAMID_ROWS; r++) {
          for (let c = 0; c <= r; c++) {
            const pos = cubeCenter(r, c, m);
            drawCube(ctx, pos.x, pos.y, m, state.cubes[r][c] === 1, state.winFlashTimer);
          }
        }

        // Bouncing red spheres
        for (let i = 0; i < state.balls.length; i++) {
          const b = state.balls[i];
          const pos = interpEntityPos(b, m, 0.55);
          const br = m.tileW * 0.14;
          ctx.beginPath();
          ctx.arc(pos.x, pos.y - br * 0.7, br, 0, Math.PI * 2);
          ctx.fillStyle = COLORS.redBase;
          ctx.fill();
          ctx.strokeStyle = COLORS.strokeDark;
          ctx.lineWidth = 1;
          ctx.stroke();
        }

        // Coily red snake
        const coily = state.coily;
        if (coily.active) {
          const pos = interpEntityPos(coily, m, 0.65);
          const fallY = coily.falling ? coily.fallTimer * coily.fallTimer * height * 1.6 : 0;
          drawCoilyPolygon(ctx, pos.x, pos.y + fallY, m.tileW, pos.arc, coily.coilPhase);
        }

        // Yellow Q*bert
        const q = state.qbert;
        const blinkOff = q.invulnTimer > 0 && Math.floor(q.invulnTimer * 16) % 2 === 0;
        if (!blinkOff) {
          let qx, qy, qArc = 0;
          if (q.ridingDisc) {
            const pStart = cubeCenter(q.ridingDisc.startRow, q.ridingDisc.startCol, m);
            const pEnd = cubeCenter(0, 0, m);
            const t = q.ridingDisc.t;
            qx = pStart.x + (pEnd.x - pStart.x) * t;
            qy = pStart.y + (pEnd.y - pStart.y) * t - m.tileW * 0.35;
            // Draw disc under Q*bert while riding
            const rx = m.tileW * 0.28;
            const ry = m.tileH * 0.24;
            const pts = [];
            for (let k = 0; k < 8; k++) {
              const a = (Math.PI * 2 * k) / 8 + t * 10;
              pts.push([qx + Math.cos(a) * rx, qy + m.tileW * 0.08 + Math.sin(a) * ry]);
            }
            drawPolygon(ctx, pts, COLORS.blue2, COLORS.lightGrey, 2);
          } else {
            const pos = interpEntityPos(q, m, 0.65);
            const fallY = q.falling ? q.fallTimer * q.fallTimer * height * 1.8 : 0;
            qx = pos.x;
            qy = pos.y + fallY;
            qArc = pos.arc;
          }
          drawQbertPolygon(ctx, qx, qy, m.tileW, q.facing, qArc, q.swearTimer);
        }

        // Small isometric arrow-key direction diagram in upper-left corner
        const boxW = Math.max(128, Math.min(180, width * 0.145));
        const boxH = Math.max(106, Math.min(148, height * 0.205));
        const bx = width * 0.022;
        const by = height * 0.028;
        const dcx = bx + boxW * 0.5;
        const dcy = by + boxH * 0.52;

        ctx.save();
        ctx.fillStyle = 'rgba(12, 52, 61, 0.85)';
        ctx.strokeStyle = COLORS.accentTeal;
        ctx.lineWidth = 1.5;
        ctx.fillRect(bx, by, boxW, boxH);
        ctx.strokeRect(bx, by, boxW, boxH);

        // Mini isometric cube top diamond in center
        const drx = boxW * 0.13;
        const dry = boxH * 0.10;
        drawPolygon(
          ctx,
          [[dcx, dcy - dry], [dcx + drx, dcy], [dcx, dcy + dry], [dcx - drx, dcy]],
          COLORS.blue3,
          COLORS.strokeDark,
          1
        );

        // 4 diagonal arrows + arrow-key labels matching exact Q*bert movement mapping
        const dirs = [
          { dx: -1, dy: -0.68, label: '←' }, // ArrowLeft -> Up-Left
          { dx: 1, dy: -0.68, label: '↑' },  // ArrowUp -> Up-Right
          { dx: -1, dy: 0.68, label: '↓' },  // ArrowDown -> Down-Left
          { dx: 1, dy: 0.68, label: '→' }    // ArrowRight -> Down-Right
        ];
        const reachX = boxW * 0.25;
        const reachY = boxH * 0.24;
        const fontSize = Math.round(Math.max(13, boxH * 0.14));
        ctx.font = `700 ${fontSize}px 'Roboto Mono', monospace`;
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';

        for (let i = 0; i < dirs.length; i++) {
          const item = dirs[i];
          const x0 = dcx + item.dx * drx * 0.85;
          const y0 = dcy + item.dy * dry * 0.85;
          const x1 = dcx + item.dx * reachX;
          const y1 = dcy + item.dy * reachY;

          ctx.strokeStyle = COLORS.playerLime;
          ctx.lineWidth = 2;
          ctx.beginPath();
          ctx.moveTo(x0, y0);
          ctx.lineTo(x1, y1);
          ctx.stroke();

          // Arrowhead
          const ang = Math.atan2(y1 - y0, x1 - x0);
          const head = Math.max(5, boxH * 0.055);
          ctx.beginPath();
          ctx.moveTo(x1, y1);
          ctx.lineTo(x1 - Math.cos(ang - 0.55) * head, y1 - Math.sin(ang - 0.55) * head);
          ctx.moveTo(x1, y1);
          ctx.lineTo(x1 - Math.cos(ang + 0.55) * head, y1 - Math.sin(ang + 0.55) * head);
          ctx.stroke();

          // Keycap badge & label
          const lx = dcx + item.dx * (boxW * 0.36);
          const ly = dcy + item.dy * (boxH * 0.37);
          const kw = fontSize * 1.45;
          const kh = fontSize * 1.35;
          ctx.fillStyle = COLORS.bgMain;
          ctx.strokeStyle = COLORS.cream;
          ctx.lineWidth = 1.2;
          ctx.fillRect(lx - kw / 2, ly - kh / 2, kw, kh);
          ctx.strokeRect(lx - kw / 2, ly - kh / 2, kw, kh);
          ctx.fillStyle = COLORS.white;
          ctx.fillText(item.label, lx, ly + 0.5);
        }
        ctx.restore();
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
