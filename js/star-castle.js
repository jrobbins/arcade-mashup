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

  const TWO_PI = Math.PI * 2;
  const SEGMENTS = 12;
  const MAX_PLAYER_BULLETS = 2;
  const SHIELD_SEGMENT_MAX_HP = 3;
  const CANNON_COLOR = '#E6B8AF';
  const ENEMY_BULLET_COLOR = '#F4CCCC';
  const INNER_COLOR = '#FF0000';
  const MIDDLE_COLOR = '#FF9900';
  const OUTER_COLOR = '#4A86E8';

  function createShieldRings() {
    return [
      {
        radius: 0.138,
        color: INNER_COLOR,
        decoColor: '#FF0000',
        angle: 0,
        rotSpeed: 1.35, // clockwise (fast)
        // Each shield section requires 3 shots to destroy (hp: 3 -> 2 -> 1 -> 0)
        segments: new Array(SEGMENTS).fill(SHIELD_SEGMENT_MAX_HP),
        regenTimer: 0
      },
      {
        radius: 0.188,
        color: MIDDLE_COLOR,
        decoColor: '#FF8700',
        angle: Math.PI / SEGMENTS,
        rotSpeed: 0.62, // clockwise (medium)
        segments: new Array(SEGMENTS).fill(SHIELD_SEGMENT_MAX_HP),
        regenTimer: 0
      },
      {
        radius: 0.240,
        color: OUTER_COLOR,
        decoColor: '#006AFF',
        angle: (Math.PI * 2) / (SEGMENTS * 3),
        rotSpeed: 0.22, // clockwise (slow)
        segments: new Array(SEGMENTS).fill(SHIELD_SEGMENT_MAX_HP),
        regenTimer: 0
      }
    ];
  }

  function getSegmentIndexAtAngle(ring, worldAngle) {
    const rel = (((worldAngle - ring.angle) % TWO_PI) + TWO_PI) % TWO_PI;
    return Math.floor((rel / TWO_PI) * SEGMENTS) % SEGMENTS;
  }

  function drawStarCastle(ctx, width, height, rings, cannon, alpha = 1) {
    const cx = width * 0.5;
    const cy = height * 0.5;

    ctx.save();
    ctx.globalAlpha = alpha;

    // Constant decorative semi-transparent red (#FF0000), orange (#FF8700), and blue (#006AFF)
    // shield ring backgrounds (20% opacity) — remain constant even if all segments are destroyed
    const defaultDeco = [
      { radius: 0.138, color: '#FF0000' },
      { radius: 0.188, color: '#FF8700' },
      { radius: 0.240, color: '#006AFF' }
    ];
    for (let di = 0; di < defaultDeco.length; di++) {
      const rObj = rings[di];
      const rad = rObj ? rObj.radius : defaultDeco[di].radius;
      const col = (rObj && rObj.decoColor) ? rObj.decoColor : defaultDeco[di].color;
      ctx.save();
      ctx.globalAlpha = alpha * 0.20;
      ctx.strokeStyle = col;
      ctx.lineWidth = Math.max(10, height * 0.044);
      ctx.beginPath();
      ctx.arc(cx, cy, rad * height, 0, TWO_PI);
      ctx.stroke();
      ctx.restore();
    }

    // 3 concentric 12-segment polygonal shield rings (inner red, middle orange, outer blue; all rotating CW)
    for (let ri = 0; ri < rings.length; ri++) {
      const ring = rings[ri];
      const rPx = ring.radius * height;
      const step = TWO_PI / SEGMENTS;
      ctx.strokeStyle = ring.color;
      ctx.lineWidth = Math.max(3, height * 0.0065);
      ctx.lineCap = 'round';

      for (let s = 0; s < SEGMENTS; s++) {
        const hp = Number(ring.segments[s]) || 0;
        if (hp <= 0) continue;
        const a0 = ring.angle + s * step + 0.035;
        const a1 = ring.angle + (s + 1) * step - 0.035;
        if (hp >= 3) {
          // Full-strength intact shield segment (3 hits remaining)
          ctx.save();
          ctx.strokeStyle = ring.color;
          ctx.lineWidth = Math.max(3, height * 0.0068);
          ctx.beginPath();
          ctx.moveTo(cx + Math.cos(a0) * rPx, cy + Math.sin(a0) * rPx);
          ctx.lineTo(cx + Math.cos(a1) * rPx, cy + Math.sin(a1) * rPx);
          ctx.stroke();
          ctx.restore();
        } else if (hp === 2) {
          // Lightly cracked segment (2 hits remaining): center hairline notch
          const aMid = (a0 + a1) * 0.5;
          const gap = (a1 - a0) * 0.10;
          ctx.save();
          ctx.strokeStyle = ring.color;
          ctx.globalAlpha = alpha * 0.84;
          ctx.lineWidth = Math.max(2.3, height * 0.0048);
          ctx.beginPath();
          ctx.moveTo(cx + Math.cos(a0) * rPx, cy + Math.sin(a0) * rPx);
          ctx.lineTo(cx + Math.cos(aMid - gap) * rPx, cy + Math.sin(aMid - gap) * rPx);
          ctx.moveTo(cx + Math.cos(aMid + gap) * rPx, cy + Math.sin(aMid + gap) * rPx);
          ctx.lineTo(cx + Math.cos(a1) * rPx, cy + Math.sin(a1) * rPx);
          ctx.stroke();
          ctx.restore();
        } else {
          // Heavily damaged segment (1 hit remaining): thin 3-fragment dashes about to break
          const span = a1 - a0;
          ctx.save();
          ctx.strokeStyle = ring.color;
          ctx.globalAlpha = alpha * 0.62;
          ctx.lineWidth = Math.max(1.6, height * 0.0032);
          ctx.beginPath();
          for (let d = 0; d < 3; d++) {
            const da0 = a0 + (d * span) / 3 + span * 0.04;
            const da1 = a0 + ((d + 1) * span) / 3 - span * 0.09;
            ctx.moveTo(cx + Math.cos(da0) * rPx, cy + Math.sin(da0) * rPx);
            ctx.lineTo(cx + Math.cos(da1) * rPx, cy + Math.sin(da1) * rPx);
          }
          ctx.stroke();
          ctx.restore();
        }
      }
    }

    // Center rotating Star Castle cannon (#E6B8AF matching Slide 7)
    if (cannon && cannon.alive) {
      const cLen = height * 0.068;
      const cos = Math.cos(cannon.angle);
      const sin = Math.sin(cannon.angle);
      const toWorld = (lx, ly) => [cx + lx * cos - ly * sin, cy + lx * sin + ly * cos];

      // Cannon barrel & swept chevron body
      drawPolygon(
        ctx,
        [
          toWorld(cLen * 0.95, 0),
          toWorld(cLen * 0.25, -cLen * 0.24),
          toWorld(-cLen * 0.35, -cLen * 0.65),
          toWorld(-cLen * 0.72, -cLen * 0.45),
          toWorld(-cLen * 0.28, 0),
          toWorld(-cLen * 0.72, cLen * 0.45),
          toWorld(-cLen * 0.35, cLen * 0.65),
          toWorld(cLen * 0.25, cLen * 0.24)
        ],
        CANNON_COLOR,
        COLORS.strokeDark,
        1.2
      );
    }

    ctx.restore();
  }

  function drawShip(ctx, width, height, ship, isThrusting) {
    const sx = ship.x * width;
    const sy = ship.y * height;
    const len = height * 0.038;
    const cos = Math.cos(ship.angle);
    const sin = Math.sin(ship.angle);
    const toWorld = (lx, ly) => [sx + lx * cos - ly * sin, sy + lx * sin + ly * cos];

    if (isThrusting) {
      const flameLen = len * (0.65 + 0.35 * Math.sin(ship.thrustPhase || 0));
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

  function createInitialStarCastleState() {
    return {
      ship: {
        x: 0.14,
        y: 0.72,
        vx: 0,
        vy: 0,
        angle: Math.atan2(0.5 - 0.72, 0.5 - 0.14),
        invulnTimer: 0.8,
        thrustPhase: 0
      },
      cannon: {
        angle: Math.atan2(0.72 - 0.5, 0.14 - 0.5),
        alive: true,
        fireCooldown: 0.6
      },
      rings: createShieldRings(),
      bullets: [],
      fireCooldown: 0,
      enemyShots: [], // At most 1 spiky undulating enemy bullet active at a time
      sparks: [],
      winTimer: 0
    };
  }

  window.ArcadeMashup.slides.starCastle = {
    id: 'star-castle',
    title: 'Star Castle',
    duration: DEFAULT_SLIDE_DURATION_SEC,
    transition: 'slide-from-right',
    transitionDuration: DEFAULT_TRANSITION_DURATION_SEC,
    stateVarName: 'starCastleState',
    SEGMENTS,
    CANNON_COLOR,
    INNER_COLOR,
    MIDDLE_COLOR,
    OUTER_COLOR,
    createShieldRings,
    getSegmentIndexAtAngle,
    drawStarCastle,
    drawShip,

    mount(mainEl, handoff) {
      if (!window.starCastleState) {
        window.starCastleState = createInitialStarCastleState();
      }
      const state = window.starCastleState;

      if (handoff || !state.cannon.alive) {
        const fresh = createInitialStarCastleState();
        if (handoff && handoff.ship) {
          fresh.ship.x = handoff.ship.x;
          fresh.ship.y = handoff.ship.y;
          fresh.ship.vx = handoff.ship.vx || 0;
          fresh.ship.vy = handoff.ship.vy || 0;
          fresh.ship.angle = handoff.ship.angle;
          fresh.cannon.angle = Math.atan2(fresh.ship.y - 0.5, fresh.ship.x - 0.5);
        }
        if (handoff && Array.isArray(handoff.ringAngles)) {
          for (let ri = 0; ri < Math.min(fresh.rings.length, handoff.ringAngles.length); ri++) {
            fresh.rings[ri].angle = handoff.ringAngles[ri];
          }
        }
        Object.assign(state, fresh);
      }

      const surface = createHiDPICanvas(mainEl);

      function wrap(v) {
        if (v < 0) return v + 1;
        if (v >= 1) return v - 1;
        return v;
      }

      function spawnSparks(x, y, color, count = 8) {
        for (let i = 0; i < count; i++) {
          const a = (TWO_PI * i) / count + Math.random() * 0.4;
          const spd = 0.08 + Math.random() * 0.16;
          state.sparks.push({
            x,
            y,
            vx: Math.cos(a) * spd,
            vy: Math.sin(a) * spd,
            life: 0.42,
            maxLife: 0.42,
            size: 0.011 + Math.random() * 0.009,
            color
          });
        }
      }

      function respawnShip() {
        const ship = state.ship;
        spawnSparks(ship.x, ship.y, COLORS.playerLime, 12);
        ship.x = 0.14;
        ship.y = 0.72;
        ship.vx = 0;
        ship.vy = 0;
        ship.angle = Math.atan2(0.5 - 0.72, 0.5 - 0.14);
        ship.invulnTimer = 1.5;
        sound.beep(130, 0.22, 'sawtooth', 0.05);
      }

      function update(dt) {
        const { width, height } = surface.getSize();
        const aspect = width / height;
        const ship = state.ship;

        // Update sparks always (including victory explosion)
        for (let i = state.sparks.length - 1; i >= 0; i--) {
          const s = state.sparks[i];
          s.life -= dt;
          if (s.life <= 0) state.sparks.splice(i, 1);
          else {
            s.x = wrap(s.x + (s.vx / aspect) * dt);
            s.y = wrap(s.y + s.vy * dt);
          }
        }

        if (!state.cannon.alive) {
          state.winTimer = Math.max(0, state.winTimer - dt);
          return;
        }

        ship.invulnTimer = Math.max(0, ship.invulnTimer - dt);
        state.fireCooldown = Math.max(0, state.fireCooldown - dt);

        // Rotate and thrust player ship (Arrow keys or ASWD)
        if (keys.ArrowLeft || codeDown.KeyA) ship.angle -= 4.2 * dt;
        if (keys.ArrowRight || codeDown.KeyD) ship.angle += 4.2 * dt;
        if (keys.ArrowUp || codeDown.KeyW) {
          const accel = 0.62;
          ship.vx += (Math.cos(ship.angle) * accel / aspect) * dt;
          ship.vy += Math.sin(ship.angle) * accel * dt;
          ship.thrustPhase += dt * 36;
        }

        const drag = Math.pow(0.55, dt);
        ship.vx *= drag;
        ship.vy *= drag;
        const spd = Math.hypot(ship.vx * aspect, ship.vy);
        if (spd > 0.68) {
          const sc = 0.68 / spd;
          ship.vx *= sc;
          ship.vy *= sc;
        }
        ship.x = wrap(ship.x + ship.vx * dt);
        ship.y = wrap(ship.y + ship.vy * dt);

        // Fire bullets (Spacebar, limited to 2 active bullets at a time)
        if ((justPressed.Space || keys.Space) && state.fireCooldown <= 0 && state.bullets.length < MAX_PLAYER_BULLETS) {
          const noseDist = 0.032;
          const bSpeed = 0.94;
          state.bullets.push({
            x: wrap(ship.x + (Math.cos(ship.angle) * noseDist) / aspect),
            y: wrap(ship.y + Math.sin(ship.angle) * noseDist),
            vx: ship.vx * 0.25 + (Math.cos(ship.angle) * bSpeed) / aspect,
            vy: ship.vy * 0.25 + Math.sin(ship.angle) * bSpeed,
            life: 0.95
          });
          state.fireCooldown = 0.15;
          sound.beep(780, 0.05, 'square', 0.04);
        }

        // Rotate 3 shield layers clockwise at different speeds; gently regenerate only if an entire layer is cleared
        for (let ri = 0; ri < state.rings.length; ri++) {
          const ring = state.rings[ri];
          ring.angle = (ring.angle + ring.rotSpeed * dt + TWO_PI) % TWO_PI;
          if (ring.segments.every((seg) => (Number(seg) || 0) <= 0)) {
            ring.regenTimer += dt;
            if (ring.regenTimer >= 2.6) {
              ring.segments.fill(SHIELD_SEGMENT_MAX_HP);
              ring.regenTimer = 0;
              sound.beep(320, 0.12, 'triangle', 0.04);
            }
          } else {
            ring.regenTimer = 0;
          }
        }

        // Rotate center enemy cannon smoothly toward player ship
        const cannon = state.cannon;
        const desiredAngle = Math.atan2(ship.y - 0.5, (ship.x - 0.5) * aspect);
        const angleDiff = Math.atan2(Math.sin(desiredAngle - cannon.angle), Math.cos(desiredAngle - cannon.angle));
        const maxTurn = 1.65 * dt;
        cannon.angle += Math.max(-maxTurn, Math.min(maxTurn, angleDiff));

        // Enemy cannon can ONLY fire through gaps in ALL 3 shield layers, and fires only ONE bullet at a time!
        cannon.fireCooldown = Math.max(0, cannon.fireCooldown - dt);
        const clearLineOfFire = state.rings.every((ring) => {
          const segIdx = getSegmentIndexAtAngle(ring, cannon.angle);
          return (Number(ring.segments[segIdx]) || 0) <= 0;
        });

        if (clearLineOfFire && cannon.fireCooldown <= 0 && state.enemyShots.length === 0) {
          const shotSpd = 0.44;
          const spikes = [];
          const spikeCount = 9;
          for (let k = 0; k < spikeCount; k++) {
            spikes.push({
              baseAngle: (Math.PI * k) / spikeCount + (Math.random() - 0.5) * 0.22,
              lenScale: 0.72 + Math.random() * 0.55,
              freq: 5.5 + Math.random() * 5.0,
              phase: Math.random() * TWO_PI,
              wobbleAmp: 0.16 + Math.random() * 0.14
            });
          }
          state.enemyShots.push({
            x: 0.5 + (Math.cos(cannon.angle) * 0.05) / aspect,
            y: 0.5 + Math.sin(cannon.angle) * 0.05,
            vx: (Math.cos(cannon.angle) * shotSpd) / aspect,
            vy: Math.sin(cannon.angle) * shotSpd,
            age: 0,
            maxLife: 2.6,
            baseRadius: 0.024,
            growRate: 0.018, // grows slightly as it moves across screen
            spikes
          });
          cannon.fireCooldown = 0.85;
          sound.beep(260, 0.08, 'sawtooth', 0.045);
        }

        // Update player bullets vs shields and center cannon
        for (let bi = state.bullets.length - 1; bi >= 0; bi--) {
          const b = state.bullets[bi];
          b.life -= dt;
          if (b.life <= 0) {
            state.bullets.splice(bi, 1);
            continue;
          }
          b.x = wrap(b.x + b.vx * dt);
          b.y = wrap(b.y + b.vy * dt);

          let consumed = false;

          // Check bullet vs outer and inner 12-segment shield rings (each segment requires 2 shots to destroy)
          const dxC = (b.x - 0.5) * aspect;
          const dyC = b.y - 0.5;
          const distC = Math.hypot(dxC, dyC);
          const angC = Math.atan2(dyC, dxC);

          for (let ri = state.rings.length - 1; ri >= 0; ri--) {
            const ring = state.rings[ri];
            if (Math.abs(distC - ring.radius) <= 0.020) {
              const sIdx = getSegmentIndexAtAngle(ring, angC);
              const hp = Number(ring.segments[sIdx]) || 0;
              if (hp > 0) {
                ring.segments[sIdx] = hp - 1;
                const pitchShift = (state.rings.length - 1 - ri) * 80;
                if (hp - 1 <= 0) {
                  spawnSparks(b.x, b.y, ring.color, 9);
                  sound.beep(420 + pitchShift, 0.07, 'square', 0.048);
                } else {
                  // First hit weakens/cracks the segment
                  spawnSparks(b.x, b.y, COLORS.white, 5);
                  sound.beep(310 + pitchShift * 0.7, 0.045, 'triangle', 0.04);
                }
                consumed = true;
                break;
              }
            }
          }
          if (consumed) {
            state.bullets.splice(bi, 1);
            continue;
          }

          // Check bullet hitting center Star Castle cannon!
          if (distC <= 0.056) {
            state.cannon.alive = false;
            state.winTimer = 0.42;
            state.bullets.splice(bi, 1);
            state.enemyShots = [];
            spawnSparks(0.5, 0.5, CANNON_COLOR, 18);
            spawnSparks(0.5, 0.5, COLORS.playerLime, 14);
            sound.beep(140, 0.35, 'sawtooth', 0.065);
            return;
          }
        }

        // Update spiky undulating enemy bullet (grows slightly as it moves)
        for (let i = state.enemyShots.length - 1; i >= 0; i--) {
          const es = state.enemyShots[i];
          es.age += dt;
          es.x += es.vx * dt;
          es.y += es.vy * dt;
          if (es.age >= es.maxLife || es.x < -0.08 || es.x > 1.08 || es.y < -0.08 || es.y > 1.08) {
            state.enemyShots.splice(i, 1);
            continue;
          }
          const curRadius = es.baseRadius + es.age * es.growRate;
          if (ship.invulnTimer <= 0 && Math.hypot((es.x - ship.x) * aspect, es.y - ship.y) < curRadius * 0.78 + 0.020) {
            state.enemyShots.splice(i, 1);
            respawnShip();
          }
        }

        // Ship colliding with intact shield ring or center castle bounces/respawns safely
        const shipDistC = Math.hypot((ship.x - 0.5) * aspect, ship.y - 0.5);
        const shipAngC = Math.atan2(ship.y - 0.5, (ship.x - 0.5) * aspect);
        for (let ri = 0; ri < state.rings.length; ri++) {
          const ring = state.rings[ri];
          if (Math.abs(shipDistC - ring.radius) < 0.025) {
            const sIdx = getSegmentIndexAtAngle(ring, shipAngC);
            if ((Number(ring.segments[sIdx]) || 0) > 0) {
              // Bounce ship outward cleanly off shield
              const pushR = ring.radius + 0.032;
              ship.x = wrap(0.5 + (Math.cos(shipAngC) * pushR) / aspect);
              ship.y = wrap(0.5 + Math.sin(shipAngC) * pushR);
              ship.vx = (Math.cos(shipAngC) * 0.25) / aspect;
              ship.vy = Math.sin(shipAngC) * 0.25;
              sound.beep(220, 0.07, 'square', 0.04);
              break;
            }
          }
        }
        if (ship.invulnTimer <= 0 && shipDistC < 0.065) {
          respawnShip();
        }
      }

      function render() {
        const { ctx } = surface;
        const { width, height } = surface.getSize();

        ctx.fillStyle = COLORS.bgMain;
        ctx.fillRect(0, 0, width, height);

        // Star Castle 3-layer 12-segment shields & center cannon
        drawStarCastle(ctx, width, height, state.rings, state.cannon, 1);

        // Spiky, undulating cluster-of-lines enemy bullet (#F4CCCC matching Slide 7) that grows slightly as it moves
        for (let i = 0; i < state.enemyShots.length; i++) {
          const es = state.enemyShots[i];
          const ex = es.x * width;
          const ey = es.y * height;
          const curR = (es.baseRadius + es.age * es.growRate) * height;
          const spikes = es.spikes || [];
          ctx.save();
          ctx.strokeStyle = ENEMY_BULLET_COLOR;
          ctx.lineWidth = Math.max(1.8, height * 0.0036);
          ctx.lineCap = 'round';
          for (let k = 0; k < spikes.length; k++) {
            const sp = spikes[k];
            const ang = sp.baseAngle + Math.sin(es.age * sp.freq + sp.phase) * sp.wobbleAmp + es.age * 1.4;
            const lenA = curR * sp.lenScale * (0.78 + 0.28 * Math.sin(es.age * (sp.freq * 1.3) + sp.phase));
            const lenB = curR * sp.lenScale * (0.78 + 0.28 * Math.cos(es.age * (sp.freq * 1.1) + sp.phase * 1.7));
            ctx.beginPath();
            ctx.moveTo(ex - Math.cos(ang) * lenA, ey - Math.sin(ang) * lenA);
            ctx.lineTo(ex + Math.cos(ang) * lenB, ey + Math.sin(ang) * lenB);
            ctx.stroke();
          }
          ctx.restore();
        }

        // Sparks
        for (let i = 0; i < state.sparks.length; i++) {
          const s = state.sparks[i];
          const alpha = Math.max(0, s.life / s.maxLife);
          const cx = s.x * width;
          const cy = s.y * height;
          const r = s.size * height * alpha;
          ctx.save();
          ctx.globalAlpha = alpha;
          drawPolygon(ctx, [[cx, cy - r], [cx + r, cy], [cx, cy + r], [cx - r, cy]], s.color, null, 0);
          ctx.restore();
        }

        // Player yellow bullets (#EEFF41, max 2)
        const bulletR = Math.max(3.5, height * 0.009);
        for (let i = 0; i < state.bullets.length; i++) {
          const b = state.bullets[i];
          ctx.beginPath();
          ctx.arc(b.x * width, b.y * height, bulletR, 0, TWO_PI);
          ctx.fillStyle = COLORS.playerLime;
          ctx.fill();
          ctx.strokeStyle = COLORS.strokeDark;
          ctx.lineWidth = 1;
          ctx.stroke();
        }

        // Player yellow ship (#EEFF41)
        const ship = state.ship;
        const blinkOff = ship.invulnTimer > 0 && Math.floor(ship.invulnTimer * 16) % 2 === 0;
        if (!blinkOff) {
          drawShip(ctx, width, height, ship, Boolean(keys.ArrowUp || codeDown.KeyW));
        }
      }

      return {
        update,
        getProgress() {
          if (!state.cannon.alive) {
            return { progress: 1, completed: state.winTimer <= 0 };
          }
          let totalProg = 0;
          const ringWeight = 0.30;
          for (let ri = 0; ri < state.rings.length; ri++) {
            const segs = state.rings[ri].segments;
            const broken = segs.filter((s) => (Number(s) || 0) <= 0).length;
            const damaged = segs.filter((s) => {
              const v = Number(s) || 0;
              return v > 0 && v < SHIELD_SEGMENT_MAX_HP;
            }).length;
            if (broken > 0) {
              totalProg += ringWeight * 0.70 + Math.min(ringWeight * 0.30, (broken - 1) * 0.025);
            } else if (damaged > 0) {
              totalProg += ringWeight * 0.35;
            }
          }
          return {
            progress: Math.min(0.92, totalProg),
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
