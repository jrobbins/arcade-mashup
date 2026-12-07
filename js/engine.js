(() => {
  'use strict';

  const COLORS = {
    bgMain: '#134F5C',
    bgSidebar: '#0C343D',
    accentTeal: '#0097A7',
    white: '#FFFFFF',
    lightGrey: '#EEEEEE',
    cream: '#FFF2CC',
    playerYellow: '#FFFF00',
    playerLime: '#EEFF41',
    strokeDark: '#595959',
    blue1: '#4285F4',
    blue2: '#6D9EEB',
    blue3: '#A4C2F4',
    blue4: '#C9DAF8',
    blueDark: '#1155CC',
    redBase: '#CC0000',
    goldCity: '#FFE599',
    wallGreen: '#6AA84F',
    ghostRed: '#E06666',
    ghostOrange: '#E69138',
    ghostPurple: '#A64D79',
    cubeSide: '#76A5AF',
    cubeSideDark: '#63909A',
    trackRed: '#DD7E6B',
    tempestWeb: '#93C47D',
    tempestBlue: '#3C78D8',
    brightRed: '#FF0000',
    joustGreen: '#38761D',
    joustPad: '#B6D7A8',
    joustBrown: '#B45F06',
    roadGrey: '#595959',
    humanPink: '#F4CCCC',
    frogNavy: '#073763',
    frogGreen: '#00FF00',
    frogBlue: '#4A86E8',
    bldgBlue: '#9FC5E8',
    bldgMauve: '#D5A6BD',
    bldgPink: '#F4CCCC',
    personOrange: '#F6B26B',
    qixSage: '#D9EAD3',
    qixGold: '#F1C232',
    qixOchre: '#BF9000',
    blueRows: ['#4285F4', '#6D9EEB', '#A4C2F4', '#C9DAF8']
  };

  const DEFAULT_SLIDE_DURATION_SEC = 15;
  const DEFAULT_TRANSITION_DURATION_SEC = 0.5;

  // =========================================================================
  // Shared Input Manager (Arrow keys, Spacebar, P for Pause)
  // =========================================================================
  const keys = {
    ArrowUp: false,
    ArrowDown: false,
    ArrowLeft: false,
    ArrowRight: false,
    Space: false
  };

  const justPressed = {
    ArrowUp: false,
    ArrowDown: false,
    ArrowLeft: false,
    ArrowRight: false,
    Space: false
  };

  // Track arbitrary physical key codes (for Robotron QWEADZXC/S, YUIHJKM,, Numpad, ASWD)
  const codeDown = Object.create(null);
  const codeJustPressed = Object.create(null);

  let paused = false;
  let onPauseChange = null;
  let onAdvanceShortcut = null;

  function clearJustPressed() {
    for (const k of Object.keys(justPressed)) {
      justPressed[k] = false;
    }
    for (const c of Object.keys(codeJustPressed)) {
      codeJustPressed[c] = false;
    }
  }

  function clearAllKeys() {
    for (const k of Object.keys(keys)) {
      keys[k] = false;
      justPressed[k] = false;
    }
    for (const c of Object.keys(codeDown)) {
      codeDown[c] = false;
    }
    for (const c of Object.keys(codeJustPressed)) {
      codeJustPressed[c] = false;
    }
  }

  function getRobotronMoveVector() {
    let dx = 0;
    let dy = 0;
    // Arrow keys
    if (keys.ArrowLeft) dx -= 1;
    if (keys.ArrowRight) dx += 1;
    if (keys.ArrowUp) dy -= 1;
    if (keys.ArrowDown) dy += 1;
    // Numeric keypad (8 directions)
    if (codeDown.Numpad7) { dx -= 1; dy -= 1; }
    if (codeDown.Numpad8) { dy -= 1; }
    if (codeDown.Numpad9) { dx += 1; dy -= 1; }
    if (codeDown.Numpad4) { dx -= 1; }
    if (codeDown.Numpad6) { dx += 1; }
    if (codeDown.Numpad1) { dx -= 1; dy += 1; }
    if (codeDown.Numpad2) { dy += 1; }
    if (codeDown.Numpad3) { dx += 1; dy += 1; }
    // Y, U, I, H, K, J, M, ',' cluster
    if (codeDown.KeyY) { dx -= 1; dy -= 1; }
    if (codeDown.KeyU) { dy -= 1; }
    if (codeDown.KeyI) { dx += 1; dy -= 1; }
    if (codeDown.KeyH) { dx -= 1; }
    if (codeDown.KeyK) { dx += 1; }
    if (codeDown.KeyJ || codeDown.KeyM) { dy += 1; }
    if (codeDown.Comma) { dx += 1; dy += 1; }
    const len = Math.hypot(dx, dy);
    return len > 0 ? { dx: dx / len, dy: dy / len } : { dx: 0, dy: 0 };
  }

  function getRobotronFireVector() {
    let dx = 0;
    let dy = 0;
    // 8-way Q, W, E, A, D, Z, X, C + S to fire down (also supports WASD diagonal chords)
    if (codeDown.KeyQ) { dx -= 1; dy -= 1; }
    if (codeDown.KeyW) { dy -= 1; }
    if (codeDown.KeyE) { dx += 1; dy -= 1; }
    if (codeDown.KeyA) { dx -= 1; }
    if (codeDown.KeyD) { dx += 1; }
    if (codeDown.KeyZ) { dx -= 1; dy += 1; }
    if (codeDown.KeyX || codeDown.KeyS) { dy += 1; }
    if (codeDown.KeyC) { dx += 1; dy += 1; }
    const len = Math.hypot(dx, dy);
    return len > 0 ? { dx: dx / len, dy: dy / len } : { dx: 0, dy: 0 };
  }

  function togglePause() {
    paused = !paused;
    if (paused) {
      clearAllKeys();
    }
    const overlay = document.getElementById('pause-overlay');
    if (overlay) {
      overlay.classList.toggle('visible', paused);
    }
    if (typeof onPauseChange === 'function') {
      onPauseChange(paused);
    }
  }

  window.addEventListener('keydown', (e) => {
    if (e.code === 'KeyN' || e.key === 'n' || e.key === 'N') {
      e.preventDefault();
      if (!e.repeat && typeof onAdvanceShortcut === 'function') {
        if (paused) {
          togglePause();
        }
        onAdvanceShortcut();
      }
      return;
    }

    if (e.code === 'KeyP' || e.key === 'p' || e.key === 'P') {
      e.preventDefault();
      if (!e.repeat) {
        togglePause();
      }
      return;
    }

    if (!paused && e.code) {
      if (!codeDown[e.code]) {
        codeJustPressed[e.code] = true;
      }
      codeDown[e.code] = true;
      sound.unlock();
    }

    const keyName = e.code === 'Space' ? 'Space' : e.key;
    if (keyName in keys) {
      e.preventDefault();
      if (!paused) {
        if (!keys[keyName]) {
          justPressed[keyName] = true;
        }
        keys[keyName] = true;
        sound.unlock();
      }
    }
  }, { passive: false });

  window.addEventListener('keyup', (e) => {
    if (e.code) {
      codeDown[e.code] = false;
    }
    const keyName = e.code === 'Space' ? 'Space' : e.key;
    if (keyName in keys) {
      e.preventDefault();
      keys[keyName] = false;
    }
  }, { passive: false });

  window.addEventListener('blur', () => {
    clearAllKeys();
  });

  // =========================================================================
  // Minimal Web Audio Synthesizer (zero external assets)
  // =========================================================================
  const sound = (() => {
    let ctx = null;

    function unlock() {
      try {
        if (!ctx) {
          const AudioCtx = window.AudioContext || window.webkitAudioContext;
          if (AudioCtx) ctx = new AudioCtx();
        }
        if (ctx && ctx.state === 'suspended') {
          ctx.resume().catch(() => {});
        }
      } catch (_) {
        // Audio unavailable
      }
    }

    function beep(freq, durationSec = 0.06, type = 'square', gainPeak = 0.045) {
      try {
        if (!ctx || ctx.state !== 'running') return;
        const now = ctx.currentTime;
        const osc = ctx.createOscillator();
        const gain = ctx.createGain();
        osc.type = type;
        osc.frequency.setValueAtTime(freq, now);
        gain.gain.setValueAtTime(gainPeak, now);
        gain.gain.exponentialRampToValueAtTime(0.0001, now + durationSec);
        osc.connect(gain);
        gain.connect(ctx.destination);
        osc.start(now);
        osc.stop(now + durationSec + 0.01);
      } catch (_) {
        // Ignore audio errors
      }
    }

    return { unlock, beep };
  })();

  // =========================================================================
  // Shared DOM & HiDPI Canvas Helpers
  // =========================================================================
  function createSlideShell(titleText) {
    const slideEl = document.createElement('section');
    slideEl.className = 'slide';

    const sidebar = document.createElement('aside');
    sidebar.className = 'slide-sidebar';

    const track = document.createElement('div');
    track.className = 'countdown-track';

    const bar = document.createElement('div');
    bar.className = 'countdown-bar';
    track.appendChild(bar);

    const titleEl = document.createElement('div');
    titleEl.className = titleText.length > 18 ? 'slide-title compact' : 'slide-title';
    titleEl.textContent = titleText;

    sidebar.appendChild(track);
    sidebar.appendChild(titleEl);

    const mainEl = document.createElement('main');
    mainEl.className = 'slide-main';

    slideEl.appendChild(sidebar);
    slideEl.appendChild(mainEl);

    return { slideEl, mainEl, countdownBar: bar };
  }

  function createHiDPICanvas(parent) {
    const canvas = document.createElement('canvas');
    canvas.className = 'game-canvas';
    parent.appendChild(canvas);
    const ctx = canvas.getContext('2d');

    let width = 1;
    let height = 1;

    function resize() {
      const rect = parent.getBoundingClientRect();
      width = Math.max(1, rect.width);
      height = Math.max(1, rect.height);
      const dpr = window.devicePixelRatio || 1;
      canvas.width = Math.round(width * dpr);
      canvas.height = Math.round(height * dpr);
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    }

    resize();
    const onResize = () => resize();
    window.addEventListener('resize', onResize);

    return {
      canvas,
      ctx,
      getSize: () => ({ width, height }),
      resize,
      destroy: () => window.removeEventListener('resize', onResize)
    };
  }

  function drawPolygon(ctx, points, fillStyle, strokeStyle = COLORS.strokeDark, lineWidth = 1) {
    if (!points.length) return;
    ctx.beginPath();
    ctx.moveTo(points[0][0], points[0][1]);
    for (let i = 1; i < points.length; i++) {
      ctx.lineTo(points[i][0], points[i][1]);
    }
    ctx.closePath();
    if (fillStyle) {
      ctx.fillStyle = fillStyle;
      ctx.fill();
    }
    if (strokeStyle && lineWidth > 0) {
      ctx.strokeStyle = strokeStyle;
      ctx.lineWidth = lineWidth;
      ctx.stroke();
    }
  }

  // =========================================================================
  // Slide Deck Engine
  // =========================================================================
  function startDeck(slideDefs) {
    const viewport = document.getElementById('deck-viewport');
    let currentIndex = 0;
    let activeEntry = null;
    let incomingEntry = null;
    let elapsedInSlide = 0;
    let transitioning = false;
    let transitionElapsed = 0;
    let transitionDuration = DEFAULT_TRANSITION_DURATION_SEC;
    let lastTimestamp = null;

    function mountSlideAtIndex(index) {
      const def = slideDefs[index];
      const { slideEl, mainEl, countdownBar } = createSlideShell(def.title);
      viewport.appendChild(slideEl);
      const instance = def.mount(mainEl);
      instance.render();
      return { def, slideEl, mainEl, countdownBar, instance };
    }

    function nextSlideIndex(fromIndex) {
      const next = fromIndex + 1;
      if (next >= slideDefs.length) {
        return slideDefs.length > 1 ? 1 : 0;
      }
      return next;
    }

    function easeInOutCubic(t) {
      return t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2;
    }

    function startTransition() {
      const nextIdx = nextSlideIndex(currentIndex);
      transitioning = true;
      transitionElapsed = 0;
      transitionDuration = activeEntry.def.transitionDuration || DEFAULT_TRANSITION_DURATION_SEC;

      incomingEntry = mountSlideAtIndex(nextIdx);
      incomingEntry.slideEl.style.transform = 'translateX(100%)';
      incomingEntry.countdownBar.style.height = '100%';
      currentIndex = nextIdx;
    }

    function finishTransition() {
      if (activeEntry) {
        activeEntry.instance.unmount();
        activeEntry.slideEl.remove();
      }
      activeEntry = incomingEntry;
      activeEntry.slideEl.style.transform = 'translateX(0%)';
      incomingEntry = null;
      transitioning = false;
      elapsedInSlide = 0;
    }

    onPauseChange = (isPaused) => {
      if (!isPaused) {
        lastTimestamp = null;
      }
    };

    onAdvanceShortcut = () => {
      if (!transitioning && activeEntry) {
        startTransition();
      }
    };

    function tick(timestamp) {
      if (paused) {
        lastTimestamp = timestamp;
        clearJustPressed();
        requestAnimationFrame(tick);
        return;
      }

      if (lastTimestamp === null) {
        lastTimestamp = timestamp;
      }
      const dt = Math.min(0.05, Math.max(0, (timestamp - lastTimestamp) / 1000));
      lastTimestamp = timestamp;

      if (transitioning) {
        transitionElapsed += dt;
        const progress = Math.min(1, transitionElapsed / transitionDuration);
        const eased = easeInOutCubic(progress);

        if (activeEntry) {
          activeEntry.slideEl.style.transform = `translateX(${(-eased * 100).toFixed(3)}%)`;
        }
        if (incomingEntry) {
          incomingEntry.slideEl.style.transform = `translateX(${((1 - eased) * 100).toFixed(3)}%)`;
          incomingEntry.instance.render();
        }

        if (progress >= 1) {
          finishTransition();
        }
      } else if (activeEntry) {
        const duration = activeEntry.def.duration || DEFAULT_SLIDE_DURATION_SEC;
        elapsedInSlide += dt;
        const remainingFrac = Math.max(0, 1 - elapsedInSlide / duration);

        // Shrink countdown bar from top to bottom over the slide's duration
        activeEntry.countdownBar.style.height = `${(remainingFrac * 100).toFixed(3)}%`;

        activeEntry.instance.update(dt);
        activeEntry.instance.render();

        if (elapsedInSlide >= duration) {
          startTransition();
        }
      }

      clearJustPressed();
      requestAnimationFrame(tick);
    }

    activeEntry = mountSlideAtIndex(0);
    requestAnimationFrame(tick);
  }

  window.ArcadeMashup = {
    COLORS,
    DEFAULT_SLIDE_DURATION_SEC,
    DEFAULT_TRANSITION_DURATION_SEC,
    keys,
    justPressed,
    codeDown,
    codeJustPressed,
    getRobotronMoveVector,
    getRobotronFireVector,
    isPaused: () => paused,
    sound,
    createHiDPICanvas,
    drawPolygon,
    startDeck,
    slides: {}
  };
})();
