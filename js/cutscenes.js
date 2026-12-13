(() => {
  'use strict';

  const {
    COLORS,
    DEFAULT_TRANSITION_DURATION_SEC,
    sound,
    createHiDPICanvas,
    drawPolygon
  } = window.ArcadeMashup;

  const CUTSCENE_DURATION_SEC = 1.0;
  const CUTSCENE1_DURATION_SEC = 2.0;
  const PRE_RACE_CUTSCENE_DURATION_SEC = 3.0;

  // Shared white circle / future Pinball ball position on Cutscene 4 (sits behind right edge of Start button)
  const START_BALL_POS = { x: 0.537, y: 0.423 };
  const START_BALL_RADIUS_NORM = 0.0265;

  // Invisible path matching Cutscene 4's purple arrow from Start button into Pinball's shooting lane
  function getBallArcPos(t) {
    const u = 1 - t;
    const p0x = START_BALL_POS.x, p0y = START_BALL_POS.y;
    const p1x = 0.640, p1y = 0.020;
    const p2x = 0.900, p2y = 0.080;
    const p3x = 0.916, p3y = 0.852;
    return {
      x: u * u * u * p0x + 3 * u * u * t * p1x + 3 * u * t * t * p2x + t * t * t * p3x,
      y: u * u * u * p0y + 3 * u * u * t * p1y + 3 * u * t * t * p2y + t * t * t * p3y
    };
  }

  function clamp(v, lo, hi) {
    return Math.max(lo, Math.min(hi, v));
  }

  function easeInOutQuad(t) {
    return t < 0.5 ? 2 * t * t : 1 - Math.pow(-2 * t + 2, 2) / 2;
  }

  // =========================================================================
  // Shared Helper: Draw a Grey Quarter Coin ("25")
  // =========================================================================
  function drawQuarter(ctx, cx, cy, r, angleRad) {
    ctx.save();
    ctx.translate(cx, cy);
    ctx.rotate(angleRad);

    // Outer silver/grey rim (#B7B7B7)
    ctx.beginPath();
    ctx.arc(0, 0, r, 0, Math.PI * 2);
    ctx.fillStyle = '#EFEFEF';
    ctx.fill();
    ctx.strokeStyle = '#B7B7B7';
    ctx.lineWidth = Math.max(3, r * 0.14);
    ctx.stroke();

    // Subtle dark outer edge
    ctx.beginPath();
    ctx.arc(0, 0, r + Math.max(1.5, r * 0.07), 0, Math.PI * 2);
    ctx.strokeStyle = COLORS.strokeDark;
    ctx.lineWidth = 1;
    ctx.stroke();

    // "25" denomination text
    ctx.font = `600 ${Math.round(Math.max(10, r * 0.85))}px Georgia, serif`;
    ctx.fillStyle = '#999999';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText('25', 0, r * 0.03);

    ctx.restore();
  }

  // =========================================================================
  // Cutscene 1 Renderer: Bill Changer + Dollar Bill Sliding Into Slot
  // =========================================================================
  function drawDollarBill(ctx, cx, topY, billW, billH) {
    ctx.save();

    // Slightly wavy green paper bill silhouette (#D9EAD3 matching Slide 2 doubleWave)
    const pts = [];
    const steps = 16;
    const amp = billW * 0.05;
    for (let i = 0; i <= steps; i++) {
      const f = i / steps;
      const y = topY + f * billH;
      const wave = Math.sin(f * Math.PI * 2) * amp;
      pts.push([cx - billW / 2 + wave, y]);
    }
    for (let i = steps; i >= 0; i--) {
      const f = i / steps;
      const y = topY + f * billH;
      const wave = Math.sin(f * Math.PI * 2) * amp;
      pts.push([cx + billW / 2 + wave, y]);
    }
    drawPolygon(ctx, pts, '#D9EAD3', COLORS.strokeDark, 1.2);

    // Corner "1" seals
    const drawCornerOne = (ox, oy, rx, ry) => {
      ctx.save();
      ctx.translate(cx + ox, topY + oy);
      ctx.beginPath();
      ctx.ellipse(0, 0, rx, ry, 0, 0, Math.PI * 2);
      ctx.fillStyle = '#666666';
      ctx.fill();
      ctx.strokeStyle = '#D9D9D9';
      ctx.lineWidth = Math.max(1.5, billW * 0.02);
      ctx.stroke();
      ctx.rotate(Math.PI / 2);
      ctx.font = `700 ${Math.round(Math.max(9, rx * 1.15))}px Georgia, serif`;
      ctx.fillStyle = '#FFF2CC';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText('1', 0, 0);
      ctx.restore();
    };
    drawCornerOne(billW * 0.28, billH * 0.14, billW * 0.15, billH * 0.085);
    drawCornerOne(-billW * 0.28, billH * 0.18, billW * 0.11, billH * 0.065);
    drawCornerOne(billW * 0.28, billH * 0.84, billW * 0.15, billH * 0.085);
    drawCornerOne(-billW * 0.28, billH * 0.82, billW * 0.11, billH * 0.065);

    // Center portrait oval
    ctx.beginPath();
    ctx.ellipse(cx + billW * 0.02, topY + billH * 0.50, billW * 0.26, billH * 0.16, 0, 0, Math.PI * 2);
    ctx.fillStyle = '#666666';
    ctx.fill();
    ctx.strokeStyle = COLORS.strokeDark;
    ctx.lineWidth = 1;
    ctx.stroke();
    ctx.beginPath();
    ctx.ellipse(cx + billW * 0.02, topY + billH * 0.47, billW * 0.14, billH * 0.09, 0, 0, Math.PI * 2);
    ctx.fillStyle = '#EEEEEE';
    ctx.fill();

    // Vertical "ONE DOLLAR" scroll along left edge of bill
    const scrollW = billW * 0.19;
    const scrollH = billH * 0.44;
    const sx = cx - billW * 0.42;
    const sy = topY + billH * 0.28;
    drawPolygon(
      ctx,
      [[sx, sy], [sx + scrollW, sy], [sx + scrollW, sy + scrollH], [sx, sy + scrollH]],
      '#666666',
      COLORS.strokeDark,
      1
    );
    ctx.save();
    ctx.translate(sx + scrollW * 0.5, sy + scrollH * 0.5);
    ctx.rotate(Math.PI / 2);
    ctx.font = `700 ${Math.round(Math.max(8, scrollW * 0.62))}px 'Roboto Mono', monospace`;
    ctx.fillStyle = '#FFF2CC';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText('ONE DOLLAR', 0, 0);
    ctx.restore();

    // Vertical "UNITED STATES OF AMERICA" along right side of bill
    ctx.save();
    ctx.translate(cx + billW * 0.34, topY + billH * 0.50);
    ctx.rotate(Math.PI / 2);
    ctx.font = `700 ${Math.round(Math.max(7, billW * 0.085))}px sans-serif`;
    ctx.fillStyle = COLORS.strokeDark;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText('UNITED STATES', 0, 0);
    ctx.restore();

    ctx.restore();
  }

  function drawCutscene1(ctx, width, height, progress, offsetY = 0) {
    ctx.save();
    ctx.translate(0, offsetY);

    // Outer light-grey metal bezel (#EEEEEE) & woodgrain brown faceplate (#783F04) matching Slide 2
    const cabX = width * 0.024;
    const cabY = height * 0.187;
    const cabW = width * 0.799;
    const cabH = height * 0.818; // extends cleanly to bottom edge for seamless vertical pan to Cutscene 2
    const bezelSide = width * 0.082;
    const bezelTop = height * 0.067;

    // Brown interior faceplate
    drawPolygon(
      ctx,
      [
        [cabX + bezelSide, cabY + bezelTop],
        [cabX + cabW - bezelSide, cabY + bezelTop],
        [cabX + cabW - bezelSide, cabY + cabH],
        [cabX + bezelSide, cabY + cabH]
      ],
      '#783F04',
      null,
      0
    );

    // Top, left, and right grey bezel strips (#EEEEEE)
    ctx.fillStyle = COLORS.lightGrey;
    ctx.fillRect(cabX, cabY, cabW, bezelTop);
    ctx.fillRect(cabX, cabY, bezelSide, cabH);
    ctx.fillRect(cabX + cabW - bezelSide, cabY, bezelSide, cabH);

    // "BILL CHANGER" white-bordered box on upper-left
    const signX = width * 0.122;
    const signY = height * 0.290;
    const signW = width * 0.305;
    const signH = height * 0.224;
    ctx.save();
    ctx.strokeStyle = COLORS.white;
    ctx.lineWidth = Math.max(2.5, height * 0.0055);
    ctx.strokeRect(signX, signY, signW, signH);
    const signFont = Math.round(Math.max(18, Math.min(signW * 0.16, signH * 0.34)));
    ctx.font = `700 ${signFont}px sans-serif`;
    ctx.fillStyle = COLORS.white;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText('BILL', signX + signW / 2, signY + signH * 0.34);
    ctx.fillText('CHANGER', signX + signW / 2, signY + signH * 0.69);
    ctx.restore();

    // Bill acceptor housing on right
    const accX = width * 0.487;
    const accW = width * 0.175;
    const topCapY = height * 0.328;
    const topCapH = height * 0.096;
    const slotY = height * 0.431;
    const lightH = height * 0.267;
    const botCapY = height * 0.698;
    const botCapH = height * 0.096;

    // Top light-grey cap
    drawPolygon(
      ctx,
      [[accX, topCapY], [accX + accW, topCapY], [accX + accW, slotY], [accX, slotY]],
      COLORS.lightGrey,
      COLORS.strokeDark,
      1.2
    );

    // Pale-yellow backlit bill guide window (#FFF2CC)
    drawPolygon(
      ctx,
      [[accX, slotY], [accX + accW, slotY], [accX + accW, slotY + lightH], [accX, slotY + lightH]],
      COLORS.cream,
      COLORS.strokeDark,
      1.2
    );

    // Stylized "ONE DOLLAR" / "1" guide icon inside the yellow backlit window
    ctx.save();
    ctx.beginPath();
    ctx.rect(accX + 1, slotY + 1, accW - 2, lightH - 2);
    ctx.clip();

    // Small "1" badge in upper-right of yellow window
    ctx.beginPath();
    ctx.ellipse(accX + accW * 0.77, slotY + lightH * 0.19, accW * 0.17, lightH * 0.12, 0, 0, Math.PI * 2);
    ctx.fillStyle = '#666666';
    ctx.fill();
    ctx.strokeStyle = '#D9D9D9';
    ctx.lineWidth = 2;
    ctx.stroke();
    ctx.save();
    ctx.translate(accX + accW * 0.77, slotY + lightH * 0.19);
    ctx.rotate(Math.PI / 2);
    ctx.font = `700 ${Math.round(Math.max(10, accW * 0.12))}px Georgia, serif`;
    ctx.fillStyle = COLORS.cream;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText('1', 0, 0);
    ctx.restore();

    // Portrait oval lower-center of yellow window
    ctx.beginPath();
    ctx.ellipse(accX + accW * 0.48, slotY + lightH * 0.88, accW * 0.30, lightH * 0.24, 0, 0, Math.PI * 2);
    ctx.fillStyle = '#666666';
    ctx.fill();
    ctx.beginPath();
    ctx.ellipse(accX + accW * 0.54, slotY + lightH * 0.90, accW * 0.18, lightH * 0.13, 0, 0, Math.PI * 2);
    ctx.fillStyle = COLORS.lightGrey;
    ctx.fill();

    // Vertical "ONE DOLLAR" banner along left edge of yellow window
    const gScrollW = accW * 0.19;
    const gScrollH = lightH * 0.76;
    drawPolygon(
      ctx,
      [[accX + 2, slotY + lightH * 0.20], [accX + 2 + gScrollW, slotY + lightH * 0.20], [accX + 2 + gScrollW, slotY + lightH * 0.20 + gScrollH], [accX + 2, slotY + lightH * 0.20 + gScrollH]],
      '#666666',
      COLORS.strokeDark,
      1
    );
    ctx.save();
    ctx.translate(accX + 2 + gScrollW * 0.5, slotY + lightH * 0.58);
    ctx.rotate(Math.PI / 2);
    ctx.font = `700 ${Math.round(Math.max(9, gScrollW * 0.62))}px 'Roboto Mono', monospace`;
    ctx.fillStyle = COLORS.cream;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText('ONE DOLLAR', 0, 0);
    ctx.restore();
    ctx.restore();

    // Bottom light-grey cap
    drawPolygon(
      ctx,
      [[accX, botCapY], [accX + accW, botCapY], [accX + accW, botCapY + botCapH], [accX, botCapY + botCapH]],
      COLORS.lightGrey,
      COLORS.strokeDark,
      1.2
    );

    // Animated green dollar bill: moves upward, covers the pale yellow light, and slides cleanly into the black slot!
    const billW = accW * 0.78;
    const billH = height * 0.44;
    const billCx = accX + accW * 0.52;
    const startBillY = height * 0.82;
    const endBillY = slotY - billH - 4; // completely fed into the slot by progress = 1
    const billTopY = startBillY + (endBillY - startBillY) * easeInOutQuad(clamp(progress, 0, 1));

    ctx.save();
    // Clip cleanly right at the black slot line so the bill disappears INSIDE the slot
    ctx.beginPath();
    ctx.rect(0, slotY, width, height * 2);
    ctx.clip();
    drawDollarBill(ctx, billCx, billTopY, billW, billH);
    ctx.restore();

    // Thick black horizontal bill slot line (drawn on top so the bill feeds cleanly behind/into it!)
    ctx.save();
    ctx.strokeStyle = '#000000';
    ctx.lineWidth = Math.max(5, height * 0.014);
    ctx.lineCap = 'butt';
    ctx.beginPath();
    ctx.moveTo(accX, slotY);
    ctx.lineTo(accX + accW, slotY);
    ctx.stroke();
    ctx.restore();

    ctx.restore();
  }

  // =========================================================================
  // Cutscene 2 Renderer: 4 Independent Quarters Dropping Into Change Dish
  // =========================================================================
  function createCutscene2Coins() {
    // 4 independent quarter coins that start hidden above the black slot (y = 0.513)
    // and emerge sequentially to bounce & settle inside the grey dispensing dish!
    return [
      { startT: 0.00, x: 0.265, y: 0.42, vx: -0.028, vy: 0.30, targetX: 0.258, targetY: 0.618, angle: -1.45, vAngle: -2.2, landed: false, clinked: false },
      { startT: 0.14, x: 0.312, y: 0.42, vx: -0.012, vy: 0.34, targetX: 0.308, targetY: 0.652, angle: -0.78, vAngle: 1.9, landed: false, clinked: false },
      { startT: 0.28, x: 0.356, y: 0.42, vx: 0.015, vy: 0.32, targetX: 0.358, targetY: 0.642, angle: 1.25, vAngle: -2.6, landed: false, clinked: false },
      { startT: 0.42, x: 0.398, y: 0.42, vx: 0.025, vy: 0.36, targetX: 0.402, targetY: 0.615, angle: 0.72, vAngle: 2.1, landed: false, clinked: false }
    ];
  }

  function computeQuarterPosAt(coin, elapsed) {
    // Independent ballistic drop + single lively bounce inside the semicircular dish
    const localT = elapsed - coin.startT;
    if (localT <= 0) {
      return { visible: false, x: coin.x, y: 0.46, angle: coin.angle };
    }
    const slotY = 0.505;
    const dropDur = 0.34;
    const bounceDur = 0.16;
    if (localT < dropDur) {
      const f = localT / dropDur;
      const y = slotY + (coin.targetY - slotY) * (f * f);
      const x = coin.x + (coin.targetX - coin.x) * f;
      const angle = coin.angle + coin.vAngle * localT;
      return { visible: true, x, y, angle };
    }
    const bT = localT - dropDur;
    if (bT < bounceDur) {
      const bf = bT / bounceDur;
      const bounceH = 0.035 * Math.sin(bf * Math.PI);
      const angle = coin.angle + coin.vAngle * (dropDur + bT * 0.45);
      return { visible: true, x: coin.targetX, y: coin.targetY - bounceH, angle };
    }
    return { visible: true, x: coin.targetX, y: coin.targetY, angle: coin.angle + coin.vAngle * (dropDur + bounceDur * 0.45) };
  }

  function drawCutscene2(ctx, width, height, elapsed, offsetX = 0, offsetY = 0) {
    ctx.save();
    ctx.translate(offsetX, offsetY);

    // Lower half of the same arcade change machine (seamless continuation of Cutscene 1!)
    const cabX = width * 0.024;
    const cabY = -2;
    const cabW = width * 0.799;
    const cabH = height * 0.878 + 2;
    const bezelSide = width * 0.082;
    const bezelBot = height * 0.067;

    // Brown interior faceplate (#783F04)
    drawPolygon(
      ctx,
      [
        [cabX + bezelSide, cabY],
        [cabX + cabW - bezelSide, cabY],
        [cabX + cabW - bezelSide, height * 0.811],
        [cabX + bezelSide, height * 0.811]
      ],
      '#783F04',
      null,
      0
    );

    // Left, right, and bottom grey bezel strips (#EEEEEE)
    ctx.fillStyle = COLORS.lightGrey;
    ctx.fillRect(cabX, cabY, bezelSide, cabH);
    ctx.fillRect(cabX + cabW - bezelSide, cabY, bezelSide, cabH);
    ctx.fillRect(cabX, height * 0.811, cabW, bezelBot);

    // Coin dispensing cup / dish geometry matching Slide 3
    const dishCx = width * 0.332;
    const slotY = height * 0.513;
    const outerR = Math.min(width * 0.156, height * 0.262);
    const innerR = outerR * 0.82;

    // Outer grey semicircular rim (#999999)
    ctx.beginPath();
    ctx.arc(dishCx, slotY, outerR, 0, Math.PI, false);
    ctx.closePath();
    ctx.fillStyle = '#999999';
    ctx.fill();

    // Inner recessed lighter-grey dish bowl (#CCCCCC)
    ctx.beginPath();
    ctx.arc(dishCx, slotY, innerR, 0, Math.PI, false);
    ctx.closePath();
    ctx.fillStyle = '#CCCCCC';
    ctx.fill();
    ctx.strokeStyle = '#783F04';
    ctx.lineWidth = Math.max(2.5, height * 0.006);
    ctx.stroke();

    // 4 independent quarter coins sliding OUT from below the black slot into the dish!
    // Clipped strictly to the dish interior below the slot line so coins are invisible until emerging
    const coins = createCutscene2Coins();
    const coinR = Math.min(width * 0.036, height * 0.060);
    ctx.save();
    ctx.beginPath();
    ctx.arc(dishCx, slotY, innerR - 1, 0, Math.PI, false);
    ctx.closePath();
    ctx.clip();
    for (let i = 0; i < coins.length; i++) {
      const pos = computeQuarterPosAt(coins[i], elapsed);
      if (!pos.visible) continue;
      drawQuarter(ctx, pos.x * width, pos.y * height, coinR, pos.angle);
    }
    ctx.restore();

    // Thick black horizontal coin dispensing slot line (#000000)
    ctx.save();
    ctx.strokeStyle = '#000000';
    ctx.lineWidth = Math.max(5.5, height * 0.015);
    ctx.beginPath();
    ctx.moveTo(dishCx - innerR, slotY);
    ctx.lineTo(dishCx + innerR, slotY);
    ctx.stroke();
    ctx.restore();

    // Grey inverted-trapezoid dispenser hood above the slot (#999999 matching Slide 3)
    const hoodTopY = height * 0.376;
    const hoodBotY = slotY - 2;
    const hoodTopHalfW = width * 0.172;
    const hoodBotHalfW = width * 0.156;
    drawPolygon(
      ctx,
      [
        [dishCx - hoodTopHalfW, hoodTopY],
        [dishCx + hoodTopHalfW, hoodTopY],
        [dishCx + hoodBotHalfW, hoodBotY],
        [dishCx - hoodBotHalfW, hoodBotY]
      ],
      '#999999',
      null,
      0
    );

    ctx.restore();
  }

  // =========================================================================
  // Cutscene 3 Renderer: Coin Door ("INSERT COIN / Push to return") + Quarter
  // =========================================================================
  function drawCutscene3(ctx, width, height, progress, offsetX = 0, offsetY = 0) {
    ctx.save();
    ctx.translate(offsetX, offsetY);

    // Outer salmon-red coin door plate (#E06666 matching Slide 4)
    const plateX = width * 0.319;
    const plateY = height * 0.218;
    const plateW = width * 0.248;
    const plateH = height * 0.529;
    drawPolygon(
      ctx,
      [[plateX, plateY], [plateX + plateW, plateY], [plateX + plateW, plateY + plateH], [plateX, plateY + plateH]],
      COLORS.ghostRed,
      COLORS.strokeDark,
      2
    );

    // Inner black-outlined reject button panel
    const inX = width * 0.339;
    const inY = height * 0.254;
    const inW = width * 0.208;
    const inH = height * 0.457;
    drawPolygon(
      ctx,
      [[inX, inY], [inX + inW, inY], [inX + inW, inY + inH], [inX, inY + inH]],
      COLORS.ghostRed,
      '#000000',
      Math.max(3, height * 0.006)
    );

    // "INSERT COIN" (bold) & "Push to return" (regular) labels (#F3F3F3)
    const textX = width * 0.398;
    const fontSize = Math.round(Math.max(16, Math.min(inW * 0.175, inH * 0.125)));
    ctx.save();
    ctx.fillStyle = '#F3F3F3';
    ctx.textAlign = 'left';
    ctx.textBaseline = 'middle';
    ctx.font = `700 ${fontSize}px sans-serif`;
    ctx.fillText('INSERT', textX, inY + inH * 0.21);
    ctx.fillText('COIN', textX, inY + inH * 0.37);
    ctx.font = `400 ${fontSize}px sans-serif`;
    ctx.fillText('Push to', textX, inY + inH * 0.67);
    ctx.fillText('return', textX, inY + inH * 0.83);
    ctx.restore();

    // Vertical black coin slot line geometry
    const slotX = width * 0.371;
    const slotTopY = height * 0.301;
    const slotBotY = height * 0.671;

    // Quarter coin starts at its current on-slide location and slides cleanly INTO the vertical black coin slot!
    const coinR = Math.min(width * 0.057, height * 0.0955);
    const t = easeInOutQuad(clamp(progress, 0, 1));
    const startCoinX = width * 0.780;
    const endCoinX = slotX - coinR - 4; // completely inside slot by progress = 1
    const coinX = startCoinX + (endCoinX - startCoinX) * t;
    const startCoinY = height * 0.362;
    const endCoinY = height * 0.435;
    const coinY = startCoinY + (endCoinY - startCoinY) * t;
    const coinAngle = 0.785 - progress * 0.95;

    ctx.save();
    // Clip strictly to the right of the vertical coin slot so the coin disappears INSIDE the slot!
    ctx.beginPath();
    ctx.rect(slotX, 0, width * 2, height);
    ctx.clip();
    drawQuarter(ctx, coinX, coinY, coinR, coinAngle);
    ctx.restore();

    // Thick black vertical coin slot bar (drawn on top so coin feeds behind/into it!)
    ctx.save();
    ctx.strokeStyle = '#000000';
    ctx.lineWidth = Math.max(8, width * 0.011);
    ctx.lineCap = 'butt';
    ctx.beginPath();
    ctx.moveTo(slotX, slotTopY);
    ctx.lineTo(slotX, slotBotY);
    ctx.stroke();
    ctx.restore();

    ctx.restore();
  }

  // =========================================================================
  // Cutscene 4 Renderer: Red Plastic "Start" Button + Hidden White Pong Ball
  // =========================================================================
  function drawStartButton(ctx, width, height, pressAmount, buttonOffsetY = 0) {
    const cx = width * 0.445;
    const cy = height * 0.431 + buttonOffsetY;
    const outerR = Math.min(width * 0.124, height * 0.206);
    const innerR = outerR * (0.78 - pressAmount * 0.035);

    ctx.save();

    // Outer red plastic housing ring (#E06666 with black outline)
    ctx.beginPath();
    ctx.arc(cx, cy, outerR, 0, Math.PI * 2);
    ctx.fillStyle = COLORS.ghostRed;
    ctx.fill();
    ctx.strokeStyle = '#000000';
    ctx.lineWidth = Math.max(2, height * 0.004);
    ctx.stroke();

    // Inner circular button cap: darkens smoothly as pressAmount goes 0 -> 1 -> 0
    const rCol = Math.round(224 - pressAmount * 74); // #E0 -> #96
    const gCol = Math.round(102 - pressAmount * 52); // #66 -> #32
    const bCol = Math.round(102 - pressAmount * 52); // #66 -> #32
    ctx.beginPath();
    ctx.arc(cx, cy, innerR, 0, Math.PI * 2);
    ctx.fillStyle = `rgb(${rCol}, ${gCol}, ${bCol})`;
    ctx.fill();
    ctx.strokeStyle = '#000000';
    ctx.lineWidth = Math.max(5, height * 0.011);
    ctx.stroke();

    // White "Start" text on button cap
    const fontSize = Math.round(Math.max(18, innerR * 0.36 * (1 - pressAmount * 0.05)));
    ctx.font = `700 ${fontSize}px 'Roboto Mono', monospace`;
    ctx.fillStyle = COLORS.white;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText('Start', cx, cy + pressAmount * 2);

    ctx.restore();
  }

  function drawCutscene4(ctx, width, height, progress, buttonOffsetY = 0, showBall = true) {
    // White circle underneath the right edge of the Start button (becomes the Pinball ball!)
    if (showBall) {
      const bx = START_BALL_POS.x * width;
      const by = START_BALL_POS.y * height;
      const br = height * START_BALL_RADIUS_NORM;
      ctx.beginPath();
      ctx.arc(bx, by, br, 0, Math.PI * 2);
      ctx.fillStyle = COLORS.white;
      ctx.fill();
      ctx.strokeStyle = COLORS.strokeDark;
      ctx.lineWidth = 1;
      ctx.stroke();
    }

    // Smooth button push & release over the 1-second animation: darken then lighten
    const pressAmount = Math.sin(clamp(progress, 0, 1) * Math.PI);
    drawStartButton(ctx, width, height, pressAmount, buttonOffsetY);
  }

  // =========================================================================
  // Slide 2: Cutscene 1 (2 seconds of animation)
  // =========================================================================
  window.ArcadeMashup.slides.cutscene1 = {
    id: 'cutscene-1',
    title: 'Cutscene 1',
    duration: CUTSCENE1_DURATION_SEC,
    transitionDuration: DEFAULT_TRANSITION_DURATION_SEC,
    stateVarName: null,
    drawCutscene1,

    mount(mainEl) {
      const surface = createHiDPICanvas(mainEl);
      let elapsed = 0;
      let playedSound = false;

      function update(dt) {
        if (!playedSound) {
          playedSound = true;
          sound.beep(220, 0.12, 'sawtooth', 0.03);
        }
        elapsed = Math.min(CUTSCENE1_DURATION_SEC, elapsed + dt);
      }

      function render() {
        const { ctx } = surface;
        const { width, height } = surface.getSize();
        ctx.fillStyle = COLORS.bgMain;
        ctx.fillRect(0, 0, width, height);
        drawCutscene1(ctx, width, height, elapsed / CUTSCENE1_DURATION_SEC, 0);
      }

      return {
        update,
        getProgress() {
          return {
            progress: Math.min(1, elapsed / CUTSCENE1_DURATION_SEC),
            completed: elapsed >= CUTSCENE1_DURATION_SEC
          };
        },
        render,
        unmount() {
          surface.destroy();
        }
      };
    }
  };

  // =========================================================================
  // Slide 3: Cutscene 2
  // =========================================================================
  window.ArcadeMashup.slides.cutscene2 = {
    id: 'cutscene-2',
    title: 'Cutscene 2',
    duration: CUTSCENE_DURATION_SEC,
    transitionDuration: DEFAULT_TRANSITION_DURATION_SEC,
    stateVarName: null,
    drawCutscene2,

    mount(mainEl) {
      const surface = createHiDPICanvas(mainEl);
      let elapsed = 0;
      const clinkTimes = [0.34, 0.48, 0.62, 0.76];
      let nextClinkIdx = 0;

      function update(dt) {
        elapsed = Math.min(CUTSCENE_DURATION_SEC, elapsed + dt);
        while (nextClinkIdx < clinkTimes.length && elapsed >= clinkTimes[nextClinkIdx]) {
          sound.beep(980 + nextClinkIdx * 95, 0.045, 'triangle', 0.04);
          nextClinkIdx += 1;
        }
      }

      function render() {
        const { ctx } = surface;
        const { width, height } = surface.getSize();
        ctx.fillStyle = COLORS.bgMain;
        ctx.fillRect(0, 0, width, height);
        drawCutscene2(ctx, width, height, elapsed, 0, 0);
      }

      return {
        update,
        getProgress() {
          return {
            progress: Math.min(1, elapsed / CUTSCENE_DURATION_SEC),
            completed: elapsed >= CUTSCENE_DURATION_SEC
          };
        },
        render,
        unmount() {
          surface.destroy();
        }
      };
    }
  };

  // =========================================================================
  // Slide 4: Cutscene 3
  // =========================================================================
  window.ArcadeMashup.slides.cutscene3 = {
    id: 'cutscene-3',
    title: 'Cutscene 3',
    duration: CUTSCENE_DURATION_SEC,
    transitionDuration: DEFAULT_TRANSITION_DURATION_SEC,
    stateVarName: null,
    drawCutscene3,

    mount(mainEl) {
      const surface = createHiDPICanvas(mainEl);
      let elapsed = 0;
      let chimed = false;

      function update(dt) {
        elapsed = Math.min(CUTSCENE_DURATION_SEC, elapsed + dt);
        if (!chimed && elapsed >= 0.72) {
          chimed = true;
          sound.beep(880, 0.08, 'square', 0.045);
        }
      }

      function render() {
        const { ctx } = surface;
        const { width, height } = surface.getSize();
        ctx.fillStyle = COLORS.bgMain;
        ctx.fillRect(0, 0, width, height);
        drawCutscene3(ctx, width, height, elapsed / CUTSCENE_DURATION_SEC, 0, 0);
      }

      return {
        update,
        getProgress() {
          return {
            progress: Math.min(1, elapsed / CUTSCENE_DURATION_SEC),
            completed: elapsed >= CUTSCENE_DURATION_SEC
          };
        },
        render,
        unmount() {
          surface.destroy();
        }
      };
    }
  };

  // =========================================================================
  // Slide 5: Cutscene 4
  // =========================================================================
  window.ArcadeMashup.slides.cutscene4 = {
    id: 'cutscene-4',
    title: 'Cutscene 4',
    duration: CUTSCENE_DURATION_SEC,
    transitionDuration: DEFAULT_TRANSITION_DURATION_SEC,
    stateVarName: null,
    START_BALL_POS,
    START_BALL_RADIUS_NORM,
    getBallArcPos,
    drawStartButton,
    drawCutscene4,

    mount(mainEl) {
      const surface = createHiDPICanvas(mainEl);
      let elapsed = 0;
      let clicked = false;

      function update(dt) {
        elapsed = Math.min(CUTSCENE_DURATION_SEC, elapsed + dt);
        if (!clicked && elapsed >= 0.45) {
          clicked = true;
          sound.beep(520, 0.07, 'square', 0.05);
        }
      }

      function render() {
        const { ctx } = surface;
        const { width, height } = surface.getSize();
        ctx.fillStyle = COLORS.bgMain;
        ctx.fillRect(0, 0, width, height);
        drawCutscene4(ctx, width, height, elapsed / CUTSCENE_DURATION_SEC, 0, true);
      }

      return {
        update,
        getProgress() {
          return {
            progress: Math.min(1, elapsed / CUTSCENE_DURATION_SEC),
            completed: elapsed >= CUTSCENE_DURATION_SEC
          };
        },
        render,
        unmount() {
          surface.destroy();
        }
      };
    }
  };

  // =========================================================================
  // Slide 30: Pre-race cutscene (3.0s)
  // Top-down chase: yellow car pursued by 3 red cars through city streets ->
  // rushing through the stadium parking lot -> lining up on the Super Sprint track!
  // =========================================================================
  function drawCutsceneFormulaCar(ctx, cx, cy, size, angleRad, bodyColor) {
    const ss = window.ArcadeMashup.slides && window.ArcadeMashup.slides.superSprint;
    if (ss && typeof ss.drawFormulaCar === 'function') {
      ss.drawFormulaCar(ctx, cx, cy, size, angleRad, bodyColor);
      return;
    }
    ctx.save();
    ctx.translate(cx, cy);
    ctx.rotate(angleRad + Math.PI / 2);
    const halfH = size * 0.48;
    const halfW = size * 0.23;
    drawPolygon(
      ctx,
      [[-halfW * 0.55, -halfH], [halfW * 0.55, -halfH], [halfW * 1.05, halfH], [-halfW * 1.05, halfH]],
      bodyColor,
      COLORS.strokeDark,
      1.0
    );
    ctx.restore();
  }

  function drawParkedLotCar(ctx, cx, cy, w, h, color) {
    drawPolygon(
      ctx,
      [[cx - w / 2, cy - h / 2], [cx + w / 2, cy - h / 2], [cx + w / 2, cy + h / 2], [cx - w / 2, cy + h / 2]],
      color,
      COLORS.strokeDark,
      1.0
    );
    // Windshield strip
    ctx.fillStyle = COLORS.blue4;
    ctx.fillRect(cx - w * 0.34, cy - h * 0.16, w * 0.24, h * 0.32);
  }

  function drawCityAndParkingChase(ctx, width, height, p) {
    // p in [0..0.78]: continuous top-down world scrolling upward as cars speed north
    const scrollFrac = clamp(p / 0.78, 0, 1);
    const camY = scrollFrac * 2.55; // World vertical units (1.0 = 1 screen height; +Y is ahead/north)
    const toScreenY = (worldY) => height * (1.0 - (worldY - camY));

    // Base teal/grass backdrop
    ctx.fillStyle = COLORS.bgMain;
    ctx.fillRect(0, 0, width, height);

    // -----------------------------------------------------------------------
    // Zone A (worldY: -0.2 .. 1.55): City Streets & Blocks
    // -----------------------------------------------------------------------
    const cityYTop = toScreenY(1.55);
    const cityYBot = toScreenY(-0.2);
    if (cityYBot > -50 && cityYTop < height + 50) {
      // Main vertical avenue (#434343 dark gray asphalt)
      const aveL = width * 0.33;
      const aveR = width * 0.67;
      ctx.fillStyle = COLORS.darkGrey;
      ctx.fillRect(aveL, cityYTop, aveR - aveL, cityYBot - cityYTop);

      // Curb edges (#999999)
      ctx.fillStyle = '#999999';
      ctx.fillRect(aveL - 5, cityYTop, 5, cityYBot - cityYTop);
      ctx.fillRect(aveR, cityYTop, 5, cityYBot - cityYTop);

      // Cross-streets at worldY = 0.55 and 1.18
      const crossYs = [0.55, 1.18];
      for (let k = 0; k < crossYs.length; k++) {
        const cy = toScreenY(crossYs[k]);
        const roadH = height * 0.16;
        ctx.fillStyle = COLORS.darkGrey;
        ctx.fillRect(0, cy - roadH / 2, width, roadH);
        ctx.fillStyle = '#999999';
        ctx.fillRect(0, cy - roadH / 2 - 4, aveL, 4);
        ctx.fillRect(aveR, cy - roadH / 2 - 4, width - aveR, 4);
        ctx.fillRect(0, cy + roadH / 2, aveL, 4);
        ctx.fillRect(aveR, cy + roadH / 2, width - aveR, 4);

        // White crosswalk stripes on north/south approaches
        ctx.fillStyle = COLORS.lightGrey;
        for (let s = 0; s < 5; s++) {
          const sx = aveL + (aveR - aveL) * (0.12 + s * 0.18);
          ctx.fillRect(sx, cy - roadH * 0.62, (aveR - aveL) * 0.08, roadH * 0.14);
          ctx.fillRect(sx, cy + roadH * 0.48, (aveR - aveL) * 0.08, roadH * 0.14);
        }
      }

      // Dashed yellow center lane line along main city avenue
      ctx.fillStyle = COLORS.playerYellow;
      for (let wy = -0.1; wy < 1.52; wy += 0.11) {
        const sy = toScreenY(wy);
        if (sy > -20 && sy < height + 20) {
          ctx.fillRect(width * 0.5 - 3, sy - height * 0.032, 6, height * 0.055);
        }
      }

      // Top-down polygonal city building rooftops flanking the avenue
      const buildings = [
        { x: 0.04, y0: 0.02, w: 0.24, h: 0.36, col: COLORS.bgSidebar, roof: '#375A64' },
        { x: 0.72, y0: 0.05, w: 0.23, h: 0.33, col: '#595959', roof: COLORS.bldgBlue },
        { x: 0.05, y0: 0.68, w: 0.23, h: 0.34, col: '#595959', roof: COLORS.bldgMauve },
        { x: 0.72, y0: 0.70, w: 0.24, h: 0.33, col: COLORS.bgSidebar, roof: COLORS.cubeSide },
        { x: 0.05, y0: 1.30, w: 0.23, h: 0.22, col: '#4A636B', roof: COLORS.bldgPink },
        { x: 0.72, y0: 1.30, w: 0.23, h: 0.22, col: '#595959', roof: COLORS.bldgBlue }
      ];
      for (let i = 0; i < buildings.length; i++) {
        const b = buildings[i];
        const bx = b.x * width;
        const bw = b.w * width;
        const byTop = toScreenY(b.y0 + b.h);
        const byBot = toScreenY(b.y0);
        const bh = byBot - byTop;
        if (byBot < -30 || byTop > height + 30) continue;
        drawPolygon(
          ctx,
          [[bx, byTop], [bx + bw, byTop], [bx + bw, byBot], [bx, byBot]],
          b.col,
          COLORS.strokeDark,
          1.5
        );
        // Inner roof ledge & HVAC details
        const pad = Math.min(bw, bh) * 0.14;
        drawPolygon(
          ctx,
          [[bx + pad, byTop + pad], [bx + bw - pad, byTop + pad], [bx + bw - pad, byBot - pad], [bx + pad, byBot - pad]],
          b.roof,
          COLORS.strokeDark,
          1.0
        );
        ctx.fillStyle = COLORS.lightGrey;
        ctx.fillRect(bx + bw * 0.26, byTop + bh * 0.28, bw * 0.16, bh * 0.16);
        ctx.fillRect(bx + bw * 0.56, byTop + bh * 0.52, bw * 0.18, bh * 0.18);
      }
    }

    // -----------------------------------------------------------------------
    // Zone B (worldY: 1.55 .. 3.45): Stadium Parking Lot & Stadium Gate
    // -----------------------------------------------------------------------
    const lotTop = toScreenY(3.35);
    const lotBot = toScreenY(1.55);
    if (lotBot > -50 && lotTop < height + 50) {
      const lotL = width * 0.06;
      const lotR = width * 0.94;
      ctx.fillStyle = COLORS.darkGrey;
      ctx.fillRect(lotL, lotTop, lotR - lotL, lotBot - lotTop);
      ctx.strokeStyle = '#999999';
      ctx.lineWidth = 4;
      ctx.strokeRect(lotL, lotTop, lotR - lotL, lotBot - lotTop);

      // White painted parking stall rows on left and right sides of the central driving aisle
      const stallPalette = [COLORS.blue2, COLORS.blue3, COLORS.lightGrey, COLORS.cubeSide, COLORS.bldgPink];
      const stallRows = [1.72, 1.88, 2.04, 2.20, 2.36, 2.52, 2.68, 2.84];
      const carW = width * 0.068;
      const carH = height * 0.056;
      ctx.strokeStyle = COLORS.white;
      ctx.lineWidth = 2;

      for (let r = 0; r < stallRows.length; r++) {
        const sy = toScreenY(stallRows[r]);
        if (sy < -40 || sy > height + 40) continue;

        // Left parking bays (x = 0.09 .. 0.34)
        ctx.beginPath();
        ctx.moveTo(width * 0.09, sy - carH * 0.65);
        ctx.lineTo(width * 0.33, sy - carH * 0.65);
        ctx.moveTo(width * 0.09, sy + carH * 0.65);
        ctx.lineTo(width * 0.33, sy + carH * 0.65);
        ctx.stroke();

        // Right parking bays (x = 0.67 .. 0.91)
        ctx.beginPath();
        ctx.moveTo(width * 0.67, sy - carH * 0.65);
        ctx.lineTo(width * 0.91, sy - carH * 0.65);
        ctx.moveTo(width * 0.67, sy + carH * 0.65);
        ctx.lineTo(width * 0.91, sy + carH * 0.65);
        ctx.stroke();

        // Parked neutral cars in most stalls
        if (r % 3 !== 1) {
          drawParkedLotCar(ctx, width * 0.16, sy, carW, carH, stallPalette[r % stallPalette.length]);
        }
        if (r % 2 === 0) {
          drawParkedLotCar(ctx, width * 0.27, sy, carW, carH, stallPalette[(r + 2) % stallPalette.length]);
        }
        if (r % 2 === 1) {
          drawParkedLotCar(ctx, width * 0.73, sy, carW, carH, stallPalette[(r + 1) % stallPalette.length]);
        }
        if (r % 3 !== 0) {
          drawParkedLotCar(ctx, width * 0.84, sy, carW, carH, stallPalette[(r + 3) % stallPalette.length]);
        }
      }

      // Landscaped teal divider islands separating rows
      for (const islY of [1.62, 2.96]) {
        const sy = toScreenY(islY);
        if (sy > -40 && sy < height + 40) {
          drawPolygon(
            ctx,
            [[width * 0.10, sy - 10], [width * 0.32, sy - 10], [width * 0.32, sy + 10], [width * 0.10, sy + 10]],
            COLORS.bgMain,
            '#999999',
            2
          );
          drawPolygon(
            ctx,
            [[width * 0.68, sy - 10], [width * 0.90, sy - 10], [width * 0.90, sy + 10], [width * 0.68, sy + 10]],
            COLORS.bgMain,
            '#999999',
            2
          );
        }
      }

      // Stadium outer grandstands & track entry gate at worldY = 3.12 .. 3.55
      const gateY = toScreenY(3.15);
      if (gateY > -height * 0.4 && gateY < height + 80) {
        const standH = height * 0.24;
        // Left & right stadium grandstand roofs flanking the central track entrance tunnel
        drawPolygon(
          ctx,
          [[0, gateY - standH], [width * 0.38, gateY - standH], [width * 0.38, gateY], [0, gateY]],
          COLORS.lightGrey,
          COLORS.strokeDark,
          2
        );
        drawPolygon(
          ctx,
          [[width * 0.62, gateY - standH], [width, gateY - standH], [width, gateY], [width * 0.62, gateY]],
          COLORS.lightGrey,
          COLORS.strokeDark,
          2
        );
        // Overhead Stadium Entrance Archway spanning the open track tunnel
        drawPolygon(
          ctx,
          [[width * 0.34, gateY - standH * 0.62], [width * 0.66, gateY - standH * 0.62], [width * 0.66, gateY - standH * 0.15], [width * 0.34, gateY - standH * 0.15]],
          COLORS.bgSidebar,
          COLORS.playerYellow,
          2.5
        );
        ctx.font = `700 ${Math.round(Math.max(14, width * 0.024))}px 'Roboto Mono', monospace`;
        ctx.fillStyle = COLORS.playerYellow;
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillText('SPEEDWAY', width * 0.5, gateY - standH * 0.38);
      }
    }

    // -----------------------------------------------------------------------
    // 4 Cars speeding north through city & parking lot (Yellow hero + 3 Red pursuers)
    // -----------------------------------------------------------------------
    const carSize = Math.min(width * 0.072, height * 0.095);
    // Hero car weaves dramatically left & right while blasting upward toward the stadium gate
    const weave = Math.sin(p * 14.5) * 0.075 * (1 - clamp((p - 0.62) / 0.16, 0, 1));
    const surgeUp = clamp((p - 0.60) / 0.18, 0, 1);
    const heroX = 0.50 + weave;
    const heroY = 0.38 - surgeUp * 0.34;
    const heroHeading = -Math.PI / 2 + Math.cos(p * 14.5) * 0.24 * (1 - surgeUp);

    // Exhaust / tire smoke puffs behind weaving cars
    ctx.save();
    ctx.fillStyle = 'rgba(238, 238, 238, 0.45)';
    for (let k = 1; k <= 3; k++) {
      const puffX = (heroX - Math.cos(heroHeading) * 0.03 * k + Math.sin(p * 24 + k) * 0.008) * width;
      const puffY = (heroY - Math.sin(heroHeading) * 0.04 * k) * height;
      ctx.beginPath();
      ctx.arc(puffX, puffY, height * (0.009 + k * 0.004), 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.restore();

    // 3 Red pursuit cars chasing right behind in staggered formation
    const pursuers = [
      { dx: -0.075, dy: 0.19, lag: 0.55 },
      { dx: 0.078, dy: 0.22, lag: 0.75 },
      { dx: -0.008, dy: 0.33, lag: 1.05 }
    ];
    for (let i = 0; i < pursuers.length; i++) {
      const pr = pursuers[i];
      const pw = Math.sin(Math.max(0, p * 14.5 - pr.lag)) * 0.068 * (1 - surgeUp);
      const px = 0.50 + pw + pr.dx * (1 - surgeUp * 0.45);
      const py = heroY + pr.dy;
      const pAng = -Math.PI / 2 + Math.cos(Math.max(0, p * 14.5 - pr.lag)) * 0.20 * (1 - surgeUp);
      drawCutsceneFormulaCar(ctx, px * width, py * height, carSize, pAng, COLORS.brightRed);
    }

    // Yellow hero car out front!
    drawCutsceneFormulaCar(ctx, heroX * width, heroY * height, carSize, heroHeading, COLORS.playerLime);
  }

  function drawPreRaceCutscene(ctx, width, height, progress) {
    const p = clamp(progress, 0, 1);

    // Act 1 & 2 (0.00..0.72): City streets -> Stadium parking lot chase
    // Act 3 (0.72..1.00): Burst onto the Super Sprint race track & pull into the exact starting grid!
    const trackEnterT = clamp((p - 0.72) / 0.28, 0, 1);

    if (trackEnterT <= 0.001) {
      drawCityAndParkingChase(ctx, width, height, p);
      return;
    }

    const ss = window.ArcadeMashup.slides && window.ArcadeMashup.slides.superSprint;
    if (ss && typeof ss.createInitialSuperSprintState === 'function' && typeof ss.drawSuperSprintScene === 'function') {
      // Animate the 4 cars sweeping up the right straightaway, around the top-right curve, and onto the exact starting grid!
      const eased = easeInOutQuad(trackEnterT);
      const trackState = ss.createInitialSuperSprintState();
      trackState.raceClock = 4.0; // Hide pre-race stoplight during the cutscene arrival; it appears on the Super Sprint slide!

      // Smooth curved entry paths ending at exact Super Sprint starting grid positions facing Math.PI (LEFT)
      const entryStarts = [
        { x: 0.89, y: 0.42, ctrlX: 0.91, ctrlY: 0.08 },
        { x: 0.89, y: 0.54, ctrlX: 0.90, ctrlY: 0.17 },
        { x: 0.91, y: 0.66, ctrlX: 0.92, ctrlY: 0.18 },
        { x: 0.87, y: 0.74, ctrlX: 0.90, ctrlY: 0.09 }
      ];

      for (let i = 0; i < trackState.cars.length; i++) {
        const car = trackState.cars[i];
        const endX = car.x;
        const endY = car.y;
        const st = entryStarts[i];
        const u = 1 - eased;
        car.x = u * u * st.x + 2 * u * eased * st.ctrlX + eased * eased * endX;
        car.y = u * u * st.y + 2 * u * eased * st.ctrlY + eased * eased * endY;
        // Tangent heading along the quadratic Bezier curve, settling cleanly to Math.PI (LEFT) at eased = 1
        const tx = 2 * u * (st.ctrlX - st.x) + 2 * eased * (endX - st.ctrlX);
        const ty = 2 * u * (st.ctrlY - st.y) + 2 * eased * (endY - st.ctrlY);
        const aspect = width / Math.max(1, height);
        const bezAng = Math.atan2(ty, tx * aspect);
        // Blend smoothly to exact Math.PI in the last 15% as cars line up on the grid
        const settle = clamp((eased - 0.85) / 0.15, 0, 1);
        let dAng = Math.PI - bezAng;
        while (dAng > Math.PI) dAng -= Math.PI * 2;
        while (dAng < -Math.PI) dAng += Math.PI * 2;
        car.angle = bezAng + dAng * settle;
      }

      // Brief smooth blend from stadium gate into the full race track view
      const crossfade = clamp(trackEnterT / 0.22, 0, 1);
      if (crossfade < 1) {
        drawCityAndParkingChase(ctx, width, height, p);
      }
      ss.drawSuperSprintScene(ctx, width, height, trackState, crossfade);
    } else {
      drawCityAndParkingChase(ctx, width, height, p);
    }
  }

  window.ArcadeMashup.slides.preRaceCutscene = {
    id: 'pre-race-cutscene',
    title: 'Pre-race cutscene',
    duration: PRE_RACE_CUTSCENE_DURATION_SEC,
    transitionDuration: DEFAULT_TRANSITION_DURATION_SEC,
    stateVarName: null,
    drawPreRaceCutscene,

    mount(mainEl) {
      const surface = createHiDPICanvas(mainEl);
      let elapsed = 0;
      const cueTimes = [0.15, 0.70, 1.35, 1.95, 2.45];
      const cueFreqs = [320, 420, 360, 520, 440];
      let nextCueIdx = 0;

      function update(dt) {
        elapsed = Math.min(PRE_RACE_CUTSCENE_DURATION_SEC, elapsed + dt);
        while (nextCueIdx < cueTimes.length && elapsed >= cueTimes[nextCueIdx]) {
          sound.beep(cueFreqs[nextCueIdx], 0.08, 'sawtooth', 0.04);
          nextCueIdx += 1;
        }
      }

      function render() {
        const { ctx } = surface;
        const { width, height } = surface.getSize();
        drawPreRaceCutscene(ctx, width, height, elapsed / PRE_RACE_CUTSCENE_DURATION_SEC);
      }

      return {
        update,
        getProgress() {
          return {
            progress: Math.min(1, elapsed / PRE_RACE_CUTSCENE_DURATION_SEC),
            completed: elapsed >= PRE_RACE_CUTSCENE_DURATION_SEC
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
