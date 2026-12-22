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

  const COLS = 10;
  const ROWS = 20;
  const TARGET_ROWS_CLEARED = 4;

  // Classic 7 tetrominoes with Slide 45's vibrant Funhouse Tetris colors
  const TETROMINOES = {
    I: {
      lockedColor: COLORS.bldgMauve, // #D5A6BD
      shapes: [
        [[0, 1], [1, 1], [2, 1], [3, 1]],
        [[2, 0], [2, 1], [2, 2], [2, 3]],
        [[0, 2], [1, 2], [2, 2], [3, 2]],
        [[1, 0], [1, 1], [1, 2], [1, 3]]
      ]
    },
    O: {
      lockedColor: COLORS.tempestWeb, // #93C47D
      shapes: [
        [[0, 0], [1, 0], [0, 1], [1, 1]],
        [[0, 0], [1, 0], [0, 1], [1, 1]],
        [[0, 0], [1, 0], [0, 1], [1, 1]],
        [[0, 0], [1, 0], [0, 1], [1, 1]]
      ]
    },
    T: {
      lockedColor: COLORS.blue2, // #6D9EEB
      shapes: [
        [[1, 0], [0, 1], [1, 1], [2, 1]],
        [[1, 0], [1, 1], [2, 1], [1, 2]],
        [[0, 1], [1, 1], [2, 1], [1, 2]],
        [[1, 0], [0, 1], [1, 1], [1, 2]]
      ]
    },
    S: {
      lockedColor: COLORS.ghostRed, // #E06666
      shapes: [
        [[1, 0], [2, 0], [0, 1], [1, 1]],
        [[1, 0], [1, 1], [2, 1], [2, 2]],
        [[1, 1], [2, 1], [0, 2], [1, 2]],
        [[0, 0], [0, 1], [1, 1], [1, 2]]
      ]
    },
    Z: {
      lockedColor: COLORS.personOrange, // #F6B26B
      shapes: [
        [[0, 0], [1, 0], [1, 1], [2, 1]],
        [[2, 0], [1, 1], [2, 1], [1, 2]],
        [[0, 1], [1, 1], [1, 2], [2, 2]],
        [[1, 0], [0, 1], [1, 1], [0, 2]]
      ]
    },
    J: {
      lockedColor: COLORS.blue3, // #A4C2F4
      shapes: [
        [[0, 0], [0, 1], [1, 1], [2, 1]],
        [[1, 0], [2, 0], [1, 1], [1, 2]],
        [[0, 1], [1, 1], [2, 1], [2, 2]],
        [[1, 0], [1, 1], [0, 2], [1, 2]]
      ]
    },
    L: {
      lockedColor: COLORS.blue2, // #6D9EEB
      shapes: [
        [[0, 0], [0, 1], [0, 2], [1, 2]],
        [[0, 1], [1, 1], [2, 1], [0, 2]],
        [[0, 0], [1, 0], [1, 1], [1, 2]],
        [[2, 0], [0, 1], [1, 1], [2, 1]]
      ]
    }
  };

  function createEmptyBoard() {
    const board = [];
    for (let r = 0; r < ROWS; r++) {
      board.push(new Array(COLS).fill(null));
    }
    return board;
  }

  function createShuffledBag() {
    const types = ['I', 'O', 'T', 'S', 'Z', 'J', 'L'];
    for (let i = types.length - 1; i > 0; i--) {
      const j = Math.floor(Math.random() * (i + 1));
      const tmp = types[i];
      types[i] = types[j];
      types[j] = tmp;
    }
    return types;
  }

  function makePiece(type) {
    const x = type === 'O' ? 4 : type === 'L' ? 4 : 3;
    return { type, rot: 0, x, y: 0 };
  }

  function createInitialState() {
    return {
      board: createEmptyBoard(),
      active: makePiece('O'),
      nextType: 'L',
      bag: createShuffledBag(),
      dropTimer: 0,
      dropInterval: 0.62,
      moveRepeatDir: 0,
      moveRepeatTimer: 0,
      clearingRows: [],
      clearAnimTimer: 0,
      lockFlashTimer: 0,
      lockFlashCells: [],
      visitLinesCleared: 0,
      lost: false,
      resetFlashTimer: 0,
      // All rows and columns start at their normal size (1.0)
      rowScales: new Array(ROWS).fill(1.0),
      targetRowScales: new Array(ROWS).fill(1.0),
      colScales: new Array(COLS).fill(1.0),
      targetColScales: new Array(COLS).fill(1.0),
      distortTimer: 0
    };
  }

  function drawRectBlock(ctx, x, y, w, h, fill, stroke = COLORS.strokeDark) {
    drawPolygon(
      ctx,
      [[x, y], [x + w, y], [x + w, y + h], [x, y + h]],
      fill,
      stroke,
      1
    );
  }

  function distortScale(cur, pct) {
    // Randomly shrink or grow by pct (20% for rows, 30% for cols), accumulating distortions
    let grow;
    if (cur <= 0.22) grow = true;
    else if (cur >= 3.2) grow = false;
    else grow = Math.random() < 0.5;
    const next = grow ? cur * (1 + pct) : cur * (1 - pct);
    return Math.max(0.18, Math.min(3.5, next));
  }

  window.ArcadeMashup.slides.funhouseTetris = {
    id: 'funhouse-tetris',
    title: 'Funhouse Tetris',
    duration: DEFAULT_SLIDE_DURATION_SEC,
    transition: 'slide-from-right',
    transitionDuration: DEFAULT_TRANSITION_DURATION_SEC,
    stateVarName: 'funhouseTetrisState',

    mount(mainEl) {
      if (!window.funhouseTetrisState) {
        window.funhouseTetrisState = createInitialState();
      }
      const state = window.funhouseTetrisState;
      if (state.lost || (state.visitLinesCleared || 0) >= TARGET_ROWS_CLEARED) {
        Object.assign(state, createInitialState());
      } else {
        state.visitLinesCleared = 0;
        state.lost = false;
      }

      const surface = createHiDPICanvas(mainEl);

      function getCells(piece, dx = 0, dy = 0, rot = piece.rot) {
        const shape = TETROMINOES[piece.type].shapes[rot % 4];
        return shape.map(([cx, cy]) => [piece.x + cx + dx, piece.y + cy + dy]);
      }

      function isValid(piece, dx = 0, dy = 0, rot = piece.rot) {
        const cells = getCells(piece, dx, dy, rot);
        for (let i = 0; i < cells.length; i++) {
          const [x, y] = cells[i];
          if (x < 0 || x >= COLS || y >= ROWS) return false;
          if (y >= 0 && state.board[y][x] !== null) return false;
        }
        return true;
      }

      function pullNextType() {
        if (state.bag.length === 0) state.bag = createShuffledBag();
        return state.bag.pop();
      }

      function spawnNextPiece() {
        const next = makePiece(state.nextType);
        state.nextType = pullNextType();
        if (!isValid(next, 0, 0, next.rot)) {
          state.lost = true;
          state.active = null;
          state.resetFlashTimer = 0.25;
          sound.beep(170, 0.22, 'sawtooth', 0.045);
          return;
        }
        state.active = next;
        state.dropTimer = 0;
      }

      function lockActivePiece() {
        const cells = getCells(state.active);
        const lockedColor = TETROMINOES[state.active.type].lockedColor;
        state.lockFlashCells = [];

        for (let i = 0; i < cells.length; i++) {
          const [x, y] = cells[i];
          if (y >= 0 && y < ROWS && x >= 0 && x < COLS) {
            state.board[y][x] = lockedColor;
            state.lockFlashCells.push([x, y]);
          }
        }
        state.lockFlashTimer = 0.14;
        sound.beep(260, 0.045, 'square', 0.04);

        const fullRows = [];
        for (let r = 0; r < ROWS; r++) {
          if (state.board[r].every((cell) => cell !== null)) {
            fullRows.push(r);
          }
        }

        if (fullRows.length > 0) {
          state.clearingRows = fullRows;
          state.clearAnimTimer = 0.22;
          state.active = null;
          sound.beep(740, 0.14, 'triangle', 0.055);
        } else {
          spawnNextPiece();
        }
      }

      function commitLineClears() {
        const clearedCount = state.clearingRows.length;
        const remaining = [];
        for (let r = 0; r < ROWS; r++) {
          if (!state.clearingRows.includes(r)) {
            remaining.push(state.board[r]);
          }
        }
        while (remaining.length < ROWS) {
          remaining.unshift(new Array(COLS).fill(null));
        }
        state.board = remaining;
        state.clearingRows = [];
        state.visitLinesCleared = (state.visitLinesCleared || 0) + clearedCount;
        if (state.visitLinesCleared >= TARGET_ROWS_CLEARED) {
          state.active = null;
          return;
        }
        spawnNextPiece();
      }

      function tryMoveX(dir) {
        if (state.active && isValid(state.active, dir, 0)) {
          state.active.x += dir;
          sound.beep(380, 0.025, 'square', 0.025);
          return true;
        }
        return false;
      }

      function tryRotate() {
        if (!state.active) return;
        const nextRot = (state.active.rot + 1) % 4;
        const kicks = [0, -1, 1, -2, 2];
        for (let i = 0; i < kicks.length; i++) {
          if (isValid(state.active, kicks[i], 0, nextRot)) {
            state.active.x += kicks[i];
            state.active.rot = nextRot;
            sound.beep(520, 0.035, 'triangle', 0.035);
            return;
          }
        }
      }

      function hardDrop() {
        if (!state.active) return;
        while (isValid(state.active, 0, 1)) {
          state.active.y += 1;
        }
        lockActivePiece();
      }

      function getGhostY() {
        if (!state.active) return 0;
        let dy = 0;
        while (isValid(state.active, 0, dy + 1)) dy += 1;
        return state.active.y + dy;
      }

      function update(dt) {
        state.lockFlashTimer = Math.max(0, state.lockFlashTimer - dt);
        state.resetFlashTimer = Math.max(0, state.resetFlashTimer - dt);

        // Twice each second, randomly select one row (+/-20%) and one column (+/-30%) and accumulate distortions
        if (!state.lost && (state.visitLinesCleared || 0) < TARGET_ROWS_CLEARED) {
          state.distortTimer += dt;
          while (state.distortTimer >= 0.5) {
            state.distortTimer -= 0.5;
            const r = Math.floor(Math.random() * ROWS);
            const c = Math.floor(Math.random() * COLS);
            state.targetRowScales[r] = distortScale(state.targetRowScales[r], 0.20);
            state.targetColScales[c] = distortScale(state.targetColScales[c], 0.30);
          }
        }

        // Smoothly interpolate displayed row heights and column widths toward their target scales
        const lerpRate = Math.min(1, dt * 10);
        for (let r = 0; r < ROWS; r++) {
          state.rowScales[r] += (state.targetRowScales[r] - state.rowScales[r]) * lerpRate;
        }
        for (let c = 0; c < COLS; c++) {
          state.colScales[c] += (state.targetColScales[c] - state.colScales[c]) * lerpRate;
        }

        if (state.clearingRows.length > 0) {
          state.clearAnimTimer -= dt;
          if (state.clearAnimTimer <= 0) {
            commitLineClears();
          }
          return;
        }

        if (state.lost || (state.visitLinesCleared || 0) >= TARGET_ROWS_CLEARED) {
          return;
        }

        if (!state.active) {
          spawnNextPiece();
          return;
        }

        if (justPressed.ArrowUp || codeJustPressed.KeyW) {
          tryRotate();
        }

        if (justPressed.Space) {
          hardDrop();
          return;
        }

        const desiredDir = ((keys.ArrowRight || codeDown.KeyD) ? 1 : 0) - ((keys.ArrowLeft || codeDown.KeyA) ? 1 : 0);
        if (justPressed.ArrowLeft || codeJustPressed.KeyA) {
          tryMoveX(-1);
          state.moveRepeatDir = -1;
          state.moveRepeatTimer = 0.18;
        } else if (justPressed.ArrowRight || codeJustPressed.KeyD) {
          tryMoveX(1);
          state.moveRepeatDir = 1;
          state.moveRepeatTimer = 0.18;
        } else if (desiredDir !== 0 && desiredDir === state.moveRepeatDir) {
          state.moveRepeatTimer -= dt;
          if (state.moveRepeatTimer <= 0) {
            tryMoveX(desiredDir);
            state.moveRepeatTimer = 0.065;
          }
        } else {
          state.moveRepeatDir = desiredDir;
          state.moveRepeatTimer = 0.18;
        }

        const interval = (keys.ArrowDown || codeDown.KeyS) ? 0.055 : state.dropInterval;
        state.dropTimer += dt;
        if (state.dropTimer >= interval) {
          state.dropTimer = 0;
          if (isValid(state.active, 0, 1)) {
            state.active.y += 1;
          } else {
            lockActivePiece();
          }
        }
      }

      function computeFunhouseLayout(width, height) {
        const dividerX = Math.round(width * 0.53);
        const baseCell = Math.floor(Math.min((dividerX * 0.86) / COLS, (height * 0.88) / ROWS));
        // Constant gap between rows and between columns that never changes
        const gap = Math.max(2, Math.round(baseCell * 0.11));
        const baseBlock = Math.max(4, baseCell - gap);

        let sumCol = 0;
        for (let c = 0; c < COLS; c++) sumCol += state.colScales[c];
        let sumRow = 0;
        for (let r = 0; r < ROWS; r++) sumRow += state.rowScales[r];

        // Keep the distorted well comfortably inside the viewport while keeping gap strictly constant
        const availW = Math.max(40, dividerX * 0.94 - (COLS + 1) * gap);
        const availH = Math.max(40, height * 0.96 - (ROWS + 1) * gap);
        const unitW = Math.min(baseBlock, availW / Math.max(1, sumCol));
        const unitH = Math.min(baseBlock, availH / Math.max(1, sumRow));

        const colWidths = [];
        const rowHeights = [];
        let totalW = gap;
        for (let c = 0; c < COLS; c++) {
          const w = unitW * state.colScales[c];
          colWidths.push(w);
          totalW += w + gap;
        }
        let totalH = gap;
        for (let r = 0; r < ROWS; r++) {
          const h = unitH * state.rowScales[r];
          rowHeights.push(h);
          totalH += h + gap;
        }

        const wellX = Math.floor((dividerX - totalW) / 2);
        const wellY = Math.floor((height - totalH) / 2);

        const colX = [];
        let cx = wellX + gap;
        for (let c = 0; c < COLS; c++) {
          colX.push(cx);
          cx += colWidths[c] + gap;
        }

        const rowY = [];
        let cy = wellY + gap;
        for (let r = 0; r < ROWS; r++) {
          rowY.push(cy);
          cy += rowHeights[r] + gap;
        }

        return { dividerX, baseCell, gap, wellX, wellY, wellW: totalW, wellH: totalH, colX, colWidths, rowY, rowHeights };
      }

      function render() {
        const { ctx } = surface;
        const { width, height } = surface.getSize();

        ctx.fillStyle = COLORS.bgMain;
        ctx.fillRect(0, 0, width, height);

        const layout = computeFunhouseLayout(width, height);
        const { dividerX, baseCell, gap, wellX, wellY, wellW, wellH, colX, colWidths, rowY, rowHeights } = layout;

        // Vertical divider line
        ctx.save();
        ctx.strokeStyle = COLORS.accentTeal;
        ctx.lineWidth = 1.5;
        ctx.beginPath();
        ctx.moveTo(dividerX + 0.5, 0);
        ctx.lineTo(dividerX + 0.5, height);
        ctx.stroke();
        ctx.restore();

        // Variable-sized well grid lines (running cleanly down the constant gap centers)
        ctx.save();
        ctx.strokeStyle = 'rgba(0, 151, 167, 0.22)';
        ctx.lineWidth = 1;
        for (let c = 1; c < COLS; c++) {
          const gx = colX[c] - gap * 0.5;
          ctx.beginPath();
          ctx.moveTo(gx, wellY);
          ctx.lineTo(gx, wellY + wellH);
          ctx.stroke();
        }
        for (let r = 1; r < ROWS; r++) {
          const gy = rowY[r] - gap * 0.5;
          ctx.beginPath();
          ctx.moveTo(wellX, gy);
          ctx.lineTo(wellX + wellW, gy);
          ctx.stroke();
        }
        ctx.strokeStyle = 'rgba(0, 151, 167, 0.65)';
        ctx.strokeRect(wellX + 0.5, wellY + 0.5, wellW - 1, wellH - 1);
        ctx.restore();

        // Locked board blocks (stretched/squashed to each cell's row height & column width)
        for (let r = 0; r < ROWS; r++) {
          const isClearing = state.clearingRows.includes(r);
          const clearScale = isClearing ? Math.max(0.05, state.clearAnimTimer / 0.22) : 1;
          for (let c = 0; c < COLS; c++) {
            const color = state.board[r][c];
            if (!color) continue;
            const bx = colX[c];
            const by = rowY[r];
            const bw = colWidths[c];
            const bh = rowHeights[r];
            if (isClearing) {
              const sx = ((1 - clearScale) * bw) / 2;
              const sy = ((1 - clearScale) * bh) / 2;
              drawRectBlock(ctx, bx + sx, by + sy, bw - sx * 2, bh - sy * 2, COLORS.white, COLORS.strokeDark);
            } else {
              const isFlashing =
                state.lockFlashTimer > 0 &&
                state.lockFlashCells.some(([fx, fy]) => fx === c && fy === r);
              drawRectBlock(ctx, bx, by, bw, bh, isFlashing ? COLORS.blue4 : color);
            }
          }
        }

        // Ghost outline & active yellow piece
        if (state.active) {
          const ghostY = getGhostY();
          const ghostCells = getCells(state.active, 0, ghostY - state.active.y);
          ctx.save();
          ctx.strokeStyle = 'rgba(238, 255, 65, 0.38)';
          ctx.lineWidth = 1.5;
          for (let i = 0; i < ghostCells.length; i++) {
            const [gx, gy] = ghostCells[i];
            if (gy < 0 || gy >= ROWS || gx < 0 || gx >= COLS) continue;
            ctx.strokeRect(colX[gx] + 1, rowY[gy] + 1, Math.max(2, colWidths[gx] - 2), Math.max(2, rowHeights[gy] - 2));
          }
          ctx.restore();

          const activeCells = getCells(state.active);
          for (let i = 0; i < activeCells.length; i++) {
            const [ax, ay] = activeCells[i];
            if (ay < 0 || ay >= ROWS || ax < 0 || ax >= COLS) continue;
            drawRectBlock(ctx, colX[ax], rowY[ay], colWidths[ax], rowHeights[ay], COLORS.playerLime);
          }
        }

        if (state.resetFlashTimer > 0) {
          ctx.save();
          ctx.fillStyle = `rgba(255, 255, 255, ${(state.resetFlashTimer * 1.1).toFixed(3)})`;
          ctx.fillRect(wellX, wellY, wellW, wellH);
          ctx.restore();
        }

        // Right panel: "Next piece:" heading & preview
        const rightX = dividerX;
        const rightW = width - dividerX;
        ctx.save();
        ctx.font = `400 ${Math.round(Math.max(16, height * 0.044))}px 'Roboto Mono', monospace`;
        ctx.fillStyle = COLORS.blue2;
        ctx.textAlign = 'center';
        ctx.textBaseline = 'top';
        ctx.fillText('Next piece:', rightX + rightW * 0.5, height * 0.018);
        ctx.restore();

        const nextShape = TETROMINOES[state.nextType].shapes[0];
        let minCx = 99;
        let maxCx = -99;
        let minCy = 99;
        let maxCy = -99;
        for (let i = 0; i < nextShape.length; i++) {
          minCx = Math.min(minCx, nextShape[i][0]);
          maxCx = Math.max(maxCx, nextShape[i][0]);
          minCy = Math.min(minCy, nextShape[i][1]);
          maxCy = Math.max(maxCy, nextShape[i][1]);
        }
        const previewCell = Math.max(baseCell, Math.floor(height * 0.056));
        const previewPad = Math.max(1, previewCell * 0.055);
        const previewW = (maxCx - minCx + 1) * previewCell;
        const previewStartX = rightX + rightW * 0.26 - (previewW - previewCell * 2) * 0.25;
        const previewStartY = height * 0.135;

        for (let i = 0; i < nextShape.length; i++) {
          const [cx, cy] = nextShape[i];
          drawRectBlock(
            ctx,
            previewStartX + (cx - minCx) * previewCell + previewPad,
            previewStartY + (cy - minCy) * previewCell + previewPad,
            previewCell - previewPad * 2,
            previewCell - previewPad * 2,
            COLORS.blue2
          );
        }
      }

      return {
        update,
        getProgress() {
          const cleared = state.visitLinesCleared || 0;
          const completed = Boolean(state.lost) || (cleared >= TARGET_ROWS_CLEARED && state.clearingRows.length === 0);
          return {
            progress: completed ? 1 : Math.min(1, cleared / TARGET_ROWS_CLEARED),
            completed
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
