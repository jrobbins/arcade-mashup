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

  const GROUND_Y = 0.930;

  function createCityBuildings() {
    // 3 skyscrapers matching Slide 15: light blue (4 stories), mauve (7 stories), pink (7 stories)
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
          windows.push({
            row: r,
            col: c,
            damage: 0, // 0 = intact, 1 = cracked, 2 = smashed hole
            hasPerson: (r === 1 && c === 3) || (r === 2 && c === 3 && idx > 0)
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

  function createStreetPeople() {
    return [
      { x: 0.34, vx: -0.05, phase: 0 },
      { x: 0.56, vx: 0.045, phase: 1.5 },
      { x: 0.80, vx: -0.055, phase: 3.1 }
    ];
  }

  function createInitialState() {
    return {
      buildings: createCityBuildings(),
      monster: {
        x: 0.18,
        y: 0.72,
        vy: 0,
        facing: 1, // 1 = right, -1 = left
        clinging: true,
        climbPhase: 0,
        punchTimer: 0,
        hitFlashTimer: 0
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
      shots: [],
      people: createStreetPeople(),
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
    // Oval cockpit fuselage (#4A86E8 matching Slide 15)
    ctx.beginPath();
    ctx.ellipse(0, 0, rx, ry, 0, 0, Math.PI * 2);
    ctx.fillStyle = COLORS.frogBlue;
    ctx.fill();
    ctx.restore();
  }

  // Giant yellow clinging/punching monster matching Slide 15 silhouette
  function drawMonster(ctx, cx, cy, h, facing, climbPhase, punchTimer, hitFlash) {
    const f = facing;
    const fill = hitFlash > 0 && Math.floor(hitFlash * 20) % 2 === 0 ? COLORS.white : COLORS.playerLime;
    const climbOff = Math.sin(climbPhase) * h * 0.07;
    const punchReach = punchTimer > 0 ? Math.sin((punchTimer / 0.22) * Math.PI) * h * 0.24 : 0;

    // Curved C-shaped giant monster back/body polygon
    const bodyPts = [];
    const segs = 12;
    for (let i = 0; i <= segs; i++) {
      const t = i / segs;
      const a = -Math.PI * 0.42 + t * Math.PI * 0.84;
      const outerX = cx - f * Math.cos(a) * h * 0.24;
      const outerY = cy + Math.sin(a) * h * 0.40;
      bodyPts.push([outerX, outerY]);
    }
    for (let i = segs; i >= 0; i--) {
      const t = i / segs;
      const a = -Math.PI * 0.42 + t * Math.PI * 0.84;
      const innerX = cx - f * Math.cos(a) * h * 0.04;
      const innerY = cy + Math.sin(a) * h * 0.34;
      bodyPts.push([innerX, innerY]);
    }
    drawPolygon(ctx, bodyPts, fill, COLORS.strokeDark, 1.2);

    // Giant round yellow head
    const headR = h * 0.165;
    ctx.beginPath();
    ctx.arc(cx - f * h * 0.06, cy - h * 0.36, headR, 0, Math.PI * 2);
    ctx.fillStyle = fill;
    ctx.fill();
    ctx.strokeStyle = COLORS.strokeDark;
    ctx.lineWidth = 1.2;
    ctx.stroke();

    // Upper grabbing/punching fist
    const pawR = h * 0.115;
    ctx.beginPath();
    ctx.arc(cx + f * (h * 0.12 + punchReach), cy - h * 0.16 + climbOff, pawR, 0, Math.PI * 2);
    ctx.fillStyle = fill;
    ctx.fill();
    ctx.strokeStyle = COLORS.strokeDark;
    ctx.lineWidth = 1.2;
    ctx.stroke();

    // Lower climbing foot/paw
    ctx.beginPath();
    ctx.arc(cx + f * h * 0.11, cy + h * 0.32 - climbOff, pawR, 0, Math.PI * 2);
    ctx.fillStyle = fill;
    ctx.fill();
    ctx.strokeStyle = COLORS.strokeDark;
    ctx.lineWidth = 1.2;
    ctx.stroke();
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
    drawMonster,

    mount(mainEl, handoff) {
      if (!window.rampageState) {
        window.rampageState = createInitialState();
      }
      const state = window.rampageState;
      state.visitBuildingsSmashed = 0;

      if (handoff || state.buildings.every((b) => b.collapsed)) {
        state.buildings = createCityBuildings();
        state.people = createStreetPeople();
        state.monster = {
          x: 0.18,
          y: 0.72,
          vy: 0,
          facing: 1,
          clinging: true,
          climbPhase: 0,
          punchTimer: 0,
          hitFlashTimer: 0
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
        state.shots = [];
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
          if (mx >= b.x - 0.045 && mx <= b.x + b.w + 0.045 && my >= b.y - 0.06 && my <= GROUND_Y + 0.02) {
            return b;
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

      function performPunch() {
        const m = state.monster;
        m.punchTimer = 0.22;
        const punchX = m.x + m.facing * 0.065;
        const punchY = m.y - 0.03;

        // Check punching the helicopter out of the sky!
        const heli = state.helicopter;
        if (heli.active && Math.hypot(punchX - heli.x, punchY - heli.y) < 0.11) {
          spawnDebris(heli.x, heli.y, COLORS.frogBlue, 10);
          heli.active = false;
          heli.respawnTimer = 4.0;
          sound.beep(680, 0.14, 'sawtooth', 0.055);
          return;
        }

        // Check punching nearest window on adjacent building
        let hitSomething = false;
        for (let bi = 0; bi < state.buildings.length; bi++) {
          const b = state.buildings[bi];
          if (b.collapsed || b.collapsing) continue;
          if (punchX < b.x - 0.05 || punchX > b.x + b.w + 0.05 || punchY < b.y - 0.06 || punchY > GROUND_Y) continue;

          let bestWin = null;
          let bestDist = 0.14;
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
              spawnDebris(wc.x, wc.y, COLORS.personOrange, 5);
              sound.beep(640, 0.09, 'triangle', 0.05);
            } else {
              sound.beep(190, 0.08, 'sawtooth', 0.05);
            }

            // Check if building structural damage triggers collapse!
            const smashedCount = b.windows.filter((w) => w.damage >= 2).length;
            if (smashedCount >= Math.ceil(b.windows.length * 0.45)) {
              b.collapsing = true;
              b.collapseProgress = 0;
              spawnDebris(b.x + b.w / 2, b.y + b.h * 0.5, b.color, 16);
              sound.beep(95, 0.35, 'sawtooth', 0.06);
            }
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
        m.hitFlashTimer = Math.max(0, m.hitFlashTimer - dt);

        // Input: Arrow keys or WASD
        const moveL = keys.ArrowLeft || codeDown.KeyA;
        const moveR = keys.ArrowRight || codeDown.KeyD;
        const moveU = keys.ArrowUp || codeDown.KeyW;
        const moveD = keys.ArrowDown || codeDown.KeyS;

        const speedX = 0.36;
        const speedY = 0.38;
        if (moveL) { m.x -= speedX * dt; m.facing = -1; m.climbPhase += dt * 12; }
        if (moveR) { m.x += speedX * dt; m.facing = 1; m.climbPhase += dt * 12; }
        m.x = Math.max(0.05, Math.min(0.95, m.x));

        const adjBldg = findAdjacentBuilding(m.x, m.y);
        if (adjBldg && (moveU || moveD || m.clinging)) {
          m.clinging = true;
          m.vy = 0;
          if (moveU) { m.y -= speedY * dt; m.climbPhase += dt * 13; }
          if (moveD) { m.y += speedY * dt; m.climbPhase += dt * 13; }
          const topClamp = adjBldg.y - 0.03;
          const botClamp = GROUND_Y - 0.11;
          m.y = Math.max(topClamp, Math.min(botClamp, m.y));
          if (m.y >= botClamp - 0.005 && !moveU) {
            m.clinging = false;
          }
        } else {
          m.clinging = false;
          // Gravity when off a building
          m.vy += 1.45 * dt;
          m.y += m.vy * dt;
          if (m.y >= GROUND_Y - 0.11) {
            m.y = GROUND_Y - 0.11;
            m.vy = 0;
          }
        }

        // Punch on Spacebar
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

        // Update scurrying street people (monster grabs/eats on touch!)
        for (let i = state.people.length - 1; i >= 0; i--) {
          const p = state.people[i];
          p.phase += dt * 10;
          p.x += p.vx * dt;
          if (p.x < 0.06 || p.x > 0.94) p.vx *= -1;
          if (Math.hypot(p.x - m.x, (GROUND_Y - 0.04) - m.y) < 0.085) {
            spawnDebris(p.x, GROUND_Y - 0.04, COLORS.personOrange, 5);
            state.people.splice(i, 1);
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

        // Green ground strip (#93C47D)
        const gx = width * 0.014;
        const gw = width * 0.972;
        const gy = GROUND_Y * height;
        const gh = height * 0.044;
        drawPolygon(ctx, [[gx, gy], [gx + gw, gy], [gx + gw, gy + gh], [gx, gy + gh]], COLORS.tempestWeb, COLORS.strokeDark, 1);

        // Street orange people
        for (let i = 0; i < state.people.length; i++) {
          const p = state.people[i];
          drawPerson(ctx, p.x * width, gy, height * 0.065, p.phase);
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

        // Giant yellow monster
        const m = state.monster;
        drawMonster(ctx, m.x * width, m.y * height, height * 0.27, m.facing, m.climbPhase, m.punchTimer, m.hitFlashTimer);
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
