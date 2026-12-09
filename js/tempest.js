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

  // Stepped Tempest open-web rim vertices matching Slide 11 (13 playable lanes)
  const PIT_CENTER = { x: 0.524, y: 0.142 };
  const RIM_POINTS = [
    { x: 0.145, y: 0.290 },
    { x: 0.145, y: 0.465 },
    { x: 0.252, y: 0.465 },
    { x: 0.252, y: 0.630 },
    { x: 0.362, y: 0.630 },
    { x: 0.362, y: 0.805 },
    { x: 0.470, y: 0.805 },
    { x: 0.470, y: 0.978 },
    { x: 0.578, y: 0.978 },
    { x: 0.578, y: 0.805 },
    { x: 0.686, y: 0.805 },
    { x: 0.686, y: 0.630 },
    { x: 0.796, y: 0.630 },
    { x: 0.796, y: 0.465 },
    { x: 0.903, y: 0.465 },
    { x: 0.903, y: 0.290 }
  ];
  const LANE_COUNT = RIM_POINTS.length - 1; // 15 lanes (0..14)

  // Compute corresponding inner pit vertices along rays from PIT_CENTER
  const PIT_POINTS = RIM_POINTS.map((p) => {
    const dx = p.x - PIT_CENTER.x;
    const dy = p.y - PIT_CENTER.y;
    const dist = Math.hypot(dx, dy) || 1;
    const pitScale = 0.056 / dist;
    return {
      x: PIT_CENTER.x + dx * pitScale,
      y: PIT_CENTER.y + dy * pitScale
    };
  });

  // Perspective interpolation along a lane (z: 0 = deep pit, 1 = outer rim)
  function lanePoint(lane, z, side = 0.5) {
    // Perspective depth curve so objects grow smoothly as they approach rim
    const pz = 0.08 + 0.92 * (z * z);
    const pA = PIT_POINTS[lane];
    const pB = PIT_POINTS[lane + 1];
    const rA = RIM_POINTS[lane];
    const rB = RIM_POINTS[lane + 1];

    const ax = pA.x + (rA.x - pA.x) * pz;
    const ay = pA.y + (rA.y - pA.y) * pz;
    const bx = pB.x + (rB.x - pB.x) * pz;
    const by = pB.y + (rB.y - pB.y) * pz;

    return {
      x: ax + (bx - ax) * side,
      y: ay + (by - ay) * side,
      ax, ay, bx, by,
      scale: 0.18 + 0.82 * pz
    };
  }

  function createInitialTempestState() {
    return {
      playerLane: 10, // right-side lane matching Slide 11
      moveRepeatDir: 0,
      moveRepeatTimer: 0,
      fireCooldown: 0,
      invulnTimer: 0.8,
      zapperAvailable: true,
      zapperFlashTimer: 0,
      shots: [], // { lane, z, speed }
      enemyShots: [], // { lane, z, speed }
      enemies: [
        // Initial formation echoing Slide 11: 2 red flippers + 1 blue spiker in pit
        { type: 'flipper', lane: 2, z: 0.88, speed: 0.22, rimFlipTimer: 0.9, spin: 0 },
        { type: 'flipper', lane: 5, z: 0.92, speed: 0.22, rimFlipTimer: 1.1, spin: 1.2 },
        { type: 'pulsar', lane: 7, z: 0.26, speed: 0.16, fireTimer: 1.8, spin: 0 }
      ],
      spawnTimer: 1.4,
      bursts: []
    };
  }

  window.ArcadeMashup.slides.tempest = {
    id: 'tempest',
    title: 'Tempest',
    duration: DEFAULT_SLIDE_DURATION_SEC,
    transition: 'slide-from-right',
    transitionDuration: DEFAULT_TRANSITION_DURATION_SEC,
    stateVarName: 'tempestState',

    mount(mainEl) {
      if (!window.tempestState) {
        window.tempestState = createInitialTempestState();
      }
      const state = window.tempestState;
      const surface = createHiDPICanvas(mainEl);

      function spawnBurst(x, y, color, count = 6) {
        for (let i = 0; i < count; i++) {
          const a = (Math.PI * 2 * i) / count + Math.random() * 0.4;
          const spd = 0.08 + Math.random() * 0.12;
          state.bursts.push({
            x, y,
            vx: Math.cos(a) * spd,
            vy: Math.sin(a) * spd,
            life: 0.32,
            maxLife: 0.32,
            color
          });
        }
      }

      function movePlayer(dir) {
        const next = Math.max(0, Math.min(LANE_COUNT - 1, state.playerLane + dir));
        if (next !== state.playerLane) {
          state.playerLane = next;
          sound.beep(360 + next * 14, 0.025, 'square', 0.025);
        }
      }

      function triggerPlayerHit() {
        const pt = lanePoint(state.playerLane, 1.0, 0.5);
        spawnBurst(pt.x, pt.y, COLORS.playerLime, 10);
        // Clear any enemy on the rim near the player & give another life seamlessly
        state.enemies = state.enemies.filter((e) => !(e.z >= 0.85 && Math.abs(e.lane - state.playerLane) <= 1));
        state.enemyShots = [];
        state.invulnTimer = 1.4;
        sound.beep(140, 0.2, 'sawtooth', 0.05);
      }

      function update(dt) {
        state.fireCooldown = Math.max(0, state.fireCooldown - dt);
        state.invulnTimer = Math.max(0, state.invulnTimer - dt);
        state.zapperFlashTimer = Math.max(0, state.zapperFlashTimer - dt);

        // Move claw along the rim lanes (Arrow keys or A/D)
        const desiredDir = ((keys.ArrowRight || codeDown.KeyD) ? 1 : 0) - ((keys.ArrowLeft || codeDown.KeyA) ? 1 : 0);
        if (justPressed.ArrowLeft || codeJustPressed.KeyA) {
          movePlayer(-1);
          state.moveRepeatDir = -1;
          state.moveRepeatTimer = 0.16;
        } else if (justPressed.ArrowRight || codeJustPressed.KeyD) {
          movePlayer(1);
          state.moveRepeatDir = 1;
          state.moveRepeatTimer = 0.16;
        } else if (desiredDir !== 0 && desiredDir === state.moveRepeatDir) {
          state.moveRepeatTimer -= dt;
          if (state.moveRepeatTimer <= 0) {
            movePlayer(desiredDir);
            state.moveRepeatTimer = 0.075;
          }
        } else {
          state.moveRepeatDir = desiredDir;
          state.moveRepeatTimer = 0.16;
        }

        // Fire yellow shots down the active lane (Spacebar)
        if ((justPressed.Space || keys.Space) && state.fireCooldown <= 0 && state.shots.length < 8) {
          state.shots.push({ lane: state.playerLane, z: 0.96, speed: 1.55 });
          state.fireCooldown = 0.12;
          sound.beep(760, 0.04, 'square', 0.04);
        }

        // Classic Superzapper on ArrowUp or W (once per wave)
        if ((justPressed.ArrowUp || codeJustPressed.KeyW) && state.zapperAvailable) {
          state.zapperAvailable = false;
          state.zapperFlashTimer = 0.28;
          for (let i = 0; i < state.enemies.length; i++) {
            const pt = lanePoint(state.enemies[i].lane, state.enemies[i].z, 0.5);
            spawnBurst(pt.x, pt.y, COLORS.playerLime, 5);
          }
          state.enemies = [];
          state.enemyShots = [];
          sound.beep(920, 0.18, 'sawtooth', 0.05);
        }

        // Update player shots
        for (let i = state.shots.length - 1; i >= 0; i--) {
          const s = state.shots[i];
          s.z -= s.speed * dt;
          if (s.z <= 0.02) {
            state.shots.splice(i, 1);
            continue;
          }
          // Check hit on enemy in same lane
          let hit = false;
          for (let ei = state.enemies.length - 1; ei >= 0; ei--) {
            const e = state.enemies[ei];
            if (e.lane === s.lane && Math.abs(e.z - s.z) < 0.09) {
              const pt = lanePoint(e.lane, e.z, 0.5);
              spawnBurst(pt.x, pt.y, e.type === 'flipper' ? COLORS.brightRed : COLORS.tempestBlue, 6);
              state.enemies.splice(ei, 1);
              hit = true;
              sound.beep(520, 0.06, 'triangle', 0.045);
              break;
            }
          }
          if (hit) {
            state.shots.splice(i, 1);
          }
        }

        // Spawn enemies from the deep pit
        state.spawnTimer -= dt;
        if (state.spawnTimer <= 0 && state.enemies.length < 7) {
          const isFlipper = Math.random() < 0.65;
          state.enemies.push({
            type: isFlipper ? 'flipper' : 'pulsar',
            lane: Math.floor(Math.random() * LANE_COUNT),
            z: 0.04,
            speed: isFlipper ? 0.21 + Math.random() * 0.06 : 0.15 + Math.random() * 0.05,
            rimFlipTimer: 0.85,
            fireTimer: 1.4 + Math.random() * 1.4,
            spin: 0
          });
          state.spawnTimer = 1.25 + Math.random() * 0.85;
          if (state.enemies.length === 1) {
            state.zapperAvailable = true;
          }
        }

        // Update enemies
        for (let i = state.enemies.length - 1; i >= 0; i--) {
          const e = state.enemies[i];
          e.spin += dt * 6;

          if (e.z < 1.0) {
            e.z = Math.min(1.0, e.z + e.speed * dt);
            if (e.type === 'pulsar') {
              e.fireTimer -= dt;
              if (e.fireTimer <= 0 && e.z > 0.2 && e.z < 0.85) {
                state.enemyShots.push({ lane: e.lane, z: e.z, speed: 0.65 });
                e.fireTimer = 1.8 + Math.random() * 1.2;
              }
            }
          } else {
            // Reached the outer rim: Flippers flip lane-by-lane toward player!
            e.rimFlipTimer -= dt;
            if (e.rimFlipTimer <= 0) {
              const stepDir = e.lane < state.playerLane ? 1 : e.lane > state.playerLane ? -1 : 0;
              e.lane = Math.max(0, Math.min(LANE_COUNT - 1, e.lane + stepDir));
              e.rimFlipTimer = 0.68;
              sound.beep(240, 0.035, 'square', 0.03);
            }
          }

          if (e.z >= 0.96 && e.lane === state.playerLane && state.invulnTimer <= 0) {
            triggerPlayerHit();
            break;
          }
        }

        // Update enemy shots
        for (let i = state.enemyShots.length - 1; i >= 0; i--) {
          const es = state.enemyShots[i];
          es.z += es.speed * dt;
          if (es.z >= 1.0) {
            if (es.lane === state.playerLane && state.invulnTimer <= 0) {
              triggerPlayerHit();
            }
            state.enemyShots.splice(i, 1);
          }
        }

        // Update bursts
        for (let i = state.bursts.length - 1; i >= 0; i--) {
          const b = state.bursts[i];
          b.life -= dt;
          if (b.life <= 0) {
            state.bursts.splice(i, 1);
          } else {
            b.x += b.vx * dt;
            b.y += b.vy * dt;
          }
        }
      }

      function drawClaw(ctx, lane, width, height) {
        const pt = lanePoint(lane, 1.0, 0.5);
        const ax = pt.ax * width;
        const ay = pt.ay * height;
        const bx = pt.bx * width;
        const by = pt.by * height;

        // Tangent along rim edge & inward normal pointing toward vanishing pit
        const dx = bx - ax;
        const dy = by - ay;
        const segLen = Math.hypot(dx, dy) || 1;
        const tx = dx / segLen;
        const ty = dy / segLen;

        // Direction toward pit center from midpoint
        const mx = (ax + bx) / 2;
        const my = (ay + by) / 2;
        const toPitX = PIT_CENTER.x * width - mx;
        const toPitY = PIT_CENTER.y * height - my;
        const pitLen = Math.hypot(toPitX, toPitY) || 1;
        const nx = toPitX / pitLen;
        const ny = toPitY / pitLen;

        const halfW = segLen * 0.46;
        const depthIn = Math.min(width, height) * 0.048;
        const depthOut = Math.min(width, height) * 0.022;

        // Iconic yellow C-claw polygon straddling the rim (matching Slide 11)
        const p = (u, v) => [mx + tx * u + nx * v, my + ty * u + ny * v];
        const pts = [
          p(-halfW, depthIn * 0.35),
          p(-halfW * 0.65, -depthOut),
          p(halfW * 0.65, -depthOut),
          p(halfW, depthIn * 0.35),
          p(halfW * 0.55, depthIn),
          p(halfW * 0.25, depthIn * 0.35),
          p(halfW * 0.35, 0),
          p(-halfW * 0.35, 0),
          p(-halfW * 0.25, depthIn * 0.35),
          p(-halfW * 0.55, depthIn)
        ];
        drawPolygon(ctx, pts, COLORS.playerLime, COLORS.strokeDark, 1);
      }

      function drawFlipper(ctx, e, width, height) {
        const pt = lanePoint(e.lane, e.z, 0.5);
        const ax = pt.ax * width;
        const ay = pt.ay * height;
        const bx = pt.bx * width;
        const by = pt.by * height;
        const mx = (ax + bx) / 2;
        const my = (ay + by) / 2;
        const dx = bx - ax;
        const dy = by - ay;
        const segLen = Math.hypot(dx, dy) || 1;
        const tx = dx / segLen;
        const ty = dy / segLen;
        const nx = -ty;
        const ny = tx;

        const hw = segLen * 0.45;
        const hh = segLen * (0.18 + 0.06 * Math.sin(e.spin));
        const p = (u, v) => [mx + tx * u + nx * v, my + ty * u + ny * v];

        // Red bowtie / hourglass Flipper polygon matching Slide 11
        const pts = [
          p(-hw, -hh),
          p(0, -hh * 0.22),
          p(hw, -hh),
          p(hw * 0.72, 0),
          p(hw, hh),
          p(0, hh * 0.22),
          p(-hw, hh),
          p(-hw * 0.72, 0)
        ];
        drawPolygon(ctx, pts, COLORS.brightRed, COLORS.strokeDark, 1);
      }

      function drawPulsar(ctx, e, width, height) {
        const pt = lanePoint(e.lane, e.z, 0.5);
        const cx = pt.x * width;
        const cy = pt.y * height;
        const rOuter = Math.max(8, height * 0.042 * pt.scale);
        const rInner = rOuter * 0.52;
        const spikes = 8;
        const pts = [];
        for (let i = 0; i < spikes * 2; i++) {
          const a = (Math.PI * i) / spikes + e.spin * 0.5;
          const r = i % 2 === 0 ? rOuter : rInner;
          pts.push([cx + Math.cos(a) * r, cy + Math.sin(a) * r]);
        }
        drawPolygon(ctx, pts, COLORS.tempestBlue, COLORS.strokeDark, 1);
      }

      function render() {
        const { ctx } = surface;
        const { width, height } = surface.getSize();

        ctx.fillStyle = COLORS.bgMain;
        ctx.fillRect(0, 0, width, height);

        // Draw green vector web (#93C47D) matching Slide 11
        ctx.save();
        ctx.strokeStyle = COLORS.tempestWeb;
        ctx.lineWidth = 1.8;

        // Radial lane lines from pit to rim
        for (let i = 0; i < RIM_POINTS.length; i++) {
          ctx.beginPath();
          ctx.moveTo(PIT_POINTS[i].x * width, PIT_POINTS[i].y * height);
          ctx.lineTo(RIM_POINTS[i].x * width, RIM_POINTS[i].y * height);
          ctx.stroke();
        }
        // Stepped outer rim segments
        for (let i = 0; i < LANE_COUNT; i++) {
          const isPlayerLane = i === state.playerLane;
          ctx.strokeStyle = isPlayerLane ? COLORS.playerLime : COLORS.tempestWeb;
          ctx.lineWidth = isPlayerLane ? 3.2 : 1.8;
          ctx.beginPath();
          ctx.moveTo(RIM_POINTS[i].x * width, RIM_POINTS[i].y * height);
          ctx.lineTo(RIM_POINTS[i + 1].x * width, RIM_POINTS[i + 1].y * height);
          ctx.stroke();
        }
        ctx.restore();

        // Highlight active lane's two radial rails subtly in yellow
        ctx.save();
        ctx.strokeStyle = 'rgba(238, 255, 65, 0.35)';
        ctx.lineWidth = 1.6;
        for (const idx of [state.playerLane, state.playerLane + 1]) {
          ctx.beginPath();
          ctx.moveTo(PIT_POINTS[idx].x * width, PIT_POINTS[idx].y * height);
          ctx.lineTo(RIM_POINTS[idx].x * width, RIM_POINTS[idx].y * height);
          ctx.stroke();
        }
        ctx.restore();

        // Enemy shots (white/blue diamonds climbing up lane)
        for (let i = 0; i < state.enemyShots.length; i++) {
          const es = state.enemyShots[i];
          const pt = lanePoint(es.lane, es.z, 0.5);
          const r = Math.max(3, height * 0.011 * pt.scale);
          drawPolygon(
            ctx,
            [
              [pt.x * width, pt.y * height - r],
              [pt.x * width + r, pt.y * height],
              [pt.x * width, pt.y * height + r],
              [pt.x * width - r, pt.y * height]
            ],
            COLORS.white,
            COLORS.tempestBlue,
            1
          );
        }

        // Player yellow shots (#EEFF41 circles shrinking down lane)
        for (let i = 0; i < state.shots.length; i++) {
          const s = state.shots[i];
          const pt = lanePoint(s.lane, s.z, 0.5);
          const r = Math.max(2.5, height * 0.011 * pt.scale);
          ctx.beginPath();
          ctx.arc(pt.x * width, pt.y * height, r, 0, Math.PI * 2);
          ctx.fillStyle = COLORS.playerLime;
          ctx.fill();
          ctx.strokeStyle = COLORS.strokeDark;
          ctx.lineWidth = 1;
          ctx.stroke();
        }

        // Enemies sorted back-to-front by depth z
        const sortedEnemies = state.enemies.slice().sort((a, b) => a.z - b.z);
        for (let i = 0; i < sortedEnemies.length; i++) {
          const e = sortedEnemies[i];
          if (e.type === 'flipper') drawFlipper(ctx, e, width, height);
          else drawPulsar(ctx, e, width, height);
        }

        // Bursts
        for (let i = 0; i < state.bursts.length; i++) {
          const b = state.bursts[i];
          const alpha = Math.max(0, b.life / b.maxLife);
          const r = height * 0.012 * alpha;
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

        // Yellow player claw on rim
        const blinkOff = state.invulnTimer > 0 && Math.floor(state.invulnTimer * 16) % 2 === 0;
        if (!blinkOff) {
          drawClaw(ctx, state.playerLane, width, height);
        }

        if (state.zapperFlashTimer > 0) {
          ctx.save();
          ctx.fillStyle = `rgba(238, 255, 65, ${(state.zapperFlashTimer * 1.1).toFixed(3)})`;
          ctx.fillRect(0, 0, width, height);
          ctx.restore();
        }
      }

      return {
        update,
        render,
        unmount() {
          surface.destroy();
        }
      };
    }
  };
})();
