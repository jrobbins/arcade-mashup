(() => {
  'use strict';

  const {
    COLORS,
    DEFAULT_SLIDE_DURATION_SEC,
    keys,
    codeDown,
    sound,
    createHiDPICanvas,
    drawPolygon
  } = window.ArcadeMashup;

  const TOTAL_LAPS = 3;
  const FINISH_X = 0.5813;
  const FINISH_W = 0.0155;
  const FINISH_Y0 = 0.029;
  const FINISH_Y1 = 0.232;
  const ROAD_COLOR = '#434343'; // Exact Slide 30 dark gray asphalt fill
  const CAR_WALL_RADIUS = 0.026; // Aspect-corrected wall margin (in playfield-height units)

  function getCarHalfExtents(aspect) {
    // Matches drawFormulaCar visual size = Math.min(width * 0.068, height * 0.088) in height units
    const size = Math.min(aspect * 0.068, 0.088);
    return {
      halfLen: size * 0.49,
      halfWid: size * 0.35
    };
  }

  // Exact 2D Separating Axis Theorem (SAT) overlap test between two oriented car rectangles
  function testCarOBBCollision(a, b, aspect) {
    const { halfLen, halfWid } = getCarHalfExtents(aspect);
    const angA = a.spinTimer > 0 ? a.angle + a.spinAngle : a.angle;
    const angB = b.spinTimer > 0 ? b.angle + b.spinAngle : b.angle;

    const aFx = Math.cos(angA);
    const aFy = Math.sin(angA);
    const aRx = -aFy;
    const aRy = aFx;

    const bFx = Math.cos(angB);
    const bFy = Math.sin(angB);
    const bRx = -bFy;
    const bRy = bFx;

    const dx = (b.x - a.x) * aspect;
    const dy = b.y - a.y;

    const axes = [
      [aFx, aFy],
      [aRx, aRy],
      [bFx, bFy],
      [bRx, bRy]
    ];

    let minOverlap = Infinity;
    let bestNx = 1;
    let bestNy = 0;

    for (let i = 0; i < axes.length; i++) {
      const ax = axes[i][0];
      const ay = axes[i][1];
      const projA = halfLen * Math.abs(aFx * ax + aFy * ay) + halfWid * Math.abs(aRx * ax + aRy * ay);
      const projB = halfLen * Math.abs(bFx * ax + bFy * ay) + halfWid * Math.abs(bRx * ax + bRy * ay);
      const centerDist = dx * ax + dy * ay;
      const overlap = projA + projB - Math.abs(centerDist);
      if (overlap <= 0) {
        return null; // Separated along this axis
      }
      if (overlap < minOverlap) {
        minOverlap = overlap;
        const sign = centerDist >= 0 ? 1 : -1;
        bestNx = ax * sign;
        bestNy = ay * sign;
      }
    }

    return { overlap: minOverlap, nx: bestNx, ny: bestNy };
  }

  // Exact Slide 30 outer asphalt track polygon (playfield-normalized 0..1)
  const TRACK_OUTER = [
    [0.6004, 0.0261], [0.4727, 0.0259], [0.2958, 0.0259], [0.1581, 0.0284],
    [0.0998, 0.0324], [0.0807, 0.0390], [0.0681, 0.0538], [0.0523, 0.0792],
    [0.0429, 0.1129], [0.0360, 0.1529], [0.0291, 0.2027], [0.0247, 0.2588],
    [0.0258, 0.3096], [0.0318, 0.3523], [0.0434, 0.3896], [0.0665, 0.4179],
    [0.1011, 0.4340], [0.1472, 0.4411], [0.2106, 0.4456], [0.3072, 0.4492],
    [0.4212, 0.4502], [0.5106, 0.4502], [0.5551, 0.4490], [0.5751, 0.4468],
    [0.5903, 0.4456], [0.6069, 0.4452], [0.6186, 0.4458], [0.6259, 0.4502],
    [0.6326, 0.4579], [0.6349, 0.4694], [0.6208, 0.4894], [0.5773, 0.5274],
    [0.5175, 0.5738], [0.4682, 0.6046], [0.4451, 0.6085], [0.4326, 0.5967],
    [0.4106, 0.5793], [0.3692, 0.5550], [0.3184, 0.5252], [0.2682, 0.5032],
    [0.2193, 0.4954], [0.1709, 0.4955], [0.1309, 0.4986], [0.1043, 0.5014],
    [0.0862, 0.5072], [0.0699, 0.5217], [0.0529, 0.5435], [0.0378, 0.5741],
    [0.0258, 0.6231], [0.0148, 0.7071], [0.0069, 0.8095], [0.0106, 0.8905],
    [0.0294, 0.9319], [0.0597, 0.9517], [0.0987, 0.9642], [0.1470, 0.9768],
    [0.2039, 0.9819], [0.2648, 0.9711], [0.3358, 0.9313], [0.4107, 0.8757],
    [0.4665, 0.8351], [0.4815, 0.8203], [0.4774, 0.8205], [0.4970, 0.8351],
    [0.5659, 0.8731], [0.6585, 0.9255], [0.7411, 0.9642], [0.8023, 0.9774],
    [0.8534, 0.9771], [0.8954, 0.9711], [0.9272, 0.9625], [0.9498, 0.9482],
    [0.9666, 0.9273], [0.9782, 0.9191], [0.9839, 0.9041], [0.9852, 0.8236],
    [0.9811, 0.6141], [0.9724, 0.3389], [0.9632, 0.1298], [0.9565, 0.0491],
    [0.9492, 0.0344], [0.9360, 0.0303], [0.9214, 0.0217], [0.9008, 0.0238],
    [0.8564, 0.0261], [0.7631, 0.0251], [0.6459, 0.0243], [0.5615, 0.0238]
  ];

  // Exact Slide 30 large inner infield cutout (#134F5C)
  const TRACK_INFIELD_1 = [
    [0.2479, 0.2359], [0.2088, 0.2389], [0.2016, 0.2429], [0.2055, 0.2474],
    [0.2048, 0.2528], [0.2151, 0.2587], [0.2631, 0.2635], [0.3821, 0.2658],
    [0.5387, 0.2670], [0.6598, 0.2705], [0.7099, 0.2747], [0.7244, 0.2813],
    [0.7360, 0.2981], [0.7566, 0.3295], [0.7744, 0.3712], [0.7869, 0.4180],
    [0.7957, 0.4717], [0.7992, 0.5306], [0.7903, 0.5839], [0.7588, 0.6291],
    [0.7148, 0.6686], [0.6818, 0.6992], [0.6669, 0.7164], [0.6628, 0.7247],
    [0.6716, 0.7337], [0.7004, 0.7497], [0.7421, 0.7664], [0.7767, 0.7752],
    [0.7978, 0.7858], [0.8119, 0.7885], [0.8191, 0.7453], [0.8177, 0.6141],
    [0.8092, 0.4372], [0.7988, 0.3027], [0.7925, 0.2525], [0.7841, 0.2448],
    [0.7598, 0.2428], [0.7148, 0.2355], [0.6539, 0.2339], [0.5767, 0.2336],
    [0.4673, 0.2331], [0.3417, 0.2340]
  ];

  // Exact Slide 30 lower-left small infield island (#134F5C)
  const TRACK_INFIELD_2 = [
    [0.2581, 0.7407], [0.2690, 0.7353], [0.2801, 0.7304], [0.2852, 0.7245],
    [0.2820, 0.7157], [0.2727, 0.7059], [0.2581, 0.6992], [0.2338, 0.6960],
    [0.2041, 0.6959], [0.1818, 0.7015], [0.1709, 0.7171], [0.1673, 0.7384],
    [0.1716, 0.7545], [0.1880, 0.7612], [0.2123, 0.7629], [0.2326, 0.7614],
    [0.2437, 0.7564], [0.2508, 0.7483]
  ];

  // Exact Slide 30 black oil slick puddle on the right curve
  const OIL_SLICK = [
    [0.9264, 0.2522], [0.9172, 0.2640], [0.9091, 0.2743], [0.9147, 0.2852],
    [0.9208, 0.2964], [0.9136, 0.3079], [0.9072, 0.3206], [0.9141, 0.3396],
    [0.9251, 0.3533], [0.9345, 0.3477], [0.9443, 0.3343], [0.9582, 0.3193],
    [0.9659, 0.3038], [0.9515, 0.2929], [0.9356, 0.2806], [0.9401, 0.2600],
    [0.9455, 0.2396], [0.9348, 0.2244], [0.9233, 0.2185], [0.9245, 0.2327]
  ];

  // Exact Slide 30 grey directional arrows painted on the asphalt near the figure-8 crossing
  const TRACK_ARROWS = [
    { cx: 0.6149, cy: 0.6592, w: 0.0439, h: 0.0374, rotDeg: 148.0 },
    { cx: 0.5707, cy: 0.6296, w: 0.0439, h: 0.0374, rotDeg: 148.0 },
    { cx: 0.3320, cy: 0.8518, w: 0.0439, h: 0.0374, rotDeg: 148.0 },
    { cx: 0.2877, cy: 0.8222, w: 0.0439, h: 0.0374, rotDeg: 148.0 },
    { cx: 0.2682, cy: 0.5764, w: 0.0439, h: 0.0374, rotDeg: 21.1 },
    { cx: 0.2807, cy: 0.6534, w: 0.0439, h: 0.0374, rotDeg: 21.1 }
  ];

  // Ordered counter-clockwise circuit waypoints (starting just left of finish line)
  // Dense around hairpins & islands so every consecutive pair has clear asphalt line-of-sight
  const WAYPOINTS = [
    { x: 0.52, y: 0.13 },
    { x: 0.30, y: 0.13 },
    { x: 0.14, y: 0.135 },
    { x: 0.095, y: 0.21 },
    { x: 0.105, y: 0.31 },
    { x: 0.18, y: 0.355 },
    { x: 0.42, y: 0.355 },
    { x: 0.64, y: 0.36 },
    { x: 0.715, y: 0.44 },
    { x: 0.67, y: 0.535 },
    { x: 0.58, y: 0.625 },
    { x: 0.47, y: 0.71 },
    { x: 0.34, y: 0.81 },
    { x: 0.21, y: 0.885 },
    { x: 0.11, y: 0.845 },
    { x: 0.085, y: 0.73 },
    { x: 0.125, y: 0.60 },
    { x: 0.26, y: 0.605 },
    { x: 0.46, y: 0.705 },
    { x: 0.63, y: 0.815 },
    { x: 0.80, y: 0.885 },
    { x: 0.895, y: 0.83 },
    { x: 0.90, y: 0.62 },
    { x: 0.875, y: 0.33 },
    { x: 0.895, y: 0.14 },
    { x: 0.74, y: 0.13 }
  ];

  // Starting grid matching exact Slide 30 car slots (all facing LEFT, angle = Math.PI)
  const START_GRID = [
    { isPlayer: true, color: COLORS.playerLime, x: 0.6278, y: 0.0780, laneBias: 0, maxSpeed: 0.59 },
    { isPlayer: false, color: COLORS.brightRed, x: 0.6286, y: 0.1750, laneBias: 0.022, maxSpeed: 0.525 },
    { isPlayer: false, color: COLORS.brightRed, x: 0.6993, y: 0.1750, laneBias: -0.022, maxSpeed: 0.495 },
    { isPlayer: false, color: COLORS.brightRed, x: 0.7081, y: 0.0860, laneBias: 0.012, maxSpeed: 0.468 }
  ];

  function pointInPolygon(px, py, poly) {
    let inside = false;
    for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
      const xi = poly[i][0];
      const yi = poly[i][1];
      const xj = poly[j][0];
      const yj = poly[j][1];
      if ((yi > py) !== (yj > py) && px < ((xj - xi) * (py - yi)) / (yj - yi + 1e-12) + xi) {
        inside = !inside;
      }
    }
    return inside;
  }

  function isOnTrack(px, py) {
    return (
      pointInPolygon(px, py, TRACK_OUTER) &&
      !pointInPolygon(px, py, TRACK_INFIELD_1) &&
      !pointInPolygon(px, py, TRACK_INFIELD_2)
    );
  }

  // Returns true only when the straight asphalt line between two points stays entirely on the road
  function hasTrackLineOfSight(x0, y0, x1, y1, steps = 7) {
    for (let s = 1; s < steps; s++) {
      const t = s / steps;
      const sx = x0 + (x1 - x0) * t;
      const sy = y0 + (y1 - y0) * t;
      if (!isOnTrack(sx, sy)) return false;
    }
    return true;
  }

  // Returns nearest wall distance and inward-pointing safe normal (pointing toward road interior)
  function getNearestWallInfo(px, py, aspect) {
    const sx = px * aspect;
    const sy = py;
    let bestDist = Infinity;
    let bestNx = 0;
    let bestNy = 0;

    const checks = [
      { poly: TRACK_OUTER, mustBeInside: true },
      { poly: TRACK_INFIELD_1, mustBeInside: false },
      { poly: TRACK_INFIELD_2, mustBeInside: false }
    ];

    for (let k = 0; k < checks.length; k++) {
      const { poly, mustBeInside } = checks[k];
      const inside = pointInPolygon(px, py, poly);
      const near = nearestPointOnPoly(px, py, poly, aspect);
      const wrongSide = mustBeInside ? !inside : inside;
      const effDist = wrongSide ? -near.dist : near.dist;
      if (effDist < bestDist) {
        bestDist = effDist;
        let nx = sx - near.qx;
        let ny = sy - near.qy;
        const len = Math.hypot(nx, ny);
        if (len > 1e-6) {
          nx /= len;
          ny /= len;
        }
        if (wrongSide) {
          nx = -nx;
          ny = -ny;
        }
        bestNx = nx;
        bestNy = ny;
      }
    }
    return { dist: bestDist, nx: bestNx, ny: bestNy };
  }

  // Find a reachable track waypoint with clear asphalt line-of-sight when a CPU gets knocked off-line
  function findVisibleWaypointIndex(car, aspect) {
    const n = WAYPOINTS.length;
    const cur = car.nextWp % n;
    let bestIdx = cur;
    let bestScore = Infinity;

    for (let i = 0; i < n; i++) {
      const wp = WAYPOINTS[i];
      if (!hasTrackLineOfSight(car.x, car.y, wp.x, wp.y, 8)) continue;
      const d = Math.hypot((car.x - wp.x) * aspect, car.y - wp.y);
      // Prefer waypoints near the car's current lap progress (avoid jumping across the X-intersection)
      let cyclicDiff = Math.abs(i - cur);
      if (cyclicDiff > n / 2) cyclicDiff = n - cyclicDiff;
      const score = d + cyclicDiff * 0.045;
      if (score < bestScore) {
        bestScore = score;
        bestIdx = i;
      }
    }
    return bestIdx;
  }

  function nearestPointOnPoly(px, py, poly, aspect) {
    const sx = px * aspect;
    const sy = py;
    let bestDistSq = Infinity;
    let bestQx = sx;
    let bestQy = sy;

    for (let i = 0; i < poly.length; i++) {
      const a = poly[i];
      const b = poly[(i + 1) % poly.length];
      const ax = a[0] * aspect;
      const ay = a[1];
      const bx = b[0] * aspect;
      const by = b[1];
      const dx = bx - ax;
      const dy = by - ay;
      const l2 = dx * dx + dy * dy;
      const t = l2 < 1e-12 ? 0 : Math.max(0, Math.min(1, ((sx - ax) * dx + (sy - ay) * dy) / l2));
      const qx = ax + t * dx;
      const qy = ay + t * dy;
      const ex = sx - qx;
      const ey = sy - qy;
      const d2 = ex * ex + ey * ey;
      if (d2 < bestDistSq) {
        bestDistSq = d2;
        bestQx = qx;
        bestQy = qy;
      }
    }

    return { dist: Math.sqrt(bestDistSq), qx: bestQx, qy: bestQy };
  }

  function normalizeAngle(a) {
    while (a > Math.PI) a -= Math.PI * 2;
    while (a < -Math.PI) a += Math.PI * 2;
    return a;
  }

  function createInitialSuperSprintState() {
    return {
      raceClock: 0, // 0..1s Red, 1..2s Yellow, 2..3s Green/"Go" (cars start!), >=3s stoplight hidden
      lightStage: 0, // 0=red, 1=yellow, 2=green, 3=hidden
      raceStarted: false,
      finished: false,
      finishTimer: 0,
      completedNotified: false,
      cars: START_GRID.map((slot, idx) => ({
        id: idx,
        isPlayer: slot.isPlayer,
        color: slot.color,
        x: slot.x,
        y: slot.y,
        prevX: slot.x,
        prevY: slot.y,
        angle: Math.PI, // Facing LEFT toward the checkered start/finish line
        vx: 0, // In aspect-corrected height/sec units
        vy: 0,
        speed: 0,
        maxSpeed: slot.maxSpeed,
        laneBias: slot.laneBias,
        nextWp: 0,
        completedLaps: 0,
        spinTimer: 0,
        spinAngle: 0,
        oilCooldown: 0,
        wallSparkTimer: 0,
        carBumpCooldown: 0,
        stuckTimer: 0,
        recoverTimer: 0
      })),
      sparks: []
    };
  }

  function drawRoundedRect(ctx, x, y, w, h, r, fill, stroke, lineWidth) {
    const rad = Math.min(r, w / 2, h / 2);
    ctx.beginPath();
    ctx.moveTo(x + rad, y);
    ctx.lineTo(x + w - rad, y);
    ctx.quadraticCurveTo(x + w, y, x + w, y + rad);
    ctx.lineTo(x + w, y + h - rad);
    ctx.quadraticCurveTo(x + w, y + h, x + w - rad, y + h);
    ctx.lineTo(x + rad, y + h);
    ctx.quadraticCurveTo(x, y + h, x, y + h - rad);
    ctx.lineTo(x, y + rad);
    ctx.quadraticCurveTo(x, y, x + rad, y);
    ctx.closePath();
    if (fill) {
      ctx.fillStyle = fill;
      ctx.fill();
    }
    if (stroke && lineWidth > 0) {
      ctx.strokeStyle = stroke;
      ctx.lineWidth = lineWidth;
      ctx.stroke();
    }
  }

  // Formula-1 car polygon matching Slide 30 (front wing, 4 black tires, tapered chassis, light-blue cockpit)
  function drawFormulaCar(ctx, cx, cy, size, angleRad, bodyColor) {
    ctx.save();
    ctx.translate(cx, cy);
    ctx.rotate(angleRad + Math.PI / 2); // local -Y points forward (nose)

    const bodyH = size * 0.96;
    const bodyW = size * 0.46;
    const halfH = bodyH * 0.5;
    const halfW = bodyW * 0.5;

    // 1. Front wing bar across the nose
    drawPolygon(
      ctx,
      [
        [-size * 0.36, -halfH * 0.56],
        [size * 0.36, -halfH * 0.56],
        [size * 0.36, -halfH * 0.40],
        [-size * 0.36, -halfH * 0.40]
      ],
      '#111111',
      COLORS.strokeDark,
      0.8
    );

    // 2. 4 black rounded tires
    const tireW = size * 0.18;
    const tireH = size * 0.26;
    const tirePositions = [
      [-halfW - tireW * 0.55, -halfH * 0.58],
      [halfW - tireW * 0.45, -halfH * 0.58],
      [-halfW - tireW * 0.55, halfH * 0.30],
      [halfW - tireW * 0.45, halfH * 0.30]
    ];
    for (let i = 0; i < tirePositions.length; i++) {
      const [tx, ty] = tirePositions[i];
      drawRoundedRect(ctx, tx, ty, tireW, tireH, tireW * 0.35, '#000000', COLORS.strokeDark, 0.8);
    }

    // 3. Tapered trapezoid Formula body (#EEFF41 player yellow or #FF0000 CPU red)
    drawPolygon(
      ctx,
      [
        [-halfW * 0.55, -halfH],
        [halfW * 0.55, -halfH],
        [halfW * 1.05, halfH],
        [-halfW * 1.05, halfH]
      ],
      bodyColor,
      COLORS.strokeDark,
      1.0
    );

    // 4. Light-blue cockpit / windshield trapezoid (#C9DAF8)
    drawPolygon(
      ctx,
      [
        [-halfW * 0.38, -halfH * 0.06],
        [halfW * 0.38, -halfH * 0.06],
        [halfW * 0.56, halfH * 0.44],
        [-halfW * 0.56, halfH * 0.44]
      ],
      COLORS.blue4,
      COLORS.strokeDark,
      0.85
    );

    ctx.restore();
  }

  function drawDirectionalArrow(ctx, cx, cy, w, h, rotDeg) {
    ctx.save();
    ctx.translate(cx, cy);
    ctx.rotate((rotDeg * Math.PI) / 180);
    const hw = w * 0.5;
    const hh = h * 0.5;
    const shaftH = hh * 0.48;
    const headX = hw * 0.12;
    drawPolygon(
      ctx,
      [
        [-hw, -shaftH],
        [headX, -shaftH],
        [headX, -hh],
        [hw, 0],
        [headX, hh],
        [headX, shaftH],
        [-hw, shaftH]
      ],
      '#999999',
      COLORS.strokeDark,
      1.0
    );
    ctx.restore();
  }

  function drawCheckeredFinishLine(ctx, width, height) {
    const x0 = (FINISH_X - FINISH_W * 0.5) * width;
    const y0 = FINISH_Y0 * height;
    const w = FINISH_W * width;
    const h = (FINISH_Y1 - FINISH_Y0) * height;
    const cols = 2;
    const rows = 12;
    const cw = w / cols;
    const ch = h / rows;

    ctx.save();
    for (let r = 0; r < rows; r++) {
      for (let c = 0; c < cols; c++) {
        ctx.fillStyle = (r + c) % 2 === 0 ? COLORS.white : '#000000';
        ctx.fillRect(x0 + c * cw, y0 + r * ch, Math.ceil(cw), Math.ceil(ch));
      }
    }
    ctx.strokeStyle = COLORS.strokeDark;
    ctx.lineWidth = 1.2;
    ctx.strokeRect(x0, y0, w, h);
    ctx.restore();
  }

  // Large pre-race stoplight matching Slide 30:
  // 0..1s = Red, 1..2s = Yellow, 2..3s = Green + "Go", >=3s = hidden
  function drawPreRaceStoplight(ctx, width, height, raceClock) {
    if (raceClock >= 3.0) return;

    const x = 0.3536 * width;
    const y = 0.0352 * height;
    const w = 0.1596 * width;
    const h = 0.7643 * height;

    const activeIdx = raceClock < 1.0 ? 0 : raceClock < 2.0 ? 1 : 2;

    ctx.save();
    // Housing box (#666666 with white border)
    ctx.fillStyle = '#666666';
    ctx.fillRect(x, y, w, h);
    ctx.strokeStyle = COLORS.white;
    ctx.lineWidth = Math.max(2, width * 0.0028);
    ctx.strokeRect(x, y, w, h);

    const lampCx = x + w * 0.5;
    const lampR = Math.min(w * 0.36, h * 0.122);
    const lampYs = [0.1623 * height, 0.4029 * height, 0.6435 * height];
    const activeColors = [COLORS.brightRed, COLORS.playerYellow, '#00E676'];

    for (let i = 0; i < 3; i++) {
      const ly = lampYs[i];
      const isLit = i === activeIdx;

      if (isLit) {
        ctx.save();
        ctx.shadowColor = activeColors[i];
        ctx.shadowBlur = lampR * 0.55;
        ctx.beginPath();
        ctx.arc(lampCx, ly, lampR, 0, Math.PI * 2);
        ctx.fillStyle = activeColors[i];
        ctx.fill();
        ctx.restore();
      } else {
        ctx.beginPath();
        ctx.arc(lampCx, ly, lampR, 0, Math.PI * 2);
        ctx.fillStyle = '#B7B7B7';
        ctx.fill();
      }

      ctx.beginPath();
      ctx.arc(lampCx, ly, lampR, 0, Math.PI * 2);
      ctx.strokeStyle = COLORS.white;
      ctx.lineWidth = Math.max(1.5, width * 0.002);
      ctx.stroke();

      // Bottom lamp shows "Go" when green (or subtle dark text when unlit matching Slide 30)
      if (i === 2) {
        ctx.fillStyle = isLit ? '#0C343D' : '#595959';
        ctx.font = `700 ${Math.round(lampR * 0.88)}px "Roboto Mono", monospace`;
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillText('Go', lampCx, ly + lampR * 0.04);
      }
    }

    ctx.restore();
  }

  function drawSuperSprintScene(ctx, width, height, state, alpha = 1) {
    ctx.save();
    if (alpha < 1) {
      ctx.globalAlpha = Math.max(0, alpha);
    }

    // Playfield background (#134F5C)
    ctx.fillStyle = COLORS.bgMain;
    ctx.fillRect(0, 0, width, height);

    const curbW = Math.max(2.5, Math.min(width, height) * 0.0048);

    // 1. Dark gray asphalt outer track polygon (#434343 fill, #999999 curb border)
    const outerPts = TRACK_OUTER.map(([px, py]) => [px * width, py * height]);
    drawPolygon(ctx, outerPts, ROAD_COLOR, '#999999', curbW);

    // 2. Inner teal infield cutouts (#134F5C fill, #999999 curb border)
    const in1Pts = TRACK_INFIELD_1.map(([px, py]) => [px * width, py * height]);
    drawPolygon(ctx, in1Pts, COLORS.bgMain, '#999999', curbW);

    const in2Pts = TRACK_INFIELD_2.map(([px, py]) => [px * width, py * height]);
    drawPolygon(ctx, in2Pts, COLORS.bgMain, '#999999', curbW);

    // 3. 6 grey track directional arrows around the X-intersection
    for (let i = 0; i < TRACK_ARROWS.length; i++) {
      const a = TRACK_ARROWS[i];
      drawDirectionalArrow(ctx, a.cx * width, a.cy * height, a.w * width, a.h * height, a.rotDeg);
    }

    // 4. Black & white checkered Start/Finish line on top straightaway
    drawCheckeredFinishLine(ctx, width, height);

    // 5. Black oil slick puddle on the right curve
    const oilPts = OIL_SLICK.map(([px, py]) => [px * width, py * height]);
    drawPolygon(ctx, oilPts, '#000000', '#1E1E1E', 1.0);
    // Subtle glossy oil sheen highlight
    ctx.save();
    ctx.fillStyle = 'rgba(164, 194, 244, 0.16)';
    ctx.beginPath();
    ctx.ellipse(0.928 * width, 0.275 * height, 0.011 * width, 0.022 * height, -0.35, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();

    // 6. Wall/car-bump sparks
    if (state.sparks && state.sparks.length > 0) {
      for (let i = 0; i < state.sparks.length; i++) {
        const sp = state.sparks[i];
        const lifeFrac = Math.max(0, sp.life / sp.maxLife);
        ctx.fillStyle = sp.color;
        ctx.globalAlpha = (alpha < 1 ? alpha : 1) * lifeFrac;
        ctx.fillRect(sp.x * width - 2, sp.y * height - 2, 4, 4);
      }
      ctx.globalAlpha = alpha < 1 ? Math.max(0, alpha) : 1;
    }

    // 7. Formula cars (draw CPU red cars first, player yellow car on top)
    const carSize = Math.min(width * 0.068, height * 0.088);
    const drawOrder = state.cars.slice().sort((a, b) => (a.isPlayer ? 1 : 0) - (b.isPlayer ? 1 : 0));
    for (let i = 0; i < drawOrder.length; i++) {
      const car = drawOrder[i];
      const visualAngle = car.spinTimer > 0 ? car.angle + car.spinAngle : car.angle;
      drawFormulaCar(ctx, car.x * width, car.y * height, carSize, visualAngle, car.color);
    }

    // 8. Large pre-race stoplight (only shown during first 3 seconds before race fully begins)
    drawPreRaceStoplight(ctx, width, height, state.raceClock);

    ctx.restore();
  }

  function spawnSparks(state, x, y, color, count) {
    for (let i = 0; i < count; i++) {
      const a = Math.random() * Math.PI * 2;
      const spd = 0.05 + Math.random() * 0.14;
      state.sparks.push({
        x,
        y,
        vx: Math.cos(a) * spd,
        vy: Math.sin(a) * spd,
        life: 0.16 + Math.random() * 0.14,
        maxLife: 0.30,
        color
      });
    }
  }

  function resolveWallCollision(car, aspect, state) {
    let hitWall = false;

    // 1. Keep car INSIDE TRACK_OUTER with margin CAR_WALL_RADIUS
    const insideOuter = pointInPolygon(car.x, car.y, TRACK_OUTER);
    const nearOuter = nearestPointOnPoly(car.x, car.y, TRACK_OUTER, aspect);
    if (!insideOuter || nearOuter.dist < CAR_WALL_RADIUS) {
      const sx = car.x * aspect;
      const sy = car.y;
      let nx = sx - nearOuter.qx;
      let ny = sy - nearOuter.qy;
      const len = Math.hypot(nx, ny);
      if (len > 1e-6) {
        nx /= len;
        ny /= len;
      } else {
        nx = 0.5 * aspect - sx;
        ny = 0.5 - sy;
        const l2 = Math.hypot(nx, ny) || 1;
        nx /= l2;
        ny /= l2;
      }
      // If car escaped outside TRACK_OUTER, flip normal inward
      if (!insideOuter) {
        nx = -nx;
        ny = -ny;
      }
      const targetSx = nearOuter.qx + nx * CAR_WALL_RADIUS;
      const targetSy = nearOuter.qy + ny * CAR_WALL_RADIUS;
      car.x = targetSx / aspect;
      car.y = targetSy;

      const vn = car.vx * nx + car.vy * ny;
      if (vn < 0) {
        car.vx -= 1.25 * vn * nx;
        car.vy -= 1.25 * vn * ny;
        car.vx *= 0.86;
        car.vy *= 0.86;
        car.speed *= 0.86;
        hitWall = true;
      }
    }

    // 2. Keep car OUTSIDE both teal infield islands with margin CAR_WALL_RADIUS
    const islands = [TRACK_INFIELD_1, TRACK_INFIELD_2];
    for (let k = 0; k < islands.length; k++) {
      const poly = islands[k];
      const insideIsland = pointInPolygon(car.x, car.y, poly);
      const nearIsland = nearestPointOnPoly(car.x, car.y, poly, aspect);
      if (insideIsland || nearIsland.dist < CAR_WALL_RADIUS) {
        const sx = car.x * aspect;
        const sy = car.y;
        let nx = sx - nearIsland.qx;
        let ny = sy - nearIsland.qy;
        const len = Math.hypot(nx, ny);
        if (len > 1e-6) {
          nx /= len;
          ny /= len;
        } else {
          nx = 0;
          ny = -1;
        }
        if (insideIsland) {
          nx = -nx;
          ny = -ny;
        }
        const targetSx = nearIsland.qx + nx * CAR_WALL_RADIUS;
        const targetSy = nearIsland.qy + ny * CAR_WALL_RADIUS;
        car.x = targetSx / aspect;
        car.y = targetSy;

        const vn = car.vx * nx + car.vy * ny;
        if (vn < 0) {
          car.vx -= 1.25 * vn * nx;
          car.vy -= 1.25 * vn * ny;
          car.vx *= 0.86;
          car.vy *= 0.86;
          car.speed *= 0.86;
          hitWall = true;
        }
      }
    }

    if (hitWall && car.wallSparkTimer <= 0) {
      car.wallSparkTimer = 0.16;
      spawnSparks(state, car.x, car.y, COLORS.white, 3);
      if (car.isPlayer) {
        sound.beep(170, 0.045, 'triangle', 0.04);
      }
    }
  }

  function advanceCarWaypointsAndLaps(car, aspect, state) {
    // Player gets generous lookahead; CPU advances strictly along visible waypoints so it never cuts across walls
    const gateRadius = car.isPlayer ? 0.175 : 0.125;
    const maxLookahead = car.isPlayer ? 2 : 1;
    for (let step = 0; step <= maxLookahead; step++) {
      const idx = car.nextWp + step;
      if (idx >= WAYPOINTS.length) break;
      const wp = WAYPOINTS[idx];
      const d = Math.hypot((car.x - wp.x) * aspect, car.y - wp.y);
      if (d <= gateRadius && hasTrackLineOfSight(car.x, car.y, wp.x, wp.y, 6)) {
        car.nextWp = idx + 1;
        break;
      }
    }

    // Check crossing the checkered start/finish line going LEFT on the top straightaway
    const crossedLine =
      car.prevX > FINISH_X &&
      car.x <= FINISH_X &&
      car.y >= 0.01 &&
      car.y <= 0.245;

    if (crossedLine && car.nextWp >= WAYPOINTS.length - 4) {
      car.completedLaps += 1;
      car.nextWp = 0;
      if (car.isPlayer) {
        if (car.completedLaps >= TOTAL_LAPS) {
          state.finished = true;
          state.finishTimer = 0;
          sound.beep(660, 0.09, 'square', 0.07);
          sound.beep(880, 0.14, 'square', 0.07);
        } else {
          // Lap chime!
          sound.beep(587, 0.08, 'square', 0.06);
        }
      }
    }
  }

  function resolveAllCarCollisions(state, aspect) {
    // Run multiple solver passes so multi-car contacts and wall pushes never leave cars overlapping
    const iterations = 6;
    for (let iter = 0; iter < iterations; iter++) {
      let anyCollision = false;
      for (let i = 0; i < state.cars.length; i++) {
        for (let j = i + 1; j < state.cars.length; j++) {
          const a = state.cars[i];
          const b = state.cars[j];
          const hit = testCarOBBCollision(a, b, aspect);
          if (!hit) continue;

          anyCollision = true;
          const push = hit.overlap * 0.505 + 0.0004;
          a.x -= (hit.nx * push) / aspect;
          a.y -= hit.ny * push;
          b.x += (hit.nx * push) / aspect;
          b.y += hit.ny * push;

          // Apply solid elastic impulse on the first pass when cars are closing
          if (iter === 0) {
            const rvx = b.vx - a.vx;
            const rvy = b.vy - a.vy;
            const relNorm = rvx * hit.nx + rvy * hit.ny;
            if (relNorm < 0) {
              const restitution = 0.45;
              const imp = -((1 + restitution) * relNorm) * 0.5;
              a.vx -= imp * hit.nx;
              a.vy -= imp * hit.ny;
              b.vx += imp * hit.nx;
              b.vy += imp * hit.ny;

              // Sync scalar forward speed with post-collision velocity so cars truly bounce & transfer momentum
              a.speed = a.vx * Math.cos(a.angle) + a.vy * Math.sin(a.angle);
              b.speed = b.vx * Math.cos(b.angle) + b.vy * Math.sin(b.angle);

              if ((a.isPlayer || b.isPlayer) && a.carBumpCooldown <= 0 && b.carBumpCooldown <= 0) {
                a.carBumpCooldown = 0.14;
                b.carBumpCooldown = 0.14;
                spawnSparks(state, (a.x + b.x) * 0.5, (a.y + b.y) * 0.5, COLORS.playerYellow, 4);
                sound.beep(210, 0.05, 'square', 0.05);
              }
            }
          }
        }
      }

      if (!anyCollision) break;

      // Re-clamp all cars inside the track boundaries after positional separation
      for (let k = 0; k < state.cars.length; k++) {
        resolveWallCollision(state.cars[k], aspect, state);
      }
    }
  }

  window.ArcadeMashup.slides.superSprint = {
    id: 'super-sprint',
    title: 'Super Sprint',
    durationSec: DEFAULT_SLIDE_DURATION_SEC,
    TOTAL_LAPS,
    FINISH_X,
    ROAD_COLOR,
    WAYPOINTS,
    testCarOBBCollision,
    createInitialSuperSprintState,
    drawSuperSprintScene,
    drawFormulaCar,

    mount(container) {
      const surface = createHiDPICanvas(container);
      const state = createInitialSuperSprintState();
      window.superSprintState = state;

      // Initial red light tone
      sound.beep(330, 0.09, 'triangle', 0.05);

      const update = (dt) => {
        const { width, height } = surface.getSize();
        const aspect = width / Math.max(1, height);

        // Update pre-race stoplight timer:
        // 0..1s Red, 1..2s Yellow, 2..3s Green/"Go" (race begins at 2.0s!), >=3s hidden
        const prevClock = state.raceClock;
        state.raceClock += dt;

        if (prevClock < 1.0 && state.raceClock >= 1.0) {
          state.lightStage = 1;
          sound.beep(440, 0.09, 'triangle', 0.06);
        } else if (prevClock < 2.0 && state.raceClock >= 2.0) {
          state.lightStage = 2;
          state.raceStarted = true;
          sound.beep(784, 0.16, 'square', 0.08);
        } else if (prevClock < 3.0 && state.raceClock >= 3.0) {
          state.lightStage = 3;
        }

        // Update sparks
        for (let i = state.sparks.length - 1; i >= 0; i--) {
          const sp = state.sparks[i];
          sp.x += (sp.vx * dt) / aspect;
          sp.y += sp.vy * dt;
          sp.life -= dt;
          if (sp.life <= 0) state.sparks.splice(i, 1);
        }

        // If the race has finished (player crossed finish line in Lap 3), gently coast without starting a new race
        if (state.finished) {
          state.finishTimer += dt;
          for (let i = 0; i < state.cars.length; i++) {
            const car = state.cars[i];
            car.carBumpCooldown = Math.max(0, car.carBumpCooldown - dt);
            car.vx *= Math.pow(0.18, dt);
            car.vy *= Math.pow(0.18, dt);
            car.x += (car.vx * dt) / aspect;
            car.y += car.vy * dt;
            resolveWallCollision(car, aspect, state);
          }
          resolveAllCarCollisions(state, aspect);
          return;
        }

        // Hold all cars on the grid until the Green / "Go" light turns on at t = 2.0s
        if (!state.raceStarted) {
          return;
        }

        const steerLeft = !!(keys.ArrowLeft || keys.a || keys.A || codeDown.KeyA);
        const steerRight = !!(keys.ArrowRight || keys.d || keys.D || codeDown.KeyD);
        const accelHeld = !!(keys.ArrowUp || keys.w || keys.W || keys.Space || codeDown.KeyW || codeDown.Space);
        const brakeHeld = !!(keys.ArrowDown || keys.s || keys.S || codeDown.KeyS);

        // Update all 4 cars
        for (let i = 0; i < state.cars.length; i++) {
          const car = state.cars[i];
          car.prevX = car.x;
          car.prevY = car.y;
          car.wallSparkTimer = Math.max(0, car.wallSparkTimer - dt);
          car.oilCooldown = Math.max(0, car.oilCooldown - dt);
          car.carBumpCooldown = Math.max(0, car.carBumpCooldown - dt);

          // Oil slick spin-out physics
          if (car.spinTimer > 0) {
            car.spinTimer = Math.max(0, car.spinTimer - dt);
            car.spinAngle += 17.5 * dt;
            car.vx *= Math.pow(0.35, dt);
            car.vy *= Math.pow(0.35, dt);
            car.speed = Math.hypot(car.vx, car.vy);
            car.x += (car.vx * dt) / aspect;
            car.y += car.vy * dt;
            resolveWallCollision(car, aspect, state);
            advanceCarWaypointsAndLaps(car, aspect, state);
            continue;
          }

          if (car.isPlayer) {
            const turnRate = 3.55;
            if (steerLeft) car.angle -= turnRate * dt;
            if (steerRight) car.angle += turnRate * dt;
            car.angle = normalizeAngle(car.angle);

            if (accelHeld) {
              car.speed = Math.min(car.maxSpeed, car.speed + 1.45 * dt);
            } else if (brakeHeld) {
              car.speed = Math.max(-0.20, car.speed - 1.35 * dt);
            } else {
              // Smooth rolling coasting friction
              car.speed *= Math.pow(0.28, dt);
              if (Math.abs(car.speed) < 0.005) car.speed = 0;
            }

            // Responsive arcade steering with crisp slight drift
            const targetVx = Math.cos(car.angle) * car.speed;
            const targetVy = Math.sin(car.angle) * car.speed;
            const grip = Math.min(1, dt * 8.5);
            car.vx += (targetVx - car.vx) * grip;
            car.vy += (targetVy - car.vy) * grip;
          } else {
            // Red CPU Formula racer following the ordered circuit waypoints with wall avoidance & anti-stuck recovery
            let targetWpIdx = car.nextWp % WAYPOINTS.length;
            let wp = WAYPOINTS[targetWpIdx];

            // If bumped behind an infield/corner so current waypoint is blocked by a wall, re-lock onto a visible waypoint!
            if (!hasTrackLineOfSight(car.x, car.y, wp.x, wp.y, 7)) {
              const visIdx = findVisibleWaypointIndex(car, aspect);
              targetWpIdx = visIdx;
              wp = WAYPOINTS[targetWpIdx];
              // Only pull nextWp back if we actually got pushed backward around a bend
              if (car.nextWp < WAYPOINTS.length) {
                car.nextWp = visIdx;
              }
            }

            const nextWp = WAYPOINTS[(targetWpIdx + 1) % WAYPOINTS.length];

            // Subtle lateral lane offset (reduced when near walls or recovering so cars never hug curbs)
            const wallInfo = getNearestWallInfo(car.x, car.y, aspect);
            const wallClearFrac = Math.max(0, Math.min(1, (wallInfo.dist - CAR_WALL_RADIUS) / 0.05));

            const segDx = (nextWp.x - wp.x) * aspect;
            const segDy = nextWp.y - wp.y;
            const segLen = Math.hypot(segDx, segDy) || 1;
            const perpX = -segDy / segLen;
            const perpY = segDx / segLen;

            const effBias = car.recoverTimer > 0 ? 0 : car.laneBias * wallClearFrac;
            let tx = wp.x + (perpX * effBias) / aspect;
            let ty = wp.y + perpY * effBias;
            if (!isOnTrack(tx, ty)) {
              tx = wp.x;
              ty = wp.y;
            }

            // Base desired direction toward reachable waypoint
            let dirX = (tx - car.x) * aspect;
            let dirY = ty - car.y;
            const dirLen = Math.hypot(dirX, dirY) || 1;
            dirX /= dirLen;
            dirY /= dirLen;

            // Proactive wall-avoidance repulsion when close to any road edge
            if (wallInfo.dist < 0.068) {
              const repel = Math.pow(Math.max(0, (0.068 - wallInfo.dist) / 0.042), 1.4) * 1.35;
              dirX += wallInfo.nx * repel;
              dirY += wallInfo.ny * repel;
            }

            // Lookahead feelers ahead of the nose: steer away if an edge looms directly ahead
            const feelerDist = 0.075;
            const fwdX = car.x + (Math.cos(car.angle) * feelerDist) / aspect;
            const fwdY = car.y + Math.sin(car.angle) * feelerDist;
            if (!isOnTrack(fwdX, fwdY)) {
              const leftAng = car.angle - 0.62;
              const rightAng = car.angle + 0.62;
              const leftOk = isOnTrack(
                car.x + (Math.cos(leftAng) * feelerDist) / aspect,
                car.y + Math.sin(leftAng) * feelerDist
              );
              const rightOk = isOnTrack(
                car.x + (Math.cos(rightAng) * feelerDist) / aspect,
                car.y + Math.sin(rightAng) * feelerDist
              );
              if (leftOk && !rightOk) {
                dirX += Math.cos(leftAng) * 1.4;
                dirY += Math.sin(leftAng) * 1.4;
              } else if (rightOk && !leftOk) {
                dirX += Math.cos(rightAng) * 1.4;
                dirY += Math.sin(rightAng) * 1.4;
              } else {
                dirX += wallInfo.nx * 1.6;
                dirY += wallInfo.ny * 1.6;
              }
            }

            // Active unstick recovery: if stalled on an edge/pileup, pull cleanly away from wall toward road center
            if (car.recoverTimer > 0) {
              car.recoverTimer = Math.max(0, car.recoverTimer - dt);
              dirX = dirX * 0.65 + wallInfo.nx * 1.35;
              dirY = dirY * 0.65 + wallInfo.ny * 1.35;
            }

            const desiredAngle = Math.atan2(dirY, dirX);
            const diff = normalizeAngle(desiredAngle - car.angle);
            const maxTurn = (car.recoverTimer > 0 ? 7.2 : 5.2) * dt;
            car.angle = normalizeAngle(car.angle + Math.max(-maxTurn, Math.min(maxTurn, diff)));

            // Slow slightly into sharper corners so cars carve cleanly without slamming the outer wall
            const cornerFactor = Math.max(0.58, 1 - Math.abs(diff) * 0.45);
            const desiredSpeed = car.recoverTimer > 0 ? car.maxSpeed * 0.62 : car.maxSpeed * cornerFactor;
            car.speed += (desiredSpeed - car.speed) * Math.min(1, dt * 5.2);

            const targetVx = Math.cos(car.angle) * car.speed;
            const targetVy = Math.sin(car.angle) * car.speed;
            const grip = Math.min(1, dt * 8.5);
            car.vx += (targetVx - car.vx) * grip;
            car.vy += (targetVy - car.vy) * grip;
          }

          // Integrate position
          car.x += (car.vx * dt) / aspect;
          car.y += car.vy * dt;

          // Keep car cleanly on the asphalt track
          resolveWallCollision(car, aspect, state);

          // Track whether a CPU car has stalled against a road edge and trigger immediate unstick recovery
          if (!car.isPlayer) {
            const actualStep = Math.hypot((car.x - car.prevX) * aspect, car.y - car.prevY);
            const actualSpd = dt > 1e-4 ? actualStep / dt : 0;
            if (actualSpd < 0.085) {
              car.stuckTimer += dt;
              if (car.stuckTimer >= 0.30) {
                car.recoverTimer = 0.50;
                car.stuckTimer = 0;
                car.nextWp = findVisibleWaypointIndex(car, aspect);
              }
            } else {
              car.stuckTimer = Math.max(0, car.stuckTimer - dt * 2.5);
            }
          }

          // Oil slick spin-out check
          if (car.oilCooldown <= 0 && pointInPolygon(car.x, car.y, OIL_SLICK)) {
            car.spinTimer = 0.72;
            car.spinAngle = 0;
            car.oilCooldown = 1.9;
            spawnSparks(state, car.x, car.y, '#111111', 5);
            if (car.isPlayer) {
              sound.beep(190, 0.14, 'sawtooth', 0.06);
            }
          }

          // Track waypoints and Lap 1 -> 2 -> 3 finish line crossings
          advanceCarWaypointsAndLaps(car, aspect, state);
        }

        // Solid oriented-box car-to-car collision so cars collide crisply without overlapping
        resolveAllCarCollisions(state, aspect);
      };

      const render = () => {
        const { ctx } = surface;
        const { width, height } = surface.getSize();
        drawSuperSprintScene(ctx, width, height, state, 1);
      };

      const getProgress = () => {
        const player = state.cars[0];
        if (!player) return { progress: 0, completed: false };
        if (state.finished || player.completedLaps >= TOTAL_LAPS) {
          return { progress: 1, completed: state.finishTimer >= 0.35 };
        }
        const lapFrac = Math.min(0.99, player.nextWp / WAYPOINTS.length);
        return {
          progress: Math.max(0, Math.min(0.99, (player.completedLaps + lapFrac) / TOTAL_LAPS)),
          completed: false
        };
      };

      const unmount = () => {
        if (window.superSprintState === state) {
          window.superSprintState = null;
        }
        surface.destroy();
      };

      return { update, render, getProgress, unmount };
    }
  };
})();
