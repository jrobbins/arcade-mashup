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

  function makeFlipper(lane, z, speed, flipCooldown, startFlipTarget = null) {
    const flipping = startFlipTarget !== null && startFlipTarget >= 0 && startFlipTarget < LANE_COUNT && startFlipTarget !== lane;
    return {
      type: 'flipper',
      lane,
      z,
      speed,
      flipCooldown,
      flipping,
      flipTargetLane: flipping ? startFlipTarget : lane,
      flipProgress: flipping ? 0.25 : 0,
      flipDuration: 0.48,
      spin: Math.random() * Math.PI * 2
    };
  }

  function createInitialTempestState() {
    return {
      playerLane: 10, // right-side lane matching Slide 40
      moveRepeatDir: 0,
      moveRepeatTimer: 0,
      fireCooldown: 0,
      invulnTimer: 0.8,
      zapperAvailable: true,
      zapperFlashTimer: 0,
      shots: [], // { lane, z, speed }
      enemyShots: [], // { lane, z, speed }
      enemies: [
        // Initial formation echoing updated Slide 40: 1 flipper mid-tip-rotation, 1 deeper flipper, 1 blue pulsar in pit
        makeFlipper(2, 0.86, 0.20, 0.9, 3),
        makeFlipper(5, 0.42, 0.20, 1.15),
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
          state.shots.push({ lane: state.playerLane, z: 0.98, speed: 1.55 });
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
          // Check hit on enemy in same lane (rotating Flippers CAN be destroyed from either source or target lane)
          let hit = false;
          for (let ei = state.enemies.length - 1; ei >= 0; ei--) {
            const e = state.enemies[ei];
            const inLane = e.lane === s.lane || (e.type === 'flipper' && e.flipping && e.flipTargetLane === s.lane);
            if (inLane && Math.abs(e.z - s.z) < 0.11) {
              const ep = e.type === 'flipper'
                ? getFlipperEndpointsNorm(e)
                : lanePoint(e.lane, e.z, 0.5);
              spawnBurst(ep.cx !== undefined ? ep.cx : ep.x, ep.cy !== undefined ? ep.cy : ep.y, e.type === 'flipper' ? COLORS.brightRed : COLORS.tempestBlue, 6);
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
          const lane = Math.floor(Math.random() * LANE_COUNT);
          if (isFlipper) {
            state.enemies.push(makeFlipper(lane, 0.04, 0.20 + Math.random() * 0.06, 1.0 + Math.random() * 0.9));
          } else {
            state.enemies.push({
              type: 'pulsar',
              lane,
              z: 0.04,
              speed: 0.15 + Math.random() * 0.05,
              fireTimer: 1.4 + Math.random() * 1.4,
              spin: 0
            });
          }
          state.spawnTimer = 1.25 + Math.random() * 0.85;
          if (state.enemies.length === 1) {
            state.zapperAvailable = true;
          }
        }

        // Update enemies
        for (let i = state.enemies.length - 1; i >= 0; i--) {
          const e = state.enemies[i];
          e.spin += dt * 6;

          if (e.type === 'flipper') {
            if (e.flipping) {
              // Rotate smoothly around the shared tip into flipTargetLane
              e.flipProgress += dt / (e.flipDuration || 0.48);
              if (e.z < 1.0) {
                e.z = Math.min(1.0, e.z + e.speed * 0.35 * dt);
              }
              if (e.flipProgress >= 1.0) {
                e.lane = e.flipTargetLane;
                e.flipping = false;
                e.flipProgress = 0;
                e.flipCooldown = e.z >= 1.0 ? 0.42 : (1.1 + Math.random() * 0.9);
              }
            } else {
              if (e.z < 1.0) {
                e.z = Math.min(1.0, e.z + e.speed * dt);
                // Flippers occasionally flip to an adjacent lane while climbing the web
                if (e.z > 0.22 && e.z < 0.95) {
                  e.flipCooldown -= dt;
                  if (e.flipCooldown <= 0) {
                    const preferDir = e.lane < state.playerLane ? 1 : e.lane > state.playerLane ? -1 : (Math.random() < 0.5 ? -1 : 1);
                    let stepDir = Math.random() < 0.7 ? preferDir : -preferDir;
                    let target = e.lane + stepDir;
                    if (target < 0 || target >= LANE_COUNT) {
                      target = e.lane - stepDir;
                    }
                    if (target >= 0 && target < LANE_COUNT && target !== e.lane) {
                      e.flipping = true;
                      e.flipTargetLane = target;
                      e.flipProgress = 0;
                      e.flipDuration = 0.44;
                      sound.beep(230, 0.03, 'square', 0.025);
                    } else {
                      e.flipCooldown = 0.8;
                    }
                  }
                }
              } else {
                // On the outer rim: flip segment-by-segment around one tip toward the player
                e.flipCooldown -= dt;
                if (e.flipCooldown <= 0) {
                  const stepDir = e.lane < state.playerLane ? 1 : e.lane > state.playerLane ? -1 : 0;
                  const target = Math.max(0, Math.min(LANE_COUNT - 1, e.lane + stepDir));
                  if (target !== e.lane) {
                    e.flipping = true;
                    e.flipTargetLane = target;
                    e.flipProgress = 0;
                    e.flipDuration = 0.50;
                    sound.beep(250, 0.035, 'square', 0.03);
                  } else {
                    e.flipCooldown = 0.35;
                  }
                }
              }
            }
          } else {
            // Pulsar enemy
            if (e.z < 1.0) {
              e.z = Math.min(1.0, e.z + e.speed * dt);
              e.fireTimer -= dt;
              if (e.fireTimer <= 0 && e.z > 0.2 && e.z < 0.85) {
                state.enemyShots.push({ lane: e.lane, z: e.z, speed: 0.65 });
                e.fireTimer = 1.8 + Math.random() * 1.2;
              }
            }
          }

          // Flippers do NOT kill the player while they are rotating between segments
          const isRotatingFlipper = e.type === 'flipper' && e.flipping;
          if (!isRotatingFlipper && e.z >= 0.96 && e.lane === state.playerLane && state.invulnTimer <= 0) {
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

      function computeInteriorFlipSweep(px, py, sx, sy, ex, ey, pitX, pitY) {
        const a0 = Math.atan2(sy - py, sx - px);
        const a1 = Math.atan2(ey - py, ex - px);
        let da = Math.atan2(Math.sin(a1 - a0), Math.cos(a1 - a0));

        // Ensure the Flipper's body sweeps through the interior of the map (toward PIT_CENTER), never outside
        const midAngle = a0 + da * 0.5;
        const inX = pitX - px;
        const inY = pitY - py;
        if (Math.cos(midAngle) * inX + Math.sin(midAngle) * inY < 0) {
          da = da >= 0 ? da - Math.PI * 2 : da + Math.PI * 2;
        }
        return { a0, da };
      }

      function getFlipperEndpointsNorm(e) {
        const fromPt = lanePoint(e.lane, e.z, 0.5);
        if (!e.flipping) {
          return {
            px: fromPt.ax,
            py: fromPt.ay,
            qx: fromPt.bx,
            qy: fromPt.by,
            cx: (fromPt.ax + fromPt.bx) / 2,
            cy: (fromPt.ay + fromPt.by) / 2
          };
        }
        const toPt = lanePoint(e.flipTargetLane, e.z, 0.5);
        const pivotIsRight = e.flipTargetLane > e.lane;
        const px = pivotIsRight ? fromPt.bx : fromPt.ax;
        const py = pivotIsRight ? fromPt.by : fromPt.ay;
        const sx = pivotIsRight ? fromPt.ax : fromPt.bx;
        const sy = pivotIsRight ? fromPt.ay : fromPt.by;
        const ex = pivotIsRight ? toPt.bx : toPt.ax;
        const ey = pivotIsRight ? toPt.by : toPt.ay;

        const { a0, da } = computeInteriorFlipSweep(px, py, sx, sy, ex, ey, PIT_CENTER.x, PIT_CENTER.y);
        const l0 = Math.hypot(sx - px, sy - py);
        const l1 = Math.hypot(ex - px, ey - py);

        const t = Math.max(0, Math.min(1, e.flipProgress));
        const s = t < 0.5 ? 2 * t * t : 1 - Math.pow(-2 * t + 2, 2) / 2;
        const ang = a0 + da * s;
        const len = l0 + (l1 - l0) * s;
        const qx = px + Math.cos(ang) * len;
        const qy = py + Math.sin(ang) * len;
        return { px, py, qx, qy, cx: (px + qx) / 2, cy: (py + qy) / 2 };
      }

      function drawFlipper(ctx, e, width, height) {
        let ax, ay, bx, by;
        if (!e.flipping) {
          const pt = lanePoint(e.lane, e.z, 0.5);
          ax = pt.ax * width;
          ay = pt.ay * height;
          bx = pt.bx * width;
          by = pt.by * height;
        } else {
          // Rotate in pixel space around the exact pinned tip, always sweeping through the interior of the map
          const fromPt = lanePoint(e.lane, e.z, 0.5);
          const toPt = lanePoint(e.flipTargetLane, e.z, 0.5);
          const pivotIsRight = e.flipTargetLane > e.lane;
          const px = (pivotIsRight ? fromPt.bx : fromPt.ax) * width;
          const py = (pivotIsRight ? fromPt.by : fromPt.ay) * height;
          const sx = (pivotIsRight ? fromPt.ax : fromPt.bx) * width;
          const sy = (pivotIsRight ? fromPt.ay : fromPt.by) * height;
          const ex = (pivotIsRight ? toPt.bx : toPt.ax) * width;
          const ey = (pivotIsRight ? toPt.by : toPt.ay) * height;

          const { a0, da } = computeInteriorFlipSweep(
            px, py, sx, sy, ex, ey,
            PIT_CENTER.x * width, PIT_CENTER.y * height
          );
          const l0 = Math.hypot(sx - px, sy - py);
          const l1 = Math.hypot(ex - px, ey - py);

          const t = Math.max(0, Math.min(1, e.flipProgress));
          const s = t < 0.5 ? 2 * t * t : 1 - Math.pow(-2 * t + 2, 2) / 2;
          const ang = a0 + da * s;
          const len = l0 + (l1 - l0) * s;

          ax = px;
          ay = py;
          bx = px + Math.cos(ang) * len;
          by = py + Math.sin(ang) * len;
        }

        const mx = (ax + bx) / 2;
        const my = (ay + by) / 2;
        const dx = bx - ax;
        const dy = by - ay;
        const segLen = Math.hypot(dx, dy) || 1;
        const tx = dx / segLen;
        const ty = dy / segLen;
        const nx = -ty;
        const ny = tx;

        const hw = segLen * 0.49;
        const hh = segLen * (e.flipping ? 0.20 : 0.18 + 0.04 * Math.sin(e.spin));
        const p = (u, v) => [mx + tx * u + nx * v, my + ty * u + ny * v];

        // Red Flipper bowtie polygon whose outer tips anchor on the segment rails (pivoting around one tip when rotating)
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
