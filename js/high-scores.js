(() => {
  'use strict';

  const {
    COLORS,
    DEFAULT_SLIDE_DURATION_SEC,
    DEFAULT_TRANSITION_DURATION_SEC,
    justPressed,
    codeJustPressed,
    getTypedKeys,
    isPaused,
    sound,
    createHiDPICanvas,
    drawPolygon
  } = window.ArcadeMashup;

  const KEYBOARD_ROWS = [
    ['A', 'B', 'C', 'D', 'E', 'F', 'G', 'H', 'I', 'J'],
    ['K', 'L', 'M', 'N', 'O', 'P', 'Q', 'R', 'S', 'T'],
    ['U', 'V', 'W', 'X', 'Y', 'Z', '.', '-', '⬅', '✓']
  ];

  const MOCK_SCORES = [
    ['J', 'F', 'K'],
    ['A', 'S', 'D'],
    ['G', 'A', 'L'],
    ['B', 'O', 'B'],
    ['T', 'W', 'A'],
    ['H', 'M', 'R'],
    ['O', 'A', 'K']
  ];

  const MENU_OPTIONS = [
    'Main series',
    'More classics',
    'Crazy mashups'
  ];

  function createInitialHighScoresState() {
    return {
      initials: ['A', 'A', 'A'],
      cursorSlot: 0, // 0, 1, 2 (or 3 when all 3 entered)
      keyRow: 0,
      keyCol: 0,
      confirmed: false,
      menuIndex: 1, // Middle option ("More classics") selected by default
      menuSelecting: false,
      menuBlinkTimer: 0,
      pulseClock: 0
    };
  }

  function ensureState() {
    if (!window.highScoresState) {
      window.highScoresState = createInitialHighScoresState();
    }
    return window.highScoresState;
  }

  function drawBanner(ctx, width, height, text, yOffsetPx = 0) {
    ctx.save();
    const fontSize = Math.round(Math.max(20, Math.min(width * 0.036, height * 0.066)));
    ctx.font = `400 ${fontSize}px 'Roboto Mono', monospace`;
    ctx.fillStyle = COLORS.playerLime;
    ctx.textAlign = 'left';
    ctx.textBaseline = 'middle';
    ctx.fillText(text, width * 0.045, height * 0.095 + yOffsetPx);
    ctx.restore();
  }

  function getKeyboardLayout(width, height, yOffsetPx = 0) {
    return {
      startX: width * 0.415,
      startY: height * 0.375 + yOffsetPx,
      stepX: width * 0.043,
      stepY: height * 0.105,
      boxW: width * 0.042,
      boxH: height * 0.092
    };
  }

  function hitTestKeyboard(px, py, width, height) {
    const { startX, startY, stepX, stepY, boxW, boxH } = getKeyboardLayout(width, height, 0);
    for (let r = 0; r < KEYBOARD_ROWS.length; r++) {
      for (let c = 0; c < KEYBOARD_ROWS[r].length; c++) {
        const x0 = startX + c * stepX;
        const y0 = startY + r * stepY;
        if (px >= x0 && px <= x0 + boxW && py >= y0 && py <= y0 + boxH) {
          return { row: r, col: c, ch: KEYBOARD_ROWS[r][c] };
        }
      }
    }
    return null;
  }

  function drawKeyboard(ctx, width, height, keyRow, keyCol, yOffsetPx = 0) {
    // Positioned on the RIGHT half of Slide 26 (to the right of the #1..#8 High Scores list)
    const { startX, startY, stepX, stepY, boxW, boxH } = getKeyboardLayout(width, height, yOffsetPx);
    const fontSize = Math.round(Math.max(18, Math.min(width * 0.030, height * 0.060)));

    ctx.save();
    ctx.font = `400 ${fontSize}px 'Roboto Mono', monospace`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';

    for (let r = 0; r < KEYBOARD_ROWS.length; r++) {
      for (let c = 0; c < KEYBOARD_ROWS[r].length; c++) {
        const ch = KEYBOARD_ROWS[r][c];
        const cx = startX + c * stepX + boxW / 2;
        const cy = startY + r * stepY + boxH / 2;
        const isSel = r === keyRow && c === keyCol;

        if (isSel) {
          ctx.strokeStyle = COLORS.playerLime;
          ctx.lineWidth = Math.max(2.5, height * 0.0045);
          ctx.strokeRect(cx - boxW / 2, cy - boxH / 2, boxW, boxH);
        }

        ctx.fillStyle = isSel ? COLORS.playerLime : COLORS.blue4;
        ctx.fillText(ch, cx, cy + 1);
      }
    }
    ctx.restore();
  }

  // Draws the 8-row mock high scores table at normalized left anchor `baseXNorm`
  function drawScoreList(ctx, width, height, initials, baseXNorm, activeSlot = -1, pulseClock = 0) {
    const baseX = width * baseXNorm;
    const startY = height * 0.225;
    const rowStepY = height * 0.096;
    const colGap = width * 0.044;
    const fontSize = Math.round(Math.max(20, Math.min(width * 0.034, height * 0.064)));

    ctx.save();
    ctx.font = `400 ${fontSize}px 'Roboto Mono', monospace`;
    ctx.textBaseline = 'middle';

    const rows = [initials, ...MOCK_SCORES];
    for (let i = 0; i < rows.length; i++) {
      const y = startY + i * rowStepY;
      const isEntryRow = i === 0 && activeSlot >= 0;

      ctx.textAlign = 'right';
      ctx.fillStyle = isEntryRow ? COLORS.qixOchre : COLORS.blue2;
      ctx.fillText(`#${i + 1}`, baseX + width * 0.052, y);

      ctx.textAlign = 'center';
      const letters = rows[i];
      for (let j = 0; j < 3; j++) {
        const lx = baseX + width * 0.095 + j * colGap;
        if (isEntryRow) {
          const isCur = j === Math.min(2, activeSlot) && activeSlot < 3;
          const blinkBright = !isCur || Math.floor(pulseClock * 5) % 2 === 0;
          ctx.fillStyle = isCur && blinkBright ? COLORS.playerLime : COLORS.qixOchre;
        } else if (i === 0) {
          ctx.fillStyle = COLORS.blue4;
        } else {
          ctx.fillStyle = COLORS.blue2;
        }
        ctx.fillText(letters[j] || 'A', lx, y);
      }
    }
    ctx.restore();
  }

  function getMenuLayout(width, height, xOffsetPx = 0) {
    return {
      boxX: width * 0.375 + xOffsetPx,
      boxW: width * 0.48,
      boxH: height * 0.175,
      ys: [height * 0.21, height * 0.465, height * 0.72]
    };
  }

  function hitTestMenu(px, py, width, height) {
    const { boxX, boxW, boxH, ys } = getMenuLayout(width, height, 0);
    for (let i = 0; i < MENU_OPTIONS.length; i++) {
      const y = ys[i];
      if (px >= boxX && px <= boxX + boxW && py >= y && py <= y + boxH) {
        return i;
      }
    }
    return -1;
  }

  function getCanvasPoint(canvas, surface, e) {
    const rect = canvas.getBoundingClientRect();
    const { width, height } = surface.getSize();
    const rx = rect.width > 0 ? (e.clientX - rect.left) * (width / rect.width) : 0;
    const ry = rect.height > 0 ? (e.clientY - rect.top) * (height / rect.height) : 0;
    return { x: rx, y: ry, width, height };
  }

  function drawMenuChoices(ctx, width, height, selectedIndex, xOffsetPx = 0, blinkActive = false, blinkPhase = 0) {
    const { boxX, boxW, boxH, ys } = getMenuLayout(width, height, xOffsetPx);
    const pad = Math.max(10, height * 0.022);
    const fontSize = Math.round(Math.max(20, Math.min(width * 0.036, height * 0.064)));

    ctx.save();
    ctx.font = `400 ${fontSize}px 'Roboto Mono', monospace`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';

    for (let i = 0; i < MENU_OPTIONS.length; i++) {
      const x = boxX;
      const y = ys[i];
      const isSel = i === selectedIndex;
      const blinkOn = !blinkActive || Math.floor(blinkPhase * 10) % 2 === 0;

      if (isSel && blinkOn) {
        drawPolygon(
          ctx,
          [
            [x - pad, y - pad],
            [x + boxW + pad, y - pad],
            [x + boxW + pad, y + boxH + pad],
            [x - pad, y + boxH + pad]
          ],
          COLORS.playerLime,
          null,
          0
        );
      }

      const btnFill = isSel && blinkActive && !blinkOn ? COLORS.playerLime : COLORS.joustGreen;
      const btnText = isSel && blinkActive && !blinkOn ? COLORS.bgSidebar : COLORS.lightGrey;

      drawPolygon(
        ctx,
        [[x, y], [x + boxW, y], [x + boxW, y + boxH], [x, y + boxH]],
        btnFill,
        COLORS.lightGrey,
        2
      );

      ctx.fillStyle = btnText;
      ctx.fillText(MENU_OPTIONS[i], x + boxW / 2, y + boxH / 2 + 1);
    }

    ctx.restore();
  }

  // =========================================================================
  // Slide 12: High Scores — Initials Entry
  // =========================================================================
  window.ArcadeMashup.slides.highScoresEntry = {
    id: 'high-scores-entry',
    title: 'High scores',
    duration: DEFAULT_SLIDE_DURATION_SEC,
    transition: 'slide-from-right',
    transitionDuration: DEFAULT_TRANSITION_DURATION_SEC,
    stateVarName: 'highScoresState',
    captureTypedKeys: true,
    KEYBOARD_ROWS,
    MOCK_SCORES,
    MENU_OPTIONS,
    drawBanner,
    drawKeyboard,
    drawScoreList,
    drawMenuChoices,

    mount(mainEl) {
      const state = ensureState();
      state.initials = ['A', 'A', 'A'];
      state.cursorSlot = 0;
      state.keyRow = 0;
      state.keyCol = 0;
      state.confirmed = false;
      state.pulseClock = 0;

      const surface = createHiDPICanvas(mainEl);

      function applyCharSelection(ch) {
        if (ch === '✓') {
          state.confirmed = true;
          sound.beep(780, 0.14, 'triangle', 0.055);
        } else if (ch === '⬅' || ch === 'Backspace') {
          state.keyRow = 2;
          state.keyCol = 8;
          if (state.cursorSlot > 0) {
            state.cursorSlot -= 1;
            state.initials[state.cursorSlot] = 'A';
          } else {
            state.initials[0] = 'A';
          }
          sound.beep(260, 0.05, 'sawtooth', 0.04);
        } else {
          // Highlight the typed character on the on-screen keyboard
          for (let r = 0; r < KEYBOARD_ROWS.length; r++) {
            const cIdx = KEYBOARD_ROWS[r].indexOf(ch);
            if (cIdx >= 0) {
              state.keyRow = r;
              state.keyCol = cIdx;
              break;
            }
          }
          const slot = Math.min(2, state.cursorSlot);
          state.initials[slot] = ch;
          if (state.cursorSlot < 3) {
            state.cursorSlot += 1;
          }
          if (state.cursorSlot >= 3) {
            // Move selector cleanly onto the checkmark for easy confirmation
            state.keyRow = 2;
            state.keyCol = 9;
          }
          sound.beep(620, 0.05, 'triangle', 0.045);
        }
      }

      // Mouse hover & click support on the on-screen keyboard
      function onMouseMove(e) {
        if (isPaused() || state.confirmed) {
          surface.canvas.style.cursor = 'default';
          return;
        }
        const pt = getCanvasPoint(surface.canvas, surface, e);
        const hit = hitTestKeyboard(pt.x, pt.y, pt.width, pt.height);
        if (hit) {
          state.keyRow = hit.row;
          state.keyCol = hit.col;
          surface.canvas.style.cursor = 'pointer';
        } else {
          surface.canvas.style.cursor = 'default';
        }
      }

      function onMouseDown(e) {
        if (e.button !== 0 || isPaused() || state.confirmed) return;
        sound.unlock();
        const pt = getCanvasPoint(surface.canvas, surface, e);
        const hit = hitTestKeyboard(pt.x, pt.y, pt.width, pt.height);
        if (hit) {
          state.keyRow = hit.row;
          state.keyCol = hit.col;
          applyCharSelection(hit.ch);
        }
      }

      surface.canvas.addEventListener('mousemove', onMouseMove);
      surface.canvas.addEventListener('mousedown', onMouseDown);

      function update(dt) {
        state.pulseClock += dt;
        if (state.confirmed) return;

        const rows = KEYBOARD_ROWS.length;
        const cols = KEYBOARD_ROWS[0].length;

        // Only Arrow keys move the yellow box selector (ASWD types letters directly!)
        if (justPressed.ArrowLeft) {
          state.keyCol = (state.keyCol + cols - 1) % cols;
          sound.beep(420, 0.03, 'square', 0.03);
        } else if (justPressed.ArrowRight) {
          state.keyCol = (state.keyCol + 1) % cols;
          sound.beep(420, 0.03, 'square', 0.03);
        } else if (justPressed.ArrowUp) {
          state.keyRow = (state.keyRow + rows - 1) % rows;
          sound.beep(460, 0.03, 'square', 0.03);
        } else if (justPressed.ArrowDown) {
          state.keyRow = (state.keyRow + 1) % rows;
          sound.beep(460, 0.03, 'square', 0.03);
        }

        // Direct typing of any letter A-Z, '.', '-', or Backspace selects & adds immediately
        const typed = getTypedKeys();
        for (let i = 0; i < typed.length; i++) {
          applyCharSelection(typed[i]);
        }

        if (justPressed.Space || codeJustPressed.Enter || codeJustPressed.NumpadEnter) {
          const ch = KEYBOARD_ROWS[state.keyRow][state.keyCol];
          applyCharSelection(ch);
        }
      }

      function render() {
        const { ctx } = surface;
        const { width, height } = surface.getSize();

        ctx.fillStyle = COLORS.bgMain;
        ctx.fillRect(0, 0, width, height);

        drawBanner(ctx, width, height, 'Congratulations!  You earned a high score!', 0);
        drawScoreList(ctx, width, height, state.initials, 0.045, state.cursorSlot, state.pulseClock);
        drawKeyboard(ctx, width, height, state.keyRow, state.keyCol, 0);
      }

      return {
        update,
        getProgress() {
          if (state.confirmed) {
            return { progress: 1, completed: true };
          }
          const prog = Math.min(0.85, (state.cursorSlot / 3) * 0.85);
          return { progress: prog, completed: false };
        },
        render,
        unmount() {
          surface.canvas.removeEventListener('mousemove', onMouseMove);
          surface.canvas.removeEventListener('mousedown', onMouseDown);
          surface.canvas.style.cursor = 'default';
          surface.destroy();
        }
      };
    }
  };

  // =========================================================================
  // Slide 13: More Menu — Keep Playing Series Menu
  // =========================================================================
  window.ArcadeMashup.slides.highScoresMenu = {
    id: 'high-scores-menu',
    title: 'More menu',
    duration: DEFAULT_SLIDE_DURATION_SEC,
    transition: 'slide-from-right',
    transitionDuration: DEFAULT_TRANSITION_DURATION_SEC,
    stateVarName: 'highScoresState',

    mount(mainEl) {
      const state = ensureState();
      state.menuIndex = 1; // Middle option ("More classics") selected by default
      state.menuSelecting = false;
      state.menuBlinkTimer = 0;

      const surface = createHiDPICanvas(mainEl);

      function confirmMenuSelection() {
        state.menuSelecting = true;
        state.menuBlinkTimer = 1.0; // Blink selected option for 1 second before jumping
        sound.beep(740, 0.14, 'triangle', 0.055);
      }

      // Mouse hover & click support on the 3 menu choices
      function onMouseMove(e) {
        if (isPaused() || state.menuSelecting) {
          surface.canvas.style.cursor = 'default';
          return;
        }
        const pt = getCanvasPoint(surface.canvas, surface, e);
        const hitIdx = hitTestMenu(pt.x, pt.y, pt.width, pt.height);
        if (hitIdx >= 0) {
          state.menuIndex = hitIdx;
          surface.canvas.style.cursor = 'pointer';
        } else {
          surface.canvas.style.cursor = 'default';
        }
      }

      function onMouseDown(e) {
        if (e.button !== 0 || isPaused() || state.menuSelecting) return;
        sound.unlock();
        const pt = getCanvasPoint(surface.canvas, surface, e);
        const hitIdx = hitTestMenu(pt.x, pt.y, pt.width, pt.height);
        if (hitIdx >= 0) {
          state.menuIndex = hitIdx;
          confirmMenuSelection();
        }
      }

      surface.canvas.addEventListener('mousemove', onMouseMove);
      surface.canvas.addEventListener('mousedown', onMouseDown);

      function update(dt) {
        if (state.menuSelecting) {
          state.menuBlinkTimer = Math.max(0, state.menuBlinkTimer - dt);
          return;
        }

        if (justPressed.ArrowUp || codeJustPressed.KeyW) {
          state.menuIndex = (state.menuIndex + MENU_OPTIONS.length - 1) % MENU_OPTIONS.length;
          sound.beep(480, 0.04, 'square', 0.04);
        } else if (justPressed.ArrowDown || codeJustPressed.KeyS) {
          state.menuIndex = (state.menuIndex + 1) % MENU_OPTIONS.length;
          sound.beep(480, 0.04, 'square', 0.04);
        }

        if (justPressed.Space || codeJustPressed.Enter || codeJustPressed.NumpadEnter) {
          confirmMenuSelection();
        }
      }

      function render() {
        const { ctx } = surface;
        const { width, height } = surface.getSize();

        ctx.fillStyle = COLORS.bgMain;
        ctx.fillRect(0, 0, width, height);

        drawBanner(ctx, width, height, 'Want to keep playing?', 0);
        drawScoreList(ctx, width, height, state.initials, 0.045, -1, 0);
        drawMenuChoices(
          ctx,
          width,
          height,
          state.menuIndex,
          0,
          state.menuSelecting,
          1.0 - state.menuBlinkTimer
        );
      }

      return {
        update,
        getProgress() {
          if (state.menuSelecting) {
            const done = state.menuBlinkTimer <= 0;
            return {
              progress: Math.min(1, 1 - state.menuBlinkTimer),
              completed: done,
              nextSlideTitle: MENU_OPTIONS[state.menuIndex]
            };
          }
          return { progress: 0, completed: false };
        },
        render,
        unmount() {
          surface.canvas.removeEventListener('mousemove', onMouseMove);
          surface.canvas.removeEventListener('mousedown', onMouseDown);
          surface.canvas.style.cursor = 'default';
          surface.destroy();
        }
      };
    }
  };
})();
