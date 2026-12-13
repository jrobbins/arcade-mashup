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

  const COLS = 24;
  const ROWS = 14;
  const PLAYER_MIN_ROW = 10; // Bottom ~28% player movement zone
  const MUSH_CYAN = '#058DC7';
  const MUSH_ORANGE = '#FF9900';
  const SEG_ORANGE = '#E69138';
  const EYE_BROWN = '#BF9000';

  // Initial 18 mushroom grid positions matching Slide 36's exact scattered field
  const INITIAL_MUSHROOMS = [
    [4, 1], [7, 0], [16, 2], [4, 2], [7, 3], [14, 4], [22, 4],
    [4, 5], [10, 5], [16, 6], [19, 5], [4, 6], [10, 7], [16, 7],
    [19, 7], [7, 8], [14, 8], [22, 8]
  ];

  function createInitialCentipedeState() {
    const mushrooms = new Map();
    for (let i = 0; i < INITIAL_MUSHROOMS.length; i++) {
      const [c, r] = INITIAL_MUSHROOMS[i];
      mushrooms.set(`${c},${r}`, { c, r, hp: 4 });
    }

    // Single 8-segment centipede starting near top-right moving LEFT (matching Slide 36)
    const segments = [];
    for (let i = 0; i < 8; i++) {
      const col = 13 + i;
      segments.push({
        id: i + 1,
        c: col,
        r: 1,
        prevC: col,
        prevR: 1,
        dir: -1, // moving LEFT
        vDir: 1, // descending downward
        isHead: i === 0,
        alive: true
      });
    }

    return {
      mushrooms,
      segments,
      totalSegments: 8,
      stepTimer: 0,
      stepInterval: 0.165, // Deliberately slow, readable classic pace!
      player: {
        x: 0.465,
        y: 0.86,
        fireCooldown: 0,
        invulnTimer: 0.8
      },
      bullets: [],
      spider: {
        active: false,
        x: -0.05,
        y: 0.80,
        vx: 0.10,
        vy: 0.11,
        spawnTimer: 4.5,
        bounceTimer: 0.9,
        legPhase: 0
      },
      particles: [],
      elapsed: 0,
      finishDelay: 0.45
    };
  }

  function cellToScreen(c, r, width, height) {
    const cellW = width / COLS;
    const cellH = height / ROWS;
    return {
      x: (c + 0.5) * cellW,
      y: (r + 0.5) * cellH,
      cellW,
      cellH
    };
  }

  // Draw cyan mushroom with orange outline matching Slide 36 (clips from bottom as hp drops 4..1)
  function drawMushroom(ctx, cx, cy, cellW, cellH, hp) {
    const w = cellW * 0.86;
    const h = cellH * 0.82;
    const topY = cy - h * 0.48;
    const capH = h * 0.52;
    const stemW = w * 0.36;
    const stemH = h * 0.46;

    ctx.save();
    // Clip bottom portion progressively as the mushroom takes damage (4 -> 3 -> 2 -> 1)
    const visFrac = hp === 4 ? 1.0 : hp === 3 ? 0.78 : hp === 2 ? 0.56 : 0.36;
    ctx.beginPath();
    ctx.rect(cx - w, topY - 4, w * 2, h * visFrac + 4);
    ctx.clip();

    // Stem
    drawPolygon(
      ctx,
      [
        [cx - stemW * 0.5, topY + capH - 1],
        [cx + stemW * 0.5, topY + capH - 1],
        [cx + stemW * 0.5, topY + capH + stemH],
        [cx - stemW * 0.5, topY + capH + stemH]
      ],
      MUSH_CYAN,
      MUSH_ORANGE,
      1.6
    );

    // Rounded dome cap (round2SameRect matching Slide 36)
    const rx = w * 0.5;
    const rCorner = Math.min(rx * 0.68, capH * 0.78);
    ctx.beginPath();
    ctx.moveTo(cx - rx, topY + capH);
    ctx.lineTo(cx - rx, topY + rCorner);
    ctx.quadraticCurveTo(cx - rx, topY, cx - rx + rCorner, topY);
    ctx.lineTo(cx + rx - rCorner, topY);
    ctx.quadraticCurveTo(cx + rx, topY, cx + rx, topY + rCorner);
    ctx.lineTo(cx + rx, topY + capH);
    ctx.closePath();
    ctx.fillStyle = MUSH_CYAN;
    ctx.fill();
    ctx.strokeStyle = MUSH_ORANGE;
    ctx.lineWidth = 1.8;
    ctx.stroke();

    ctx.restore();
  }

  // Draw one Centipede segment (#E69138 pod + TWO animated little legs + optional red eyes for heads!)
  function drawCentipedeSegment(ctx, cx, cy, cellW, cellH, dir, isHead, legPhase) {
    ctx.save();
    ctx.translate(cx, cy);
    const rx = cellW * 0.46;
    const ry = cellH * 0.40;

    // TWO little animated legs on EVERY segment (required by Slide 36 speaker notes!)
    const swing = Math.sin(legPhase) * rx * 0.28;
    const legLen = ry * 0.52;
    ctx.strokeStyle = COLORS.playerYellow;
    ctx.lineWidth = Math.max(2, Math.min(cellW, cellH) * 0.075);
    ctx.lineCap = 'round';
    // Left/front little leg
    ctx.beginPath();
    ctx.moveTo(-rx * 0.34, ry * 0.58);
    ctx.lineTo(-rx * 0.46 + swing, ry * 0.58 + legLen);
    ctx.stroke();
    // Right/rear little leg
    ctx.beginPath();
    ctx.moveTo(rx * 0.34, ry * 0.58);
    ctx.lineTo(rx * 0.46 - swing, ry * 0.58 + legLen);
    ctx.stroke();

    // Pentagon / rounded orange pod matching Slide 36 (#E69138)
    const f = dir >= 0 ? 1 : -1;
    drawPolygon(
      ctx,
      [
        [f * rx * 0.95, 0],
        [f * rx * 0.42, -ry * 0.95],
        [-f * rx * 0.78, -ry * 0.85],
        [-f * rx * 0.95, 0],
        [-f * rx * 0.78, ry * 0.85],
        [f * rx * 0.42, ry * 0.95]
      ],
      SEG_ORANGE,
      COLORS.strokeDark,
      1.1
    );

    // Bright red eyes on head segments (#FF0000 matching Slide 36!)
    if (isHead) {
      const eyeR = Math.min(rx, ry) * 0.28;
      ctx.fillStyle = COLORS.brightRed;
      ctx.beginPath();
      ctx.arc(f * rx * 0.45, -ry * 0.34, eyeR, 0, Math.PI * 2);
      ctx.arc(f * rx * 0.45, ry * 0.34, eyeR, 0, Math.PI * 2);
      ctx.fill();
    }

    ctx.restore();
  }

  // Draw Player Bug Blaster matching Slide 36 (#EEFF41 diamond + stem + #BF9000 eyes + #FFFF00 tip)
  function drawBugBlaster(ctx, cx, cy, cellW, cellH, invulnTimer) {
    ctx.save();
    if (invulnTimer > 0 && Math.floor(invulnTimer * 16) % 2 === 0) {
      ctx.globalAlpha = 0.45;
    }
    ctx.translate(cx, cy);
    const w = cellW * 0.90;
    const h = cellH * 0.98;

    // Bottom stem/thruster (#EEFF41)
    drawPolygon(
      ctx,
      [[-w * 0.20, h * 0.14], [w * 0.20, h * 0.14], [w * 0.20, h * 0.52], [-w * 0.20, h * 0.52]],
      COLORS.playerLime,
      COLORS.strokeDark,
      1.0
    );

    // Main diamond chassis (#EEFF41)
    drawPolygon(
      ctx,
      [[0, -h * 0.52], [w * 0.50, -h * 0.02], [0, h * 0.40], [-w * 0.50, -h * 0.02]],
      COLORS.playerLime,
      COLORS.strokeDark,
      1.1
    );

    // Top bright yellow blaster nozzle (#FFFF00)
    drawPolygon(
      ctx,
      [[0, -h * 0.62], [w * 0.14, -h * 0.36], [-w * 0.14, -h * 0.36]],
      COLORS.playerYellow,
      COLORS.strokeDark,
      0.8
    );

    // Two ochre-brown eyes (#BF9000 matching Slide 36)
    const eyeRx = w * 0.15;
    const eyeRy = h * 0.13;
    ctx.fillStyle = EYE_BROWN;
    ctx.beginPath();
    ctx.ellipse(-w * 0.17, -h * 0.08, eyeRx, eyeRy, 0, 0, Math.PI * 2);
    ctx.ellipse(w * 0.17, -h * 0.08, eyeRx, eyeRy, 0, 0, Math.PI * 2);
    ctx.fill();

    ctx.restore();
  }

  // Draw classic Centipede Spider zigzagging across the player zone
  function drawSpider(ctx, cx, cy, cellW, cellH, legPhase) {
    ctx.save();
    ctx.translate(cx, cy);
    const rx = cellW * 0.42;
    const ry = cellH * 0.30;

    // 8 animated spider legs
    ctx.strokeStyle = MUSH_ORANGE;
    ctx.lineWidth = Math.max(1.8, cellW * 0.05);
    for (let side = -1; side <= 1; side += 2) {
      for (let k = 0; k < 4; k++) {
        const yOff = (k - 1.5) * ry * 0.42;
        const wiggle = Math.sin(legPhase + k * 1.4 + side) * ry * 0.25;
        ctx.beginPath();
        ctx.moveTo(side * rx * 0.5, yOff);
        ctx.lineTo(side * rx * 1.15, yOff - ry * 0.25 + wiggle);
        ctx.lineTo(side * rx * 1.45, yOff + ry * 0.55 + wiggle);
        ctx.stroke();
      }
    }

    // Polygon spider body
    drawPolygon(
      ctx,
      [[-rx, 0], [-rx * 0.5, -ry], [rx * 0.5, -ry], [rx, 0], [rx * 0.5, ry], [-rx * 0.5, ry]],
      COLORS.brightRed,
      COLORS.strokeDark,
      1.1
    );
    // Two glowing yellow eyes
    ctx.fillStyle = COLORS.playerYellow;
    ctx.fillRect(-rx * 0.42, -ry * 0.28, rx * 0.26, ry * 0.36);
    ctx.fillRect(rx * 0.16, -ry * 0.28, rx * 0.26, ry * 0.36);

    ctx.restore();
  }

  function drawCentipedeScene(ctx, width, height, state, alpha = 1) {
    ctx.save();
    if (alpha < 1) ctx.globalAlpha = Math.max(0, alpha);

    // Playfield background (#134F5C)
    ctx.fillStyle = COLORS.bgMain;
    ctx.fillRect(0, 0, width, height);

    const cellW = width / COLS;
    const cellH = height / ROWS;

    // 1. Mushrooms
    state.mushrooms.forEach((m) => {
      const pos = cellToScreen(m.c, m.r, width, height);
      drawMushroom(ctx, pos.x, pos.y, cellW, cellH, m.hp);
    });

    // 2. Vertical laser darts
    ctx.fillStyle = COLORS.playerYellow;
    const bw = Math.max(3, cellW * 0.12);
    const bh = Math.max(12, cellH * 0.40);
    for (let i = 0; i < state.bullets.length; i++) {
      const b = state.bullets[i];
      ctx.fillRect(b.x * width - bw * 0.5, b.y * height - bh * 0.5, bw, bh);
    }

    // 3. Centipede segments (interpolated smoothly between prev cell and current cell!)
    const interp = Math.max(0, Math.min(1, state.stepTimer / state.stepInterval));
    for (let i = state.segments.length - 1; i >= 0; i--) {
      const seg = state.segments[i];
      if (!seg.alive) continue;
      const sc = seg.prevC + (seg.c - seg.prevC) * interp;
      const sr = seg.prevR + (seg.r - seg.prevR) * interp;
      const pos = cellToScreen(sc, sr, width, height);
      drawCentipedeSegment(
        ctx,
        pos.x,
        pos.y,
        cellW,
        cellH,
        seg.dir,
        seg.isHead,
        state.elapsed * 14 + i * 1.15
      );
    }

    // 4. Spider (when active in player zone)
    if (state.spider.active) {
      drawSpider(
        ctx,
        state.spider.x * width,
        state.spider.y * height,
        cellW,
        cellH,
        state.spider.legPhase
      );
    }

    // 5. Player Bug Blaster
    const p = state.player;
    drawBugBlaster(ctx, p.x * width, p.y * height, cellW, cellH, p.invulnTimer);

    // 6. Burst particles
    for (let i = 0; i < state.particles.length; i++) {
      const pt = state.particles[i];
      const frac = Math.max(0, pt.life / pt.maxLife);
      ctx.save();
      ctx.globalAlpha = (alpha < 1 ? alpha : 1) * frac;
      ctx.fillStyle = pt.color;
      const r = height * 0.010 * frac;
      ctx.fillRect(pt.x * width - r, pt.y * height - r, r * 2, r * 2);
      ctx.restore();
    }

    ctx.restore();
  }

  window.ArcadeMashup.slides.centipede = {
    id: 'centipede',
    title: 'Centipede',
    duration: DEFAULT_SLIDE_DURATION_SEC,
    transitionDuration: DEFAULT_TRANSITION_DURATION_SEC,
    stateVarName: 'centipedeState',
    COLS,
    ROWS,
    createInitialCentipedeState,
    drawCentipedeScene,

    mount(mainEl) {
      const surface = createHiDPICanvas(mainEl);
      const state = createInitialCentipedeState();
      window.centipedeState = state;

      function spawnBurst(x, y, color, count) {
        for (let i = 0; i < count; i++) {
          const a = Math.random() * Math.PI * 2;
          const spd = 0.06 + Math.random() * 0.20;
          state.particles.push({
            x,
            y,
            vx: Math.cos(a) * spd,
            vy: Math.sin(a) * spd,
            life: 0.24 + Math.random() * 0.20,
            maxLife: 0.44,
            color
          });
        }
      }

      function respawnPlayer() {
        const p = state.player;
        spawnBurst(p.x, p.y, COLORS.playerLime, 12);
        sound.beep(150, 0.18, 'sawtooth', 0.06);
        p.x = 0.465;
        p.y = 0.88;
        p.invulnTimer = 1.6;
        state.spider.active = false;
        state.spider.spawnTimer = 5.0;
      }

      function stepCentipede() {
        // Advance heads first, then each body segment follows the segment immediately ahead of it!
        const prevPos = state.segments.map((s) => ({ c: s.c, r: s.r, dir: s.dir, vDir: s.vDir }));

        for (let i = 0; i < state.segments.length; i++) {
          const seg = state.segments[i];
          if (!seg.alive) continue;
          seg.prevC = seg.c;
          seg.prevR = seg.r;

          if (seg.isHead) {
            const nextC = seg.c + seg.dir;
            const outOfBounds = nextC < 0 || nextC >= COLS;
            const hitMush = !outOfBounds && state.mushrooms.has(`${nextC},${seg.r}`);

            if (outOfBounds || hitMush) {
              // Drop one row down (or bounce vertically within the bottom player zone!)
              let nextR = seg.r + seg.vDir;
              if (nextR >= ROWS) {
                seg.vDir = -1;
                nextR = ROWS - 2;
              } else if (seg.vDir < 0 && nextR < PLAYER_MIN_ROW) {
                seg.vDir = 1;
                nextR = PLAYER_MIN_ROW + 1;
              }
              seg.r = nextR;
              seg.dir = -seg.dir;
            } else {
              seg.c = nextC;
            }
          } else {
            // Follow the previous position of the segment right ahead of this one
            const leadPrev = prevPos[i - 1];
            seg.c = leadPrev.c;
            seg.r = leadPrev.r;
            seg.dir = leadPrev.dir;
            seg.vDir = leadPrev.vDir;
          }
        }
      }

      function update(dt) {
        state.elapsed += dt;
        const p = state.player;
        p.fireCooldown = Math.max(0, p.fireCooldown - dt);
        p.invulnTimer = Math.max(0, p.invulnTimer - dt);

        // Update particles
        for (let i = state.particles.length - 1; i >= 0; i--) {
          const pt = state.particles[i];
          pt.x += pt.vx * dt;
          pt.y += pt.vy * dt;
          pt.life -= dt;
          if (pt.life <= 0) state.particles.splice(i, 1);
        }

        const aliveSegs = state.segments.filter((s) => s.alive).length;
        if (aliveSegs === 0) {
          state.finishDelay = Math.max(0, state.finishDelay - dt);
          return;
        }

        // 1. Player Movement (slow, controlled movement inside bottom player zone)
        const leftDown = !!(keys.ArrowLeft || codeDown.KeyA);
        const rightDown = !!(keys.ArrowRight || codeDown.KeyD);
        const upDown = !!(keys.ArrowUp || codeDown.KeyW);
        const downDown = !!(keys.ArrowDown || codeDown.KeyS);
        const fireDown = !!(keys.Space || codeDown.Space);
        const fireJust = !!(justPressed.Space || codeJustPressed.Space);

        const moveX = (rightDown ? 1 : 0) - (leftDown ? 1 : 0);
        const moveY = (downDown ? 1 : 0) - (upDown ? 1 : 0);
        const pSpeed = 0.28;
        const minY = (PLAYER_MIN_ROW + 0.5) / ROWS;
        const maxY = 1 - 0.5 / ROWS;

        if (moveX !== 0 || moveY !== 0) {
          const len = Math.hypot(moveX, moveY) || 1;
          const tryX = Math.max(0.03, Math.min(0.97, p.x + (moveX / len) * pSpeed * dt));
          const tryY = Math.max(minY, Math.min(maxY, p.y + (moveY / len) * pSpeed * dt));

          const blockedAt = (nx, ny) => {
            const c = Math.floor(nx * COLS);
            const r = Math.floor(ny * ROWS);
            return state.mushrooms.has(`${c},${r}`);
          };

          if (!blockedAt(tryX, p.y)) p.x = tryX;
          if (!blockedAt(p.x, tryY)) p.y = tryY;
        }

        // 2. Fire laser dart upward on Spacebar
        if ((fireJust || fireDown) && p.fireCooldown <= 0 && state.bullets.length < 3) {
          state.bullets.push({ x: p.x, y: p.y - 0.035 });
          p.fireCooldown = 0.24;
          sound.beep(780, 0.045, 'square', 0.045);
        }

        // 3. Advance centipede at slow rhythmic cadence
        state.stepTimer += dt;
        while (state.stepTimer >= state.stepInterval) {
          state.stepTimer -= state.stepInterval;
          stepCentipede();
        }

        // 4. Update Spider (slowly zigzags across bottom player zone periodically)
        const sp = state.spider;
        if (!sp.active) {
          sp.spawnTimer -= dt;
          if (sp.spawnTimer <= 0) {
            sp.active = true;
            const fromLeft = Math.random() < 0.5;
            sp.x = fromLeft ? -0.03 : 1.03;
            sp.y = minY + Math.random() * (maxY - minY);
            sp.vx = fromLeft ? 0.11 : -0.11;
            sp.vy = (Math.random() < 0.5 ? 1 : -1) * 0.12;
            sp.bounceTimer = 0.75 + Math.random() * 0.6;
          }
        } else {
          sp.legPhase += dt * 12;
          sp.bounceTimer -= dt;
          if (sp.bounceTimer <= 0) {
            sp.vy = -sp.vy;
            sp.bounceTimer = 0.65 + Math.random() * 0.65;
          }
          sp.x += sp.vx * dt;
          sp.y += sp.vy * dt;
          if (sp.y < minY) {
            sp.y = minY;
            sp.vy = Math.abs(sp.vy);
          } else if (sp.y > maxY) {
            sp.y = maxY;
            sp.vy = -Math.abs(sp.vy);
          }
          // Spider eats any mushroom it touches in the player zone
          const sc = Math.floor(sp.x * COLS);
          const sr = Math.floor(sp.y * ROWS);
          if (state.mushrooms.has(`${sc},${sr}`)) {
            state.mushrooms.delete(`${sc},${sr}`);
          }
          if (sp.x < -0.08 || sp.x > 1.08) {
            sp.active = false;
            sp.spawnTimer = 5.5 + Math.random() * 2.5;
          } else if (p.invulnTimer <= 0 && Math.hypot((sp.x - p.x) * 1.4, sp.y - p.y) < 0.048) {
            respawnPlayer();
          }
        }

        // 5. Update bullets & check collisions (centipede segments, spider, mushrooms)
        const interp = Math.max(0, Math.min(1, state.stepTimer / state.stepInterval));
        for (let i = state.bullets.length - 1; i >= 0; i--) {
          const b = state.bullets[i];
          b.y -= 0.95 * dt;
          if (b.y < -0.02) {
            state.bullets.splice(i, 1);
            continue;
          }

          // Hit spider?
          if (sp.active && Math.hypot((b.x - sp.x) * 1.4, b.y - sp.y) < 0.046) {
            sp.active = false;
            sp.spawnTimer = 6.0;
            spawnBurst(sp.x, sp.y, COLORS.brightRed, 12);
            sound.beep(520, 0.09, 'square', 0.06);
            state.bullets.splice(i, 1);
            continue;
          }

          // Hit any centipede segment? -> destroy segment, split chain, plant a new mushroom!
          let hitSeg = false;
          for (let si = 0; si < state.segments.length; si++) {
            const seg = state.segments[si];
            if (!seg.alive) continue;
            const sc = seg.prevC + (seg.c - seg.prevC) * interp;
            const sr = seg.prevR + (seg.r - seg.prevR) * interp;
            const sx = (sc + 0.5) / COLS;
            const sy = (sr + 0.5) / ROWS;
            if (Math.hypot((b.x - sx) * 1.3, b.y - sy) < 0.042) {
              seg.alive = false;
              // Segment immediately behind it becomes a new Head (splitting the centipede!)
              if (si + 1 < state.segments.length && state.segments[si + 1].alive) {
                state.segments[si + 1].isHead = true;
              }
              // Leave a new mushroom in the cleared cell!
              const mc = Math.max(0, Math.min(COLS - 1, seg.c));
              const mr = Math.max(0, Math.min(ROWS - 1, seg.r));
              state.mushrooms.set(`${mc},${mr}`, { c: mc, r: mr, hp: 4 });

              spawnBurst(sx, sy, SEG_ORANGE, 10);
              sound.beep(640, 0.07, 'square', 0.06);
              state.bullets.splice(i, 1);
              hitSeg = true;
              break;
            }
          }
          if (hitSeg) continue;

          // Hit a mushroom? -> chip away 1 HP (4 hits destroys it)
          const bc = Math.floor(b.x * COLS);
          const br = Math.floor(b.y * ROWS);
          const key = `${bc},${br}`;
          if (state.mushrooms.has(key)) {
            const m = state.mushrooms.get(key);
            m.hp -= 1;
            spawnBurst(b.x, b.y, MUSH_CYAN, 4);
            sound.beep(360, 0.035, 'triangle', 0.035);
            if (m.hp <= 0) {
              state.mushrooms.delete(key);
            }
            state.bullets.splice(i, 1);
          }
        }

        // 6. Check centipede segments touching player
        if (p.invulnTimer <= 0) {
          for (let si = 0; si < state.segments.length; si++) {
            const seg = state.segments[si];
            if (!seg.alive) continue;
            const sc = seg.prevC + (seg.c - seg.prevC) * interp;
            const sr = seg.prevR + (seg.r - seg.prevR) * interp;
            const sx = (sc + 0.5) / COLS;
            const sy = (sr + 0.5) / ROWS;
            if (Math.hypot((sx - p.x) * 1.4, sy - p.y) < 0.046) {
              respawnPlayer();
              break;
            }
          }
        }
      }

      function render() {
        const { ctx } = surface;
        const { width, height } = surface.getSize();
        drawCentipedeScene(ctx, width, height, state, 1);
      }

      return {
        update,
        getProgress() {
          const alive = state.segments.filter((s) => s.alive).length;
          const destroyed = state.totalSegments - alive;
          if (alive === 0) {
            return { progress: 1, completed: state.finishDelay <= 0 };
          }
          return {
            progress: Math.max(0, Math.min(0.99, destroyed / state.totalSegments)),
            completed: false
          };
        },
        render,
        unmount() {
          if (window.centipedeState === state) {
            window.centipedeState = null;
          }
          surface.destroy();
        }
      };
    }
  };
})();
