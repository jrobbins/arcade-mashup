(() => {
  'use strict';

  const {
    COLORS,
    DEFAULT_SLIDE_DURATION_SEC,
    DEFAULT_TRANSITION_DURATION_SEC,
    sound,
    createHiDPICanvas,
    drawPolygon
  } = window.ArcadeMashup;

  const ASTEROID_TIERS = {
    3: { radius: 0.115, color: COLORS.blue1, speed: 0.085, lineWidth: 2.5 },
    2: { radius: 0.058, color: COLORS.blue2, speed: 0.125, lineWidth: 2.2 },
    1: { radius: 0.030, color: COLORS.blue4, speed: 0.165, lineWidth: 2.0 }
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
      spin: (Math.random() - 0.5) * 1.4,
      offsets: generateOffsets(size === 3 ? 10 : size === 2 ? 8 : 7)
    };
  }

  function createInitialState() {
    return {
      occupied: [false, false, false, false, false],
      frog: {
        x: 0.478,
        y: 0.926,
        fromX: 0.478,
        fromY: 0.926,
        toX: 0.478,
        toY: 0.926,
        hopT: 1,
        angle: 0
      },
      asteroids: [
        // Opening composition matching Slide 24
        makeAsteroid(0.82, 0.45, 3, -0.055, 0.03),
        makeAsteroid(0.70, 0.38, 2, -0.075, -0.04),
        makeAsteroid(0.67, 0.55, 2, 0.065, 0.045),
        makeAsteroid(0.58, 0.40, 1, -0.09, 0.05),
        makeAsteroid(0.63, 0.42, 1, 0.08, -0.055),
        makeAsteroid(0.58, 0.53, 1, -0.085, -0.045),
        makeAsteroid(0.61, 0.66, 1, 0.09, 0.04)
      ],
      bursts: [],
      winFlashTimer: 0
    };
  }

  window.ArcadeMashup.slides.froggerAsteroids = {
    id: 'frogger-asteroids',
    title: 'Frogger & Asteroids',
    duration: DEFAULT_SLIDE_DURATION_SEC,
    transition: 'slide-from-right',
    transitionDuration: DEFAULT_TRANSITION_DURATION_SEC,
    stateVarName: 'froggerAsteroidsState',

    mount(mainEl) {
      if (!window.froggerAsteroidsState) {
        window.froggerAsteroidsState = createInitialState();
      }
      const state = window.froggerAsteroidsState;
      const surface = createHiDPICanvas(mainEl);
      const { LILY_BAYS, LILY_W, TOP_BAR, BOT_BAR, drawFrog, drawTopLilyBar, drawBottomBank, readFrogHopInput } =
        window.ArcadeMashup.froggerShared;

      function spawnBurst(x, y, color, count = 8) {
        for (let i = 0; i < count; i++) {
          const a = (Math.PI * 2 * i) / count + Math.random() * 0.3;
          const spd = 0.08 + Math.random() * 0.12;
          state.bursts.push({
            x, y,
            vx: Math.cos(a) * spd,
            vy: Math.sin(a) * spd,
            life: 0.35,
            maxLife: 0.35,
            color
          });
        }
      }

      function resetFrog(withBurst = false) {
        const f = state.frog;
        if (withBurst) {
          spawnBurst(f.x, f.y, COLORS.playerLime, 9);
          sound.beep(150, 0.18, 'sawtooth', 0.05);
        }
        f.x = 0.478; f.y = 0.926;
        f.fromX = 0.478; f.fromY = 0.926;
        f.toX = 0.478; f.toY = 0.926;
        f.hopT = 1;
        f.angle = 0;
      }

      function update(dt) {
        const { width, height } = surface.getSize();
        const aspect = width / height;

        if (state.winFlashTimer > 0) {
          state.winFlashTimer -= dt;
          if (state.winFlashTimer <= 0) {
            state.occupied = [false, false, false, false, false];
          }
          return;
        }

        // Asteroids drift & bounce cleanly inside the open zone between the top & bottom banks
        const minY = TOP_BAR.y + TOP_BAR.h + 0.015;
        const maxY = BOT_BAR.y - 0.015;
        for (let i = 0; i < state.asteroids.length; i++) {
          const a = state.asteroids[i];
          a.x += (a.vx / aspect) * dt;
          a.y += a.vy * dt;
          a.angle += a.spin * dt;
          if (a.x < 0) a.x += 1;
          if (a.x >= 1) a.x -= 1;
          if (a.y - a.radius < minY) {
            a.y = minY + a.radius;
            a.vy = Math.abs(a.vy);
          } else if (a.y + a.radius > maxY) {
            a.y = maxY - a.radius;
            a.vy = -Math.abs(a.vy);
          }
        }

        // Frog hopping (no weapons!)
        const f = state.frog;
        if (f.hopT < 1) {
          f.hopT = Math.min(1, f.hopT + dt / 0.14);
          f.x = f.fromX + (f.toX - f.fromX) * f.hopT;
          f.y = f.fromY + (f.toY - f.fromY) * f.hopT;

          if (f.hopT >= 1 && f.y <= TOP_BAR.y + TOP_BAR.h) {
            let landedBay = -1;
            for (let i = 0; i < LILY_BAYS.length; i++) {
              if (!state.occupied[i] && Math.abs(f.x - LILY_BAYS[i]) < LILY_W * 0.68) {
                landedBay = i;
                break;
              }
            }
            if (landedBay >= 0) {
              state.occupied[landedBay] = true;
              spawnBurst(LILY_BAYS[landedBay], TOP_BAR.y + TOP_BAR.h * 0.5, COLORS.playerLime, 7);
              sound.beep(760, 0.12, 'triangle', 0.055);
              if (state.occupied.every(Boolean)) {
                state.winFlashTimer = 0.65;
                sound.beep(920, 0.18, 'triangle', 0.06);
              }
              resetFrog(false);
            } else {
              resetFrog(true);
            }
          }
        } else {
          const dir = readFrogHopInput();
          if (dir) {
            let nx = f.x;
            let ny = f.y;
            const stepY = 0.109;
            const stepX = 0.078;
            if (dir === 'up') { ny = Math.max(0.053, f.y - stepY); f.angle = 0; }
            else if (dir === 'down') { ny = Math.min(0.926, f.y + stepY); f.angle = Math.PI; }
            else if (dir === 'left') { nx = Math.max(0.04, f.x - stepX); f.angle = -Math.PI / 2; }
            else if (dir === 'right') { nx = Math.min(0.96, f.x + stepX); f.angle = Math.PI / 2; }

            if (nx !== f.x || ny !== f.y) {
              f.fromX = f.x; f.fromY = f.y;
              f.toX = nx; f.toY = ny;
              f.hopT = 0;
              sound.beep(460, 0.04, 'triangle', 0.035);
            }
          }
        }

        // Check frog vs asteroid collision (safe while on bottom bank)
        if (f.y < BOT_BAR.y - 0.01 && f.y > TOP_BAR.y + TOP_BAR.h) {
          const frogR = 0.028;
          for (let i = 0; i < state.asteroids.length; i++) {
            const a = state.asteroids[i];
            const dx = (f.x - a.x) * aspect;
            const dy = f.y - a.y;
            const minDist = a.radius * 0.85 + frogR;
            if (dx * dx + dy * dy <= minDist * minDist) {
              resetFrog(true);
              break;
            }
          }
        }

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

        drawTopLilyBar(ctx, width, height, state.occupied, COLORS.playerLime);
        drawBottomBank(ctx, width, height);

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

        for (let i = 0; i < state.bursts.length; i++) {
          const b = state.bursts[i];
          const alpha = Math.max(0, b.life / b.maxLife);
          const r = height * 0.013 * alpha;
          ctx.save();
          ctx.globalAlpha = alpha;
          drawPolygon(
            ctx,
            [[b.x * width, b.y * height - r], [b.x * width + r, b.y * height], [b.x * width, b.y * height + r], [b.x * width - r, b.y * height]],
            b.color,
            null,
            0
          );
          ctx.restore();
        }

        const f = state.frog;
        const hopArc = f.hopT < 1 ? Math.sin(f.hopT * Math.PI) : 0;
        drawFrog(ctx, f.x * width, f.y * height, height * 0.088, COLORS.playerLime, f.angle, hopArc);

        if (state.winFlashTimer > 0) {
          ctx.save();
          ctx.fillStyle = `rgba(238, 255, 65, ${(state.winFlashTimer * 0.45).toFixed(3)})`;
          ctx.fillRect(0, TOP_BAR.y * height, width, TOP_BAR.h * height);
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
