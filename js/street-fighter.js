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

  const GROUND_Y = 0.877;
  const TARGET_HITS = 12;

  // Close-up Rampage city backdrop matching Slide 16 (blue left building, mauve right building, red street)
  const SF_BUILDINGS = [
    { x: 0.065, y: -0.231, w: 0.484, h: 1.108, color: COLORS.bldgBlue, floors: 4, cols: 4 },
    { x: 0.806, y: -0.833, w: 0.484, h: 1.710, color: COLORS.bldgMauve, floors: 7, cols: 4 }
  ];

  // Move definitions (duration, hitWindow [start, end], reach, zone, damage/knockback, knockdownBonus)
  const MOVES = {
    mid_punch: { dur: 0.28, hitStart: 0.08, hitEnd: 0.19, reach: 0.16, zone: 'mid', push: 0.045 },
    mid_kick: { dur: 0.34, hitStart: 0.10, hitEnd: 0.22, reach: 0.185, zone: 'mid', push: 0.060 },
    high_punch: { dur: 0.30, hitStart: 0.08, hitEnd: 0.19, reach: 0.155, zone: 'high', push: 0.045 },
    high_kick: { dur: 0.36, hitStart: 0.10, hitEnd: 0.23, reach: 0.185, zone: 'high', push: 0.065 },
    low_punch: { dur: 0.28, hitStart: 0.07, hitEnd: 0.18, reach: 0.155, zone: 'low', push: 0.040 },
    low_kick: { dur: 0.34, hitStart: 0.09, hitEnd: 0.22, reach: 0.185, zone: 'low', push: 0.055 },
    jump_kick: { dur: 0.44, hitStart: 0.10, hitEnd: 0.36, reach: 0.195, zone: 'high', push: 0.075 },
    roundhouse: { dur: 0.48, hitStart: 0.14, hitEnd: 0.32, reach: 0.21, zone: 'high', push: 0.095, heavy: true },
    rush: { dur: 0.46, hitStart: 0.08, hitEnd: 0.38, reach: 0.15, zone: 'mid', push: 0.11, heavy: true },
    fireball: { dur: 0.42, hitStart: 0.16, hitEnd: 0.18, reach: 0, zone: 'mid', push: 0.06 },
    throw: { dur: 0.56, hitStart: 0.04, hitEnd: 0.20, reach: 0.165, zone: 'throw', push: 0.18, heavy: true }
  };

  function createFighter(x, facing, isPlayer) {
    return {
      x,
      y: GROUND_Y,
      vx: 0,
      vy: 0,
      facing, // 1 = right, -1 = left
      isPlayer,
      action: 'idle', // 'idle'|'walk'|'crouch'|'crawl'|'jump'|'attack'|'block'|'hitstun'|'knockdown'|'wakeup'|'thrown'
      moveName: null,
      moveTimer: 0,
      moveDur: 0,
      moveHasHit: false,
      fireballSpawned: false,
      stateTimer: 0,
      invulnTimer: 0,
      walkPhase: 0,
      idlePhase: isPlayer ? 0 : 1.7,
      recentHits: [], // timestamps of recent unblocked hits for knockdown threshold
      hitFlashTimer: 0,
      // AI fields
      aiThinkTimer: 0.45,
      aiMode: 'approach',
      aiHoldBack: false
    };
  }

  function createInitialStreetFighterState() {
    return {
      clock: 0,
      player: createFighter(0.28, 1, true),
      enemy: createFighter(0.72, -1, false),
      fireballs: [],
      sparks: [],
      inputHistory: [],
      playerHits: 0,
      finishHoldTimer: 0,
      lastMoveLabel: '',
      lastMoveTimer: 0
    };
  }

  function drawStreetFighterBanner(ctx, width, height, yOffsetPx = 0) {
    const bx = width * 0.026;
    const by = height * 0.067 + yOffsetPx;
    const bw = width * 0.947;
    const bh = height * 0.099;
    ctx.save();
    ctx.fillStyle = COLORS.bgSidebar;
    ctx.fillRect(bx, by, bw, bh);
    ctx.font = `400 ${Math.round(Math.max(14, Math.min(width * 0.024, height * 0.044)))}px 'Roboto Mono', monospace`;
    ctx.fillStyle = COLORS.white;
    ctx.textAlign = 'left';
    ctx.textBaseline = 'middle';
    ctx.fillText('To attack: press arrows and space together', bx + width * 0.02, by + bh * 0.52);
    ctx.restore();
  }

  function drawStreetFighterBackdrop(ctx, width, height, alpha = 1) {
    if (alpha <= 0.01) return;
    ctx.save();
    ctx.globalAlpha = alpha;

    // 1. Close-up Rampage buildings matching Slide 16
    for (let i = 0; i < SF_BUILDINGS.length; i++) {
      const b = SF_BUILDINGS[i];
      const bx = b.x * width;
      const by = b.y * height;
      const bw = b.w * width;
      const bh = b.h * height;

      drawPolygon(
        ctx,
        [[bx, by], [bx + bw, by], [bx + bw, by + bh], [bx, by + bh]],
        b.color,
        COLORS.strokeDark,
        1.2
      );

      // Dark windows grid matching Slide 16
      const winW = 0.084 * width;
      const winH = 0.140 * height;
      const padX = 0.029 * width;
      const stepX = 0.1125 * width;
      const stepY = 0.2255 * height;
      const startY = by + bh - 0.188 * height - winH;
      for (let r = 0; r < b.floors; r++) {
        const wy = startY - r * stepY;
        if (wy + winH < 0 || wy > height) continue;
        for (let c = 0; c < b.cols; c++) {
          const wx = bx + padX + c * stepX;
          if (wx > width + 20 || wx + winW < -20) continue;
          drawPolygon(
            ctx,
            [[wx, wy], [wx + winW, wy], [wx + winW, wy + winH], [wx, wy + winH]],
            COLORS.bgMain,
            COLORS.strokeDark,
            1
          );
        }
      }
    }

    // 2. Red street ground (#CC0000 matching Slide 16)
    const gy = GROUND_Y * height;
    drawPolygon(
      ctx,
      [[0, gy], [width, gy], [width, height], [0, height]],
      COLORS.redBase,
      COLORS.strokeDark,
      1.2
    );

    ctx.restore();
  }

  // Draw sleek athletic human martial-arts fighter supporting all poses + ready hand jostle + look-up-left!
  function drawFighter(ctx, fighter, width, height, opts = {}) {
    const { lookUpLeft = false } = opts;
    const h = height * 0.355;
    const cx = fighter.x * width;
    const gy = fighter.y * height;
    const f = lookUpLeft ? -1 : fighter.facing;

    const baseFill = fighter.isPlayer ? COLORS.playerLime : COLORS.blue1;
    const farFill = fighter.isPlayer ? '#C6D82A' : '#265CC0';
    const accentFill = fighter.isPlayer ? '#8E9E12' : '#163D85';
    const flashWhite = fighter.hitFlashTimer > 0 && Math.floor(fighter.hitFlashTimer * 30) % 2 === 0;
    const nearColor = flashWhite ? COLORS.white : baseFill;
    const farColor = flashWhite ? COLORS.lightGrey : farFill;

    function drawLimb(x1, y1, x2, y2, w1, w2, col) {
      const dx = x2 - x1;
      const dy = y2 - y1;
      const len = Math.hypot(dx, dy) || 1;
      const nx = -dy / len;
      const ny = dx / len;
      const r1 = w1 * 0.5;
      const r2 = w2 * 0.5;
      const mx = x1 + dx * 0.4;
      const my = y1 + dy * 0.4;
      const rMid = Math.max(r1, r2) * 1.07;

      drawPolygon(
        ctx,
        [
          [x1 + nx * r1, y1 + ny * r1],
          [mx + nx * rMid, my + ny * rMid],
          [x2 + nx * r2, y2 + ny * r2],
          [x2 - nx * r2, y2 - ny * r2],
          [mx - nx * rMid * 0.9, my - ny * rMid * 0.9],
          [x1 - nx * r1, y1 - ny * r1]
        ],
        col,
        COLORS.strokeDark,
        1
      );
      ctx.beginPath();
      ctx.arc(x1, y1, r1 * 0.95, 0, Math.PI * 2);
      ctx.arc(x2, y2, r2 * 0.95, 0, Math.PI * 2);
      ctx.fillStyle = col;
      ctx.fill();
    }

    function drawFist(fx, fy, col) {
      ctx.beginPath();
      ctx.arc(fx, fy, h * 0.042, 0, Math.PI * 2);
      ctx.fillStyle = col;
      ctx.fill();
      ctx.strokeStyle = COLORS.strokeDark;
      ctx.lineWidth = 1;
      ctx.stroke();
    }

    function drawFoot(fx, fy, dir, col) {
      const len = h * 0.13;
      const th = h * 0.048;
      drawPolygon(
        ctx,
        [
          [fx - dir * len * 0.25, fy - th * 0.5],
          [fx + dir * len * 0.75, fy - th * 0.2],
          [fx + dir * len * 0.75, fy + th * 0.5],
          [fx - dir * len * 0.28, fy + th * 0.5]
        ],
        col,
        COLORS.strokeDark,
        1
      );
    }

    function drawTorso(hipX, hipY, shX, shY, col) {
      const dx = shX - hipX;
      const dy = shY - hipY;
      const len = Math.hypot(dx, dy) || 1;
      const ux = dx / len;
      const uy = dy / len;
      let fx = -uy;
      let fy = ux;
      if (fx * f < 0) {
        fx = -fx;
        fy = -fy;
      }

      const chestX = hipX + dx * 0.74;
      const chestY = hipY + dy * 0.74;
      const waistX = hipX + dx * 0.34;
      const waistY = hipY + dy * 0.34;

      drawPolygon(
        ctx,
        [
          [shX + fx * h * 0.088, shY + fy * h * 0.088],
          [chestX + fx * h * 0.115, chestY + fy * h * 0.115],
          [waistX + fx * h * 0.072, waistY + fy * h * 0.072],
          [hipX + fx * h * 0.092, hipY + fy * h * 0.092],
          [hipX - fx * h * 0.092, hipY - fy * h * 0.092],
          [waistX - fx * h * 0.068, waistY - fy * h * 0.068],
          [chestX - fx * h * 0.095, chestY - fy * h * 0.095],
          [shX - fx * h * 0.080, shY - fy * h * 0.080]
        ],
        col,
        COLORS.strokeDark,
        1.1
      );

      // Martial-arts waist belt/sash
      ctx.save();
      ctx.strokeStyle = accentFill;
      ctx.lineWidth = Math.max(3, h * 0.036);
      ctx.beginPath();
      ctx.moveTo(waistX - fx * h * 0.075, waistY - fy * h * 0.075);
      ctx.lineTo(waistX + fx * h * 0.080, waistY + fy * h * 0.080);
      ctx.stroke();
      ctx.restore();
    }

    function drawHead(shX, shY, hx, hy, tiltUp) {
      drawLimb(shX, shY, hx, hy + h * 0.055, h * 0.070, h * 0.058, nearColor);
      ctx.save();
      ctx.translate(hx, hy);
      ctx.rotate(tiltUp ? 0.38 : f * 0.08);
      const rx = h * 0.086;
      const ry = h * 0.102;
      ctx.beginPath();
      ctx.ellipse(0, 0, rx, ry, 0, 0, Math.PI * 2);
      ctx.fillStyle = nearColor;
      ctx.fill();
      ctx.strokeStyle = COLORS.strokeDark;
      ctx.lineWidth = 1.1;
      ctx.stroke();

      // Headband with trailing ribbon
      ctx.strokeStyle = accentFill;
      ctx.lineWidth = Math.max(2, h * 0.028);
      ctx.beginPath();
      ctx.moveTo(-rx * 0.94, -ry * 0.28);
      ctx.lineTo(rx * 0.94, -ry * 0.22);
      ctx.stroke();
      ctx.beginPath();
      ctx.moveTo(-f * rx * 0.90, -ry * 0.25);
      ctx.lineTo(-f * (rx + h * 0.065), -ry * 0.04);
      ctx.stroke();
      ctx.restore();
    }

    // Knockdown / thrown flat pose on ground
    if (fighter.action === 'knockdown' || fighter.action === 'thrown') {
      ctx.save();
      const rot = fighter.action === 'thrown' ? f * (fighter.stateTimer * 8) : -f * Math.PI * 0.47;
      ctx.translate(cx, gy - h * 0.14);
      ctx.rotate(rot);
      drawLimb(0, 0, 0, h * 0.36, h * 0.11, h * 0.07, farColor);
      drawTorso(0, 0, 0, -h * 0.34, nearColor);
      drawHead(0, -h * 0.34, 0, -h * 0.48, false);
      drawLimb(0, -h * 0.30, f * h * 0.18, -h * 0.14, h * 0.072, h * 0.052, nearColor);
      drawLimb(0, 0, f * h * 0.12, h * 0.34, h * 0.11, h * 0.07, nearColor);
      ctx.restore();
      return;
    }

    const thighW1 = h * 0.116;
    const thighW2 = h * 0.078;
    const calfW1 = h * 0.076;
    const calfW2 = h * 0.048;
    const armW1 = h * 0.076;
    const armW2 = h * 0.054;
    const foreW1 = h * 0.056;
    const foreW2 = h * 0.042;

    // Default martial-arts ready stance with slow hand jostling when not moving!
    const bob = fighter.action === 'idle' ? Math.sin(fighter.idlePhase * 5.0) * h * 0.018 : 0;
    const jostleX = fighter.action === 'idle' ? Math.sin(fighter.idlePhase * 5.4) * h * 0.032 : 0;
    const jostleY = fighter.action === 'idle' ? Math.cos(fighter.idlePhase * 5.4) * h * 0.026 : 0;

    let hipX = cx;
    let hipY = gy - h * 0.45 - bob;
    let shX = cx + f * h * 0.03;
    let shY = hipY - h * 0.33;
    let headX = shX + f * h * 0.02;
    let headY = shY - h * 0.145;

    // Back leg & front leg
    let blKX = hipX - f * h * 0.13;
    let blKY = hipY + h * 0.22;
    let blFX = hipX - f * h * 0.17;
    let blFY = gy - h * 0.025;

    let flKX = hipX + f * h * 0.14;
    let flKY = hipY + h * 0.22;
    let flFX = hipX + f * h * 0.18;
    let flFY = gy - h * 0.025;

    // Guarding martial-arts hands (jostling when idle!)
    let baEX = shX + f * h * 0.14 + f * jostleX * 0.4;
    let baEY = shY + h * 0.12 - jostleY * 0.5;
    let baHX = shX + f * h * 0.26 + f * jostleX;
    let baHY = shY + h * 0.01 - jostleY;

    let faEX = shX + f * h * 0.07 - f * jostleX * 0.4;
    let faEY = shY + h * 0.15 + jostleY * 0.5;
    let faHX = shX + f * h * 0.20 - f * jostleX * 0.8;
    let faHY = shY + h * 0.05 + jostleY;

    let swingArc = null;

    if (lookUpLeft) {
      // Transition Step 2: Stop fighting, drop hands slightly, and look alertly up-left!
      hipY = gy - h * 0.46;
      shX = cx - h * 0.01;
      shY = hipY - h * 0.34;
      headX = shX - h * 0.03;
      headY = shY - h * 0.15;
      baEX = shX - h * 0.08; baEY = shY + h * 0.16; baHX = shX - h * 0.14; baHY = shY + h * 0.26;
      faEX = shX + h * 0.08; faEY = shY + h * 0.16; faHX = shX + h * 0.06; faHY = shY + h * 0.27;
    } else if (fighter.action === 'walk') {
      const s = Math.sin(fighter.walkPhase);
      blKX = hipX - f * h * 0.08 - s * h * 0.11;
      blFX = blKX - s * h * 0.07;
      flKX = hipX + f * h * 0.08 + s * h * 0.11;
      flFX = flKX + s * h * 0.07;
    } else if (fighter.action === 'crouch') {
      hipY = gy - h * 0.28;
      shX = cx + f * h * 0.06;
      shY = hipY - h * 0.27;
      headX = shX + f * h * 0.04;
      headY = shY - h * 0.135;
      blKX = hipX - f * h * 0.14; blKY = gy - h * 0.10; blFX = hipX - f * h * 0.19; blFY = gy - h * 0.02;
      flKX = hipX + f * h * 0.18; flKY = gy - h * 0.14; flFX = hipX + f * h * 0.16; flFY = gy - h * 0.02;
      baEX = shX + f * h * 0.13; baEY = shY + h * 0.10; baHX = shX + f * h * 0.23; baHY = shY + h * 0.01;
      faEX = shX + f * h * 0.06; faEY = shY + h * 0.12; faHX = shX + f * h * 0.18; faHY = shY + h * 0.04;
    } else if (fighter.action === 'crawl') {
      const s = Math.sin(fighter.walkPhase * 1.4);
      hipX = cx - f * h * 0.14;
      hipY = gy - h * 0.18;
      shX = cx + f * h * 0.16;
      shY = gy - h * 0.20;
      headX = shX + f * h * 0.11;
      headY = shY - h * 0.06;
      blKX = hipX - f * h * 0.10 + s * h * 0.06; blKY = gy - h * 0.04;
      blFX = blKX - f * h * 0.15; blFY = gy - h * 0.02;
      flKX = hipX + f * h * 0.06 - s * h * 0.06; flKY = gy - h * 0.05;
      flFX = flKX - f * h * 0.14; flFY = gy - h * 0.02;
      baEX = shX + f * h * 0.06 - s * h * 0.05; baEY = gy - h * 0.10;
      baHX = baEX + f * h * 0.08; baHY = gy - h * 0.02;
      faEX = shX + f * h * 0.10 + s * h * 0.06; faEY = gy - h * 0.10;
      faHX = faEX + f * h * 0.09; faHY = gy - h * 0.02;
    } else if (fighter.action === 'jump') {
      hipY = gy - h * 0.44;
      shY = hipY - h * 0.31;
      headY = shY - h * 0.14;
      blKX = hipX - f * h * 0.11; blKY = hipY + h * 0.14; blFX = blKX - f * h * 0.08; blFY = blKY + h * 0.15;
      flKX = hipX + f * h * 0.16; flKY = hipY + h * 0.10; flFX = flKX - f * h * 0.04; flFY = flKY + h * 0.16;
    } else if (fighter.action === 'block') {
      hipY = gy - h * 0.42;
      shX = cx - f * h * 0.04;
      shY = hipY - h * 0.32;
      headX = shX - f * h * 0.02;
      headY = shY - h * 0.14;
      // Both forearms crossed up defensively in front of face & chest
      baEX = shX + f * h * 0.13; baEY = shY + h * 0.10; baHX = shX + f * h * 0.15; baHY = shY - h * 0.10;
      faEX = shX + f * h * 0.10; faEY = shY + h * 0.12; faHX = shX + f * h * 0.12; faHY = shY - h * 0.08;
    } else if (fighter.action === 'hitstun') {
      hipY = gy - h * 0.44;
      shX = cx - f * h * 0.11;
      shY = hipY - h * 0.31;
      headX = shX - f * h * 0.08;
      headY = shY - h * 0.13;
      baEX = shX - f * h * 0.10; baEY = shY + h * 0.14; baHX = baEX + f * h * 0.10; baHY = baEY + h * 0.08;
      faEX = shX + f * h * 0.08; faEY = shY + h * 0.15; faHX = faEX + f * h * 0.10; faHY = faEY + h * 0.06;
    } else if (fighter.action === 'attack') {
      const m = fighter.moveName;
      const p = fighter.moveDur > 0 ? Math.min(1, fighter.moveTimer / fighter.moveDur) : 0.5;
      const ext = Math.sin(p * Math.PI); // smooth extension peak at midpoint

      if (m === 'mid_punch') {
        shX = cx + f * h * (0.04 + ext * 0.09);
        faEX = shX + f * h * (0.14 + ext * 0.14); faEY = shY + h * 0.04;
        faHX = shX + f * h * (0.24 + ext * 0.30); faHY = shY + h * 0.03;
      } else if (m === 'high_punch') {
        shX = cx + f * h * (0.04 + ext * 0.08);
        faEX = shX + f * h * (0.12 + ext * 0.14); faEY = shY - h * (0.02 + ext * 0.08);
        faHX = shX + f * h * (0.22 + ext * 0.28); faHY = shY - h * (0.08 + ext * 0.16);
      } else if (m === 'low_punch') {
        hipY = gy - h * 0.30; shY = hipY - h * 0.27; headY = shY - h * 0.135;
        blKX = hipX - f * h * 0.14; blKY = gy - h * 0.11;
        flKX = hipX + f * h * 0.17; flKY = gy - h * 0.14;
        faEX = shX + f * h * (0.14 + ext * 0.12); faEY = shY + h * 0.12;
        faHX = shX + f * h * (0.22 + ext * 0.28); faHY = gy - h * 0.12;
      } else if (m === 'mid_kick') {
        shX = cx - f * h * ext * 0.08;
        flKX = hipX + f * h * (0.14 + ext * 0.16); flKY = hipY + h * (0.14 - ext * 0.16);
        flFX = hipX + f * h * (0.22 + ext * 0.36); flFY = hipY + h * (0.24 - ext * 0.28);
      } else if (m === 'high_kick') {
        shX = cx - f * h * ext * 0.12;
        flKX = hipX + f * h * (0.14 + ext * 0.14); flKY = hipY - h * ext * 0.12;
        flFX = hipX + f * h * (0.20 + ext * 0.34); flFY = shY - h * ext * 0.18;
      } else if (m === 'low_kick') {
        hipY = gy - h * 0.27; shX = cx - f * h * 0.04; shY = hipY - h * 0.26; headY = shY - h * 0.13;
        blKX = hipX - f * h * 0.14; blKY = gy - h * 0.10; blFX = hipX - f * h * 0.16;
        flKX = hipX + f * h * (0.18 + ext * 0.14); flKY = gy - h * 0.08;
        flFX = hipX + f * h * (0.22 + ext * 0.36); flFY = gy - h * 0.03;
      } else if (m === 'jump_kick') {
        shX = cx - f * h * 0.09;
        blKX = hipX - f * h * 0.14; blKY = hipY + h * 0.12; blFX = blKX - f * h * 0.08; blFY = blKY + h * 0.12;
        flKX = hipX + f * h * (0.18 + ext * 0.12); flKY = hipY + h * 0.06;
        flFX = hipX + f * h * (0.30 + ext * 0.26); flFY = hipY + h * 0.16;
      } else if (m === 'roundhouse') {
        // Spinning high/mid roundhouse kick with dramatic arc slash!
        shX = cx - f * h * ext * 0.14;
        flKX = hipX + f * h * (0.16 + ext * 0.18); flKY = hipY - h * ext * 0.06;
        flFX = hipX + f * h * (0.26 + ext * 0.40); flFY = shY + h * (0.04 - ext * 0.12);
        if (ext > 0.35) {
          swingArc = { x: hipX + f * h * 0.12, y: hipY - h * 0.06, r: h * 0.54 };
        }
      } else if (m === 'rush') {
        // Forward lunging shoulder smash!
        shX = cx + f * h * 0.20;
        shY = hipY - h * 0.25;
        headX = shX + f * h * 0.06;
        headY = shY - h * 0.12;
        faEX = shX + f * h * 0.10; faEY = shY + h * 0.08; faHX = shX + f * h * 0.18; faHY = shY + h * 0.02;
        blKX = hipX - f * h * 0.22; blFX = hipX - f * h * 0.34;
        flKX = hipX + f * h * 0.16; flFX = hipX + f * h * 0.12;
      } else if (m === 'fireball') {
        // Classic two-handed forward palm thrust!
        shX = cx + f * h * (0.04 + ext * 0.12);
        baEX = shX + f * h * (0.14 + ext * 0.10); baEY = shY + h * 0.05;
        baHX = shX + f * h * (0.24 + ext * 0.22); baHY = shY + h * 0.01;
        faEX = shX + f * h * (0.14 + ext * 0.10); faEY = shY + h * 0.10;
        faHX = shX + f * h * (0.24 + ext * 0.22); faHY = shY + h * 0.07;
      } else if (m === 'throw') {
        // Overhead grappling toss!
        shX = cx - f * h * ext * 0.10;
        baEX = shX + f * h * (0.12 - ext * 0.22); baEY = shY - h * 0.12;
        baHX = baEX - f * h * ext * 0.18; baHY = shY - h * 0.20;
        faEX = shX + f * h * (0.16 - ext * 0.24); faEY = shY - h * 0.10;
        faHX = faEX - f * h * ext * 0.18; faHY = shY - h * 0.18;
      }
      headX = shX + f * h * 0.02;
      headY = shY - h * 0.145;
    }

    // Painter's order: far arm -> far leg -> torso -> head -> near leg -> near arm
    drawLimb(shX, shY, baEX, baEY, armW1, armW2, farColor);
    drawLimb(baEX, baEY, baHX, baHY, foreW1, foreW2, farColor);
    drawFist(baHX, baHY, farColor);

    drawLimb(hipX, hipY, blKX, blKY, thighW1, thighW2, farColor);
    drawLimb(blKX, blKY, blFX, blFY, calfW1, calfW2, farColor);
    drawFoot(blFX, blFY, f, farColor);

    drawTorso(hipX, hipY, shX, shY, nearColor);
    drawHead(shX, shY, headX, headY, lookUpLeft);

    drawLimb(hipX, hipY, flKX, flKY, thighW1, thighW2, nearColor);
    drawLimb(flKX, flKY, flFX, flFY, calfW1, calfW2, nearColor);
    drawFoot(flFX, flFY, f, nearColor);

    drawLimb(shX, shY, faEX, faEY, armW1, armW2, nearColor);
    drawLimb(faEX, faEY, faHX, faHY, foreW1, foreW2, nearColor);
    drawFist(faHX, faHY, nearColor);

    // Optional roundhouse motion arc
    if (swingArc) {
      ctx.save();
      ctx.strokeStyle = fighter.isPlayer ? 'rgba(238, 255, 65, 0.7)' : 'rgba(109, 158, 235, 0.7)';
      ctx.lineWidth = Math.max(3, h * 0.032);
      ctx.beginPath();
      ctx.arc(swingArc.x, swingArc.y, swingArc.r, f > 0 ? -0.9 : Math.PI - 0.1, f > 0 ? 0.15 : Math.PI + 0.9);
      ctx.stroke();
      ctx.restore();
    }
  }

  function drawFireball(ctx, fb, width, height) {
    const cx = fb.x * width;
    const cy = fb.y * height;
    const r = height * 0.044;
    const f = fb.vx >= 0 ? 1 : -1;
    const outerCol = fb.fromPlayer ? COLORS.playerLime : COLORS.blue2;

    ctx.save();
    // Trailing flame tail polygon
    drawPolygon(
      ctx,
      [
        [cx + f * r * 0.6, cy - r * 0.75],
        [cx - f * r * 2.1, cy - r * 0.25],
        [cx - f * r * 1.4, cy],
        [cx - f * r * 2.1, cy + r * 0.25],
        [cx + f * r * 0.6, cy + r * 0.75]
      ],
      outerCol,
      null,
      0
    );

    // Spinning energy polygon core
    const pts = [];
    for (let i = 0; i < 8; i++) {
      const ang = fb.phase + (i * Math.PI) / 4;
      const rad = i % 2 === 0 ? r : r * 0.68;
      pts.push([cx + Math.cos(ang) * rad, cy + Math.sin(ang) * rad]);
    }
    drawPolygon(ctx, pts, outerCol, COLORS.strokeDark, 1);

    ctx.beginPath();
    ctx.arc(cx + f * r * 0.15, cy, r * 0.45, 0, Math.PI * 2);
    ctx.fillStyle = COLORS.white;
    ctx.fill();
    ctx.restore();
  }

  window.ArcadeMashup.slides.streetFighter = {
    id: 'street-fighter',
    title: 'Street Fighter',
    duration: DEFAULT_SLIDE_DURATION_SEC,
    transition: 'slide-from-right',
    transitionDuration: DEFAULT_TRANSITION_DURATION_SEC,
    stateVarName: 'streetFighterState',
    GROUND_Y,
    TARGET_HITS,
    SF_BUILDINGS,
    createInitialStreetFighterState,
    drawStreetFighterBanner,
    drawStreetFighterBackdrop,
    drawFighter,
    drawFireball,

    mount(mainEl, handoff) {
      if (
        !window.streetFighterState ||
        handoff ||
        (window.streetFighterState.playerHits || 0) >= TARGET_HITS
      ) {
        window.streetFighterState = createInitialStreetFighterState();
      }
      const state = window.streetFighterState;
      const surface = createHiDPICanvas(mainEl);

      function spawnSpark(x, y, color, count = 8) {
        for (let i = 0; i < count; i++) {
          const a = (Math.PI * 2 * i) / count + Math.random() * 0.35;
          const spd = 0.12 + Math.random() * 0.22;
          state.sparks.push({
            x,
            y,
            vx: Math.cos(a) * spd,
            vy: Math.sin(a) * spd,
            life: 0.26,
            maxLife: 0.26,
            color
          });
        }
      }

      function startAttack(fighter, moveName, label = '') {
        const def = MOVES[moveName];
        if (!def) return;
        fighter.action = 'attack';
        fighter.moveName = moveName;
        fighter.moveTimer = 0;
        fighter.moveDur = def.dur;
        fighter.moveHasHit = false;
        fighter.fireballSpawned = false;
        if (moveName === 'rush') {
          fighter.vx = fighter.facing * 0.92;
          sound.beep(280, 0.12, 'sawtooth', 0.045);
        } else if (moveName === 'roundhouse') {
          fighter.vx = fighter.facing * 0.24;
          sound.beep(520, 0.09, 'triangle', 0.05);
        } else if (moveName === 'jump_kick' && fighter.y >= GROUND_Y - 0.002) {
          fighter.vy = -1.05;
          fighter.vx = fighter.facing * 0.34;
          sound.beep(480, 0.08, 'triangle', 0.045);
        } else if (moveName === 'fireball') {
          fighter.vx = 0;
          sound.beep(640, 0.10, 'triangle', 0.05);
        } else if (moveName === 'throw') {
          fighter.vx = 0;
          sound.beep(360, 0.10, 'square', 0.05);
        } else {
          if (fighter.y >= GROUND_Y - 0.002) fighter.vx = fighter.facing * 0.08;
          sound.beep(moveName.includes('kick') ? 380 : 450, 0.05, 'triangle', 0.04);
        }
        if (fighter.isPlayer && label) {
          state.lastMoveLabel = label;
          state.lastMoveTimer = 0.7;
        }
      }

      function applyHit(attacker, defender, moveDef, isFireball = false) {
        if (defender.invulnTimer > 0 || defender.action === 'knockdown' || defender.action === 'thrown') {
          return false;
        }

        // Check automatic block when holding arrow away from enemy (except throws!)
        const defIsPlayer = defender.isPlayer;
        const holdingAway = defIsPlayer
          ? (defender.facing === 1 ? (keys.ArrowLeft || codeDown.KeyA) : (keys.ArrowRight || codeDown.KeyD))
          : defender.aiHoldBack;
        const canBlock =
          moveDef.zone !== 'throw' &&
          defender.y >= GROUND_Y - 0.002 &&
          (defender.action === 'idle' || defender.action === 'walk' || defender.action === 'crouch' || defender.action === 'block');

        if (holdingAway && canBlock) {
          defender.action = 'block';
          defender.stateTimer = 0.24;
          defender.vx = -defender.facing * moveDef.push * 1.4;
          spawnSpark((attacker.x + defender.x) * 0.5, defender.y - 0.22, COLORS.blue4, 6);
          sound.beep(260, 0.05, 'square', 0.04);
          return false;
        }

        // Unblocked hit landed!
        if (attacker.isPlayer) {
          state.playerHits += 1;
          if (state.playerHits >= TARGET_HITS && state.finishHoldTimer <= 0) {
            state.finishHoldTimer = 0.28;
          }
        }

        const now = state.clock;
        defender.recentHits = defender.recentHits.filter((t) => now - t < 2.2);
        defender.recentHits.push(now);
        defender.hitFlashTimer = 0.22;

        const impactY =
          moveDef.zone === 'high' ? defender.y - 0.30 :
          moveDef.zone === 'low' ? defender.y - 0.08 :
          defender.y - 0.20;
        spawnSpark(isFireball ? defender.x : (attacker.x + defender.x) * 0.5, impactY, attacker.isPlayer ? COLORS.playerLime : COLORS.brightRed, 10);

        if (moveDef.zone === 'throw') {
          // Throw the enemy over & slam them into knockdown!
          defender.action = 'thrown';
          defender.stateTimer = 0.42;
          defender.vx = attacker.facing * 0.55;
          defender.vy = -0.82;
          defender.recentHits.length = 0;
          sound.beep(210, 0.16, 'sawtooth', 0.055);
          return true;
        }

        // Multiple hits in a short time -> KNOCKDOWN! (Do not track health to zero)
        const shouldKnockdown = defender.recentHits.length >= 3 || (moveDef.heavy && defender.recentHits.length >= 2);
        if (shouldKnockdown) {
          defender.action = 'knockdown';
          defender.stateTimer = 0.90;
          defender.vx = attacker.facing * (moveDef.push * 3.4);
          defender.vy = -0.58;
          defender.recentHits.length = 0;
          sound.beep(140, 0.20, 'sawtooth', 0.06);
        } else {
          defender.action = 'hitstun';
          defender.stateTimer = 0.26;
          defender.vx = attacker.facing * (moveDef.push * 2.4);
          sound.beep(attacker.isPlayer ? 620 : 200, 0.07, 'square', 0.05);
        }
        return true;
      }

      // Check recent directional sequence ending at current time (e.g. ['F','B','F'])
      function hasSequence(seq, maxWindowSec) {
        const hist = state.inputHistory;
        if (hist.length < seq.length) return false;
        const now = state.clock;
        let idx = hist.length - 1;
        let lastTime = now;
        for (let s = seq.length - 1; s >= 0; s--) {
          let found = false;
          while (idx >= 0) {
            const entry = hist[idx];
            idx--;
            if (now - entry.time > maxWindowSec) return false;
            if (entry.dir === seq[s] && entry.time <= lastTime + 0.001) {
              lastTime = entry.time;
              found = true;
              break;
            }
          }
          if (!found) return false;
        }
        return true;
      }

      function updateFighterPhysics(fg, dt) {
        fg.idlePhase += dt;
        fg.hitFlashTimer = Math.max(0, fg.hitFlashTimer - dt);
        fg.invulnTimer = Math.max(0, fg.invulnTimer - dt);

        fg.x += fg.vx * dt;
        if (fg.y < GROUND_Y || fg.vy < 0) {
          fg.y += fg.vy * dt;
          fg.vy += 2.85 * dt;
          if (fg.y >= GROUND_Y) {
            fg.y = GROUND_Y;
            fg.vy = 0;
            if (fg.action === 'jump' || (fg.action === 'attack' && fg.moveName === 'jump_kick')) {
              fg.action = 'idle';
              fg.moveName = null;
              fg.vx = 0;
            } else if (fg.action === 'thrown') {
              fg.action = 'knockdown';
              fg.stateTimer = 0.72;
              fg.vx *= 0.35;
              sound.beep(130, 0.14, 'sawtooth', 0.055);
            }
          }
        }

        // Ground friction
        if (fg.y >= GROUND_Y - 0.001 && fg.action !== 'walk' && fg.action !== 'crawl' && !(fg.action === 'attack' && fg.moveName === 'rush')) {
          fg.vx *= Math.pow(0.015, dt);
          if (Math.abs(fg.vx) < 0.01) fg.vx = 0;
        }

        // Keep inside stage boundaries
        fg.x = Math.max(0.09, Math.min(0.91, fg.x));
      }

      function updatePlayer(dt) {
        const p = state.player;
        const e = state.enemy;
        const grounded = p.y >= GROUND_Y - 0.002;

        // Auto-face enemy when grounded & not mid-attack/knockdown
        if (grounded && (p.action === 'idle' || p.action === 'walk' || p.action === 'crouch' || p.action === 'crawl')) {
          p.facing = e.x >= p.x ? 1 : -1;
        }

        const fKeyDown = p.facing === 1 ? (keys.ArrowRight || codeDown.KeyD) : (keys.ArrowLeft || codeDown.KeyA);
        const bKeyDown = p.facing === 1 ? (keys.ArrowLeft || codeDown.KeyA) : (keys.ArrowRight || codeDown.KeyD);
        const uKeyDown = keys.ArrowUp || codeDown.KeyW;
        const dKeyDown = keys.ArrowDown || codeDown.KeyS;

        const fJust = p.facing === 1 ? (justPressed.ArrowRight || codeJustPressed.KeyD) : (justPressed.ArrowLeft || codeJustPressed.KeyA);
        const bJust = p.facing === 1 ? (justPressed.ArrowLeft || codeJustPressed.KeyA) : (justPressed.ArrowRight || codeJustPressed.KeyD);
        const uJust = justPressed.ArrowUp || codeJustPressed.KeyW;
        const dJust = justPressed.ArrowDown || codeJustPressed.KeyS;

        // Record directional press history for special move sequences
        const now = state.clock;
        if (fJust) state.inputHistory.push({ dir: 'F', time: now });
        if (bJust) state.inputHistory.push({ dir: 'B', time: now });
        if (uJust) state.inputHistory.push({ dir: 'U', time: now });
        if (dJust) state.inputHistory.push({ dir: 'D', time: now });
        while (state.inputHistory.length > 0 && now - state.inputHistory[0].time > 1.0) {
          state.inputHistory.shift();
        }

        // Timed states (block, hitstun, knockdown, thrown, attack)
        if (p.action === 'block' || p.action === 'hitstun' || p.action === 'knockdown' || p.action === 'thrown') {
          p.stateTimer -= dt;
          if (p.stateTimer <= 0 && p.y >= GROUND_Y - 0.002) {
            if (p.action === 'knockdown') p.invulnTimer = 0.55;
            p.action = 'idle';
          }
          return;
        }

        if (p.action === 'attack') {
          p.moveTimer += dt;
          const def = MOVES[p.moveName];
          if (p.moveName === 'fireball' && !p.fireballSpawned && p.moveTimer >= def.hitStart) {
            p.fireballSpawned = true;
            state.fireballs.push({
              x: p.x + p.facing * 0.09,
              y: p.y - 0.22,
              vx: p.facing * 0.72,
              fromPlayer: true,
              phase: 0,
              life: 2.0
            });
          } else if (def && !p.moveHasHit && p.moveTimer >= def.hitStart && p.moveTimer <= def.hitEnd && def.reach > 0) {
            const dist = Math.abs(e.x - p.x);
            const inFront = (e.x - p.x) * p.facing >= -0.04;
            const yDiff = Math.abs(e.y - p.y);
            if (inFront && dist <= def.reach && yDiff < 0.22) {
              p.moveHasHit = true;
              applyHit(p, e, def, false);
            }
          }
          if (p.moveTimer >= p.moveDur) {
            p.action = grounded ? 'idle' : 'jump';
            p.moveName = null;
          }
          return;
        }

        // Special directional moves without Spacebar:
        // 1. Forward, up, back when near enemy: Grab enemy and throw them (also allowed right after tapping Up!)
        if (Math.abs(p.y - GROUND_Y) < 0.16 && bJust && Math.abs(e.x - p.x) < 0.175 && hasSequence(['F', 'U', 'B'], 0.85)) {
          p.y = GROUND_Y;
          p.vy = 0;
          state.inputHistory.length = 0;
          startAttack(p, 'throw', 'THROW!');
          return;
        }

        // 2. Forward, forward, forward: rush toward enemy and smash into them
        if (grounded && fJust && hasSequence(['F', 'F', 'F'], 0.70)) {
          state.inputHistory.length = 0;
          startAttack(p, 'rush', 'RUSH SMASH!');
          return;
        }

        // Attacks triggered with Spacebar:
        if (justPressed.Space) {
          if (!grounded) {
            // Airborne jumping kick!
            startAttack(p, 'jump_kick', 'JUMP KICK');
            return;
          }
          // Forward, back, forward, space: roundhouse kick
          if (hasSequence(['F', 'B', 'F'], 0.85)) {
            state.inputHistory.length = 0;
            startAttack(p, 'roundhouse', 'ROUNDHOUSE!');
            return;
          }
          // Down, forward, space: throw fireball (distinct from simultaneous F+D+Space low attack)
          if (!dKeyDown && hasSequence(['D', 'F'], 0.65)) {
            state.inputHistory.length = 0;
            startAttack(p, 'fireball', 'FIREBALL!');
            return;
          }
          // Forward, up, space sequence (if F wasn't held together with U as high attack, or tapped F -> U -> Space)
          if (!fKeyDown && hasSequence(['F', 'U'], 0.65)) {
            state.inputHistory.length = 0;
            startAttack(p, 'jump_kick', 'JUMP KICK');
            return;
          }
          // Arrow toward enemy + up arrow + space: Punch or kick randomly toward head
          if (fKeyDown && uKeyDown) {
            startAttack(p, Math.random() < 0.5 ? 'high_punch' : 'high_kick');
            return;
          }
          // Arrow toward enemy + down arrow + space: Punch or kick randomly toward feet
          if (fKeyDown && dKeyDown) {
            startAttack(p, Math.random() < 0.5 ? 'low_punch' : 'low_kick');
            return;
          }
          // Arrow toward enemy + space (or Space alone): Punch or kick randomly toward middle section
          startAttack(p, Math.random() < 0.5 ? 'mid_punch' : 'mid_kick');
          return;
        }

        // Movement & stances while grounded
        if (!grounded) return;

        // Up: Jump (unless holding F + Space, handled above)
        if (uJust && !fKeyDown) {
          p.action = 'jump';
          p.vy = -1.16;
          p.vx = fKeyDown ? p.facing * 0.28 : bKeyDown ? -p.facing * 0.24 : 0;
          sound.beep(340, 0.06, 'triangle', 0.035);
          return;
        }
        // Also allow Up + Forward jump if Space wasn't pressed
        if (uJust && fKeyDown && !keys.Space) {
          p.action = 'jump';
          p.vy = -1.16;
          p.vx = p.facing * 0.30;
          sound.beep(340, 0.06, 'triangle', 0.035);
          return;
        }

        // Down + forward: crawl
        if (dKeyDown && fKeyDown) {
          p.action = 'crawl';
          p.vx = p.facing * 0.14;
          p.walkPhase += dt * 10;
          return;
        }

        // Down: Crouch
        if (dKeyDown) {
          p.action = 'crouch';
          p.vx = 0;
          return;
        }

        // Walk forward or backward
        if (fKeyDown) {
          p.action = 'walk';
          p.vx = p.facing * 0.26;
          p.walkPhase += dt * 11;
        } else if (bKeyDown) {
          p.action = 'walk';
          p.vx = -p.facing * 0.22;
          p.walkPhase += dt * 9;
        } else {
          p.action = 'idle';
          p.vx = 0;
        }
      }

      function updateEnemyAI(dt) {
        const e = state.enemy;
        const p = state.player;
        const grounded = e.y >= GROUND_Y - 0.002;

        if (grounded && (e.action === 'idle' || e.action === 'walk' || e.action === 'crouch')) {
          e.facing = p.x >= e.x ? 1 : -1;
        }

        if (e.action === 'block' || e.action === 'hitstun' || e.action === 'knockdown' || e.action === 'thrown') {
          e.stateTimer -= dt;
          if (e.stateTimer <= 0 && grounded) {
            if (e.action === 'knockdown') e.invulnTimer = 0.55;
            e.action = 'idle';
          }
          return;
        }

        if (e.action === 'attack') {
          e.moveTimer += dt;
          const def = MOVES[e.moveName];
          if (e.moveName === 'fireball' && !e.fireballSpawned && e.moveTimer >= def.hitStart) {
            e.fireballSpawned = true;
            state.fireballs.push({
              x: e.x + e.facing * 0.09,
              y: e.y - 0.22,
              vx: e.facing * 0.64,
              fromPlayer: false,
              phase: 0,
              life: 2.0
            });
          } else if (def && !e.moveHasHit && e.moveTimer >= def.hitStart && e.moveTimer <= def.hitEnd && def.reach > 0) {
            const dist = Math.abs(p.x - e.x);
            const inFront = (p.x - e.x) * e.facing >= -0.04;
            const yDiff = Math.abs(p.y - e.y);
            if (inFront && dist <= def.reach && yDiff < 0.22) {
              e.moveHasHit = true;
              applyHit(e, p, def, false);
            }
          }
          if (e.moveTimer >= e.moveDur) {
            e.action = grounded ? 'idle' : 'jump';
            e.moveName = null;
          }
          return;
        }

        if (!grounded) return;

        // Reactive occasional block if player is attacking nearby
        e.aiHoldBack = p.action === 'attack' && Math.abs(p.x - e.x) < 0.22 && (Math.floor(state.clock * 2.5) % 4 === 0);

        e.aiThinkTimer -= dt;
        const dist = Math.abs(p.x - e.x);
        if (e.aiThinkTimer <= 0) {
          e.aiThinkTimer = 0.36 + Math.random() * 0.42;
          const r = Math.random();
          if (dist < 0.17) {
            if (r < 0.22) startAttack(e, 'mid_punch');
            else if (r < 0.40) startAttack(e, 'mid_kick');
            else if (r < 0.54) startAttack(e, 'high_kick');
            else if (r < 0.66) startAttack(e, 'low_kick');
            else if (r < 0.74) startAttack(e, 'roundhouse');
            else if (r < 0.86) e.aiMode = 'retreat';
            else e.aiMode = 'idle';
          } else if (dist < 0.34) {
            if (r < 0.52) e.aiMode = 'approach';
            else if (r < 0.68) e.aiMode = 'idle';
            else if (r < 0.80) startAttack(e, 'fireball');
            else if (r < 0.90) {
              e.action = 'jump';
              e.vy = -1.10;
              e.vx = e.facing * 0.24;
            } else {
              e.aiMode = 'retreat';
            }
          } else {
            if (r < 0.65) e.aiMode = 'approach';
            else if (r < 0.84) startAttack(e, 'fireball');
            else e.aiMode = 'idle';
          }
        }

        if (e.action !== 'idle' && e.action !== 'walk' && e.action !== 'crouch') return;
        if (e.aiMode === 'approach' && dist > 0.145) {
          e.action = 'walk';
          e.vx = e.facing * 0.21;
          e.walkPhase += dt * 9.5;
        } else if (e.aiMode === 'retreat' && dist < 0.40) {
          e.action = 'walk';
          e.vx = -e.facing * 0.17;
          e.walkPhase += dt * 8;
        } else {
          e.action = 'idle';
          e.vx = 0;
        }
      }

      function update(dt) {
        state.clock += dt;
        state.lastMoveTimer = Math.max(0, state.lastMoveTimer - dt);
        if (state.finishHoldTimer > 0) {
          state.finishHoldTimer = Math.max(0, state.finishHoldTimer - dt);
        }

        updatePlayer(dt);
        updateEnemyAI(dt);
        updateFighterPhysics(state.player, dt);
        updateFighterPhysics(state.enemy, dt);

        // Soft body separation so fighters don't completely overlap on the ground
        const dx = state.enemy.x - state.player.x;
        const minSep = 0.085;
        if (Math.abs(dx) < minSep && Math.abs(state.enemy.y - state.player.y) < 0.12) {
          const push = (minSep - Math.abs(dx)) * 0.5;
          const sign = dx >= 0 ? 1 : -1;
          state.player.x = Math.max(0.09, Math.min(0.91, state.player.x - sign * push));
          state.enemy.x = Math.max(0.09, Math.min(0.91, state.enemy.x + sign * push));
        }

        // Update fireballs
        for (let i = state.fireballs.length - 1; i >= 0; i--) {
          const fb = state.fireballs[i];
          fb.x += fb.vx * dt;
          fb.phase += dt * 16;
          fb.life -= dt;
          const target = fb.fromPlayer ? state.enemy : state.player;
          const attacker = fb.fromPlayer ? state.player : state.enemy;
          if (Math.abs(fb.x - target.x) < 0.065 && Math.abs(fb.y - (target.y - 0.20)) < 0.17) {
            applyHit(attacker, target, MOVES.fireball, true);
            state.fireballs.splice(i, 1);
            continue;
          }
          if (fb.life <= 0 || fb.x < -0.05 || fb.x > 1.05) {
            state.fireballs.splice(i, 1);
          }
        }

        // Update impact sparks
        for (let i = state.sparks.length - 1; i >= 0; i--) {
          const sp = state.sparks[i];
          sp.life -= dt;
          if (sp.life <= 0) state.sparks.splice(i, 1);
          else {
            sp.x += sp.vx * dt;
            sp.y += sp.vy * dt;
          }
        }
      }

      function render() {
        const { ctx } = surface;
        const { width, height } = surface.getSize();

        ctx.fillStyle = COLORS.bgMain;
        ctx.fillRect(0, 0, width, height);

        drawStreetFighterBackdrop(ctx, width, height, 1);
        drawStreetFighterBanner(ctx, width, height, 0);

        // Fighters (draw opponent first, player in foreground)
        drawFighter(ctx, state.enemy, width, height);
        drawFighter(ctx, state.player, width, height);

        // Energy fireballs
        for (let i = 0; i < state.fireballs.length; i++) {
          drawFireball(ctx, state.fireballs[i], width, height);
        }

        // Hit / block sparks
        for (let i = 0; i < state.sparks.length; i++) {
          const sp = state.sparks[i];
          const a = Math.max(0, sp.life / sp.maxLife);
          const r = height * 0.015 * a;
          ctx.save();
          ctx.globalAlpha = a;
          drawPolygon(
            ctx,
            [[sp.x * width, sp.y * height - r], [sp.x * width + r, sp.y * height], [sp.x * width, sp.y * height + r], [sp.x * width - r, sp.y * height]],
            sp.color,
            null,
            0
          );
          ctx.restore();
        }
      }

      return {
        update,
        getProgress() {
          if (state.playerHits >= TARGET_HITS) {
            return { progress: 1, completed: state.finishHoldTimer <= 0 };
          }
          return {
            progress: Math.max(0, Math.min(0.99, state.playerHits / TARGET_HITS)),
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
