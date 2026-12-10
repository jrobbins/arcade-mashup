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

  const TARGET_DEFEATED_ENEMIES = 20;
  const MAX_PLAYER_SHOTS = 2;
  const PLAYER_Y = 0.90;
  const PLAYER_W = 0.060;
  const PLAYER_H = 0.088;

  // Slide 10 exact 18-slot formation (3 green bosses, 5 red, 5 red, 5 blue) with generous 0.10 x / 0.12 y spacing
  const FORMATION_SLOTS = (() => {
    const slots = [];
    const bossXs = [0.40, 0.50, 0.60];
    for (let i = 0; i < bossXs.length; i++) {
      slots.push({ slotIndex: slots.length, row: 0, x: bossXs[i], y: 0.10, tier: 0 });
    }
    const rowXs = [0.30, 0.40, 0.50, 0.60, 0.70];
    const rowSpecs = [
      { row: 1, y: 0.22, tier: 1 },
      { row: 2, y: 0.34, tier: 1 },
      { row: 3, y: 0.46, tier: 2 }
    ];
    for (let r = 0; r < rowSpecs.length; r++) {
      for (let c = 0; c < rowXs.length; c++) {
        slots.push({
          slotIndex: slots.length,
          row: rowSpecs[r].row,
          x: rowXs[c],
          y: rowSpecs[r].y,
          tier: rowSpecs[r].tier
        });
      }
    }
    return slots;
  })();

  // Slide 5 Galaga tier colors: 0 = Green Boss, 1 = Red Butterfly, 2 = Blue Bee
  const TIER_COLORS = {
    0: COLORS.frogGreen, // #00FF00
    1: COLORS.brightRed, // #FF0000
    2: COLORS.frogBlue   // #4A86E8
  };

  function getGalagaShipPolygon(cx, cy, w, h) {
    // Swept-wing upward-pointing Galaga starfighter matching Slide 5's yellow chevron silhouette
    return [
      [cx, cy - h * 0.52],
      [cx + w * 0.14, cy - h * 0.18],
      [cx + w * 0.50, cy + h * 0.28],
      [cx + w * 0.36, cy + h * 0.48],
      [cx + w * 0.14, cy + h * 0.16],
      [cx + w * 0.10, cy + h * 0.36],
      [cx - w * 0.10, cy + h * 0.36],
      [cx - w * 0.14, cy + h * 0.16],
      [cx - w * 0.36, cy + h * 0.48],
      [cx - w * 0.50, cy + h * 0.28],
      [cx - w * 0.14, cy - h * 0.18]
    ];
  }

  function getGalagaEnemyPolygon(tier, frame, cx, cy, w, h, angle = 0) {
    const flap = Math.sin(frame) * 0.16;
    let local;
    if (tier === 0) {
      // Boss Galaga (green crown/winged mothership)
      local = [
        [0, -h * 0.48],
        [w * 0.20, -h * 0.28],
        [w * 0.52, -h * (0.14 - flap)],
        [w * 0.46, h * 0.36],
        [w * 0.18, h * 0.24],
        [w * 0.10, h * 0.48],
        [-w * 0.10, h * 0.48],
        [-w * 0.18, h * 0.24],
        [-w * 0.46, h * 0.36],
        [-w * 0.52, -h * (0.14 - flap)],
        [-w * 0.20, -h * 0.28]
      ];
    } else if (tier === 1) {
      // Red Butterfly (swept double-wing Galaga silhouette)
      local = [
        [0, -h * 0.44],
        [w * 0.18, -h * 0.22],
        [w * 0.52, -h * (0.34 - flap)],
        [w * 0.38, h * 0.08],
        [w * 0.46, h * (0.42 + flap * 0.6)],
        [w * 0.12, h * 0.24],
        [0, h * 0.44],
        [-w * 0.12, h * 0.24],
        [-w * 0.46, h * (0.42 + flap * 0.6)],
        [-w * 0.38, h * 0.08],
        [-w * 0.52, -h * (0.34 - flap)],
        [-w * 0.18, -h * 0.22]
      ];
    } else {
      // Blue Bee / Zako (compact dart-winged Galaga bug)
      local = [
        [0, -h * 0.46],
        [w * 0.22, -h * 0.14],
        [w * 0.50, h * (0.04 + flap)],
        [w * 0.26, h * 0.32],
        [w * 0.12, h * 0.48],
        [-w * 0.12, h * 0.48],
        [-w * 0.26, h * 0.32],
        [-w * 0.50, h * (0.04 + flap)],
        [-w * 0.22, -h * 0.14]
      ];
    }

    const cos = Math.cos(angle);
    const sin = Math.sin(angle);
    return local.map(([lx, ly]) => [
      cx + lx * cos - ly * sin,
      cy + lx * sin + ly * cos
    ]);
  }

  function makeGalagaEnemy(homeX, homeY, tier, slotIndex = -1) {
    const isBoss = tier === 0;
    return {
      slotIndex,
      homeX,
      homeY,
      x: homeX,
      y: homeY,
      w: isBoss ? 0.056 : 0.046,
      h: isBoss ? 0.062 : 0.052,
      tier,
      hp: isBoss ? 2 : 1,
      maxHp: isBoss ? 2 : 1,
      color: TIER_COLORS[tier] || COLORS.frogBlue,
      alive: true,
      mode: 'formation', // 'formation' | 'diving' | 'returning'
      diveT: 0,
      diveDir: 1,
      diveStartX: homeX,
      diveStartY: homeY,
      diveTargetX: 0.5,
      diveShotsFired: 0,
      angle: 0,
      phase: Math.random() * Math.PI * 2
    };
  }

  function createDefaultFormation() {
    // 18 well-spaced enemies matching Slide 10 (3 green bosses, 5 red, 5 red, 5 blue)
    return FORMATION_SLOTS.map((s) => makeGalagaEnemy(s.x, s.y, s.tier, s.slotIndex));
  }

  function createStars() {
    const stars = [];
    for (let i = 0; i < 42; i++) {
      stars.push({
        x: Math.random(),
        y: Math.random(),
        speed: 0.04 + Math.random() * 0.10,
        size: 1.2 + Math.random() * 1.6,
        alpha: 0.25 + Math.random() * 0.45
      });
    }
    return stars;
  }

  function createInitialGalagaState() {
    const enemies = createDefaultFormation();
    return {
      playerX: 0.50,
      playerRecoil: 0,
      playerInvulnTimer: 0,
      playerFireCooldown: 0,
      playerShots: [],
      enemies,
      reserveCount: 10, // Reinforcements fly into empty slots so 20 can be defeated without overcrowding
      reinforceCooldown: 1.2,
      initialEnemyCount: enemies.length,
      visitEnemiesEliminated: 0,
      enemyShots: [],
      formationClock: 0,
      diveCooldown: 0.9,
      bursts: [],
      stars: createStars()
    };
  }

  window.ArcadeMashup.slides.galaga = {
    id: 'galaga',
    title: 'Galaga',
    duration: DEFAULT_SLIDE_DURATION_SEC,
    transition: 'slide-from-right',
    transitionDuration: DEFAULT_TRANSITION_DURATION_SEC,
    stateVarName: 'galagaState',
    PLAYER_Y,
    PLAYER_W,
    PLAYER_H,
    TIER_COLORS,
    FORMATION_SLOTS,
    makeGalagaEnemy,
    createDefaultFormation,
    getGalagaShipPolygon,
    getGalagaEnemyPolygon,

    mount(mainEl, handoff) {
      if (!window.galagaState) {
        window.galagaState = createInitialGalagaState();
      }
      const state = window.galagaState;
      state.visitEnemiesEliminated = 0;

      if (handoff) {
        if (typeof handoff.playerX === 'number') {
          state.playerX = Math.max(0.05, Math.min(0.95, handoff.playerX));
        }
        if (Array.isArray(handoff.enemies) && handoff.enemies.length > 0) {
          state.enemies = handoff.enemies;
        } else {
          state.enemies = createDefaultFormation();
        }
        const aliveStart = state.enemies.filter((e) => e.alive).length;
        state.initialEnemyCount = aliveStart;
        state.reserveCount = Math.max(0, TARGET_DEFEATED_ENEMIES + 8 - aliveStart);
        state.reinforceCooldown = 1.2;
        state.playerShots = [];
        state.enemyShots = [];
        state.bursts = [];
        state.formationClock = 0;
        state.diveCooldown = 0.85;
        state.playerInvulnTimer = 0.5;
      } else {
        const aliveNow = state.enemies.filter((e) => e.alive).length;
        if (aliveNow < 10) {
          state.enemies = createDefaultFormation();
          state.initialEnemyCount = state.enemies.length;
          state.enemyShots = [];
          state.playerShots = [];
        } else {
          state.initialEnemyCount = aliveNow;
        }
        state.reserveCount = Math.max(0, TARGET_DEFEATED_ENEMIES + 8 - state.initialEnemyCount);
        state.reinforceCooldown = 1.2;
      }

      const surface = createHiDPICanvas(mainEl);

      function spawnBurst(x, y, color, count = 8) {
        for (let i = 0; i < count; i++) {
          const a = (Math.PI * 2 * i) / count + Math.random() * 0.4;
          const spd = 0.08 + Math.random() * 0.14;
          state.bursts.push({
            x,
            y,
            vx: Math.cos(a) * spd,
            vy: Math.sin(a) * spd,
            size: 0.011 + Math.random() * 0.008,
            life: 0.34,
            maxLife: 0.34,
            color
          });
        }
      }

      function update(dt) {
        state.formationClock += dt;
        state.playerRecoil = Math.max(0, state.playerRecoil - dt * 6);
        state.playerInvulnTimer = Math.max(0, state.playerInvulnTimer - dt);
        state.playerFireCooldown = Math.max(0, state.playerFireCooldown - dt);

        // Scroll background stars
        for (let i = 0; i < state.stars.length; i++) {
          const st = state.stars[i];
          st.y += st.speed * dt;
          if (st.y > 1) {
            st.y -= 1;
            st.x = Math.random();
          }
        }

        // Update bursts
        for (let i = state.bursts.length - 1; i >= 0; i--) {
          const b = state.bursts[i];
          b.life -= dt;
          if (b.life <= 0) state.bursts.splice(i, 1);
          else {
            b.x += b.vx * dt;
            b.y += b.vy * dt;
          }
        }

        // Move yellow Galaga starfighter (ArrowLeft/Right or A/D)
        const moveSpeed = 0.62;
        if (keys.ArrowLeft || codeDown.KeyA) state.playerX -= moveSpeed * dt;
        if (keys.ArrowRight || codeDown.KeyD) state.playerX += moveSpeed * dt;
        state.playerX = Math.max(0.05, Math.min(0.95, state.playerX));

        // Fire fast twin-capable laser bolts (up to 2 active on screen)
        if ((justPressed.Space || keys.Space) && state.playerFireCooldown <= 0 && state.playerShots.length < MAX_PLAYER_SHOTS) {
          state.playerShots.push({
            x: state.playerX,
            y: PLAYER_Y - PLAYER_H * 0.45,
            vy: -1.35
          });
          state.playerFireCooldown = 0.14;
          state.playerRecoil = 1;
          sound.beep(840, 0.05, 'square', 0.045);
        }

        // Fly reserve reinforcements strictly into UNOCCUPIED formation slots (never overlapping!)
        const living = state.enemies.filter((e) => e.alive);
        state.reinforceCooldown = Math.max(0, (state.reinforceCooldown || 0) - dt);
        if ((state.reserveCount || 0) > 0 && living.length < 15 && state.reinforceCooldown <= 0) {
          const occupied = new Set();
          for (let i = 0; i < living.length; i++) {
            if (living[i].slotIndex >= 0) occupied.add(living[i].slotIndex);
          }
          const freeSlots = FORMATION_SLOTS.filter((s) => !occupied.has(s.slotIndex));
          if (freeSlots.length > 0) {
            const toSpawn = Math.min(2, freeSlots.length, state.reserveCount);
            for (let k = 0; k < toSpawn; k++) {
              const slot = freeSlots[k];
              const newbie = makeGalagaEnemy(slot.x, slot.y, slot.tier, slot.slotIndex);
              newbie.mode = 'returning';
              newbie.x = k % 2 === 0 ? 0.08 : 0.92;
              newbie.y = -0.06 - k * 0.06;
              state.enemies.push(newbie);
              state.reserveCount -= 1;
            }
            state.reinforceCooldown = 1.6;
          }
        }

        // Launch swooping Galaga dive attacks periodically
        const activeDivers = living.filter((e) => e.mode !== 'formation').length;
        state.diveCooldown -= dt;
        if (state.diveCooldown <= 0 && activeDivers < 2 && living.length > 0) {
          const inForm = living.filter((e) => e.mode === 'formation');
          if (inForm.length > 0) {
            const diver = inForm[Math.floor(Math.random() * inForm.length)];
            diver.mode = 'diving';
            diver.diveT = 0;
            diver.diveStartX = diver.x;
            diver.diveStartY = diver.y;
            diver.diveDir = diver.x < state.playerX ? 1 : -1;
            diver.diveTargetX = Math.max(0.10, Math.min(0.90, state.playerX + (Math.random() - 0.5) * 0.14));
            diver.diveShotsFired = 0;
            sound.beep(360, 0.12, 'sawtooth', 0.03);
          }
          state.diveCooldown = Math.max(0.8, 1.55 - (state.visitEnemiesEliminated * 0.05));
        }

        // Update Galaga enemies (formation sway + swooping dive curves + top return)
        const swayX = Math.sin(state.formationClock * 1.4) * 0.12;
        const breathe = 1 + Math.sin(state.formationClock * 2.2) * 0.05;

        for (let i = 0; i < state.enemies.length; i++) {
          const e = state.enemies[i];
          if (!e.alive) continue;
          e.phase += dt * 7;

          const formX = 0.5 + (e.homeX - 0.5) * breathe + swayX;
          const formY = e.homeY + Math.sin(state.formationClock * 2.2 + e.homeX * 5) * 0.012;

          if (e.mode === 'formation') {
            e.x = formX;
            e.y = formY;
            e.angle = 0;
          } else if (e.mode === 'diving') {
            const prevX = e.x;
            const prevY = e.y;
            e.diveT += dt * 0.44;
            const t = e.diveT;

            // Swooping Galaga loop: quick arc up-and-out, then curving dive toward player
            const loopX = Math.sin(t * Math.PI * 2.2) * 0.14 * e.diveDir;
            const baseX = e.diveStartX + (e.diveTargetX - e.diveStartX) * Math.min(1, t * 1.15);
            e.x = Math.max(0.05, Math.min(0.95, baseX + loopX));
            e.y = e.diveStartY - Math.sin(Math.min(1, t * 3.5) * Math.PI) * 0.08 + t * 1.05;

            const vx = e.x - prevX;
            const vy = e.y - prevY;
            if (Math.hypot(vx, vy) > 0.0001) {
              e.angle = Math.atan2(vy, vx) - Math.PI / 2;
            }

            // Fire 1-2 aimed enemy shots during the dive
            if ((e.diveShotsFired === 0 && t > 0.25) || (e.diveShotsFired === 1 && t > 0.52)) {
              e.diveShotsFired += 1;
              const dx = state.playerX - e.x;
              const dy = PLAYER_Y - e.y;
              const dist = Math.hypot(dx, dy) || 1;
              const spd = 0.54;
              state.enemyShots.push({
                x: e.x,
                y: e.y + 0.02,
                vx: (dx / dist) * spd,
                vy: Math.max(0.32, (dy / dist) * spd)
              });
            }

            // Exited bottom -> loop smoothly back from above top into formation slot
            if (e.y > 1.06) {
              e.mode = 'returning';
              e.y = -0.06;
              e.x = formX;
              e.angle = 0;
            }
          } else if (e.mode === 'returning') {
            const dx = formX - e.x;
            const dy = formY - e.y;
            const dist = Math.hypot(dx, dy);
            const retSpd = 0.58;
            if (dist <= retSpd * dt + 0.01) {
              e.x = formX;
              e.y = formY;
              e.angle = 0;
              e.mode = 'formation';
            } else {
              e.x += (dx / dist) * retSpd * dt;
              e.y += (dy / dist) * retSpd * dt;
              e.angle = 0;
            }
          }

          // Diving enemy collides with player starfighter -> seamless infinite life respawn
          if (
            state.playerInvulnTimer <= 0 &&
            Math.hypot(e.x - state.playerX, e.y - PLAYER_Y) < 0.052
          ) {
            spawnBurst(state.playerX, PLAYER_Y, COLORS.playerLime, 10);
            state.playerInvulnTimer = 1.2;
            sound.beep(150, 0.2, 'sawtooth', 0.05);
            if (e.mode === 'diving') {
              e.alive = false;
              state.visitEnemiesEliminated += 1;
              spawnBurst(e.x, e.y, e.color, 8);
            }
          }
        }

        // Update player shots & check enemy hits
        for (let si = state.playerShots.length - 1; si >= 0; si--) {
          const shot = state.playerShots[si];
          shot.y += shot.vy * dt;
          if (shot.y < -0.03) {
            state.playerShots.splice(si, 1);
            continue;
          }
          let hit = false;
          for (let ei = 0; ei < state.enemies.length; ei++) {
            const e = state.enemies[ei];
            if (!e.alive) continue;
            if (
              Math.abs(shot.x - e.x) <= e.w * 0.58 &&
              Math.abs(shot.y - e.y) <= e.h * 0.58
            ) {
              hit = true;
              e.hp -= 1;
              if (e.hp <= 0) {
                e.alive = false;
                state.visitEnemiesEliminated += 1;
                spawnBurst(e.x, e.y, e.color, 8);
                sound.beep(580 - e.tier * 80, 0.08, 'triangle', 0.05);
              } else {
                // Damaged Boss Galaga shifts to deeper green-teal
                e.color = COLORS.wallGreen;
                spawnBurst(e.x, e.y, COLORS.white, 4);
                sound.beep(420, 0.06, 'square', 0.045);
              }
              break;
            }
          }
          if (hit) {
            state.playerShots.splice(si, 1);
          }
        }

        // Update enemy shots
        for (let i = state.enemyShots.length - 1; i >= 0; i--) {
          const es = state.enemyShots[i];
          es.x += es.vx * dt;
          es.y += es.vy * dt;
          if (es.y > 1.04 || es.x < -0.04 || es.x > 1.04) {
            state.enemyShots.splice(i, 1);
            continue;
          }
          if (
            state.playerInvulnTimer <= 0 &&
            Math.abs(es.x - state.playerX) < PLAYER_W * 0.45 &&
            Math.abs(es.y - PLAYER_Y) < PLAYER_H * 0.45
          ) {
            spawnBurst(state.playerX, PLAYER_Y, COLORS.playerLime, 10);
            state.enemyShots.splice(i, 1);
            state.playerInvulnTimer = 1.2;
            sound.beep(150, 0.2, 'sawtooth', 0.05);
          }
        }
      }

      function render() {
        const { ctx } = surface;
        const { width, height } = surface.getSize();

        ctx.fillStyle = COLORS.bgMain;
        ctx.fillRect(0, 0, width, height);

        // Scrolling starfield backdrop
        for (let i = 0; i < state.stars.length; i++) {
          const st = state.stars[i];
          ctx.fillStyle = `rgba(201, 218, 248, ${st.alpha.toFixed(2)})`;
          ctx.fillRect(st.x * width, st.y * height, st.size, st.size);
        }

        // Galaga enemies (Green Bosses, Red Butterflies, Blue Bees)
        for (let i = 0; i < state.enemies.length; i++) {
          const e = state.enemies[i];
          if (!e.alive) continue;
          const pts = getGalagaEnemyPolygon(
            e.tier,
            e.phase,
            e.x * width,
            e.y * height,
            e.w * width,
            e.h * height,
            e.angle
          );
          drawPolygon(ctx, pts, e.color, COLORS.strokeDark, 1);
        }

        // Player laser bolts (#EEFF41)
        for (let i = 0; i < state.playerShots.length; i++) {
          const s = state.playerShots[i];
          const lx = s.x * width;
          const ly = s.y * height;
          const lw = Math.max(3, width * 0.003);
          const lh = height * 0.048;
          drawPolygon(
            ctx,
            [[lx - lw / 2, ly], [lx + lw / 2, ly], [lx + lw / 2, ly + lh], [lx - lw / 2, ly + lh]],
            COLORS.playerLime,
            null,
            0
          );
        }

        // Enemy shots (white/red diamond darts)
        for (let i = 0; i < state.enemyShots.length; i++) {
          const es = state.enemyShots[i];
          const sx = es.x * width;
          const sy = es.y * height;
          const r = Math.max(3.5, height * 0.0085);
          drawPolygon(
            ctx,
            [[sx, sy - r], [sx + r * 0.7, sy], [sx, sy + r], [sx - r * 0.7, sy]],
            COLORS.white,
            COLORS.brightRed,
            1.2
          );
        }

        // Explosion polygon bursts
        for (let i = 0; i < state.bursts.length; i++) {
          const b = state.bursts[i];
          const alpha = Math.max(0, b.life / b.maxLife);
          const r = b.size * height * alpha;
          const cx = b.x * width;
          const cy = b.y * height;
          ctx.save();
          ctx.globalAlpha = alpha;
          drawPolygon(ctx, [[cx, cy - r], [cx + r, cy], [cx, cy + r], [cx - r, cy]], b.color, null, 0);
          ctx.restore();
        }

        // Yellow Galaga player starfighter (#EEFF41)
        const blinkOff = state.playerInvulnTimer > 0 && Math.floor(state.playerInvulnTimer * 16) % 2 === 0;
        if (!blinkOff) {
          const recoilPx = state.playerRecoil * height * 0.008;
          const pts = getGalagaShipPolygon(
            state.playerX * width,
            PLAYER_Y * height + recoilPx,
            PLAYER_W * width,
            PLAYER_H * height
          );
          drawPolygon(ctx, pts, COLORS.playerLime, COLORS.strokeDark, 1);
        }
      }

      return {
        update,
        getProgress() {
          const defeated = state.visitEnemiesEliminated || 0;
          return {
            progress: Math.min(1, defeated / TARGET_DEFEATED_ENEMIES),
            completed: defeated >= TARGET_DEFEATED_ENEMIES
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
