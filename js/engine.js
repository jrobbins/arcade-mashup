(() => {
  'use strict';

  const COLORS = {
    bgMain: '#134F5C',
    bgSidebar: '#0C343D',
    accentTeal: '#0097A7',
    white: '#FFFFFF',
    lightGrey: '#EEEEEE',
    darkGrey: '#434343',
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
  const DEFAULT_TRANSITION_DURATION_SEC = 1.0;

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
  let anyKeyJustPressed = false;
  let textInputCapture = false;
  let typedKeys = [];
  let activeSlideId = '';
  let slideJumpDigits = '';
  let slideJumpTimestamp = 0;
  const SLIDE_JUMP_TIMEOUT_MS = 1800;
  let onPauseChange = null;
  let onAdvanceShortcut = null;
  let onJumpToSlideShortcut = null;

  function clearJustPressed() {
    anyKeyJustPressed = false;
    typedKeys.length = 0;
    for (const k of Object.keys(justPressed)) {
      justPressed[k] = false;
    }
    for (const c of Object.keys(codeJustPressed)) {
      codeJustPressed[c] = false;
    }
  }

  function clearAllKeys() {
    anyKeyJustPressed = false;
    typedKeys.length = 0;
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
    // When active slide captures direct text input (e.g. High Scores initials), let letters/dot/dash/Backspace through
    if (textInputCapture && !paused && !e.ctrlKey && !e.metaKey && !e.altKey) {
      if (e.key === 'Backspace') {
        e.preventDefault();
        typedKeys.push('Backspace');
        sound.unlock();
        return;
      }
      if (e.key && e.key.length === 1 && /^[a-zA-Z.\-]$/.test(e.key)) {
        e.preventDefault();
        typedKeys.push(e.key.toUpperCase());
        sound.unlock();
        return;
      }
    }

    // Debugging shortcut: type two digits (e.g. 2 then 5) to jump directly to that 1-based slide number
    if (!textInputCapture && !e.ctrlKey && !e.metaKey && !e.altKey && e.key && e.key.length === 1 && e.key >= '0' && e.key <= '9') {
      const isNumpad = Boolean(e.code && e.code.startsWith('Numpad'));
      const isRobotronSlide = activeSlideId === 'robotron' || activeSlideId === 'robotron-asteroids';
      if (!isNumpad || !isRobotronSlide) {
        e.preventDefault();
        if (!e.repeat) {
          const now = performance.now();
          if (now - slideJumpTimestamp > SLIDE_JUMP_TIMEOUT_MS) {
            slideJumpDigits = '';
          }
          slideJumpDigits += e.key;
          slideJumpTimestamp = now;
          if (slideJumpDigits.length >= 2) {
            const targetSlideNum = parseInt(slideJumpDigits.slice(-2), 10);
            slideJumpDigits = '';
            if (typeof onJumpToSlideShortcut === 'function') {
              if (paused) {
                togglePause();
              }
              onJumpToSlideShortcut(targetSlideNum);
            }
          }
          sound.unlock();
        }
        return;
      }
    }

    // Reset partial two-digit jump buffer if another non-modifier key is pressed
    if (e.key !== 'Shift' && e.key !== 'Control' && e.key !== 'Alt' && e.key !== 'Meta') {
      slideJumpDigits = '';
    }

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
      if (!e.repeat && e.key !== 'Shift' && e.key !== 'Control' && e.key !== 'Alt' && e.key !== 'Meta') {
        anyKeyJustPressed = true;
      }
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

    return { slideEl, mainEl, countdownBar: bar, titleEl };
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
    let customTransitionState = null;
    let elapsedInSlide = 0;
    let transitioning = false;
    let transitionElapsed = 0;
    let transitionDuration = DEFAULT_TRANSITION_DURATION_SEC;
    let lastTimestamp = null;

    function mountSlideAtIndex(index, handoff) {
      const def = slideDefs[index];
      const { slideEl, mainEl, countdownBar, titleEl } = createSlideShell(def.title);
      viewport.appendChild(slideEl);
      const instance = def.mount(mainEl, handoff);
      instance.render();
      return { def, slideEl, mainEl, countdownBar, titleEl, instance };
    }

    function syncTextCapture() {
      activeSlideId = !transitioning && activeEntry && activeEntry.def ? activeEntry.def.id : '';
      textInputCapture = Boolean(!transitioning && activeEntry && activeEntry.def && activeEntry.def.captureTypedKeys);
    }

    function jumpToSlideNumber(slideNum) {
      if (!Number.isInteger(slideNum) || slideNum < 1 || slideNum > slideDefs.length) {
        return;
      }
      let targetIdx = slideNum - 1;
      let hops = 0;
      while (slideDefs[targetIdx] && slideDefs[targetIdx].redirectToTitle && hops < 5) {
        const destTitle = slideDefs[targetIdx].redirectToTitle;
        const found = slideDefs.findIndex((d) => d && !d.redirectToTitle && d.title === destTitle);
        if (found < 0) break;
        targetIdx = found;
        hops++;
      }
      if (!slideDefs[targetIdx] || slideDefs[targetIdx].redirectToTitle) {
        return;
      }

      if (customTransitionState) {
        customTransitionState.surface.destroy();
        customTransitionState.shell.slideEl.remove();
        customTransitionState = null;
      }
      if (incomingEntry) {
        incomingEntry.instance.unmount();
        incomingEntry.slideEl.remove();
        incomingEntry = null;
      }
      if (activeEntry) {
        activeEntry.instance.unmount();
        activeEntry.slideEl.remove();
        activeEntry = null;
      }

      clearAllKeys();
      transitioning = false;
      transitionElapsed = 0;
      elapsedInSlide = 0;
      currentIndex = targetIdx;
      activeEntry = mountSlideAtIndex(targetIdx);
      activeEntry.slideEl.style.visibility = 'visible';
      activeEntry.slideEl.style.transform = 'translateX(0%)';
      activeEntry.countdownBar.style.height = '100%';
      syncTextCapture();
    }

    function resolveTargetIndex(fromIndex, overrideTitle) {
      let targetIdx;
      if (overrideTitle) {
        const found = slideDefs.findIndex((d) => d && !d.redirectToTitle && d.title === overrideTitle);
        targetIdx = found >= 0 ? found : (fromIndex + 1) % slideDefs.length;
      } else {
        targetIdx = fromIndex + 1;
        if (targetIdx >= slideDefs.length) {
          targetIdx = 0;
        }
      }
      // Follow invisible "Go to <title>" redirect slides immediately without ever showing them
      let hops = 0;
      while (slideDefs[targetIdx] && slideDefs[targetIdx].redirectToTitle && hops < 5) {
        const destTitle = slideDefs[targetIdx].redirectToTitle;
        const found = slideDefs.findIndex((d) => d && !d.redirectToTitle && d.title === destTitle);
        if (found < 0) break;
        targetIdx = found;
        hops++;
      }
      return targetIdx;
    }

    function easeInOutCubic(t) {
      return t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2;
    }

    function startTransition(overrideTargetTitle) {
      const nextIdx = resolveTargetIndex(currentIndex, overrideTargetTitle);
      const fromDef = activeEntry.def;
      const nextDef = slideDefs[nextIdx];
      const transitionKey = `${fromDef.id}->${nextDef.id}`;
      const customTrans = window.ArcadeMashup.transitions[transitionKey];

      transitioning = true;
      textInputCapture = false;
      transitionElapsed = 0;
      transitionDuration = (customTrans && customTrans.duration) || fromDef.transitionDuration || DEFAULT_TRANSITION_DURATION_SEC;

      if (customTrans && typeof customTrans.prepare === 'function') {
        const rect = activeEntry.mainEl.getBoundingClientRect();
        const size = {
          width: Math.max(1, rect.width || window.innerWidth),
          height: Math.max(1, rect.height || window.innerHeight)
        };
        const prepared = customTrans.prepare(activeEntry, nextDef, size) || {};

        // Create transition stage overlay with shared sidebar and HiDPI canvas
        const shell = createSlideShell(fromDef.title);
        shell.slideEl.style.zIndex = '10';
        shell.countdownBar.style.height = '0%';
        viewport.appendChild(shell.slideEl);
        const surface = createHiDPICanvas(shell.mainEl);

        // Mount incoming slide hidden beneath the transition stage with handoff state
        incomingEntry = mountSlideAtIndex(nextIdx, prepared.handoff);
        incomingEntry.slideEl.style.visibility = 'hidden';
        incomingEntry.countdownBar.style.height = '100%';

        // Unmount outgoing slide immediately now that its state has been captured
        activeEntry.instance.unmount();
        activeEntry.slideEl.remove();
        activeEntry = null;

        customTransitionState = {
          shell,
          surface,
          fromTitle: fromDef.title,
          toTitle: nextDef.title,
          swappedTitle: false,
          render: prepared.render
        };

        // Render initial transition frame immediately (t=0) for zero flicker
        if (typeof customTransitionState.render === 'function') {
          const s = surface.getSize();
          customTransitionState.render(surface.ctx, s.width, s.height, 0, 0, 0);
        }
        currentIndex = nextIdx;
        return;
      }

      customTransitionState = null;
      incomingEntry = mountSlideAtIndex(nextIdx);
      incomingEntry.slideEl.style.transform = 'translateX(100%)';
      incomingEntry.countdownBar.style.height = '100%';
      currentIndex = nextIdx;
    }

    function finishTransition() {
      if (customTransitionState) {
        customTransitionState.surface.destroy();
        customTransitionState.shell.slideEl.remove();
        customTransitionState = null;
      }
      if (activeEntry) {
        activeEntry.instance.unmount();
        activeEntry.slideEl.remove();
      }
      activeEntry = incomingEntry;
      activeEntry.slideEl.style.visibility = 'visible';
      activeEntry.slideEl.style.transform = 'translateX(0%)';
      activeEntry.instance.render();
      incomingEntry = null;
      transitioning = false;
      elapsedInSlide = 0;
      syncTextCapture();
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

    onJumpToSlideShortcut = (slideNum) => {
      jumpToSlideNumber(slideNum);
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

        if (customTransitionState) {
          const { shell, surface, toTitle, render } = customTransitionState;
          // Cross-fade sidebar title cleanly from old title to new title at midpoint
          if (progress < 0.5) {
            shell.titleEl.style.opacity = String(Math.max(0, 1 - progress * 2));
          } else {
            if (!customTransitionState.swappedTitle) {
              shell.titleEl.textContent = toTitle;
              shell.titleEl.className = toTitle.length > 18 ? 'slide-title compact' : 'slide-title';
              customTransitionState.swappedTitle = true;
            }
            shell.titleEl.style.opacity = String(Math.min(1, (progress - 0.5) * 2));
          }
          shell.countdownBar.style.height = `${(eased * 100).toFixed(3)}%`;

          if (typeof render === 'function') {
            const { width, height } = surface.getSize();
            render(surface.ctx, width, height, progress, eased, dt);
          }
        } else {
          if (activeEntry) {
            activeEntry.slideEl.style.transform = `translateX(${(-eased * 100).toFixed(3)}%)`;
          }
          if (incomingEntry) {
            incomingEntry.slideEl.style.transform = `translateX(${((1 - eased) * 100).toFixed(3)}%)`;
            incomingEntry.instance.render();
          }
        }

        if (progress >= 1) {
          finishTransition();
        }
      } else if (activeEntry) {
        activeEntry.instance.update(dt);

        let completed = false;
        let remainingFrac = 1;
        let overrideNextTitle = null;
        if (typeof activeEntry.instance.getProgress === 'function') {
          const status = activeEntry.instance.getProgress();
          const prog = Math.max(0, Math.min(1, status && typeof status.progress === 'number' ? status.progress : 0));
          remainingFrac = 1 - prog;
          completed = Boolean(status && status.completed);
          if (status && status.nextSlideTitle) {
            overrideNextTitle = status.nextSlideTitle;
          }
        } else {
          const duration = activeEntry.def.duration || DEFAULT_SLIDE_DURATION_SEC;
          elapsedInSlide += dt;
          remainingFrac = Math.max(0, 1 - elapsedInSlide / duration);
          completed = elapsedInSlide >= duration;
        }

        // Shrink progress bar from top to bottom as completion progress advances
        activeEntry.countdownBar.style.height = `${(remainingFrac * 100).toFixed(3)}%`;
        activeEntry.instance.render();

        if (completed) {
          startTransition(overrideNextTitle);
        }
      }

      clearJustPressed();
      requestAnimationFrame(tick);
    }

    activeEntry = mountSlideAtIndex(0);
    syncTextCapture();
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
    wasAnyKeyPressed: () => anyKeyJustPressed,
    getTypedKeys: () => typedKeys.slice(),
    getRobotronMoveVector,
    getRobotronFireVector,
    isPaused: () => paused,
    sound,
    createHiDPICanvas,
    drawPolygon,
    startDeck,
    slides: {},
    transitions: {}
  };
})();
