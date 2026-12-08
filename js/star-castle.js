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
  const MAX_PLAYER_BULLETS = 4;
  const CANNON_COLOR = '#E6B8AF';
  const INNER_COLOR = '#FF0000';
  const OUTER_COLOR = '#FF9900';

  function createShieldRings() {
    return [
      {
        radius: 0.145,
        color: INNER_COLOR,
        angle: 0,
        rotSpeed: 0.55, // clockwise
        segments: new Array(SEGMENTS).fill(true),
        regenTimer: 0
      },
      {
        radius: 0.220,
        color: OUTER_COLOR,
        angle: Math.PI / SEGMENTS,
        rotSpeed: -0.42, // counterclockwise
        segments: new Array(SEGMENTS).fill(true),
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

    // 2 concentric 12-segment polygonal shield rings (inner red CW, outer orange CCW)
    for (let ri = 0; ri < rings.length; ri++) {
      const ring = rings[ri];
      const rPx = ring.radius * height;
      const step = TWO_PI / SEGMENTS;
      ctx.strokeStyle = ring.color;
      ctx.lineWidth = Math.max(3, height * 0.0065);
      ctx.lineCap = 'round';

      for (let s = 0; s < SEGMENTS; s++) {
        if (!ring.segments[s]) continue;
        const a0 = ring.angle + s * step + 0.035;
        const a1 = ring.angle + (s + 1) * step - 0.035;
        ctx.beginPath();
        ctx.moveTo(cx + Math.cos(a0) * rPx, cy + Math.sin(a0) * rPx);
        ctx.lineTo(cx + Math.cos(a1) * rPx, cy + Math.sin(a1) * rPx);
        ctx.stroke();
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
        fireCooldown: 0.6,
        burstQueue: 0,
        burstTimer: 0
      },
      rings: createShieldRings(),
      bullets: [],
      fireCooldown: 0,
      enemyShots: [],
      mines: [],
      mineSpawnTimer: 2.2,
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
        if (handoff && Array.isArray(handoff.ringAngles) && handoff.ringAngles.length === 2) {
          fresh.rings[0].angle = handoff.ringAngles[0];
          fresh.rings[1].angle = handoff.ringAngles[1];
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

        // Fire bullets (Spacebar, limited to 4 active bullets at a time)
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

        // Rotate 2 shield layers (inner CW, outer CCW); gently regenerate only if an entire layer is cleared
        for (let ri = 0; ri < state.rings.length; ri++) {
          const ring = state.rings[ri];
          ring.angle = (ring.angle + ring.rotSpeed * dt + TWO_PI) % TWO_PI;
          if (ring.segments.every((seg) => !seg)) {
            ring.regenTimer += dt;
            if (ring.regenTimer >= 2.6) {
              ring.segments.fill(true);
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

        // Enemy cannon can ONLY fire through gaps in BOTH shield layers!
        cannon.fireCooldown = Math.max(0, cannon.fireCooldown - dt);
        const innerSegIdx = getSegmentIndexAtAngle(state.rings[0], cannon.angle);
        const outerSegIdx = getSegmentIndexAtAngle(state.rings[1], cannon.angle);
        const clearLineOfFire = !state.rings[0].segments[innerSegIdx] && !state.rings[1].segments[outerSegIdx];

        if (clearLineOfFire && cannon.fireCooldown <= 0 && cannon.burstQueue === 0) {
          cannon.burstQueue = 3;
          cannon.burstTimer = 0;
          cannon.fireCooldown = 1.35;
        }
        if (cannon.burstQueue > 0) {
          cannon.burstTimer -= dt;
          if (cannon.burstTimer <= 0) {
            if (clearLineOfFire) {
              const shotSpd = 0.68;
              state.enemyShots.push({
                x: 0.5 + (Math.cos(cannon.angle) * 0.05) / aspect,
                y: 0.5 + Math.sin(cannon.angle) * 0.05,
                vx: (Math.cos(cannon.angle) * shotSpd) / aspect,
                vy: Math.sin(cannon.angle) * shotSpd,
                life: 1.5
              });
              sound.beep(260, 0.06, 'sawtooth', 0.045);
            }
            cannon.burstQueue -= 1;
            cannon.burstTimer = 0.09;
          }
        }

        // Spawn occasional homing star-mines from intact outer shield segments (classic Star Castle)
        state.mineSpawnTimer -= dt;
        if (state.mineSpawnTimer <= 0 && state.mines.length < 2) {
          const outer = state.rings[1];
          const intact = [];
          for (let s = 0; s < SEGMENTS; s++) {
            if (outer.segments[s]) intact.push(s);
          }
          if (intact.length > 0) {
            const pick = intact[Math.floor(Math.random() * intact.length)];
            const a = outer.angle + ((pick + 0.5) * TWO_PI) / SEGMENTS;
            state.mines.push({
              x: 0.5 + (Math.cos(a) * (outer.radius + 0.02)) / aspect,
              y: 0.5 + Math.sin(a) * (outer.radius + 0.02),
              vx: Math.cos(a) * 0.08,
              vy: Math.sin(a) * 0.08,
              phase: 0,
              life: 8.0
            });
          }
          state.mineSpawnTimer = 3.2;
        }

        // Update player bullets vs shields, mines, and center cannon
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

          // Check bullet vs mines
          for (let mi = state.mines.length - 1; mi >= 0; mi--) {
            const m = state.mines[mi];
            if (Math.hypot((b.x - m.x) * aspect, b.y - m.y) < 0.028) {
              spawnSparks(m.x, m.y, OUTER_COLOR, 6);
              state.mines.splice(mi, 1);
              sound.beep(520, 0.06, 'triangle', 0.04);
              consumed = true;
              break;
            }
          }
          if (consumed) {
            state.bullets.splice(bi, 1);
            continue;
          }

          // Check bullet vs outer and inner 12-segment shield rings
          const dxC = (b.x - 0.5) * aspect;
          const dyC = b.y - 0.5;
          const distC = Math.hypot(dxC, dyC);
          const angC = Math.atan2(dyC, dxC);

          for (let ri = state.rings.length - 1; ri >= 0; ri--) {
            const ring = state.rings[ri];
            if (Math.abs(distC - ring.radius) <= 0.022) {
              const sIdx = getSegmentIndexAtAngle(ring, angC);
              if (ring.segments[sIdx]) {
                ring.segments[sIdx] = false;
                spawnSparks(b.x, b.y, ring.color, 7);
                sound.beep(ri === 1 ? 460 : 580, 0.06, 'square', 0.045);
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
            state.mines = [];
            spawnSparks(0.5, 0.5, CANNON_COLOR, 18);
            spawnSparks(0.5, 0.5, COLORS.playerLime, 14);
            sound.beep(140, 0.35, 'sawtooth', 0.065);
            return;
          }
        }

        // Update enemy plasma shots
        for (let i = state.enemyShots.length - 1; i >= 0; i--) {
          const es = state.enemyShots[i];
          es.life -= dt;
          es.x += es.vx * dt;
          es.y += es.vy * dt;
          if (es.life <= 0 || es.x < -0.05 || es.x > 1.05 || es.y < -0.05 || es.y > 1.05) {
            state.enemyShots.splice(i, 1);
            continue;
          }
          if (ship.invulnTimer <= 0 && Math.hypot((es.x - ship.x) * aspect, es.y - ship.y) < 0.032) {
            state.enemyShots.splice(i, 1);
            respawnShip();
          }
        }

        // Update homing star-mines
        for (let i = state.mines.length - 1; i >= 0; i--) {
          const m = state.mines[i];
          m.life -= dt;
          m.phase += dt * 10;
          if (m.life <= 0) {
            state.mines.splice(i, 1);
            continue;
          }
          const dx = (ship.x - m.x) * aspect;
          const dy = ship.y - m.y;
          const dist = Math.hypot(dx, dy) || 1;
          const mineSpd = 0.14;
          m.vx += ((dx / dist) * mineSpd - m.vx) * Math.min(1, dt * 1.8);
          m.vy += ((dy / dist) * mineSpd - m.vy) * Math.min(1, dt * 1.8);
          m.x = wrap(m.x + (m.vx / aspect) * dt);
          m.y = wrap(m.y + m.vy * dt);

          if (ship.invulnTimer <= 0 && Math.hypot((m.x - ship.x) * aspect, m.y - ship.y) < 0.032) {
            state.mines.splice(i, 1);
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
            if (ring.segments[sIdx]) {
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

        // Star Castle 2-layer 12-segment shields & center cannon
        drawStarCastle(ctx, width, height, state.rings, state.cannon, 1);

        // Enemy plasma bolts (#E6B8AF matching Slide 7)
        const enemyR = Math.max(4.5, height * 0.012);
        for (let i = 0; i < state.enemyShots.length; i++) {
          const es = state.enemyShots[i];
          ctx.beginPath();
          ctx.arc(es.x * width, es.y * height, enemyR, 0, TWO_PI);
          ctx.fillStyle = CANNON_COLOR;
          ctx.fill();
          ctx.strokeStyle = COLORS.white;
          ctx.lineWidth = 1;
          ctx.stroke();
        }

        // Homing star-mines (spinning 4-point stars)
        for (let i = 0; i < state.mines.length; i++) {
          const m = state.mines[i];
          const mx = m.x * width;
          const my = m.y * height;
          const r = height * 0.015;
          const pts = [];
          for (let k = 0; k < 8; k++) {
            const a = m.phase + (k * TWO_PI) / 8;
            const rad = k % 2 === 0 ? r : r * 0.35;
            pts.push([mx + Math.cos(a) * rad, my + Math.sin(a) * rad]);
          }
          drawPolygon(ctx, pts, OUTER_COLOR, INNER_COLOR, 1);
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

        // Player yellow bullets (#EEFF41, max 4)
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
          const outerBroken = state.rings[1].segments.filter((s) => !s).length;
          const innerBroken = state.rings[0].segments.filter((s) => !s).length;
          const outerProg = outerBroken > 0 ? 0.30 + Math.min(0.15, (outerBroken - 1) * 0.03) : 0;
          const innerProg = innerBroken > 0 ? 0.35 + Math.min(0.15, (innerBroken - 1) * 0.03) : 0;
          return {
            progress: Math.min(0.92, outerProg + innerProg),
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
