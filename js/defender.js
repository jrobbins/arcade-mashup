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

  const WORLD_WIDTH = 3.0; // Seamless wrap-around planet (3 screen widths)
  const TARGET_KILLS = 24;
  const MAX_ACTIVE_ENEMIES = 7;
  const MOUNTAIN_COLOR = '#FF0000';
  const ENEMY_COLOR = COLORS.blue1; // #4285F4 (theme accent1 matching Slide 13)

  // Mountain ridge vertices matching Slide 13's exact jagged red silhouette for x in [0, 1],
  // then extended seamlessly across WORLD_WIDTH = 3.0 so wrap-around has zero seam!
  // Each pair is [worldX, screenY] where screenY is normalized 0..1 (bottom is 1.0)
  const RIDGE_POINTS = [
    [0.000, 0.915],
    [0.082, 0.938],
    [0.128, 0.870],
    [0.193, 0.905],
    [0.245, 0.822],
    [0.352, 0.878],
    [0.413, 0.808],
    [0.499, 0.878],
    [0.605, 0.759],
    [0.655, 0.875],
    [0.719, 0.768],
    [0.804, 0.715],
    [0.818, 0.812],
    [0.897, 0.725],
    [0.952, 0.815],
    [1.030, 0.875],
    [1.115, 0.785],
    [1.205, 0.890],
    [1.290, 0.742],
    [1.375, 0.855],
    [1.460, 0.790],
    [1.555, 0.902],
    [1.640, 0.765],
    [1.725, 0.848],
    [1.815, 0.722],
    [1.895, 0.835],
    [1.985, 0.888],
    [2.080, 0.772],
    [2.165, 0.865],
    [2.255, 0.735],
    [2.345, 0.842],
    [2.440, 0.788],
    [2.535, 0.895],
    [2.625, 0.750],
    [2.710, 0.862],
    [2.805, 0.798],
    [2.905, 0.880],
    [3.000, 0.915]
  ];

  function wrapWorld(wx) {
    let v = wx % WORLD_WIDTH;
    if (v < 0) v += WORLD_WIDTH;
    return v;
  }

  function shortestWorldDelta(fromX, toX) {
    let d = (toX - fromX) % WORLD_WIDTH;
    if (d > WORLD_WIDTH * 0.5) d -= WORLD_WIDTH;
    if (d < -WORLD_WIDTH * 0.5) d += WORLD_WIDTH;
    return d;
  }

  function worldToScreenX(wx, cameraX) {
    // Returns screen X in [-WORLD_WIDTH/2, WORLD_WIDTH/2], where visible viewport is [0, 1]
    let dx = (wx - cameraX) % WORLD_WIDTH;
    if (dx < 0) dx += WORLD_WIDTH;
    if (dx > WORLD_WIDTH - 0.5) dx -= WORLD_WIDTH;
    return dx;
  }

  function terrainHeightAtWorldX(wx) {
    const x = wrapWorld(wx);
    for (let i = 0; i < RIDGE_POINTS.length - 1; i++) {
      const a = RIDGE_POINTS[i];
      const b = RIDGE_POINTS[i + 1];
      if (x >= a[0] && x <= b[0]) {
        const span = b[0] - a[0];
        const f = span > 1e-6 ? (x - a[0]) / span : 0;
        return a[1] + (b[1] - a[1]) * f;
      }
    }
    return 0.915;
  }

  // =========================================================================
  // Shared Rendering Helpers (also used by star-castle->defender & defender->lunar-lander)
  // =========================================================================
  function drawDefenderTerrain(ctx, width, height, cameraX, yOffsetPx = 0, alpha = 1) {
    if (alpha <= 0.005) return;
    ctx.save();
    ctx.globalAlpha = alpha;
    if (yOffsetPx !== 0) {
      ctx.translate(0, yOffsetPx);
    }

    const SAMPLES = 72;
    const pts = [];
    for (let i = 0; i <= SAMPLES; i++) {
      const sx = i / SAMPLES;
      const sy = terrainHeightAtWorldX(cameraX + sx);
      pts.push([sx * width, sy * height]);
    }
    pts.push([width + 2, height + 4]);
    pts.push([-2, height + 4]);

    drawPolygon(ctx, pts, MOUNTAIN_COLOR, null, 0);
    ctx.restore();
  }

  function drawDefenderShip(ctx, width, height, sx, sy, angle, isThrusting, thrustPhase = 0) {
    const len = height * 0.038;
    const cos = Math.cos(angle);
    const sin = Math.sin(angle);
    const toWorld = (lx, ly) => [sx + lx * cos - ly * sin, sy + lx * sin + ly * cos];

    if (isThrusting) {
      const flameLen = len * (0.7 + 0.4 * Math.sin(thrustPhase));
      drawPolygon(
        ctx,
        [
          toWorld(-len * 0.45, -len * 0.25),
          toWorld(-len * 0.45 - flameLen, 0),
          toWorld(-len * 0.45, len * 0.25)
        ],
        COLORS.cream,
        COLORS.playerLime,
        1
      );
    }

    drawPolygon(
      ctx,
      [
        toWorld(len, 0),
        toWorld(-len * 0.85, -len * 0.62),
        toWorld(-len * 0.42, 0),
        toWorld(-len * 0.85, len * 0.62)
      ],
      COLORS.playerLime,
      COLORS.strokeDark,
      1
    );
  }

  function drawDefenderEnemy(ctx, x, y, height, animPhase = 0, isMutant = false) {
    const r = height * 0.034;
    const legTopY = y + r * 0.72;
    const legLen = height * 0.056;
    const sway = Math.sin(animPhase) * r * 0.24;

    ctx.save();

    // 3 splayed blue legs hanging beneath octagon body (matching Slide 13)
    ctx.strokeStyle = isMutant && Math.floor(animPhase * 4) % 2 === 0 ? COLORS.blue2 : ENEMY_COLOR;
    ctx.lineWidth = Math.max(2.5, height * 0.0055);
    ctx.lineCap = 'round';

    // Left leg angled down-left
    ctx.beginPath();
    ctx.moveTo(x - r * 0.42, legTopY);
    ctx.lineTo(x - r * 0.96 - sway, legTopY + legLen * 0.92);
    // Center leg straight down
    ctx.moveTo(x, legTopY + r * 0.05);
    ctx.lineTo(x + sway * 0.4, legTopY + legLen);
    // Right leg angled down-right
    ctx.moveTo(x + r * 0.42, legTopY);
    ctx.lineTo(x + r * 0.96 + sway, legTopY + legLen * 0.94);
    ctx.stroke();

    // Regular blue octagon body (#4285F4 with #595959 border)
    const octPts = [];
    for (let i = 0; i < 8; i++) {
      const a = (Math.PI / 8) + (i * Math.PI) / 4;
      octPts.push([x + Math.cos(a) * r, y + Math.sin(a) * r]);
    }
    drawPolygon(ctx, octPts, ENEMY_COLOR, COLORS.strokeDark, 1.4);

    // Subtle inner core pulse on aggressive mutant variants
    if (isMutant) {
      const coreR = r * 0.36;
      const corePts = [];
      for (let i = 0; i < 4; i++) {
        const a = (i * Math.PI) / 2 + animPhase * 0.5;
        corePts.push([x + Math.cos(a) * coreR, y + Math.sin(a) * coreR]);
      }
      drawPolygon(ctx, corePts, COLORS.blue3, null, 0);
    }

    ctx.restore();
  }

  function spawnEnemy(cameraX, facing, isMutant = false, forceScreenX = null) {
    let wx;
    if (typeof forceScreenX === 'number') {
      wx = wrapWorld(cameraX + forceScreenX);
    } else {
      // Spawn just ahead of or behind the visible viewport so enemies stream in smoothly
      const ahead = Math.random() < 0.72;
      const offset = ahead
        ? (facing >= 0 ? 1.06 + Math.random() * 0.55 : -0.06 - Math.random() * 0.55)
        : (facing >= 0 ? -0.10 - Math.random() * 0.45 : 1.10 + Math.random() * 0.45);
      wx = wrapWorld(cameraX + offset);
    }
    const baseY = 0.14 + Math.random() * 0.46;
    const speedDir = Math.random() < 0.5 ? -1 : 1;
    const speed = isMutant ? 0.24 + Math.random() * 0.12 : 0.11 + Math.random() * 0.09;
    return {
      worldX: wx,
      y: baseY,
      baseY,
      vx: speedDir * speed,
      vy: 0,
      phase: Math.random() * Math.PI * 2,
      bobAmp: 0.04 + Math.random() * 0.07,
      bobFreq: 1.5 + Math.random() * 1.4,
      fireCooldown: 1.1 + Math.random() * 2.1,
      isMutant
    };
  }

  function createInitialDefenderState(facing = 1, startScreenX = null, startY = 0.39) {
    const f = facing < 0 ? -1 : 1;
    const screenX = typeof startScreenX === 'number' ? startScreenX : (f > 0 ? 0.14 : 0.86);
    const cameraX = 0;
    const shipWorldX = wrapWorld(cameraX + screenX);

    // Place initial 2 visible enemies right where Slide 13 shows them (mirrored if facing left!),
    // plus 5 additional patrolling enemies around the wrap-around planet
    const enemies = [
      {
        ...spawnEnemy(cameraX, f, false, f > 0 ? 0.66 : 0.34),
        y: 0.47,
        baseY: 0.47,
        vx: -f * 0.13,
        fireCooldown: 1.4
      },
      {
        ...spawnEnemy(cameraX, f, false, f > 0 ? 0.86 : 0.14),
        y: 0.31,
        baseY: 0.31,
        vx: -f * 0.16,
        fireCooldown: 2.0
      }
    ];
    for (let i = 0; i < MAX_ACTIVE_ENEMIES - 2; i++) {
      const slot = 1.15 + i * 0.36;
      enemies.push(spawnEnemy(cameraX, f, false, f > 0 ? slot : -slot + 1));
    }

    return {
      cameraX,
      ship: {
        worldX: shipWorldX,
        y: startY,
        vx: 0,
        vy: 0,
        facing: f,
        invulnTimer: 0.8,
        thrustPhase: 0
      },
      lasers: [],
      fireCooldown: 0,
      enemies,
      enemyShots: [],
      sparks: [],
      visitKills: 0
    };
  }

  function getShipScreenX(state) {
    if (!state || !state.ship) return 0.14;
    return worldToScreenX(state.ship.worldX, state.cameraX);
  }

  // =========================================================================
  // Slide 13: Defender
  // =========================================================================
  window.ArcadeMashup.slides.defender = {
    id: 'defender',
    title: 'Defender',
    duration: DEFAULT_SLIDE_DURATION_SEC,
    transition: 'slide-from-right',
    transitionDuration: DEFAULT_TRANSITION_DURATION_SEC,
    stateVarName: 'defenderState',
    WORLD_WIDTH,
    MOUNTAIN_COLOR,
    ENEMY_COLOR,
    wrapWorld,
    worldToScreenX,
    terrainHeightAtWorldX,
    drawDefenderTerrain,
    drawDefenderShip,
    drawDefenderEnemy,
    createInitialDefenderState,
    getShipScreenX,

    mount(mainEl, handoff) {
      if (!window.defenderState) {
        window.defenderState = createInitialDefenderState();
      }
      const state = window.defenderState;

      if (handoff && handoff.ship) {
        const f = handoff.ship.facing < 0 ? -1 : 1;
        const fresh = createInitialDefenderState(f, handoff.ship.x, handoff.ship.y);
        Object.assign(state, fresh);
      } else {
        state.visitKills = 0;
        if (state.enemies.length < MAX_ACTIVE_ENEMIES) {
          while (state.enemies.length < MAX_ACTIVE_ENEMIES) {
            state.enemies.push(spawnEnemy(state.cameraX, state.ship.facing, false));
          }
        }
      }

      const surface = createHiDPICanvas(mainEl);

      function spawnSparks(worldX, y, color, count = 10) {
        for (let i = 0; i < count; i++) {
          const a = (Math.PI * 2 * i) / count + Math.random() * 0.4;
          const spd = 0.10 + Math.random() * 0.24;
          state.sparks.push({
            worldX,
            y,
            vx: Math.cos(a) * spd,
            vy: Math.sin(a) * spd,
            life: 0.40,
            maxLife: 0.40,
            size: 0.011 + Math.random() * 0.009,
            color
          });
        }
      }

      function hitPlayer() {
        const ship = state.ship;
        if (ship.invulnTimer > 0) return;
        spawnSparks(ship.worldX, ship.y, COLORS.playerLime, 14);
        ship.invulnTimer = 1.5;
        ship.vx *= 0.25;
        sound.beep(130, 0.22, 'sawtooth', 0.055);
      }

      function update(dt) {
        const { width, height } = surface.getSize();
        const aspect = width / height;
        const ship = state.ship;

        ship.invulnTimer = Math.max(0, ship.invulnTimer - dt);
        state.fireCooldown = Math.max(0, state.fireCooldown - dt);

        // Player horizontal thrust & direction flip (Arrow keys or ASWD)
        const moveLeft = Boolean(keys.ArrowLeft || codeDown.KeyA);
        const moveRight = Boolean(keys.ArrowRight || codeDown.KeyD);
        const moveUp = Boolean(keys.ArrowUp || codeDown.KeyW);
        const moveDown = Boolean(keys.ArrowDown || codeDown.KeyS);

        const horizAccel = 2.4;
        const maxVx = 1.05;
        let thrusting = false;

        if (moveLeft && !moveRight) {
          ship.facing = -1;
          ship.vx = Math.max(-maxVx, ship.vx - horizAccel * dt);
          thrusting = true;
        } else if (moveRight && !moveLeft) {
          ship.facing = 1;
          ship.vx = Math.min(maxVx, ship.vx + horizAccel * dt);
          thrusting = true;
        } else {
          ship.vx *= Math.pow(0.08, dt);
          if (Math.abs(ship.vx) < 0.005) ship.vx = 0;
        }

        if (thrusting) {
          ship.thrustPhase += dt * 38;
        }

        // Crisp vertical movement
        const vertSpeed = 0.62;
        ship.vy = 0;
        if (moveUp) ship.vy -= vertSpeed;
        if (moveDown) ship.vy += vertSpeed;

        ship.worldX = wrapWorld(ship.worldX + ship.vx * dt);
        ship.y = Math.max(0.06, Math.min(0.90, ship.y + ship.vy * dt));

        // Smooth Defender-style lead camera: ship sits on left (~0.20) facing right,
        // or on right (~0.80) facing left for generous forward visibility
        const desiredScreenX = ship.facing > 0 ? 0.20 : 0.80;
        const targetCamX = wrapWorld(ship.worldX - desiredScreenX);
        const camDelta = shortestWorldDelta(state.cameraX, targetCamX);
        state.cameraX = wrapWorld(state.cameraX + camDelta * Math.min(1, dt * 5.5));

        // Fire horizontal lime-yellow Defender laser beam (Spacebar)
        if ((justPressed.Space || keys.Space) && state.fireCooldown <= 0 && state.lasers.length < 4) {
          const noseOffset = ship.facing * (0.042 / aspect);
          state.lasers.push({
            worldX: wrapWorld(ship.worldX + noseOffset),
            y: ship.y,
            dir: ship.facing,
            speed: 2.35,
            len: 0.175,
            life: 0.55
          });
          state.fireCooldown = 0.14;
          sound.beep(880, 0.055, 'sawtooth', 0.04);
        }

        // Update player lasers & check enemy hits
        const hitRadX = 0.042 / aspect;
        const hitRadY = 0.056;
        for (let li = state.lasers.length - 1; li >= 0; li--) {
          const lz = state.lasers[li];
          lz.life -= dt;
          if (lz.life <= 0) {
            state.lasers.splice(li, 1);
            continue;
          }
          lz.worldX = wrapWorld(lz.worldX + lz.dir * lz.speed * dt);

          // Check collision against enemies along the laser beam segment
          let hitIdx = -1;
          for (let ei = 0; ei < state.enemies.length; ei++) {
            const en = state.enemies[ei];
            if (Math.abs(en.y - lz.y) > hitRadY) continue;
            const dTail = shortestWorldDelta(lz.worldX, en.worldX);
            const proj = dTail * lz.dir;
            if (proj >= -hitRadX && proj <= lz.len + hitRadX) {
              hitIdx = ei;
              break;
            }
          }
          if (hitIdx >= 0) {
            const dead = state.enemies[hitIdx];
            spawnSparks(dead.worldX, dead.y, ENEMY_COLOR, 12);
            spawnSparks(dead.worldX, dead.y, COLORS.white, 6);
            state.enemies.splice(hitIdx, 1);
            state.lasers.splice(li, 1);
            state.visitKills += 1;
            sound.beep(dead.isMutant ? 520 : 380, 0.09, 'square', 0.055);
          }
        }

        // Maintain active enemy wave across the wrapping planet
        while (state.enemies.length < MAX_ACTIVE_ENEMIES) {
          const spawnMutant = state.visitKills >= 4 && Math.random() < 0.28;
          state.enemies.push(spawnEnemy(state.cameraX, ship.facing, spawnMutant));
        }

        // Update enemies (Landers & Mutants)
        for (let ei = 0; ei < state.enemies.length; ei++) {
          const en = state.enemies[ei];
          en.phase += dt * (en.isMutant ? 6.5 : 3.2);

          if (en.isMutant) {
            // Mutants actively pursue player horizontally & vertically
            const dxToShip = shortestWorldDelta(en.worldX, ship.worldX);
            const desiredVx = Math.sign(dxToShip || 1) * 0.34;
            en.vx += (desiredVx - en.vx) * Math.min(1, dt * 2.2);
            const dyToShip = ship.y - en.y;
            en.y += Math.sign(dyToShip) * Math.min(Math.abs(dyToShip) * 2.0, 0.30) * dt + Math.sin(en.phase * 1.6) * 0.08 * dt;
          } else {
            // Landers cruise smoothly across terrain with undulating altitude
            en.y = en.baseY + Math.sin(en.phase * en.bobFreq * 0.35) * en.bobAmp;
          }

          en.worldX = wrapWorld(en.worldX + en.vx * dt);
          const groundLimit = terrainHeightAtWorldX(en.worldX) - 0.095;
          en.y = Math.max(0.09, Math.min(groundLimit, en.y));

          // Enemy firing when clearly visible on screen
          const scrX = worldToScreenX(en.worldX, state.cameraX);
          en.fireCooldown -= dt;
          if (scrX > 0.06 && scrX < 0.94 && en.fireCooldown <= 0 && state.enemyShots.length < 4) {
            const dxS = shortestWorldDelta(en.worldX, ship.worldX);
            const dyS = ship.y - en.y;
            const dist = Math.hypot(dxS * aspect, dyS) || 1;
            const shotSpd = en.isMutant ? 0.56 : 0.44;
            state.enemyShots.push({
              worldX: en.worldX,
              y: en.y + 0.02,
              vx: ((dxS * aspect) / dist) * (shotSpd / aspect),
              vy: (dyS / dist) * shotSpd,
              life: 2.2
            });
            en.fireCooldown = en.isMutant ? 1.4 + Math.random() * 1.1 : 2.1 + Math.random() * 1.8;
            sound.beep(290, 0.045, 'triangle', 0.03);
          }

          // Ship vs enemy collision
          const dxShip = shortestWorldDelta(ship.worldX, en.worldX) * aspect;
          const dyShip = ship.y - en.y;
          if (Math.hypot(dxShip, dyShip) < 0.062) {
            hitPlayer();
          }
        }

        // Update enemy plasma shots
        for (let si = state.enemyShots.length - 1; si >= 0; si--) {
          const s = state.enemyShots[si];
          s.life -= dt;
          s.worldX = wrapWorld(s.worldX + s.vx * dt);
          s.y += s.vy * dt;
          if (s.life <= 0 || s.y < 0.02 || s.y > 0.98) {
            state.enemyShots.splice(si, 1);
            continue;
          }
          const dxS = shortestWorldDelta(ship.worldX, s.worldX) * aspect;
          const dyS = ship.y - s.y;
          if (Math.hypot(dxS, dyS) < 0.036) {
            state.enemyShots.splice(si, 1);
            hitPlayer();
          }
        }

        // Update explosion sparks
        for (let i = state.sparks.length - 1; i >= 0; i--) {
          const sp = state.sparks[i];
          sp.life -= dt;
          if (sp.life <= 0) {
            state.sparks.splice(i, 1);
          } else {
            sp.worldX = wrapWorld(sp.worldX + (sp.vx / aspect) * dt);
            sp.y += sp.vy * dt;
          }
        }
      }

      function render() {
        const { ctx } = surface;
        const { width, height } = surface.getSize();

        ctx.fillStyle = COLORS.bgMain;
        ctx.fillRect(0, 0, width, height);

        // Scrolling red jagged mountain terrain
        drawDefenderTerrain(ctx, width, height, state.cameraX, 0, 1);

        // Enemies (blue octagons with 3 splayed legs)
        for (let i = 0; i < state.enemies.length; i++) {
          const en = state.enemies[i];
          const scrX = worldToScreenX(en.worldX, state.cameraX);
          if (scrX < -0.10 || scrX > 1.10) continue;
          drawDefenderEnemy(ctx, scrX * width, en.y * height, height, en.phase, en.isMutant);
        }

        // Enemy plasma bolts
        const shotR = Math.max(3.5, height * 0.008);
        for (let i = 0; i < state.enemyShots.length; i++) {
          const s = state.enemyShots[i];
          const scrX = worldToScreenX(s.worldX, state.cameraX);
          if (scrX < -0.05 || scrX > 1.05) continue;
          const sx = scrX * width;
          const sy = s.y * height;
          drawPolygon(
            ctx,
            [[sx, sy - shotR], [sx + shotR, sy], [sx, sy + shotR], [sx - shotR, sy]],
            COLORS.ghostOrange,
            COLORS.white,
            1
          );
        }

        // Player horizontal Defender laser beams (#EEFF41 matching Slide 13)
        ctx.save();
        ctx.strokeStyle = COLORS.playerLime;
        ctx.lineWidth = Math.max(3, height * 0.0055);
        ctx.lineCap = 'round';
        for (let i = 0; i < state.lasers.length; i++) {
          const lz = state.lasers[i];
          const scrX = worldToScreenX(lz.worldX, state.cameraX);
          if (scrX < -0.25 || scrX > 1.25) continue;
          const x0 = scrX * width;
          const x1 = (scrX + lz.dir * lz.len) * width;
          const y0 = lz.y * height;
          ctx.beginPath();
          ctx.moveTo(x0, y0);
          ctx.lineTo(x1, y0);
          ctx.stroke();
        }
        ctx.restore();

        // Explosion sparks
        for (let i = 0; i < state.sparks.length; i++) {
          const sp = state.sparks[i];
          const scrX = worldToScreenX(sp.worldX, state.cameraX);
          if (scrX < -0.08 || scrX > 1.08) continue;
          const alpha = Math.max(0, sp.life / sp.maxLife);
          const cx = scrX * width;
          const cy = sp.y * height;
          const r = sp.size * height * alpha;
          ctx.save();
          ctx.globalAlpha = alpha;
          drawPolygon(ctx, [[cx, cy - r], [cx + r, cy], [cx, cy + r], [cx - r, cy]], sp.color, null, 0);
          ctx.restore();
        }

        // Player yellow ship (#EEFF41)
        const ship = state.ship;
        const blinkOff = ship.invulnTimer > 0 && Math.floor(ship.invulnTimer * 16) % 2 === 0;
        if (!blinkOff) {
          const scrX = getShipScreenX(state);
          const angle = ship.facing > 0 ? 0 : Math.PI;
          const isThrusting = Boolean(keys.ArrowLeft || codeDown.KeyA || keys.ArrowRight || codeDown.KeyD);
          drawDefenderShip(ctx, width, height, scrX * width, ship.y * height, angle, isThrusting, ship.thrustPhase);
        }
      }

      return {
        update,
        getProgress() {
          const kills = state.visitKills || 0;
          return {
            progress: Math.min(1, kills / TARGET_KILLS),
            completed: kills >= TARGET_KILLS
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
