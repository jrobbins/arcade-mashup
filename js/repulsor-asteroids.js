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

  const ASTEROID_TIERS = {
    3: { radius: 0.112, color: COLORS.blue1, speed: 0.085, lineWidth: 2.5, maxHp: 2.0 },
    2: { radius: 0.058, color: COLORS.blue2, speed: 0.13,  lineWidth: 2.2, maxHp: 1.5 },
    1: { radius: 0.031, color: COLORS.blue4, speed: 0.185, lineWidth: 2.0, maxHp: 0.9 }
  };

  function generateAsteroidOffsets(vertexCount) {
    const offsets = [];
    for (let i = 0; i < vertexCount; i++) {
      const baseAngle = (Math.PI * 2 * i) / vertexCount;
      const jitterAngle = (Math.random() - 0.5) * 0.28;
      const radial = 0.70 + Math.random() * 0.38;
      offsets.push({ a: baseAngle + jitterAngle, r: radial });
    }
    return offsets;
  }

  function makeAsteroid(x, y, size, vx, vy) {
    const tier = ASTEROID_TIERS[size];
    const angle = Math.random() * Math.PI * 2;
    const spd = tier.speed * (0.75 + Math.random() * 0.45);
    return {
      x,
      y,
      vx: vx !== undefined ? vx : Math.cos(angle) * spd,
      vy: vy !== undefined ? vy : Math.sin(angle) * spd,
      size,
      hp: tier.maxHp,
      maxHp: tier.maxHp,
      radius: tier.radius,
      mass: tier.radius * tier.radius * 100,
      angle: Math.random() * Math.PI * 2,
      spin: (Math.random() - 0.5) * 1.4,
      hitFlash: 0,
      pushedGlow: 0,
      collisionCooldown: 0.25,
      offsets: generateAsteroidOffsets(size === 3 ? 10 : size === 2 ? 8 : 7)
    };
  }

  function createInitialAsteroids(shipX, shipY) {
    // Matches Slide 47 layout: 2 large, 2 medium, 4 small asteroids
    const specs = [
      [0.24, 0.31, 3, 0.055, 0.032],
      [0.74, 0.29, 3, -0.052, 0.036],
      [0.68, 0.51, 2, -0.065, -0.045],
      [0.76, 0.61, 2, 0.058, -0.052],
      [0.65, 0.72, 1, -0.085, 0.062],
      [0.73, 0.75, 1, 0.072, -0.068],
      [0.81, 0.73, 1, -0.064, -0.074],
      [0.68, 0.64, 1, 0.078, 0.054]
    ];
    return specs.map(([ax, ay, size, vx, vy]) => {
      let x = ax;
      let y = ay;
      if (Math.hypot(x - shipX, y - shipY) < 0.22) {
        x = (shipX + 0.42) % 1;
        y = (shipY + 0.36) % 1;
      }
      const a = makeAsteroid(x, y, size, vx, vy);
      a.collisionCooldown = 0.1;
      return a;
    });
  }

  function workUnitsForSize(size) {
    if (size <= 0) return 0;
    if (size === 1) return ASTEROID_TIERS[1].maxHp;
    return ASTEROID_TIERS[size].maxHp + 2 * workUnitsForSize(size - 1);
  }

  function getRemainingWorkUnits(list) {
    let total = 0;
    for (let i = 0; i < list.length; i++) {
      const a = list[i];
      total += Math.max(0, a.hp) + (a.size > 1 ? 2 * workUnitsForSize(a.size - 1) : 0);
    }
    return total;
  }

  function createInitialState() {
    const asteroids = createInitialAsteroids(0.44, 0.51);
    return {
      ship: {
        x: 0.44,
        y: 0.51,
        vx: 0,
        vy: 0,
        angle: -Math.PI * 0.29,
        invulnTimer: 0.9,
        thrustPhase: 0,
        hyperspaceCooldown: 0
      },
      repulsor: {
        active: false,
        visTimer: 0,
        wavePhase: 0,
        soundTimer: 0
      },
      asteroids,
      initialWorkUnits: getRemainingWorkUnits(asteroids),
      sparks: []
    };
  }

  function wrap(val) {
    if (val < 0) return val + 1;
    if (val >= 1) return val - 1;
    return val;
  }

  function wrapDelta(a, b) {
    let d = a - b;
    if (d > 0.5) d -= 1;
    if (d < -0.5) d += 1;
    return d;
  }

  window.ArcadeMashup.slides.repulsorAsteroids = {
    id: 'repulsor-asteroids',
    title: 'Repulsor Asteroids',
    duration: DEFAULT_SLIDE_DURATION_SEC,
    transition: 'slide-from-right',
    transitionDuration: DEFAULT_TRANSITION_DURATION_SEC,
    stateVarName: 'repulsorAsteroidsState',

    mount(mainEl) {
      if (!window.repulsorAsteroidsState) {
        window.repulsorAsteroidsState = createInitialState();
      }
      const state = window.repulsorAsteroidsState;
      if (state.asteroids.length === 0) {
        state.asteroids = createInitialAsteroids(state.ship.x, state.ship.y);
        state.initialWorkUnits = Math.max(1, getRemainingWorkUnits(state.asteroids));
      } else if (!state.initialWorkUnits) {
        state.initialWorkUnits = Math.max(1, getRemainingWorkUnits(state.asteroids));
      }
      const surface = createHiDPICanvas(mainEl);

      function spawnSparks(x, y, color, count = 7) {
        for (let i = 0; i < count; i++) {
          const a = (Math.PI * 2 * i) / count + Math.random() * 0.45;
          const spd = 0.08 + Math.random() * 0.16;
          state.sparks.push({
            x,
            y,
            vx: Math.cos(a) * spd,
            vy: Math.sin(a) * spd,
            life: 0.36,
            maxLife: 0.36,
            size: 0.01 + Math.random() * 0.008,
            color
          });
        }
      }

      function splitOrDestroyAsteroid(a, aspect, spawnedList) {
        const tier = ASTEROID_TIERS[a.size];
        spawnSparks(a.x, a.y, tier.color, 6 + a.size * 2);
        sound.beep(180 + (4 - a.size) * 85, 0.09, 'sawtooth', 0.048);

        if (a.size > 1) {
          const nextSize = a.size - 1;
          const nextTier = ASTEROID_TIERS[nextSize];
          const baseDir = Math.atan2(a.vy, a.vx);
          const sep = nextTier.radius * 1.12;
          for (let k = 0; k < 2; k++) {
            const side = k === 0 ? 1 : -1;
            const splitAngle = baseDir + side * (0.72 + Math.random() * 0.25);
            const perpAngle = baseDir + side * (Math.PI * 0.5);
            const nextSpd = Math.max(nextTier.speed, Math.hypot(a.vx, a.vy) * 0.85) * (0.9 + Math.random() * 0.25);
            const child = makeAsteroid(
              wrap(a.x + (Math.cos(perpAngle) * sep) / aspect),
              wrap(a.y + Math.sin(perpAngle) * sep),
              nextSize,
              Math.cos(splitAngle) * nextSpd,
              Math.sin(splitAngle) * nextSpd
            );
            child.collisionCooldown = 0.32;
            spawnedList.push(child);
          }
        }
      }

      function update(dt) {
        const { width, height } = surface.getSize();
        const aspect = width / height;
        const ship = state.ship;
        const rep = state.repulsor;

        ship.invulnTimer = Math.max(0, ship.invulnTimer - dt);
        ship.hyperspaceCooldown = Math.max(0, ship.hyperspaceCooldown - dt);
        rep.soundTimer = Math.max(0, rep.soundTimer - dt);

        // Rotate ship (Arrow keys or A/D)
        const rotSpeed = 4.2;
        if (keys.ArrowLeft || codeDown.KeyA) ship.angle -= rotSpeed * dt;
        if (keys.ArrowRight || codeDown.KeyD) ship.angle += rotSpeed * dt;

        // Thrust forward (ArrowUp or W)
        if (keys.ArrowUp || codeDown.KeyW) {
          const accel = 0.62;
          ship.vx += (Math.cos(ship.angle) * accel / aspect) * dt;
          ship.vy += Math.sin(ship.angle) * accel * dt;
          ship.thrustPhase += dt * 36;
        }

        // Hyperspace warp (ArrowDown or S)
        if ((justPressed.ArrowDown || codeJustPressed.KeyS) && ship.hyperspaceCooldown <= 0) {
          spawnSparks(ship.x, ship.y, COLORS.playerLime, 8);
          ship.x = 0.12 + Math.random() * 0.76;
          ship.y = 0.12 + Math.random() * 0.76;
          ship.vx = 0;
          ship.vy = 0;
          ship.invulnTimer = 0.5;
          ship.hyperspaceCooldown = 1.0;
          spawnSparks(ship.x, ship.y, COLORS.playerLime, 8);
          sound.beep(620, 0.09, 'triangle', 0.045);
        }

        // Repulsor beam (Spacebar): pushes asteroids forward & ship backward as a side-effect
        const firingRepulsor = Boolean(keys.Space || justPressed.Space);
        rep.active = firingRepulsor;
        if (firingRepulsor) {
          rep.visTimer = 0.24;
          rep.wavePhase += dt * 4.4;

          // Side-effect: recoil pushes the player's spaceship backward
          const recoilAccel = 0.54;
          ship.vx -= (Math.cos(ship.angle) * recoilAccel / aspect) * dt;
          ship.vy -= Math.sin(ship.angle) * recoilAccel * dt;

          if (rep.soundTimer <= 0) {
            sound.beep(220, 0.08, 'triangle', 0.038);
            rep.soundTimer = 0.12;
          }

          // Push asteroids within the forward repulsor cone
          const beamRange = 0.44;
          const beamHalfAngle = 0.58; // ~33 degrees each side
          const cosA = Math.cos(ship.angle);
          const sinA = Math.sin(ship.angle);

          for (let i = 0; i < state.asteroids.length; i++) {
            const a = state.asteroids[i];
            const dx = wrapDelta(a.x, ship.x) * aspect;
            const dy = wrapDelta(a.y, ship.y);
            const dist = Math.hypot(dx, dy);
            if (dist < 0.001 || dist - a.radius > beamRange) continue;

            // Project onto beam direction
            const forwardDist = dx * cosA + dy * sinA;
            if (forwardDist < -a.radius * 0.3) continue;

            const angleToAst = Math.atan2(dy, dx);
            let angleDiff = angleToAst - ship.angle;
            while (angleDiff > Math.PI) angleDiff -= Math.PI * 2;
            while (angleDiff < -Math.PI) angleDiff += Math.PI * 2;

            // Angular margin accounts for asteroid's own angular radius
            const angularPadding = Math.atan2(a.radius, Math.max(0.05, dist));
            if (Math.abs(angleDiff) <= beamHalfAngle + angularPadding) {
              const effDist = Math.max(0.06, dist - a.radius * 0.5);
              const falloff = Math.max(0.22, 1 - effDist / (beamRange + 0.08));
              const massFactor = 1 / Math.pow(a.mass, 0.32);
              const pushAccel = 1.05 * falloff * massFactor;

              // Push mostly along ship's beam direction + slight radial push away from ship
              const dirX = cosA * 0.72 + (dx / dist) * 0.28;
              const dirY = sinA * 0.72 + (dy / dist) * 0.28;
              const dirLen = Math.hypot(dirX, dirY) || 1;
              a.vx += (dirX / dirLen) * pushAccel * dt;
              a.vy += (dirY / dirLen) * pushAccel * dt;
              a.spin += (angleDiff >= 0 ? 1 : -1) * 0.8 * falloff * dt;
              a.pushedGlow = 0.14;

              // Cap extreme asteroid velocity so physics stay crisp and playable
              const aSpd = Math.hypot(a.vx, a.vy);
              if (aSpd > 0.78) {
                a.vx = (a.vx / aSpd) * 0.78;
                a.vy = (a.vy / aSpd) * 0.78;
              }

              // Prevent soft-lock when only 1 asteroid remains (nothing left to collide with):
              // sustained repulsor pressure destabilizes and breaks/destroys the lone asteroid.
              if (state.asteroids.length === 1) {
                a.hp -= 1.6 * falloff * dt;
                a.hitFlash = 0.08;
              }
            }
          }

          if (state.asteroids.length === 1 && state.asteroids[0].hp <= 0) {
            const spawned = [];
            const destroyed = state.asteroids.splice(0, 1)[0];
            splitOrDestroyAsteroid(destroyed, aspect, spawned);
            for (let k = 0; k < spawned.length; k++) {
              state.asteroids.push(spawned[k]);
            }
          }
        } else if (rep.visTimer > 0) {
          rep.visTimer = Math.max(0, rep.visTimer - dt);
          rep.wavePhase += dt * 4.4;
        }

        // Gentle space drag & speed cap for ship
        const drag = Math.pow(0.58, dt);
        ship.vx *= drag;
        ship.vy *= drag;
        const spd = Math.hypot(ship.vx * aspect, ship.vy);
        if (spd > 0.78) {
          const scale = 0.78 / spd;
          ship.vx *= scale;
          ship.vy *= scale;
        }

        ship.x = wrap(ship.x + ship.vx * dt);
        ship.y = wrap(ship.y + ship.vy * dt);

        // Update asteroids
        for (let i = 0; i < state.asteroids.length; i++) {
          const a = state.asteroids[i];
          a.x = wrap(a.x + (a.vx / aspect) * dt);
          a.y = wrap(a.y + a.vy * dt);
          a.angle += a.spin * dt;
          a.hitFlash = Math.max(0, a.hitFlash - dt);
          a.pushedGlow = Math.max(0, a.pushedGlow - dt);
          a.collisionCooldown = Math.max(0, a.collisionCooldown - dt);

          // Gentle velocity damping if slammed very fast so play stays energetic yet controllable
          const aSpd = Math.hypot(a.vx, a.vy);
          const minCruise = ASTEROID_TIERS[a.size].speed * 0.65;
          if (aSpd > minCruise * 2.2) {
            const astDrag = Math.pow(0.84, dt);
            a.vx *= astDrag;
            a.vy *= astDrag;
          }
        }

        // Asteroid-to-Asteroid elastic collisions & collision damage
        const toBreak = new Set();
        const count = state.asteroids.length;
        for (let i = 0; i < count; i++) {
          const a = state.asteroids[i];
          for (let j = i + 1; j < count; j++) {
            const b = state.asteroids[j];
            const dx = wrapDelta(b.x, a.x) * aspect;
            const dy = wrapDelta(b.y, a.y);
            const minDist = (a.radius + b.radius) * 0.90;
            const distSq = dx * dx + dy * dy;

            if (distSq < minDist * minDist) {
              const dist = Math.sqrt(distSq) || 0.0001;
              const nx = dx / dist;
              const ny = dy / dist;

              // Separate overlapping asteroids proportionally to inverse mass
              const overlap = minDist - dist;
              const invMa = 1 / a.mass;
              const invMb = 1 / b.mass;
              const invSum = invMa + invMb;
              a.x = wrap(a.x - ((nx * overlap * (invMa / invSum)) / aspect));
              a.y = wrap(a.y - ny * overlap * (invMa / invSum));
              b.x = wrap(b.x + ((nx * overlap * (invMb / invSum)) / aspect));
              b.y = wrap(b.y + ny * overlap * (invMb / invSum));

              // Elastic bounce impulse if moving toward each other
              const rvx = b.vx - a.vx;
              const rvy = b.vy - a.vy;
              const velAlongNormal = rvx * nx + rvy * ny;

              if (velAlongNormal < 0) {
                const restitution = 0.92;
                const jImpulse = (-(1 + restitution) * velAlongNormal) / invSum;
                const impX = jImpulse * nx;
                const impY = jImpulse * ny;
                a.vx -= impX * invMa;
                a.vy -= impY * invMa;
                b.vx += impX * invMb;
                b.vy += impY * invMb;

                // Apply collision damage to both asteroids (if not in brief split grace period)
                if (a.collisionCooldown <= 0 && b.collisionCooldown <= 0) {
                  const impactSpeed = -velAlongNormal;
                  const dmg = 0.65 + Math.min(1.5, impactSpeed * 2.8);
                  a.hp -= dmg;
                  b.hp -= dmg;
                  a.hitFlash = 0.14;
                  b.hitFlash = 0.14;
                  a.collisionCooldown = 0.22;
                  b.collisionCooldown = 0.22;

                  const cx = wrap(a.x + (nx * a.radius * 0.85) / aspect);
                  const cy = wrap(a.y + ny * a.radius * 0.85);
                  spawnSparks(cx, cy, COLORS.white, 5);
                  sound.beep(260 + Math.min(340, impactSpeed * 500), 0.055, 'square', 0.036);

                  if (a.hp <= 0) toBreak.add(i);
                  if (b.hp <= 0) toBreak.add(j);
                }
              }
            }
          }
        }

        // Break or destroy asteroids whose HP reached 0 from collisions
        if (toBreak.size > 0) {
          const spawned = [];
          const indices = Array.from(toBreak).sort((x, y) => y - x);
          for (let k = 0; k < indices.length; k++) {
            const idx = indices[k];
            const destroyed = state.asteroids.splice(idx, 1)[0];
            splitOrDestroyAsteroid(destroyed, aspect, spawned);
          }
          for (let k = 0; k < spawned.length; k++) {
            state.asteroids.push(spawned[k]);
          }
        }

        // Ship vs Asteroid collisions -> seamless infinite-life respawn
        if (ship.invulnTimer <= 0) {
          const shipR = 0.022;
          for (let ai = 0; ai < state.asteroids.length; ai++) {
            const a = state.asteroids[ai];
            const dx = wrapDelta(ship.x, a.x) * aspect;
            const dy = wrapDelta(ship.y, a.y);
            const minDist = a.radius * 0.84 + shipR;
            if (dx * dx + dy * dy <= minDist * minDist) {
              spawnSparks(ship.x, ship.y, COLORS.playerLime, 12);
              ship.x = 0.44;
              ship.y = 0.51;
              ship.vx = 0;
              ship.vy = 0;
              ship.invulnTimer = 1.6;
              sound.beep(130, 0.22, 'sawtooth', 0.05);
              break;
            }
          }
        }

        // Completion criteria: user has cleared all asteroids (do not auto-respawn mid-slide)

        // Update sparks
        for (let i = state.sparks.length - 1; i >= 0; i--) {
          const s = state.sparks[i];
          s.life -= dt;
          if (s.life <= 0) {
            state.sparks.splice(i, 1);
          } else {
            s.x = wrap(s.x + (s.vx / aspect) * dt);
            s.y = wrap(s.y + s.vy * dt);
          }
        }
      }

      function renderRepulsorBeam(ctx, sx, sy, angle, height) {
        const rep = state.repulsor;
        if (rep.visTimer <= 0 && !rep.active) return;

        const alphaMaster = rep.active ? 1.0 : Math.min(1, rep.visTimer / 0.24);
        const noseOffset = height * 0.036;
        const ox = sx + Math.cos(angle) * noseOffset;
        const oy = sy + Math.sin(angle) * noseOffset;

        // 5 expanding concentric yellow/lime arcs radiating forward from the ship nose matching Slide 47
        const arcCount = 5;
        const maxRange = height * 0.36;
        const halfSpread = 0.56;
        const phaseFrac = rep.wavePhase % 1;

        ctx.save();
        ctx.strokeStyle = COLORS.playerLime;
        ctx.lineCap = 'round';
        for (let i = 0; i < arcCount; i++) {
          const t = (i + phaseFrac) / arcCount; // 0..1 traveling outward
          const radius = height * 0.025 + t * maxRange;
          const fade = (1 - t * 0.72) * alphaMaster;
          ctx.globalAlpha = Math.max(0.08, fade);
          ctx.lineWidth = Math.max(1.6, height * 0.004 * (1.25 - t * 0.45));
          ctx.beginPath();
          ctx.arc(ox, oy, radius, angle - halfSpread, angle + halfSpread);
          ctx.stroke();
        }
        ctx.restore();
      }

      function render() {
        const { ctx } = surface;
        const { width, height } = surface.getSize();

        ctx.fillStyle = COLORS.bgMain;
        ctx.fillRect(0, 0, width, height);

        // Asteroids: hollow jagged polygons outlined in blue shades
        for (let i = 0; i < state.asteroids.length; i++) {
          const a = state.asteroids[i];
          const tier = ASTEROID_TIERS[a.size];
          const cx = a.x * width;
          const cy = a.y * height;
          const baseR = a.radius * height;
          const pts = a.offsets.map((o) => [
            cx + Math.cos(o.a + a.angle) * baseR * o.r,
            cy + Math.sin(o.a + a.angle) * baseR * o.r
          ]);

          const strokeColor = a.hitFlash > 0
            ? COLORS.white
            : a.pushedGlow > 0
              ? COLORS.playerLime
              : tier.color;
          drawPolygon(ctx, pts, null, strokeColor, tier.lineWidth);

          // Show crack line if damaged from asteroid-to-asteroid collision
          if (a.hp < a.maxHp * 0.92 && a.size >= 2) {
            ctx.save();
            ctx.strokeStyle = strokeColor;
            ctx.lineWidth = 1.4;
            ctx.globalAlpha = 0.72;
            const [vx, vy] = pts[0];
            const [vx2, vy2] = pts[Math.floor(pts.length / 2)];
            ctx.beginPath();
            ctx.moveTo(vx, vy);
            ctx.lineTo(cx + (vx2 - cx) * 0.25, cy + (vy2 - cy) * 0.25);
            ctx.stroke();
            ctx.restore();
          }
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
          drawPolygon(
            ctx,
            [[cx, cy - r], [cx + r, cy], [cx, cy + r], [cx - r, cy]],
            s.color,
            null,
            0
          );
          ctx.restore();
        }

        // Yellow/lime player ship dart polygon (#EEFF41) + Repulsor beam arcs
        const ship = state.ship;
        const sx = ship.x * width;
        const sy = ship.y * height;

        renderRepulsorBeam(ctx, sx, sy, ship.angle, height);

        const blinkOff = ship.invulnTimer > 0 && Math.floor(ship.invulnTimer * 16) % 2 === 0;
        if (!blinkOff) {
          const len = height * 0.038;
          const cos = Math.cos(ship.angle);
          const sin = Math.sin(ship.angle);
          const toWorld = (lx, ly) => [sx + lx * cos - ly * sin, sy + lx * sin + ly * cos];

          if (keys.ArrowUp || codeDown.KeyW) {
            const flameLen = len * (0.65 + 0.35 * Math.sin(ship.thrustPhase));
            const flamePts = [
              toWorld(-len * 0.45, -len * 0.25),
              toWorld(-len * 0.45 - flameLen, 0),
              toWorld(-len * 0.45, len * 0.25)
            ];
            drawPolygon(ctx, flamePts, COLORS.cream, COLORS.playerLime, 1);
          }

          const shipPts = [
            toWorld(len, 0),
            toWorld(-len * 0.85, -len * 0.62),
            toWorld(-len * 0.42, 0),
            toWorld(-len * 0.85, len * 0.62)
          ];
          drawPolygon(ctx, shipPts, COLORS.playerLime, COLORS.strokeDark, 1);
        }
      }

      return {
        update,
        getProgress() {
          const remaining = getRemainingWorkUnits(state.asteroids);
          const total = Math.max(1, state.initialWorkUnits || 1);
          return {
            progress: state.asteroids.length === 0 ? 1 : Math.max(0, Math.min(1, (total - remaining) / total)),
            completed: state.asteroids.length === 0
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
