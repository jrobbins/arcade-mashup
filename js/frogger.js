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

  // Shared Frogger geometry matching Slide 14, 24, 25, 26
  const BAND_LEFT = 0.014;
  const BAND_W = 0.972;
  const TOP_BAR = { y: 0.005, h: 0.096 };
  const BOT_BAR = { y: 0.878, h: 0.096 };
  const LILY_W = 0.079;
  const LILY_BAYS = [0.132, 0.305, 0.478, 0.651, 0.824]; // 5 home lily pad centers

  // Shared animated frog silhouette (shaped clearly like a frog with bent muscular hind legs,
  // angled front arms, webbed feet, tapered torso, and bulging eyes — not a turtle!)
  function drawFrog(ctx, cx, cy, size, fill, angle = 0, hopArc = 0) {
    ctx.save();
    ctx.translate(cx, cy);
    ctx.rotate(angle);
    const scale = 1 + hopArc * 0.22;
    ctx.scale(scale, scale);

    const stretch = hopArc * 0.20;
    const s = size;

    // 1. Bent muscular hind legs (thighs angled out, calves folded back, webbed feet extending when hopping)
    for (const side of [-1, 1]) {
      const hipX = side * s * 0.15;
      const hipY = s * 0.20;
      const kneeX = side * s * (0.44 - hopArc * 0.08);
      const kneeY = s * (0.14 + hopArc * 0.22);
      const ankleX = side * s * (0.30 - hopArc * 0.06);
      const ankleY = s * (0.38 + stretch * 0.75);
      const footX = side * s * (0.46 - hopArc * 0.10);
      const footY = s * (0.46 + stretch * 1.15);

      // Thigh polygon
      drawPolygon(
        ctx,
        [
          [hipX, hipY - s * 0.09],
          [kneeX, kneeY - s * 0.08],
          [kneeX, kneeY + s * 0.10],
          [hipX, hipY + s * 0.10]
        ],
        fill,
        COLORS.strokeDark,
        1
      );
      // Calf + webbed foot
      drawPolygon(
        ctx,
        [
          [kneeX - side * s * 0.05, kneeY],
          [ankleX - side * s * 0.05, ankleY],
          [footX + side * s * 0.07, footY],
          [footX - side * s * 0.10, footY + s * 0.04],
          [ankleX + side * s * 0.05, ankleY + s * 0.02],
          [kneeX + side * s * 0.05, kneeY + s * 0.07]
        ],
        fill,
        COLORS.strokeDark,
        1
      );
    }

    // 2. Angled front arms reaching slightly forward & outward
    for (const side of [-1, 1]) {
      const shX = side * s * 0.18;
      const shY = -s * 0.14;
      const elbX = side * s * 0.38;
      const elbY = -s * (0.18 + hopArc * 0.08);
      const handX = side * s * 0.34;
      const handY = -s * (0.38 + hopArc * 0.12);
      drawPolygon(
        ctx,
        [
          [shX, shY - s * 0.06],
          [elbX, elbY - s * 0.05],
          [handX + side * s * 0.06, handY],
          [handX - side * s * 0.06, handY],
          [elbX - side * s * 0.07, elbY + s * 0.04],
          [shX, shY + s * 0.06]
        ],
        fill,
        COLORS.strokeDark,
        1
      );
    }

    // 3. Tapered pear-shaped frog body (wider shoulders, narrower waist, rounded snout)
    drawPolygon(
      ctx,
      [
        [0, -s * (0.45 + stretch * 0.18)],
        [s * 0.21, -s * 0.32],
        [s * 0.25, -s * 0.06],
        [s * 0.22, s * 0.22],
        [s * 0.10, s * 0.34],
        [-s * 0.10, s * 0.34],
        [-s * 0.22, s * 0.22],
        [-s * 0.25, -s * 0.06],
        [-s * 0.21, -s * 0.32]
      ],
      fill,
      COLORS.strokeDark,
      1.1
    );

    // 4. Two prominent bulging frog eyes near the front of the head
    const eyeR = Math.max(2.2, s * 0.085);
    const eyeY = -s * (0.28 + stretch * 0.10);
    for (const side of [-1, 1]) {
      const ex = side * s * 0.145;
      ctx.beginPath();
      ctx.arc(ex, eyeY, eyeR, 0, Math.PI * 2);
      ctx.fillStyle = COLORS.white;
      ctx.fill();
      ctx.strokeStyle = COLORS.strokeDark;
      ctx.lineWidth = 1;
      ctx.stroke();

      ctx.beginPath();
      ctx.arc(ex, eyeY - eyeR * 0.22, eyeR * 0.48, 0, Math.PI * 2);
      ctx.fillStyle = '#000000';
      ctx.fill();
    }

    ctx.restore();
  }

  function drawTopLilyBar(ctx, width, height, occupied, occupiedColor = COLORS.playerLime, waterColor = COLORS.tempestBlue) {
    const bx = BAND_LEFT * width;
    const bw = BAND_W * width;
    const by = TOP_BAR.y * height;
    const bh = TOP_BAR.h * height;
    const topGroundH = bh * 0.24;
    const bayTop = by + topGroundH;
    const bayBot = by + bh;

    // Dark green top ground spanning above and between the 5 lily pad bays
    drawPolygon(
      ctx,
      [[bx, by], [bx + bw, by], [bx + bw, bayBot], [bx, bayBot]],
      '#274E13',
      COLORS.strokeDark,
      1
    );

    const lw = LILY_W * width;
    for (let i = 0; i < LILY_BAYS.length; i++) {
      const lx = LILY_BAYS[i] * width - lw / 2;
      // Water-colored lily pad bay seamlessly opening into the river below
      ctx.fillStyle = waterColor;
      ctx.fillRect(lx, bayTop, lw, bayBot - bayTop + 1.5);

      // Bank outline along left, top, and right edges of the bay (open at bottom into river)
      ctx.beginPath();
      ctx.moveTo(lx, bayBot);
      ctx.lineTo(lx, bayTop);
      ctx.lineTo(lx + lw, bayTop);
      ctx.lineTo(lx + lw, bayBot);
      ctx.strokeStyle = COLORS.strokeDark;
      ctx.lineWidth = 1.1;
      ctx.stroke();

      if (occupied && occupied[i]) {
        const col = typeof occupied[i] === 'string' ? occupied[i] : occupiedColor;
        drawFrog(ctx, LILY_BAYS[i] * width, bayTop + (bayBot - bayTop) * 0.52, (bayBot - bayTop) * 0.86, col, 0, 0);
      }
    }
  }

  function drawBottomBank(ctx, width, height) {
    const bx = BAND_LEFT * width;
    const bw = BAND_W * width;
    const by = BOT_BAR.y * height;
    const bh = BOT_BAR.h * height;
    drawPolygon(
      ctx,
      [[bx, by], [bx + bw, by], [bx + bw, by + bh], [bx, by + bh]],
      COLORS.tempestWeb,
      COLORS.strokeDark,
      1
    );
  }

  function readFrogHopInput() {
    if (justPressed.ArrowUp || codeJustPressed.KeyW) return 'up';
    if (justPressed.ArrowDown || codeJustPressed.KeyS) return 'down';
    if (justPressed.ArrowLeft || codeJustPressed.KeyA) return 'left';
    if (justPressed.ArrowRight || codeJustPressed.KeyD) return 'right';
    return null;
  }

  window.ArcadeMashup.froggerShared = {
    BAND_LEFT,
    BAND_W,
    TOP_BAR,
    BOT_BAR,
    LILY_W,
    LILY_BAYS,
    drawFrog,
    drawTopLilyBar,
    drawBottomBank,
    readFrogHopInput
  };

  // 9 horizontal rows matching Slide 14
  const ROW_CENTERS = [
    0.062, // Row 0: Lily pads (centered inside water coves below dark green top bank)
    0.163, // Row 1: River (upper)
    0.274, // Row 2: River (lower)
    0.378, // Row 3: Middle grass median
    0.489, // Row 4: Road lane 1 (right)
    0.600, // Row 5: Road lane 2 (left)
    0.711, // Row 6: Road lane 3 (right)
    0.822, // Row 7: Road lane 4 (left)
    0.926  // Row 8: Bottom starting grass bank
  ];
  const LANE_H = 0.096;

  function createRiverItems() {
    return [
      // Row 1 (moves right): 2 brown logs + 2 green 3-turtle clusters
      { row: 1, type: 'turtles', x: 0.14, w: 0.145, speed: 0.095, divePhase: 0 },
      { row: 1, type: 'log', x: 0.39, w: 0.165, speed: 0.095, divePhase: 0 },
      { row: 1, type: 'turtles', x: 0.64, w: 0.145, speed: 0.095, divePhase: 2.8 },
      { row: 1, type: 'log', x: 0.87, w: 0.165, speed: 0.095, divePhase: 0 },
      // Row 2 (moves left): 2 brown logs + 2 green 3-turtle clusters
      { row: 2, type: 'log', x: 0.16, w: 0.165, speed: -0.085, divePhase: 0 },
      { row: 2, type: 'turtles', x: 0.39, w: 0.145, speed: -0.085, divePhase: 1.4 },
      { row: 2, type: 'log', x: 0.62, w: 0.165, speed: -0.085, divePhase: 0 },
      { row: 2, type: 'turtles', x: 0.87, w: 0.145, speed: -0.085, divePhase: 4.5 }
    ];
  }

  function createRoadCars() {
    // Cars in red (#FF0000), brown (#B45F06), and purple (#A64D79) matching updated Slide 14
    return [
      // Row 4 -> right
      { row: 4, x: 0.12, w: 0.105, speed: 0.17, color: COLORS.brightRed },
      { row: 4, x: 0.47, w: 0.105, speed: 0.17, color: COLORS.joustBrown },
      { row: 4, x: 0.80, w: 0.105, speed: 0.17, color: COLORS.ghostPurple },
      // Row 5 -> left
      { row: 5, x: 0.25, w: 0.105, speed: -0.19, color: COLORS.brightRed },
      { row: 5, x: 0.68, w: 0.105, speed: -0.19, color: COLORS.ghostPurple },
      // Row 6 -> right
      { row: 6, x: 0.11, w: 0.105, speed: 0.14, color: COLORS.brightRed },
      { row: 6, x: 0.44, w: 0.105, speed: 0.14, color: COLORS.joustBrown },
      { row: 6, x: 0.78, w: 0.105, speed: 0.14, color: COLORS.brightRed },
      // Row 7 -> left
      { row: 7, x: 0.30, w: 0.105, speed: -0.16, color: COLORS.ghostPurple },
      { row: 7, x: 0.79, w: 0.105, speed: -0.16, color: COLORS.brightRed }
    ];
  }

  function createInitialState() {
    return {
      occupied: [false, false, false, false, false],
      frog: {
        row: 8,
        x: 0.478,
        fromRow: 8,
        fromX: 0.478,
        toRow: 8,
        toX: 0.478,
        hopT: 1,
        angle: 0
      },
      riverItems: createRiverItems(),
      cars: createRoadCars(),
      bursts: [],
      winFlashTimer: 0,
      waterTime: 0
    };
  }

  function drawRiverWater(ctx, width, height, waterTime = 0) {
    const bx = BAND_LEFT * width;
    const bw = BAND_W * width;
    const riverTop = (TOP_BAR.y + TOP_BAR.h) * height;
    const riverBot = (ROW_CENTERS[3] - LANE_H / 2) * height;
    const riverH = riverBot - riverTop;

    // Single continuous river water body spanning seamlessly from top bank to middle grass median
    ctx.fillStyle = COLORS.tempestBlue;
    ctx.fillRect(bx, riverTop, bw, riverH);

    // Subtle drifting horizontal water ripple streaks for continuous water feel
    ctx.save();
    ctx.beginPath();
    ctx.rect(bx, riverTop, bw, riverH);
    ctx.clip();
    ctx.strokeStyle = 'rgba(255, 255, 255, 0.14)';
    ctx.lineWidth = Math.max(1.2, height * 0.0022);
    ctx.lineCap = 'round';
    const rippleRows = [0.16, 0.36, 0.56, 0.76, 0.90];
    for (let r = 0; r < rippleRows.length; r++) {
      const ry = riverTop + riverH * rippleRows[r];
      const dir = r % 2 === 0 ? 1 : -1;
      const drift = ((waterTime * 22 * dir + r * 97) % bw + bw) % bw;
      const segW = width * 0.045;
      const spacing = width * 0.16;
      for (let x = -spacing; x < bw + spacing; x += spacing) {
        const sx = bx + ((x + drift) % (bw + spacing)) - segW;
        ctx.beginPath();
        ctx.moveTo(sx, ry);
        ctx.quadraticCurveTo(sx + segW * 0.5, ry - 2.2, sx + segW, ry);
        ctx.stroke();
      }
    }
    ctx.restore();

    // Side and bottom border edges (top meets top bank & open water coves cleanly)
    ctx.beginPath();
    ctx.moveTo(bx, riverTop);
    ctx.lineTo(bx, riverBot);
    ctx.lineTo(bx + bw, riverBot);
    ctx.lineTo(bx + bw, riverTop);
    ctx.strokeStyle = COLORS.strokeDark;
    ctx.lineWidth = 1;
    ctx.stroke();
  }

  function drawLogCylinder(ctx, cx, cy, iw, ih) {
    const r = ih * 0.52;
    const endRx = Math.min(r * 0.54, iw * 0.11);
    const xLeft = cx - iw / 2 + endRx;
    const xRight = cx + iw / 2 - endRx;

    ctx.save();

    // Cylindrical shaded bark barrel (lighter sunlit top, rich brown mid, darker underside)
    const grad = ctx.createLinearGradient(0, cy - r, 0, cy + r);
    grad.addColorStop(0.0, '#D9822B');
    grad.addColorStop(0.28, '#C66F17');
    grad.addColorStop(0.62, COLORS.joustBrown);
    grad.addColorStop(1.0, '#6E3803');

    ctx.beginPath();
    ctx.ellipse(xLeft, cy, endRx, r, 0, Math.PI * 0.5, Math.PI * 1.5);
    ctx.lineTo(xRight, cy - r);
    ctx.ellipse(xRight, cy, endRx, r, 0, -Math.PI * 0.5, Math.PI * 0.5);
    ctx.closePath();
    ctx.fillStyle = grad;
    ctx.fill();
    ctx.strokeStyle = COLORS.strokeDark;
    ctx.lineWidth = 1.1;
    ctx.stroke();

    // Subtle curved bark grain lines running along the cylinder length
    ctx.strokeStyle = 'rgba(72, 34, 2, 0.42)';
    ctx.lineWidth = 1;
    const bodyW = xRight - xLeft;
    for (const [oy, x0Frac, x1Frac] of [
      [-0.45, 0.06, 0.62],
      [-0.08, 0.24, 0.88],
      [0.36, 0.10, 0.72]
    ]) {
      ctx.beginPath();
      ctx.moveTo(xLeft + bodyW * x0Frac, cy + r * oy);
      ctx.lineTo(xLeft + bodyW * x1Frac, cy + r * oy);
      ctx.stroke();
    }

    // Highlight sheen stripe near top of cylinder
    ctx.strokeStyle = 'rgba(255, 226, 173, 0.30)';
    ctx.lineWidth = Math.max(1.2, r * 0.14);
    ctx.beginPath();
    ctx.moveTo(xLeft + bodyW * 0.08, cy - r * 0.56);
    ctx.lineTo(xRight - bodyW * 0.10, cy - r * 0.56);
    ctx.stroke();

    // Elliptical cut-wood end cap on the right end to clearly read as a 3D cylinder
    ctx.beginPath();
    ctx.ellipse(xRight, cy, endRx, r, 0, 0, Math.PI * 2);
    ctx.fillStyle = '#E0AF70';
    ctx.fill();
    ctx.strokeStyle = COLORS.strokeDark;
    ctx.lineWidth = 1.1;
    ctx.stroke();

    // Concentric wood growth rings on the cut-wood end cap
    ctx.strokeStyle = '#9E6224';
    ctx.lineWidth = 0.9;
    ctx.beginPath();
    ctx.ellipse(xRight, cy, endRx * 0.58, r * 0.58, 0, 0, Math.PI * 2);
    ctx.stroke();
    ctx.beginPath();
    ctx.ellipse(xRight, cy, Math.max(1.2, endRx * 0.22), Math.max(1.2, r * 0.22), 0, 0, Math.PI * 2);
    ctx.stroke();

    ctx.restore();
  }

  function drawCarArrow(ctx, cx, cy, w, h, dir, color) {
    const hw = w / 2;
    const hh = h / 2;
    const d = dir >= 0 ? 1 : -1;

    // 4 black rounded tires protruding above & below the thicker car body
    const tireW = w * 0.24;
    const tireH = h * 0.24;
    const rearX = cx - d * hw * 0.56;
    const frontX = cx + d * hw * 0.24;
    for (const tx of [rearX, frontX]) {
      for (const ty of [cy - hh * 0.88, cy + hh * 0.88]) {
        const x0 = tx - tireW / 2;
        const y0 = ty - tireH / 2;
        drawPolygon(
          ctx,
          [
            [x0 + 2, y0],
            [x0 + tireW - 2, y0],
            [x0 + tireW, y0 + 2],
            [x0 + tireW, y0 + tireH - 2],
            [x0 + tireW - 2, y0 + tireH],
            [x0 + 2, y0 + tireH],
            [x0, y0 + tireH - 2],
            [x0, y0 + 2]
          ],
          '#000000',
          COLORS.strokeDark,
          0.9
        );
      }
    }

    // Thicker chunky arrow-shaped car body polygon (#FF0000, #B45F06, #A64D79)
    drawPolygon(
      ctx,
      [
        [cx - d * hw, cy - hh * 0.72],
        [cx + d * hw * 0.44, cy - hh * 0.72],
        [cx + d * hw * 0.44, cy - hh * 0.96],
        [cx + d * hw, cy],
        [cx + d * hw * 0.44, cy + hh * 0.96],
        [cx + d * hw * 0.44, cy + hh * 0.72],
        [cx - d * hw, cy + hh * 0.72]
      ],
      color || COLORS.brightRed,
      COLORS.strokeDark,
      1.1
    );

    // Subtle dark cabin windshield near the front to accentuate the thicker car silhouette
    drawPolygon(
      ctx,
      [
        [cx + d * hw * 0.08, cy - hh * 0.50],
        [cx + d * hw * 0.34, cy - hh * 0.42],
        [cx + d * hw * 0.34, cy + hh * 0.42],
        [cx + d * hw * 0.08, cy + hh * 0.50]
      ],
      'rgba(12, 52, 61, 0.55)',
      COLORS.strokeDark,
      0.8
    );
  }

  window.ArcadeMashup.slides.frogger = {
    id: 'frogger',
    title: 'Frogger',
    duration: DEFAULT_SLIDE_DURATION_SEC,
    transition: 'slide-from-right',
    transitionDuration: DEFAULT_TRANSITION_DURATION_SEC,
    stateVarName: 'froggerState',
    ROW_CENTERS,
    LANE_H,
    createRiverItems,
    createRoadCars,
    drawCarPolygon: drawCarArrow,
    drawLogCylinder,
    drawRiverWater,

    mount(mainEl, handoff) {
      if (!window.froggerState) {
        window.froggerState = createInitialState();
      }
      const state = window.froggerState;

      if (handoff || state.occupied[2]) {
        const fresh = createInitialState();
        if (handoff) {
          if (typeof handoff.frogX === 'number' && typeof handoff.frogRow === 'number') {
            const r = Math.max(3, Math.min(8, Math.round(handoff.frogRow)));
            const fx = Math.max(0.06, Math.min(0.94, handoff.frogX));
            fresh.frog.row = r;
            fresh.frog.x = fx;
            fresh.frog.fromRow = r;
            fresh.frog.fromX = fx;
            fresh.frog.toRow = r;
            fresh.frog.toX = fx;
            fresh.frog.hopT = 1;
          }
          if (Array.isArray(handoff.cars) && handoff.cars.length > 0) {
            fresh.cars = handoff.cars;
          }
          if (Array.isArray(handoff.riverItems) && handoff.riverItems.length > 0) {
            fresh.riverItems = handoff.riverItems;
          }
        }
        Object.assign(state, fresh);
      }

      const surface = createHiDPICanvas(mainEl);

      function spawnBurst(x, y, color, count = 8) {
        for (let i = 0; i < count; i++) {
          const a = (Math.PI * 2 * i) / count + Math.random() * 0.3;
          const spd = 0.08 + Math.random() * 0.12;
          state.bursts.push({
            x, y,
            vx: Math.cos(a) * spd,
            vy: Math.sin(a) * spd,
            life: 0.35,
            maxLife: 0.35,
            color
          });
        }
      }

      function resetFrog(burstColor = null) {
        const f = state.frog;
        if (burstColor) {
          spawnBurst(f.x, ROW_CENTERS[f.row], burstColor, 8);
          sound.beep(150, 0.18, 'sawtooth', 0.05);
        }
        f.row = 8;
        f.x = 0.478;
        f.fromRow = 8;
        f.fromX = 0.478;
        f.toRow = 8;
        f.toX = 0.478;
        f.hopT = 1;
        f.angle = 0;
      }

      function update(dt) {
        state.waterTime = (state.waterTime || 0) + dt;
        if (state.winFlashTimer > 0) {
          state.winFlashTimer = Math.max(0, state.winFlashTimer - dt);
          return;
        }

        // Move river logs & turtles
        for (let i = 0; i < state.riverItems.length; i++) {
          const item = state.riverItems[i];
          item.x += item.speed * dt;
          if (item.speed > 0 && item.x - item.w / 2 > 1.04) item.x = -item.w / 2 - 0.02;
          if (item.speed < 0 && item.x + item.w / 2 < -0.04) item.x = 1.02 + item.w / 2;
          if (item.type === 'turtles') {
            item.divePhase += dt * 1.1;
          }
        }

        // Move road cars
        for (let i = 0; i < state.cars.length; i++) {
          const c = state.cars[i];
          c.x += c.speed * dt;
          if (c.speed > 0 && c.x - c.w / 2 > 1.04) c.x = -c.w / 2 - 0.02;
          if (c.speed < 0 && c.x + c.w / 2 < -0.04) c.x = 1.02 + c.w / 2;
        }

        const f = state.frog;
        if (f.hopT < 1) {
          f.hopT = Math.min(1, f.hopT + dt / 0.14);
          f.x = f.fromX + (f.toX - f.fromX) * f.hopT;
          if (f.hopT >= 1) {
            f.row = f.toRow;
            f.x = f.toX;
            // Check Row 0 lily pad landing
            if (f.row === 0) {
              let landedBay = -1;
              for (let i = 0; i < LILY_BAYS.length; i++) {
                if (!state.occupied[i] && Math.abs(f.x - LILY_BAYS[i]) < LILY_W * 0.65) {
                  landedBay = i;
                  break;
                }
              }
              if (landedBay >= 0) {
                state.occupied[landedBay] = true;
                spawnBurst(LILY_BAYS[landedBay], ROW_CENTERS[0], COLORS.playerLime, 7);
                sound.beep(760, 0.12, 'triangle', 0.055);
                if (landedBay === 2) {
                  // Center lily pad reached -> completion criteria satisfied!
                  state.winFlashTimer = 0.25;
                  sound.beep(920, 0.18, 'triangle', 0.06);
                } else {
                  resetFrog(null);
                }
              } else {
                // Missed lily pad / hit dark bank -> seamless respawn
                resetFrog(COLORS.blue2);
              }
            }
          }
        } else {
          // Read hop input
          const dir = readFrogHopInput();
          if (dir) {
            let nr = f.row;
            let nx = f.x;
            if (dir === 'up' && f.row > 0) { nr -= 1; f.angle = 0; }
            else if (dir === 'down' && f.row < 8) { nr += 1; f.angle = Math.PI; }
            else if (dir === 'left') { nx = Math.max(0.04, f.x - 0.078); f.angle = -Math.PI / 2; }
            else if (dir === 'right') { nx = Math.min(0.96, f.x + 0.078); f.angle = Math.PI / 2; }

            if (nr !== f.row || nx !== f.x) {
              f.fromRow = f.row;
              f.fromX = f.x;
              f.toRow = nr;
              f.toX = nx;
              f.hopT = 0;
              sound.beep(460, 0.04, 'triangle', 0.035);
            }
          }

          // River riding / drowning check (Rows 1 and 2)
          if (f.row === 1 || f.row === 2) {
            let rider = null;
            for (let i = 0; i < state.riverItems.length; i++) {
              const item = state.riverItems[i];
              if (item.row !== f.row) continue;
              const submerged = item.type === 'turtles' && Math.sin(item.divePhase) < -0.82;
              if (!submerged && Math.abs(f.x - item.x) <= item.w * 0.52) {
                rider = item;
                break;
              }
            }
            if (rider) {
              f.x += rider.speed * dt;
              if (f.x < 0.02 || f.x > 0.98) {
                resetFrog(COLORS.blue2);
              }
            } else {
              resetFrog(COLORS.blue2);
            }
          }
        }

        // Road collision check (Rows 4..7)
        const curRow = f.hopT < 0.5 ? f.fromRow : f.toRow;
        if (curRow >= 4 && curRow <= 7) {
          for (let i = 0; i < state.cars.length; i++) {
            const c = state.cars[i];
            if (c.row === curRow && Math.abs(f.x - c.x) < c.w * 0.52 + 0.018) {
              resetFrog(COLORS.playerLime);
              break;
            }
          }
        }

        // Bursts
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

        const bx = BAND_LEFT * width;
        const bw = BAND_W * width;
        const lh = LANE_H * height;

        // Continuous river water spanning from top bank down to middle grass median
        drawRiverWater(ctx, width, height, state.waterTime || 0);

        // Dark green top ground with water-colored lily pad bays opening into the river
        drawTopLilyBar(ctx, width, height, state.occupied, COLORS.playerLime, COLORS.tempestBlue);

        // Middle safe median (Row 3, #93C47D)
        const midY = (ROW_CENTERS[3] - LANE_H / 2) * height;
        drawPolygon(ctx, [[bx, midY], [bx + bw, midY], [bx + bw, midY + lh], [bx, midY + lh]], COLORS.tempestWeb, COLORS.strokeDark, 1);

        // Grey highway lanes (Rows 4..7, #666666 matching updated Slide 14)
        for (const r of [4, 5, 6, 7]) {
          const ry = (ROW_CENTERS[r] - LANE_H / 2) * height;
          drawPolygon(ctx, [[bx, ry], [bx + bw, ry], [bx + bw, ry + lh], [bx, ry + lh]], '#666666', COLORS.strokeDark, 1);
        }

        // Bottom starting grass bank (Row 8)
        drawBottomBank(ctx, width, height);

        // River brown logs (#B45F06) & green turtles (#00FF00) matching Slide 14
        for (let i = 0; i < state.riverItems.length; i++) {
          const item = state.riverItems[i];
          const cy = ROW_CENTERS[item.row] * height;
          const cx = item.x * width;
          const iw = item.w * width;
          const ih = lh * 0.56;

          if (item.type === 'log') {
            // 3D cylindrical wooden log with shaded bark and cut-wood growth-ring end cap
            drawLogCylinder(ctx, cx, cy, iw, lh * 0.62);
          } else {
            // 3 green turtles with small legs, paddling flippers, heads, and oval shells (submerge smoothly)
            const diveVal = Math.sin(item.divePhase);
            const alpha = diveVal < -0.82 ? 0.18 : diveVal < -0.55 ? 0.55 : 1.0;
            const swimDir = item.speed >= 0 ? 1 : -1;
            const paddle = Math.sin(item.divePhase * 4.5) * 0.16;
            ctx.save();
            ctx.globalAlpha = alpha;
            for (const off of [-iw * 0.34, 0, iw * 0.34]) {
              const tx = cx + off;
              const rx = iw * 0.125;
              const ry = ih * 0.44;

              // 4 small turtle legs protruding from beneath the shell
              const legRx = rx * 0.34;
              const legRy = ry * 0.36;
              for (const lxSign of [-1, 1]) {
                for (const lySign of [-1, 1]) {
                  const legX = tx + lxSign * rx * 0.55 + paddle * rx * 0.3 * lySign;
                  const legY = cy + lySign * ry * 0.92;
                  ctx.beginPath();
                  ctx.ellipse(legX, legY, legRx, legRy, lxSign * lySign * 0.45, 0, Math.PI * 2);
                  ctx.fillStyle = COLORS.frogGreen;
                  ctx.fill();
                  ctx.strokeStyle = COLORS.strokeDark;
                  ctx.lineWidth = 0.9;
                  ctx.stroke();
                }
              }

              // Small turtle head pointing in swimming direction
              const headX = tx + swimDir * (rx + rx * 0.30);
              const headRx = rx * 0.38;
              const headRy = ry * 0.40;
              ctx.beginPath();
              ctx.ellipse(headX, cy, headRx, headRy, 0, 0, Math.PI * 2);
              ctx.fillStyle = COLORS.frogGreen;
              ctx.fill();
              ctx.strokeStyle = COLORS.strokeDark;
              ctx.lineWidth = 0.9;
              ctx.stroke();

              // Small tail at rear
              const tailX = tx - swimDir * (rx + rx * 0.16);
              drawPolygon(
                ctx,
                [
                  [tx - swimDir * rx * 0.85, cy - ry * 0.18],
                  [tailX, cy],
                  [tx - swimDir * rx * 0.85, cy + ry * 0.18]
                ],
                COLORS.frogGreen,
                COLORS.strokeDark,
                0.8
              );

              // Oval green turtle shell on top
              ctx.beginPath();
              ctx.ellipse(tx, cy, rx, ry, 0, 0, Math.PI * 2);
              ctx.fillStyle = COLORS.frogGreen;
              ctx.fill();
              ctx.strokeStyle = COLORS.strokeDark;
              ctx.lineWidth = 1;
              ctx.stroke();
            }
            ctx.restore();
          }
        }

        // Thicker multi-colored arrow cars with black tires on road lanes
        for (let i = 0; i < state.cars.length; i++) {
          const c = state.cars[i];
          drawCarArrow(ctx, c.x * width, ROW_CENTERS[c.row] * height, c.w * width, lh * 0.78, c.speed, c.color);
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

        // Yellow player frog
        const f = state.frog;
        const y0 = ROW_CENTERS[f.fromRow];
        const y1 = ROW_CENTERS[f.toRow];
        const fy = (y0 + (y1 - y0) * f.hopT) * height;
        const hopArc = f.hopT < 1 ? Math.sin(f.hopT * Math.PI) : 0;
        drawFrog(ctx, f.x * width, fy, lh * 0.92, COLORS.playerLime, f.angle, hopArc);

        if (state.winFlashTimer > 0) {
          ctx.save();
          ctx.fillStyle = `rgba(238, 255, 65, ${(state.winFlashTimer * 0.45).toFixed(3)})`;
          ctx.fillRect(bx, TOP_BAR.y * height, bw, TOP_BAR.h * height);
          ctx.restore();
        }
      }

      return {
        update,
        getProgress() {
          if (state.occupied[2]) {
            return { progress: 1, completed: state.winFlashTimer <= 0 };
          }
          const prog = Math.max(0, Math.min(0.90, ((8 - state.frog.row) / 8) * 0.90));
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
