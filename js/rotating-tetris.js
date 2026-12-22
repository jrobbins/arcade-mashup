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

  // Rotation cycle: 20s counter-clockwise through 340 deg, then 7s clockwise back to 0 deg
  const CCW_DURATION_SEC = 20;
  const CW_DURATION_SEC = 7;
  const CYCLE_DURATION_SEC = CCW_DURATION_SEC + CW_DURATION_SEC;
  const MAX_ROT_RAD = (340 * Math.PI) / 180;

  const TETROMINOES = {
    I: {
      lockedColor: COLORS.blue3,
      shapes: [
        [[0, 1], [1, 1], [2, 1], [3, 1]],
        [[2, 0], [2, 1], [2, 2], [2, 3]],
        [[0, 2], [1, 2], [2, 2], [3, 2]],
        [[1, 0], [1, 1], [1, 2], [1, 3]]
      ]
    },
    O: {
      lockedColor: COLORS.blue2,
      shapes: [
        [[0, 0], [1, 0], [0, 1], [1, 1]],
        [[0, 0], [1, 0], [0, 1], [1, 1]],
        [[0, 0], [1, 0], [0, 1], [1, 1]],
        [[0, 0], [1, 0], [0, 1], [1, 1]]
      ]
    },
    T: {
      lockedColor: COLORS.blue1,
      shapes: [
        [[1, 0], [0, 1], [1, 1], [2, 1]],
        [[1, 0], [1, 1], [2, 1], [1, 2]],
        [[0, 1], [1, 1], [2, 1], [1, 2]],
        [[1, 0], [0, 1], [1, 1], [1, 2]]
      ]
    },
    S: {
      lockedColor: COLORS.blue4,
      shapes: [
        [[1, 0], [2, 0], [0, 1], [1, 1]],
        [[1, 0], [1, 1], [2, 1], [2, 2]],
        [[1, 1], [2, 1], [0, 2], [1, 2]],
        [[0, 0], [0, 1], [1, 1], [1, 2]]
      ]
    },
    Z: {
      lockedColor: COLORS.blue1,
      shapes: [
        [[0, 0], [1, 0], [1, 1], [2, 1]],
        [[2, 0], [1, 1], [2, 1], [1, 2]],
        [[0, 1], [1, 1], [1, 2], [2, 2]],
        [[1, 0], [0, 1], [1, 1], [0, 2]]
      ]
    },
    J: {
      lockedColor: COLORS.blue3,
      shapes: [
        [[0, 0], [0, 1], [1, 1], [2, 1]],
        [[1, 0], [2, 0], [1, 1], [1, 2]],
        [[0, 1], [1, 1], [2, 1], [2, 2]],
        [[1, 0], [1, 1], [0, 2], [1, 2]]
      ]
    },
    L: {
      lockedColor: COLORS.blue2,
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
      rotClock: 0
    };
  }

  function getWellGeometry(width, height) {
    const dividerX = Math.round(width * 0.53);
    const cellSize = Math.floor(Math.min((dividerX * 0.9) / COLS, (height * 0.94) / ROWS));
    const wellW = cellSize * COLS;
    const wellH = cellSize * ROWS;
    const wellX = Math.floor((dividerX - wellW) / 2);
    const wellY = Math.floor((height - wellH) / 2);
    return { dividerX, cellSize, wellW, wellH, wellX, wellY };
  }

  function drawCellPolygon(ctx, x, y, size, fill, stroke = COLORS.strokeDark) {
    const pad = Math.max(1, size * 0.055);
    const rx = x + pad;
    const ry = y + pad;
    const rs = size - pad * 2;
    drawPolygon(
      ctx,
      [[rx, ry], [rx + rs, ry], [rx + rs, ry + rs], [rx, ry + rs]],
      fill,
      stroke,
      1
    );
  }

  function getRotationAngleRad(clock) {
    const t = ((clock % CYCLE_DURATION_SEC) + CYCLE_DURATION_SEC) % CYCLE_DURATION_SEC;
    if (t <= CCW_DURATION_SEC) {
      // Counter-clockwise (negative angle in canvas 2D) from 0 to -340 degrees over 20s
      return -(t / CCW_DURATION_SEC) * MAX_ROT_RAD;
    }
    // Clockwise back from -340 degrees to 0 degrees over 7s
    const backFrac = (t - CCW_DURATION_SEC) / CW_DURATION_SEC;
    return -(1 - backFrac) * MAX_ROT_RAD;
  }

  window.ArcadeMashup.slides.rotatingTetris = {
    id: 'rotating-tetris',
    title: 'Rotating Tetris',
    duration: DEFAULT_SLIDE_DURATION_SEC,
    transition: 'slide-from-right',
    transitionDuration: DEFAULT_TRANSITION_DURATION_SEC,
    stateVarName: 'rotatingTetrisState',

    mount(mainEl) {
      if (!window.rotatingTetrisState) {
        window.rotatingTetrisState = createInitialState();
      }
      const state = window.rotatingTetrisState;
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
        state.rotClock += dt;
        state.lockFlashTimer = Math.max(0, state.lockFlashTimer - dt);
        state.resetFlashTimer = Math.max(0, state.resetFlashTimer - dt);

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

        // Exact normal Tetris controls (unchanged regardless of display rotation)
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

      function render() {
        const { ctx } = surface;
        const { width, height } = surface.getSize();

        ctx.fillStyle = COLORS.bgMain;
        ctx.fillRect(0, 0, width, height);

        const { dividerX, cellSize, wellW, wellH, wellX, wellY } = getWellGeometry(width, height);

        // Vertical divider line
        ctx.save();
        ctx.strokeStyle = COLORS.accentTeal;
        ctx.lineWidth = 1.5;
        ctx.beginPath();
        ctx.moveTo(dividerX + 0.5, 0);
        ctx.lineTo(dividerX + 0.5, height);
        ctx.stroke();
        ctx.restore();

        // Rotate ONLY the display of the well around its center (corners may go off screen edges)
        const angle = getRotationAngleRad(state.rotClock);
        const wellCx = wellX + wellW / 2;
        const wellCy = wellY + wellH / 2;

        ctx.save();
        ctx.translate(wellCx, wellCy);
        ctx.rotate(angle);
        ctx.translate(-wellCx, -wellCy);

        // Well background tint & grid lines
        ctx.fillStyle = 'rgba(12, 52, 61, 0.30)';
        ctx.fillRect(wellX, wellY, wellW, wellH);

        ctx.save();
        ctx.strokeStyle = 'rgba(0, 151, 167, 0.22)';
        ctx.lineWidth = 1;
        for (let c = 1; c < COLS; c++) {
          const gx = wellX + c * cellSize + 0.5;
          ctx.beginPath();
          ctx.moveTo(gx, wellY);
          ctx.lineTo(gx, wellY + wellH);
          ctx.stroke();
        }
        for (let r = 1; r < ROWS; r++) {
          const gy = wellY + r * cellSize + 0.5;
          ctx.beginPath();
          ctx.moveTo(wellX, gy);
          ctx.lineTo(wellX + wellW, gy);
          ctx.stroke();
        }
        // Distinct cyan well border matching Slide 52
        ctx.strokeStyle = COLORS.accentTeal;
        ctx.lineWidth = 2;
        ctx.strokeRect(wellX + 0.5, wellY + 0.5, wellW - 1, wellH - 1);
        ctx.restore();

        // Locked board blocks
        for (let r = 0; r < ROWS; r++) {
          const isClearing = state.clearingRows.includes(r);
          const clearScale = isClearing ? Math.max(0.05, state.clearAnimTimer / 0.22) : 1;
          for (let c = 0; c < COLS; c++) {
            const color = state.board[r][c];
            if (!color) continue;
            const bx = wellX + c * cellSize;
            const by = wellY + r * cellSize;
            if (isClearing) {
              const shrink = ((1 - clearScale) * cellSize) / 2;
              drawPolygon(
                ctx,
                [
                  [bx + shrink, by + shrink],
                  [bx + cellSize - shrink, by + shrink],
                  [bx + cellSize - shrink, by + cellSize - shrink],
                  [bx + shrink, by + cellSize - shrink]
                ],
                COLORS.white,
                COLORS.strokeDark,
                1
              );
            } else {
              const isFlashing =
                state.lockFlashTimer > 0 &&
                state.lockFlashCells.some(([fx, fy]) => fx === c && fy === r);
              drawCellPolygon(ctx, bx, by, cellSize, isFlashing ? COLORS.blue4 : color);
            }
          }
        }

        // Ghost landing outline + Active yellow tetromino
        if (state.active) {
          const ghostY = getGhostY();
          const ghostCells = getCells(state.active, 0, ghostY - state.active.y);
          ctx.save();
          ctx.strokeStyle = 'rgba(238, 255, 65, 0.35)';
          ctx.lineWidth = 1.5;
          for (let i = 0; i < ghostCells.length; i++) {
            const [gx, gy] = ghostCells[i];
            if (gy < 0) continue;
            const pad = Math.max(2, cellSize * 0.08);
            ctx.strokeRect(
              wellX + gx * cellSize + pad,
              wellY + gy * cellSize + pad,
              cellSize - pad * 2,
              cellSize - pad * 2
            );
          }
          ctx.restore();

          const activeCells = getCells(state.active);
          for (let i = 0; i < activeCells.length; i++) {
            const [ax, ay] = activeCells[i];
            if (ay < 0) continue;
            drawCellPolygon(ctx, wellX + ax * cellSize, wellY + ay * cellSize, cellSize, COLORS.playerLime);
          }
        }

        if (state.resetFlashTimer > 0) {
          ctx.save();
          ctx.fillStyle = `rgba(255, 255, 255, ${(state.resetFlashTimer * 1.1).toFixed(3)})`;
          ctx.fillRect(wellX, wellY, wellW, wellH);
          ctx.restore();
        }

        ctx.restore();

        // Right panel: unrotated "Next piece:" heading & preview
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
        const previewCell = Math.max(cellSize, Math.floor(height * 0.056));
        const previewW = (maxCx - minCx + 1) * previewCell;
        const previewStartX = rightX + rightW * 0.26 - (previewW - previewCell * 2) * 0.25;
        const previewStartY = height * 0.135;

        for (let i = 0; i < nextShape.length; i++) {
          const [cx, cy] = nextShape[i];
          drawCellPolygon(
            ctx,
            previewStartX + (cx - minCx) * previewCell,
            previewStartY + (cy - minCy) * previewCell,
            previewCell,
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
