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

  // Single wide bottom platform matching Slide 22
  const PLATFORM = {
    x: 0.095,
    y: 0.855,
    w: 0.805,
    h: 0.050,
    padX: 0.408,
    padW: 0.165
  };

  const ASTEROID_TIERS = {
    3: { radius: 0.115, color: COLORS.blue1, speed: 0.075, lineWidth: 2.5 },
    2: { radius: 0.058, color: COLORS.blue2, speed: 0.115, lineWidth: 2.2 },
    1: { radius: 0.030, color: COLORS.blue4, speed: 0.16, lineWidth: 2.0 }
  };

  function generateOffsets(n) {
    const offsets = [];
    for (let i = 0; i < n; i++) {
      offsets.push({
        a: (Math.PI * 2 * i) / n + (Math.random() - 0.5) * 0.28,
        r: 0.68 + Math.random() * 0.42
      });
    }
    return offsets;
  }

  function makeAsteroid(x, y, size, vx, vy) {
    const tier = ASTEROID_TIERS[size];
    const angle = Math.random() * Math.PI * 2;
    const spd = tier.speed * (0.75 + Math.random() * 0.5);
    return {
      x, y,
      vx: vx !== undefined ? vx : Math.cos(angle) * spd,
      vy: vy !== undefined ? vy : Math.sin(angle) * spd,
      size,
      radius: tier.radius,
      angle: Math.random() * Math.PI * 2,
      spin: (Math.random() - 0.5) * 1.3,
      offsets: generateOffsets(size === 3 ? 10 : size === 2 ? 8 : 7)
    };
  }

  function createInitialState() {
    return {
      player: {
        x: 0.47,
        y: 0.77,
        vx: 0,
        vy: 0,
        facing: 1,
        grounded: true,
        wingFlap: 0,
        legPhase: 0,
        invulnTimer: 1.0
      },
      asteroids: [
        makeAsteroid(0.22, 0.30, 3, 0.04, 0.02),
        makeAsteroid(0.75, 0.28, 3, -0.045, 0.025),
        makeAsteroid(0.68, 0.52, 2, -0.055, -0.03),
        makeAsteroid(0.77, 0.61, 2, 0.05, -0.035),
        makeAsteroid(0.66, 0.70, 1, -0.065, -0.04),
        makeAsteroid(0.83, 0.72, 1, 0.06, -0.035)
      ],
      sparks: []
    };
  }

  function spawnWave() {
    return [
      makeAsteroid(0.20, 0.25, 3),
      makeAsteroid(0.80, 0.25, 3),
      makeAsteroid(0.50, 0.22, 3)
    ];
  }

  function drawRider(ctx, cx, cy, size, facing, wingLift, legPhase, grounded) {
    const f = facing;
    const rx = size * 0.56;
    const ry = size * 0.44;

    const stride = grounded ? Math.sin(legPhase) * size * 0.16 : 0;
    const legLen = grounded ? size * 0.45 : size * 0.28;
    ctx.save();
    ctx.strokeStyle = COLORS.goldCity;
    ctx.lineWidth = Math.max(3, size * 0.11);
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(cx - rx * 0.28, cy + ry * 0.7);
    ctx.lineTo(cx - rx * 0.28 - stride, cy + ry * 0.7 + legLen);
    ctx.moveTo(cx + rx * 0.28, cy + ry * 0.7);
    ctx.lineTo(cx + rx * 0.28 + stride, cy + ry * 0.7 + legLen);
    ctx.stroke();
    ctx.restore();

    const wingY = cy - ry * (0.25 + wingLift * 0.65);
    drawPolygon(
      ctx,
      [
        [cx - f * rx * 0.35, cy + ry * 0.15],
        [cx - f * rx * 1.45, cy + ry * 0.15],
        [cx - f * rx * 1.45, wingY - ry * 0.9]
      ],
      COLORS.goldCity,
      null,
      0
    );

    ctx.beginPath();
    ctx.ellipse(cx, cy + ry * 0.08, rx, ry, 0, 0, Math.PI * 2);
    ctx.fillStyle = COLORS.goldCity;
    ctx.fill();

    ctx.beginPath();
    ctx.ellipse(cx + f * rx * 0.08, cy - ry * 0.95, rx * 0.48, ry * 0.95, 0, 0, Math.PI * 2);
    ctx.fillStyle = COLORS.playerLime;
    ctx.fill();

    ctx.beginPath();
    ctx.arc(cx + f * rx * 0.08, cy - ry * 1.85, rx * 0.46, 0, Math.PI * 2);
    ctx.fillStyle = COLORS.playerLime;
    ctx.fill();

    const lanceY = cy - ry * 1.15;
    const lanceLen = size * 0.85;
    const lanceH = Math.max(4, size * 0.14);
    drawPolygon(
      ctx,
      [
        [cx + f * rx * 0.1, lanceY - lanceH / 2],
        [cx + f * (rx * 0.1 + lanceLen), lanceY - lanceH / 2],
        [cx + f * (rx * 0.1 + lanceLen), lanceY + lanceH / 2],
        [cx + f * rx * 0.1, lanceY + lanceH / 2]
      ],
      COLORS.white,
      null,
      0
    );
  }

  window.ArcadeMashup.slides.joustAsteroids = {
    id: 'joust-asteroids',
    title: 'Joust & Asteroids',
    duration: DEFAULT_SLIDE_DURATION_SEC,
    transition: 'slide-from-right',
    transitionDuration: DEFAULT_TRANSITION_DURATION_SEC,
    stateVarName: 'joustAsteroidsState',

    mount(mainEl) {
      if (!window.joustAsteroidsState) {
        window.joustAsteroidsState = createInitialState();
      }
      const state = window.joustAsteroidsState;
      const surface = createHiDPICanvas(mainEl);

      function spawnSparks(x, y, color, count = 7) {
        for (let i = 0; i < count; i++) {
          const a = (Math.PI * 2 * i) / count + Math.random() * 0.4;
          const spd = 0.09 + Math.random() * 0.14;
          state.sparks.push({
            x, y,
            vx: Math.cos(a) * spd,
            vy: Math.sin(a) * spd,
            life: 0.36,
            maxLife: 0.36,
            size: 0.012,
            color
          });
        }
      }

      function respawnPlayer() {
        const p = state.player;
        spawnSparks(p.x, p.y, COLORS.playerLime, 10);
        p.x = 0.49;
        p.y = PLATFORM.y - 0.08;
        p.vx = 0;
        p.vy = 0;
        p.invulnTimer = 1.5;
        sound.beep(150, 0.2, 'sawtooth', 0.05);
      }

      function update(dt) {
        const { width, height } = surface.getSize();
        const aspect = width / height;
        const p = state.player;

        p.invulnTimer = Math.max(0, p.invulnTimer - dt);
        p.wingFlap = Math.max(0, p.wingFlap - dt * 5.5);

        // Horizontal movement & glide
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

        // Flap wings on Spacebar or ArrowUp
        if (justPressed.Space || justPressed.ArrowUp || codeJustPressed.KeyW) {
          p.vy = Math.max(-0.56, p.vy - 0.38);
          if (p.vy > -0.28) p.vy = -0.34;
          p.wingFlap = 1;
          sound.beep(420, 0.045, 'triangle', 0.04);
        }

        // Gravity & platform landing
        const prevY = p.y;
        p.vy = Math.min(0.68, p.vy + 0.92 * dt);
        p.x += p.vx * dt;
        p.y += p.vy * dt;
        if (p.x < 0) p.x += 1;
        if (p.x >= 1) p.x -= 1;

        if (p.y - 0.06 < 0.02) {
          p.y = 0.08;
          p.vy = Math.abs(p.vy) * 0.45;
        }

        p.grounded = false;
        const footOff = 0.052;
        if (p.x + 0.025 > PLATFORM.x && p.x - 0.025 < PLATFORM.x + PLATFORM.w) {
          if (p.vy >= 0 && prevY + footOff <= PLATFORM.y + 0.02 && p.y + footOff >= PLATFORM.y) {
            p.y = PLATFORM.y - footOff;
            p.vy = 0;
            p.grounded = true;
          }
        }
        if (p.y > 1.02) {
          respawnPlayer();
        }
        if (p.grounded && Math.abs(p.vx) > 0.02) {
          p.legPhase += Math.abs(p.vx) * dt * 32;
        }

        // Update asteroids (wrap horizontally, stay above platform)
        for (let i = 0; i < state.asteroids.length; i++) {
          const a = state.asteroids[i];
          a.x += (a.vx / aspect) * dt;
          a.y += a.vy * dt;
          a.angle += a.spin * dt;
          if (a.x < 0) a.x += 1;
          if (a.x >= 1) a.x -= 1;
          if (a.y - a.radius < 0.03) {
            a.y = 0.03 + a.radius;
            a.vy = Math.abs(a.vy);
          } else if (a.y + a.radius > PLATFORM.y - 0.04) {
            a.y = PLATFORM.y - 0.04 - a.radius;
            a.vy = -Math.abs(a.vy);
          }
        }

        // Player vs Asteroid: hitting from the TOP EDGE breaks asteroid into smaller asteroids!
        for (let ai = state.asteroids.length - 1; ai >= 0; ai--) {
          const a = state.asteroids[ai];
          const dx = (p.x - a.x) * aspect;
          const dy = p.y - a.y;
          const hitDist = a.radius + 0.042;
          if (dx * dx + dy * dy <= hitDist * hitDist) {
            const hitFromTop = p.y < a.y - a.radius * 0.12 || (p.vy > 0 && p.y < a.y + a.radius * 0.15);
            if (hitFromTop) {
              const tier = ASTEROID_TIERS[a.size];
              spawnSparks(a.x, a.y, tier.color, 6 + a.size * 2);
              state.asteroids.splice(ai, 1);
              p.vy = -0.32;
              p.wingFlap = 1;
              if (a.size > 1) {
                const nextSize = a.size - 1;
                const nextSpd = ASTEROID_TIERS[nextSize].speed;
                for (const dir of [-1, 1]) {
                  state.asteroids.push(
                    makeAsteroid(a.x + dir * 0.03, a.y, nextSize, dir * nextSpd * 0.85, nextSpd * 0.5)
                  );
                }
              }
              sound.beep(660, 0.085, 'square', 0.05);
              break;
            } else if (p.invulnTimer <= 0) {
              respawnPlayer();
              break;
            }
          }
        }

        if (state.asteroids.length === 0) {
          state.asteroids = spawnWave();
          sound.beep(580, 0.14, 'triangle', 0.05);
        }

        for (let i = state.sparks.length - 1; i >= 0; i--) {
          const s = state.sparks[i];
          s.life -= dt;
          if (s.life <= 0) state.sparks.splice(i, 1);
          else { s.x += (s.vx / aspect) * dt; s.y += s.vy * dt; }
        }
      }

      function render() {
        const { ctx } = surface;
        const { width, height } = surface.getSize();

        ctx.fillStyle = COLORS.bgMain;
        ctx.fillRect(0, 0, width, height);

        // Single bottom green trapezoid platform + pedestal + spawn pad (matching Slide 22)
        const x = PLATFORM.x * width;
        const y = PLATFORM.y * height;
        const w = PLATFORM.w * width;
        const h = PLATFORM.h * height;
        const bevel = h * 0.32;

        const px = width * 0.338;
        const pw = width * 0.312;
        const ph = height * 0.132;
        drawPolygon(
          ctx,
          [[px + pw * 0.08, y], [px + pw * 0.92, y], [px + pw, y + ph], [px, y + ph]],
          COLORS.joustGreen,
          null,
          0
        );
        drawPolygon(
          ctx,
          [[x, y], [x + w, y], [x + w - bevel, y + h], [x + bevel, y + h]],
          COLORS.joustGreen,
          null,
          0
        );
        const padX = PLATFORM.padX * width;
        const padW = PLATFORM.padW * width;
        const padH = h * 0.56;
        const pb = padH * 0.25;
        drawPolygon(
          ctx,
          [[padX + pb, y], [padX + padW - pb, y], [padX + padW, y + padH], [padX, y + padH]],
          COLORS.joustPad,
          null,
          0
        );

        // Outlined hollow polygon asteroids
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
          drawPolygon(ctx, pts, null, tier.color, tier.lineWidth);
        }

        // Sparks
        for (let i = 0; i < state.sparks.length; i++) {
          const s = state.sparks[i];
          const alpha = Math.max(0, s.life / s.maxLife);
          const r = s.size * height * alpha;
          ctx.save();
          ctx.globalAlpha = alpha;
          drawPolygon(
            ctx,
            [
              [s.x * width, s.y * height - r],
              [s.x * width + r, s.y * height],
              [s.x * width, s.y * height + r],
              [s.x * width - r, s.y * height]
            ],
            s.color,
            null,
            0
          );
          ctx.restore();
        }

        // Player ostrich knight
        const p = state.player;
        const blinkOff = p.invulnTimer > 0 && Math.floor(p.invulnTimer * 16) % 2 === 0;
        if (!blinkOff) {
          drawRider(ctx, p.x * width, p.y * height, height * 0.072, p.facing, p.wingFlap, p.legPhase, p.grounded);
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
