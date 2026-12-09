(() => {
  'use strict';

  const {
    COLORS,
    DEFAULT_TRANSITION_DURATION_SEC,
    drawPolygon,
    slides,
    transitions
  } = window.ArcadeMashup;

  function lerp(a, b, t) {
    return a + (b - a) * t;
  }

  function clamp(v, lo, hi) {
    return Math.max(lo, Math.min(hi, v));
  }

  function rotateNormPoint(nx, ny, theta) {
    const dx = nx - 0.5;
    const dy = ny - 0.5;
    const c = Math.cos(theta);
    const s = Math.sin(theta);
    return {
      x: 0.5 + dx * c - dy * s,
      y: 0.5 + dx * s + dy * c
    };
  }

  // =========================================================================
  // 1. Pong -> Breakout (0.5s)
  // - Rotate board 90 deg CCW so player's left paddle moves to bottom
  // - Rotate ball velocity 90 deg CCW for Breakout's initial velocity
  // - Shrink computer paddle to size 0
  // - Fade center divider line until invisible
  // - Slide Breakout rows of blocks in from the top
  // =========================================================================
  transitions['pong->breakout'] = {
    duration: DEFAULT_TRANSITION_DURATION_SEC,

    prepare(fromEntry, toDef, size) {
      const pong = window.pongState || {
        paddleW: 0.0185,
        paddleH: 0.20,
        playerX: 0.033,
        playerY: 0.40,
        aiX: 0.948,
        aiY: 0.40,
        ballX: 0.50,
        ballY: 0.50,
        ballR: 0.015,
        ballSpeed: 0.56,
        ballVx: 0.52,
        ballVy: -0.20
      };

      const W = size.width;
      const H = size.height;
      const aspect = W / H;

      const bpW = 0.118;
      const bpH = 0.031;
      const bpY = 0.93;

      const pCx0 = pong.playerX + pong.paddleW / 2;
      const pCy0 = pong.playerY + pong.paddleH / 2;
      const aiCx0 = pong.aiX + pong.paddleW / 2;
      const aiCy0 = pong.aiY + pong.paddleH / 2;

      // 90 deg CCW rotation of (x, y) around (0.5, 0.5) maps (x, y) -> (y, 1 - x)
      const targetPaddleX = clamp(pCy0 - bpW / 2, 0.012, 1 - bpW - 0.012);
      const targetPaddleCx = targetPaddleX + bpW / 2;
      const targetPaddleCy = bpY + bpH / 2;

      const rotBallX = clamp(pong.ballY, 0.04, 0.96);
      const rotBallY = clamp(1 - pong.ballX, 0.28, bpY - pong.ballR - 0.018);

      // Rotate ball velocity 90 deg CCW in screen pixel space: (pvx, pvy) -> (pvy, -pvx)
      const pvx = pong.ballVx * W;
      const pvy = pong.ballVy * H;
      const rotPvx = pvy;
      const rotPvy = -pvx;
      const rawVx = rotPvx / W;
      const rawVy = rotPvy / H;
      const mag = Math.hypot(rawVx * aspect, rawVy) || 1;
      const targetSpeed = clamp(pong.ballSpeed || 0.56, 0.50, 0.72);
      let targetBallVx = (rawVx / mag) * targetSpeed;
      let targetBallVy = (rawVy / mag) * targetSpeed;
      // Avoid near-horizontal stalls in Breakout while keeping the CCW-rotated direction
      if (Math.abs(targetBallVy) < 0.22) {
        const signY = targetBallVy <= 0 ? -1 : 1;
        targetBallVy = signY * 0.34;
      }

      // Use existing Breakout bricks if revisiting with >= 10 alive; otherwise fresh 4x10 wall
      let bricksPreview;
      if (
        window.breakoutState &&
        Array.isArray(window.breakoutState.bricks) &&
        window.breakoutState.bricks.filter((b) => b.alive).length >= 10
      ) {
        bricksPreview = window.breakoutState.bricks.map((b) => ({ ...b }));
      } else {
        bricksPreview = slides.breakout.createBreakoutBricks();
      }

      const handoff = {
        paddleX: targetPaddleX,
        ballX: rotBallX,
        ballY: rotBallY,
        ballVx: targetBallVx,
        ballVy: targetBallVy,
        ballSpeed: targetSpeed
      };

      const render = (ctx, width, height, progress, eased) => {
        ctx.fillStyle = COLORS.bgMain;
        ctx.fillRect(0, 0, width, height);

        const theta = -eased * (Math.PI / 2);

        // 1. Center dashed divider line rotating 90 deg CCW and fading to invisible
        const divAlpha = Math.max(0, 1 - eased);
        if (divAlpha > 0.005) {
          const d0 = rotateNormPoint(0.464, 0, theta);
          const d1 = rotateNormPoint(0.464, 1, theta);
          ctx.save();
          ctx.globalAlpha = divAlpha;
          ctx.strokeStyle = COLORS.accentTeal;
          ctx.lineWidth = Math.max(2, width * 0.0022);
          ctx.setLineDash([height * 0.022, height * 0.018]);
          ctx.beginPath();
          ctx.moveTo(d0.x * width, d0.y * height);
          ctx.lineTo(d1.x * width, d1.y * height);
          ctx.stroke();
          ctx.restore();
        }

        // 2. Breakout brick rows sliding in from above the top edge
        const brickOffsetY = -(1 - eased) * height * 0.34;
        for (let i = 0; i < bricksPreview.length; i++) {
          const b = bricksPreview[i];
          if (!b.alive) continue;
          const rect = slides.breakout.getBrickRect(b.row, b.col);
          const x = rect.x * width;
          const y = rect.y * height + brickOffsetY;
          const w = rect.w * width;
          const h = rect.h * height;
          drawPolygon(
            ctx,
            [[x, y], [x + w, y], [x + w, y + h], [x, y + h]],
            b.color,
            COLORS.strokeDark,
            1
          );
        }

        // 3. Computer blue paddle rotating 90 deg CCW while shrinking to size 0
        const aiScale = Math.max(0, 1 - eased);
        if (aiScale > 0.01) {
          const aiPos = rotateNormPoint(aiCx0, aiCy0, theta);
          const aiW = pong.paddleW * width * aiScale;
          const aiH = pong.paddleH * height * aiScale;
          ctx.save();
          ctx.translate(aiPos.x * width, aiPos.y * height);
          ctx.rotate(theta);
          drawPolygon(
            ctx,
            [[-aiW / 2, -aiH / 2], [aiW / 2, -aiH / 2], [aiW / 2, aiH / 2], [-aiW / 2, aiH / 2]],
            COLORS.blue1,
            COLORS.strokeDark,
            1
          );
          ctx.restore();
        }

        // 4. Player yellow paddle rotating 90 deg CCW from left wall to bottom wall
        const rotP = rotateNormPoint(pCx0, pCy0, theta);
        const endRotP = rotateNormPoint(pCx0, pCy0, -Math.PI / 2);
        const pCx = (rotP.x + (targetPaddleCx - endRotP.x) * eased) * width;
        const pCy = (rotP.y + (targetPaddleCy - endRotP.y) * eased) * height;
        // At theta = 0: width = pong.paddleW*W, height = pong.paddleH*H
        // At theta = -PI/2: rotated local width -> screen height (bpH*H), local height -> screen width (bpW*W)
        const localW = lerp(pong.paddleW * width, bpH * height, eased);
        const localH = lerp(pong.paddleH * height, bpW * width, eased);
        ctx.save();
        ctx.translate(pCx, pCy);
        ctx.rotate(theta);
        drawPolygon(
          ctx,
          [[-localW / 2, -localH / 2], [localW / 2, -localH / 2], [localW / 2, localH / 2], [-localW / 2, localH / 2]],
          COLORS.playerYellow,
          COLORS.strokeDark,
          1
        );
        ctx.restore();

        // 5. White ball rotating 90 deg CCW into Breakout starting position
        const rotB = rotateNormPoint(pong.ballX, pong.ballY, theta);
        const endRotB = rotateNormPoint(pong.ballX, pong.ballY, -Math.PI / 2);
        const bx = (rotB.x + (rotBallX - endRotB.x) * eased) * width;
        const by = (rotB.y + (rotBallY - endRotB.y) * eased) * height;
        const br = pong.ballR * height;
        ctx.beginPath();
        ctx.arc(bx, by, br, 0, Math.PI * 2);
        ctx.fillStyle = COLORS.white;
        ctx.fill();
        ctx.strokeStyle = COLORS.strokeDark;
        ctx.lineWidth = 1;
        ctx.stroke();
      };

      return { handoff, render };
    }
  };

  // =========================================================================
  // 2. Breakout -> Space Invaders (0.5s)
  // - Make overall block group taller & narrower to match Space Invaders grid
  // - Remove invaders corresponding to blocks removed in Breakout
  // - Make player paddle narrower & taller and grow a gun barrel
  // - Fade in the four Space Invaders defensive barriers
  // =========================================================================
  transitions['breakout->space-invaders'] = {
    duration: DEFAULT_TRANSITION_DURATION_SEC,

    prepare() {
      const brk = window.breakoutState || {
        paddleX: 0.11,
        paddleY: 0.93,
        paddleW: 0.118,
        paddleH: 0.031,
        ballX: 0.5,
        ballY: 0.5,
        ballR: 0.015,
        bricks: slides.breakout.createBreakoutBricks()
      };

      const si = slides.spaceInvaders;
      const targetInvaders = si.createInvaderFormation();
      const targetBunkers = si.createBunkers();

      const aliveMatrix = new Array(si.INVADER_ROWS * si.INVADER_COLS).fill(false);
      for (let i = 0; i < brk.bricks.length; i++) {
        const b = brk.bricks[i];
        const idx = b.row * si.INVADER_COLS + b.col;
        if (idx >= 0 && idx < aliveMatrix.length) {
          aliveMatrix[idx] = Boolean(b.alive);
        }
      }
      if (aliveMatrix.every((v) => !v)) {
        aliveMatrix.fill(true);
      }

      const siW = 0.067;
      const siH = 0.092;
      const siY = 0.88;
      const startCx = brk.paddleX + brk.paddleW / 2;
      const targetPlayerX = clamp(startCx - siW / 2, 0.02, 1 - siW - 0.02);
      const targetCx = targetPlayerX + siW / 2;

      const handoff = {
        playerX: targetPlayerX,
        aliveMatrix
      };

      const render = (ctx, width, height, progress, eased) => {
        ctx.fillStyle = COLORS.bgMain;
        ctx.fillRect(0, 0, width, height);

        // 1. Fade in the 4 Space Invaders defensive barriers
        if (eased > 0.005) {
          ctx.save();
          ctx.globalAlpha = eased;
          ctx.fillStyle = COLORS.lightGrey;
          for (let bIdx = 0; bIdx < targetBunkers.length; bIdx++) {
            const b = targetBunkers[bIdx];
            const cellW = (b.w * width) / si.BUNKER_COLS;
            const cellH = (b.h * height) / si.BUNKER_ROWS;
            for (let r = 0; r < si.BUNKER_ROWS; r++) {
              for (let c = 0; c < si.BUNKER_COLS; c++) {
                if (!b.cells[r][c]) continue;
                ctx.fillRect(b.x * width + c * cellW - 0.3, b.y * height + r * cellH - 0.3, cellW + 0.6, cellH + 0.6);
              }
            }
          }
          ctx.restore();
        }

        // 2. Morph surviving Breakout blocks taller & narrower into Space Invaders formation
        for (let i = 0; i < targetInvaders.length; i++) {
          const inv = targetInvaders[i];
          const idx = inv.row * si.INVADER_COLS + inv.col;
          if (!aliveMatrix[idx]) continue;

          const r0 = slides.breakout.getBrickRect(inv.row, inv.col);
          const x = lerp(r0.x, inv.x, eased) * width;
          const y = lerp(r0.y, inv.y, eased) * height;
          const w = lerp(r0.w, inv.w, eased) * width;
          const h = lerp(r0.h, inv.h, eased) * height;

          // Cross-fade smoothly from block rect into invader silhouette
          const invAlpha = clamp((eased - 0.2) / 0.65, 0, 1);
          const rectAlpha = 1 - invAlpha;

          if (rectAlpha > 0.01) {
            ctx.save();
            ctx.globalAlpha = rectAlpha;
            drawPolygon(ctx, [[x, y], [x + w, y], [x + w, y + h], [x, y + h]], inv.color, COLORS.strokeDark, 1);
            ctx.restore();
          }
          if (invAlpha > 0.01) {
            ctx.save();
            ctx.globalAlpha = invAlpha;
            const pts = si.getInvaderPolygon(inv.row, 0, x, y, w, h);
            drawPolygon(ctx, pts, inv.color, COLORS.strokeDark, 1);
            ctx.restore();
          }
        }

        // 3. Fade out Breakout ball cleanly
        const ballAlpha = clamp(1 - eased * 1.4, 0, 1);
        if (ballAlpha > 0.01) {
          ctx.save();
          ctx.globalAlpha = ballAlpha;
          ctx.beginPath();
          ctx.arc(brk.ballX * width, brk.ballY * height, brk.ballR * height, 0, Math.PI * 2);
          ctx.fillStyle = COLORS.white;
          ctx.fill();
          ctx.strokeStyle = COLORS.strokeDark;
          ctx.lineWidth = 1;
          ctx.stroke();
          ctx.restore();
        }

        // 4. Morph yellow paddle narrower & taller and grow central gun barrel into Space Invaders cannon
        const cx = lerp(startCx, targetCx, eased) * width;
        const w = lerp(brk.paddleW, siW, eased) * width;
        const x = cx - w / 2;
        const bottomY = lerp(brk.paddleY + brk.paddleH, siY + siH, eased) * height;
        const baseH = lerp(brk.paddleH, siH * 0.56, eased) * height;
        const barrelH = lerp(0, siH * 0.44, eased) * height;
        const baseTop = bottomY - baseH;
        const tipTop = baseTop - barrelH;
        const chamfer = w * 0.09 * eased;
        const shoulderDrop = siH * height * 0.08 * eased;
        const barrelLeft = x + w * 0.36;
        const barrelRight = x + w * 0.64;
        const tipChamfer = w * 0.08 * eased;
        const tipDrop = barrelH * (0.14 / 0.44);

        const cannonPts = [
          [x, bottomY],
          [x, baseTop + shoulderDrop],
          [x + chamfer, baseTop],
          [barrelLeft, baseTop],
          [barrelLeft, tipTop + tipDrop],
          [barrelLeft + tipChamfer, tipTop],
          [barrelRight - tipChamfer, tipTop],
          [barrelRight, tipTop + tipDrop],
          [barrelRight, baseTop],
          [x + w - chamfer, baseTop],
          [x + w, baseTop + shoulderDrop],
          [x + w, bottomY]
        ];
        drawPolygon(ctx, cannonPts, COLORS.playerYellow, COLORS.strokeDark, 1);
      };

      return { handoff, render };
    }
  };

  // =========================================================================
  // 3a. Space Invaders -> Galaga (1.0s)
  // - Fade out the defensive barriers
  // - Morph the remaining space invaders into Galaga enemies
  // - Morph player cannon into Galaga spaceship, keeping horizontal position
  // =========================================================================
  transitions['space-invaders->galaga'] = {
    duration: DEFAULT_TRANSITION_DURATION_SEC,

    prepare() {
      const siState = window.spaceInvadersState || {
        playerX: 0.45,
        playerY: 0.88,
        playerW: 0.067,
        playerH: 0.092,
        bunkers: slides.spaceInvaders.createBunkers(),
        invaders: [],
        animFrame: 0
      };

      const si = slides.spaceInvaders;
      const gal = slides.galaga;

      const bunkersSnap = siState.bunkers.map((b) => ({
        x: b.x,
        y: b.y,
        w: b.w,
        h: b.h,
        cells: b.cells.map((row) => row.slice())
      }));
      const invadersSnap = siState.invaders.filter((inv) => inv.alive).map((inv) => ({ ...inv }));

      const playerCx = clamp(siState.playerX + siState.playerW / 2, 0.05, 0.95);
      const startPlayerCy = siState.playerY + siState.playerH / 2;

      // Group surviving invaders by row into centered Galaga formation slots
      const morphPairs = [];
      let targetEnemies;
      if (invadersSnap.length > 0) {
        const byRow = [[], [], [], []];
        for (let i = 0; i < invadersSnap.length; i++) {
          const r = clamp(invadersSnap[i].row, 0, 3);
          byRow[r].push(invadersSnap[i]);
        }
        // Sort each row left-to-right for clean non-crossing morph paths
        for (let r = 0; r < 4; r++) {
          byRow[r].sort((a, b) => a.x - b.x);
        }
        // Ensure at least a couple of top-row green Bosses exist if row 0 was already cleared
        const hasTopRow = byRow[0].length > 0;
        const rowYs = [0.10, 0.215, 0.335, 0.455];
        const rowTiers = [0, 1, 1, 2];
        targetEnemies = [];
        let promotedCount = 0;

        for (let r = 0; r < 4; r++) {
          const list = byRow[r];
          if (list.length === 0) continue;
          const spacing = Math.min(0.072, 0.68 / Math.max(1, list.length));
          const startX = 0.5 - ((list.length - 1) * spacing) / 2;
          for (let c = 0; c < list.length; c++) {
            const inv = list[c];
            let tier = rowTiers[r];
            if (!hasTopRow && promotedCount < 3 && r === byRow.findIndex((arr) => arr.length > 0)) {
              tier = 0;
              promotedCount++;
            }
            const homeX = clamp(startX + c * spacing, 0.14, 0.86);
            const homeY = rowYs[r];
            const enemy = gal.makeGalagaEnemy(homeX, homeY, tier);
            targetEnemies.push(enemy);
            morphPairs.push({ inv, enemy });
          }
        }
      } else {
        targetEnemies = gal.createDefaultFormation();
      }

      const handoff = {
        playerX: playerCx,
        enemies: targetEnemies
      };

      const render = (ctx, width, height, progress, eased) => {
        ctx.fillStyle = COLORS.bgMain;
        ctx.fillRect(0, 0, width, height);

        // 1. Fade out the 4 Space Invaders defensive barriers
        const fadeOut = Math.max(0, 1 - eased);
        if (fadeOut > 0.005) {
          ctx.save();
          ctx.globalAlpha = fadeOut;
          ctx.fillStyle = COLORS.lightGrey;
          for (let bIdx = 0; bIdx < bunkersSnap.length; bIdx++) {
            const b = bunkersSnap[bIdx];
            const cellW = (b.w * width) / si.BUNKER_COLS;
            const cellH = (b.h * height) / si.BUNKER_ROWS;
            for (let r = 0; r < si.BUNKER_ROWS; r++) {
              for (let c = 0; c < si.BUNKER_COLS; c++) {
                if (!b.cells[r][c]) continue;
                ctx.fillRect(b.x * width + c * cellW - 0.3, b.y * height + r * cellH - 0.3, cellW + 0.6, cellH + 0.6);
              }
            }
          }
          ctx.restore();
        }

        // 2. Morph remaining Space Invaders into Galaga enemies
        if (morphPairs.length > 0) {
          for (let i = 0; i < morphPairs.length; i++) {
            const { inv, enemy } = morphPairs[i];
            const ix = inv.x + inv.w / 2;
            const iy = inv.y + inv.h / 2;
            const curX = lerp(ix, enemy.homeX, eased) * width;
            const curY = lerp(iy, enemy.homeY, eased) * height;
            const curW = lerp(inv.w, enemy.w, eased) * width;
            const curH = lerp(inv.h, enemy.h, eased) * height;

            const invAlpha = clamp(1 - eased * 1.35, 0, 1);
            if (invAlpha > 0.01) {
              ctx.save();
              ctx.globalAlpha = invAlpha;
              const pts = si.getInvaderPolygon(
                inv.row,
                siState.animFrame || 0,
                curX - curW / 2,
                curY - curH / 2,
                curW,
                curH
              );
              drawPolygon(ctx, pts, inv.color, COLORS.strokeDark, 1);
              ctx.restore();
            }

            const galAlpha = clamp((eased - 0.12) / 0.88, 0, 1);
            if (galAlpha > 0.01) {
              ctx.save();
              ctx.globalAlpha = galAlpha;
              const pts = gal.getGalagaEnemyPolygon(
                enemy.tier,
                progress * 8,
                curX,
                curY,
                curW,
                curH,
                0
              );
              drawPolygon(ctx, pts, enemy.color, COLORS.strokeDark, 1);
              ctx.restore();
            }
          }
        } else if (eased > 0.01) {
          ctx.save();
          ctx.globalAlpha = eased;
          for (let i = 0; i < targetEnemies.length; i++) {
            const e = targetEnemies[i];
            const pts = gal.getGalagaEnemyPolygon(e.tier, progress * 8, e.homeX * width, e.homeY * height, e.w * width, e.h * height, 0);
            drawPolygon(ctx, pts, e.color, COLORS.strokeDark, 1);
          }
          ctx.restore();
        }

        // 3. Keep player's horizontal position and morph Space Invaders cannon -> Galaga starfighter
        const cx = playerCx * width;
        const cy = lerp(startPlayerCy, gal.PLAYER_Y, eased) * height;

        const cannonAlpha = clamp(1 - eased * 1.4, 0, 1);
        if (cannonAlpha > 0.01) {
          const cw = lerp(siState.playerW, gal.PLAYER_W, eased) * width;
          const ch = lerp(siState.playerH, gal.PLAYER_H, eased) * height;
          ctx.save();
          ctx.globalAlpha = cannonAlpha;
          const pts = si.getPlayerCannonPolygon(cx - cw / 2, cy - ch / 2, cw, ch, 0);
          drawPolygon(ctx, pts, COLORS.playerYellow, COLORS.strokeDark, 1);
          ctx.restore();
        }

        const shipAlpha = clamp((eased - 0.15) / 0.85, 0, 1);
        if (shipAlpha > 0.01) {
          const sw = lerp(siState.playerW, gal.PLAYER_W, eased) * width;
          const sh = lerp(siState.playerH, gal.PLAYER_H, eased) * height;
          ctx.save();
          ctx.globalAlpha = shipAlpha;
          const pts = gal.getGalagaShipPolygon(cx, cy, sw, sh);
          drawPolygon(ctx, pts, COLORS.playerLime, COLORS.strokeDark, 1);
          ctx.restore();
        }
      };

      return { handoff, render };
    }
  };

  // =========================================================================
  // 3b. Galaga -> Asteroids (1.0s)
  // - Morph remaining Galaga enemies into asteroids of various sizes
  // - Morph Galaga starfighter into Asteroids spaceship
  // - Move player upward toward middle of screen and slow to a stop (keep x)
  // =========================================================================
  transitions['galaga->asteroids'] = {
    duration: DEFAULT_TRANSITION_DURATION_SEC,

    prepare() {
      const gal = slides.galaga;
      const ast = slides.asteroids;
      const galState = window.galagaState || {
        playerX: 0.5,
        enemies: gal.createDefaultFormation()
      };

      const enemiesSnap = galState.enemies.filter((e) => e.alive).map((e) => ({ ...e }));
      const shipX = clamp(galState.playerX, 0.05, 0.95);
      const startCy = gal.PLAYER_Y;
      const targetCy = 0.50;

      // Morph each remaining Galaga enemy into an asteroid of varied size (large/medium/small)
      const morphPairs = [];
      let targetAsteroids;
      if (enemiesSnap.length > 0) {
        const count = enemiesSnap.length;
        const largeCount = Math.min(2, Math.max(1, Math.floor(count / 4)));
        const medCount = Math.min(3, Math.max(1, Math.floor(count / 3)));
        const largeStep = count / largeCount;
        const medStep = count / medCount;
        const largeSet = new Set();
        const medSet = new Set();
        for (let k = 0; k < largeCount; k++) largeSet.add(Math.floor((k + 0.5) * largeStep));
        for (let k = 0; k < medCount; k++) {
          let idx = Math.floor((k + 0.25) * medStep);
          while (largeSet.has(idx) && idx + 1 < count) idx++;
          if (!largeSet.has(idx)) medSet.add(idx);
        }

        targetAsteroids = enemiesSnap.map((enemy, idx) => {
          const size = largeSet.has(idx) ? 3 : medSet.has(idx) ? 2 : 1;
          let ax = clamp(enemy.x, 0.08, 0.92);
          let ay = clamp(enemy.y, 0.08, 0.92);
          const dx = ax - shipX;
          const dy = ay - targetCy;
          const dist = Math.hypot(dx, dy);
          const minSafe = ast.ASTEROID_TIERS[size].radius + 0.14;
          if (dist < minSafe) {
            const pushAngle = dist > 0.001 ? Math.atan2(dy, dx) : -Math.PI / 2;
            ax = clamp(shipX + Math.cos(pushAngle) * minSafe, 0.08, 0.92);
            ay = clamp(targetCy + Math.sin(pushAngle) * minSafe, 0.08, 0.92);
          }
          const rock = ast.makeAsteroid(ax, ay, size);
          morphPairs.push({ enemy, rock });
          return rock;
        });
      } else {
        targetAsteroids = ast.createSafeInitialAsteroids(shipX, targetCy);
      }

      const handoff = {
        shipX,
        shipY: targetCy,
        shipVx: 0,
        shipVy: 0,
        shipAngle: -Math.PI / 2,
        asteroids: targetAsteroids
      };

      const render = (ctx, width, height, progress, eased) => {
        ctx.fillStyle = COLORS.bgMain;
        ctx.fillRect(0, 0, width, height);

        // 1. Morph each remaining Galaga enemy directly into its varied-size asteroid!
        if (morphPairs.length > 0) {
          for (let i = 0; i < morphPairs.length; i++) {
            const { enemy, rock } = morphPairs[i];
            const tier = ast.ASTEROID_TIERS[rock.size];
            const curX = lerp(enemy.x, rock.x, eased) * width;
            const curY = lerp(enemy.y, rock.y, eased) * height;

            const enemyAlpha = clamp(1 - eased * 1.35, 0, 1);
            if (enemyAlpha > 0.01) {
              const targetDiamPx = rock.radius * height * 1.65;
              const curW = lerp(enemy.w * width, targetDiamPx, eased);
              const curH = lerp(enemy.h * height, targetDiamPx, eased);
              ctx.save();
              ctx.globalAlpha = enemyAlpha;
              const pts = gal.getGalagaEnemyPolygon(enemy.tier, enemy.phase + progress * 8, curX, curY, curW, curH, enemy.angle * (1 - eased));
              drawPolygon(ctx, pts, enemy.color, COLORS.strokeDark, 1);
              ctx.restore();
            }

            const rockAlpha = clamp((eased - 0.12) / 0.88, 0, 1);
            if (rockAlpha > 0.01) {
              const startR = Math.max(enemy.w * width, enemy.h * height) * 0.48;
              const endR = rock.radius * height;
              const baseR = lerp(startR, endR, eased);
              const spinAngle = rock.angle - (1 - eased) * 0.8;
              const pts = rock.offsets.map((o) => [
                curX + Math.cos(o.a + spinAngle) * baseR * o.r,
                curY + Math.sin(o.a + spinAngle) * baseR * o.r
              ]);
              ctx.save();
              ctx.globalAlpha = rockAlpha;
              drawPolygon(ctx, pts, null, tier.color, tier.lineWidth);
              ctx.restore();
            }
          }
        } else if (eased > 0.01) {
          ctx.save();
          ctx.globalAlpha = eased;
          for (let i = 0; i < targetAsteroids.length; i++) {
            const a = targetAsteroids[i];
            const tier = ast.ASTEROID_TIERS[a.size];
            const ax = a.x * width;
            const ay = a.y * height;
            const baseR = a.radius * height;
            const pts = a.offsets.map((o) => [
              ax + Math.cos(o.a + a.angle) * baseR * o.r,
              ay + Math.sin(o.a + a.angle) * baseR * o.r
            ]);
            drawPolygon(ctx, pts, null, tier.color, tier.lineWidth);
          }
          ctx.restore();
        }

        // 2. Move player upward toward middle of screen with decelerating ease-out (slows to a stop)
        //    Keep horizontal position unchanged and morph Galaga ship (11 pts) -> Asteroids dart (11 pts)
        const moveOut = 1 - Math.pow(1 - progress, 3);
        const cx = shipX * width;
        const cy = lerp(startCy, targetCy, moveOut) * height;

        const gal11 = gal.getGalagaShipPolygon(0, 0, gal.PLAYER_W * width, gal.PLAYER_H * height);
        const len = height * 0.038;
        const nose = [0, -len];
        const rightWing = [len * 0.62, len * 0.85];
        const rearNotch = [0, len * 0.42];
        const leftWing = [-len * 0.62, len * 0.85];
        const ptOn = (p0, p1, f) => [lerp(p0[0], p1[0], f), lerp(p0[1], p1[1], f)];
        const ast11 = [
          nose,
          ptOn(nose, rightWing, 0.35),
          ptOn(nose, rightWing, 0.72),
          rightWing,
          ptOn(rightWing, rearNotch, 0.5),
          rearNotch,
          rearNotch,
          ptOn(rearNotch, leftWing, 0.5),
          leftWing,
          ptOn(leftWing, nose, 0.28),
          ptOn(leftWing, nose, 0.65)
        ];

        const morphed = gal11.map((pt, i) => [
          cx + lerp(pt[0], ast11[i][0], eased),
          cy + lerp(pt[1], ast11[i][1], eased)
        ]);

        // Deceleration thruster glow while gliding upward
        const flameAlpha = Math.sin(progress * Math.PI) * 0.85;
        if (flameAlpha > 0.05) {
          const flameLen = len * (0.5 + 0.35 * Math.sin(progress * 38)) * (1 - progress * 0.5);
          ctx.save();
          ctx.globalAlpha = flameAlpha;
          drawPolygon(
            ctx,
            [
              [cx - len * 0.22, cy + len * 0.45],
              [cx, cy + len * 0.45 + flameLen],
              [cx + len * 0.22, cy + len * 0.45]
            ],
            COLORS.cream,
            COLORS.playerLime,
            1
          );
          ctx.restore();
        }

        drawPolygon(ctx, morphed, COLORS.playerLime, COLORS.strokeDark, 1);
      };

      return { handoff, render };
    }
  };

  // =========================================================================
  // 4a. Asteroids -> Star Castle (1.0s)
  // - Drive the player's ship away from the center of the map
  // - Fade in the Star Castle (2 layers of 12-segment shields + center cannon)
  // =========================================================================
  transitions['asteroids->star-castle'] = {
    duration: DEFAULT_TRANSITION_DURATION_SEC,

    prepare() {
      const ast = slides.asteroids;
      const sc = slides.starCastle;
      const astState = window.asteroidsState || {
        ship: { x: 0.5, y: 0.5, vx: 0, vy: 0, angle: -Math.PI / 2 },
        asteroids: [],
        bullets: []
      };

      const ship0 = { ...astState.ship };
      const asteroidsSnap = (astState.asteroids || []).map((a) => ({ ...a }));
      const bulletsSnap = (astState.bullets || []).map((b) => ({ ...b }));

      // Drive ship away from center (if already far from center, keep its safe outer angle; otherwise drive to lower-left 0.14, 0.72)
      const dx0 = ship0.x - 0.5;
      const dy0 = ship0.y - 0.5;
      const dist0 = Math.hypot(dx0, dy0);
      let targetX = 0.14;
      let targetY = 0.72;
      if (dist0 >= 0.34) {
        targetX = clamp(ship0.x, 0.08, 0.92);
        targetY = clamp(ship0.y, 0.10, 0.88);
      } else if (dist0 > 0.04) {
        const outAngle = Math.atan2(dy0, dx0);
        targetX = clamp(0.5 + Math.cos(outAngle) * 0.38, 0.10, 0.90);
        targetY = clamp(0.5 + Math.sin(outAngle) * 0.36, 0.12, 0.86);
      }
      const targetAngle = Math.atan2(0.5 - targetY, 0.5 - targetX);
      const deltaAngle = Math.atan2(
        Math.sin(targetAngle - ship0.angle),
        Math.cos(targetAngle - ship0.angle)
      );

      const previewRings = sc.createShieldRings();
      const previewCannon = {
        angle: Math.atan2(targetY - 0.5, targetX - 0.5),
        alive: true
      };
      const endRingAngles = [
        (previewRings[0].angle + previewRings[0].rotSpeed * DEFAULT_TRANSITION_DURATION_SEC + Math.PI * 2) % (Math.PI * 2),
        (previewRings[1].angle + previewRings[1].rotSpeed * DEFAULT_TRANSITION_DURATION_SEC + Math.PI * 2) % (Math.PI * 2)
      ];

      const handoff = {
        ship: {
          x: targetX,
          y: targetY,
          vx: 0,
          vy: 0,
          angle: targetAngle
        },
        ringAngles: endRingAngles
      };

      const render = (ctx, width, height, progress, eased) => {
        ctx.fillStyle = COLORS.bgMain;
        ctx.fillRect(0, 0, width, height);

        // 1. Fade out any remaining asteroids/bullets (e.g. if skipped via N)
        const fadeOut = Math.max(0, 1 - eased);
        if (fadeOut > 0.01) {
          ctx.save();
          ctx.globalAlpha = fadeOut;
          for (let i = 0; i < asteroidsSnap.length; i++) {
            const a = asteroidsSnap[i];
            const tier = ast.ASTEROID_TIERS[a.size];
            const ax = a.x * width;
            const ay = a.y * height;
            const baseR = a.radius * height;
            const pts = a.offsets.map((o) => [
              ax + Math.cos(o.a + a.angle) * baseR * o.r,
              ay + Math.sin(o.a + a.angle) * baseR * o.r
            ]);
            drawPolygon(ctx, pts, null, tier.color, tier.lineWidth);
          }
          const bulletR = Math.max(3.5, height * 0.009);
          for (let i = 0; i < bulletsSnap.length; i++) {
            const b = bulletsSnap[i];
            ctx.beginPath();
            ctx.arc(b.x * width, b.y * height, bulletR, 0, Math.PI * 2);
            ctx.fillStyle = COLORS.playerLime;
            ctx.fill();
          }
          ctx.restore();
        }

        // 2. Fade in the rotating Star Castle (2 layers of 12 segments + center cannon)
        if (eased > 0.01) {
          const animRings = previewRings.map((r) => ({
            ...r,
            angle: r.angle + r.rotSpeed * progress * DEFAULT_TRANSITION_DURATION_SEC
          }));
          sc.drawStarCastle(ctx, width, height, animRings, previewCannon, eased);
        }

        // 3. Drive player ship smoothly away from the center of the map
        const curShip = {
          x: lerp(ship0.x, targetX, eased),
          y: lerp(ship0.y, targetY, eased),
          angle: ship0.angle + deltaAngle * eased,
          thrustPhase: progress * 36
        };
        sc.drawShip(ctx, width, height, curShip, progress < 0.85);
      };

      return { handoff, render };
    }
  };

  // =========================================================================
  // 4b. Star Castle -> Lunar Lander (1.0s)
  // - Drive the player's ship to the upper-left area facing right with a
  //   small rightward velocity
  // - Slide the Lunar Lander ground upward from the bottom
  // =========================================================================
  transitions['star-castle->lunar-lander'] = {
    duration: DEFAULT_TRANSITION_DURATION_SEC,

    prepare() {
      const sc = slides.starCastle;
      const ll = slides.lunarLander;
      const scState = window.starCastleState || {
        ship: { x: 0.14, y: 0.72, vx: 0, vy: 0, angle: -Math.PI / 4 },
        rings: sc.createShieldRings(),
        cannon: { angle: 0, alive: false },
        bullets: []
      };

      const ship0 = { ...scState.ship };
      const ringsSnap = (scState.rings || []).map((r) => ({ ...r, segments: r.segments.slice() }));
      const cannonSnap = { ...scState.cannon };
      const bulletsSnap = (scState.bullets || []).map((b) => ({ ...b }));

      // Target upper-left position facing right (angle = 0) with small rightward velocity
      const targetX = 0.14;
      const targetY = 0.15;
      const targetVx = 0.065;
      const targetVy = 0;
      const targetAngle = 0;

      const deltaAngle = Math.atan2(
        Math.sin(targetAngle - ship0.angle),
        Math.cos(targetAngle - ship0.angle)
      );

      const D = DEFAULT_TRANSITION_DURATION_SEC;
      const m0x = (ship0.vx || 0) * D;
      const m0y = (ship0.vy || 0) * D;
      const m1x = targetVx * D;
      const m1y = targetVy * D;

      const handoff = {
        ship: {
          x: targetX,
          y: targetY,
          vx: targetVx,
          vy: targetVy,
          angle: targetAngle
        }
      };

      const render = (ctx, width, height, progress, eased) => {
        ctx.fillStyle = COLORS.bgMain;
        ctx.fillRect(0, 0, width, height);

        // 1. Fade out remaining Star Castle shields/cannon/bullets
        const fadeOut = Math.max(0, 1 - eased);
        if (fadeOut > 0.01) {
          sc.drawStarCastle(ctx, width, height, ringsSnap, cannonSnap, fadeOut);
          const bulletR = Math.max(3.5, height * 0.009);
          ctx.save();
          ctx.globalAlpha = fadeOut;
          for (let i = 0; i < bulletsSnap.length; i++) {
            const b = bulletsSnap[i];
            ctx.beginPath();
            ctx.arc(b.x * width, b.y * height, bulletR, 0, Math.PI * 2);
            ctx.fillStyle = COLORS.playerLime;
            ctx.fill();
          }
          ctx.restore();
        }

        // 2. Slide Lunar Lander's red ground bar + 3 red trapezoid pads upward from bottom
        const groundOffsetY = (1 - eased) * height * 0.28;
        ll.drawLunarTerrain(ctx, width, height, groundOffsetY);

        // 3. Drive player ship along cubic Hermite curve to upper-left facing right with small rightward velocity
        const t = progress;
        const t2 = t * t;
        const t3 = t2 * t;
        const h00 = 2 * t3 - 3 * t2 + 1;
        const h10 = t3 - 2 * t2 + t;
        const h01 = -2 * t3 + 3 * t2;
        const h11 = t3 - t2;

        const sx = (h00 * ship0.x + h10 * m0x + h01 * targetX + h11 * m1x) * width;
        const sy = (h00 * ship0.y + h10 * m0y + h01 * targetY + h11 * m1y) * height;
        const angle = ship0.angle + deltaAngle * eased;
        const len = height * 0.038;
        const cos = Math.cos(angle);
        const sin = Math.sin(angle);
        const toWorld = (lx, ly) => [sx + lx * cos - ly * sin, sy + lx * sin + ly * cos];

        // Thruster flame while driving into upper-left
        const flameLen = len * (0.45 + 0.3 * Math.sin(progress * 36));
        drawPolygon(
          ctx,
          [
            toWorld(-len * 0.45, -len * 0.22),
            toWorld(-len * 0.45 - flameLen, 0),
            toWorld(-len * 0.45, len * 0.22)
          ],
          COLORS.cream,
          COLORS.playerLime,
          1
        );

        drawPolygon(
          ctx,
          [
            toWorld(len, 0),
            toWorld(-len * 0.85, -len * 0.62),
            toWorld(-len * 0.42, 0),
            toWorld(-len * 0.85, len * 0.62)
          ],
          COLORS.playerLime,
          COLORS.strokeDark,
          1
        );
      };

      return { handoff, render };
    }
  };

  // =========================================================================
  // 5. Lunar Lander -> Missile Command (0.5s)
  // - Slide all 6 city objects up from the bottom of the screen
  // - Add the missile icons one-by-one to each base
  // - Shrink the landed Asteroids spaceship to missile size (becomes +1 missile)
  // =========================================================================
  transitions['lunar-lander->missile-command'] = {
    duration: DEFAULT_TRANSITION_DURATION_SEC,

    prepare() {
      const llState = window.lunarLanderState || {
        ship: { x: 0.478, y: 0.76, angle: -Math.PI / 2 },
        outcome: null,
        sparks: []
      };
      const mc = slides.missileCommand;
      const citiesPreview = mc.createCities();
      const basesPreview = mc.createBasesState();
      const landed = llState.outcome === 'landed';
      const shipSnap = { ...llState.ship };
      const sparksSnap = (llState.sparks || []).map((s) => ({ ...s }));

      // Target resting position for shrunken landed spaceship (sits cleanly on flat surface as bonus missile)
      const bonusX = clamp(shipSnap.x, 0.04, 0.96);
      const bonusY = clamp(shipSnap.y + 0.014, 0.72, mc.GROUND_Y - 0.018);

      const handoff = {
        bonusShipMissile: landed ? { x: bonusX, y: bonusY, active: true } : null
      };

      const render = (ctx, width, height, progress, eased) => {
        ctx.fillStyle = COLORS.bgMain;
        ctx.fillRect(0, 0, width, height);

        // 1. Slide all 6 city objects up from below the ground bar (clipped neatly above ground)
        const cityOffsetY = (1 - eased) * height * 0.14;
        ctx.save();
        ctx.beginPath();
        ctx.rect(0, 0, width, mc.GROUND_Y * height + 2);
        ctx.clip();
        for (let i = 0; i < citiesPreview.length; i++) {
          const c = citiesPreview[i];
          mc.drawCityCluster(ctx, c.x * width, mc.GROUND_Y * height + cityOffsetY, c.w * width, c.h * height);
        }
        ctx.restore();

        // 2. Red terrain + 3 bases with yellow missile icons popping in one-by-one
        mc.drawBasesAndTerrain(ctx, width, height, basesPreview, progress);

        // 3. Fade out any Lunar Lander crash/touchdown sparks
        const sparkAlpha = Math.max(0, 1 - eased);
        if (sparkAlpha > 0.01 && sparksSnap.length > 0) {
          ctx.save();
          ctx.globalAlpha = sparkAlpha;
          for (let i = 0; i < sparksSnap.length; i++) {
            const s = sparksSnap[i];
            const r = s.size * height * sparkAlpha;
            const cx = s.x * width;
            const cy = s.y * height;
            drawPolygon(ctx, [[cx, cy - r], [cx + r, cy], [cx, cy + r], [cx - r, cy]], s.color, null, 0);
          }
          ctx.restore();
        }

        // 4. Shrink landed spaceship down to exact missile chevron size (or fade out if skipped mid-air)
        if (landed) {
          const sx = lerp(shipSnap.x, bonusX, eased) * width;
          const sy = lerp(shipSnap.y, bonusY, eased) * height;
          const startLen = height * 0.038;
          const endLen = height * 0.019;
          const len = lerp(startLen, endLen, eased);
          const endHalfW = width * 0.0075;
          const halfW = lerp(startLen * 0.62, endHalfW, eased);
          const angle = -Math.PI / 2;
          const cos = Math.cos(angle);
          const sin = Math.sin(angle);
          const toWorld = (lx, ly) => [sx + lx * cos - ly * sin, sy + lx * sin + ly * cos];
          drawPolygon(
            ctx,
            [
              toWorld(len, 0),
              toWorld(-len * 0.9, -halfW),
              toWorld(-len * 0.38, 0),
              toWorld(-len * 0.9, halfW)
            ],
            COLORS.playerLime,
            COLORS.strokeDark,
            Math.max(0, 1 - eased)
          );
        } else if (llState.outcome !== 'crashed') {
          const fadeOut = Math.max(0, 1 - eased);
          if (fadeOut > 0.01) {
            const sx = shipSnap.x * width;
            const sy = shipSnap.y * height;
            const len = height * 0.038 * (0.4 + 0.6 * fadeOut);
            const cos = Math.cos(shipSnap.angle || 0);
            const sin = Math.sin(shipSnap.angle || 0);
            const toWorld = (lx, ly) => [sx + lx * cos - ly * sin, sy + lx * sin + ly * cos];
            ctx.save();
            ctx.globalAlpha = fadeOut;
            drawPolygon(
              ctx,
              [
                toWorld(len, 0),
                toWorld(-len * 0.85, -len * 0.62),
                toWorld(-len * 0.42, 0),
                toWorld(-len * 0.85, len * 0.62)
              ],
              COLORS.playerLime,
              COLORS.strokeDark,
              1
            );
            ctx.restore();
          }
        }

        // 5. Gently fade in Missile Command crosshair
        if (eased > 0.05) {
          ctx.save();
          ctx.globalAlpha = eased;
          mc.drawCrosshair(ctx, 0.245 * width, 0.41 * height, height, 0);
          ctx.restore();
        }
      };

      return { handoff, render };
    }
  };

  // =========================================================================
  // 6. Missile Command -> Rampage (0.5s)
  // - Zoom into one remaining city so it morphs into Rampage's buildings & ground
  // - Fade out the bases, crosshairs, and any remaining missiles in the air
  // - Slide the Rampage blue helicopter in from the left
  // =========================================================================
  transitions['missile-command->rampage'] = {
    duration: DEFAULT_TRANSITION_DURATION_SEC,

    prepare() {
      const mc = slides.missileCommand;
      const rp = slides.rampage;
      const mcState = window.missileCommandState || mc.createInitialMissileCommandState();

      // Pick a remaining city (preferring one nearest screen center)
      const aliveCities = mcState.cities.filter((c) => c.alive);
      let chosenCity = aliveCities[0] || mcState.cities[2];
      let bestDist = Infinity;
      for (let i = 0; i < aliveCities.length; i++) {
        const d = Math.abs(aliveCities[i].x - 0.5);
        if (d < bestDist) {
          bestDist = d;
          chosenCity = aliveCities[i];
        }
      }

      const otherCities = mcState.cities.filter((c) => c.alive && c !== chosenCity).map((c) => ({ ...c }));
      const basesSnap = mcState.bases.map((b) => ({ ...b }));
      const enemySnap = (mcState.enemyMissiles || []).map((m) => ({ ...m }));
      const counterSnap = (mcState.counterMissiles || []).map((cm) => ({ ...cm }));
      const crosshairSnap = { x: mcState.crosshairX, y: mcState.crosshairY };
      const bonusSnap = mcState.bonusShipMissile && mcState.bonusShipMissile.active ? { ...mcState.bonusShipMissile } : null;

      const rampageBldgs = rp.createCityBuildings();

      // Mini-city building rects inside chosenCity
      const cityLeft = chosenCity.x - chosenCity.w / 2;
      const cityBottom = mc.GROUND_Y;
      const miniSpecs = [
        { rx: 0.03, rw: 0.29, rh: 0.59, color: COLORS.bldgBlue, floors: 4, cols: 4 },
        { rx: 0.355, rw: 0.29, rh: 0.96, color: COLORS.bldgMauve, floors: 7, cols: 4 },
        { rx: 0.68, rw: 0.29, rh: 0.96, color: COLORS.bldgPink, floors: 7, cols: 4 }
      ];
      const startRects = miniSpecs.map((s) => ({
        x: cityLeft + s.rx * chosenCity.w,
        y: cityBottom - s.rh * chosenCity.h,
        w: s.rw * chosenCity.w,
        h: s.rh * chosenCity.h,
        color: s.color,
        floors: s.floors,
        cols: s.cols
      }));

      const handoff = {
        helicopterX: 0.21,
        helicopterY: 0.17,
        freshCity: true
      };

      const render = (ctx, width, height, progress, eased) => {
        ctx.fillStyle = COLORS.bgMain;
        ctx.fillRect(0, 0, width, height);

        const fadeOut = Math.max(0, 1 - eased);
        const pivotX = chosenCity.x * width;
        const pivotY = mc.GROUND_Y * height;
        const zoomScale = 1 + eased * 4.5;

        // 1. Fade out Missile Command bases, other cities, crosshairs, and in-air missiles while zooming outward
        if (fadeOut > 0.01) {
          ctx.save();
          ctx.globalAlpha = fadeOut;
          ctx.translate(pivotX, pivotY);
          ctx.scale(zoomScale, zoomScale);
          ctx.translate(-pivotX, -pivotY);

          // In-air enemy missiles
          for (let i = 0; i < enemySnap.length; i++) {
            const m = enemySnap[i];
            ctx.strokeStyle = COLORS.blueDark;
            ctx.lineWidth = Math.max(2, width * 0.0022);
            ctx.beginPath();
            ctx.moveTo(m.startX * width, m.startY * height);
            ctx.lineTo(m.x * width, m.y * height);
            ctx.stroke();
          }
          // In-air counter missiles
          for (let i = 0; i < counterSnap.length; i++) {
            const cm = counterSnap[i];
            ctx.strokeStyle = COLORS.playerLime;
            ctx.lineWidth = Math.max(1.8, width * 0.0018);
            ctx.beginPath();
            ctx.moveTo(cm.startX * width, cm.startY * height);
            ctx.lineTo(cm.x * width, cm.y * height);
            ctx.stroke();
          }
          // Other surviving cities
          for (let i = 0; i < otherCities.length; i++) {
            const c = otherCities[i];
            mc.drawCityCluster(ctx, c.x * width, mc.GROUND_Y * height, c.w * width, c.h * height);
          }
          // 3 Red bases + ground bar + remaining missiles
          mc.drawBasesAndTerrain(ctx, width, height, basesSnap, 1);
          if (bonusSnap) {
            mc.drawRocketChevron(ctx, bonusSnap.x * width, bonusSnap.y * height, width * 0.015, height * 0.036);
          }
          // Crosshair
          mc.drawCrosshair(ctx, crosshairSnap.x * width, crosshairSnap.y * height, height, 0);
          ctx.restore();
        }

        // 2. Zoom chosen city's 3 buildings smoothly into Rampage's exact 3 skyscrapers
        for (let bi = 0; bi < rampageBldgs.length; bi++) {
          const r0 = startRects[bi];
          const r1 = rampageBldgs[bi];
          const bx = lerp(r0.x, r1.x, eased) * width;
          const by = lerp(r0.y, r1.y, eased) * height;
          const bw = lerp(r0.w, r1.w, eased) * width;
          const bh = lerp(r0.h, r1.h, eased) * height;

          drawPolygon(ctx, [[bx, by], [bx + bw, by], [bx + bw, by + bh], [bx, by + bh]], r1.color, COLORS.strokeDark, 1);

          // Windows scale up seamlessly with the zooming buildings
          const padX = bw * 0.065;
          const stepX = (bw - padX * 2) / r1.cols;
          const topPad = lerp(bh * 0.05, height * 0.02, eased);
          const stepY = (bh - topPad - lerp(bh * 0.03, height * 0.015, eased)) / r1.floors;
          const winW = stepX * 0.72;
          const winH = stepY * 0.62;
          for (let r = 0; r < r1.floors; r++) {
            for (let c = 0; c < r1.cols; c++) {
              const wx = bx + padX + c * stepX + (stepX - winW) / 2;
              const wy = by + topPad + r * stepY + (stepY - winH) / 2;
              drawPolygon(
                ctx,
                [[wx, wy], [wx + winW, wy], [wx + winW, wy + winH], [wx, wy + winH]],
                COLORS.lightGrey,
                COLORS.strokeDark,
                Math.max(0.4, eased)
              );
            }
          }
        }

        // 3. Morph city's red base strip into Rampage's full red street (#CC0000 matching Slide 10)
        const gx = lerp(cityLeft, 0.014, eased) * width;
        const gw = lerp(chosenCity.w, 0.972, eased) * width;
        const gy = lerp(mc.GROUND_Y, rp.GROUND_Y, eased) * height;
        const gh = lerp(0.052, 0.044, eased) * height;
        drawPolygon(ctx, [[gx, gy], [gx + gw, gy], [gx + gw, gy + gh], [gx, gy + gh]], COLORS.redBase, COLORS.strokeDark, 1);

        // 4. Gently fade in Rampage giant yellow King Kong ape
        if (eased > 0.25) {
          const charAlpha = clamp((eased - 0.25) / 0.75, 0, 1);
          ctx.save();
          ctx.globalAlpha = charAlpha;
          rp.drawMonster(ctx, 0.18 * width, 0.72 * height, height * 0.25, 1, 0, 0, 0, 'climb', 0, 0, 1);
          ctx.restore();
        }

        // 5. Slide the Rampage blue helicopter in from the left!
        const heliX = lerp(-0.14, 0.21, eased) * width;
        const heliY = 0.17 * height;
        rp.drawHelicopter(ctx, heliX, heliY, height * 0.11, 1, progress * 24);
      };

      return { handoff, render };
    }
  };

  // =========================================================================
  // 7. Rampage -> Tetris (0.5s)
  // - Zoom out each remaining building into a 2x2 or 2x3 Tetris block stack
  //   that pre-populates the Tetris well on the next slide
  // - Fade out people, monster, windows, and building damage
  // - If a helicopter is on screen, slide it off the screen to the right
  // =========================================================================
  transitions['rampage->tetris'] = {
    duration: DEFAULT_TRANSITION_DURATION_SEC,

    prepare() {
      const rp = slides.rampage;
      const tet = slides.tetris;
      const rpState = window.rampageState || {
        buildings: rp.createCityBuildings(),
        monster: { x: 0.18, y: 0.72, facing: 1, climbPhase: 0, punchTimer: 0, hitFlashTimer: 0 },
        helicopter: { active: true, x: 0.21, y: 0.17, vx: 0.13, rotorPhase: 0 },
        people: [],
        shots: [],
        debris: []
      };

      // Map each surviving Rampage building to a 2x2 (4-story) or 2x3 (7-story) Tetris block stack
      const stackSpecs = [
        { colStart: 1, cols: 2, rows: 2 }, // Left building (4 floors) -> 2x2 stack
        { colStart: 4, cols: 2, rows: 3 }, // Center building (7 floors) -> 2x3 stack
        { colStart: 7, cols: 2, rows: 3 }  // Right building (7 floors) -> 2x3 stack
      ];

      const prefilledBoard = tet.createEmptyBoard();
      const morphBuildings = [];
      for (let i = 0; i < rpState.buildings.length; i++) {
        const b = rpState.buildings[i];
        if (b.collapsed || b.collapsing) continue;
        const spec = stackSpecs[i] || { colStart: 1 + i * 3, cols: 2, rows: 2 };
        const rowStart = tet.ROWS - spec.rows;
        for (let r = rowStart; r < tet.ROWS; r++) {
          for (let c = spec.colStart; c < spec.colStart + spec.cols; c++) {
            prefilledBoard[r][c] = b.color;
          }
        }
        morphBuildings.push({
          x: b.x,
          y: b.y,
          w: b.w,
          h: b.h,
          baseH: b.baseH,
          floors: b.floors,
          cols: b.cols,
          color: b.color,
          windows: b.windows.map((w) => ({ ...w })),
          targetColStart: spec.colStart,
          targetRowStart: rowStart,
          targetCols: spec.cols,
          targetRows: spec.rows
        });
      }

      const monsterSnap = { ...rpState.monster };
      const heliSnap = rpState.helicopter ? { ...rpState.helicopter } : { active: false };
      const tankSnap = rpState.tank ? { ...rpState.tank } : { active: false };
      const peopleSnap = (rpState.people || []).map((p) => ({ ...p }));

      const handoff = { prefilledBoard };

      const render = (ctx, width, height, progress, eased) => {
        ctx.fillStyle = COLORS.bgMain;
        ctx.fillRect(0, 0, width, height);

        const fadeOut = Math.max(0, 1 - eased);
        const well = tet.getWellGeometry(width, height);

        // 1. Fade in Tetris divider, well grid, Next Piece label & preview, and starting active piece
        if (eased > 0.02) {
          ctx.save();
          ctx.globalAlpha = eased;

          ctx.strokeStyle = COLORS.accentTeal;
          ctx.lineWidth = 1.5;
          ctx.beginPath();
          ctx.moveTo(well.dividerX + 0.5, 0);
          ctx.lineTo(well.dividerX + 0.5, height);
          ctx.stroke();

          ctx.strokeStyle = 'rgba(0, 151, 167, 0.22)';
          ctx.lineWidth = 1;
          for (let c = 1; c < tet.COLS; c++) {
            const gx = well.wellX + c * well.cellSize + 0.5;
            ctx.beginPath();
            ctx.moveTo(gx, well.wellY);
            ctx.lineTo(gx, well.wellY + well.wellH);
            ctx.stroke();
          }
          for (let r = 1; r < tet.ROWS; r++) {
            const gy = well.wellY + r * well.cellSize + 0.5;
            ctx.beginPath();
            ctx.moveTo(well.wellX, gy);
            ctx.lineTo(well.wellX + well.wellW, gy);
            ctx.stroke();
          }
          ctx.strokeStyle = 'rgba(0, 151, 167, 0.6)';
          ctx.strokeRect(well.wellX + 0.5, well.wellY + 0.5, well.wellW - 1, well.wellH - 1);

          // Active starting O-piece at top of well
          const oShape = tet.TETROMINOES.O.shapes[0];
          for (let i = 0; i < oShape.length; i++) {
            const [cx, cy] = oShape[i];
            tet.drawCellPolygon(ctx, well.wellX + (4 + cx) * well.cellSize, well.wellY + cy * well.cellSize, well.cellSize, COLORS.playerLime);
          }

          // Right panel "Next piece:" and L preview
          const rightW = width - well.dividerX;
          ctx.font = `400 ${Math.round(Math.max(16, height * 0.044))}px 'Roboto Mono', monospace`;
          ctx.fillStyle = COLORS.blue2;
          ctx.textAlign = 'center';
          ctx.textBaseline = 'top';
          ctx.fillText('Next piece:', well.dividerX + rightW * 0.5, height * 0.018);

          const nextShape = tet.TETROMINOES.L.shapes[0];
          const previewCell = Math.max(well.cellSize, Math.floor(height * 0.056));
          const previewStartX = well.dividerX + rightW * 0.26;
          const previewStartY = height * 0.135;
          for (let i = 0; i < nextShape.length; i++) {
            const [cx, cy] = nextShape[i];
            tet.drawCellPolygon(ctx, previewStartX + cx * previewCell, previewStartY + cy * previewCell, previewCell, COLORS.blue2);
          }

          ctx.restore();
        }

        // 2. Fade out Rampage red street (#CC0000 matching Slide 10)
        if (fadeOut > 0.01) {
          ctx.save();
          ctx.globalAlpha = fadeOut;
          const gx = width * 0.014;
          const gw = width * 0.972;
          const gy = rp.GROUND_Y * height;
          const gh = height * 0.044;
          drawPolygon(ctx, [[gx, gy], [gx + gw, gy], [gx + gw, gy + gh], [gx, gy + gh]], COLORS.redBase, COLORS.strokeDark, 1);
          ctx.restore();
        }

        // 3. Zoom out each surviving Rampage building into its 2x2 or 2x3 Tetris block stack!
        for (let bi = 0; bi < morphBuildings.length; bi++) {
          const b = morphBuildings[bi];
          const tx = well.wellX + b.targetColStart * well.cellSize;
          const ty = well.wellY + b.targetRowStart * well.cellSize;
          const tw = b.targetCols * well.cellSize;
          const th = b.targetRows * well.cellSize;

          const bx = lerp(b.x * width, tx, eased);
          const by = lerp(b.y * height, ty, eased);
          const bw = lerp(b.w * width, tw, eased);
          const bh = lerp(b.h * height, th, eased);

          // Draw morphing building shell fading into individual Tetris cells
          if (fadeOut > 0.05) {
            ctx.save();
            ctx.globalAlpha = Math.min(1, fadeOut * 1.4);
            drawPolygon(ctx, [[bx, by], [bx + bw, by], [bx + bw, by + bh], [bx, by + bh]], b.color, COLORS.strokeDark, 1);

            // Fade out all windows, cracks, damage holes, and window people
            ctx.globalAlpha = fadeOut;
            const padX = bw * 0.065;
            const stepX = (bw - padX * 2) / b.cols;
            const stepY = ((bh * (b.baseH - 0.035)) / b.baseH) / b.floors;
            const winW = stepX * 0.72;
            const winH = stepY * 0.62;
            for (let wi = 0; wi < b.windows.length; wi++) {
              const win = b.windows[wi];
              const wx = bx + padX + win.col * stepX + (stepX - winW) / 2;
              const wy = by + bh * 0.03 + win.row * stepY + (stepY - winH) / 2;
              if (win.damage >= 2) {
                drawPolygon(ctx, [[wx, wy], [wx + winW, wy], [wx + winW, wy + winH], [wx, wy + winH]], COLORS.bgSidebar, COLORS.strokeDark, 0.8);
              } else {
                drawPolygon(ctx, [[wx, wy], [wx + winW, wy], [wx + winW, wy + winH], [wx, wy + winH]], COLORS.lightGrey, COLORS.strokeDark, 0.8);
              }
            }
            ctx.restore();
          }

          // Cross-fade in the crisp 2x2 or 2x3 Tetris block stack cells
          if (eased > 0.15) {
            const cellAlpha = clamp((eased - 0.15) / 0.85, 0, 1);
            const curCellW = bw / b.targetCols;
            const curCellH = bh / b.targetRows;
            ctx.save();
            ctx.globalAlpha = cellAlpha;
            for (let r = 0; r < b.targetRows; r++) {
              for (let c = 0; c < b.targetCols; c++) {
                const cx = bx + c * curCellW;
                const cy = by + r * curCellH;
                const padX = Math.max(1, curCellW * 0.055);
                const padY = Math.max(1, curCellH * 0.055);
                drawPolygon(
                  ctx,
                  [
                    [cx + padX, cy + padY],
                    [cx + curCellW - padX, cy + padY],
                    [cx + curCellW - padX, cy + curCellH - padY],
                    [cx + padX, cy + curCellH - padY]
                  ],
                  b.color,
                  COLORS.strokeDark,
                  1
                );
              }
            }
            ctx.restore();
          }
        }

        // 4. Fade out Rampage people, tank (if present), and giant yellow King Kong ape
        if (fadeOut > 0.01) {
          ctx.save();
          ctx.globalAlpha = fadeOut;
          for (let i = 0; i < peopleSnap.length; i++) {
            const p = peopleSnap[i];
            let py = rp.GROUND_Y * height;
            if (p.onRoofOf >= 0 && rpState.buildings[p.onRoofOf] && !rpState.buildings[p.onRoofOf].collapsed) {
              py = rpState.buildings[p.onRoofOf].y * height;
            }
            rp.drawPerson(ctx, p.x * width, py, height * 0.065, p.phase);
          }
          if (tankSnap.active && typeof rp.drawTank === 'function') {
            rp.drawTank(ctx, tankSnap.x * width, rp.GROUND_Y * height, height * 0.115, tankSnap.facing || -1, tankSnap.treadPhase || 0, 0, tankSnap.hp);
          }
          rp.drawMonster(
            ctx,
            monsterSnap.x * width,
            monsterSnap.y * height,
            height * 0.25,
            monsterSnap.facing,
            monsterSnap.climbPhase,
            monsterSnap.punchTimer,
            monsterSnap.hitFlashTimer,
            monsterSnap.stance || 'climb',
            monsterSnap.walkPhase || 0,
            monsterSnap.eatTimer || 0,
            monsterSnap.punchHand || 1
          );
          ctx.restore();
        }

        // 5. If helicopter is on screen, slide it off the screen to the right!
        if (heliSnap.active) {
          const hx = lerp(heliSnap.x, 1.16, eased) * width;
          const hy = heliSnap.y * height;
          rp.drawHelicopter(ctx, hx, hy, height * 0.11, 1, (heliSnap.rotorPhase || 0) + progress * 24);
        }
      };

      return { handoff, render };
    }
  };

  // =========================================================================
  // 8. Tetris -> Qix (0.5s)
  // - Shift Tetris well contents to far left edge at bottom of Qix play area
  //   and morph them into solid rectangle shapes that pre-populate Qix board
  // - Fade out the "Next piece:" display
  // =========================================================================
  transitions['tetris->qix'] = {
    duration: DEFAULT_TRANSITION_DURATION_SEC,

    prepare() {
      const tet = slides.tetris;
      const qix = slides.qix;
      const tetState = window.tetrisState || {
        board: tet.createEmptyBoard(),
        active: null,
        nextType: 'L'
      };

      const hexToRgb = (hex) => {
        const clean = (hex || '#3C78D8').replace('#', '');
        const num = parseInt(clean, 16);
        return [(num >> 16) & 255, (num >> 8) & 255, num & 255];
      };

      const mapTetrisColorToQixCode = (color) => {
        if (!color) return 2;
        const c = color.toUpperCase();
        if (c === '#A4C2F4' || c === '#C9DAF8' || c === '#9FC5E8' || c === '#F4CCCC') return 3; // #A4C2F4
        if (c === '#6D9EEB' || c === '#D5A6BD') return 4; // #3D85C6
        return 2; // #3C78D8
      };

      const prefilledCells = qix.createEmptyGrid();
      const blocks = [];
      for (let r = 0; r < tet.ROWS; r++) {
        for (let c = 0; c < tet.COLS; c++) {
          const col = tetState.board[r] && tetState.board[r][c];
          if (!col) continue;
          const qCode = mapTetrisColorToQixCode(col);
          const qx0 = 1 + c * 3;
          const qy0 = (qix.GH - 1) - (tet.ROWS - r) * 2;
          for (let dy = 0; dy < 2; dy++) {
            for (let dx = 0; dx < 3; dx++) {
              const gx = qx0 + dx;
              const gy = qy0 + dy;
              if (gx > 0 && gx < qix.GW - 1 && gy > 0 && gy < qix.GH - 1) {
                prefilledCells[gy * qix.GW + gx] = qCode;
              }
            }
          }
          blocks.push({
            r,
            c,
            qx0,
            qy0,
            startRgb: hexToRgb(col),
            endRgb: hexToRgb(qix.CLAIM_COLORS[qCode])
          });
        }
      }

      const activeSnap = tetState.active ? { ...tetState.active } : null;
      const nextTypeSnap = tetState.nextType || 'L';

      const handoff = { prefilledCells };

      const render = (ctx, width, height, progress, eased) => {
        ctx.fillStyle = COLORS.bgMain;
        ctx.fillRect(0, 0, width, height);

        const fadeOut = Math.max(0, 1 - eased);
        const well = tet.getWellGeometry(width, height);
        const bx = qix.BOX.x * width;
        const by = qix.BOX.y * height;
        const bw = qix.BOX.w * width;
        const bh = qix.BOX.h * height;
        const cw = bw / (qix.GW - 1);
        const ch = bh / (qix.GH - 1);

        // 1. Fade out Tetris vertical divider, well grid, active piece, and "Next piece:" display
        if (fadeOut > 0.01) {
          ctx.save();
          ctx.globalAlpha = fadeOut;

          ctx.strokeStyle = COLORS.accentTeal;
          ctx.lineWidth = 1.5;
          ctx.beginPath();
          ctx.moveTo(well.dividerX + 0.5, 0);
          ctx.lineTo(well.dividerX + 0.5, height);
          ctx.stroke();

          ctx.strokeStyle = 'rgba(0, 151, 167, 0.22)';
          ctx.lineWidth = 1;
          for (let c = 1; c < tet.COLS; c++) {
            const gx = well.wellX + c * well.cellSize + 0.5;
            ctx.beginPath();
            ctx.moveTo(gx, well.wellY);
            ctx.lineTo(gx, well.wellY + well.wellH);
            ctx.stroke();
          }
          for (let r = 1; r < tet.ROWS; r++) {
            const gy = well.wellY + r * well.cellSize + 0.5;
            ctx.beginPath();
            ctx.moveTo(well.wellX, gy);
            ctx.lineTo(well.wellX + well.wellW, gy);
            ctx.stroke();
          }
          ctx.strokeStyle = 'rgba(0, 151, 167, 0.6)';
          ctx.strokeRect(well.wellX + 0.5, well.wellY + 0.5, well.wellW - 1, well.wellH - 1);

          // Active falling piece (if any)
          if (activeSnap && tet.TETROMINOES[activeSnap.type]) {
            const shape = tet.TETROMINOES[activeSnap.type].shapes[activeSnap.rot % 4];
            for (let i = 0; i < shape.length; i++) {
              const ax = activeSnap.x + shape[i][0];
              const ay = activeSnap.y + shape[i][1];
              if (ay >= 0) {
                tet.drawCellPolygon(ctx, well.wellX + ax * well.cellSize, well.wellY + ay * well.cellSize, well.cellSize, COLORS.playerLime);
              }
            }
          }

          // Fade out "Next piece:" heading and preview piece
          const rightW = width - well.dividerX;
          ctx.font = `400 ${Math.round(Math.max(16, height * 0.044))}px 'Roboto Mono', monospace`;
          ctx.fillStyle = COLORS.blue2;
          ctx.textAlign = 'center';
          ctx.textBaseline = 'top';
          ctx.fillText('Next piece:', well.dividerX + rightW * 0.5, height * 0.018);

          const nextShape = tet.TETROMINOES[nextTypeSnap].shapes[0];
          const previewCell = Math.max(well.cellSize, Math.floor(height * 0.056));
          let minCx = 99, maxCx = -99, minCy = 99;
          for (let i = 0; i < nextShape.length; i++) {
            minCx = Math.min(minCx, nextShape[i][0]);
            maxCx = Math.max(maxCx, nextShape[i][0]);
            minCy = Math.min(minCy, nextShape[i][1]);
          }
          const previewW = (maxCx - minCx + 1) * previewCell;
          const previewStartX = well.dividerX + rightW * 0.26 - (previewW - previewCell * 2) * 0.25;
          const previewStartY = height * 0.135;
          for (let i = 0; i < nextShape.length; i++) {
            const [cx, cy] = nextShape[i];
            tet.drawCellPolygon(
              ctx,
              previewStartX + (cx - minCx) * previewCell,
              previewStartY + (cy - minCy) * previewCell,
              previewCell,
              COLORS.blue2
            );
          }

          ctx.restore();
        }

        // 2. Shift Tetris well blocks to far-left bottom of Qix play area & merge into solid rectangles
        for (let i = 0; i < blocks.length; i++) {
          const b = blocks[i];
          const sx = well.wellX + b.c * well.cellSize;
          const sy = well.wellY + b.r * well.cellSize;
          const sw = well.cellSize;
          const sh = well.cellSize;

          const tx = bx + (b.qx0 - 0.5) * cw;
          const ty = by + (b.qy0 - 0.5) * ch;
          const tw = 3 * cw + 0.6;
          const th = 2 * ch + 0.6;

          const pad = Math.max(0, (1 - eased) * Math.max(1, sw * 0.055));
          const x = lerp(sx, tx, eased) + pad;
          const y = lerp(sy, ty, eased) + pad;
          const w = lerp(sw, tw, eased) - pad * 2;
          const h = lerp(sh, th, eased) - pad * 2;

          const cr = Math.round(lerp(b.startRgb[0], b.endRgb[0], eased));
          const cg = Math.round(lerp(b.startRgb[1], b.endRgb[1], eased));
          const cb = Math.round(lerp(b.startRgb[2], b.endRgb[2], eased));
          ctx.fillStyle = `rgb(${cr}, ${cg}, ${cb})`;
          ctx.fillRect(x, y, w, h);

          if (fadeOut > 0.05) {
            ctx.save();
            ctx.globalAlpha = fadeOut;
            ctx.strokeStyle = COLORS.strokeDark;
            ctx.lineWidth = 1;
            ctx.strokeRect(x, y, w, h);
            ctx.restore();
          }
        }

        // 3. Fade in Qix bright green outer border, blue Qix stick, and top-center yellow player diamond
        if (eased > 0.02) {
          ctx.save();
          ctx.globalAlpha = eased;

          ctx.strokeStyle = COLORS.frogGreen;
          ctx.lineWidth = 2.2;
          ctx.strokeRect(bx, by, bw, bh);

          // Blue Qix initial stick in open right area
          ctx.strokeStyle = COLORS.frogBlue;
          ctx.lineWidth = 2.2;
          ctx.beginPath();
          ctx.moveTo(bx + qix.GW * 0.62 * cw, by + qix.GH * 0.28 * ch);
          ctx.lineTo(bx + qix.GW * 0.80 * cw, by + qix.GH * 0.48 * ch);
          ctx.stroke();

          // Yellow player diamond at top center of Qix board
          const px = bx + Math.floor(qix.GW / 2) * cw;
          const py = by;
          const dr = Math.max(10, height * 0.025);
          drawPolygon(
            ctx,
            [[px, py - dr], [px + dr, py], [px, py + dr], [px - dr, py]],
            COLORS.playerLime,
            COLORS.white,
            1.6
          );

          ctx.restore();
        }
      };

      return { handoff, render };
    }
  };

  // =========================================================================
  // 9. Qix -> Targ (1.0s)
  // - Add 9x5 green squares in reading order starting top-left to match Targ buildings
  // - Remove all Qix game objects except player, which morphs into the Targ Wummel
  // - Slide in all 10 red Targs from the top of the screen
  // =========================================================================
  transitions['qix->targ'] = {
    duration: DEFAULT_TRANSITION_DURATION_SEC,

    prepare() {
      const qix = slides.qix;
      const targ = slides.targ;
      const qState = window.qixState || {
        cells: qix.createEmptyGrid(),
        player: { x: Math.floor(qix.GW / 2), y: 0 },
        qix: { x1: qix.GW * 0.62, y1: qix.GH * 0.28, x2: qix.GW * 0.80, y2: qix.GH * 0.48, history: [] }
      };

      const cellsSnap = qState.cells.slice();
      const playerStartNx = qix.BOX.x + (qState.player.x / (qix.GW - 1)) * qix.BOX.w;
      const playerStartNy = qix.BOX.y + (qState.player.y / (qix.GH - 1)) * qix.BOX.h;
      const qixSnap = {
        x1: qState.qix.x1,
        y1: qState.qix.y1,
        x2: qState.qix.x2,
        y2: qState.qix.y2,
        history: (qState.qix.history || []).map((s) => s.slice())
      };

      const targetWummelNx = targ.roadX(5);
      const targetWummelNy = targ.roadY(targ.ROAD_ROWS - 1);
      const totalBuildings = targ.BUILDING_COLS * targ.BUILDING_ROWS;

      const handoff = { freshRound: true };

      const render = (ctx, width, height, progress, eased) => {
        ctx.fillStyle = COLORS.bgMain;
        ctx.fillRect(0, 0, width, height);

        // 1. Fade out all Qix game objects (claimed areas, outer green box, blue Qix lines)
        const qixAlpha = clamp(1 - progress / 0.48, 0, 1);
        if (qixAlpha > 0.01) {
          const bx = qix.BOX.x * width;
          const by = qix.BOX.y * height;
          const bw = qix.BOX.w * width;
          const bh = qix.BOX.h * height;
          const cw = bw / (qix.GW - 1);
          const ch = bh / (qix.GH - 1);

          ctx.save();
          ctx.globalAlpha = qixAlpha;

          // Claimed territory runs
          for (let y = 1; y < qix.GH - 1; y++) {
            let x = 1;
            while (x < qix.GW - 1) {
              const v = cellsSnap[y * qix.GW + x];
              if (v >= 2 && v <= 4) {
                let xEnd = x + 1;
                while (xEnd < qix.GW - 1 && cellsSnap[y * qix.GW + xEnd] === v) xEnd++;
                ctx.fillStyle = qix.CLAIM_COLORS[v];
                ctx.fillRect(bx + (x - 0.5) * cw, by + (y - 0.5) * ch, (xEnd - x) * cw + 0.6, ch + 0.6);
                x = xEnd;
              } else {
                x++;
              }
            }
          }

          // Green outer border box
          ctx.strokeStyle = COLORS.frogGreen;
          ctx.lineWidth = 2.2;
          ctx.strokeRect(bx, by, bw, bh);

          // Blue Qix lines
          ctx.strokeStyle = COLORS.frogBlue;
          ctx.lineWidth = 2.2;
          for (let i = 0; i < qixSnap.history.length; i++) {
            const seg = qixSnap.history[i];
            ctx.beginPath();
            ctx.moveTo(bx + seg[0] * cw, by + seg[1] * ch);
            ctx.lineTo(bx + seg[2] * cw, by + seg[3] * ch);
            ctx.stroke();
          }
          ctx.beginPath();
          ctx.moveTo(bx + qixSnap.x1 * cw, by + qixSnap.y1 * ch);
          ctx.lineTo(bx + qixSnap.x2 * cw, by + qixSnap.y2 * ch);
          ctx.stroke();

          ctx.restore();
        }

        // 2. Add 9x5 green Targ building squares in reading order starting in the top-left!
        const gridPhase = clamp(progress / 0.65, 0, 1);
        for (let br = 0; br < targ.BUILDING_ROWS; br++) {
          for (let bc = 0; bc < targ.BUILDING_COLS; bc++) {
            const orderIdx = br * targ.BUILDING_COLS + bc;
            const appearStart = (orderIdx / totalBuildings) * 0.85;
            const localT = clamp((gridPhase - appearStart) / 0.15, 0, 1);
            if (localT <= 0.01) continue;

            const rect = targ.getBuildingRect(bc, br);
            const cx = (rect.x + rect.w / 2) * width;
            const cy = (rect.y + rect.h / 2) * height;
            const hw = (rect.w * width * localT) / 2;
            const hh = (rect.h * height * localT) / 2;
            drawPolygon(
              ctx,
              [[cx - hw, cy - hh], [cx + hw, cy - hh], [cx + hw, cy + hh], [cx - hw, cy + hh]],
              COLORS.tempestWeb,
              COLORS.strokeDark,
              1
            );
          }
        }

        // 3. Slide all 10 red Targs smoothly down from the top of the screen!
        const targSlideT = clamp((progress - 0.50) / 0.50, 0, 1);
        if (targSlideT > 0.01) {
          const slideEased = 1 - Math.pow(1 - targSlideT, 3);
          const targSize = height * 0.068;
          const targetY = targ.roadY(0);
          for (let c = 0; c < targ.TOTAL_TARGS; c++) {
            const tx = targ.roadX(c) * width;
            const ty = lerp(-0.08, targetY, slideEased) * height;
            targ.drawTarg(ctx, tx, ty, targSize, Math.PI / 2);
          }
        }

        // 4. Morph Qix yellow diamond player into Targ yellow Wummel car while gliding to bottom road
        const morphT = clamp((progress - 0.12) / 0.78, 0, 1);
        const morphEased = morphT < 0.5 ? 2 * morphT * morphT : 1 - Math.pow(-2 * morphT + 2, 2) / 2;
        const px = lerp(playerStartNx, targetWummelNx, morphEased) * width;
        const py = lerp(playerStartNy, targetWummelNy, morphEased) * height;

        // Cross-morph from yellow diamond -> yellow Wummel with 4 black tires
        const diamondAlpha = clamp(1 - morphEased * 1.4, 0, 1);
        if (diamondAlpha > 0.01) {
          const dr = Math.max(10, height * 0.025) * (1 - morphEased * 0.3);
          ctx.save();
          ctx.globalAlpha = diamondAlpha;
          drawPolygon(
            ctx,
            [[px, py - dr], [px + dr, py], [px, py + dr], [px - dr, py]],
            COLORS.playerLime,
            COLORS.white,
            1.6
          );
          ctx.restore();
        }
        const wummelAlpha = clamp((morphEased - 0.15) / 0.75, 0, 1);
        if (wummelAlpha > 0.01) {
          ctx.save();
          ctx.globalAlpha = wummelAlpha;
          targ.drawWummel(ctx, px, py, height * 0.062 * (0.7 + 0.3 * wummelAlpha), Math.PI, 'slow', progress * 18);
          ctx.restore();
        }
      };

      return { handoff, render };
    }
  };

  // =========================================================================
  // 10. High Scores Initials Entry -> High Scores Keep Playing Menu (1.0s)
  // - Slide "Congratulations..." line up off the top of the screen
  // - Slide on-screen keyboard down off the bottom of the screen
  // - Glide high scores list to the left & slide menu choices in from the right
  // =========================================================================
  transitions['high-scores-entry->high-scores-menu'] = {
    duration: DEFAULT_TRANSITION_DURATION_SEC,

    prepare() {
      const hs = slides.highScoresEntry;
      const st = window.highScoresState || {
        initials: ['A', 'A', 'A'],
        keyRow: 2,
        keyCol: 9
      };
      const initialsSnap = st.initials.slice();
      const keyRowSnap = st.keyRow;
      const keyColSnap = st.keyCol;

      const render = (ctx, width, height, progress, eased) => {
        ctx.fillStyle = COLORS.bgMain;
        ctx.fillRect(0, 0, width, height);

        // 1. Slide "Congratulations..." up off top & bring "Want to keep playing?" down into place
        hs.drawBanner(ctx, width, height, 'Congratulations!  You have a high score!', -eased * height * 0.25);
        hs.drawBanner(ctx, width, height, 'Want to keep playing?', -(1 - eased) * height * 0.25);

        // 2. Slide on-screen keyboard down off bottom of screen
        hs.drawKeyboard(ctx, width, height, keyRowSnap, keyColSnap, eased * height * 0.72);

        // 3. Keep high scores list anchored cleanly on the left (0.045) matching Slides 18 & 19
        hs.drawScoreList(ctx, width, height, initialsSnap, 0.045, -1, 0);

        // 4. Slide the 3 green menu choices (middle "More classics" highlighted) in from the right
        const menuOffsetX = (1 - eased) * width * 0.72;
        hs.drawMenuChoices(ctx, width, height, 1, menuOffsetX, false, 0);
      };

      return { handoff: null, render };
    }
  };

  // Helper: draw Pac-Man maze walls + pellets with arbitrary alpha (reused by targ->pacman and pacman->frogger)
  function drawPacmanMazePreview(ctx, width, height, pm, pellets, alpha) {
    if (alpha <= 0.01) return;
    const { cell, offsetX, offsetY } = pm.getMazeLayout(width, height);
    const wallColor = COLORS.wallGreen;

    ctx.save();
    ctx.globalAlpha = alpha;
    // Draw wall cells cleanly as connected green bars matching Pac-Man's style
    const barThickness = Math.max(3, cell * 0.24);
    ctx.strokeStyle = wallColor;
    ctx.lineWidth = barThickness;
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';

    for (let r = 0; r < pm.ROWS; r++) {
      for (let c = 0; c < pm.COLS; c++) {
        const ch = pm.MAZE_TEMPLATE[r][c];
        if (ch === 'G') {
          ctx.fillStyle = COLORS.lightGrey;
          ctx.fillRect(offsetX + c * cell, offsetY + r * cell + cell * 0.42, cell, Math.max(2, cell * 0.16));
          continue;
        }
        if (ch !== '#') continue;
        const cx = offsetX + (c + 0.5) * cell;
        const cy = offsetY + (r + 0.5) * cell;
        let conn = false;
        if (c + 1 < pm.COLS && pm.MAZE_TEMPLATE[r][c + 1] === '#') {
          ctx.beginPath(); ctx.moveTo(cx, cy); ctx.lineTo(cx + cell, cy); ctx.stroke();
          conn = true;
        }
        if (r + 1 < pm.ROWS && pm.MAZE_TEMPLATE[r + 1][c] === '#') {
          ctx.beginPath(); ctx.moveTo(cx, cy); ctx.lineTo(cx, cy + cell); ctx.stroke();
          conn = true;
        }
        if (!conn) {
          ctx.beginPath(); ctx.arc(cx, cy, barThickness / 2, 0, Math.PI * 2); ctx.fillStyle = wallColor; ctx.fill();
        }
      }
    }

    // White dots & blue power pellets
    const dotR = Math.max(3, cell * 0.16);
    const powerR = Math.max(6, cell * 0.34);
    for (let r = 0; r < pm.ROWS; r++) {
      for (let c = 0; c < pm.COLS; c++) {
        const item = pellets[r] && pellets[r][c];
        if (!item) continue;
        const cx = offsetX + (c + 0.5) * cell;
        const cy = offsetY + (r + 0.5) * cell;
        ctx.beginPath();
        ctx.arc(cx, cy, item === 2 ? powerR : dotR, 0, Math.PI * 2);
        ctx.fillStyle = item === 2 ? COLORS.blue3 : COLORS.white;
        ctx.fill();
      }
    }
    ctx.restore();
  }

  // Helper: draw Frogger map background (banks, river, median, grey highway) with alpha
  function drawFroggerMapPreview(ctx, width, height, fr, alpha) {
    if (alpha <= 0.01) return;
    const shared = window.ArcadeMashup.froggerShared;
    const bx = shared.BAND_LEFT * width;
    const bw = shared.BAND_W * width;
    const laneH = fr.LANE_H * height;

    ctx.save();
    ctx.globalAlpha = alpha;

    // River (rows 1-2)
    const riverTop = (fr.ROW_CENTERS[1] - fr.LANE_H * 0.55) * height;
    const riverBot = (fr.ROW_CENTERS[2] + fr.LANE_H * 0.55) * height;
    ctx.fillStyle = COLORS.frogNavy;
    ctx.fillRect(bx, riverTop, bw, riverBot - riverTop);

    // Middle grass median (row 3)
    const medY = (fr.ROW_CENTERS[3] - fr.LANE_H * 0.5) * height;
    drawPolygon(ctx, [[bx, medY], [bx + bw, medY], [bx + bw, medY + laneH], [bx, medY + laneH]], COLORS.tempestWeb, COLORS.strokeDark, 1);

    // 4-lane grey highway (rows 4-7)
    const roadTop = (fr.ROW_CENTERS[4] - fr.LANE_H * 0.5) * height;
    const roadBot = (fr.ROW_CENTERS[7] + fr.LANE_H * 0.5) * height;
    ctx.fillStyle = '#666666';
    ctx.fillRect(bx, roadTop, bw, roadBot - roadTop);

    ctx.strokeStyle = COLORS.cream;
    ctx.lineWidth = Math.max(1.5, height * 0.0025);
    ctx.setLineDash([width * 0.025, width * 0.025]);
    for (let r = 4; r <= 6; r++) {
      const ly = ((fr.ROW_CENTERS[r] + fr.ROW_CENTERS[r + 1]) / 2) * height;
      ctx.beginPath(); ctx.moveTo(bx, ly); ctx.lineTo(bx + bw, ly); ctx.stroke();
    }
    ctx.setLineDash([]);

    shared.drawTopLilyBar(ctx, width, height, [false, false, false, false, false]);
    shared.drawBottomBank(ctx, width, height);
    ctx.restore();
  }

  // =========================================================================
  // 11. Targ -> Pac-Man (1.0s)
  // - Morph Targ building grid into Pac-Man maze
  // - Morph Wummel into Pac-Man keeping it as close as possible to its position
  // - Morph the 3 remaining Targs into the 3 Pac-Man ghosts
  // =========================================================================
  transitions['targ->pacman'] = {
    duration: DEFAULT_TRANSITION_DURATION_SEC,

    prepare(fromEntry, toDef, size) {
      const targ = slides.targ;
      const pm = slides.pacman;
      const tState = window.targState || {
        wummel: { col: 5, row: 5, dir: 'L', speedMode: 'slow', wheelPhase: 0 },
        targs: []
      };

      const W = size.width;
      const H = size.height;
      const layout = pm.getMazeLayout(W, H);
      const wStartNx = targ.roadX(tState.wummel.col);
      const wStartNy = targ.roadY(tState.wummel.row);
      const dirMap = { U: 'up', D: 'down', L: 'left', R: 'right' };
      const wDirAngle = { U: -Math.PI / 2, D: Math.PI / 2, L: Math.PI, R: 0 }[tState.wummel.dir] || Math.PI;
      const pmDir = dirMap[tState.wummel.dir] || 'left';

      // Snap Pac-Man to nearest valid corridor tile to Wummel's screen location
      const pmTile = pm.findNearestCorridorTile(wStartNx, wStartNy, W, H);
      const pmTargetNx = (layout.offsetX + pmTile.x * layout.cell) / W;
      const pmTargetNy = (layout.offsetY + pmTile.y * layout.cell) / H;

      // Pick up to 3 alive Targs (or fallback to top 3) to morph into the 3 Pac-Man ghosts
      const aliveTargs = (tState.targs || []).filter((t) => t.alive).slice(0, 3);
      while (aliveTargs.length < 3) {
        aliveTargs.push({ col: 2 + aliveTargs.length * 3, row: 1, dir: 'D' });
      }
      const ghostColors = [COLORS.ghostRed, COLORS.ghostOrange, COLORS.ghostPurple];
      const ghostPairs = aliveTargs.map((t, i) => {
        const sx = targ.roadX(t.col);
        const sy = targ.roadY(t.row);
        const tile = pm.findNearestCorridorTile(sx, sy, W, H, { x: pmTile.x, y: pmTile.y, minDist: 3.5 });
        return {
          startNx: sx,
          startNy: sy,
          startAngle: { U: -Math.PI / 2, D: Math.PI / 2, L: Math.PI, R: 0 }[t.dir] || Math.PI / 2,
          tileX: tile.x,
          tileY: tile.y,
          endNx: (layout.offsetX + tile.x * layout.cell) / W,
          endNy: (layout.offsetY + tile.y * layout.cell) / H,
          color: ghostColors[i]
        };
      });

      const pelletsPreview = pm.createPellets();
      const handoff = {
        pacmanX: pmTile.x,
        pacmanY: pmTile.y,
        pacmanDir: pmDir,
        ghosts: ghostPairs.map((g) => ({ x: g.tileX, y: g.tileY }))
      };

      const render = (ctx, width, height, progress, eased) => {
        ctx.fillStyle = COLORS.bgMain;
        ctx.fillRect(0, 0, width, height);

        const fadeOut = Math.max(0, 1 - eased);
        const curLayout = pm.getMazeLayout(width, height);

        // 1. Fade/shrink Targ's 9x5 green buildings out as Pac-Man's green maze morphs in
        if (fadeOut > 0.01) {
          ctx.save();
          ctx.globalAlpha = fadeOut;
          const sc = 1 - eased * 0.25;
          for (let br = 0; br < targ.BUILDING_ROWS; br++) {
            for (let bc = 0; bc < targ.BUILDING_COLS; bc++) {
              const rect = targ.getBuildingRect(bc, br);
              const cx = (rect.x + rect.w / 2) * width;
              const cy = (rect.y + rect.h / 2) * height;
              const hw = (rect.w * width * sc) / 2;
              const hh = (rect.h * height * sc) / 2;
              drawPolygon(ctx, [[cx - hw, cy - hh], [cx + hw, cy - hh], [cx + hw, cy + hh], [cx - hw, cy + hh]], COLORS.tempestWeb, COLORS.strokeDark, 1);
            }
          }
          ctx.restore();
        }
        drawPacmanMazePreview(ctx, width, height, pm, pelletsPreview, eased);

        // 2. Morph the 3 remaining red Targs into the 3 Pac-Man ghosts!
        const ghostR = curLayout.cell * 0.44;
        const targSize = height * 0.068;
        for (let i = 0; i < ghostPairs.length; i++) {
          const gp = ghostPairs[i];
          const endX = curLayout.offsetX + gp.tileX * curLayout.cell;
          const endY = curLayout.offsetY + gp.tileY * curLayout.cell;
          const gx = lerp(gp.startNx * width, endX, eased);
          const gy = lerp(gp.startNy * height, endY, eased);

          if (fadeOut > 0.01) {
            ctx.save();
            ctx.globalAlpha = fadeOut;
            targ.drawTarg(ctx, gx, gy, targSize * (1 - eased * 0.2), gp.startAngle);
            ctx.restore();
          }
          if (eased > 0.05) {
            ctx.save();
            ctx.globalAlpha = eased;
            pm.drawGhostPolygon(ctx, gx, gy, ghostR * (0.7 + 0.3 * eased), gp.color, 'left', progress * 12, false, false, false);
            ctx.restore();
          }
        }

        // 3. Morph yellow Wummel into yellow Pac-Man keeping it as close as possible to its position!
        const pEndX = curLayout.offsetX + pmTile.x * curLayout.cell;
        const pEndY = curLayout.offsetY + pmTile.y * curLayout.cell;
        const px = lerp(wStartNx * width, pEndX, eased);
        const py = lerp(wStartNy * height, pEndY, eased);

        if (fadeOut > 0.01) {
          ctx.save();
          ctx.globalAlpha = fadeOut;
          targ.drawWummel(ctx, px, py, height * 0.062, wDirAngle, 'slow', progress * 14);
          ctx.restore();
        }
        if (eased > 0.05) {
          ctx.save();
          ctx.globalAlpha = eased;
          pm.drawPacmanPolygon(ctx, px, py, curLayout.cell * 0.44, pm.DIRS[pmDir].angle, 0.22 * Math.PI);
          ctx.restore();
        }
      };

      return { handoff, render };
    }
  };

  // =========================================================================
  // 12. Pac-Man -> Frogger (1.0s)
  // - Morph Pac-Man board into Frogger map
  // - Morph Pac-Man into Frogger frog keeping it as close as possible to its location
  // - Morph Pac-Man ghosts into Frogger cars or logs
  // =========================================================================
  transitions['pacman->frogger'] = {
    duration: DEFAULT_TRANSITION_DURATION_SEC,

    prepare(fromEntry, toDef, size) {
      const pm = slides.pacman;
      const fr = slides.frogger;
      const shared = window.ArcadeMashup.froggerShared;
      const pmState = window.pacmanState || {
        pellets: pm.createPellets(),
        pacman: { x: 10.5, y: 11.5, dir: 'right', mouthPhase: 0.8 },
        ghosts: pm.createGhosts()
      };

      const W = size.width;
      const H = size.height;
      const layout = pm.getMazeLayout(W, H);
      const pelletsSnap = pmState.pellets.map((r) => r.slice());

      const pStartNx = (layout.offsetX + pmState.pacman.x * layout.cell) / W;
      const pStartNy = (layout.offsetY + pmState.pacman.y * layout.cell) / H;

      // Pick closest safe Frogger row (3..8: median, road, or bottom grass; lowest dot row snaps right to row 8!)
      let bestRow = 8;
      let bestRowDist = Infinity;
      for (let r = 3; r <= 8; r++) {
        const d = Math.abs(fr.ROW_CENTERS[r] - pStartNy);
        if (d < bestRowDist) {
          bestRowDist = d;
          bestRow = r;
        }
      }
      const frogTargetX = clamp(pStartNx, 0.06, 0.94);
      const frogTargetY = fr.ROW_CENTERS[bestRow];

      const carsPreview = fr.createRoadCars();
      const riverPreview = fr.createRiverItems();

      // Morph the 3 Pac-Man ghosts into 2 Frogger cars and 1 Frogger river log
      const ghostTargets = [
        { kind: 'car', item: carsPreview[0] },
        { kind: 'car', item: carsPreview[4] },
        { kind: 'log', item: riverPreview[1] }
      ];
      const ghostMorphs = (pmState.ghosts || []).slice(0, 3).map((g, i) => {
        const sx = (layout.offsetX + g.x * layout.cell) / W;
        const sy = (layout.offsetY + g.y * layout.cell) / H;
        const tgt = ghostTargets[i];
        return {
          startNx: sx,
          startNy: sy,
          color: g.color,
          dir: g.dir,
          kind: tgt.kind,
          targetX: tgt.item.x,
          targetY: fr.ROW_CENTERS[tgt.item.row],
          targetW: tgt.item.w,
          targetSpeed: tgt.item.speed,
          targetColor: tgt.item.color || COLORS.joustBrown
        };
      });

      const handoff = {
        frogX: frogTargetX,
        frogRow: bestRow,
        cars: carsPreview,
        riverItems: riverPreview
      };

      const render = (ctx, width, height, progress, eased) => {
        ctx.fillStyle = COLORS.bgMain;
        ctx.fillRect(0, 0, width, height);

        const fadeOut = Math.max(0, 1 - eased);
        const curLayout = pm.getMazeLayout(width, height);

        // 1. Cross-morph Pac-Man maze -> Frogger map
        drawPacmanMazePreview(ctx, width, height, pm, pelletsSnap, fadeOut);
        drawFroggerMapPreview(ctx, width, height, fr, eased);

        // Fade in Frogger river items & cars
        if (eased > 0.05) {
          ctx.save();
          ctx.globalAlpha = eased;
          const itemH = fr.LANE_H * height * 0.72;
          for (let i = 0; i < riverPreview.length; i++) {
            const it = riverPreview[i];
            const rx = (it.x - it.w / 2) * width;
            const ry = fr.ROW_CENTERS[it.row] * height - itemH / 2;
            const rw = it.w * width;
            drawPolygon(ctx, [[rx, ry], [rx + rw, ry], [rx + rw, ry + itemH], [rx, ry + itemH]], it.type === 'log' ? COLORS.joustBrown : COLORS.joustGreen, COLORS.strokeDark, 1);
          }
          for (let i = 0; i < carsPreview.length; i++) {
            const c = carsPreview[i];
            fr.drawCarPolygon(ctx, c.x * width, fr.ROW_CENTERS[c.row] * height, c.w * width, fr.LANE_H * height * 0.66, c.speed >= 0 ? 1 : -1, c.color);
          }
          ctx.restore();
        }

        // 2. Morph the 3 Pac-Man ghosts into Frogger cars / logs!
        const ghostR = curLayout.cell * 0.44;
        for (let i = 0; i < ghostMorphs.length; i++) {
          const gm = ghostMorphs[i];
          const gx = lerp(gm.startNx, gm.targetX, eased) * width;
          const gy = lerp(gm.startNy, gm.targetY, eased) * height;
          if (fadeOut > 0.01) {
            ctx.save();
            ctx.globalAlpha = fadeOut;
            pm.drawGhostPolygon(ctx, gx, gy, ghostR, gm.color, gm.dir, progress * 12, false, false, false);
            ctx.restore();
          }
          if (eased > 0.05) {
            ctx.save();
            ctx.globalAlpha = eased;
            if (gm.kind === 'car') {
              fr.drawCarPolygon(ctx, gx, gy, gm.targetW * width, fr.LANE_H * height * 0.66, gm.targetSpeed >= 0 ? 1 : -1, gm.targetColor);
            } else {
              const rw = gm.targetW * width;
              const rh = fr.LANE_H * height * 0.72;
              drawPolygon(ctx, [[gx - rw / 2, gy - rh / 2], [gx + rw / 2, gy - rh / 2], [gx + rw / 2, gy + rh / 2], [gx - rw / 2, gy + rh / 2]], COLORS.joustBrown, COLORS.strokeDark, 1);
            }
            ctx.restore();
          }
        }

        // 3. Morph yellow Pac-Man into yellow Frogger frog keeping it as close as possible!
        const fx = lerp(pStartNx, frogTargetX, eased) * width;
        const fy = lerp(pStartNy, frogTargetY, eased) * height;
        if (fadeOut > 0.01) {
          ctx.save();
          ctx.globalAlpha = fadeOut;
          pm.drawPacmanPolygon(ctx, fx, fy, curLayout.cell * 0.44, pm.DIRS[pmState.pacman.dir].angle, 0.22 * Math.PI);
          ctx.restore();
        }
        if (eased > 0.05) {
          ctx.save();
          ctx.globalAlpha = eased;
          shared.drawFrog(ctx, fx, fy, fr.LANE_H * height * 0.78, COLORS.playerLime, 0, 0);
          ctx.restore();
        }
      };

      return { handoff, render };
    }
  };

  // =========================================================================
  // 13. Frogger -> Joust (1.0s)
  // - Morph frog into player's Joust knight, keeping it as close as possible
  // - Morph Frogger map into the Joust board
  // =========================================================================
  transitions['frogger->joust'] = {
    duration: DEFAULT_TRANSITION_DURATION_SEC,

    prepare() {
      const fr = slides.frogger;
      const js = slides.joust;
      const shared = window.ArcadeMashup.froggerShared;
      const frState = window.froggerState || {
        frog: { row: 0, x: 0.478, angle: 0 },
        occupied: [false, false, true, false, false],
        cars: fr.createRoadCars(),
        riverItems: fr.createRiverItems()
      };

      // Frog position (if center lily pad filled, frog sits right at center lily pad!)
      const frogStartX = frState.occupied && frState.occupied[2] ? shared.LILY_BAYS[2] : frState.frog.x;
      const frogStartY = frState.occupied && frState.occupied[2] ? fr.ROW_CENTERS[0] : fr.ROW_CENTERS[frState.frog.row];
      const targetPlayerX = clamp(frogStartX, 0.08, 0.92);
      const targetPlayerY = clamp(frogStartY, 0.14, 0.72);

      const carsSnap = (frState.cars || []).map((c) => ({ ...c }));
      const riverSnap = (frState.riverItems || []).map((r) => ({ ...r }));

      const handoff = {
        playerX: targetPlayerX,
        playerY: targetPlayerY
      };

      const render = (ctx, width, height, progress, eased) => {
        ctx.fillStyle = COLORS.bgMain;
        ctx.fillRect(0, 0, width, height);

        const fadeOut = Math.max(0, 1 - eased);

        // 1. Fade out Frogger map, cars, and river logs/turtles
        drawFroggerMapPreview(ctx, width, height, fr, fadeOut);
        if (fadeOut > 0.01) {
          ctx.save();
          ctx.globalAlpha = fadeOut;
          for (let i = 0; i < carsSnap.length; i++) {
            const c = carsSnap[i];
            fr.drawCarPolygon(ctx, c.x * width, fr.ROW_CENTERS[c.row] * height, c.w * width, fr.LANE_H * height * 0.66, c.speed >= 0 ? 1 : -1, c.color);
          }
          const itemH = fr.LANE_H * height * 0.72;
          for (let i = 0; i < riverSnap.length; i++) {
            const it = riverSnap[i];
            const rx = (it.x - it.w / 2) * width;
            const ry = fr.ROW_CENTERS[it.row] * height - itemH / 2;
            drawPolygon(ctx, [[rx, ry], [rx + it.w * width, ry], [rx + it.w * width, ry + itemH], [rx, ry + itemH]], it.type === 'log' ? COLORS.joustBrown : COLORS.joustGreen, COLORS.strokeDark, 1);
          }
          ctx.restore();
        }

        // 2. Morph/fade in Joust platforms, lava floor, and initial 2 buzzard enemies
        if (eased > 0.01) {
          ctx.save();
          ctx.globalAlpha = eased;
          // Lava floor
          const ly = js.LAVA_Y * height;
          ctx.fillStyle = COLORS.redBase;
          ctx.fillRect(0, ly, width, height - ly);

          // 7 green trapezoid platforms
          for (let i = 0; i < js.PLATFORMS.length; i++) {
            js.drawPlatform(ctx, js.PLATFORMS[i], width, height);
          }

          // Fade in initial 2 enemy buzzard knights
          const riderSize = height * 0.085;
          js.drawRider(ctx, 0.18 * width, 0.37 * height, riderSize, 1, false, Math.sin(progress * 10) * 0.5 + 0.5, 0, false);
          js.drawRider(ctx, 0.75 * width, 0.19 * height, riderSize, 1, false, Math.cos(progress * 10) * 0.5 + 0.5, 0, false);
          ctx.restore();
        }

        // 3. Morph yellow frog into yellow Joust knight keeping it as close as possible!
        const px = lerp(frogStartX, targetPlayerX, eased) * width;
        const py = lerp(frogStartY, targetPlayerY, eased) * height;

        if (fadeOut > 0.01) {
          ctx.save();
          ctx.globalAlpha = fadeOut;
          shared.drawFrog(ctx, px, py, fr.LANE_H * height * 0.78, COLORS.playerLime, 0, 0);
          ctx.restore();
        }
        if (eased > 0.05) {
          ctx.save();
          ctx.globalAlpha = eased;
          js.drawRider(ctx, px, py, height * 0.085, 1, true, Math.sin(progress * 12) * 0.5 + 0.5, 0, false);
          ctx.restore();
        }
      };

      return { handoff, render };
    }
  };

  // =========================================================================
  // 14. Joust -> Robotron: 2048 (1.0s)
  // - Morph player's Joust knight into Robotron character at same position
  // - Fade out Joust board and morph remaining enemy knights into Robotron enemies
  // =========================================================================
  transitions['joust->robotron'] = {
    duration: DEFAULT_TRANSITION_DURATION_SEC,

    prepare() {
      const js = slides.joust;
      const rob = slides.robotron;
      const robShared = window.ArcadeMashup.robotronShared;
      const jState = window.joustState || {
        player: { x: 0.5, y: 0.48, facing: 1 },
        enemies: []
      };

      const pStartX = jState.player.x;
      const pStartY = jState.player.y;
      const targetPlayerX = clamp(pStartX, 0.06, 0.94);
      const targetPlayerY = clamp(pStartY, 0.16, 0.90);

      // Morph remaining Joust enemy knights directly into Robotron Grunts (ensuring safe distance from player)
      const enemiesSnap = (jState.enemies || []).map((e) => ({ ...e }));
      const morphedGrunts = enemiesSnap.map((e) => {
        let gx = clamp(e.x, 0.06, 0.94);
        let gy = clamp(e.y, 0.16, 0.90);
        if (Math.hypot(gx - targetPlayerX, gy - targetPlayerY) < 0.18) {
          gx = (targetPlayerX + 0.35) % 0.88 + 0.06;
        }
        return {
          startX: e.x,
          startY: e.y,
          facing: e.facing || 1,
          x: gx,
          y: gy,
          speed: 0.075 + Math.random() * 0.03,
          stepPhase: Math.random() * 6
        };
      });

      const handoff = {
        playerX: targetPlayerX,
        playerY: targetPlayerY,
        grunts: morphedGrunts.map((g) => ({ x: g.x, y: g.y, speed: g.speed, stepPhase: g.stepPhase }))
      };

      const render = (ctx, width, height, progress, eased) => {
        ctx.fillStyle = COLORS.bgMain;
        ctx.fillRect(0, 0, width, height);

        const fadeOut = Math.max(0, 1 - eased);

        // 1. Fade out Joust platforms & lava floor
        if (fadeOut > 0.01) {
          ctx.save();
          ctx.globalAlpha = fadeOut;
          const ly = js.LAVA_Y * height;
          ctx.fillStyle = COLORS.redBase;
          ctx.fillRect(0, ly, width, height - ly);
          for (let i = 0; i < js.PLATFORMS.length; i++) {
            js.drawPlatform(ctx, js.PLATFORMS[i], width, height);
          }
          ctx.restore();
        }

        // 2. Fade in Robotron banner
        if (eased > 0.05) {
          ctx.save();
          ctx.globalAlpha = eased;
          robShared.drawRobotronBanner(ctx, width, height);
          ctx.restore();
        }

        // 3. Morph remaining Joust enemy knights into Robotron red Grunts!
        const riderSize = height * 0.085;
        const gruntH = height * 0.115;
        for (let i = 0; i < morphedGrunts.length; i++) {
          const g = morphedGrunts[i];
          const gx = lerp(g.startX, g.x, eased) * width;
          const gy = lerp(g.startY, g.y, eased) * height;
          if (fadeOut > 0.01) {
            ctx.save();
            ctx.globalAlpha = fadeOut;
            js.drawRider(ctx, gx, gy, riderSize, g.facing, false, Math.sin(progress * 12) * 0.5 + 0.5, 0, false);
            ctx.restore();
          }
          if (eased > 0.05) {
            ctx.save();
            ctx.globalAlpha = eased;
            rob.drawGrunt(ctx, gx, gy, gruntH, progress * 10);
            ctx.restore();
          }
        }

        // 4. Morph player's yellow Joust knight into yellow Robotron human keeping position!
        const px = lerp(pStartX, targetPlayerX, eased) * width;
        const py = lerp(pStartY, targetPlayerY, eased) * height;
        if (fadeOut > 0.01) {
          ctx.save();
          ctx.globalAlpha = fadeOut;
          js.drawRider(ctx, px, py, riderSize, jState.player.facing || 1, true, Math.sin(progress * 12) * 0.5 + 0.5, 0, false);
          ctx.restore();
        }
        if (eased > 0.05) {
          ctx.save();
          ctx.globalAlpha = eased;
          robShared.drawRobotronHero(ctx, px, py, height * 0.128, progress * 12, jState.player.facing || 1);
          ctx.restore();
        }
      };

      return { handoff, render };
    }
  };
})();
