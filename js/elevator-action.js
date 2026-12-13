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

  const TOP_OFFICE_FLOOR = 12;
  const ROOF_FLOOR = 13;
  const TOTAL_SECRETS = 3;
  const FLOOR_H_NORM = 0.326; // ~3 floors visible on screen at once matching Slide 29 (12, 11, 10)
  const BLDG_LEFT = 0.086;
  const BLDG_RIGHT = 0.855;
  const SHAFT_W = 0.096;
  const CAR_PARK_X = 0.27; // Parked sports car on the street on the LEFT side of the Floor 1 elevator

  // 3 staggered elevator shafts covering Rooftop (13) down to Floor 1
  const SHAFT_DEFS = [
    { id: 0, x: 0.467, minFloor: 8, maxFloor: ROOF_FLOOR, initFloor: ROOF_FLOOR },
    { id: 1, x: 0.255, minFloor: 4, maxFloor: 9, initFloor: 8 },
    { id: 2, x: 0.615, minFloor: 1, maxFloor: 5, initFloor: 4 }
  ];

  // Blue doors + 3 purple "Secret" doors across office floors (floors 12..2; Floor 1 lobby has NO doors or lamps!)
  const SECRET_DOOR_SPOTS = [
    { floor: 12, x: 0.165 },
    { floor: 7, x: 0.705 },
    { floor: 3, x: 0.165 }
  ];

  function createDoors() {
    const doors = [];
    const candidateXs = [0.165, 0.355, 0.545, 0.705];
    for (let f = 2; f <= TOP_OFFICE_FLOOR; f++) {
      for (let i = 0; i < candidateXs.length; i++) {
        const dx = candidateXs[i];
        // Skip any door that overlaps an active elevator shaft on this floor
        const hitsShaft = SHAFT_DEFS.some(
          (sh) => f >= sh.minFloor && f <= sh.maxFloor && Math.abs(dx - sh.x) < SHAFT_W * 0.92
        );
        if (!hitsShaft) {
          const isSecret = SECRET_DOOR_SPOTS.some((s) => s.floor === f && Math.abs(s.x - dx) < 0.01);
          doors.push({ floor: f, x: dx, openTimer: 0, isSecret, collected: false });
        }
      }
    }
    return doors;
  }

  function createLamps() {
    const lamps = [];
    // Every office floor (2..12) has a left-half lamp and a right-half lamp positioned clear of shafts
    for (let f = 2; f <= TOP_OFFICE_FLOOR; f++) {
      const leftCandidates = [0.27, 0.365, 0.175];
      const rightCandidates = [0.68, 0.725];
      for (const [side, cands] of [['left', leftCandidates], ['right', rightCandidates]]) {
        const chosenX = cands.find(
          (lx) => !SHAFT_DEFS.some((sh) => f >= sh.minFloor && f <= sh.maxFloor && Math.abs(lx - sh.x) < SHAFT_W * 0.75)
        );
        if (chosenX !== undefined) {
          lamps.push({ floor: f, x: chosenX, side, lit: true, flicker: 0 });
        }
      }
    }
    return lamps;
  }

  function createInitialElevatorState() {
    return {
      // Intro sequence: crouch on roof -> stand up -> walk into elevator -> descend to Floor 12
      introPhase: 'crouch', // 'crouch' | 'stand' | 'enter' | 'descend' | 'play'
      introTimer: 0.36,
      player: {
        x: 0.33,
        floor: ROOF_FLOOR,
        vx: 0,
        facing: 1,
        crouchFrac: 1, // 1 = crouched on rooftop at start, 0 = standing
        crouching: false,
        jumpH: 0, // normalized canvas height above current floor
        jumpVy: 0,
        walkPhase: 0,
        shootTimer: 0,
        shootCooldown: 0,
        inElevator: -1, // shaft index or -1
        inDoor: null, // door object if player is currently inside a room
        folderTimer: 0, // briefly holds a folder of secret papers after exiting a Secret room
        elevHoldDir: 0, // horizontal direction still held from boarding the elevator
        elevLockTimer: 0,
        elevReenterCooldown: 0,
        invulnTimer: 0
      },
      elevators: SHAFT_DEFS.map((sh) => ({
        ...sh,
        yFloor: sh.initFloor,
        targetFloor: null,
        vy: 0
      })),
      doors: createDoors(),
      lamps: createLamps(),
      enemies: [],
      bullets: [],
      bursts: [],
      secretsCollected: 0,
      missionIncompleteTimer: 0,
      spawnTimer: 1.4,
      camFloor: 12.15,
      reachedFloor1: false,
      finishDelay: 0
    };
  }

  function floorToScreenY(floorVal, camFloor, height) {
    return height * (0.58 + (camFloor - floorVal) * FLOOR_H_NORM);
  }

  // Draw sleek parked convertible sports car on Floor 1 street (also reused in getaway transition!)
  function drawSportsCar(ctx, cx, groundY, width, height, hasDriver = false, wheelSpin = 0) {
    const carW = width * 0.165;
    const carH = height * 0.095;
    const hw = carW / 2;
    const wheelR = carH * 0.32;
    const bodyBot = groundY - wheelR * 0.85;

    ctx.save();

    // Sleek low-slung yellow sports car body polygon matching Slide 29 speaker notes
    drawPolygon(
      ctx,
      [
        [cx - hw, bodyBot],
        [cx - hw * 0.96, bodyBot - carH * 0.42],
        [cx - hw * 0.65, bodyBot - carH * 0.56],
        [cx - hw * 0.25, bodyBot - carH * 0.56],
        [cx + hw * 0.05, bodyBot - carH * 0.86], // windshield top
        [cx + hw * 0.24, bodyBot - carH * 0.52], // hood base
        [cx + hw * 0.94, bodyBot - carH * 0.44], // front nose
        [cx + hw, bodyBot - carH * 0.14],
        [cx + hw * 0.96, bodyBot]
      ],
      COLORS.playerYellow,
      COLORS.strokeDark,
      1.2
    );

    // Side racing stripe along the yellow body
    drawPolygon(
      ctx,
      [
        [cx - hw * 0.92, bodyBot - carH * 0.24],
        [cx + hw * 0.82, bodyBot - carH * 0.24],
        [cx + hw * 0.82, bodyBot - carH * 0.15],
        [cx - hw * 0.92, bodyBot - carH * 0.15]
      ],
      COLORS.darkGrey,
      null,
      0
    );

    // Bright white headlight accent on nose
    drawPolygon(
      ctx,
      [
        [cx + hw * 0.86, bodyBot - carH * 0.38],
        [cx + hw * 0.98, bodyBot - carH * 0.36],
        [cx + hw * 0.98, bodyBot - carH * 0.24],
        [cx + hw * 0.86, bodyBot - carH * 0.26]
      ],
      COLORS.white,
      COLORS.strokeDark,
      0.8
    );

    // Angled blue glass windshield
    drawPolygon(
      ctx,
      [
        [cx + hw * 0.04, bodyBot - carH * 0.82],
        [cx + hw * 0.12, bodyBot - carH * 0.82],
        [cx + hw * 0.26, bodyBot - carH * 0.52],
        [cx + hw * 0.14, bodyBot - carH * 0.52]
      ],
      COLORS.blue4,
      COLORS.strokeDark,
      0.9
    );

    // Yellow spy driver visible in the open cockpit once jumped in!
    if (hasDriver) {
      const dx = cx - hw * 0.14;
      const dy = bodyBot - carH * 0.72;
      const hr = carH * 0.22;
      ctx.beginPath();
      ctx.arc(dx, dy, hr, 0, Math.PI * 2);
      ctx.fillStyle = COLORS.playerLime;
      ctx.fill();
      ctx.strokeStyle = COLORS.strokeDark;
      ctx.lineWidth = 1;
      ctx.stroke();
      // Spy fedora hat brim
      drawPolygon(
        ctx,
        [
          [dx - hr * 1.35, dy - hr * 0.55],
          [dx + hr * 1.35, dy - hr * 0.55],
          [dx + hr * 0.85, dy - hr * 1.15],
          [dx - hr * 0.85, dy - hr * 1.15]
        ],
        COLORS.playerLime,
        COLORS.strokeDark,
        0.9
      );
    }

    // Two dark wheels with spinning hubcaps
    for (const wx of [cx - hw * 0.58, cx + hw * 0.58]) {
      const wy = groundY - wheelR;
      ctx.beginPath();
      ctx.arc(wx, wy, wheelR, 0, Math.PI * 2);
      ctx.fillStyle = '#111111';
      ctx.fill();
      ctx.strokeStyle = COLORS.strokeDark;
      ctx.lineWidth = 1.2;
      ctx.stroke();

      ctx.beginPath();
      ctx.arc(wx, wy, wheelR * 0.45, 0, Math.PI * 2);
      ctx.fillStyle = COLORS.lightGrey;
      ctx.fill();

      // Rotating spoke line
      ctx.strokeStyle = '#333333';
      ctx.lineWidth = 1.4;
      ctx.beginPath();
      ctx.moveTo(wx + Math.cos(wheelSpin) * wheelR * 0.4, wy + Math.sin(wheelSpin) * wheelR * 0.4);
      ctx.lineTo(wx - Math.cos(wheelSpin) * wheelR * 0.4, wy - Math.sin(wheelSpin) * wheelR * 0.4);
      ctx.stroke();
    }

    ctx.restore();
  }

  // Draw spy agent character (yellow player #EEFF41 or red enemy agent #FF0000) with fedora, trenchcoat, legs, pistol & optional secret folder
  function drawSpyAgent(ctx, cx, groundY, h, facing, fillColor, walkPhase, crouchFrac, shooting, jumpH = 0, holdingFolder = false) {
    const f = facing >= 0 ? 1 : -1;
    const cr = Math.max(0, Math.min(1, crouchFrac));
    const headR = h * 0.115;
    const isPlayer = fillColor === COLORS.playerLime;
    const farColor = isPlayer ? '#C6D82A' : '#CC0000';

    const hipY = groundY - h * (0.42 - cr * 0.18);
    const shY = hipY - h * (0.31 - cr * 0.05);
    const headY = shY - headR * 1.15;
    const stride = jumpH > 0.005 ? h * 0.14 : Math.sin(walkPhase) * h * 0.14 * (1 - cr * 0.7);

    // Legs (bent nicely when crouching or jumping)
    const legW = Math.max(4, h * 0.095);
    const drawLeg = (hipOffX, kneeOffX, footOffX, col) => {
      const hx = cx + hipOffX;
      const kx = cx + kneeOffX;
      const ky = hipY + (groundY - hipY) * 0.52;
      const fx = cx + footOffX;
      const fy = groundY - h * 0.02;
      ctx.save();
      ctx.strokeStyle = col;
      ctx.lineWidth = legW;
      ctx.lineCap = 'round';
      ctx.lineJoin = 'round';
      ctx.beginPath();
      ctx.moveTo(hx, hipY);
      ctx.lineTo(kx, ky);
      ctx.lineTo(fx, fy);
      ctx.stroke();
      // Shoe
      drawPolygon(
        ctx,
        [[fx - f * h * 0.03, fy - h * 0.03], [fx + f * h * 0.12, fy - h * 0.02], [fx + f * h * 0.12, fy + h * 0.03], [fx - f * h * 0.04, fy + h * 0.03]],
        col,
        COLORS.strokeDark,
        0.8
      );
      ctx.restore();
    };

    drawLeg(-f * h * 0.04, -stride * 0.8 + f * cr * h * 0.08, -stride, farColor);

    // Spy trenchcoat / suit torso polygon
    drawPolygon(
      ctx,
      [
        [cx - h * 0.10, shY],
        [cx + h * 0.10, shY],
        [cx + h * 0.13, hipY + h * 0.06],
        [cx - h * 0.13, hipY + h * 0.06]
      ],
      fillColor,
      COLORS.strokeDark,
      1
    );

    drawLeg(f * h * 0.04, stride * 0.8 + f * cr * h * 0.12, stride, fillColor);

    // Head + classic spy fedora hat
    ctx.beginPath();
    ctx.arc(cx, headY, headR, 0, Math.PI * 2);
    ctx.fillStyle = fillColor;
    ctx.fill();
    ctx.strokeStyle = COLORS.strokeDark;
    ctx.lineWidth = 1;
    ctx.stroke();

    drawPolygon(
      ctx,
      [
        [cx - headR * 1.45, headY - headR * 0.45],
        [cx + headR * 1.45, headY - headR * 0.45],
        [cx + headR * 0.85, headY - headR * 1.20],
        [cx - headR * 0.85, headY - headR * 1.20]
      ],
      fillColor,
      COLORS.strokeDark,
      0.95
    );

    // Gun arm + pistol extended when aiming/shooting
    const armY = shY + h * 0.08;
    const armLen = shooting ? h * 0.25 : h * 0.16;
    const handX = cx + f * armLen;
    const handY = shooting ? armY : armY + h * 0.06;
    ctx.save();
    ctx.strokeStyle = fillColor;
    ctx.lineWidth = Math.max(3.5, h * 0.075);
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(cx + f * h * 0.05, armY);
    ctx.lineTo(handX, handY);
    ctx.stroke();
    ctx.restore();

    // Pistol barrel
    const gunLen = h * 0.13;
    const gunH = Math.max(2.5, h * 0.036);
    drawPolygon(
      ctx,
      [
        [handX, handY - gunH * 0.8],
        [handX + f * gunLen, handY - gunH * 0.8],
        [handX + f * gunLen, handY + gunH * 0.3],
        [handX, handY + gunH * 0.3]
      ],
      '#222222',
      COLORS.strokeDark,
      0.8
    );

    // Muzzle flash on shot
    if (shooting) {
      const fx = handX + f * (gunLen + h * 0.04);
      drawPolygon(
        ctx,
        [[fx, handY - h * 0.045], [fx + f * h * 0.07, handY], [fx, handY + h * 0.045]],
        COLORS.white,
        null,
        0
      );
    }

    // Briefly held folder of secret papers after exiting a purple "Secret" room!
    if (holdingFolder) {
      const fx = cx - f * h * 0.14;
      const fy = shY + h * 0.14;
      const fw = h * 0.15;
      const fh = h * 0.19;
      // Cream/manila folder cover
      drawPolygon(
        ctx,
        [
          [fx - fw * 0.5, fy - fh * 0.5],
          [fx + fw * 0.1, fy - fh * 0.5],
          [fx + fw * 0.25, fy - fh * 0.62],
          [fx + fw * 0.5, fy - fh * 0.62],
          [fx + fw * 0.5, fy + fh * 0.5],
          [fx - fw * 0.5, fy + fh * 0.5]
        ],
        COLORS.goldCity,
        COLORS.strokeDark,
        0.95
      );
      // White document pages peeking out top edge of folder
      drawPolygon(
        ctx,
        [
          [fx - fw * 0.36, fy - fh * 0.44],
          [fx + fw * 0.36, fy - fh * 0.44],
          [fx + fw * 0.36, fy - fh * 0.26],
          [fx - fw * 0.36, fy - fh * 0.26]
        ],
        COLORS.white,
        COLORS.strokeDark,
        0.7
      );
    }
  }

  function drawElevatorActionScene(ctx, width, height, state, opts = {}) {
    const {
      carXOverride = null,
      hidePlayer = false,
      carHasDriver = false,
      wheelSpin = 0,
      alpha = 1
    } = opts;
    if (alpha <= 0.01) return;

    ctx.save();
    ctx.globalAlpha = alpha;

    const camFloor = state.camFloor;
    const floorH = height * FLOOR_H_NORM;
    const slabH = height * 0.042;
    const wallW = width * 0.028;
    const bLeft = width * BLDG_LEFT;
    const bRight = width * BLDG_RIGHT;
    const bInnerL = bLeft + wallW;
    const bInnerR = bRight - wallW;

    // 1. Draw visible floors (from Floor 1 up to Floor 12 + Rooftop 13)
    const minVisFloor = Math.max(1, Math.floor(camFloor - 2.3));
    const maxVisFloor = Math.min(ROOF_FLOOR, Math.ceil(camFloor + 2.3));

    for (let f = minVisFloor; f <= maxVisFloor; f++) {
      const floorY = floorToScreenY(f, camFloor, height);
      const ceilY = floorY - floorH;

      if (f === ROOF_FLOOR) {
        // Rooftop parapet & elevator penthouse housing above Floor 12
        drawPolygon(
          ctx,
          [[bLeft, floorY], [bRight, floorY], [bRight, floorY + slabH], [bLeft, floorY + slabH]],
          COLORS.lightGrey,
          COLORS.strokeDark,
          1
        );
        // Penthouse machinery housing over Shaft 0
        const sh0 = SHAFT_DEFS[0];
        const phX = (sh0.x - SHAFT_W * 0.65) * width;
        const phW = SHAFT_W * 1.30 * width;
        const phH = floorH * 0.72;
        drawPolygon(
          ctx,
          [[phX, floorY - phH], [phX + phW, floorY - phH], [phX + phW, floorY], [phX, floorY]],
          COLORS.bgSidebar,
          COLORS.strokeDark,
          1.1
        );
        continue;
      }

      // Hallway wall background (#76A5AF matching Slide 29; darker lobby shade on Floor 1)
      const wallCol = f === 1 ? '#58828B' : COLORS.cubeSide;
      const rightEdge = f === 1 ? width * 0.99 : bInnerR;
      drawPolygon(
        ctx,
        [[bInnerL, ceilY + slabH], [rightEdge, ceilY + slabH], [rightEdge, floorY], [bInnerL, floorY]],
        wallCol,
        COLORS.strokeDark,
        0.9
      );

      // Floor slab (#EEEEEE light grey matching Slide 29; extends out onto street on Floor 1!)
      const slabRight = f === 1 ? width : bRight;
      drawPolygon(
        ctx,
        [[bLeft, floorY], [slabRight, floorY], [slabRight, floorY + slabH], [bLeft, floorY + slabH]],
        COLORS.lightGrey,
        COLORS.strokeDark,
        1
      );

      // Outer left wall (and outer right wall on floors 2..12; Floor 1 opens to street!)
      drawPolygon(
        ctx,
        [[bLeft, ceilY], [bInnerL, ceilY], [bInnerL, floorY + slabH], [bLeft, floorY + slabH]],
        COLORS.lightGrey,
        COLORS.strokeDark,
        1
      );
      if (f > 1) {
        drawPolygon(
          ctx,
          [[bInnerR, ceilY], [bRight, ceilY], [bRight, floorY + slabH], [bInnerR, floorY + slabH]],
          COLORS.lightGrey,
          COLORS.strokeDark,
          1
        );
      }

      // Dark floor number plaque on right side ('12'..'1' matching Slide 29!)
      const plW = width * 0.056;
      const plH = height * 0.064;
      const plX = bInnerR - plW - width * 0.012;
      const plY = ceilY + slabH + height * 0.014;
      drawPolygon(
        ctx,
        [[plX, plY], [plX + plW, plY], [plX + plW, plY + plH], [plX, plY + plH]],
        COLORS.bgSidebar,
        COLORS.strokeDark,
        1
      );
      ctx.font = `700 ${Math.round(Math.max(13, plH * 0.56))}px 'Roboto Mono', monospace`;
      ctx.fillStyle = COLORS.white;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(String(f), plX + plW / 2, plY + plH / 2 + 1);
    }

    // 2. Blue office doors & purple "Secret" doors on floors 2..12 (Floor 1 has NO doors!)
    for (let i = 0; i < state.doors.length; i++) {
      const d = state.doors[i];
      if (d.floor < minVisFloor || d.floor > maxVisFloor) continue;
      const floorY = floorToScreenY(d.floor, camFloor, height);
      const dw = width * 0.068;
      const dh = floorH * 0.65;
      const dx = d.x * width - dw / 2;
      const dy = floorY - dh;
      const isActiveSecret = d.isSecret && !d.collected;
      const doorColor = isActiveSecret ? COLORS.ghostPurple : '#0B5394';

      if (d.openTimer > 0) {
        // Partially open door blocks bullets! Dark doorway recess + angled open door trapezoid
        drawPolygon(ctx, [[dx, dy], [dx + dw, dy], [dx + dw, floorY], [dx, floorY]], COLORS.bgSidebar, COLORS.strokeDark, 1);
        drawPolygon(
          ctx,
          [[dx + dw, dy], [dx + dw + dw * 0.52, dy + dh * 0.08], [dx + dw + dw * 0.52, floorY - dh * 0.08], [dx + dw, floorY]],
          doorColor,
          COLORS.strokeDark,
          1
        );
      } else {
        drawPolygon(ctx, [[dx, dy], [dx + dw, dy], [dx + dw, floorY], [dx, floorY]], doorColor, COLORS.strokeDark, 1);
        // Tiny white vertical doorknob
        ctx.fillStyle = COLORS.white;
        ctx.fillRect(dx + dw * 0.82, dy + dh * 0.48, Math.max(2.5, dw * 0.07), dh * 0.11);
        if (isActiveSecret) {
          ctx.save();
          ctx.font = `700 ${Math.round(Math.max(10, dw * 0.21))}px 'Roboto Mono', monospace`;
          ctx.fillStyle = COLORS.white;
          ctx.textAlign = 'center';
          ctx.textBaseline = 'middle';
          ctx.fillText('Secret', dx + dw * 0.46, dy + dh * 0.24);
          ctx.restore();
        }
      }
    }

    // 3. Ceiling lamps on floors 2..12 (Floor 1 has NO lamps!)
    for (let i = 0; i < state.lamps.length; i++) {
      const lp = state.lamps[i];
      if (lp.floor < minVisFloor || lp.floor > maxVisFloor) continue;
      const floorY = floorToScreenY(lp.floor, camFloor, height);
      const ceilY = floorY - floorH + slabH;
      const lx = lp.x * width;
      const domeR = width * 0.025;
      ctx.beginPath();
      ctx.arc(lx, ceilY, domeR, 0, Math.PI, false);
      ctx.closePath();
      ctx.fillStyle = lp.lit ? COLORS.lightGrey : COLORS.strokeDark;
      ctx.fill();
      ctx.strokeStyle = COLORS.strokeDark;
      ctx.lineWidth = 1;
      ctx.stroke();
      if (lp.lit) {
        ctx.beginPath();
        ctx.arc(lx, ceilY + domeR * 0.55, domeR * 0.28, 0, Math.PI * 2);
        ctx.fillStyle = COLORS.goldCity;
        ctx.fill();
      } else {
        // Shot-out lamp darkens that half of the floor!
        const midX = width * 0.467;
        const darkX = lp.side === 'left' ? bInnerL : midX;
        const darkW = lp.side === 'left' ? (midX - bInnerL) : (bInnerR - midX);
        ctx.save();
        ctx.fillStyle = 'rgba(4, 15, 22, 0.72)';
        ctx.fillRect(darkX, ceilY, darkW, floorY - ceilY);
        ctx.restore();
      }
    }

    // 4. Vertical elevator shafts, cables, and moving pink/teal elevator cabs matching Slide 29
    for (let i = 0; i < state.elevators.length; i++) {
      const el = state.elevators[i];
      const sx = (el.x - SHAFT_W / 2) * width;
      const sw = SHAFT_W * width;
      const topY = floorToScreenY(el.maxFloor, camFloor, height) - floorH * 0.88;
      const botY = floorToScreenY(el.minFloor, camFloor, height) + slabH;

      // Dark shaft background cavity
      ctx.fillStyle = '#0B2B34';
      ctx.fillRect(sx, topY, sw, botY - topY);
      ctx.strokeStyle = COLORS.strokeDark;
      ctx.lineWidth = 1.2;
      ctx.strokeRect(sx, topY, sw, botY - topY);

      // Elevator cable from shaft top down to cab roof
      const cabBotY = floorToScreenY(el.yFloor, camFloor, height);
      const cabH = floorH * 0.88;
      const cabTopY = cabBotY - cabH;
      const trimH = height * 0.034;

      ctx.fillStyle = COLORS.lightGrey;
      ctx.fillRect(el.x * width - 2.5, topY, 5, Math.max(0, cabTopY - topY));

      // Elevator cab interior (#EA9999 salmon pink matching Slide 29)
      drawPolygon(
        ctx,
        [[sx + 2, cabTopY + trimH], [sx + sw - 2, cabTopY + trimH], [sx + sw - 2, cabBotY], [sx + 2, cabBotY]],
        '#EA9999',
        COLORS.strokeDark,
        1
      );
      // Bright teal elevator roof & floor bars (#0097A7 matching Slide 29)
      drawPolygon(
        ctx,
        [[sx + 1, cabTopY], [sx + sw - 1, cabTopY], [sx + sw - 1, cabTopY + trimH], [sx + 1, cabTopY + trimH]],
        COLORS.accentTeal,
        COLORS.strokeDark,
        1
      );
      drawPolygon(
        ctx,
        [[sx + 1, cabBotY - trimH * 0.75], [sx + sw - 1, cabBotY - trimH * 0.75], [sx + sw - 1, cabBotY + trimH * 0.25], [sx + 1, cabBotY + trimH * 0.25]],
        COLORS.accentTeal,
        COLORS.strokeDark,
        1
      );
    }

    // 5. Parked sports car on Floor 1 lobby/street!
    if (minVisFloor <= 1) {
      const f1Y = floorToScreenY(1, camFloor, height);
      const carX = (carXOverride !== null ? carXOverride : CAR_PARK_X) * width;
      drawSportsCar(ctx, carX, f1Y, width, height, carHasDriver, wheelSpin);
    }

    // 6. Red enemy spy agents
    const agentH = floorH * 0.62;
    for (let i = 0; i < state.enemies.length; i++) {
      const e = state.enemies[i];
      if (e.floor < minVisFloor - 1 || e.floor > maxVisFloor + 1) continue;
      const ey = floorToScreenY(e.floor, camFloor, height);
      drawSpyAgent(
        ctx,
        e.x * width,
        ey,
        agentH,
        e.facing,
        COLORS.brightRed,
        e.walkPhase,
        e.crouching ? 1 : 0,
        e.shootTimer > 0,
        0
      );
    }

    // 7. Yellow player spy character (hidden while inside a room!)
    if (!hidePlayer && !(state.player && state.player.inDoor)) {
      const p = state.player;
      const blinkOff = p.invulnTimer > 0 && Math.floor(p.invulnTimer * 16) % 2 === 0;
      if (!blinkOff) {
        const py = floorToScreenY(p.floor, camFloor, height) - p.jumpH * height;
        drawSpyAgent(
          ctx,
          p.x * width,
          py,
          agentH,
          p.facing,
          COLORS.playerLime,
          p.walkPhase,
          p.crouchFrac,
          p.shootTimer > 0,
          p.jumpH,
          (p.folderTimer || 0) > 0
        );
      }
    }

    // 8. Slow jumpable bullets
    for (let i = 0; i < state.bullets.length; i++) {
      const b = state.bullets[i];
      const by = floorToScreenY(b.floor, camFloor, height) - b.hOffset * height;
      const bx = b.x * width;
      const bw = Math.max(8, width * 0.011);
      const bh = Math.max(3.5, height * 0.009);
      drawPolygon(
        ctx,
        [[bx - bw / 2, by - bh / 2], [bx + bw / 2, by - bh / 2], [bx + bw / 2, by + bh / 2], [bx - bw / 2, by + bh / 2]],
        b.fromPlayer ? COLORS.playerLime : COLORS.white,
        COLORS.strokeDark,
        0.8
      );
    }

    // 9. Sparks & bursts
    for (let i = 0; i < state.bursts.length; i++) {
      const br = state.bursts[i];
      const by = floorToScreenY(br.floor, camFloor, height) - br.hOffset * height;
      const bx = br.x * width;
      const a = Math.max(0, br.life / br.maxLife);
      const r = height * 0.014 * a;
      ctx.save();
      ctx.globalAlpha = alpha * a;
      drawPolygon(
        ctx,
        [[bx, by - r], [bx + r, by], [bx, by + r], [bx - r, by]],
        br.color,
        null,
        0
      );
      ctx.restore();
    }

    // 10. Top-left control hint badge ("Up: Open door") matching Slide 29
    {
      const hintX = width * 0.026;
      const hintY = height * 0.012;
      const hintW = width * 0.245;
      const hintH = height * 0.078;
      drawPolygon(
        ctx,
        [[hintX, hintY], [hintX + hintW, hintY], [hintX + hintW, hintY + hintH], [hintX, hintY + hintH]],
        COLORS.bgSidebar,
        COLORS.accentTeal,
        1.4
      );
      ctx.font = `600 ${Math.round(Math.max(13, Math.min(hintW * 0.088, hintH * 0.44)))}px 'Roboto Mono', monospace`;
      ctx.fillStyle = COLORS.white;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText('Up: Open door', hintX + hintW / 2, hintY + hintH / 2 + 1);
    }

    // 11. "Mission: Incomplete" banner when attempting to ride to Floor 1 before collecting all 3 Secret documents
    if ((state.missionIncompleteTimer || 0) > 0) {
      const mw = width * 0.46;
      const mh = height * 0.11;
      const mx = (width - mw) / 2;
      const my = height * 0.12;
      drawPolygon(
        ctx,
        [[mx, my], [mx + mw, my], [mx + mw, my + mh], [mx, my + mh]],
        COLORS.bgSidebar,
        COLORS.playerLime,
        2.5
      );
      ctx.font = `700 ${Math.round(Math.max(18, Math.min(mw * 0.075, mh * 0.45)))}px 'Roboto Mono', monospace`;
      ctx.fillStyle = COLORS.playerLime;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText('Mission: Incomplete', width / 2, my + mh / 2 + 1);
    }

    ctx.restore();
  }

  window.ArcadeMashup.slides.elevatorAction = {
    id: 'elevator-action',
    title: 'Elevator Action',
    duration: DEFAULT_SLIDE_DURATION_SEC,
    transition: 'slide-from-right',
    transitionDuration: DEFAULT_TRANSITION_DURATION_SEC,
    stateVarName: 'elevatorActionState',
    TOP_OFFICE_FLOOR,
    ROOF_FLOOR,
    TOTAL_SECRETS,
    FLOOR_H_NORM,
    CAR_PARK_X,
    SHAFT_DEFS,
    createInitialElevatorState,
    floorToScreenY,
    drawSportsCar,
    drawSpyAgent,
    drawElevatorActionScene,

    mount(mainEl, handoff) {
      if (
        !window.elevatorActionState ||
        handoff ||
        window.elevatorActionState.reachedFloor1
      ) {
        window.elevatorActionState = createInitialElevatorState();
      }
      const state = window.elevatorActionState;
      const surface = createHiDPICanvas(mainEl);

      function spawnBurst(x, floor, hOffset, color, count = 8) {
        for (let i = 0; i < count; i++) {
          const a = (Math.PI * 2 * i) / count + Math.random() * 0.4;
          const spd = 0.08 + Math.random() * 0.14;
          state.bursts.push({
            x,
            floor,
            hOffset,
            vx: Math.cos(a) * spd,
            vy: Math.sin(a) * 0.16,
            life: 0.34,
            maxLife: 0.34,
            color
          });
        }
      }

      function respawnPlayerOnFloor() {
        const p = state.player;
        spawnBurst(p.x, p.floor, 0.08, COLORS.playerLime, 9);
        sound.beep(150, 0.18, 'sawtooth', 0.055);
        p.invulnTimer = 1.5;
        p.jumpH = 0;
        p.jumpVy = 0;
        p.crouching = false;
        p.crouchFrac = 0;
        // Clear bullets dangerously close to player
        state.bullets = state.bullets.filter((b) => b.fromPlayer || Math.abs(b.x - p.x) > 0.18 || Math.abs(b.floor - p.floor) > 0.4);
      }

      function spawnEnemyNearPlayer() {
        const pFloor = Math.round(state.player.floor);
        // Pick a closed blue door on player's floor or 1 floor below (never Floor 1!)
        const candidates = state.doors.filter(
          (d) =>
            d.floor >= 2 &&
            d.floor <= TOP_OFFICE_FLOOR &&
            (d.floor === pFloor || d.floor === pFloor - 1) &&
            Math.abs(d.x - state.player.x) > 0.16
        );
        if (candidates.length === 0) return;
        const door = candidates[Math.floor(Math.random() * candidates.length)];
        door.openTimer = 0.75;
        state.enemies.push({
          x: door.x,
          floor: door.floor,
          facing: state.player.x >= door.x ? 1 : -1,
          walkPhase: 0,
          crouching: false,
          shootTimer: 0,
          fireCooldown: 0.75 + Math.random() * 0.9,
          aiTimer: 0.4 + Math.random() * 0.5
        });
      }

      function update(dt) {
        const p = state.player;
        p.shootTimer = Math.max(0, p.shootTimer - dt);
        p.shootCooldown = Math.max(0, p.shootCooldown - dt);
        p.invulnTimer = Math.max(0, p.invulnTimer - dt);
        p.folderTimer = Math.max(0, (p.folderTimer || 0) - dt);
        p.elevLockTimer = Math.max(0, (p.elevLockTimer || 0) - dt);
        p.elevReenterCooldown = Math.max(0, (p.elevReenterCooldown || 0) - dt);
        state.missionIncompleteTimer = Math.max(0, (state.missionIncompleteTimer || 0) - dt);

        // Update door open timers
        for (let i = 0; i < state.doors.length; i++) {
          if (state.doors[i].openTimer > 0) {
            state.doors[i].openTimer = Math.max(0, state.doors[i].openTimer - dt);
          }
        }

        // Smooth camera follow
        const targetCam = Math.max(2.05, Math.min(12.2, p.floor));
        state.camFloor += (targetCam - state.camFloor) * Math.min(1, dt * 6.5);

        if (state.reachedFloor1) {
          state.finishDelay = Math.max(0, state.finishDelay - dt);
          return;
        }

        // Automated Rooftop Intro Sequence:
        // crouch on roof -> stand up -> walk into elevator -> descend automatically to Floor 12!
        if (state.introPhase !== 'play') {
          const el0 = state.elevators[0];
          if (state.introPhase === 'crouch') {
            p.crouchFrac = 1;
            state.introTimer -= dt;
            if (state.introTimer <= 0) {
              state.introPhase = 'stand';
              state.introTimer = 0.28;
            }
          } else if (state.introPhase === 'stand') {
            state.introTimer -= dt;
            p.crouchFrac = Math.max(0, state.introTimer / 0.28);
            if (state.introTimer <= 0) {
              p.crouchFrac = 0;
              state.introPhase = 'enter';
            }
          } else if (state.introPhase === 'enter') {
            p.facing = 1;
            p.x += 0.30 * dt;
            p.walkPhase += dt * 13;
            if (p.x >= el0.x) {
              p.x = el0.x;
              p.inElevator = 0;
              state.introPhase = 'descend';
              sound.beep(320, 0.08, 'triangle', 0.035);
            }
          } else if (state.introPhase === 'descend') {
            el0.yFloor -= 1.85 * dt;
            if (el0.yFloor <= TOP_OFFICE_FLOOR) {
              el0.yFloor = TOP_OFFICE_FLOOR;
              p.floor = TOP_OFFICE_FLOOR;
              state.introPhase = 'play';
              sound.beep(520, 0.07, 'triangle', 0.04);
            } else {
              p.floor = el0.yFloor;
            }
          }
          return;
        }

        // Player Controls
        const leftDown = keys.ArrowLeft || codeDown.KeyA;
        const rightDown = keys.ArrowRight || codeDown.KeyD;
        const upDown = keys.ArrowUp || codeDown.KeyW;
        const downDown = keys.ArrowDown || codeDown.KeyS;
        const upJust = justPressed.ArrowUp || codeJustPressed.KeyW;

        if (p.inDoor) {
          // Player is inside a room until pressing Up again to come out!
          if (upJust) {
            const d = p.inDoor;
            d.openTimer = 0.50;
            p.inDoor = null;
            p.x = d.x;
            p.floor = d.floor;
            if (d.isSecret && !d.collected) {
              d.collected = true;
              state.secretsCollected = (state.secretsCollected || 0) + 1;
              p.folderTimer = 1.8; // Briefly show spy holding folder of secret papers!
              spawnBurst(d.x, d.floor, 0.14, COLORS.goldCity, 10);
              sound.beep(780, 0.08, 'triangle', 0.05);
              sound.beep(1040, 0.12, 'triangle', 0.055);
            } else {
              sound.beep(420, 0.05, 'triangle', 0.035);
            }
          }
        } else if (p.inElevator >= 0) {
          const el = state.elevators[p.inElevator];
          p.crouching = false;
          p.crouchFrac = 0;
          p.jumpH = 0;
          p.jumpVy = 0;

          // Clear entry hold latch once the player releases the entry key or starts riding Up/Down
          if (p.elevHoldDir === 1 && !rightDown) p.elevHoldDir = 0;
          if (p.elevHoldDir === -1 && !leftDown) p.elevHoldDir = 0;

          // Floor 1 is locked until all 3 secret documents have been collected!
          const allSecretsCollected = (state.secretsCollected || 0) >= TOTAL_SECRETS;
          const effectiveMinFloor = el.minFloor === 1 && !allSecretsCollected ? 2 : el.minFloor;

          // Ride elevator Up/Down smoothly within allowed shaft bounds
          const elevSpeed = 2.65;
          if (downDown) {
            if (el.yFloor > effectiveMinFloor) {
              el.yFloor = Math.max(effectiveMinFloor, el.yFloor - elevSpeed * dt);
              el.targetFloor = null;
              p.elevHoldDir = 0;
              p.elevLockTimer = 0;
            } else if (el.minFloor === 1 && !allSecretsCollected && el.yFloor <= 2.05) {
              // Attempted to go to Floor 1 too soon -> show "Mission: Incomplete"!
              if (state.missionIncompleteTimer <= 0.1) {
                sound.beep(180, 0.14, 'sawtooth', 0.05);
              }
              state.missionIncompleteTimer = 2.0;
            }
          } else if (upDown && el.yFloor < el.maxFloor) {
            el.yFloor = Math.min(el.maxFloor, el.yFloor + elevSpeed * dt);
            el.targetFloor = null;
            p.elevHoldDir = 0;
            p.elevLockTimer = 0;
          } else {
            // Gently snap toward nearest floor when neither Up nor Down is held
            const nearest = Math.max(effectiveMinFloor, Math.round(el.yFloor));
            const diff = nearest - el.yFloor;
            if (Math.abs(diff) < 0.015) el.yFloor = nearest;
            else el.yFloor += Math.sign(diff) * Math.min(Math.abs(diff), elevSpeed * 0.85 * dt);
          }
          p.floor = el.yFloor;
          p.x = el.x;

          // Exit elevator only on a fresh Left/Right press (never on the same continuous hold used to step in!)
          const nearFloor = Math.round(el.yFloor);
          const wantExitLeft = leftDown && p.elevHoldDir !== -1;
          const wantExitRight = rightDown && p.elevHoldDir !== 1;
          if (
            (wantExitLeft || wantExitRight) &&
            p.elevLockTimer <= 0 &&
            Math.abs(el.yFloor - nearFloor) < 0.24 &&
            nearFloor <= TOP_OFFICE_FLOOR
          ) {
            el.yFloor = nearFloor;
            p.floor = nearFloor;
            p.inElevator = -1;
            p.facing = wantExitRight ? 1 : -1;
            p.x = el.x + p.facing * (SHAFT_W * 0.56);
            p.elevReenterCooldown = 0.14;
          }

          // Reached Floor 1 inside Shaft 2 (only possible once all 3 secret documents collected) -> complete!
          if (el.minFloor === 1 && allSecretsCollected && el.yFloor <= 1.04) {
            el.yFloor = 1;
            p.floor = 1;
            p.inElevator = -1;
            p.x = el.x - SHAFT_W * 0.56;
            p.facing = -1;
            state.reachedFloor1 = true;
            state.finishDelay = 0.14;
            sound.beep(780, 0.14, 'triangle', 0.055);
            return;
          }
        } else {
          // On a hallway floor
          const curFloor = Math.round(p.floor);
          p.floor = curFloor;

          // Up arrow: open & enter a nearby door, summon a nearby elevator, OR jump over slow bullets!
          if (upJust && p.jumpH <= 0.001) {
            // 1. Check if standing near any door on this floor -> open door and go inside!
            const nearDoor = state.doors.find(
              (d) => d.floor === curFloor && Math.abs(p.x - d.x) < 0.044
            );
            if (nearDoor) {
              nearDoor.openTimer = 0.50;
              p.inDoor = nearDoor;
              p.x = nearDoor.x;
              p.crouching = false;
              p.crouchFrac = 0;
              sound.beep(460, 0.05, 'triangle', 0.04);
            } else {
              // 2. Check if standing next to a shaft to summon its elevator
              let summoned = false;
              for (let i = 0; i < state.elevators.length; i++) {
                const el = state.elevators[i];
                if (curFloor >= el.minFloor && curFloor <= el.maxFloor && Math.abs(p.x - el.x) < SHAFT_W * 0.95 && Math.abs(el.yFloor - curFloor) > 0.25) {
                  el.targetFloor = curFloor;
                  summoned = true;
                  sound.beep(420, 0.05, 'triangle', 0.035);
                }
              }
              if (!summoned) {
                p.jumpVy = 0.72;
                p.crouching = false;
                sound.beep(480, 0.06, 'triangle', 0.04);
              }
            }
          }

          // Down arrow: summon nearby shaft cab if not aligned, otherwise crouch/duck!
          if (downDown && p.jumpH <= 0.001) {
            for (let i = 0; i < state.elevators.length; i++) {
              const el = state.elevators[i];
              if (curFloor >= el.minFloor && curFloor <= el.maxFloor && Math.abs(p.x - el.x) < SHAFT_W * 0.95 && Math.abs(el.yFloor - curFloor) > 0.25) {
                el.targetFloor = curFloor;
              }
            }
            p.crouching = true;
          } else {
            p.crouching = false;
          }
          p.crouchFrac += ((p.crouching ? 1 : 0) - p.crouchFrac) * Math.min(1, dt * 16);

          // Jump vertical physics (clears slow bullets cleanly!)
          if (p.jumpH > 0 || p.jumpVy !== 0) {
            p.jumpH += p.jumpVy * dt;
            p.jumpVy -= 1.65 * dt;
            if (p.jumpH <= 0) {
              p.jumpH = 0;
              p.jumpVy = 0;
            }
          }

          // Horizontal walking along floor
          const walkSpd = p.crouching ? 0 : 0.24;
          let nextX = p.x;
          if (leftDown) {
            p.facing = -1;
            nextX -= walkSpd * dt;
            if (walkSpd > 0) p.walkPhase += dt * 13;
          } else if (rightDown) {
            p.facing = 1;
            nextX += walkSpd * dt;
            if (walkSpd > 0) p.walkPhase += dt * 13;
          }

          // Clamp to hallway walls
          const minX = BLDG_LEFT + 0.045;
          const maxX = BLDG_RIGHT - 0.045;
          nextX = Math.max(minX, Math.min(maxX, nextX));

          // Check elevator shaft interaction on this floor
          let blockedByOpenShaft = false;
          for (let i = 0; i < state.elevators.length; i++) {
            const el = state.elevators[i];
            if (curFloor < el.minFloor || curFloor > el.maxFloor) continue;
            const inShaftZone = Math.abs(nextX - el.x) < SHAFT_W * 0.46;
            if (inShaftZone && p.elevReenterCooldown <= 0) {
              if (Math.abs(el.yFloor - curFloor) < 0.24 && p.jumpH <= 0.02) {
                // Step smoothly into center of aligned elevator cab and stop there!
                el.yFloor = curFloor;
                el.targetFloor = null;
                p.x = el.x;
                p.inElevator = i;
                p.elevHoldDir = rightDown ? 1 : leftDown ? -1 : 0;
                p.elevLockTimer = 0.22;
                blockedByOpenShaft = true;
                sound.beep(360, 0.035, 'triangle', 0.025);
                break;
              } else if (p.jumpH <= 0.02) {
                // Shaft is open and cab is away -> hold at shaft edge & summon cab automatically!
                el.targetFloor = curFloor;
                blockedByOpenShaft = true;
                break;
              }
            }
          }
          if (!blockedByOpenShaft) {
            p.x = nextX;
          }

          if (curFloor === 1) {
            state.reachedFloor1 = true;
            state.finishDelay = 0.14;
            sound.beep(780, 0.14, 'triangle', 0.055);
            return;
          }
        }

        // Fire player pistol on Spacebar (disabled while hidden inside a room)
        const playerBulletCount = state.bullets.filter((b) => b.fromPlayer).length;
        if (!p.inDoor && justPressed.Space && p.shootCooldown <= 0 && playerBulletCount < 3) {
          const bulletH = p.jumpH + (p.crouching ? 0.055 : 0.105);
          state.bullets.push({
            x: p.x + p.facing * 0.035,
            floor: p.floor,
            hOffset: bulletH,
            vx: p.facing * 0.50,
            fromPlayer: true
          });
          p.shootTimer = 0.16;
          p.shootCooldown = 0.22;
          sound.beep(720, 0.05, 'square', 0.045);
        }

        // Move any auto-summoned / idle elevators cleanly toward their target floor
        for (let i = 0; i < state.elevators.length; i++) {
          if (i === p.inElevator) continue;
          const el = state.elevators[i];
          if (el.targetFloor !== null) {
            const diff = el.targetFloor - el.yFloor;
            const step = 2.4 * dt;
            if (Math.abs(diff) <= step) {
              el.yFloor = el.targetFloor;
              el.targetFloor = null;
            } else {
              el.yFloor += Math.sign(diff) * step;
            }
          }
        }

        // Spawn red enemy agents from nearby blue doors
        state.spawnTimer -= dt;
        if (state.spawnTimer <= 0 && state.enemies.length < 4) {
          spawnEnemyNearPlayer();
          state.spawnTimer = 2.0 + Math.random() * 1.4;
        }

        // Update red enemy agents
        for (let i = state.enemies.length - 1; i >= 0; i--) {
          const e = state.enemies[i];
          e.shootTimer = Math.max(0, e.shootTimer - dt);
          e.fireCooldown = Math.max(0, e.fireCooldown - dt);
          e.aiTimer -= dt;

          // Despawn enemies far away vertically to keep action focused near player
          if (Math.abs(e.floor - p.floor) > 3.5) {
            state.enemies.splice(i, 1);
            continue;
          }

          const sameFloor = Math.abs(e.floor - p.floor) < 0.45;
          if (sameFloor) {
            e.facing = p.x >= e.x ? 1 : -1;
          }

          // Patrol toward player while staying outside open elevator shafts
          const dx = p.x - e.x;
          if (!e.crouching && (!sameFloor || Math.abs(dx) > 0.14)) {
            const nextEX = e.x + e.facing * 0.11 * dt;
            const hitWall = nextEX < BLDG_LEFT + 0.05 || nextEX > BLDG_RIGHT - 0.05;
            const hitShaft = SHAFT_DEFS.some(
              (sh) => e.floor >= sh.minFloor && e.floor <= sh.maxFloor && Math.abs(nextEX - sh.x) < SHAFT_W * 0.56
            );
            if (!hitWall && !hitShaft) {
              e.x = nextEX;
              e.walkPhase += dt * 9;
            } else if (!sameFloor) {
              e.facing = -e.facing;
            }
          }

          // Shoot slow jumpable bullets toward player when on the same floor
          if (sameFloor && e.fireCooldown <= 0 && Math.abs(dx) < 0.62) {
            e.crouching = Math.random() < 0.25;
            state.bullets.push({
              x: e.x + e.facing * 0.032,
              floor: e.floor,
              hOffset: e.crouching ? 0.046 : 0.078, // Jump easily clears 0.078!
              vx: e.facing * 0.30, // Slow enough for the player to jump over cleanly!
              fromPlayer: false
            });
            e.shootTimer = 0.18;
            e.fireCooldown = 1.65 + Math.random() * 1.1;
            sound.beep(260, 0.05, 'sawtooth', 0.035);
          } else if (e.aiTimer <= 0) {
            e.crouching = false;
            e.aiTimer = 0.8 + Math.random() * 0.8;
          }

          // Touching enemy agent on same floor (player is safe while inside a room!)
          if (!p.inDoor && sameFloor && p.invulnTimer <= 0 && p.jumpH < 0.09 && Math.abs(e.x - p.x) < 0.038) {
            respawnPlayerOnFloor();
          }
        }

        // Update bullets
        const LAMP_H_OFFSET = 0.264; // Height of hanging ceiling lamps above their floor
        for (let i = state.bullets.length - 1; i >= 0; i--) {
          const b = state.bullets[i];
          if (!b) continue;
          b.x += b.vx * dt;
          if (b.x < BLDG_LEFT + 0.02 || b.x > BLDG_RIGHT - 0.02) {
            state.bullets.splice(i, 1);
            continue;
          }

          // A partially open door blocks bullets!
          let blockedByDoor = false;
          for (let di = 0; di < state.doors.length; di++) {
            const d = state.doors[di];
            if (d.openTimer > 0 && Math.abs(b.floor - d.floor) < 0.35 && b.hOffset < 0.21 && Math.abs(b.x - (d.x + 0.032)) < 0.035) {
              spawnBurst(b.x, b.floor, b.hOffset, COLORS.lightGrey, 5);
              sound.beep(220, 0.04, 'square', 0.03);
              blockedByDoor = true;
              break;
            }
          }
          if (blockedByDoor) {
            state.bullets.splice(i, 1);
            continue;
          }

          // If a bullet hits a lit ceiling lamp, that half of that floor goes dark!
          let hitLamp = false;
          const bulletWorldFloor = b.floor + b.hOffset / FLOOR_H_NORM;
          for (let li = 0; li < state.lamps.length; li++) {
            const lp = state.lamps[li];
            if (!lp.lit) continue;
            const lampWorldFloor = lp.floor + LAMP_H_OFFSET / FLOOR_H_NORM;
            if (Math.abs(b.x - lp.x) < 0.036 && Math.abs(bulletWorldFloor - lampWorldFloor) < 0.16) {
              lp.lit = false;
              spawnBurst(lp.x, lp.floor, LAMP_H_OFFSET, COLORS.goldCity, 10);
              sound.beep(980, 0.05, 'triangle', 0.045);
              sound.beep(280, 0.10, 'sawtooth', 0.04);
              hitLamp = true;
              break;
            }
          }
          if (hitLamp) {
            state.bullets.splice(i, 1);
            continue;
          }

          if (b.fromPlayer) {
            let hit = false;
            for (let j = state.enemies.length - 1; j >= 0; j--) {
              const e = state.enemies[j];
              if (Math.abs(b.floor - e.floor) < 0.35 && Math.abs(b.x - e.x) < 0.035) {
                spawnBurst(e.x, e.floor, 0.09, COLORS.brightRed, 9);
                state.enemies.splice(j, 1);
                sound.beep(580, 0.08, 'square', 0.05);
                hit = true;
                break;
              }
            }
            if (hit) {
              state.bullets.splice(i, 1);
            }
          } else {
            // Enemy bullet hits player ONLY if player didn't jump over or duck under it!
            const sameFloor = Math.abs(b.floor - p.floor) < 0.30;
            const pFeet = p.jumpH;
            const pHead = p.jumpH + (p.crouching ? 0.070 : 0.165);
            if (
              !p.inDoor &&
              sameFloor &&
              p.invulnTimer <= 0 &&
              Math.abs(b.x - p.x) < 0.028 &&
              b.hOffset >= pFeet + 0.025 &&
              b.hOffset <= pHead
            ) {
              state.bullets.splice(i, 1);
              respawnPlayerOnFloor();
              i = Math.min(i, state.bullets.length);
            }
          }
        }

        // Update burst particles
        for (let i = state.bursts.length - 1; i >= 0; i--) {
          const br = state.bursts[i];
          br.life -= dt;
          if (br.life <= 0) state.bursts.splice(i, 1);
          else {
            br.x += br.vx * dt;
            br.hOffset += br.vy * dt;
          }
        }
      }

      function render() {
        const { ctx } = surface;
        const { width, height } = surface.getSize();

        ctx.fillStyle = COLORS.bgMain;
        ctx.fillRect(0, 0, width, height);

        drawElevatorActionScene(ctx, width, height, state);
      }

      return {
        update,
        getProgress() {
          if (state.reachedFloor1) {
            return { progress: 1, completed: state.finishDelay <= 0 };
          }
          const secretFrac = Math.min(1, (state.secretsCollected || 0) / TOTAL_SECRETS);
          const clampedFloor = Math.max(1, Math.min(TOP_OFFICE_FLOOR, state.player.floor));
          const floorFrac = (TOP_OFFICE_FLOOR - clampedFloor) / (TOP_OFFICE_FLOOR - 1);
          const prog = secretFrac * 0.55 + floorFrac * 0.44;
          return {
            progress: Math.max(0, Math.min(0.99, prog)),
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
