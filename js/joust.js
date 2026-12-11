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

  // 7 green trapezoid platforms matching Slide 12 layout
  const PLATFORMS = [
    { x: 0.095, y: 0.855, w: 0.805, h: 0.050, padX: 0.408, padW: 0.165, pedestal: true },
    { x: 0.025, y: 0.558, w: 0.248, h: 0.048, padX: 0.096, padW: 0.165 },
    { x: 0.360, y: 0.558, w: 0.248, h: 0.048 },
    { x: 0.690, y: 0.350, w: 0.248, h: 0.048, padX: 0.761, padW: 0.165 },
    { x: 0.283, y: 0.262, w: 0.248, h: 0.048, padX: 0.354, padW: 0.165 },
    { x: -0.015, y: 0.256, w: 0.148, h: 0.048 },
    { x: 0.850, y: 0.262, w: 0.165, h: 0.048 }
  ];

  const FOOT_OFFSET = 0.075;

  const SPAWN_PADS = [
    { x: 0.436, y: 0.262 - FOOT_OFFSET, padY: 0.262 },
    { x: 0.178, y: 0.558 - FOOT_OFFSET, padY: 0.558 },
    { x: 0.843, y: 0.350 - FOOT_OFFSET, padY: 0.350 },
    { x: 0.490, y: 0.855 - FOOT_OFFSET, padY: 0.855 }
  ];

  const LAVA_Y = 0.905;
  const TARGET_KNIGHTS_DEFEATED = 10;
  const RESPAWN_RISE_DUR = 0.75;

  function makeEnemy(x, y, facing = 1, spawnPad = null) {
    return {
      x: spawnPad ? spawnPad.x : x,
      y: spawnPad ? spawnPad.padY - FOOT_OFFSET : y,
      vx: spawnPad ? 0 : facing * 0.16,
      vy: 0,
      facing,
      wingPhase: Math.random() * 6,
      legPhase: 0,
      flapTimer: 0.2 + Math.random() * 0.4,
      targetY: 0.2 + Math.random() * 0.5,
      grounded: Boolean(spawnPad),
      spawnTimer: spawnPad ? RESPAWN_RISE_DUR : 0,
      spawnPadY: spawnPad ? spawnPad.padY : null
    };
  }

  function createInitialJoustState() {
    const startPad = SPAWN_PADS[0];
    return {
      player: {
        x: startPad.x,
        y: startPad.padY - FOOT_OFFSET,
        vx: 0,
        vy: 0,
        facing: 1,
        grounded: true,
        wingFlap: 0,
        legPhase: 0,
        invulnTimer: RESPAWN_RISE_DUR + 0.9,
        respawnTimer: RESPAWN_RISE_DUR,
        respawnPadY: startPad.padY
      },
      enemies: [
        // 2 purple/deep-blue buzzard riders spawning from pads rising from 0 height to full height
        makeEnemy(0, 0, 1, SPAWN_PADS[1]),
        makeEnemy(0, 0, -1, SPAWN_PADS[2])
      ],
      eggs: [],
      bursts: [],
      lavaPhase: 0,
      wave: 1,
      waveTimer: 0,
      visitKnightsDefeated: 0
    };
  }

  function drawPlatform(ctx, plat, width, height) {
    const x = plat.x * width;
    const y = plat.y * height;
    const w = plat.w * width;
    const h = plat.h * height;
    const bevel = h * 0.32;

    if (plat.pedestal) {
      const px = width * 0.338;
      const pw = width * 0.312;
      const ph = height * 0.132;
      drawPolygon(
        ctx,
        [
          [px + pw * 0.08, y],
          [px + pw * 0.92, y],
          [px + pw, y + ph],
          [px, y + ph]
        ],
        COLORS.joustGreen,
        null,
        0
      );
    }

    // Dark green inverted trapezoid (#38761D)
    drawPolygon(
      ctx,
      [
        [x, y],
        [x + w, y],
        [x + w - bevel, y + h],
        [x + bevel, y + h]
      ],
      COLORS.joustGreen,
      null,
      0
    );

    // Lighter green inlaid spawn pad (#B6D7A8)
    if (plat.padX !== undefined) {
      const padX = plat.padX * width;
      const padW = plat.padW * width;
      const padH = h * 0.56;
      const pb = padH * 0.25;
      drawPolygon(
        ctx,
        [
          [padX + pb, y],
          [padX + padW - pb, y],
          [padX + padW, y + padH],
          [padX, y + padH]
        ],
        COLORS.joustPad,
        null,
        0
      );
    }
  }

  function drawRider(ctx, cx, cy, size, facing, isPlayer, wingLift, legPhase, grounded) {
    const f = facing;
    // Updated Slide 16 colors: golden ostrich + yellow knight vs purple buzzard + deep-blue knight
    const bodyColor = isPlayer ? COLORS.qixGold : COLORS.ghostPurple;
    const neckColor = COLORS.goldCity; // #FFE599 neck, head & legs
    const knightColor = isPlayer ? COLORS.playerLime : '#0B5394';
    const visorColor = isPlayer ? COLORS.white : COLORS.blue4;
    const lanceColor = '#D9D9D9';
    const rx = size * 0.56;
    const ry = size * 0.42;

    // Tall ostrich/buzzard legs when standing/walking on a platform (tucked when flying)
    if (grounded) {
      const stride = Math.sin(legPhase) * size * 0.22;
      const legLen = size * 0.78;
      const hipY = cy + ry * 0.62;
      const footY = hipY + legLen;
      ctx.save();
      ctx.strokeStyle = neckColor;
      ctx.lineWidth = Math.max(3, size * 0.115);
      ctx.lineCap = 'butt';
      ctx.beginPath();
      ctx.moveTo(cx - rx * 0.28, hipY);
      ctx.lineTo(cx - rx * 0.28 - stride, footY);
      ctx.moveTo(cx + rx * 0.28, hipY);
      ctx.lineTo(cx + rx * 0.28 + stride, footY);
      ctx.stroke();

      // Small forward-pointing bird feet resting on the platform
      ctx.lineWidth = Math.max(2.2, size * 0.08);
      ctx.beginPath();
      ctx.moveTo(cx - rx * 0.28 - stride - f * size * 0.05, footY);
      ctx.lineTo(cx - rx * 0.28 - stride + f * size * 0.14, footY);
      ctx.moveTo(cx + rx * 0.28 + stride - f * size * 0.05, footY);
      ctx.lineTo(cx + rx * 0.28 + stride + f * size * 0.14, footY);
      ctx.stroke();
      ctx.restore();
    }

    // Long angled ostrich/buzzard neck + teardrop bird head/beak (#FFE599 matching Slide 16)
    const neckBaseX = cx + f * rx * 0.52;
    const neckBaseY = cy + ry * 0.10;
    const neckMidX = cx + f * rx * 0.92;
    const neckMidY = cy - ry * 0.45;
    const headTipX = cx + f * rx * 1.48;
    const headTipY = cy - ry * 1.20;
    ctx.save();
    ctx.strokeStyle = neckColor;
    ctx.lineWidth = Math.max(3, size * 0.125);
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    ctx.beginPath();
    ctx.moveTo(neckBaseX, neckBaseY);
    ctx.lineTo(neckMidX, neckMidY);
    ctx.lineTo(headTipX, headTipY);
    ctx.stroke();

    // Bird head & pointed beak
    drawPolygon(
      ctx,
      [
        [headTipX - f * size * 0.08, headTipY - size * 0.09],
        [headTipX + f * size * 0.14, headTipY - size * 0.04],
        [headTipX + f * size * 0.22, headTipY + size * 0.08],
        [headTipX + f * size * 0.02, headTipY + size * 0.08]
      ],
      neckColor,
      null,
      0
    );
    ctx.restore();

    // Triangular flapping wing / tail behind mount (matching Slide 16 rtTriangle)
    const wingY = cy - ry * (0.25 + wingLift * 0.65);
    drawPolygon(
      ctx,
      [
        [cx - f * rx * 0.35, cy + ry * 0.18],
        [cx - f * rx * 1.48, cy + ry * 0.18],
        [cx - f * rx * 1.48, wingY - ry * 0.92]
      ],
      bodyColor,
      null,
      0
    );

    // Mount oval body
    ctx.beginPath();
    ctx.ellipse(cx, cy + ry * 0.08, rx, ry, 0, 0, Math.PI * 2);
    ctx.fillStyle = bodyColor;
    ctx.fill();

    // Knight torso oval
    ctx.beginPath();
    ctx.ellipse(cx + f * rx * 0.06, cy - ry * 0.85, rx * 0.46, ry * 0.92, 0, 0, Math.PI * 2);
    ctx.fillStyle = knightColor;
    ctx.fill();

    // Rounded rectangular knight helmet head (matching Slide 16 roundRect)
    const helmW = rx * 0.92;
    const helmH = ry * 1.05;
    const helmX = cx + f * rx * 0.06 - helmW / 2;
    const helmY = cy - ry * 2.15;
    const hr = Math.min(helmW, helmH) * 0.24;
    ctx.beginPath();
    ctx.moveTo(helmX + hr, helmY);
    ctx.lineTo(helmX + helmW - hr, helmY);
    ctx.quadraticCurveTo(helmX + helmW, helmY, helmX + helmW, helmY + hr);
    ctx.lineTo(helmX + helmW, helmY + helmH - hr);
    ctx.quadraticCurveTo(helmX + helmW, helmY + helmH, helmX + helmW - hr, helmY + helmH);
    ctx.lineTo(helmX + hr, helmY + helmH);
    ctx.quadraticCurveTo(helmX, helmY + helmH, helmX, helmY + helmH - hr);
    ctx.lineTo(helmX, helmY + hr);
    ctx.quadraticCurveTo(helmX, helmY, helmX + hr, helmY);
    ctx.closePath();
    ctx.fillStyle = knightColor;
    ctx.fill();

    // Horizontal visor slit on front of knight helmet
    const visW = helmW * 0.56;
    const visH = helmH * 0.28;
    const visX = f >= 0 ? helmX + helmW - visW - helmW * 0.05 : helmX + helmW * 0.05;
    const visY = helmY + helmH * 0.26;
    drawPolygon(
      ctx,
      [[visX, visY], [visX + visW, visY], [visX + visW, visY + visH], [visX, visY + visH]],
      visorColor,
      null,
      0
    );

    // Tapered pointed silver-grey lance (#D9D9D9 matching Slide 16 trapezoid spear)
    const lanceY = cy - ry * 0.92;
    const lanceStartX = cx - f * rx * 0.06;
    const lanceLen = size * 1.42;
    const lanceBaseH = Math.max(4.5, size * 0.16);
    const lanceTipH = Math.max(1.2, size * 0.025);
    drawPolygon(
      ctx,
      [
        [lanceStartX, lanceY - lanceBaseH / 2],
        [lanceStartX + f * lanceLen, lanceY - lanceTipH / 2],
        [lanceStartX + f * lanceLen, lanceY + lanceTipH / 2],
        [lanceStartX, lanceY + lanceBaseH / 2]
      ],
      lanceColor,
      null,
      0
    );
  }

  window.ArcadeMashup.slides.joust = {
    id: 'joust',
    title: 'Joust',
    duration: DEFAULT_SLIDE_DURATION_SEC,
    transition: 'slide-from-right',
    transitionDuration: DEFAULT_TRANSITION_DURATION_SEC,
    stateVarName: 'joustState',
    PLATFORMS,
    LAVA_Y,
    drawPlatform,
    drawRider,
    makeEnemy,

    mount(mainEl, handoff) {
      if (!window.joustState) {
        window.joustState = createInitialJoustState();
      }
      const state = window.joustState;

      if (handoff || (state.visitKnightsDefeated || 0) >= TARGET_KNIGHTS_DEFEATED) {
        const fresh = createInitialJoustState();
        if (handoff) {
          if (typeof handoff.playerX === 'number') fresh.player.x = Math.max(0.06, Math.min(0.94, handoff.playerX));
          if (typeof handoff.playerY === 'number') fresh.player.y = Math.max(0.10, Math.min(0.76, handoff.playerY));
          fresh.player.vx = 0;
          fresh.player.vy = 0;
          fresh.player.grounded = false;
          fresh.player.respawnTimer = 0;
          fresh.player.invulnTimer = 1.0;
        }
        Object.assign(state, fresh);
      } else {
        state.visitKnightsDefeated = 0;
      }

      const surface = createHiDPICanvas(mainEl);

      function spawnBurst(x, y, color, count = 7) {
        for (let i = 0; i < count; i++) {
          const a = (Math.PI * 2 * i) / count + Math.random() * 0.4;
          const spd = 0.08 + Math.random() * 0.14;
          state.bursts.push({
            x, y,
            vx: Math.cos(a) * spd,
            vy: Math.sin(a) * spd,
            life: 0.36,
            maxLife: 0.36,
            color
          });
        }
      }

      function applyPhysics(ent, dt, halfW, footOffset, headOffset) {
        const prevY = ent.y;
        ent.vy += 0.92 * dt; // Gravity
        ent.vy = Math.min(0.68, ent.vy);

        ent.x += ent.vx * dt;
        ent.y += ent.vy * dt;

        // Horizontal wrap-around
        if (ent.x < 0) ent.x += 1;
        if (ent.x >= 1) ent.x -= 1;

        // Ceiling bounce
        if (ent.y - headOffset < 0.02) {
          ent.y = 0.02 + headOffset;
          ent.vy = Math.abs(ent.vy) * 0.45;
        }

        // Platform collisions
        ent.grounded = false;
        for (let i = 0; i < PLATFORMS.length; i++) {
          const p = PLATFORMS[i];
          if (ent.x + halfW > p.x && ent.x - halfW < p.x + p.w) {
            // Landing on top
            if (ent.vy >= 0 && prevY + footOffset <= p.y + 0.02 && ent.y + footOffset >= p.y) {
              ent.y = p.y - footOffset;
              ent.vy = 0;
              ent.grounded = true;
            } else if (ent.vy < 0 && prevY - headOffset >= p.y + p.h - 0.02 && ent.y - headOffset <= p.y + p.h) {
              // Bumping underside
              ent.y = p.y + p.h + headOffset;
              ent.vy = Math.abs(ent.vy) * 0.4;
            }
          }
        }
      }

      function respawnPlayer() {
        const p = state.player;
        spawnBurst(p.x, p.y, COLORS.playerLime, 10);
        // Pick a spawn pad (preferring one clear of enemy knights)
        let pad = SPAWN_PADS[Math.floor(Math.random() * SPAWN_PADS.length)];
        const safePads = SPAWN_PADS.filter((sp) =>
          state.enemies.every((e) => Math.hypot(e.x - sp.x, e.y - sp.y) > 0.14)
        );
        if (safePads.length > 0) {
          pad = safePads[Math.floor(Math.random() * safePads.length)];
        }
        p.x = pad.x;
        p.y = pad.padY - FOOT_OFFSET;
        p.vx = 0;
        p.vy = 0;
        p.grounded = true;
        p.wingFlap = 0;
        p.respawnTimer = RESPAWN_RISE_DUR;
        p.respawnPadY = pad.padY;
        p.invulnTimer = RESPAWN_RISE_DUR + 1.2;
        sound.beep(150, 0.18, 'sawtooth', 0.05);
        sound.beep(480, 0.16, 'triangle', 0.04);
      }

      function pickEnemySpawnPad() {
        const p = state.player;
        const candidates = SPAWN_PADS.filter((sp) => {
          const farFromPlayer = Math.hypot(p.x - sp.x, p.y - sp.y) > 0.14;
          const padFree = state.enemies.every((e) => (e.spawnTimer || 0) <= 0 || Math.abs(e.x - sp.x) > 0.05 || Math.abs((e.spawnPadY || 0) - sp.padY) > 0.05);
          return farFromPlayer && padFree;
        });
        const pool = candidates.length > 0 ? candidates : SPAWN_PADS;
        return pool[state.wave % pool.length];
      }

      function update(dt) {
        state.lavaPhase += dt * 3.2;
        const p = state.player;
        p.invulnTimer = Math.max(0, p.invulnTimer - dt);
        p.wingFlap = Math.max(0, p.wingFlap - dt * 5.5);

        if ((p.respawnTimer || 0) > 0) {
          p.respawnTimer = Math.max(0, p.respawnTimer - dt);
          p.vx = 0;
          p.vy = 0;
          p.grounded = true;
          p.y = p.respawnPadY - FOOT_OFFSET;
        } else {
          // Horizontal acceleration & glide (Arrow keys or A/D)
          const accel = p.grounded ? 1.15 : 0.72;
          if (keys.ArrowLeft || codeDown.KeyA) {
            p.vx -= accel * dt;
            p.facing = -1;
          } else if (keys.ArrowRight || codeDown.KeyD) {
            p.vx += accel * dt;
            p.facing = 1;
          } else if (p.grounded) {
            p.vx *= Math.pow(0.06, dt);
          } else {
            p.vx *= Math.pow(0.72, dt);
          }
          p.vx = Math.max(-0.44, Math.min(0.44, p.vx));

          // Flap wings on Spacebar, ArrowUp, or W
          if (justPressed.Space || justPressed.ArrowUp || codeJustPressed.KeyW) {
            p.vy = Math.max(-0.56, p.vy - 0.38);
            if (p.vy > -0.28) p.vy = -0.34;
            p.wingFlap = 1;
            sound.beep(420, 0.045, 'triangle', 0.04);
          }

          applyPhysics(p, dt, 0.025, FOOT_OFFSET, 0.055);
          if (p.grounded && Math.abs(p.vx) > 0.02) {
            p.legPhase += Math.abs(p.vx) * dt * 32;
          }

          // Lava hazard -> infinite lives seamless respawn on a pad
          if (p.y + 0.035 >= LAVA_Y) {
            respawnPlayer();
          }
        }

        // Update enemy buzzard knights
        for (let i = state.enemies.length - 1; i >= 0; i--) {
          const e = state.enemies[i];
          if ((e.spawnTimer || 0) > 0) {
            e.spawnTimer = Math.max(0, e.spawnTimer - dt);
            e.vx = 0;
            e.vy = 0;
            e.grounded = true;
            e.y = (e.spawnPadY || 0.558) - FOOT_OFFSET;
            if (e.spawnTimer <= 0) {
              e.vx = e.facing * 0.16;
              e.vy = -0.16;
            }
            continue;
          }

          e.wingPhase += dt * 11;
          e.flapTimer -= dt;

          // Steer gently toward player horizontally & flap to desired height
          const dxToPlayer = p.x - e.x;
          const wrappedDx = dxToPlayer > 0.5 ? dxToPlayer - 1 : dxToPlayer < -0.5 ? dxToPlayer + 1 : dxToPlayer;
          e.vx += Math.sign(wrappedDx) * 0.24 * dt;
          e.vx = Math.max(-0.28, Math.min(0.28, e.vx));
          if (Math.abs(e.vx) > 0.03) e.facing = e.vx > 0 ? 1 : -1;

          if (e.flapTimer <= 0) {
            const desiredY = Math.min(0.75, Math.max(0.14, p.y - 0.04));
            if (e.y > desiredY || e.y > 0.72) {
              e.vy = -0.30 - Math.random() * 0.09;
            }
            e.flapTimer = 0.28 + Math.random() * 0.3;
          }

          applyPhysics(e, dt, 0.025, FOOT_OFFSET, 0.055);
          if (e.grounded && Math.abs(e.vx) > 0.02) {
            e.legPhase = (e.legPhase || 0) + Math.abs(e.vx) * dt * 28;
          }

          // Prevent enemies from plunging into lava
          if (e.y > 0.80) {
            e.vy = -0.42;
          }

          // Lance jousting collision with player (ignored while player is rising from a spawn pad)
          if ((p.respawnTimer || 0) <= 0) {
            const cdx = Math.abs(e.x - p.x);
            const wrappedDistX = Math.min(cdx, 1 - cdx);
            const cdy = Math.abs(e.y - p.y);
            if (wrappedDistX < 0.055 && cdy < 0.078) {
              if (p.y < e.y - 0.016) {
                // Player's lance is higher -> defeat enemy into bouncing egg!
                spawnBurst(e.x, e.y, COLORS.blueDark, 7);
                state.eggs.push({
                  x: e.x,
                  y: e.y,
                  vx: e.vx * 0.7,
                  vy: -0.22,
                  hatchTimer: 5.5,
                  grounded: false
                });
                state.enemies.splice(i, 1);
                state.visitKnightsDefeated = (state.visitKnightsDefeated || 0) + 1;
                p.vy = -0.24;
                sound.beep(660, 0.09, 'square', 0.05);
              } else if (e.y < p.y - 0.016 && p.invulnTimer <= 0) {
                // Enemy's lance is higher -> respawn player on a pad rising from 0 height
                respawnPlayer();
              } else {
                // Equal height -> clash & bounce apart!
                const push = wrappedDx >= 0 ? -0.26 : 0.26;
                p.vx = push;
                e.vx = -push;
                sound.beep(500, 0.05, 'square', 0.04);
              }
            }
          }
        }

        // Update eggs (collect on touch, hatch if left uncollected)
        for (let i = state.eggs.length - 1; i >= 0; i--) {
          const egg = state.eggs[i];
          egg.vx *= Math.pow(0.5, dt);
          applyPhysics(egg, dt, 0.014, 0.02, 0.02);
          egg.hatchTimer -= dt;

          const cdx = Math.min(Math.abs(egg.x - p.x), 1 - Math.abs(egg.x - p.x));
          if (cdx < 0.045 && Math.abs(egg.y - p.y) < 0.06) {
            spawnBurst(egg.x, egg.y, COLORS.goldCity, 5);
            state.eggs.splice(i, 1);
            sound.beep(780, 0.07, 'triangle', 0.05);
          } else if (egg.y >= LAVA_Y) {
            state.eggs.splice(i, 1);
          } else if (egg.hatchTimer <= 0) {
            state.enemies.push(makeEnemy(egg.x, egg.y - 0.03, Math.random() < 0.5 ? -1 : 1));
            state.eggs.splice(i, 1);
            sound.beep(320, 0.08, 'square', 0.04);
          }
        }

        // Keep enemy knights coming briskly until 10 knights are defeated (rising from spawn pads!)
        if (state.enemies.length < 3 && (state.visitKnightsDefeated || 0) < TARGET_KNIGHTS_DEFEATED) {
          state.waveTimer += dt;
          if (state.waveTimer >= (state.enemies.length === 0 ? 0.55 : 1.8)) {
            state.waveTimer = 0;
            state.wave += 1;
            const pad = pickEnemySpawnPad();
            state.enemies.push(makeEnemy(0, 0, state.wave % 2 === 0 ? 1 : -1, pad));
            sound.beep(540, 0.10, 'triangle', 0.04);
          }
        }

        // Update bursts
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

        // Undulating red lava along bottom (#FF0000 matching Slide 12)
        const lavaTop = LAVA_Y * height;
        const lavaPts = [[0, height]];
        const segs = 28;
        for (let i = 0; i <= segs; i++) {
          const lx = (width * i) / segs;
          const wave = Math.sin(i * 0.9 + state.lavaPhase) * height * 0.022 +
                       Math.cos(i * 1.7 - state.lavaPhase * 0.8) * height * 0.01;
          lavaPts.push([lx, lavaTop + wave]);
        }
        lavaPts.push([width, height]);
        drawPolygon(ctx, lavaPts, COLORS.brightRed, null, 0);

        // Green trapezoid platforms + spawn pads
        for (let i = 0; i < PLATFORMS.length; i++) {
          drawPlatform(ctx, PLATFORMS[i], width, height);
        }

        // Bouncing eggs
        for (let i = 0; i < state.eggs.length; i++) {
          const egg = state.eggs[i];
          const wobble = egg.hatchTimer < 1.5 ? Math.sin(egg.hatchTimer * 28) * 3 : 0;
          ctx.beginPath();
          ctx.ellipse(egg.x * width + wobble, egg.y * height, height * 0.016, height * 0.022, 0, 0, Math.PI * 2);
          ctx.fillStyle = COLORS.goldCity;
          ctx.fill();
          ctx.strokeStyle = COLORS.strokeDark;
          ctx.lineWidth = 1.2;
          ctx.stroke();
        }

        // Helper: render a spawning knight rising out of a pad from 0 height to full height
        function drawRisingRider(xNorm, yNorm, padYNorm, timer, facing, isPlayer, riderSize) {
          const riseFrac = Math.max(0, Math.min(1, 1 - timer / RESPAWN_RISE_DUR));
          const padTopPx = (padYNorm || 0.855) * height;
          const fullRiderH = riderSize * 2.15;
          const riseOffsetPx = (1 - riseFrac) * fullRiderH;
          ctx.save();
          ctx.beginPath();
          ctx.rect(0, 0, width, padTopPx);
          ctx.clip();
          drawRider(ctx, xNorm * width, yNorm * height + riseOffsetPx, riderSize, facing, isPlayer, 0, 0, true);
          ctx.restore();
        }

        // Enemy buzzard knights (#0B5394 + #A64D79 + silver lance)
        const riderSize = height * 0.072;
        for (let i = 0; i < state.enemies.length; i++) {
          const e = state.enemies[i];
          if ((e.spawnTimer || 0) > 0) {
            drawRisingRider(e.x, e.y, e.spawnPadY, e.spawnTimer, e.facing, false, riderSize);
          } else {
            const wingLift = 0.5 + 0.5 * Math.sin(e.wingPhase);
            drawRider(ctx, e.x * width, e.y * height, riderSize, e.facing, false, wingLift, e.legPhase || 0, e.grounded);
          }
        }

        // Player yellow/cream ostrich knight (#EEFF41 + #F1C232 + silver lance)
        const p = state.player;
        if ((p.respawnTimer || 0) > 0) {
          drawRisingRider(p.x, p.y, p.respawnPadY, p.respawnTimer, p.facing, true, riderSize);
        } else {
          const blinkOff = p.invulnTimer > 0 && Math.floor(p.invulnTimer * 16) % 2 === 0;
          if (!blinkOff) {
            drawRider(ctx, p.x * width, p.y * height, riderSize, p.facing, true, p.wingFlap, p.legPhase, p.grounded);
          }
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
            [
              [b.x * width, b.y * height - r],
              [b.x * width + r, b.y * height],
              [b.x * width, b.y * height + r],
              [b.x * width - r, b.y * height]
            ],
            b.color,
            null,
            0
          );
          ctx.restore();
        }
      }

      return {
        update,
        getProgress() {
          const defeated = state.visitKnightsDefeated || 0;
          return {
            progress: Math.min(1, defeated / TARGET_KNIGHTS_DEFEATED),
            completed: defeated >= TARGET_KNIGHTS_DEFEATED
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
