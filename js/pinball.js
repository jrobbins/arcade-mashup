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

  const TARGET_CENTER_CROSSINGS = 18;

  // Geometry constants matching Slide 6 (playfield-normalized 0..1)
  const BALL_START = { x: 0.916, y: 0.852 };
  const BALL_RADIUS_NORM = 0.0265; // fraction of canvas height

  const WALL_THICK_X = 0.048; // fraction of canvas width
  const WALL_THICK_Y = 0.084; // fraction of canvas height
  const ARCH_INNER_R_H = 0.225; // circular inner corner radius in height units

  const DIVIDER_X0 = 0.848;
  const DIVIDER_X1 = 0.878;
  const DIVIDER_TOP_Y = 0.361;

  // Lower-side green funnel walls (bevel in from side walls, then angle smoothly onto the flippers!)
  const LEFT_SHOULDER = {
    xOuter: WALL_THICK_X,
    xInner: 0.097,
    yBevelTop: 0.480,
    yBevelBot: 0.534,
    yFunnelStart: 0.680,
    funnelEnd: { x: 0.296, y: 0.850 }
  };
  const RIGHT_SHOULDER = {
    xOuter: DIVIDER_X0,
    xInner: 0.809,
    yBevelTop: 0.480,
    yBevelBot: 0.534,
    yFunnelStart: 0.680,
    funnelEnd: { x: 0.613, y: 0.850 }
  };

  // Green triangular slingshot kickers matching Slide 6 right-triangle geometry
  // Vertex order: A (top), B (outer-bottom), C (inner-bottom); active kicker edge is A -> C!
  const SLINGSHOT_DEFS = [
    {
      a: { x: 0.199, y: 0.564 },
      b: { x: 0.178, y: 0.616 },
      c: { x: 0.290, y: 0.742 }
    },
    {
      a: { x: 0.699, y: 0.564 },
      b: { x: 0.720, y: 0.616 },
      c: { x: 0.608, y: 0.742 }
    }
  ];

  const LEFT_FLIPPER_PIVOT = { x: 0.310, y: 0.858 };
  const RIGHT_FLIPPER_PIVOT = { x: 0.599, y: 0.858 };
  const FLIPPER_LEN_H = 0.207; // length in height units
  const FLIPPER_R_BASE_H = 0.022;
  const FLIPPER_R_TIP_H = 0.0105;
  const LEFT_REST_ANGLE = 0.48;
  const LEFT_ACTIVE_ANGLE = -0.52;
  const RIGHT_REST_ANGLE = Math.PI - 0.48;
  const RIGHT_ACTIVE_ANGLE = Math.PI + 0.52;

  const BUMPER_RADIUS_H = 0.075;
  const BUMPER_INNER_R_H = 0.059;
  const BUMPER_DEFS = [
    { x: 0.535, y: 0.249 },
    { x: 0.721, y: 0.279 },
    { x: 0.626, y: 0.446 }
  ];

  // Two target banks matching Slide 6 (3 mauve-pink on left, 4 salmon-red on top)
  const LEFT_TARGET_DEFS = [
    { x: 0.123, y: 0.198, w: 0.020, h: 0.100, color: '#C27BA0' },
    { x: 0.123, y: 0.316, w: 0.020, h: 0.100, color: '#C27BA0' },
    { x: 0.123, y: 0.435, w: 0.020, h: 0.100, color: '#C27BA0' }
  ];

  const TOP_TARGET_DEFS = [
    { x: 0.166, y: 0.128, w: 0.058, h: 0.032, color: '#E06666' },
    { x: 0.237, y: 0.128, w: 0.058, h: 0.032, color: '#E06666' },
    { x: 0.308, y: 0.128, w: 0.058, h: 0.032, color: '#E06666' },
    { x: 0.379, y: 0.128, w: 0.058, h: 0.032, color: '#E06666' }
  ];

  // Lower flipper guide walls (vertical post + angled inlane rail)
  const GUIDE_WALL_W = 0.028;
  const LEFT_GUIDE = {
    x0: 0.162,
    x1: 0.192,
    topY: 0.677,
    railEnd: { x: 0.296, y: 0.830 }
  };
  const RIGHT_GUIDE = {
    x0: 0.718,
    x1: 0.748,
    topY: 0.677,
    railEnd: { x: 0.613, y: 0.830 }
  };

  function clamp(v, lo, hi) {
    return Math.max(lo, Math.min(hi, v));
  }

  function createTargetGroup(defs) {
    return {
      resetTimer: 0,
      targets: defs.map((d) => ({
        x: d.x,
        y: d.y,
        w: d.w,
        h: d.h,
        color: d.color,
        hit: false,
        flash: 0
      }))
    };
  }

  function createInitialPinballState() {
    return {
      ballX: BALL_START.x,
      ballY: BALL_START.y,
      ballVx: 0,
      ballVy: 0,
      ballR: BALL_RADIUS_NORM,
      inLane: true,
      leftShootingLane: false,
      waitingForLaunch: false,
      autoLaunchTimer: 0.24,
      plungerCompress: 0,
      leftAngle: LEFT_REST_ANGLE,
      rightAngle: RIGHT_REST_ANGLE,
      leftOmega: 0,
      rightOmega: 0,
      bumpers: BUMPER_DEFS.map((b) => ({ x: b.x, y: b.y, pulse: 0 })),
      slingshots: SLINGSHOT_DEFS.map((s) => ({ a: s.a, b: s.b, c: s.c, pulse: 0 })),
      targetGroups: [
        createTargetGroup(LEFT_TARGET_DEFS),
        createTargetGroup(TOP_TARGET_DEFS)
      ],
      visitCrossings: 0,
      stallTimer: 0,
      trail: []
    };
  }

  // =========================================================================
  // Geometry & Physics Helpers (all computed in height-normalized isotropic space)
  // =========================================================================
  function getArchCentersIso(aspect) {
    const wallLeftIso = WALL_THICK_X * aspect;
    const wallRightIso = (1 - WALL_THICK_X) * aspect;
    const wallTopIso = WALL_THICK_Y;
    const innerR = ARCH_INNER_R_H;
    return {
      wallLeftIso,
      wallRightIso,
      wallTopIso,
      innerR,
      leftCx: wallLeftIso + innerR,
      rightCx: wallRightIso - innerR,
      cy: wallTopIso + innerR
    };
  }

  function closestPointOnSegment(px, py, ax, ay, bx, by) {
    const abx = bx - ax;
    const aby = by - ay;
    const lenSq = abx * abx + aby * aby;
    if (lenSq < 1e-10) {
      return { x: ax, y: ay, t: 0 };
    }
    const t = clamp(((px - ax) * abx + (py - ay) * aby) / lenSq, 0, 1);
    return { x: ax + abx * t, y: ay + aby * t, t };
  }

  function collideBallCapsule(ball, ax, ay, bx, by, capR, restitution) {
    const cp = closestPointOnSegment(ball.x, ball.y, ax, ay, bx, by);
    const dx = ball.x - cp.x;
    const dy = ball.y - cp.y;
    const dist = Math.hypot(dx, dy);
    const minDist = ball.r + capR;
    if (dist < minDist && dist > 1e-7) {
      const nx = dx / dist;
      const ny = dy / dist;
      ball.x = cp.x + nx * minDist;
      ball.y = cp.y + ny * minDist;
      const vn = ball.vx * nx + ball.vy * ny;
      if (vn < 0) {
        ball.vx -= (1 + restitution) * vn * nx;
        ball.vy -= (1 + restitution) * vn * ny;
        return Math.abs(vn);
      }
    }
    return 0;
  }

  function collideBallAABB(ball, minX, minY, maxX, maxY, restitution) {
    const cx = clamp(ball.x, minX, maxX);
    const cy = clamp(ball.y, minY, maxY);
    const dx = ball.x - cx;
    const dy = ball.y - cy;
    const distSq = dx * dx + dy * dy;
    if (distSq < ball.r * ball.r) {
      const dist = Math.sqrt(distSq);
      let nx = 0;
      let ny = -1;
      if (dist > 1e-6) {
        nx = dx / dist;
        ny = dy / dist;
        ball.x = cx + nx * ball.r;
        ball.y = cy + ny * ball.r;
      } else {
        // Ball center inside box: push out via nearest face
        const dl = Math.abs(ball.x - minX);
        const dr = Math.abs(maxX - ball.x);
        const dt = Math.abs(ball.y - minY);
        const db = Math.abs(maxY - ball.y);
        const m = Math.min(dl, dr, dt, db);
        if (m === dl) { nx = -1; ny = 0; ball.x = minX - ball.r; }
        else if (m === dr) { nx = 1; ny = 0; ball.x = maxX + ball.r; }
        else if (m === dt) { nx = 0; ny = -1; ball.y = minY - ball.r; }
        else { nx = 0; ny = 1; ball.y = maxY + ball.r; }
      }
      const vn = ball.vx * nx + ball.vy * ny;
      if (vn < 0) {
        ball.vx -= (1 + restitution) * vn * nx;
        ball.vy -= (1 + restitution) * vn * ny;
      }
      return true;
    }
    return false;
  }

  function collideBallFlipper(ball, pivX, pivY, angle, omega, len, rBase, rTip) {
    const tipX = pivX + Math.cos(angle) * len;
    const tipY = pivY + Math.sin(angle) * len;
    const cp = closestPointOnSegment(ball.x, ball.y, pivX, pivY, tipX, tipY);
    const fRad = rBase + (rTip - rBase) * cp.t;
    const dx = ball.x - cp.x;
    const dy = ball.y - cp.y;
    const dist = Math.hypot(dx, dy);
    const minDist = ball.r + fRad;
    if (dist < minDist && dist > 1e-7) {
      const nx = dx / dist;
      const ny = dy / dist;
      ball.x = cp.x + nx * (minDist + 0.0005);
      ball.y = cp.y + ny * (minDist + 0.0005);

      // Surface velocity of rotating flipper at contact point: omega x r
      const rx = cp.x - pivX;
      const ry = cp.y - pivY;
      const surfVx = -omega * ry;
      const surfVy = omega * rx;

      const relVx = ball.vx - surfVx;
      const relVy = ball.vy - surfVy;
      const relVn = relVx * nx + relVy * ny;

      if (relVn < 0) {
        const restitution = 0.56;
        ball.vx -= (1 + restitution) * relVn * nx;
        ball.vy -= (1 + restitution) * relVn * ny;

        // Extra lively upward snap when flipper swings briskly into the ball
        const surfNormalSpeed = surfVx * nx + surfVy * ny;
        if (surfNormalSpeed > 0.35) {
          const boost = Math.min(0.65, surfNormalSpeed * 0.28);
          ball.vx += nx * boost;
          ball.vy += ny * boost;
        }
        return Math.max(0.01, Math.abs(relVn) + Math.max(0, surfNormalSpeed));
      }
      return 0.01;
    }
    return 0;
  }

  // =========================================================================
  // Shared Rendering Helpers (also used by cutscene-4->pinball & pinball->pong)
  // =========================================================================
  function drawRoundedSegment(ctx, ax, ay, bx, by, thickness, fill, stroke) {
    const dx = bx - ax;
    const dy = by - ay;
    const len = Math.hypot(dx, dy);
    if (len < 1e-3) return;
    const r = thickness / 2;
    const ang = Math.atan2(dy, dx);
    ctx.save();
    ctx.beginPath();
    ctx.arc(ax, ay, r, ang + Math.PI / 2, ang + (3 * Math.PI) / 2);
    ctx.arc(bx, by, r, ang - Math.PI / 2, ang + Math.PI / 2);
    ctx.closePath();
    ctx.fillStyle = fill;
    ctx.fill();
    if (stroke) {
      ctx.strokeStyle = stroke;
      ctx.lineWidth = 1.2;
      ctx.stroke();
    }
    ctx.restore();
  }

  function drawPinballWalls(ctx, width, height) {
    const aspect = width / height;
    const arch = getArchCentersIso(aspect);
    const wallFill = COLORS.joustPad; // #B6D7A8
    const wallLeftPx = arch.wallLeftIso * height;
    const wallRightPx = arch.wallRightIso * height;
    const wallTopPx = arch.wallTopIso * height;
    const innerRPx = arch.innerR * height;
    const leftCxPx = arch.leftCx * height;
    const rightCxPx = arch.rightCx * height;
    const archCyPx = arch.cy * height;

    ctx.save();
    // Single clean unified outer green wall polygon with smooth inner rounded top arches!
    ctx.beginPath();
    // Outer rectangle perimeter (clockwise)
    ctx.moveTo(0, height + 2);
    ctx.lineTo(0, 0);
    ctx.lineTo(width, 0);
    ctx.lineTo(width, height + 2);
    // Inner boundary (counter-clockwise back to bottom-left, funneling smoothly onto the left flipper!)
    ctx.lineTo(wallRightPx, height + 2);
    ctx.lineTo(wallRightPx, archCyPx);
    ctx.arc(rightCxPx, archCyPx, innerRPx, 0, -Math.PI / 2, true);
    ctx.lineTo(leftCxPx, wallTopPx);
    ctx.arc(leftCxPx, archCyPx, innerRPx, -Math.PI / 2, Math.PI, true);
    ctx.lineTo(wallLeftPx, LEFT_SHOULDER.yBevelTop * height);
    ctx.lineTo(LEFT_SHOULDER.xInner * width, LEFT_SHOULDER.yBevelBot * height);
    ctx.lineTo(LEFT_SHOULDER.xInner * width, LEFT_SHOULDER.yFunnelStart * height);
    ctx.lineTo(LEFT_SHOULDER.funnelEnd.x * width, LEFT_SHOULDER.funnelEnd.y * height);
    ctx.lineTo(LEFT_SHOULDER.funnelEnd.x * width, height + 2);
    ctx.closePath();
    ctx.fillStyle = wallFill;
    ctx.fill();
    ctx.strokeStyle = COLORS.strokeDark;
    ctx.lineWidth = 1.2;
    ctx.stroke();

    // Shooting-lane vertical divider wall merged cleanly with right side funnel feeding onto the right flipper!
    const divCx = ((DIVIDER_X0 + DIVIDER_X1) / 2) * width;
    const divW = (DIVIDER_X1 - DIVIDER_X0) * width;
    const divR = divW / 2;
    const divTopCy = DIVIDER_TOP_Y * height + divR;
    ctx.beginPath();
    ctx.arc(divCx, divTopCy, divR, Math.PI, 0, false);
    ctx.lineTo(DIVIDER_X1 * width, height + 2);
    ctx.lineTo(RIGHT_SHOULDER.funnelEnd.x * width, height + 2);
    ctx.lineTo(RIGHT_SHOULDER.funnelEnd.x * width, RIGHT_SHOULDER.funnelEnd.y * height);
    ctx.lineTo(RIGHT_SHOULDER.xInner * width, RIGHT_SHOULDER.yFunnelStart * height);
    ctx.lineTo(RIGHT_SHOULDER.xInner * width, RIGHT_SHOULDER.yBevelBot * height);
    ctx.lineTo(DIVIDER_X0 * width, RIGHT_SHOULDER.yBevelTop * height);
    ctx.closePath();
    ctx.fillStyle = wallFill;
    ctx.fill();
    ctx.strokeStyle = COLORS.strokeDark;
    ctx.lineWidth = 1.2;
    ctx.stroke();

    ctx.restore();
  }

  function drawSlingshot(ctx, width, height, sling) {
    const ax = sling.a.x * width, ay = sling.a.y * height;
    const bx = sling.b.x * width, by = sling.b.y * height;
    const cx = sling.c.x * width, cy = sling.c.y * height;
    const pulse = sling.pulse || 0;
    const midX = (ax + bx + cx) / 3;
    const midY = (ay + by + cy) / 3;

    ctx.save();
    if (pulse > 0.01) {
      const sc = 1 + pulse * 0.10;
      ctx.translate(midX, midY);
      ctx.scale(sc, sc);
      ctx.translate(-midX, -midY);
    }

    // Green triangular slingshot body matching Slide 6 (#B6D7A8, flashes bright on kick)
    drawPolygon(
      ctx,
      [[ax, ay], [bx, by], [cx, cy]],
      pulse > 0.15 ? '#D9EAD3' : COLORS.joustPad,
      COLORS.strokeDark,
      1.4
    );

    // Bright yellow-lime rubber kicker band along the active inward hypotenuse (A -> C)
    ctx.strokeStyle = pulse > 0.2 ? COLORS.white : COLORS.playerLime;
    ctx.lineWidth = Math.max(3.5, height * 0.007);
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(ax, ay);
    ctx.lineTo(cx, cy);
    ctx.stroke();

    ctx.restore();
  }

  function drawPlunger(ctx, width, height, compress) {
    const laneCx = BALL_START.x * width;
    const springW = width * 0.048;
    const topBaseY = height * 0.916;
    const botY = height * 0.990;
    const topY = topBaseY + clamp(compress, 0, 1) * height * 0.042;
    const coils = 5;

    ctx.save();
    // Flat plunger striker bar on top of the spring
    ctx.strokeStyle = COLORS.white;
    ctx.lineWidth = Math.max(3, height * 0.007);
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';

    ctx.beginPath();
    ctx.moveTo(laneCx - springW * 0.45, topY);
    ctx.lineTo(laneCx + springW * 0.45, topY);
    for (let i = 0; i < coils; i++) {
      const f0 = i / coils;
      const f1 = (i + 0.5) / coils;
      const f2 = (i + 1) / coils;
      const y0 = topY + f0 * (botY - topY);
      const y1 = topY + f1 * (botY - topY);
      const y2 = topY + f2 * (botY - topY);
      const dir = i % 2 === 0 ? 1 : -1;
      ctx.lineTo(laneCx + dir * springW * 0.46, y0 + (y1 - y0) * 0.5);
      ctx.lineTo(laneCx - dir * springW * 0.46, y2);
    }
    ctx.stroke();
    ctx.restore();
  }

  function drawBumper(ctx, cx, cy, outerR, innerR, pulse) {
    ctx.save();
    const scale = 1 + pulse * 0.14;
    ctx.translate(cx, cy);
    ctx.scale(scale, scale);

    // Outer blue ring (#6FA8DC, brightens slightly on hit)
    ctx.beginPath();
    ctx.arc(0, 0, outerR, 0, Math.PI * 2);
    ctx.fillStyle = pulse > 0.15 ? '#A4C2F4' : '#6FA8DC';
    ctx.fill();
    ctx.strokeStyle = '#000000';
    ctx.lineWidth = Math.max(2.5, outerR * 0.075);
    ctx.stroke();

    // Inner concentric black-outlined cap
    ctx.beginPath();
    ctx.arc(0, 0, innerR, 0, Math.PI * 2);
    ctx.fillStyle = pulse > 0.25 ? '#CFE2F3' : '#6FA8DC';
    ctx.fill();
    ctx.strokeStyle = '#000000';
    ctx.lineWidth = Math.max(2.5, outerR * 0.075);
    ctx.stroke();

    ctx.restore();
  }

  function drawTargets(ctx, width, height, targetGroups) {
    for (let g = 0; g < targetGroups.length; g++) {
      const group = targetGroups[g];
      const resetting = group.resetTimer > 0;
      for (let i = 0; i < group.targets.length; i++) {
        const t = group.targets[i];
        const x = t.x * width;
        const y = t.y * height;
        const w = t.w * width;
        const h = t.h * height;

        ctx.save();
        if (resetting) {
          // Flash white/bright when all 3 have been hit and are resetting
          const blink = Math.floor(group.resetTimer * 24) % 2 === 0;
          const fill = blink ? COLORS.white : t.color;
          drawPolygon(ctx, [[x, y], [x + w, y], [x + w, y + h], [x, y + h]], fill, COLORS.strokeDark, 1.2);
        } else if (t.hit) {
          // Dropped/dimmed state showing target has been hit
          ctx.globalAlpha = 0.24;
          drawPolygon(ctx, [[x, y], [x + w, y], [x + w, y + h], [x, y + h]], t.color, COLORS.white, 1.2);
        } else {
          const fill = t.flash > 0 ? COLORS.white : t.color;
          drawPolygon(ctx, [[x, y], [x + w, y], [x + w, y + h], [x, y + h]], fill, COLORS.strokeDark, 1.2);
        }
        ctx.restore();
      }
    }
  }

  function drawFlipper(ctx, px, py, angle, lenPx, rBasePx, rTipPx, fillColor, dotColor = '#FFA726', dotAlpha = 1) {
    ctx.save();
    ctx.translate(px, py);
    ctx.rotate(angle);

    // Tapered rounded flipper polygon/capsule extending from (0, 0) to (lenPx, 0)
    ctx.beginPath();
    ctx.arc(0, 0, rBasePx, Math.PI / 2, (3 * Math.PI) / 2);
    ctx.arc(lenPx, 0, rTipPx, -Math.PI / 2, Math.PI / 2);
    ctx.closePath();
    ctx.fillStyle = fillColor;
    ctx.fill();
    ctx.strokeStyle = COLORS.strokeDark;
    ctx.lineWidth = 1.4;
    ctx.stroke();

    // Orange pivot dot
    if (dotAlpha > 0.01) {
      ctx.save();
      ctx.globalAlpha *= dotAlpha;
      ctx.beginPath();
      ctx.arc(0, 0, rBasePx * 0.62, 0, Math.PI * 2);
      ctx.fillStyle = dotColor;
      ctx.fill();
      ctx.strokeStyle = COLORS.strokeDark;
      ctx.lineWidth = 1;
      ctx.stroke();
      ctx.restore();
    }

    ctx.restore();
  }

  function drawPinballBall(ctx, bx, by, br) {
    ctx.beginPath();
    ctx.arc(bx, by, br, 0, Math.PI * 2);
    ctx.fillStyle = COLORS.white;
    ctx.fill();
    ctx.strokeStyle = COLORS.strokeDark;
    ctx.lineWidth = 1.2;
    ctx.stroke();
  }

  function drawPinballEnvironment(ctx, width, height, state, alpha = 1) {
    if (alpha <= 0.005) return;
    ctx.save();
    ctx.globalAlpha = alpha;

    drawPinballWalls(ctx, width, height);
    drawPlunger(ctx, width, height, state.plungerCompress || 0);

    // 3 blue thumper bumpers
    const outerR = BUMPER_RADIUS_H * height;
    const innerR = BUMPER_INNER_R_H * height;
    for (let i = 0; i < state.bumpers.length; i++) {
      const b = state.bumpers[i];
      drawBumper(ctx, b.x * width, b.y * height, outerR, innerR, b.pulse || 0);
    }

    // 2 triangular slingshot kickers above the left & right inlane funnels
    const slings = state.slingshots || SLINGSHOT_DEFS;
    for (let i = 0; i < slings.length; i++) {
      drawSlingshot(ctx, width, height, slings[i]);
    }

    // 2 target banks (left pink, top salmon-red)
    drawTargets(ctx, width, height, state.targetGroups);

    ctx.restore();
  }

  // =========================================================================
  // Slide 6: Pinball
  // =========================================================================
  window.ArcadeMashup.slides.pinball = {
    id: 'pinball',
    title: 'Pinball',
    duration: DEFAULT_SLIDE_DURATION_SEC,
    transition: 'slide-from-right',
    transitionDuration: DEFAULT_TRANSITION_DURATION_SEC,
    stateVarName: 'pinballState',

    // Exported constants & renderers for Cutscene 4 -> Pinball and Pinball -> Pong transitions
    BALL_START,
    BALL_RADIUS_NORM,
    LEFT_FLIPPER_PIVOT,
    RIGHT_FLIPPER_PIVOT,
    FLIPPER_LEN_H,
    FLIPPER_R_BASE_H,
    FLIPPER_R_TIP_H,
    LEFT_REST_ANGLE,
    RIGHT_REST_ANGLE,
    createInitialPinballState,
    drawPinballEnvironment,
    drawFlipper,
    drawPinballBall,

    mount(mainEl, handoff) {
      if (!window.pinballState) {
        window.pinballState = createInitialPinballState();
      }
      const state = window.pinballState;
      state.visitCrossings = 0;
      state.trail = [];

      // When arriving fresh or from Cutscene 4, place ball in shooting lane and auto-launch
      if (handoff || state.ballY > 1.0) {
        state.ballX = BALL_START.x;
        state.ballY = BALL_START.y;
        state.ballVx = 0;
        state.ballVy = 0;
        state.inLane = true;
        state.leftShootingLane = false;
        state.waitingForLaunch = false;
        state.autoLaunchTimer = 0.22;
        state.plungerCompress = 0;
        state.leftAngle = LEFT_REST_ANGLE;
        state.rightAngle = RIGHT_REST_ANGLE;
        state.leftOmega = 0;
        state.rightOmega = 0;
        state.stallTimer = 0;
      }

      const surface = createHiDPICanvas(mainEl);

      function launchBall() {
        state.waitingForLaunch = false;
        state.autoLaunchTimer = 0;
        state.inLane = true;
        state.leftShootingLane = false;
        state.plungerCompress = 0;
        // Launch briskly straight up the shooting lane with slight natural variance
        state.ballVx = (Math.random() - 0.5) * 0.03;
        state.ballVy = -(2.32 + Math.random() * 0.16);
        state.stallTimer = 0;
        sound.beep(360, 0.09, 'triangle', 0.055);
      }

      function update(dt) {
        const { width, height } = surface.getSize();
        const aspect = width / height;

        // Decay visual pulses, target reset timers, and flipper touch debounce
        state.leftFlipperHitCooldown = Math.max(0, (state.leftFlipperHitCooldown || 0) - dt);
        if (!Array.isArray(state.slingshots)) {
          state.slingshots = SLINGSHOT_DEFS.map((s) => ({ a: s.a, b: s.b, c: s.c, pulse: 0 }));
        }
        for (let i = 0; i < state.bumpers.length; i++) {
          state.bumpers[i].pulse = Math.max(0, state.bumpers[i].pulse - dt * 6);
        }
        for (let i = 0; i < state.slingshots.length; i++) {
          state.slingshots[i].pulse = Math.max(0, state.slingshots[i].pulse - dt * 6);
        }
        for (let g = 0; g < state.targetGroups.length; g++) {
          const group = state.targetGroups[g];
          for (let i = 0; i < group.targets.length; i++) {
            group.targets[i].flash = Math.max(0, group.targets[i].flash - dt * 5);
          }
          if (group.resetTimer > 0) {
            group.resetTimer -= dt;
            if (group.resetTimer <= 0) {
              group.resetTimer = 0;
              for (let i = 0; i < group.targets.length; i++) {
                group.targets[i].hit = false;
                group.targets[i].flash = 0.35;
              }
            }
          }
        }

        // Flipper controls: Left Arrow / A for left flipper, Right Arrow / D for right flipper
        const leftPressed = !!(keys.ArrowLeft || codeDown.KeyA);
        const rightPressed = !!(keys.ArrowRight || codeDown.KeyD);

        const prevLeftAngle = state.leftAngle;
        const prevRightAngle = state.rightAngle;
        const leftTarget = leftPressed ? LEFT_ACTIVE_ANGLE : LEFT_REST_ANGLE;
        const rightTarget = rightPressed ? RIGHT_ACTIVE_ANGLE : RIGHT_REST_ANGLE;

        const snapUpSpeed = 19.0;
        const returnSpeed = 11.5;

        const leftDiff = leftTarget - state.leftAngle;
        const leftStep = (leftPressed ? snapUpSpeed : returnSpeed) * dt;
        if (Math.abs(leftDiff) <= leftStep) {
          state.leftAngle = leftTarget;
        } else {
          state.leftAngle += Math.sign(leftDiff) * leftStep;
        }

        const rightDiff = rightTarget - state.rightAngle;
        const rightStep = (rightPressed ? snapUpSpeed : returnSpeed) * dt;
        if (Math.abs(rightDiff) <= rightStep) {
          state.rightAngle = rightTarget;
        } else {
          state.rightAngle += Math.sign(rightDiff) * rightStep;
        }

        state.leftOmega = dt > 1e-5 ? (state.leftAngle - prevLeftAngle) / dt : 0;
        state.rightOmega = dt > 1e-5 ? (state.rightAngle - prevRightAngle) / dt : 0;

        // Play subtle click when flipper starts snapping upward
        if (justPressed.ArrowLeft || justPressed.KeyA || justPressed.ArrowRight || justPressed.KeyD) {
          sound.beep(260, 0.03, 'square', 0.03);
        }

        // Handle auto-launch on start and after ball drain
        if (state.autoLaunchTimer > 0) {
          state.ballX = BALL_START.x;
          state.ballY = BALL_START.y;
          state.ballVx = 0;
          state.ballVy = 0;
          state.autoLaunchTimer -= dt;
          state.plungerCompress = clamp(1 - state.autoLaunchTimer / 0.30, 0, 1);
          if (state.autoLaunchTimer <= 0) {
            launchBall();
          }
          return;
        }

        // Fallback safety if waitingForLaunch is ever set
        if (state.waitingForLaunch) {
          state.waitingForLaunch = false;
          state.autoLaunchTimer = 0.30;
          return;
        }

        // Decay plunger compression back to rest
        state.plungerCompress = Math.max(0, state.plungerCompress - dt * 6);

        // Sub-stepped isotropic 2D pinball physics (height = 1.0, width = aspect)
        const SUBSTEPS = 8;
        const subDt = dt / SUBSTEPS;
        const GRAVITY = 1.48;
        const MAX_SPEED = 2.65;
        const arch = getArchCentersIso(aspect);

        const ball = {
          x: state.ballX * aspect,
          y: state.ballY,
          vx: state.ballVx * aspect,
          vy: state.ballVy,
          r: state.ballR
        };

        const divCxIso = ((DIVIDER_X0 + DIVIDER_X1) / 2) * aspect;
        const divHalfW = ((DIVIDER_X1 - DIVIDER_X0) / 2) * aspect;
        const guideHalfW = (GUIDE_WALL_W / 2) * aspect;
        const lgCxIso = ((LEFT_GUIDE.x0 + LEFT_GUIDE.x1) / 2) * aspect;
        const rgCxIso = ((RIGHT_GUIDE.x0 + RIGHT_GUIDE.x1) / 2) * aspect;
        const leftPivX = LEFT_FLIPPER_PIVOT.x * aspect;
        const leftPivY = LEFT_FLIPPER_PIVOT.y;
        const rightPivX = RIGHT_FLIPPER_PIVOT.x * aspect;
        const rightPivY = RIGHT_FLIPPER_PIVOT.y;

        let wallHitSound = false;
        let flipperHitSound = false;

        for (let step = 0; step < SUBSTEPS; step++) {
          const prevXNorm = ball.x / aspect;

          // Gravity + tiny air drag
          ball.vy += GRAVITY * subDt;
          ball.vx *= 1 - 0.025 * subDt;
          ball.vy *= 1 - 0.025 * subDt;

          // Speed cap
          const spd = Math.hypot(ball.vx, ball.vy);
          if (spd > MAX_SPEED) {
            const scale = MAX_SPEED / spd;
            ball.vx *= scale;
            ball.vy *= scale;
          }

          ball.x += ball.vx * subDt;
          ball.y += ball.vy * subDt;

          // Interpolate flipper angle smoothly across sub-steps for crisp hits
          const subFrac = (step + 1) / SUBSTEPS;
          const subLeftAngle = prevLeftAngle + (state.leftAngle - prevLeftAngle) * subFrac;
          const subRightAngle = prevRightAngle + (state.rightAngle - prevRightAngle) * subFrac;

          // 1. Outer green walls & smooth top corner arches
          // Top-left arch
          if (ball.x < arch.leftCx && ball.y < arch.cy) {
            const dx = ball.x - arch.leftCx;
            const dy = ball.y - arch.cy;
            const dist = Math.hypot(dx, dy);
            const maxR = arch.innerR - ball.r;
            if (dist > maxR && dist > 1e-6) {
              const nx = -dx / dist; // inward normal
              const ny = -dy / dist;
              ball.x = arch.leftCx - nx * maxR;
              ball.y = arch.cy - ny * maxR;
              const vn = ball.vx * nx + ball.vy * ny;
              if (vn < 0) {
                ball.vx -= 1.65 * vn * nx;
                ball.vy -= 1.65 * vn * ny;
                if (Math.abs(vn) > 0.35) wallHitSound = true;
              }
            }
          }
          // Top-right arch
          else if (ball.x > arch.rightCx && ball.y < arch.cy) {
            const dx = ball.x - arch.rightCx;
            const dy = ball.y - arch.cy;
            const dist = Math.hypot(dx, dy);
            const maxR = arch.innerR - ball.r;
            if (dist > maxR && dist > 1e-6) {
              const nx = -dx / dist;
              const ny = -dy / dist;
              ball.x = arch.rightCx - nx * maxR;
              ball.y = arch.cy - ny * maxR;
              const vn = ball.vx * nx + ball.vy * ny;
              if (vn < 0) {
                // Smooth low-loss deflection on top-right curve so launched ball whips into playfield!
                const bounce = state.inLane ? 1.08 : 1.65;
                ball.vx -= bounce * vn * nx;
                ball.vy -= bounce * vn * ny;
                if (!state.inLane && Math.abs(vn) > 0.35) wallHitSound = true;
              }
            }
          }

          // Straight top, left, and right walls
          if (ball.y - ball.r < arch.wallTopIso) {
            ball.y = arch.wallTopIso + ball.r;
            if (ball.vy < 0) {
              ball.vy = -ball.vy * 0.72;
              if (Math.abs(ball.vy) > 0.25) wallHitSound = true;
            }
          }
          if (ball.x - ball.r < arch.wallLeftIso) {
            ball.x = arch.wallLeftIso + ball.r;
            if (ball.vx < 0) {
              ball.vx = -ball.vx * 0.75;
              if (Math.abs(ball.vx) > 0.25) wallHitSound = true;
            }
          }
          if (ball.x + ball.r > arch.wallRightIso) {
            ball.x = arch.wallRightIso - ball.r;
            if (ball.vx > 0) {
              ball.vx = -ball.vx * 0.75;
              if (Math.abs(ball.vx) > 0.25) wallHitSound = true;
            }
          }

          // 2. Shooting-lane divider wall & one-way exit gate
          const divHit = collideBallCapsule(
            ball,
            divCxIso,
            DIVIDER_TOP_Y + divHalfW,
            divCxIso,
            1.15,
            divHalfW,
            0.72
          );
          if (divHit > 0.35) wallHitSound = true;

          // 2b. Left & right lower green funnel walls (upper bevel -> vertical side -> angled inlane ramp directly onto flippers!)
          const lsBevelHit = collideBallCapsule(
            ball,
            LEFT_SHOULDER.xOuter * aspect,
            LEFT_SHOULDER.yBevelTop,
            LEFT_SHOULDER.xInner * aspect,
            LEFT_SHOULDER.yBevelBot,
            0.002,
            0.78
          );
          if (
            ball.y >= LEFT_SHOULDER.yBevelBot &&
            ball.y <= LEFT_SHOULDER.yFunnelStart &&
            ball.x - ball.r < LEFT_SHOULDER.xInner * aspect
          ) {
            ball.x = LEFT_SHOULDER.xInner * aspect + ball.r;
            if (ball.vx < 0) {
              ball.vx = -ball.vx * 0.72;
              if (Math.abs(ball.vx) > 0.25) wallHitSound = true;
            }
          }
          const lsFunnelHit = collideBallCapsule(
            ball,
            LEFT_SHOULDER.xInner * aspect,
            LEFT_SHOULDER.yFunnelStart,
            LEFT_SHOULDER.funnelEnd.x * aspect,
            LEFT_SHOULDER.funnelEnd.y,
            0.004,
            0.48
          );
          // Solid lower-left wall below left flipper pivot so ball never sneaks behind funnel
          if (ball.y > LEFT_SHOULDER.funnelEnd.y && ball.x - ball.r < LEFT_SHOULDER.funnelEnd.x * aspect) {
            ball.x = LEFT_SHOULDER.funnelEnd.x * aspect + ball.r;
            if (ball.vx < 0) ball.vx = -ball.vx * 0.65;
          }

          const rsBevelHit = collideBallCapsule(
            ball,
            RIGHT_SHOULDER.xOuter * aspect,
            RIGHT_SHOULDER.yBevelTop,
            RIGHT_SHOULDER.xInner * aspect,
            RIGHT_SHOULDER.yBevelBot,
            0.002,
            0.78
          );
          if (
            state.leftShootingLane &&
            ball.y >= RIGHT_SHOULDER.yBevelBot &&
            ball.y <= RIGHT_SHOULDER.yFunnelStart &&
            ball.x + ball.r > RIGHT_SHOULDER.xInner * aspect
          ) {
            ball.x = RIGHT_SHOULDER.xInner * aspect - ball.r;
            if (ball.vx > 0) {
              ball.vx = -ball.vx * 0.72;
              if (Math.abs(ball.vx) > 0.25) wallHitSound = true;
            }
          }
          const rsFunnelHit = state.leftShootingLane
            ? collideBallCapsule(
                ball,
                RIGHT_SHOULDER.xInner * aspect,
                RIGHT_SHOULDER.yFunnelStart,
                RIGHT_SHOULDER.funnelEnd.x * aspect,
                RIGHT_SHOULDER.funnelEnd.y,
                0.004,
                0.48
              )
            : 0;
          if (
            state.leftShootingLane &&
            ball.y > RIGHT_SHOULDER.funnelEnd.y &&
            ball.x + ball.r > RIGHT_SHOULDER.funnelEnd.x * aspect
          ) {
            ball.x = RIGHT_SHOULDER.funnelEnd.x * aspect - ball.r;
            if (ball.vx > 0) ball.vx = -ball.vx * 0.65;
          }
          if (Math.max(lsBevelHit, rsBevelHit, lsFunnelHit, rsFunnelHit) > 0.35) wallHitSound = true;

          // Track once ball exits shooting lane so one-way gate keeps it in active play
          if (ball.x + ball.r < DIVIDER_X0 * aspect) {
            state.leftShootingLane = true;
            state.inLane = false;
          }
          if (state.leftShootingLane && ball.y < DIVIDER_TOP_Y + divHalfW && ball.x + ball.r > DIVIDER_X0 * aspect) {
            ball.x = DIVIDER_X0 * aspect - ball.r;
            if (ball.vx > 0) {
              ball.vx = -Math.abs(ball.vx) * 0.78;
              wallHitSound = true;
            }
          }

          // Plunger floor inside shooting lane (only when ball hasn't exited lane yet)
          if (!state.leftShootingLane && ball.y + ball.r > 0.916) {
            ball.y = 0.916 - ball.r;
            if (ball.vy > 0) {
              // If ball somehow fell back onto plunger before leaving lane, auto-relaunch!
              ball.vy = -2.30;
            }
          }

          // 3. Triangular slingshot kickers above the left & right inlanes
          for (let si = 0; si < state.slingshots.length; si++) {
            const sl = state.slingshots[si];
            const ax = sl.a.x * aspect, ay = sl.a.y;
            const bx = sl.b.x * aspect, by = sl.b.y;
            const cx = sl.c.x * aspect, cy = sl.c.y;

            // Active kicker hypotenuse A -> C: kicks ball energetically across & upward!
            const cp = closestPointOnSegment(ball.x, ball.y, ax, ay, cx, cy);
            const dx = ball.x - cp.x;
            const dy = ball.y - cp.y;
            const dist = Math.hypot(dx, dy);
            const minDist = ball.r + 0.005;
            if (dist < minDist && dist > 1e-6) {
              const nx = dx / dist;
              const ny = dy / dist;
              ball.x = cp.x + nx * (minDist + 0.001);
              ball.y = cp.y + ny * (minDist + 0.001);
              const vn = ball.vx * nx + ball.vy * ny;
              if (vn < 0) {
                ball.vx -= 1.85 * vn * nx;
                ball.vy -= 1.85 * vn * ny;
              }
              // Only fire the active slingshot kicker when hit from the inward-facing playfield side
              const outwardSign = (si === 0 ? nx > 0.15 : nx < -0.15);
              if (outwardSign) {
                const kickSpd = clamp(Math.max(Math.hypot(ball.vx, ball.vy) * 1.15, 1.55), 1.48, 2.05);
                const dirX = ball.vx * 0.35 + nx * kickSpd * 0.65;
                const dirY = ball.vy * 0.35 + (ny - 0.18) * kickSpd * 0.65;
                const mag = Math.hypot(dirX, dirY) || 1;
                ball.vx = (dirX / mag) * kickSpd;
                ball.vy = (dirY / mag) * kickSpd;
                sl.pulse = 1.0;
                sound.beep(330 + si * 50, 0.06, 'square', 0.055);
                sound.beep(540 + si * 50, 0.05, 'triangle', 0.045);
              }
            }

            // Passive back & bottom edges (A -> B and B -> C) guide ball smoothly down the inlane
            const bHit1 = collideBallCapsule(ball, ax, ay, bx, by, 0.004, 0.62);
            const bHit2 = collideBallCapsule(ball, bx, by, cx, cy, 0.004, 0.55);
            if (Math.max(bHit1, bHit2) > 0.35) wallHitSound = true;
          }

          // 4. Three blue thumper bumpers (energetic radial kick!)
          for (let i = 0; i < state.bumpers.length; i++) {
            const b = state.bumpers[i];
            const bx = b.x * aspect;
            const by = b.y;
            const dx = ball.x - bx;
            const dy = ball.y - by;
            const dist = Math.hypot(dx, dy);
            const minDist = BUMPER_RADIUS_H + ball.r;
            if (dist < minDist && dist > 1e-6) {
              const nx = dx / dist;
              const ny = dy / dist;
              ball.x = bx + nx * (minDist + 0.001);
              ball.y = by + ny * (minDist + 0.001);

              const vn = ball.vx * nx + ball.vy * ny;
              if (vn < 0) {
                ball.vx -= 2 * vn * nx;
                ball.vy -= 2 * vn * ny;
              }
              // Energetic thumper bumper kick
              const curSpd = Math.hypot(ball.vx, ball.vy);
              const kickSpd = clamp(Math.max(curSpd * 1.18, 1.52), 1.45, 2.25);
              // Blend slightly toward outward radial normal so hits feel punchy
              const dirX = ball.vx * 0.45 + nx * kickSpd * 0.55;
              const dirY = ball.vy * 0.45 + ny * kickSpd * 0.55;
              const dirMag = Math.hypot(dirX, dirY) || 1;
              ball.vx = (dirX / dirMag) * kickSpd;
              ball.vy = (dirY / dirMag) * kickSpd;

              b.pulse = 1.0;
              sound.beep(580 + i * 110, 0.065, 'triangle', 0.06);
            }
          }

          // 5. Target banks (bounce + mark hit; reset group when all 3 hit!)
          for (let g = 0; g < state.targetGroups.length; g++) {
            const group = state.targetGroups[g];
            if (group.resetTimer > 0) continue;
            for (let i = 0; i < group.targets.length; i++) {
              const t = group.targets[i];
              if (t.hit) continue;
              const hit = collideBallAABB(
                ball,
                t.x * aspect,
                t.y,
                (t.x + t.w) * aspect,
                t.y + t.h,
                0.82
              );
              if (hit) {
                t.hit = true;
                t.flash = 1.0;
                const allHit = group.targets.every((item) => item.hit);
                if (allHit) {
                  group.resetTimer = 0.45;
                  sound.beep(784, 0.08, 'square', 0.055);
                  sound.beep(1046, 0.11, 'triangle', 0.055);
                } else {
                  sound.beep(660 + i * 75, 0.055, 'square', 0.045);
                }
              }
            }
          }

          // 6. Player yellow flippers (left & right)
          const lfHit = collideBallFlipper(
            ball,
            leftPivX,
            leftPivY,
            subLeftAngle,
            state.leftOmega,
            FLIPPER_LEN_H,
            FLIPPER_R_BASE_H,
            FLIPPER_R_TIP_H
          );
          const rfHit = collideBallFlipper(
            ball,
            rightPivX,
            rightPivY,
            subRightAngle,
            state.rightOmega,
            FLIPPER_LEN_H,
            FLIPPER_R_BASE_H,
            FLIPPER_R_TIP_H
          );
          if (lfHit > 0.25 || rfHit > 0.25) flipperHitSound = true;

          // 7. Track crossings of horizontal center of the board (x = 0.5) for completion condition!
          const newXNorm = ball.x / aspect;
          if (!state.inLane && ((prevXNorm < 0.5 && newXNorm >= 0.5) || (prevXNorm > 0.5 && newXNorm <= 0.5))) {
            state.visitCrossings = (state.visitCrossings || 0) + 1;
          }
        }

        if (wallHitSound) {
          sound.beep(220, 0.035, 'sine', 0.03);
        }
        if (flipperHitSound) {
          sound.beep(420, 0.05, 'square', 0.045);
        }

        // Write isotropic physics back to normalized playfield state
        state.ballX = ball.x / aspect;
        state.ballY = ball.y;
        state.ballVx = ball.vx / aspect;
        state.ballVy = ball.vy;

        // Motion trail
        state.trail.push({ x: state.ballX, y: state.ballY });
        if (state.trail.length > 7) state.trail.shift();

        // Anti-stall nudge if ball ever balances dead-still on top of a bumper or rail
        const speedIso = Math.hypot(ball.vx, ball.vy);
        if (speedIso < 0.10) {
          state.stallTimer += dt;
          if (state.stallTimer > 0.55) {
            state.ballVx += (state.ballX < 0.5 ? 0.32 : -0.32);
            state.ballVy -= 0.45;
            state.stallTimer = 0;
          }
        } else {
          state.stallTimer = 0;
        }

        // Check ball drain past bottom edge -> respawn in shooting lane & automatically launch!
        if (state.ballY - state.ballR > 1.03) {
          sound.beep(170, 0.16, 'sawtooth', 0.05);
          state.ballX = BALL_START.x;
          state.ballY = BALL_START.y;
          state.ballVx = 0;
          state.ballVy = 0;
          state.inLane = true;
          state.leftShootingLane = false;
          state.waitingForLaunch = false;
          state.autoLaunchTimer = 0.35;
          state.plungerCompress = 0;
          state.stallTimer = 0;
          state.trail = [];
        }
      }

      function render() {
        const { ctx } = surface;
        const { width, height } = surface.getSize();

        ctx.fillStyle = COLORS.bgMain;
        ctx.fillRect(0, 0, width, height);

        // Walls, plunger, bumpers, target banks
        drawPinballEnvironment(ctx, width, height, state, 1);

        // Player flippers (yellow #EEFF41 with orange pivot dots)
        const lenPx = FLIPPER_LEN_H * height;
        const rBasePx = FLIPPER_R_BASE_H * height;
        const rTipPx = FLIPPER_R_TIP_H * height;
        drawFlipper(
          ctx,
          LEFT_FLIPPER_PIVOT.x * width,
          LEFT_FLIPPER_PIVOT.y * height,
          state.leftAngle,
          lenPx,
          rBasePx,
          rTipPx,
          COLORS.playerLime
        );
        drawFlipper(
          ctx,
          RIGHT_FLIPPER_PIVOT.x * width,
          RIGHT_FLIPPER_PIVOT.y * height,
          state.rightAngle,
          lenPx,
          rBasePx,
          rTipPx,
          COLORS.playerLime
        );

        // Subtle ball motion trail
        const br = state.ballR * height;
        for (let i = 0; i < state.trail.length; i++) {
          const frac = (i + 1) / (state.trail.length + 1);
          ctx.beginPath();
          ctx.arc(state.trail[i].x * width, state.trail[i].y * height, br * (0.45 + frac * 0.42), 0, Math.PI * 2);
          ctx.fillStyle = `rgba(255, 255, 255, ${(frac * 0.14).toFixed(3)})`;
          ctx.fill();
        }

        // Pinball
        drawPinballBall(ctx, state.ballX * width, state.ballY * height, br);
      }

      return {
        update,
        getProgress() {
          const crossings = state.visitCrossings || 0;
          return {
            progress: Math.min(1, crossings / TARGET_CENTER_CROSSINGS),
            completed: crossings >= TARGET_CENTER_CROSSINGS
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
