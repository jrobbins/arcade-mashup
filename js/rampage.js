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

  const GROUND_Y = 0.930;
  const APE_H_NORM = 0.23;
  const APE_HALF_H = APE_H_NORM * 0.46;
  const TANK_MAX_HP = 4;

  function createCityBuildings() {
    // 3 skyscrapers matching Slide 10: light blue (4 stories), mauve (7 stories), pink (7 stories)
    const specs = [
      { x: 0.203, w: 0.191, floors: 4, cols: 4, color: COLORS.bldgBlue },
      { x: 0.425, w: 0.191, floors: 7, cols: 4, color: COLORS.bldgMauve },
      { x: 0.665, w: 0.191, floors: 7, cols: 4, color: COLORS.bldgPink }
    ];
    const floorH = 0.100;
    return specs.map((s, idx) => {
      const h = s.floors * floorH + 0.035;
      const windows = [];
      for (let r = 0; r < s.floors; r++) {
        for (let c = 0; c < s.cols; c++) {
          const hasPerson =
            idx === 0
              ? (r === 1 && c === 3)
              : ((r === 2 || r === 4) && c === 3);
          windows.push({
            row: r,
            col: c,
            damage: 0, // 0 = intact, 1 = cracked, 2 = smashed hole
            hasPerson
          });
        }
      }
      return {
        x: s.x,
        y: GROUND_Y - h,
        w: s.w,
        h,
        baseH: h,
        floors: s.floors,
        cols: s.cols,
        color: s.color,
        windows,
        collapsing: false,
        collapsed: false,
        collapseProgress: 0,
        shakeTimer: 0
      };
    });
  }

  function createPeople() {
    // Street people on the red street + rooftop person on building 1 (matching Slide 10)
    return [
      { x: 0.34, vx: -0.045, phase: 0, onRoofOf: -1 },
      { x: 0.56, vx: 0.042, phase: 1.5, onRoofOf: -1 },
      { x: 0.80, vx: -0.050, phase: 3.1, onRoofOf: -1 },
      { x: 0.35, vx: -0.025, phase: 0.8, onRoofOf: 0 }
    ];
  }

  function createInitialState() {
    return {
      buildings: createCityBuildings(),
      monster: {
        x: 0.18,
        y: 0.72,
        vx: 0,
        vy: 0,
        facing: 1, // 1 = right, -1 = left
        stance: 'climb', // 'climb' | 'street' | 'rooftop' | 'jumping' | 'falling'
        roofBuildingIndex: -1,
        climbPhase: 0,
        walkPhase: 0,
        punchTimer: 0,
        punchHand: 1,
        eatTimer: 0,
        hitFlashTimer: 0,
        knockbackTimer: 0
      },
      helicopter: {
        active: true,
        x: 0.21,
        y: 0.17,
        vx: 0.13,
        rotorPhase: 0,
        fireTimer: 1.4,
        respawnTimer: 0
      },
      tank: {
        active: true,
        x: 0.72,
        vx: -0.075,
        facing: -1, // -1 = aiming left, 1 = aiming right
        hp: TANK_MAX_HP,
        maxHp: TANK_MAX_HP,
        hitFlashTimer: 0,
        treadPhase: 0,
        fireTimer: 2.1,
        respawnTimer: 0
      },
      shots: [],
      tankShells: [],
      people: createPeople(),
      debris: [],
      visitBuildingsSmashed: 0,
      cityResetTimer: 0
    };
  }

  function drawPerson(ctx, cx, bottomY, h, phase) {
    const r = h * 0.22;
    const step = Math.sin(phase) * r * 0.35;
    // Two little feet/legs
    for (const side of [-1, 1]) {
      ctx.beginPath();
      ctx.ellipse(cx + side * r * 0.42 + side * step, bottomY - r * 0.55, r * 0.36, r * 0.62, 0, 0, Math.PI * 2);
      ctx.fillStyle = COLORS.personOrange;
      ctx.fill();
      ctx.strokeStyle = COLORS.strokeDark;
      ctx.lineWidth = 0.8;
      ctx.stroke();
    }
    // Torso
    ctx.beginPath();
    ctx.ellipse(cx, bottomY - r * 1.85, r * 0.75, r * 1.15, 0, 0, Math.PI * 2);
    ctx.fillStyle = COLORS.personOrange;
    ctx.fill();
    ctx.strokeStyle = COLORS.strokeDark;
    ctx.lineWidth = 0.8;
    ctx.stroke();
    // Head
    ctx.beginPath();
    ctx.arc(cx, bottomY - r * 3.35, r * 0.72, 0, Math.PI * 2);
    ctx.fillStyle = COLORS.personOrange;
    ctx.fill();
    ctx.strokeStyle = COLORS.strokeDark;
    ctx.lineWidth = 0.8;
    ctx.stroke();
  }

  function drawHelicopter(ctx, cx, cy, size, facing, rotorPhase) {
    const f = facing;
    const rx = size * 0.48;
    const ry = size * 0.36;
    ctx.save();
    ctx.translate(cx, cy);
    ctx.rotate(f * 0.14);

    // Tail boom
    drawPolygon(
      ctx,
      [
        [-f * rx * 0.4, -ry * 0.22],
        [-f * rx * 1.7, -ry * 0.28],
        [-f * rx * 1.7, ry * 0.18],
        [-f * rx * 0.4, ry * 0.24]
      ],
      COLORS.frogBlue,
      null,
      0
    );
    // Tail rotor
    drawPolygon(
      ctx,
      [
        [-f * rx * 1.78, -ry * 0.72],
        [-f * rx * 1.62, -ry * 0.72],
        [-f * rx * 1.62, ry * 0.55],
        [-f * rx * 1.78, ry * 0.55]
      ],
      COLORS.frogBlue,
      null,
      0
    );
    // Mast
    drawPolygon(
      ctx,
      [[-rx * 0.08, -ry * 1.45], [rx * 0.08, -ry * 1.45], [rx * 0.08, -ry * 0.7], [-rx * 0.08, -ry * 0.7]],
      COLORS.frogBlue,
      null,
      0
    );
    // Animated spinning top rotor blade
    const bladeLen = rx * (1.05 + 0.55 * Math.cos(rotorPhase));
    drawPolygon(
      ctx,
      [[-bladeLen, -ry * 1.56], [bladeLen, -ry * 1.56], [bladeLen, -ry * 1.32], [-bladeLen, -ry * 1.32]],
      COLORS.frogBlue,
      null,
      0
    );
    // Oval cockpit fuselage (#4A86E8 matching Slide 10)
    ctx.beginPath();
    ctx.ellipse(0, 0, rx, ry, 0, 0, Math.PI * 2);
    ctx.fillStyle = COLORS.frogBlue;
    ctx.fill();
    ctx.restore();
  }

  // Blue military tank driving on the red street (matching Slide 10)
  function drawTank(ctx, cx, groundY, size, facing, treadPhase = 0, hitFlashTimer = 0, hp = TANK_MAX_HP) {
    const f = facing >= 0 ? 1 : -1;
    const fill = hitFlashTimer > 0 && Math.floor(hitFlashTimer * 22) % 2 === 0 ? COLORS.white : COLORS.frogBlue;
    const w = size * 1.95;
    const hullH = size * 0.56;
    const treadW = w * 0.76;
    const treadH = size * 0.42;
    const turretW = w * 0.34;
    const turretH = size * 0.38;

    const hullBot = groundY - treadH * 0.32;
    const hullTop = hullBot - hullH;
    const turretBot = hullTop + 1;
    const turretTop = turretBot - turretH;

    ctx.save();

    // Angled blue cannon barrel aiming slightly upward toward the ape
    ctx.save();
    ctx.translate(cx + f * turretW * 0.32, turretTop + turretH * 0.44);
    ctx.rotate(-f * 0.24);
    const barL = w * 0.36;
    const barH = size * 0.14;
    drawPolygon(
      ctx,
      [
        [0, -barH * 0.55],
        [f * barL, -barH * 0.42],
        [f * barL, barH * 0.42],
        [0, barH * 0.55]
      ],
      fill,
      null,
      0
    );
    ctx.restore();

    // Trapezoid turret (#4A86E8)
    drawPolygon(
      ctx,
      [
        [cx - turretW * 0.34, turretTop],
        [cx + turretW * 0.34, turretTop],
        [cx + turretW * 0.52, turretBot],
        [cx - turretW * 0.52, turretBot]
      ],
      fill,
      null,
      0
    );

    // Inverted trapezoid hull (#4A86E8)
    drawPolygon(
      ctx,
      [
        [cx - w * 0.50, hullTop],
        [cx + w * 0.50, hullTop],
        [cx + w * 0.40, hullBot],
        [cx - w * 0.40, hullBot]
      ],
      fill,
      null,
      0
    );

    // Visual crack lines when tank has taken hits (4 hits to destroy)
    if (hp < TANK_MAX_HP) {
      ctx.strokeStyle = COLORS.bgSidebar;
      ctx.lineWidth = Math.max(1.4, size * 0.025);
      ctx.beginPath();
      ctx.moveTo(cx - w * 0.18, hullTop + hullH * 0.15);
      ctx.lineTo(cx - w * 0.04, hullTop + hullH * 0.55);
      if (hp <= 2) {
        ctx.moveTo(cx + w * 0.16, hullTop + hullH * 0.18);
        ctx.lineTo(cx + w * 0.03, hullTop + hullH * 0.65);
      }
      if (hp <= 1) {
        ctx.moveTo(cx - turretW * 0.2, turretTop + turretH * 0.2);
        ctx.lineTo(cx + turretW * 0.18, turretBot - turretH * 0.15);
      }
      ctx.stroke();
    }

    // Rounded capsule caterpillar tread (#4A86E8 with crisp white outline matching Slide 10)
    const tx = cx - treadW / 2;
    const ty = groundY - treadH;
    const rad = treadH * 0.48;
    ctx.beginPath();
    ctx.moveTo(tx + rad, ty);
    ctx.lineTo(tx + treadW - rad, ty);
    ctx.arc(tx + treadW - rad, ty + rad, rad, -Math.PI / 2, Math.PI / 2);
    ctx.lineTo(tx + rad, ty + treadH);
    ctx.arc(tx + rad, ty + rad, rad, Math.PI / 2, -Math.PI / 2);
    ctx.closePath();
    ctx.fillStyle = fill;
    ctx.fill();
    ctx.strokeStyle = COLORS.white;
    ctx.lineWidth = Math.max(1.5, size * 0.028);
    ctx.stroke();

    // Subtle animated wheel pips inside tread
    ctx.fillStyle = 'rgba(255, 255, 255, 0.35)';
    const wheelCount = 4;
    for (let i = 0; i < wheelCount; i++) {
      const wx = tx + rad + ((treadW - rad * 2) * i) / (wheelCount - 1) + Math.sin(treadPhase + i) * 1.2;
      ctx.beginPath();
      ctx.arc(wx, ty + treadH * 0.5, treadH * 0.16, 0, Math.PI * 2);
      ctx.fill();
    }

    ctx.restore();
  }

  // Helper: draw rounded-capsule limb polygon between two points
  function drawCapsuleLimb(ctx, x1, y1, x2, y2, thickness, fill, stroke = COLORS.strokeDark) {
    const dx = x2 - x1;
    const dy = y2 - y1;
    const len = Math.hypot(dx, dy) || 1;
    const ux = dx / len;
    const uy = dy / len;
    const nx = -uy;
    const ny = ux;
    const r = thickness * 0.5;
    const pts = [];
    const capSegs = 5;
    // Cap around (x2, y2)
    const ang2 = Math.atan2(dy, dx);
    for (let i = 0; i <= capSegs; i++) {
      const a = ang2 - Math.PI / 2 + (Math.PI * i) / capSegs;
      pts.push([x2 + Math.cos(a) * r, y2 + Math.sin(a) * r]);
    }
    // Cap around (x1, y1)
    for (let i = 0; i <= capSegs; i++) {
      const a = ang2 + Math.PI / 2 + (Math.PI * i) / capSegs;
      pts.push([x1 + Math.cos(a) * r, y1 + Math.sin(a) * r]);
    }
    drawPolygon(ctx, pts, fill, stroke, 1.0);
  }

  // Helper: draw giant ape head with animated jaw/mouth wedge matching Slide 10
  function drawApeHead(ctx, hx, hy, rx, ry, facing, mouthOpenRad, fill) {
    const f = facing;
    const segs = 18;
    const jawCenter = f === 1 ? 0.18 : Math.PI - 0.18;
    const halfMouth = Math.max(0.06, mouthOpenRad);
    const pts = [[hx + f * rx * 0.12, hy + ry * 0.14]];
    const startA = jawCenter + halfMouth;
    const endA = jawCenter + Math.PI * 2 - halfMouth;
    for (let i = 0; i <= segs; i++) {
      const a = startA + ((endA - startA) * i) / segs;
      pts.push([hx + Math.cos(a) * rx, hy + Math.sin(a) * ry]);
    }
    drawPolygon(ctx, pts, fill, COLORS.strokeDark, 1.1);
  }

  // Giant yellow King Kong ape matching Slide 10:
  // - Climbs on buildings using hands & feet (stance === 'climb')
  // - Walks upright on the red street or rooftops (stance === 'street' | 'rooftop' | 'falling')
  // - Smashes windows with hands (punchTimer > 0)
  // - Eats people with hands (eatTimer > 0)
  function drawMonster(ctx, cx, cy, h, facing, climbPhase, punchTimer, hitFlash, stance = 'climb', walkPhase = 0, eatTimer = 0, punchHand = 1) {
    const f = facing >= 0 ? 1 : -1;
    const fill = hitFlash > 0 && Math.floor(hitFlash * 20) % 2 === 0 ? COLORS.white : COLORS.playerLime;
    const punchArc = punchTimer > 0 ? Math.sin((punchTimer / 0.24) * Math.PI) : 0;
    const eatProg = eatTimer > 0 ? 1 - eatTimer / 0.48 : 0; // 0 -> 1
    const isEating = eatTimer > 0;
    const mouthOpen = isEating
      ? 0.12 + Math.abs(Math.sin(eatProg * Math.PI * 3)) * 0.42
      : punchArc > 0.1
        ? 0.28
        : 0.10;

    if (stance === 'climb') {
      // Climbing pose: hunched King Kong ape clinging to building with both hands and feet
      const climbS = Math.sin(climbPhase);
      const climbC = Math.cos(climbPhase);
      const torsoLean = f * h * 0.08;
      const shX = cx + torsoLean * 0.5;
      const shY = cy - h * 0.15;
      const hipX = cx - torsoLean * 0.7;
      const hipY = cy + h * 0.17;
      const headX = shX + f * h * 0.10;
      const headY = shY - h * 0.18;

      // Back arm reaching onto building
      const backArmReach = (punchHand < 0 ? punchArc * h * 0.24 : 0);
      const backElbowX = shX + f * (h * 0.12 + backArmReach * 0.4);
      const backElbowY = shY + h * 0.03 - climbS * h * 0.07;
      const backHandX = shX + f * (h * 0.29 + backArmReach);
      const backHandY = shY - h * 0.03 - climbS * h * 0.10;
      drawCapsuleLimb(ctx, shX, shY, backElbowX, backElbowY, h * 0.12, fill);
      drawCapsuleLimb(ctx, backElbowX, backElbowY, backHandX, backHandY, h * 0.115, fill);

      // Back leg gripping building
      const backKneeX = hipX + f * h * 0.11;
      const backKneeY = hipY + h * 0.15 + climbS * h * 0.06;
      const backFootX = hipX + f * h * 0.24;
      const backFootY = hipY + h * 0.19 + climbS * h * 0.08;
      drawCapsuleLimb(ctx, hipX, hipY, backKneeX, backKneeY, h * 0.13, fill);
      drawCapsuleLimb(ctx, backKneeX, backKneeY, backFootX, backFootY, h * 0.115, fill);

      // Muscular tilted ape torso (rounded thick body matching Slide 10)
      drawCapsuleLimb(ctx, hipX, hipY, shX, shY, h * 0.29, fill);

      // Ape head with jaw/mouth wedge
      drawApeHead(ctx, headX, headY, h * 0.145, h * 0.165, f, mouthOpen, fill);

      // Front leg climbing foot-over-foot
      const frontKneeX = hipX + f * h * 0.13;
      const frontKneeY = hipY + h * 0.16 - climbS * h * 0.06;
      const frontFootX = hipX + f * h * 0.27;
      const frontFootY = hipY + h * 0.20 - climbS * h * 0.08;
      drawCapsuleLimb(ctx, hipX, hipY, frontKneeX, frontKneeY, h * 0.135, fill);
      drawCapsuleLimb(ctx, frontKneeX, frontKneeY, frontFootX, frontFootY, h * 0.12, fill);

      // Front arm: smashing windows OR lifting a grabbed person to mouth OR climbing
      let frontElbowX, frontElbowY, frontHandX, frontHandY;
      if (isEating) {
        const lift = Math.sin(Math.min(1, eatProg * 1.4) * Math.PI * 0.5);
        frontElbowX = shX + f * h * 0.19;
        frontElbowY = shY + h * 0.08 - lift * h * 0.10;
        frontHandX = headX + f * h * (0.20 - lift * 0.10);
        frontHandY = headY + h * (0.14 - lift * 0.11);
      } else {
        const frontReach = (punchHand >= 0 ? punchArc * h * 0.26 : 0);
        frontElbowX = shX + f * (h * 0.13 + frontReach * 0.45);
        frontElbowY = shY + h * 0.05 + climbC * h * 0.06;
        frontHandX = shX + f * (h * 0.31 + frontReach);
        frontHandY = shY + h * 0.02 + climbS * h * 0.09 - punchArc * h * 0.06;
      }
      drawCapsuleLimb(ctx, shX, shY, frontElbowX, frontElbowY, h * 0.125, fill);
      drawCapsuleLimb(ctx, frontElbowX, frontElbowY, frontHandX, frontHandY, h * 0.12, fill);

      // Show orange person being brought to mouth during first half of eating animation!
      if (isEating && eatProg < 0.65) {
        drawPerson(ctx, frontHandX + f * h * 0.03, frontHandY + h * 0.04, h * 0.22, eatProg * 18);
      }
      return;
    }

    // Upright King Kong walking pose (on the red street, on a building rooftop, jumping, or dropping)
    const isAir = stance === 'falling' || stance === 'jumping';
    const stride = isAir ? 0.55 : Math.sin(walkPhase);
    const bob = isAir ? 0 : Math.abs(Math.cos(walkPhase)) * h * 0.025;
    const hipX = cx;
    const hipY = cy + h * 0.09 - bob;
    const shX = cx + f * h * 0.03;
    const shY = cy - h * 0.19 - bob;
    const headX = shX + f * h * 0.04;
    const headY = shY - h * 0.18;
    const footBaseY = cy + h * 0.43;

    // Back arm (swings opposite to legs or punches)
    const backPunch = punchHand < 0 ? punchArc : 0;
    const backElbowX = shX - f * h * 0.08 - stride * h * 0.08 + f * backPunch * h * 0.16;
    const backElbowY = shY + h * 0.14 - backPunch * h * 0.10;
    const backHandX = backElbowX + f * (h * 0.05 + backPunch * h * 0.22) - stride * h * 0.05;
    const backHandY = backElbowY + h * 0.15 - backPunch * h * 0.16;
    drawCapsuleLimb(ctx, shX, shY, backElbowX, backElbowY, h * 0.115, fill);
    drawCapsuleLimb(ctx, backElbowX, backElbowY, backHandX, backHandY, h * 0.11, fill);

    // Back leg striding upright
    const bKneeX = hipX - stride * h * 0.10;
    const bKneeY = hipY + h * 0.16;
    const bFootX = hipX - stride * h * 0.16 + f * h * 0.04;
    const bFootY = footBaseY - Math.max(0, -stride) * h * 0.04;
    drawCapsuleLimb(ctx, hipX, hipY, bKneeX, bKneeY, h * 0.13, fill);
    drawCapsuleLimb(ctx, bKneeX, bKneeY, bFootX, bFootY, h * 0.12, fill);

    // Upright muscular King Kong torso
    drawCapsuleLimb(ctx, hipX, hipY, shX, shY, h * 0.28, fill);

    // Ape head facing direction of walk
    drawApeHead(ctx, headX, headY, h * 0.14, h * 0.16, f, mouthOpen, fill);

    // Front leg striding upright
    const fKneeX = hipX + stride * h * 0.11;
    const fKneeY = hipY + h * 0.16;
    const fFootX = hipX + stride * h * 0.17 + f * h * 0.04;
    const fFootY = footBaseY - Math.max(0, stride) * h * 0.04;
    drawCapsuleLimb(ctx, hipX, hipY, fKneeX, fKneeY, h * 0.135, fill);
    drawCapsuleLimb(ctx, fKneeX, fKneeY, fFootX, fFootY, h * 0.12, fill);

    // Front arm (swinging, punching windows/helicopter, or lifting person to mouth to eat!)
    let fElbowX, fElbowY, fHandX, fHandY;
    if (isEating) {
      const lift = Math.sin(Math.min(1, eatProg * 1.4) * Math.PI * 0.5);
      fElbowX = shX + f * h * 0.16;
      fElbowY = shY + h * 0.10 - lift * h * 0.12;
      fHandX = headX + f * h * (0.20 - lift * 0.09);
      fHandY = headY + h * (0.14 - lift * 0.11);
    } else {
      const frontPunch = punchHand >= 0 ? punchArc : 0;
      fElbowX = shX + f * (h * 0.07 + frontPunch * h * 0.16) + stride * h * 0.08;
      fElbowY = shY + h * 0.14 - frontPunch * h * 0.12;
      fHandX = fElbowX + f * (h * 0.07 + frontPunch * h * 0.24) + stride * h * 0.05;
      fHandY = fElbowY + h * 0.14 - frontPunch * h * 0.16;
    }
    drawCapsuleLimb(ctx, shX, shY, fElbowX, fElbowY, h * 0.12, fill);
    drawCapsuleLimb(ctx, fElbowX, fElbowY, fHandX, fHandY, h * 0.115, fill);

    if (isEating && eatProg < 0.65) {
      drawPerson(ctx, fHandX + f * h * 0.03, fHandY + h * 0.04, h * 0.22, eatProg * 18);
    }
  }

  window.ArcadeMashup.slides.rampage = {
    id: 'rampage',
    title: 'Rampage',
    duration: DEFAULT_SLIDE_DURATION_SEC,
    transition: 'slide-from-right',
    transitionDuration: DEFAULT_TRANSITION_DURATION_SEC,
    stateVarName: 'rampageState',
    GROUND_Y,
    createCityBuildings,
    drawPerson,
    drawHelicopter,
    drawTank,
    drawMonster,

    mount(mainEl, handoff) {
      if (!window.rampageState) {
        window.rampageState = createInitialState();
      }
      const state = window.rampageState;
      state.visitBuildingsSmashed = 0;
      if (!state.tank) {
        state.tank = {
          active: true,
          x: 0.72,
          vx: -0.075,
          facing: -1,
          hp: TANK_MAX_HP,
          maxHp: TANK_MAX_HP,
          hitFlashTimer: 0,
          treadPhase: 0,
          fireTimer: 2.1,
          respawnTimer: 0
        };
      } else if (typeof state.tank.hp !== 'number') {
        state.tank.hp = TANK_MAX_HP;
        state.tank.maxHp = TANK_MAX_HP;
        state.tank.hitFlashTimer = 0;
      }
      if (!Array.isArray(state.tankShells)) {
        state.tankShells = [];
      }

      if (handoff || state.buildings.every((b) => b.collapsed)) {
        state.buildings = createCityBuildings();
        state.people = createPeople();
        state.monster = {
          x: 0.18,
          y: 0.72,
          vx: 0,
          vy: 0,
          facing: 1,
          stance: 'climb',
          roofBuildingIndex: -1,
          climbPhase: 0,
          walkPhase: 0,
          punchTimer: 0,
          punchHand: 1,
          eatTimer: 0,
          hitFlashTimer: 0,
          knockbackTimer: 0
        };
        state.helicopter = {
          active: true,
          x: handoff && typeof handoff.helicopterX === 'number' ? handoff.helicopterX : 0.21,
          y: handoff && typeof handoff.helicopterY === 'number' ? handoff.helicopterY : 0.17,
          vx: 0.13,
          rotorPhase: 0,
          fireTimer: 1.4,
          respawnTimer: 0
        };
        state.tank = {
          active: true,
          x: 0.72,
          vx: -0.075,
          facing: -1,
          hp: TANK_MAX_HP,
          maxHp: TANK_MAX_HP,
          hitFlashTimer: 0,
          treadPhase: 0,
          fireTimer: 2.1,
          respawnTimer: 0
        };
        state.shots = [];
        state.tankShells = [];
        state.debris = [];
      }

      const surface = createHiDPICanvas(mainEl);

      function spawnDebris(x, y, color, count = 7) {
        for (let i = 0; i < count; i++) {
          state.debris.push({
            x: x + (Math.random() - 0.5) * 0.04,
            y: y + (Math.random() - 0.5) * 0.03,
            vx: (Math.random() - 0.5) * 0.22,
            vy: -0.10 - Math.random() * 0.18,
            size: 0.014 + Math.random() * 0.012,
            life: 0.65,
            maxLife: 0.65,
            color
          });
        }
      }

      function findAdjacentBuilding(mx, my) {
        for (let i = 0; i < state.buildings.length; i++) {
          const b = state.buildings[i];
          if (b.collapsed || b.collapsing) continue;
          if (mx >= b.x - 0.048 && mx <= b.x + b.w + 0.048 && my >= b.y - 0.04 && my <= GROUND_Y + 0.02) {
            return { b, index: i };
          }
        }
        return null;
      }

      function findRooftopUnder(mx, prevY, curY) {
        for (let i = 0; i < state.buildings.length; i++) {
          const b = state.buildings[i];
          if (b.collapsed || b.collapsing) continue;
          const standY = b.y - APE_HALF_H;
          if (mx >= b.x - 0.01 && mx <= b.x + b.w + 0.01 && prevY <= standY + 0.035 && curY >= standY) {
            return { b, index: i, standY };
          }
        }
        return null;
      }

      function getWindowCenter(b, win) {
        const padX = b.w * 0.065;
        const stepX = (b.w - padX * 2) / b.cols;
        const stepY = (b.baseH - 0.035) / b.floors;
        return {
          x: b.x + padX + (win.col + 0.5) * stepX,
          y: b.y + 0.02 + (win.row + 0.5) * stepY
        };
      }

      function checkBuildingCollapse(b) {
        const smashedCount = b.windows.filter((w) => w.damage >= 2).length;
        if (smashedCount >= Math.ceil(b.windows.length * 0.45)) {
          b.collapsing = true;
          b.collapseProgress = 0;
          spawnDebris(b.x + b.w / 2, b.y + b.h * 0.5, b.color, 16);
          sound.beep(95, 0.35, 'sawtooth', 0.06);
        }
      }

      // Landing on a building roof from a jump or drop deals structural damage to the building!
      function applyRooftopLandingDamage(b) {
        if (!b || b.collapsed || b.collapsing) return;
        b.shakeTimer = 0.28;
        spawnDebris(state.monster.x, b.y, b.color, 9);
        // Damage up to 2 highest undamaged/cracked windows to reflect rooftop stomp damage
        const candidates = b.windows
          .filter((w) => w.damage < 2)
          .sort((a, c) => a.row - c.row);
        const hits = Math.min(2, candidates.length);
        for (let i = 0; i < hits; i++) {
          candidates[i].damage = Math.min(2, candidates[i].damage + 1);
          const wc = getWindowCenter(b, candidates[i]);
          spawnDebris(wc.x, wc.y, b.color, 4);
        }
        sound.beep(135, 0.14, 'sawtooth', 0.055);
        checkBuildingCollapse(b);
      }

      // Tank takes 4 hits to destroy (each punch or stomp deals 1 hit)
      function damageTank() {
        const tank = state.tank;
        if (!tank || !tank.active) return false;
        tank.hp = (typeof tank.hp === 'number' ? tank.hp : TANK_MAX_HP) - 1;
        tank.hitFlashTimer = 0.28;
        if (tank.hp <= 0) {
          spawnDebris(tank.x, GROUND_Y - 0.04, COLORS.frogBlue, 14);
          spawnDebris(tank.x, GROUND_Y - 0.04, COLORS.white, 6);
          tank.active = false;
          tank.respawnTimer = 4.5;
          sound.beep(115, 0.25, 'sawtooth', 0.06);
          return true;
        }
        spawnDebris(tank.x, GROUND_Y - 0.05, COLORS.frogBlue, 5);
        spawnDebris(tank.x, GROUND_Y - 0.05, COLORS.white, 3);
        sound.beep(240, 0.08, 'square', 0.05);
        return false;
      }

      function performPunch() {
        const m = state.monster;
        m.punchTimer = 0.24;
        m.punchHand = -(m.punchHand || 1);
        const punchX = m.x + m.facing * 0.068;
        const punchY = m.y - 0.03;

        // Check punching the helicopter out of the sky!
        const heli = state.helicopter;
        if (heli.active && Math.hypot(punchX - heli.x, punchY - heli.y) < 0.12) {
          spawnDebris(heli.x, heli.y, COLORS.frogBlue, 10);
          heli.active = false;
          heli.respawnTimer = 4.0;
          sound.beep(680, 0.14, 'sawtooth', 0.055);
          return;
        }

        // Check punching / hitting the blue tank on the red street (4 hits to destroy)
        const tank = state.tank;
        if (tank && tank.active && Math.abs(punchX - tank.x) < 0.12 && Math.abs(m.y - (GROUND_Y - APE_HALF_H)) < 0.14) {
          damageTank();
          return;
        }

        // Check grabbing & eating a nearby street or rooftop person with hands!
        for (let i = state.people.length - 1; i >= 0; i--) {
          const p = state.people[i];
          const py = p.onRoofOf >= 0 && state.buildings[p.onRoofOf]
            ? state.buildings[p.onRoofOf].y - 0.03
            : GROUND_Y - 0.035;
          if (Math.hypot(p.x - punchX, py - m.y) < 0.105) {
            state.people.splice(i, 1);
            m.eatTimer = 0.48;
            spawnDebris(p.x, py, COLORS.personOrange, 5);
            sound.beep(660, 0.09, 'triangle', 0.05);
            return;
          }
        }

        // Check smashing nearest window on adjacent/underneath building with hands
        let hitSomething = false;
        for (let bi = 0; bi < state.buildings.length; bi++) {
          const b = state.buildings[bi];
          if (b.collapsed || b.collapsing) continue;
          if (punchX < b.x - 0.055 || punchX > b.x + b.w + 0.055 || punchY < b.y - 0.13 || punchY > GROUND_Y) continue;

          let bestWin = null;
          let bestDist = 0.16;
          for (let wi = 0; wi < b.windows.length; wi++) {
            const win = b.windows[wi];
            if (win.damage >= 2) continue;
            const wc = getWindowCenter(b, win);
            const d = Math.hypot(wc.x - punchX, wc.y - punchY);
            if (d < bestDist) {
              bestDist = d;
              bestWin = win;
            }
          }

          if (bestWin) {
            bestWin.damage += 1;
            const wc = getWindowCenter(b, bestWin);
            spawnDebris(wc.x, wc.y, b.color, 6);
            b.shakeTimer = 0.18;
            hitSomething = true;
            if (bestWin.hasPerson && bestWin.damage >= 1) {
              bestWin.hasPerson = false;
              m.eatTimer = 0.48;
              spawnDebris(wc.x, wc.y, COLORS.personOrange, 5);
              sound.beep(640, 0.09, 'triangle', 0.05);
            } else {
              sound.beep(190, 0.08, 'sawtooth', 0.05);
            }

            // Check if building structural damage triggers collapse!
            checkBuildingCollapse(b);
            break;
          }
        }

        if (!hitSomething) {
          sound.beep(260, 0.05, 'square', 0.035);
        }
      }

      function update(dt) {
        const m = state.monster;
        m.punchTimer = Math.max(0, m.punchTimer - dt);
        m.eatTimer = Math.max(0, (m.eatTimer || 0) - dt);
        m.hitFlashTimer = Math.max(0, m.hitFlashTimer - dt);
        m.knockbackTimer = Math.max(0, (m.knockbackTimer || 0) - dt);

        // Input: Arrow keys or WASD
        const moveL = keys.ArrowLeft || codeDown.KeyA;
        const moveR = keys.ArrowRight || codeDown.KeyD;
        const moveU = keys.ArrowUp || codeDown.KeyW;
        const moveD = keys.ArrowDown || codeDown.KeyS;
        const jumpPressed = justPressed.ArrowUp || codeJustPressed.KeyW;

        const speedX = 0.36;
        const speedY = 0.38;
        const streetStandY = GROUND_Y - APE_HALF_H;
        const horizDir = (moveR ? 1 : 0) - (moveL ? 1 : 0);

        if (m.knockbackTimer > 0) {
          // Being knocked back by a tank shell!
          m.x += (m.vx || 0) * dt;
          m.vx *= Math.pow(0.18, dt);
        } else if (m.stance !== 'jumping') {
          if (moveL) { m.x -= speedX * dt; m.facing = -1; }
          if (moveR) { m.x += speedX * dt; m.facing = 1; }
        } else {
          // Short jump arc with light mid-air steering
          m.x += ((m.vx || 0) + horizDir * 0.18) * dt;
          if (moveL) m.facing = -1;
          if (moveR) m.facing = 1;
        }
        m.x = Math.max(0.05, Math.min(0.95, m.x));

        const movingHoriz = moveL || moveR;
        const adj = findAdjacentBuilding(m.x, m.y);

        if (m.stance === 'rooftop') {
          const roofBldg = state.buildings[m.roofBuildingIndex];
          if (!roofBldg || roofBldg.collapsed || roofBldg.collapsing) {
            m.stance = 'falling';
            m.roofBuildingIndex = -1;
          } else if (jumpPressed) {
            // Short jump from rooftop (can stomp back onto roof or leap to a neighboring building!)
            m.stance = 'jumping';
            m.roofBuildingIndex = -1;
            m.vy = -0.58;
            m.vx = horizDir * 0.26;
            sound.beep(320, 0.08, 'triangle', 0.045);
          } else if (moveD) {
            // Climb down onto the building wall from the rooftop
            m.stance = 'climb';
            m.roofBuildingIndex = -1;
            m.y = roofBldg.y + 0.02;
            m.vy = 0;
            m.climbPhase += dt * 13;
          } else if (m.x < roofBldg.x - 0.02 || m.x > roofBldg.x + roofBldg.w + 0.02) {
            // Walked off the edge of the rooftop
            m.stance = 'falling';
            m.roofBuildingIndex = -1;
            m.vy = 0;
          } else {
            // Walking upright on the rooftop!
            m.y = roofBldg.y - APE_HALF_H;
            m.vy = 0;
            if (movingHoriz) m.walkPhase = (m.walkPhase || 0) + dt * 12;
          }
        } else if (m.stance === 'street') {
          if (adj && moveU && !movingHoriz) {
            // Grab onto adjacent building and climb up using hands and feet!
            m.stance = 'climb';
            m.vy = 0;
            m.y -= speedY * dt;
            m.climbPhase += dt * 13;
          } else if (jumpPressed) {
            // Short-distance jump from the red street (over tanks or onto building sides)
            m.stance = 'jumping';
            m.vy = -0.60;
            m.vx = horizDir * 0.24;
            sound.beep(320, 0.08, 'triangle', 0.045);
          } else {
            // Walking upright on the red street!
            m.y = streetStandY;
            m.vy = 0;
            if (movingHoriz) m.walkPhase = (m.walkPhase || 0) + dt * 12;
          }
        } else if (m.stance === 'climb') {
          if (!adj) {
            m.stance = 'falling';
            m.vy = 0;
          } else {
            m.vy = 0;
            if (moveU) { m.y -= speedY * dt; m.climbPhase += dt * 13; }
            if (moveD) { m.y += speedY * dt; m.climbPhase += dt * 13; }
            if (movingHoriz) { m.climbPhase += dt * 11; }

            if (m.y <= adj.b.y - 0.02) {
              // Climbed onto the rooftop -> stand upright on roof!
              m.stance = 'rooftop';
              m.roofBuildingIndex = adj.index;
              m.x = Math.max(adj.b.x + 0.01, Math.min(adj.b.x + adj.b.w - 0.01, m.x));
              m.y = adj.b.y - APE_HALF_H;
            } else if (m.y >= streetStandY) {
              // Climbed down to the red street -> stand upright on street!
              m.stance = 'street';
              m.y = streetStandY;
            }
          }
        } else {
          // Jumping or Falling through air
          const prevY = m.y;
          m.vy += 1.65 * dt;
          m.y += m.vy * dt;
          if (m.y < 0.08) {
            m.y = 0.08;
            m.vy = Math.max(0, m.vy);
          }

          // Allow grabbing a building wall mid-air when pressing Down (unless currently knocked back off a building!)
          const midAdj = findAdjacentBuilding(m.x, m.y);
          if (m.knockbackTimer <= 0 && m.vy > 0 && midAdj && moveD && m.y > midAdj.b.y + 0.02) {
            m.stance = 'climb';
            m.vx = 0;
            m.vy = 0;
          } else if (m.vy >= 0) {
            // Check landing on any building rooftop -> deals rooftop stomp damage!
            const roofHit = m.knockbackTimer <= 0 ? findRooftopUnder(m.x, prevY, m.y) : null;
            if (roofHit) {
              m.stance = 'rooftop';
              m.roofBuildingIndex = roofHit.index;
              m.y = roofHit.standY;
              m.vx = 0;
              m.vy = 0;
              applyRooftopLandingDamage(roofHit.b);
            } else if (m.y >= streetStandY) {
              m.stance = 'street';
              m.y = streetStandY;
              m.vx = 0;
              m.vy = 0;
              // Stomping onto the blue tank deals 1 hit (4 hits to destroy) and bounces ape slightly if tank survives
              if (state.tank && state.tank.active && Math.abs(m.x - state.tank.x) < 0.10) {
                const destroyed = damageTank();
                if (!destroyed) {
                  m.stance = 'jumping';
                  m.vy = -0.34;
                  m.vx = (m.x < state.tank.x ? -1 : 1) * 0.18;
                }
              }
            }
          }
        }

        // Punch / grab on Spacebar
        if (justPressed.Space && m.punchTimer <= 0.02) {
          performPunch();
        }

        // Update buildings (shake & collapse)
        for (let i = 0; i < state.buildings.length; i++) {
          const b = state.buildings[i];
          b.shakeTimer = Math.max(0, b.shakeTimer - dt);
          if (b.collapsing) {
            b.collapseProgress += dt * 0.9;
            const remain = Math.max(0, 1 - b.collapseProgress);
            b.h = b.baseH * remain;
            b.y = GROUND_Y - b.h;
            if (Math.random() < 0.6) {
              spawnDebris(b.x + Math.random() * b.w, b.y + 0.02, COLORS.lightGrey, 2);
            }
            if (b.collapseProgress >= 1) {
              b.collapsing = false;
              b.collapsed = true;
              state.visitBuildingsSmashed = (state.visitBuildingsSmashed || 0) + 1;
            }
          }
        }

        // Update blue attack helicopter
        const heli = state.helicopter;
        if (heli.active) {
          heli.rotorPhase += dt * 32;
          heli.x += heli.vx * dt;
          if (heli.x < 0.12) { heli.x = 0.12; heli.vx = Math.abs(heli.vx); }
          if (heli.x > 0.88) { heli.x = 0.88; heli.vx = -Math.abs(heli.vx); }
          heli.fireTimer -= dt;
          if (heli.fireTimer <= 0) {
            const dx = m.x - heli.x;
            const dy = m.y - heli.y;
            const dist = Math.hypot(dx, dy) || 1;
            state.shots.push({
              x: heli.x,
              y: heli.y + 0.04,
              vx: (dx / dist) * 0.38,
              vy: (dy / dist) * 0.38
            });
            heli.fireTimer = 1.8 + Math.random() * 1.2;
          }
        } else {
          heli.respawnTimer -= dt;
          if (heli.respawnTimer <= 0) {
            heli.active = true;
            heli.x = Math.random() < 0.5 ? 0.12 : 0.88;
            heli.vx = heli.x < 0.5 ? 0.13 : -0.13;
          }
        }

        // Update helicopter shots
        for (let i = state.shots.length - 1; i >= 0; i--) {
          const s = state.shots[i];
          s.x += s.vx * dt;
          s.y += s.vy * dt;
          if (s.y > GROUND_Y || s.x < 0 || s.x > 1) {
            state.shots.splice(i, 1);
            continue;
          }
          if (Math.hypot(s.x - m.x, s.y - m.y) < 0.065) {
            m.hitFlashTimer = 0.5;
            state.shots.splice(i, 1);
            sound.beep(140, 0.12, 'sawtooth', 0.04);
          }
        }

        // Update blue military tank patrolling the red street & firing shells at the ape
        const tank = state.tank;
        if (tank) {
          tank.hitFlashTimer = Math.max(0, (tank.hitFlashTimer || 0) - dt);
          if (tank.active) {
            tank.treadPhase += dt * 10;
            tank.x += tank.vx * dt;
            if (tank.x < 0.12) { tank.x = 0.12; tank.vx = Math.abs(tank.vx); }
            if (tank.x > 0.88) { tank.x = 0.88; tank.vx = -Math.abs(tank.vx); }
            tank.facing = m.x >= tank.x ? 1 : -1;

            tank.fireTimer -= dt;
            if (tank.fireTimer <= 0) {
              const sx = tank.x + tank.facing * 0.065;
              const sy = GROUND_Y - 0.088;
              const dx = m.x - sx;
              const dy = Math.min(-0.08, m.y - sy);
              const dist = Math.hypot(dx, dy) || 1;
              state.tankShells.push({
                x: sx,
                y: sy,
                vx: (dx / dist) * 0.42,
                vy: (dy / dist) * 0.42,
                angle: Math.atan2(dy, dx)
              });
              tank.fireTimer = 2.2 + Math.random() * 1.4;
              sound.beep(175, 0.09, 'square', 0.04);
            }
          } else {
            tank.respawnTimer -= dt;
            if (tank.respawnTimer <= 0) {
              tank.active = true;
              tank.hp = TANK_MAX_HP;
              tank.hitFlashTimer = 0;
              const fromRight = Math.random() < 0.5;
              tank.x = fromRight ? 0.90 : 0.10;
              tank.vx = fromRight ? -0.075 : 0.075;
              tank.facing = fromRight ? -1 : 1;
              tank.fireTimer = 1.8;
            }
          }
        }

        // Update blue oval tank shells: knocks back the ape & makes it fall off a building if climbing!
        for (let i = state.tankShells.length - 1; i >= 0; i--) {
          const sh = state.tankShells[i];
          sh.x += sh.vx * dt;
          sh.y += sh.vy * dt;
          if (sh.x < -0.04 || sh.x > 1.04 || sh.y < -0.04 || sh.y > GROUND_Y) {
            state.tankShells.splice(i, 1);
            continue;
          }
          if (Math.hypot(sh.x - m.x, sh.y - m.y) < 0.068) {
            const knockDir = sh.vx >= 0 ? 1 : -1;
            m.hitFlashTimer = 0.55;
            m.knockbackTimer = 0.38;
            m.vx = knockDir * 0.38;
            m.vy = -0.24;
            m.roofBuildingIndex = -1;
            // Knock ape off building if climbing (or knock back if on rooftop/street)
            m.stance = 'falling';
            spawnDebris(sh.x, sh.y, COLORS.frogBlue, 6);
            state.tankShells.splice(i, 1);
            sound.beep(110, 0.18, 'sawtooth', 0.055);
          }
        }

        // Update scurrying street & rooftop people (ape grabs & eats them with hands!)
        for (let i = state.people.length - 1; i >= 0; i--) {
          const p = state.people[i];
          p.phase += dt * 10;
          let py = GROUND_Y - 0.04;
          if (p.onRoofOf >= 0) {
            const rb = state.buildings[p.onRoofOf];
            if (!rb || rb.collapsed || rb.collapsing) {
              p.onRoofOf = -1;
            } else {
              p.x += p.vx * dt;
              if (p.x < rb.x + 0.02) { p.x = rb.x + 0.02; p.vx = Math.abs(p.vx); }
              if (p.x > rb.x + rb.w - 0.02) { p.x = rb.x + rb.w - 0.02; p.vx = -Math.abs(p.vx); }
              py = rb.y - 0.035;
            }
          } else {
            p.x += p.vx * dt;
            if (p.x < 0.06 || p.x > 0.94) p.vx *= -1;
          }
          if (Math.hypot(p.x - m.x, py - m.y) < 0.095) {
            spawnDebris(p.x, py, COLORS.personOrange, 5);
            state.people.splice(i, 1);
            m.eatTimer = 0.48;
            sound.beep(660, 0.09, 'triangle', 0.05);
          }
        }

        // Update falling debris
        for (let i = state.debris.length - 1; i >= 0; i--) {
          const d = state.debris[i];
          d.life -= dt;
          if (d.life <= 0) {
            state.debris.splice(i, 1);
          } else {
            d.vy += 0.95 * dt;
            d.x += d.vx * dt;
            d.y += d.vy * dt;
          }
        }
      }

      function render() {
        const { ctx } = surface;
        const { width, height } = surface.getSize();

        ctx.fillStyle = COLORS.bgMain;
        ctx.fillRect(0, 0, width, height);

        // 3 Destructible Skyscrapers matching Slide 15
        for (let bi = 0; bi < state.buildings.length; bi++) {
          const b = state.buildings[bi];
          if (b.collapsed) continue;
          const shakeX = b.shakeTimer > 0 || b.collapsing ? (Math.random() - 0.5) * 6 : 0;
          const bx = b.x * width + shakeX;
          const by = b.y * height;
          const bw = b.w * width;
          const bh = b.h * height;

          drawPolygon(ctx, [[bx, by], [bx + bw, by], [bx + bw, by + bh], [bx, by + bh]], b.color, COLORS.strokeDark, 1);

          // Windows
          const padX = bw * 0.065;
          const stepX = (bw - padX * 2) / b.cols;
          const stepY = ((b.baseH - 0.035) * height) / b.floors;
          const winW = stepX * 0.72;
          const winH = stepY * 0.62;

          for (let wi = 0; wi < b.windows.length; wi++) {
            const win = b.windows[wi];
            const wx = bx + padX + win.col * stepX + (stepX - winW) / 2;
            const wy = by + height * 0.02 + win.row * stepY + (stepY - winH) / 2;
            if (wy + winH > GROUND_Y * height) continue;

            if (win.damage === 0) {
              drawPolygon(ctx, [[wx, wy], [wx + winW, wy], [wx + winW, wy + winH], [wx, wy + winH]], COLORS.lightGrey, COLORS.strokeDark, 1);
            } else if (win.damage === 1) {
              drawPolygon(ctx, [[wx, wy], [wx + winW, wy], [wx + winW, wy + winH], [wx, wy + winH]], COLORS.lightGrey, COLORS.strokeDark, 1);
              // Jagged crack lines
              ctx.strokeStyle = COLORS.bgSidebar;
              ctx.lineWidth = 1.5;
              ctx.beginPath();
              ctx.moveTo(wx + winW * 0.15, wy + winH * 0.15);
              ctx.lineTo(wx + winW * 0.55, wy + winH * 0.5);
              ctx.lineTo(wx + winW * 0.85, wy + winH * 0.85);
              ctx.moveTo(wx + winW * 0.75, wy + winH * 0.2);
              ctx.lineTo(wx + winW * 0.45, wy + winH * 0.65);
              ctx.stroke();
            } else {
              // Smashed dark jagged rubble hole
              drawPolygon(
                ctx,
                [
                  [wx + winW * 0.1, wy],
                  [wx + winW * 0.9, wy + winH * 0.12],
                  [wx + winW, wy + winH * 0.88],
                  [wx + winW * 0.7, wy + winH],
                  [wx, wy + winH * 0.85],
                  [wx + winW * 0.15, wy + winH * 0.4]
                ],
                COLORS.bgSidebar,
                COLORS.strokeDark,
                1
              );
            }

            if (win.hasPerson && !b.collapsing) {
              drawPerson(ctx, wx + winW * 0.5, wy + winH, winH * 1.1, 0);
            }
          }
        }

        // Red street ground bar (#CC0000 matching Slide 10)
        const gx = width * 0.014;
        const gw = width * 0.972;
        const gy = GROUND_Y * height;
        const gh = height * 0.044;
        drawPolygon(ctx, [[gx, gy], [gx + gw, gy], [gx + gw, gy + gh], [gx, gy + gh]], COLORS.redBase, COLORS.strokeDark, 1);

        // Street & rooftop orange people
        for (let i = 0; i < state.people.length; i++) {
          const p = state.people[i];
          let py = gy;
          if (p.onRoofOf >= 0 && state.buildings[p.onRoofOf] && !state.buildings[p.onRoofOf].collapsed) {
            py = state.buildings[p.onRoofOf].y * height;
          }
          drawPerson(ctx, p.x * width, py, height * 0.065, p.phase);
        }

        // Blue attack helicopter & shots
        if (state.helicopter.active) {
          const heli = state.helicopter;
          drawHelicopter(ctx, heli.x * width, heli.y * height, height * 0.11, heli.vx >= 0 ? 1 : -1, heli.rotorPhase);
        }
        ctx.save();
        ctx.strokeStyle = COLORS.frogBlue;
        ctx.lineWidth = Math.max(2.5, width * 0.0028);
        for (let i = 0; i < state.shots.length; i++) {
          const s = state.shots[i];
          const sx = s.x * width;
          const sy = s.y * height;
          ctx.beginPath();
          ctx.moveTo(sx, sy);
          ctx.lineTo(sx - s.vx * width * 0.05, sy - s.vy * height * 0.05);
          ctx.stroke();
        }
        ctx.restore();

        // Blue military tank on the red street & oval tank shells (#4A86E8 matching Slide 10)
        if (state.tank && state.tank.active) {
          drawTank(
            ctx,
            state.tank.x * width,
            gy,
            height * 0.115,
            state.tank.facing,
            state.tank.treadPhase,
            state.tank.hitFlashTimer || 0,
            typeof state.tank.hp === 'number' ? state.tank.hp : TANK_MAX_HP
          );
        }
        for (let i = 0; i < state.tankShells.length; i++) {
          const sh = state.tankShells[i];
          ctx.save();
          ctx.translate(sh.x * width, sh.y * height);
          ctx.rotate(sh.angle);
          ctx.beginPath();
          ctx.ellipse(0, 0, height * 0.017, height * 0.0075, 0, 0, Math.PI * 2);
          ctx.fillStyle = COLORS.frogBlue;
          ctx.fill();
          ctx.strokeStyle = COLORS.strokeDark;
          ctx.lineWidth = 0.9;
          ctx.stroke();
          ctx.restore();
        }

        // Falling debris polygons
        for (let i = 0; i < state.debris.length; i++) {
          const d = state.debris[i];
          const alpha = Math.max(0, d.life / d.maxLife);
          const r = d.size * height * alpha;
          ctx.save();
          ctx.globalAlpha = alpha;
          drawPolygon(
            ctx,
            [[d.x * width - r, d.y * height - r], [d.x * width + r, d.y * height - r * 0.5], [d.x * width + r * 0.6, d.y * height + r], [d.x * width - r * 0.8, d.y * height + r * 0.7]],
            d.color,
            COLORS.strokeDark,
            0.8
          );
          ctx.restore();
        }

        // Giant yellow King Kong ape
        const m = state.monster;
        drawMonster(
          ctx,
          m.x * width,
          m.y * height,
          height * APE_H_NORM,
          m.facing,
          m.climbPhase,
          m.punchTimer,
          m.hitFlashTimer,
          m.stance || 'climb',
          m.walkPhase || 0,
          m.eatTimer || 0,
          m.punchHand || 1
        );
      }

      return {
        update,
        getProgress() {
          if ((state.visitBuildingsSmashed || 0) >= 1) {
            return { progress: 1, completed: true };
          }
          let maxProg = 0;
          for (let i = 0; i < state.buildings.length; i++) {
            const b = state.buildings[i];
            if (b.collapsed) {
              maxProg = 1;
              break;
            }
            if (b.collapsing) {
              maxProg = Math.max(maxProg, 0.75 + Math.min(1, b.collapseProgress) * 0.25);
            } else {
              const threshold = Math.max(1, Math.ceil(b.windows.length * 0.45));
              const smashed = b.windows.filter((w) => w.damage >= 2).length;
              const cracked = b.windows.filter((w) => w.damage === 1).length;
              const eff = smashed + cracked * 0.35;
              maxProg = Math.max(maxProg, Math.min(0.74, (eff / threshold) * 0.75));
            }
          }
          return { progress: maxProg, completed: false };
        },
        render,
        unmount() {
          surface.destroy();
        }
      };
    }
  };
})();
