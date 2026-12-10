(() => {
  'use strict';

  const {
    COLORS,
    DEFAULT_SLIDE_DURATION_SEC,
    DEFAULT_TRANSITION_DURATION_SEC,
    keys,
    justPressed,
    getRobotronMoveVector,
    getRobotronFireVector,
    sound,
    createHiDPICanvas,
    drawPolygon
  } = window.ArcadeMashup;

  // Shared yellow Robotron human polygon renderer (also reused by Slide 15)
  function drawRobotronHero(ctx, cx, cy, h, walkPhase, facingX) {
    const headR = h * 0.17;
    const bodyW = h * 0.24;
    const bodyH = h * 0.36;
    const stride = Math.sin(walkPhase) * h * 0.14;
    const f = facingX >= 0 ? 1 : -1;

    // Animated legs
    const hipY = cy + h * 0.12;
    const legW = h * 0.095;
    drawPolygon(
      ctx,
      [
        [cx - legW * 0.7, hipY],
        [cx + legW * 0.3, hipY],
        [cx + legW * 0.3 - stride, hipY + h * 0.28],
        [cx - legW * 0.7 - stride, hipY + h * 0.28]
      ],
      COLORS.playerLime,
      COLORS.strokeDark,
      0.8
    );
    drawPolygon(
      ctx,
      [
        [cx - legW * 0.3, hipY],
        [cx + legW * 0.7, hipY],
        [cx + legW * 0.7 + stride, hipY + h * 0.28],
        [cx - legW * 0.3 + stride + f * h * 0.08, hipY + h * 0.28]
      ],
      COLORS.playerLime,
      COLORS.strokeDark,
      0.8
    );

    // Torso
    drawPolygon(
      ctx,
      [
        [cx - bodyW / 2, cy - bodyH * 0.65],
        [cx + bodyW / 2, cy - bodyH * 0.65],
        [cx + bodyW / 2, cy + bodyH * 0.45],
        [cx - bodyW / 2, cy + bodyH * 0.45]
      ],
      COLORS.playerLime,
      COLORS.strokeDark,
      0.8
    );

    // Head
    ctx.beginPath();
    ctx.arc(cx, cy - bodyH * 0.65 - headR * 1.15, headR, 0, Math.PI * 2);
    ctx.fillStyle = COLORS.playerLime;
    ctx.fill();
    ctx.strokeStyle = COLORS.strokeDark;
    ctx.lineWidth = 0.8;
    ctx.stroke();
  }

  function drawRobotronBanner(ctx, width, height) {
    const bx = width * 0.025;
    const by = height * 0.012;
    const bw = width * 0.28;
    const bh = height * 0.092;
    ctx.fillStyle = COLORS.bgSidebar;
    ctx.fillRect(bx, by, bw, bh);

    ctx.save();
    ctx.font = `400 ${Math.round(Math.max(13, Math.min(width * 0.025, height * 0.044)))}px 'Roboto Mono', monospace`;
    ctx.fillStyle = COLORS.white;
    ctx.textAlign = 'left';
    ctx.textBaseline = 'middle';
    ctx.fillText('Fire with: ASWD', bx + width * 0.014, by + bh * 0.52);
    ctx.restore();
  }

  function drawRobotronLasers(ctx, lasers, width, height) {
    ctx.save();
    ctx.strokeStyle = COLORS.playerLime;
    ctx.lineWidth = Math.max(2.5, height * 0.0045);
    for (let i = 0; i < lasers.length; i++) {
      const l = lasers[i];
      const len = height * 0.045;
      const sx = l.x * width;
      const sy = l.y * height;
      ctx.beginPath();
      ctx.moveTo(sx - l.dx * len * 0.5, sy - l.dy * len * 0.5);
      ctx.lineTo(sx + l.dx * len * 0.5, sy + l.dy * len * 0.5);
      ctx.stroke();
    }
    ctx.restore();
  }

  window.ArcadeMashup.robotronShared = {
    drawRobotronHero,
    drawRobotronBanner,
    drawRobotronLasers
  };

  function drawGrunt(ctx, cx, cy, h, stepPhase) {
    const w = h * 0.44;
    const legLift = Math.sin(stepPhase) * h * 0.08;
    const armSwing = Math.cos(stepPhase) * h * 0.07;

    // Legs
    const legW = w * 0.28;
    const legH = h * 0.28;
    drawPolygon(
      ctx,
      [
        [cx - w * 0.48, cy + h * 0.16],
        [cx - w * 0.48 + legW, cy + h * 0.16],
        [cx - w * 0.48 + legW, cy + h * 0.16 + legH + legLift],
        [cx - w * 0.48, cy + h * 0.16 + legH + legLift]
      ],
      COLORS.brightRed,
      COLORS.strokeDark,
      0.8
    );
    drawPolygon(
      ctx,
      [
        [cx + w * 0.48 - legW, cy + h * 0.16],
        [cx + w * 0.48, cy + h * 0.16],
        [cx + w * 0.48, cy + h * 0.16 + legH - legLift],
        [cx + w * 0.48 - legW, cy + h * 0.16 + legH - legLift]
      ],
      COLORS.brightRed,
      COLORS.strokeDark,
      0.8
    );

    // Detached boxy side arms
    const armW = w * 0.24;
    const armH = h * 0.34;
    drawPolygon(
      ctx,
      [
        [cx - w * 0.78, cy - h * 0.24 + armSwing],
        [cx - w * 0.54, cy - h * 0.24 + armSwing],
        [cx - w * 0.54, cy - h * 0.24 + armH + armSwing],
        [cx - w * 0.78, cy - h * 0.24 + armH + armSwing]
      ],
      COLORS.brightRed,
      COLORS.strokeDark,
      0.8
    );
    drawPolygon(
      ctx,
      [
        [cx + w * 0.54, cy - h * 0.24 - armSwing],
        [cx + w * 0.78, cy - h * 0.24 - armSwing],
        [cx + w * 0.78, cy - h * 0.24 + armH - armSwing],
        [cx + w * 0.54, cy - h * 0.24 + armH - armSwing]
      ],
      COLORS.brightRed,
      COLORS.strokeDark,
      0.8
    );

    // Main red robot torso
    drawPolygon(
      ctx,
      [
        [cx - w * 0.5, cy - h * 0.25],
        [cx + w * 0.5, cy - h * 0.25],
        [cx + w * 0.5, cy + h * 0.22],
        [cx - w * 0.5, cy + h * 0.22]
      ],
      COLORS.brightRed,
      COLORS.strokeDark,
      0.8
    );

    // Head block
    drawPolygon(
      ctx,
      [
        [cx - w * 0.28, cy - h * 0.48],
        [cx + w * 0.28, cy - h * 0.48],
        [cx + w * 0.28, cy - h * 0.25],
        [cx - w * 0.28, cy - h * 0.25]
      ],
      COLORS.brightRed,
      COLORS.strokeDark,
      0.8
    );

    // Blue visor band across head (#4285F4 matching Slide 13)
    drawPolygon(
      ctx,
      [
        [cx - w * 0.42, cy - h * 0.41],
        [cx + w * 0.42, cy - h * 0.41],
        [cx + w * 0.42, cy - h * 0.34],
        [cx - w * 0.42, cy - h * 0.34]
      ],
      COLORS.blue1,
      null,
      0
    );

    // White chest triangle (#FFFFFF matching Slide 13)
    drawPolygon(
      ctx,
      [
        [cx - w * 0.22, cy - h * 0.16],
        [cx + w * 0.22, cy - h * 0.16],
        [cx, cy - h * 0.01]
      ],
      COLORS.white,
      null,
      0
    );
  }

  function drawElectrode(ctx, cx, cy, r, phase) {
    const spikes = 8;
    const pts = [];
    for (let i = 0; i < spikes * 2; i++) {
      const a = (Math.PI * i) / spikes + phase;
      const rad = i % 2 === 0 ? r * (1.0 + 0.12 * Math.sin(phase * 3)) : r * 0.56;
      pts.push([cx + Math.cos(a) * rad, cy + Math.sin(a) * rad]);
    }
    drawPolygon(ctx, pts, COLORS.joustPad, COLORS.strokeDark, 1);
  }

  function drawFamilyHuman(ctx, cx, cy, h, phase) {
    const headR = h * 0.16;
    const wobble = Math.sin(phase) * h * 0.06;
    // Legs
    ctx.strokeStyle = COLORS.humanPink;
    ctx.lineWidth = Math.max(3, h * 0.08);
    ctx.beginPath();
    ctx.moveTo(cx, cy + h * 0.14);
    ctx.lineTo(cx + wobble, cy + h * 0.36);
    ctx.lineTo(cx + wobble + h * 0.08, cy + h * 0.36);
    ctx.stroke();

    // Triangular dress polygon (#F4CCCC matching Slide 13)
    drawPolygon(
      ctx,
      [
        [cx, cy - h * 0.22],
        [cx + h * 0.22, cy + h * 0.18],
        [cx - h * 0.22, cy + h * 0.18]
      ],
      COLORS.humanPink,
      COLORS.strokeDark,
      0.8
    );

    // Head
    ctx.beginPath();
    ctx.arc(cx, cy - h * 0.24 - headR, headR, 0, Math.PI * 2);
    ctx.fillStyle = COLORS.humanPink;
    ctx.fill();
    ctx.strokeStyle = COLORS.strokeDark;
    ctx.lineWidth = 0.8;
    ctx.stroke();
  }

  function createWaveEntities(playerX, playerY) {
    const grunts = [];
    const positions = [
      [0.08, 0.22], [0.49, 0.19], [0.15, 0.48],
      [0.25, 0.83], [0.66, 0.77], [0.91, 0.73]
    ];
    for (let i = 0; i < positions.length; i++) {
      let [gx, gy] = positions[i];
      if (Math.hypot(gx - playerX, gy - playerY) < 0.24) {
        gx = (playerX + 0.45) % 0.9 + 0.05;
      }
      grunts.push({
        x: gx,
        y: gy,
        speed: 0.075 + Math.random() * 0.03,
        stepPhase: Math.random() * 6
      });
    }
    const electrodes = [
      { x: 0.21, y: 0.18, phase: 0 },
      { x: 0.80, y: 0.18, phase: 1.5 },
      { x: 0.43, y: 0.85, phase: 3.0 },
      { x: 0.79, y: 0.85, phase: 4.5 }
    ];
    // Pink civilian located in the lower-left corner (matching Slide 24)
    const humans = [
      { x: 0.085, y: 0.845, vx: 0.025, vy: -0.015, phase: 0, dirTimer: 1.5 }
    ];
    return { grunts, electrodes, humans };
  }

  function createInitialRobotronState() {
    const wave = createWaveEntities(0.50, 0.48);
    return {
      player: {
        x: 0.50,
        y: 0.48,
        facingX: 1,
        aimDx: 1,
        aimDy: 0,
        walkPhase: 0,
        invulnTimer: 0.9
      },
      lasers: [],
      fireCooldown: 0,
      grunts: wave.grunts,
      electrodes: wave.electrodes,
      humans: wave.humans,
      bursts: [],
      civilianRescued: false,
      rescueTimer: 0,
      initialDistToCivilian: Math.hypot(0.50 - 0.085, 0.48 - 0.845)
    };
  }

  window.ArcadeMashup.slides.robotron = {
    id: 'robotron',
    title: 'Robotron: 2048',
    duration: DEFAULT_SLIDE_DURATION_SEC,
    transition: 'slide-from-right',
    transitionDuration: DEFAULT_TRANSITION_DURATION_SEC,
    stateVarName: 'robotronState',
    drawGrunt,
    drawElectrode,
    drawFamilyHuman,
    createWaveEntities,

    mount(mainEl, handoff) {
      if (!window.robotronState) {
        window.robotronState = createInitialRobotronState();
      }
      const state = window.robotronState;

      if (handoff || state.civilianRescued || state.humans.length === 0) {
        const fresh = createInitialRobotronState();
        if (handoff) {
          if (typeof handoff.playerX === 'number') fresh.player.x = Math.max(0.05, Math.min(0.95, handoff.playerX));
          if (typeof handoff.playerY === 'number') fresh.player.y = Math.max(0.14, Math.min(0.92, handoff.playerY));
          // Ensure player does not start already colliding with the lower-left pink civilian
          if (Math.hypot(fresh.player.x - 0.085, fresh.player.y - 0.845) < 0.22) {
            fresh.player.x = 0.28;
            fresh.player.y = 0.72;
          }
          fresh.player.invulnTimer = 1.0;
          const wave = createWaveEntities(fresh.player.x, fresh.player.y);
          fresh.electrodes = wave.electrodes;
          fresh.humans = wave.humans;
          if (Array.isArray(handoff.grunts) && handoff.grunts.length > 0) {
            fresh.grunts = handoff.grunts.concat(wave.grunts.slice(0, Math.max(2, 6 - handoff.grunts.length)));
          } else {
            fresh.grunts = wave.grunts;
          }
          fresh.initialDistToCivilian = Math.max(0.15, Math.hypot(fresh.player.x - 0.085, fresh.player.y - 0.845));
        }
        Object.assign(state, fresh);
      } else {
        state.civilianRescued = false;
        state.rescueTimer = 0;
      }

      const surface = createHiDPICanvas(mainEl);

      function spawnBurst(x, y, color, count = 6) {
        for (let i = 0; i < count; i++) {
          const a = (Math.PI * 2 * i) / count + Math.random() * 0.4;
          const spd = 0.08 + Math.random() * 0.13;
          state.bursts.push({
            x, y,
            vx: Math.cos(a) * spd,
            vy: Math.sin(a) * spd,
            life: 0.34,
            maxLife: 0.34,
            color
          });
        }
      }

      function triggerPlayerHit() {
        const p = state.player;
        spawnBurst(p.x, p.y, COLORS.playerLime, 10);
        // Push nearby grunts safely outward (so dying doesn't clear the round) & grant another life
        for (let i = 0; i < state.grunts.length; i++) {
          const g = state.grunts[i];
          const dx = g.x - p.x;
          const dy = g.y - p.y;
          const d = Math.hypot(dx, dy);
          if (d < 0.22) {
            const ang = d > 0.001 ? Math.atan2(dy, dx) : (i * 1.1);
            g.x = Math.max(0.05, Math.min(0.95, p.x + Math.cos(ang) * 0.24));
            g.y = Math.max(0.14, Math.min(0.92, p.y + Math.sin(ang) * 0.24));
          }
        }
        state.electrodes = state.electrodes.filter((e) => Math.hypot(e.x - p.x, e.y - p.y) > 0.12);
        p.invulnTimer = 1.5;
        sound.beep(140, 0.2, 'sawtooth', 0.05);
      }

      function update(dt) {
        const { width, height } = surface.getSize();
        const aspect = width / height;
        const p = state.player;

        p.invulnTimer = Math.max(0, p.invulnTimer - dt);
        state.fireCooldown = Math.max(0, state.fireCooldown - dt);

        // 8-way player movement
        const mv = getRobotronMoveVector();
        if (mv.dx !== 0 || mv.dy !== 0) {
          const moveSpeed = 0.46;
          p.x += (mv.dx * moveSpeed / aspect) * dt;
          p.y += mv.dy * moveSpeed * dt;
          p.x = Math.max(0.03, Math.min(0.97, p.x));
          p.y = Math.max(0.12, Math.min(0.95, p.y));
          if (mv.dx !== 0) p.facingX = mv.dx > 0 ? 1 : -1;
          p.aimDx = mv.dx;
          p.aimDy = mv.dy;
          p.walkPhase += dt * 16;
        }

        // 8-way firing (QWEADZXC + S + WASD chords; Spacebar fallback fires along aim direction)
        let fv = getRobotronFireVector();
        if (fv.dx === 0 && fv.dy === 0 && (keys.Space || justPressed.Space)) {
          fv = { dx: p.aimDx, dy: p.aimDy };
        }
        if ((fv.dx !== 0 || fv.dy !== 0) && state.fireCooldown <= 0 && state.lasers.length < 18) {
          const speed = 1.25;
          state.lasers.push({
            x: p.x + (fv.dx * 0.025) / aspect,
            y: p.y + fv.dy * 0.025,
            dx: fv.dx,
            dy: fv.dy,
            vx: (fv.dx * speed) / aspect,
            vy: fv.dy * speed
          });
          state.fireCooldown = 0.095;
          sound.beep(780, 0.035, 'square', 0.035);
        }

        // Update lasers
        for (let i = state.lasers.length - 1; i >= 0; i--) {
          const l = state.lasers[i];
          l.x += l.vx * dt;
          l.y += l.vy * dt;
          if (l.x < 0 || l.x > 1 || l.y < 0 || l.y > 1) {
            state.lasers.splice(i, 1);
            continue;
          }

          let hit = false;
          // Hit Grunts
          for (let gi = state.grunts.length - 1; gi >= 0; gi--) {
            const g = state.grunts[gi];
            const dx = (l.x - g.x) * aspect;
            const dy = l.y - g.y;
            if (dx * dx + dy * dy < 0.048 * 0.048) {
              spawnBurst(g.x, g.y, COLORS.brightRed, 6);
              state.grunts.splice(gi, 1);
              hit = true;
              sound.beep(480, 0.055, 'triangle', 0.045);
              break;
            }
          }
          // Hit Electrodes
          if (!hit) {
            for (let ei = state.electrodes.length - 1; ei >= 0; ei--) {
              const e = state.electrodes[ei];
              const dx = (l.x - e.x) * aspect;
              const dy = l.y - e.y;
              if (dx * dx + dy * dy < 0.038 * 0.038) {
                spawnBurst(e.x, e.y, COLORS.joustPad, 5);
                state.electrodes.splice(ei, 1);
                hit = true;
                sound.beep(600, 0.045, 'square', 0.035);
                break;
              }
            }
          }
          if (hit) state.lasers.splice(i, 1);
        }

        // Update Grunts (march relentlessly toward hero)
        for (let i = 0; i < state.grunts.length; i++) {
          const g = state.grunts[i];
          const dx = (p.x - g.x) * aspect;
          const dy = p.y - g.y;
          const dist = Math.hypot(dx, dy) || 0.001;
          g.x += ((dx / dist) * g.speed / aspect) * dt;
          g.y += (dy / dist) * g.speed * dt;
          g.stepPhase += dt * 9;

          if (dist < 0.058 && p.invulnTimer <= 0) {
            triggerPlayerHit();
            break;
          }
        }

        // Update Electrodes
        for (let i = 0; i < state.electrodes.length; i++) {
          const e = state.electrodes[i];
          e.phase += dt * 1.6;
          const dist = Math.hypot((p.x - e.x) * aspect, p.y - e.y);
          if (dist < 0.05 && p.invulnTimer <= 0) {
            triggerPlayerHit();
            break;
          }
        }

        // If civilian has been rescued, run brief celebration sparkles & advance cleanly
        if (state.civilianRescued) {
          state.rescueTimer = Math.max(0, state.rescueTimer - dt);
          for (let i = state.bursts.length - 1; i >= 0; i--) {
            const b = state.bursts[i];
            b.life -= dt;
            if (b.life <= 0) state.bursts.splice(i, 1);
            else { b.x += (b.vx / aspect) * dt; b.y += b.vy * dt; }
          }
          return;
        }

        // Update pink civilian in the lower-left corner (rescue on touch completes the slide!)
        for (let i = state.humans.length - 1; i >= 0; i--) {
          const h = state.humans[i];
          h.phase += dt * 8;
          h.dirTimer -= dt;
          if (h.dirTimer <= 0) {
            const a = Math.random() * Math.PI * 2;
            h.vx = Math.cos(a) * 0.035;
            h.vy = Math.sin(a) * 0.035;
            h.dirTimer = 1.2 + Math.random() * 1.4;
          }
          // Keep civilian gently patrolling near the lower-left corner
          h.x = Math.max(0.05, Math.min(0.24, h.x + h.vx * dt));
          h.y = Math.max(0.72, Math.min(0.92, h.y + h.vy * dt));

          if (Math.hypot((p.x - h.x) * aspect, p.y - h.y) < 0.062) {
            spawnBurst(h.x, h.y, COLORS.humanPink, 14);
            spawnBurst(h.x, h.y, COLORS.playerLime, 8);
            state.humans.splice(i, 1);
            state.civilianRescued = true;
            state.rescueTimer = 0.35;
            sound.beep(660, 0.09, 'triangle', 0.055);
            sound.beep(990, 0.16, 'triangle', 0.055);
            break;
          }
        }

        // Keep Robotron Grunts active if player clears them before rescuing the civilian
        if (state.grunts.length === 0 && !state.civilianRescued) {
          const nextWave = createWaveEntities(p.x, p.y);
          state.grunts = nextWave.grunts;
          state.electrodes = nextWave.electrodes;
          sound.beep(520, 0.10, 'triangle', 0.045);
        }

        // Update bursts
        for (let i = state.bursts.length - 1; i >= 0; i--) {
          const b = state.bursts[i];
          b.life -= dt;
          if (b.life <= 0) state.bursts.splice(i, 1);
          else { b.x += (b.vx / aspect) * dt; b.y += b.vy * dt; }
        }
      }

      function render() {
        const { ctx } = surface;
        const { width, height } = surface.getSize();

        ctx.fillStyle = COLORS.bgMain;
        ctx.fillRect(0, 0, width, height);

        drawRobotronBanner(ctx, width, height);

        // Pale-green spiky electrodes
        const elecR = height * 0.042;
        for (let i = 0; i < state.electrodes.length; i++) {
          const e = state.electrodes[i];
          drawElectrode(ctx, e.x * width, e.y * height, elecR, e.phase);
        }

        // Pink family humans
        const humanH = height * 0.095;
        for (let i = 0; i < state.humans.length; i++) {
          const h = state.humans[i];
          drawFamilyHuman(ctx, h.x * width, h.y * height, humanH, h.phase);
        }

        // Red Robotron Grunts
        const gruntH = height * 0.13;
        for (let i = 0; i < state.grunts.length; i++) {
          const g = state.grunts[i];
          drawGrunt(ctx, g.x * width, g.y * height, gruntH, g.stepPhase);
        }

        // Dashed yellow lasers
        drawRobotronLasers(ctx, state.lasers, width, height);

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

        // Yellow Robotron human hero (scaled up to match Slide 17)
        const p = state.player;
        const blinkOff = p.invulnTimer > 0 && Math.floor(p.invulnTimer * 16) % 2 === 0;
        if (!blinkOff) {
          drawRobotronHero(ctx, p.x * width, p.y * height, height * 0.128, p.walkPhase, p.facingX);
        }
      }

      return {
        update,
        getProgress() {
          if (state.civilianRescued) {
            return { progress: 1, completed: (state.rescueTimer || 0) <= 0 };
          }
          const civ = state.humans[0];
          if (!civ) {
            return { progress: 1, completed: true };
          }
          const curDist = Math.hypot(state.player.x - civ.x, state.player.y - civ.y);
          const initDist = Math.max(0.15, state.initialDistToCivilian || 0.55);
          const prog = Math.max(0, Math.min(0.92, 1 - curDist / initDist));
          return {
            progress: prog,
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
