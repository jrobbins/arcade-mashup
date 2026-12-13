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

  const GIRDER_COLOR = '#D9EAD3'; // Exact Slide 35 mint-green steel girder trusses
  const LADDER_COLOR = '#00FF00'; // Exact Slide 35 bright green ladders
  const CAP_BROWN = '#BF9000';    // Exact Slide 35 Jumpman cap & belt ochre
  const BARREL_PINK = '#EA9999';  // Exact Slide 35 barrel body
  const BARREL_BAND = '#E69138';  // Exact Slide 35 barrel hoops
  const APE_BROWN = '#783F04';
  const APE_TAN = '#F9CB9C';
  const GIRDER_H = 0.044;

  // Classic 25m Donkey Kong 6-tier girder layout (top surface Y in normalized canvas height)
  // rollDir: +1 rolls right, -1 rolls left
  const GIRDERS = [
    { id: 0, x0: 0.04, x1: 0.92, yLeft: 0.915, yRight: 0.875, flatUntilX: 0.36, rollDir: -1 },
    { id: 1, x0: 0.04, x1: 0.82, yLeft: 0.725, yRight: 0.770, flatUntilX: 0.04, rollDir: 1 },
    { id: 2, x0: 0.14, x1: 0.92, yLeft: 0.615, yRight: 0.568, flatUntilX: 0.14, rollDir: -1 },
    { id: 3, x0: 0.04, x1: 0.82, yLeft: 0.415, yRight: 0.462, flatUntilX: 0.04, rollDir: 1 },
    { id: 4, x0: 0.04, x1: 0.88, yLeft: 0.265, yRight: 0.295, flatUntilX: 0.54, rollDir: 1 },
    { id: 5, x0: 0.34, x1: 0.58, yLeft: 0.128, yRight: 0.128, flatUntilX: 0.58, rollDir: 0 }
  ];

  // Climbable & classic broken green ladders connecting adjacent girder levels
  const LADDERS = [
    { x: 0.70, botLvl: 0, topLvl: 1, broken: false },
    { x: 0.26, botLvl: 0, topLvl: 1, broken: true },
    { x: 0.22, botLvl: 1, topLvl: 2, broken: false },
    { x: 0.48, botLvl: 1, topLvl: 2, broken: false },
    { x: 0.72, botLvl: 2, topLvl: 3, broken: false },
    { x: 0.42, botLvl: 2, topLvl: 3, broken: false },
    { x: 0.28, botLvl: 2, topLvl: 3, broken: true },
    { x: 0.22, botLvl: 3, topLvl: 4, broken: false },
    { x: 0.72, botLvl: 3, topLvl: 4, broken: false },
    { x: 0.52, botLvl: 4, topLvl: 5, broken: false }
  ];

  const KONG_POS = { x: 0.17, level: 4 };
  const PAULINE_POS = { x: 0.43, level: 5 };
  const OIL_DRUM_X = 0.085;

  function getGirderY(levelIdx, x) {
    const g = GIRDERS[levelIdx];
    if (!g) return 0.915;
    if (x <= g.flatUntilX) return g.yLeft;
    const span = Math.max(0.001, g.x1 - g.flatUntilX);
    const t = Math.max(0, Math.min(1, (x - g.flatUntilX) / span));
    return g.yLeft + (g.yRight - g.yLeft) * t;
  }

  function createInitialDonkeyKongState() {
    const startX = 0.16;
    return {
      player: {
        x: startX,
        y: getGirderY(0, startX),
        vy: 0,
        level: 0,
        facing: 1,
        onGround: true,
        climbing: false,
        ladderIdx: -1,
        walkPhase: 0,
        hammerTimer: 0,
        invulnTimer: 0.8
      },
      kong: {
        throwTimer: 2.2,
        animPhase: 0,
        throwing: 0 // >0 while tossing a barrel
      },
      barrels: [
        // Two barrels already rolling on upper girders for immediate arcade action!
        {
          id: 1,
          x: 0.48,
          y: getGirderY(3, 0.48),
          level: 3,
          vx: 0.145,
          vy: 0,
          mode: 'roll', // 'roll' | 'fall' | 'ladder'
          rot: 0,
          checkedLadders: new Set()
        },
        {
          id: 2,
          x: 0.62,
          y: getGirderY(1, 0.62),
          level: 1,
          vx: 0.145,
          vy: 0,
          mode: 'roll',
          rot: 0,
          checkedLadders: new Set()
        }
      ],
      nextBarrelId: 3,
      hammers: [
        { x: 0.20, level: 1, taken: false },
        { x: 0.24, level: 3, taken: false }
      ],
      particles: [],
      elapsed: 0,
      rescued: false,
      finishDelay: 0.65
    };
  }

  // Draw truss steel girder beam matching Slide 35 (#D9EAD3 rails + +/-60 deg diagonal cross-bracing)
  function drawGirder(ctx, g, width, height) {
    const segW = 0.044;
    const hPx = GIRDER_H * height;
    const railH = Math.max(2.5, hPx * 0.16);
    const barW = Math.max(2.2, hPx * 0.14);

    ctx.save();
    for (let sx = g.x0; sx < g.x1 - 0.005; sx += segW) {
      const ex = Math.min(g.x1, sx + segW);
      const y0 = getGirderY(g.id, sx) * height;
      const y1 = getGirderY(g.id, ex) * height;
      const x0Px = sx * width;
      const x1Px = ex * width;

      // Top rail
      drawPolygon(
        ctx,
        [[x0Px, y0], [x1Px, y1], [x1Px, y1 + railH], [x0Px, y0 + railH]],
        GIRDER_COLOR,
        COLORS.strokeDark,
        0.7
      );
      // Bottom rail
      drawPolygon(
        ctx,
        [[x0Px, y0 + hPx - railH], [x1Px, y1 + hPx - railH], [x1Px, y1 + hPx], [x0Px, y0 + hPx]],
        GIRDER_COLOR,
        COLORS.strokeDark,
        0.7
      );
      // V-shaped truss diagonals matching Slide 35
      const midX = (x0Px + x1Px) * 0.5;
      const midTopY = (y0 + y1) * 0.5 + railH * 0.6;
      const botLeftY = y0 + hPx - railH * 0.6;
      const botRightY = y1 + hPx - railH * 0.6;
      ctx.strokeStyle = GIRDER_COLOR;
      ctx.lineWidth = barW;
      ctx.beginPath();
      ctx.moveTo(x0Px + barW * 0.5, botLeftY);
      ctx.lineTo(midX, midTopY);
      ctx.lineTo(x1Px - barW * 0.5, botRightY);
      ctx.stroke();
    }
    ctx.restore();
  }

  // Draw bright green ladder (#00FF00) matching Slide 35 (supports full & broken ladders)
  function drawLadder(ctx, lad, width, height) {
    const cx = lad.x * width;
    const w = width * 0.036;
    const topY = getGirderY(lad.topLvl, lad.x) * height;
    const botY = getGirderY(lad.botLvl, lad.x) * height;
    const railW = Math.max(2.5, width * 0.0042);
    const rungH = Math.max(2.5, height * 0.006);

    const drawSpan = (yA, yB) => {
      if (yB <= yA + 4) return;
      ctx.fillStyle = LADDER_COLOR;
      ctx.fillRect(cx - w * 0.5, yA, railW, yB - yA);
      ctx.fillRect(cx + w * 0.5 - railW, yA, railW, yB - yA);

      const step = Math.max(12, height * 0.024);
      for (let ry = yA + step * 0.5; ry < yB - rungH; ry += step) {
        ctx.fillRect(cx - w * 0.5, ry, w, rungH);
      }
    };

    ctx.save();
    if (lad.broken) {
      const span = botY - topY;
      drawSpan(topY, topY + span * 0.34);
      drawSpan(botY - span * 0.34, botY);
    } else {
      drawSpan(topY, botY);
    }
    ctx.restore();
  }

  // Draw Jumpman / Mario matching Slide 35 (#EEFF41 body + #BF9000 cap, brim & belt)
  function drawJumpman(ctx, cx, groundY, h, facing, walkPhase, climbing, onGround, hammerTimer, elapsed, invulnTimer) {
    ctx.save();
    if (invulnTimer > 0 && Math.floor(invulnTimer * 16) % 2 === 0) {
      ctx.globalAlpha = 0.45;
    }
    ctx.translate(cx, groundY);
    const f = facing < 0 ? -1 : 1;
    const w = h * 0.56;
    const stride = onGround ? Math.sin(walkPhase) * w * 0.32 : w * 0.28;

    ctx.save();
    if (!climbing) ctx.scale(f, 1);

    // Legs
    drawPolygon(
      ctx,
      [[-w * 0.32 - stride, -h * 0.34], [-w * 0.04 - stride, -h * 0.34], [-w * 0.06 - stride, 0], [-w * 0.36 - stride, 0]],
      '#C6D82A',
      COLORS.strokeDark,
      0.9
    );
    drawPolygon(
      ctx,
      [[w * 0.04 + stride, -h * 0.34], [w * 0.32 + stride, -h * 0.34], [w * 0.36 + stride, 0], [w * 0.06 + stride, 0]],
      COLORS.playerLime,
      COLORS.strokeDark,
      0.9
    );

    // Torso
    drawPolygon(
      ctx,
      [[-w * 0.42, -h * 0.68], [w * 0.42, -h * 0.68], [w * 0.36, -h * 0.30], [-w * 0.36, -h * 0.30]],
      COLORS.playerLime,
      COLORS.strokeDark,
      1.0
    );

    // Ochre carpenter belt (#BF9000 matching Slide 35)
    drawPolygon(
      ctx,
      [[-w * 0.40, -h * 0.44], [w * 0.40, -h * 0.44], [w * 0.40, -h * 0.32], [-w * 0.40, -h * 0.32]],
      CAP_BROWN,
      COLORS.strokeDark,
      0.8
    );

    // Head
    ctx.beginPath();
    ctx.arc(0, -h * 0.80, h * 0.16, 0, Math.PI * 2);
    ctx.fillStyle = COLORS.playerLime;
    ctx.fill();
    ctx.strokeStyle = COLORS.strokeDark;
    ctx.lineWidth = 0.9;
    ctx.stroke();

    // Ochre carpenter cap & forward brim (#BF9000 matching Slide 35)
    drawPolygon(
      ctx,
      [[-w * 0.42, -h * 0.88], [w * 0.40, -h * 0.88], [w * 0.32, -h * 1.03], [-w * 0.36, -h * 1.03]],
      CAP_BROWN,
      COLORS.strokeDark,
      0.9
    );
    drawPolygon(
      ctx,
      [[w * 0.18, -h * 0.92], [w * 0.68, -h * 0.92], [w * 0.68, -h * 0.84], [w * 0.18, -h * 0.84]],
      CAP_BROWN,
      COLORS.strokeDark,
      0.8
    );

    // Swinging Golden Hammer when active!
    if (hammerTimer > 0) {
      const swingDown = Math.sin(elapsed * 22) > 0;
      ctx.save();
      ctx.translate(w * 0.18, -h * 0.58);
      ctx.rotate(swingDown ? 0.12 : -1.35);
      // Handle
      drawPolygon(
        ctx,
        [[0, -h * 0.04], [h * 0.54, -h * 0.04], [h * 0.54, h * 0.04], [0, h * 0.04]],
        CAP_BROWN,
        COLORS.strokeDark,
        0.9
      );
      // Heavy mallet head
      drawPolygon(
        ctx,
        [[h * 0.44, -h * 0.22], [h * 0.72, -h * 0.22], [h * 0.72, h * 0.22], [h * 0.44, h * 0.22]],
        COLORS.playerYellow,
        COLORS.strokeDark,
        1.1
      );
      ctx.restore();
    }

    ctx.restore();
    ctx.restore();
  }

  // Draw Barrel matching Slide 35 (#EA9999 coral-pink barrel with #E69138 bands)
  function drawBarrel(ctx, cx, cy, r, rot, onLadder) {
    ctx.save();
    ctx.translate(cx, cy);
    if (onLadder) {
      // Wide cylindrical barrel tumbling down ladder
      const bw = r * 2.2;
      const bh = r * 1.5;
      drawPolygon(
        ctx,
        [[-bw / 2, -bh / 2], [bw / 2, -bh / 2], [bw / 2, bh / 2], [-bw / 2, bh / 2]],
        BARREL_PINK,
        COLORS.strokeDark,
        1.1
      );
      ctx.fillStyle = BARREL_BAND;
      ctx.fillRect(-bw * 0.48, -bh * 0.28, bw * 0.96, bh * 0.18);
      ctx.fillRect(-bw * 0.48, bh * 0.10, bw * 0.96, bh * 0.18);
    } else {
      ctx.rotate(rot);
      ctx.beginPath();
      ctx.arc(0, 0, r, 0, Math.PI * 2);
      ctx.fillStyle = BARREL_PINK;
      ctx.fill();
      ctx.strokeStyle = COLORS.strokeDark;
      ctx.lineWidth = 1.2;
      ctx.stroke();

      // Inner wooden slat/band matching Slide 35 (#E69138)
      ctx.fillStyle = BARREL_BAND;
      ctx.fillRect(-r * 0.72, -r * 0.22, r * 1.44, r * 0.44);
      ctx.fillStyle = APE_BROWN;
      ctx.beginPath();
      ctx.arc(0, 0, r * 0.24, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.restore();
  }

  // Draw Donkey Kong ape at top-left girder
  function drawDonkeyKong(ctx, cx, groundY, h, animPhase, throwing) {
    ctx.save();
    ctx.translate(cx, groundY);
    const w = h * 0.92;
    const beat = Math.sin(animPhase * 4.5);

    // Legs
    drawPolygon(
      ctx,
      [[-w * 0.44, -h * 0.30], [-w * 0.12, -h * 0.30], [-w * 0.16, 0], [-w * 0.48, 0]],
      APE_BROWN,
      COLORS.strokeDark,
      1.2
    );
    drawPolygon(
      ctx,
      [[w * 0.12, -h * 0.30], [w * 0.44, -h * 0.30], [w * 0.48, 0], [w * 0.16, 0]],
      APE_BROWN,
      COLORS.strokeDark,
      1.2
    );

    // Massive ape torso
    drawPolygon(
      ctx,
      [
        [-w * 0.50, -h * 0.76],
        [w * 0.50, -h * 0.76],
        [w * 0.42, -h * 0.24],
        [-w * 0.42, -h * 0.24]
      ],
      APE_BROWN,
      COLORS.strokeDark,
      1.3
    );

    // Tan chest & belly
    drawPolygon(
      ctx,
      [[-w * 0.28, -h * 0.68], [w * 0.28, -h * 0.68], [w * 0.24, -h * 0.32], [-w * 0.24, -h * 0.32]],
      APE_TAN,
      null,
      0
    );

    // Powerful arms (reaching right when throwing a barrel, beating chest otherwise!)
    const leftArmY = throwing > 0 ? -h * 0.52 : -h * (0.58 + beat * 0.10);
    const rightArmX = throwing > 0 ? w * 0.76 : w * 0.58;
    const rightArmY = throwing > 0 ? -h * 0.44 : -h * (0.58 - beat * 0.10);

    drawPolygon(
      ctx,
      [[-w * 0.46, -h * 0.74], [-w * 0.72, leftArmY], [-w * 0.52, leftArmY + h * 0.20], [-w * 0.34, -h * 0.56]],
      APE_BROWN,
      COLORS.strokeDark,
      1.1
    );
    drawPolygon(
      ctx,
      [[w * 0.46, -h * 0.74], [rightArmX, rightArmY], [rightArmX - w * 0.16, rightArmY + h * 0.20], [w * 0.34, -h * 0.56]],
      APE_BROWN,
      COLORS.strokeDark,
      1.1
    );

    // Head + fierce brow + snout
    drawPolygon(
      ctx,
      [[-w * 0.30, -h * 0.98], [w * 0.30, -h * 0.98], [w * 0.34, -h * 0.74], [-w * 0.34, -h * 0.74]],
      APE_BROWN,
      COLORS.strokeDark,
      1.2
    );
    drawPolygon(
      ctx,
      [[-w * 0.22, -h * 0.88], [w * 0.22, -h * 0.88], [w * 0.24, -h * 0.74], [-w * 0.24, -h * 0.74]],
      APE_TAN,
      null,
      0
    );
    // White eyes
    ctx.fillStyle = COLORS.white;
    ctx.fillRect(-w * 0.16, -h * 0.93, w * 0.10, h * 0.06);
    ctx.fillRect(w * 0.06, -h * 0.93, w * 0.10, h * 0.06);
    ctx.fillStyle = '#000000';
    ctx.fillRect(-w * 0.12, -h * 0.92, w * 0.05, h * 0.04);
    ctx.fillRect(w * 0.10, -h * 0.92, w * 0.05, h * 0.04);

    // Held barrel during throw windup
    if (throwing > 0.15) {
      drawBarrel(ctx, w * 0.55, -h * 0.46, h * 0.14, 0, true);
    }

    ctx.restore();
  }

  // Draw Pauline on top summit girder with periodic "HELP!" cue
  function drawPauline(ctx, cx, groundY, h, elapsed, rescued) {
    ctx.save();
    ctx.translate(cx, groundY);
    const w = h * 0.56;
    const wave = Math.sin(elapsed * 7) * h * 0.08;

    // Pink gown skirt
    drawPolygon(
      ctx,
      [[-w * 0.26, -h * 0.62], [w * 0.26, -h * 0.62], [w * 0.48, 0], [-w * 0.48, 0]],
      BARREL_PINK,
      COLORS.strokeDark,
      1.0
    );
    // Waving arms
    ctx.strokeStyle = COLORS.humanPink;
    ctx.lineWidth = Math.max(2.5, w * 0.14);
    ctx.beginPath();
    ctx.moveTo(-w * 0.24, -h * 0.54);
    ctx.lineTo(-w * 0.58, -h * 0.74 + wave);
    ctx.moveTo(w * 0.24, -h * 0.54);
    ctx.lineTo(w * 0.58, -h * 0.74 - wave);
    ctx.stroke();

    // Head & hair
    ctx.beginPath();
    ctx.arc(0, -h * 0.78, h * 0.16, 0, Math.PI * 2);
    ctx.fillStyle = COLORS.humanPink;
    ctx.fill();
    ctx.strokeStyle = COLORS.strokeDark;
    ctx.lineWidth = 0.9;
    ctx.stroke();
    drawPolygon(
      ctx,
      [[-w * 0.36, -h * 0.88], [w * 0.36, -h * 0.88], [w * 0.42, -h * 0.64], [-w * 0.42, -h * 0.64]],
      CAP_BROWN,
      null,
      0
    );
    ctx.beginPath();
    ctx.arc(0, -h * 0.78, h * 0.13, 0, Math.PI * 2);
    ctx.fillStyle = COLORS.humanPink;
    ctx.fill();

    // Periodic "HELP!" callout (or red heart once rescued!)
    if (rescued) {
      const hr = h * 0.22;
      ctx.fillStyle = COLORS.brightRed;
      ctx.beginPath();
      ctx.arc(-hr * 0.5, -h * 1.25, hr * 0.55, 0, Math.PI * 2);
      ctx.arc(hr * 0.5, -h * 1.25, hr * 0.55, 0, Math.PI * 2);
      ctx.fill();
      drawPolygon(
        ctx,
        [[-hr * 1.02, -h * 1.22], [hr * 1.02, -h * 1.22], [0, -h * 0.96]],
        COLORS.brightRed,
        null,
        0
      );
    } else if (Math.floor(elapsed * 0.9) % 2 === 0) {
      ctx.font = `700 ${Math.round(Math.max(11, h * 0.26))}px 'Roboto Mono', monospace`;
      ctx.fillStyle = COLORS.white;
      ctx.textAlign = 'left';
      ctx.textBaseline = 'bottom';
      ctx.fillText('HELP!', w * 0.55, -h * 0.82);
    }

    ctx.restore();
  }

  // Draw bottom-left flaming OIL drum
  function drawOilDrum(ctx, cx, groundY, w, h, elapsed) {
    ctx.save();
    ctx.translate(cx, groundY);
    drawPolygon(
      ctx,
      [[-w / 2, -h], [w / 2, -h], [w / 2, 0], [-w / 2, 0]],
      COLORS.blue1,
      COLORS.strokeDark,
      1.2
    );
    ctx.fillStyle = COLORS.white;
    ctx.font = `700 ${Math.round(Math.max(9, h * 0.34))}px 'Roboto Mono', monospace`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText('OIL', 0, -h * 0.48);

    // Flickering flames on top of the oil drum
    const fl = h * (0.42 + 0.14 * Math.sin(elapsed * 20));
    drawPolygon(
      ctx,
      [[-w * 0.40, -h], [-w * 0.16, -h - fl * 0.85], [0, -h - fl * 0.45], [w * 0.16, -h - fl], [w * 0.40, -h]],
      COLORS.brightRed,
      COLORS.playerYellow,
      1.0
    );
    drawPolygon(
      ctx,
      [[-w * 0.22, -h], [0, -h - fl * 0.65], [w * 0.22, -h]],
      COLORS.playerYellow,
      null,
      0
    );
    ctx.restore();
  }

  function drawDonkeyKongScene(ctx, width, height, state, alpha = 1) {
    ctx.save();
    if (alpha < 1) ctx.globalAlpha = Math.max(0, alpha);

    // Background (#134F5C)
    ctx.fillStyle = COLORS.bgMain;
    ctx.fillRect(0, 0, width, height);

    // Decorative top support ladders flanking Pauline's summit
    for (const sx of [0.36, 0.39]) {
      const cx = sx * width;
      const topY = 0;
      const botY = getGirderY(4, sx) * height;
      const lw = width * 0.022;
      ctx.fillStyle = LADDER_COLOR;
      ctx.fillRect(cx - lw * 0.5, topY, 2.5, botY - topY);
      ctx.fillRect(cx + lw * 0.5 - 2.5, topY, 2.5, botY - topY);
      for (let ry = 10; ry < botY - 4; ry += 16) {
        ctx.fillRect(cx - lw * 0.5, ry, lw, 2.5);
      }
    }

    // 1. Draw all 6 sloped mint-green truss girders (#D9EAD3)
    for (let i = 0; i < GIRDERS.length; i++) {
      drawGirder(ctx, GIRDERS[i], width, height);
    }

    // 2. Draw all bright green ladders (#00FF00)
    for (let i = 0; i < LADDERS.length; i++) {
      drawLadder(ctx, LADDERS[i], width, height);
    }

    // 3. Spare stack of barrels beside Donkey Kong
    const kongY = getGirderY(KONG_POS.level, KONG_POS.x) * height;
    const barrelR = Math.min(width, height) * 0.024;
    for (let row = 0; row < 2; row++) {
      for (let col = 0; col < 2; col++) {
        drawBarrel(
          ctx,
          (0.068 + col * 0.032) * width,
          kongY - barrelR * (0.85 + row * 1.55),
          barrelR * 0.92,
          0,
          true
        );
      }
    }

    // 4. Bottom-left flaming OIL drum
    drawOilDrum(ctx, OIL_DRUM_X * width, getGirderY(0, OIL_DRUM_X) * height, width * 0.044, height * 0.062, state.elapsed);

    // 5. Collectible Hammers
    for (let i = 0; i < state.hammers.length; i++) {
      const hm = state.hammers[i];
      if (hm.taken) continue;
      const hx = hm.x * width;
      const hy = (getGirderY(hm.level, hm.x) - 0.088) * height + Math.sin(state.elapsed * 5 + i) * 3;
      const hs = height * 0.036;
      drawPolygon(
        ctx,
        [[hx - hs * 0.14, hy - hs * 0.1], [hx + hs * 0.14, hy - hs * 0.1], [hx + hs * 0.14, hy + hs * 0.65], [hx - hs * 0.14, hy + hs * 0.65]],
        CAP_BROWN,
        COLORS.strokeDark,
        0.9
      );
      drawPolygon(
        ctx,
        [[hx - hs * 0.55, hy - hs * 0.45], [hx + hs * 0.55, hy - hs * 0.45], [hx + hs * 0.55, hy + hs * 0.05], [hx - hs * 0.55, hy + hs * 0.05]],
        COLORS.playerYellow,
        COLORS.strokeDark,
        1.0
      );
    }

    // 6. Donkey Kong & Pauline
    drawDonkeyKong(ctx, KONG_POS.x * width, kongY, height * 0.135, state.kong.animPhase, state.kong.throwing);
    drawPauline(
      ctx,
      PAULINE_POS.x * width,
      getGirderY(PAULINE_POS.level, PAULINE_POS.x) * height,
      height * 0.082,
      state.elapsed,
      state.rescued
    );

    // 7. Rolling & tumbling barrels
    for (let i = 0; i < state.barrels.length; i++) {
      const b = state.barrels[i];
      drawBarrel(ctx, b.x * width, b.y * height - barrelR, barrelR, b.rot, b.mode === 'ladder');
    }

    // 8. Jumpman / Mario player
    const p = state.player;
    drawJumpman(
      ctx,
      p.x * width,
      p.y * height,
      height * 0.084,
      p.facing,
      p.walkPhase,
      p.climbing,
      p.onGround,
      p.hammerTimer,
      state.elapsed,
      p.invulnTimer
    );

    // 9. Smash/spark particles
    for (let i = 0; i < state.particles.length; i++) {
      const pt = state.particles[i];
      const frac = Math.max(0, pt.life / pt.maxLife);
      ctx.save();
      ctx.globalAlpha = (alpha < 1 ? alpha : 1) * frac;
      ctx.fillStyle = pt.color;
      const r = height * 0.011 * frac;
      ctx.fillRect(pt.x * width - r, pt.y * height - r, r * 2, r * 2);
      ctx.restore();
    }

    ctx.restore();
  }

  window.ArcadeMashup.slides.donkeyKong = {
    id: 'donkey-kong',
    title: 'Donkey Kong',
    duration: DEFAULT_SLIDE_DURATION_SEC,
    transitionDuration: DEFAULT_TRANSITION_DURATION_SEC,
    stateVarName: 'donkeyKongState',
    GIRDERS,
    LADDERS,
    PAULINE_POS,
    getGirderY,
    createInitialDonkeyKongState,
    drawDonkeyKongScene,

    mount(mainEl) {
      const surface = createHiDPICanvas(mainEl);
      const state = createInitialDonkeyKongState();
      window.donkeyKongState = state;

      function spawnBurst(x, y, color, count) {
        for (let i = 0; i < count; i++) {
          const a = Math.random() * Math.PI * 2;
          const spd = 0.08 + Math.random() * 0.22;
          state.particles.push({
            x,
            y,
            vx: Math.cos(a) * spd,
            vy: Math.sin(a) * spd,
            life: 0.26 + Math.random() * 0.22,
            maxLife: 0.48,
            color
          });
        }
      }

      function respawnPlayer() {
        const p = state.player;
        spawnBurst(p.x, p.y - 0.04, COLORS.playerLime, 12);
        sound.beep(150, 0.20, 'sawtooth', 0.06);
        p.x = 0.16;
        p.level = 0;
        p.y = getGirderY(0, p.x);
        p.vy = 0;
        p.facing = 1;
        p.onGround = true;
        p.climbing = false;
        p.ladderIdx = -1;
        p.hammerTimer = 0;
        p.invulnTimer = 1.6;
        // Clear any barrels right on top of the spawn spot
        state.barrels = state.barrels.filter((b) => b.level !== 0 || Math.abs(b.x - p.x) > 0.16);
      }

      function update(dt) {
        state.elapsed += dt;
        const p = state.player;
        p.invulnTimer = Math.max(0, p.invulnTimer - dt);
        p.hammerTimer = Math.max(0, p.hammerTimer - dt);

        // Update particles
        for (let i = state.particles.length - 1; i >= 0; i--) {
          const pt = state.particles[i];
          pt.x += pt.vx * dt;
          pt.y += pt.vy * dt;
          pt.life -= dt;
          if (pt.life <= 0) state.particles.splice(i, 1);
        }

        if (state.rescued) {
          state.finishDelay = Math.max(0, state.finishDelay - dt);
          return;
        }

        const leftDown = !!(keys.ArrowLeft || codeDown.KeyA);
        const rightDown = !!(keys.ArrowRight || codeDown.KeyD);
        const upDown = !!(keys.ArrowUp || codeDown.KeyW);
        const downDown = !!(keys.ArrowDown || codeDown.KeyS);
        const jumpJust = !!(justPressed.Space || codeJustPressed.Space);

        // 1. Player Movement (slow classic pace; broken ladders are climbable partway up to the gap!)
        const walkSpeed = 0.16;
        const climbSpeed = 0.135;

        if (p.climbing) {
          const lad = LADDERS[p.ladderIdx];
          const topY = getGirderY(lad.topLvl, lad.x);
          const botY = getGirderY(lad.botLvl, lad.x);
          const span = botY - topY;
          p.x = lad.x;

          // Broken ladders stop climbing at the middle missing gap!
          const brokenBotLimitY = botY - span * 0.34;
          const brokenTopLimitY = topY + span * 0.34;

          if (upDown) {
            if (lad.broken && p.ladderStub === 'bottom') {
              p.y = Math.max(brokenBotLimitY, p.y - climbSpeed * dt);
              if (p.y > brokenBotLimitY + 0.001) p.walkPhase += dt * 10;
            } else {
              p.y -= climbSpeed * dt;
              p.walkPhase += dt * 10;
              if (p.y <= topY) {
                p.y = topY;
                p.level = lad.topLvl;
                p.climbing = false;
                p.ladderIdx = -1;
                p.ladderStub = null;
                p.onGround = true;
              }
            }
          } else if (downDown) {
            if (lad.broken && p.ladderStub === 'top') {
              p.y = Math.min(brokenTopLimitY, p.y + climbSpeed * dt);
              if (p.y < brokenTopLimitY - 0.001) p.walkPhase += dt * 10;
            } else {
              p.y += climbSpeed * dt;
              p.walkPhase += dt * 10;
              if (p.y >= botY) {
                p.y = botY;
                p.level = lad.botLvl;
                p.climbing = false;
                p.ladderIdx = -1;
                p.ladderStub = null;
                p.onGround = true;
              }
            }
          } else if ((leftDown || rightDown) && (Math.abs(p.y - topY) < 0.032 || Math.abs(p.y - botY) < 0.032)) {
            p.level = Math.abs(p.y - topY) < Math.abs(p.y - botY) ? lad.topLvl : lad.botLvl;
            p.y = getGirderY(p.level, p.x);
            p.climbing = false;
            p.ladderIdx = -1;
            p.ladderStub = null;
            p.onGround = true;
          }
        } else {
          // Check grabbing a ladder Up or Down (broken ladders can be climbed partway up from bottom or partway down from top!)
          let grabbedLadder = false;
          if (p.onGround && p.hammerTimer <= 0 && (upDown || downDown)) {
            for (let li = 0; li < LADDERS.length; li++) {
              const lad = LADDERS[li];
              if (Math.abs(p.x - lad.x) > 0.036) continue;
              if (upDown && lad.botLvl === p.level) {
                p.climbing = true;
                p.ladderIdx = li;
                p.ladderStub = lad.broken ? 'bottom' : 'full';
                p.x = lad.x;
                p.y -= climbSpeed * dt;
                grabbedLadder = true;
                break;
              }
              if (downDown && lad.topLvl === p.level) {
                p.climbing = true;
                p.ladderIdx = li;
                p.ladderStub = lad.broken ? 'top' : 'full';
                p.x = lad.x;
                p.y += climbSpeed * dt;
                grabbedLadder = true;
                break;
              }
            }
          }

          if (!grabbedLadder) {
            // Horizontal movement
            const moveDir = (rightDown ? 1 : 0) - (leftDown ? 1 : 0);
            if (moveDir !== 0) {
              p.facing = moveDir;
              p.x = Math.max(0.05, Math.min(0.92, p.x + moveDir * walkSpeed * dt));
              if (p.onGround) p.walkPhase += dt * 11;
            }

            // Jump on Spacebar (slow hang-time arc clearing barrels cleanly; cannot jump while swinging hammer!)
            if (jumpJust && p.onGround && p.hammerTimer <= 0) {
              p.vy = -0.46;
              p.onGround = false;
              sound.beep(480, 0.08, 'square', 0.045);
            }

            const curG = GIRDERS[p.level];
            if (p.onGround) {
              // Stay on current girder if within horizontal bounds, otherwise fall to level below
              if (p.x >= curG.x0 - 0.01 && p.x <= curG.x1 + 0.01) {
                p.y = getGirderY(p.level, p.x);
              } else if (p.level > 0) {
                p.onGround = false;
                p.vy = 0;
              } else {
                p.x = Math.max(curG.x0, Math.min(curG.x1, p.x));
                p.y = getGirderY(0, p.x);
              }
            } else {
              // Airborne arc with relaxed gravity
              const prevY = p.y;
              p.vy += 1.25 * dt;
              p.y += p.vy * dt;

              // Land on the highest girder crossed while descending
              if (p.vy >= 0) {
                for (let gIdx = GIRDERS.length - 1; gIdx >= 0; gIdx--) {
                  const g = GIRDERS[gIdx];
                  if (p.x < g.x0 - 0.015 || p.x > g.x1 + 0.015) continue;
                  const gy = getGirderY(gIdx, p.x);
                  if (prevY <= gy + 0.025 && p.y >= gy) {
                    p.y = gy;
                    p.vy = 0;
                    p.level = gIdx;
                    p.onGround = true;
                    break;
                  }
                }
              }
              // Safety floor clamp
              if (p.y > 0.96) {
                p.level = 0;
                p.x = Math.max(GIRDERS[0].x0, Math.min(GIRDERS[0].x1, p.x));
                p.y = getGirderY(0, p.x);
                p.vy = 0;
                p.onGround = true;
              }
            }
          }
        }

        // 2. Hammer pickup check
        for (let i = 0; i < state.hammers.length; i++) {
          const hm = state.hammers[i];
          if (hm.taken) continue;
          const hy = getGirderY(hm.level, hm.x) - 0.075;
          if (Math.hypot(p.x - hm.x, (p.y - 0.05) - hy) < 0.065) {
            hm.taken = true;
            p.hammerTimer = 5.5;
            spawnBurst(hm.x, hy, COLORS.playerYellow, 10);
            sound.beep(660, 0.08, 'square', 0.06);
            sound.beep(880, 0.12, 'square', 0.06);
          }
        }

        // 3. Victory check: reach Pauline on Level 5!
        if (p.level === PAULINE_POS.level && Math.abs(p.x - PAULINE_POS.x) < 0.11) {
          state.rescued = true;
          state.barrels = [];
          sound.beep(587, 0.09, 'square', 0.065);
          sound.beep(784, 0.09, 'square', 0.065);
          sound.beep(1046, 0.18, 'square', 0.07);
          return;
        }

        // 4. Donkey Kong barrel throwing timer (relaxed slow pace)
        state.kong.animPhase += dt * 0.75;
        state.kong.throwing = Math.max(0, state.kong.throwing - dt);
        state.kong.throwTimer -= dt;
        if (state.kong.throwTimer <= 0 && state.barrels.length < 6) {
          state.kong.throwing = 0.55;
          state.kong.throwTimer = 3.4 + Math.random() * 1.1;
          const bx = KONG_POS.x + 0.07;
          state.barrels.push({
            id: state.nextBarrelId++,
            x: bx,
            y: getGirderY(4, bx),
            level: 4,
            vx: 0.145,
            vy: 0,
            mode: 'roll',
            rot: 0,
            checkedLadders: new Set()
          });
          sound.beep(190, 0.07, 'triangle', 0.045);
        }

        // 5. Update Rolling & Tumbling Barrels (slow pace)
        for (let i = state.barrels.length - 1; i >= 0; i--) {
          const b = state.barrels[i];
          if (b.mode === 'roll') {
            const g = GIRDERS[b.level];
            b.vx = g.rollDir * 0.145;
            b.x += b.vx * dt;
            b.y = getGirderY(b.level, b.x);
            b.rot += b.vx * dt * 20;

            // Chance to tumble down a ladder when passing over its top
            for (let li = 0; li < LADDERS.length; li++) {
              const lad = LADDERS[li];
              if (lad.topLvl !== b.level) continue;
              if (b.checkedLadders.has(li)) continue;
              if (Math.abs(b.x - lad.x) < 0.018) {
                b.checkedLadders.add(li);
                if (Math.random() < 0.28) {
                  b.mode = 'ladder';
                  b.x = lad.x;
                  b.targetLvl = lad.botLvl;
                  break;
                }
              }
            }

            // Drop off end of girder onto the girder below (or burn up in bottom-left OIL drum!)
            if (b.mode === 'roll') {
              if (b.level === 0 && b.x <= OIL_DRUM_X + 0.025) {
                spawnBurst(OIL_DRUM_X, getGirderY(0, OIL_DRUM_X) - 0.05, COLORS.playerYellow, 7);
                state.barrels.splice(i, 1);
                continue;
              }
              if ((b.vx > 0 && b.x > g.x1 + 0.015) || (b.vx < 0 && b.x < g.x0 - 0.015)) {
                if (b.level > 0) {
                  b.mode = 'fall';
                  b.vy = 0;
                } else {
                  state.barrels.splice(i, 1);
                  continue;
                }
              }
            }
          } else if (b.mode === 'ladder') {
            b.y += 0.18 * dt;
            const targetY = getGirderY(b.targetLvl, b.x);
            if (b.y >= targetY) {
              b.y = targetY;
              b.level = b.targetLvl;
              b.mode = 'roll';
            }
          } else if (b.mode === 'fall') {
            b.vy += 0.95 * dt;
            b.y += b.vy * dt;
            b.rot += b.vx * dt * 14;
            const belowLvl = b.level - 1;
            const gy = getGirderY(belowLvl, b.x);
            if (b.y >= gy) {
              b.y = gy;
              b.level = belowLvl;
              b.vy = 0;
              b.mode = 'roll';
            }
          }

          // Check player vs barrel collision (smash barrel with hammer, or respawn if hit!)
          const bCenterY = b.y - 0.024;
          const pCenterY = p.y - 0.042;
          const dist = Math.hypot((b.x - p.x) * 1.35, bCenterY - pCenterY);

          if (p.hammerTimer > 0 && dist < 0.095) {
            spawnBurst(b.x, bCenterY, BARREL_BAND, 12);
            spawnBurst(b.x, bCenterY, COLORS.playerYellow, 6);
            sound.beep(620, 0.09, 'square', 0.065);
            state.barrels.splice(i, 1);
            continue;
          }

          if (p.invulnTimer <= 0 && dist < 0.036) {
            respawnPlayer();
            break;
          }
        }
      }

      function render() {
        const { ctx } = surface;
        const { width, height } = surface.getSize();
        drawDonkeyKongScene(ctx, width, height, state, 1);
      }

      return {
        update,
        getProgress() {
          if (state.rescued) {
            return { progress: 1, completed: state.finishDelay <= 0 };
          }
          // Progress tracks height climbed toward Pauline on Level 5
          const heightFrac = Math.max(0, Math.min(0.99, (0.915 - state.player.y) / (0.915 - 0.128)));
          return {
            progress: heightFrac,
            completed: false
          };
        },
        render,
        unmount() {
          if (window.donkeyKongState === state) {
            window.donkeyKongState = null;
          }
          surface.destroy();
        }
      };
    }
  };
})();
