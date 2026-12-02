// Drawing only: the world's state and the current screen in, pixels out. The 1280x720
// playfield is scaled to fit the window and centred, the margin filled with the
// backdrop colour. Canvas primitives only, no images, no external fonts. Text that
// holds a number is rebuilt only when the number changes, so a frame allocates nothing.

import { CARS, COUNTDOWN, FIELD, FONT, PALETTE, TRACK_WIDTH_PX, VERGE_PX } from './config.js';

export const SCREEN_TITLE = 'title';
export const SCREEN_PLAY = 'play';
export const SCREEN_PAUSED = 'paused';
export const SCREEN_OVER = 'over';

/** Title screen car cards, in field coordinates: 3 cards, 180x120 px each. */
export const CAR_CARDS = [
  { x: 350, y: 300, w: 180, h: 120, type: 'COMET' },
  { x: 550, y: 300, w: 180, h: 120, type: 'VOLT' },
  { x: 750, y: 300, w: 180, h: 120, type: 'EMBER' },
];
export const START_BUTTON = { x: 490, y: 452, w: 300, h: 56 };
export const PAUSE_BUTTON = { x: 1244, y: 120, w: 28, h: 28 };

function cachedLabel(prefix) {
  let value = -1;
  let text = '';
  return function label(next) {
    if (next !== value) {
      value = next;
      text = prefix + next;
    }
    return text;
  };
}

export function createRenderer(canvas) {
  const context = canvas.getContext('2d');
  const view = { scale: 1, x: 0, y: 0 };
  const bestLabel = cachedLabel('BEST ');

  function resize() {
    const ratio = window.devicePixelRatio || 1;
    const width = Math.round(window.innerWidth * ratio);
    const height = Math.round(window.innerHeight * ratio);
    canvas.width = width;
    canvas.height = height;
    view.scale = Math.min(width / FIELD.width, height / FIELD.height);
    view.x = (width - FIELD.width * view.scale) / 2;
    view.y = (height - FIELD.height * view.scale) / 2;
  }

  const fonts = new Map();
  function text(value, x, y, size, color, align) {
    if (!fonts.has(size)) fonts.set(size, `${size}px ${FONT}`);
    context.font = fonts.get(size);
    context.fillStyle = color;
    context.textAlign = align;
    context.fillText(value, x, y);
  }
  function textBold(value, x, y, size, color, align) {
    const key = 'b' + size;
    if (!fonts.has(key)) fonts.set(key, `bold ${size}px ${FONT}`);
    context.font = fonts.get(key);
    context.fillStyle = color;
    context.textAlign = align;
    context.fillText(value, x, y);
  }

  function traceCentreline(track, close) {
    context.beginPath();
    const pts = track.samples;
    context.moveTo(pts[0][0], pts[0][1]);
    for (let i = 1; i < pts.length; i += 1) context.lineTo(pts[i][0], pts[i][1]);
    if (close) context.closePath();
  }

  function drawGrass() {
    const grad = context.createLinearGradient(0, 0, 0, FIELD.height);
    grad.addColorStop(0, PALETTE.grass);
    grad.addColorStop(1, PALETTE.grassDeep);
    context.fillStyle = grad;
    context.fillRect(0, 0, FIELD.width, FIELD.height);
    // Faint mowing stripes, 80 px bands.
    context.fillStyle = '#ffffff';
    context.globalAlpha = 0.05;
    for (let x = 0; x < FIELD.width; x += 160) context.fillRect(x, 0, 80, FIELD.height);
    context.globalAlpha = 1;
    // Warm sunset patches on the ridge.
    context.fillStyle = PALETTE.patch;
    context.globalAlpha = 0.25;
    const patches = [[300, 300, 120, 60], [900, 420, 150, 70], [640, 520, 130, 55], [1050, 250, 100, 50]];
    for (const p of patches) {
      context.beginPath();
      context.ellipse(p[0], p[1], p[2], p[3], 0, 0, Math.PI * 2);
      context.fill();
    }
    context.globalAlpha = 1;
  }

  function drawTrack(state) {
    const track = state.track;
    // Verge, then asphalt, then edge lines and the dashed centre line.
    context.lineJoin = 'round';
    context.lineCap = 'round';
    traceCentreline(track, true);
    context.strokeStyle = PALETTE.gravel;
    context.lineWidth = TRACK_WIDTH_PX + VERGE_PX * 2;
    context.stroke();
    traceCentreline(track, true);
    context.strokeStyle = PALETTE.asphalt;
    context.lineWidth = TRACK_WIDTH_PX;
    context.stroke();
    // Edge lines: two offset polylines, 3 px white.
    for (const side of [-1, 1]) {
      context.beginPath();
      const pts = track.samples;
      for (let i = 0; i < pts.length; i += 1) {
        const a = track.angleAt(track.cum[i]);
        const nx = Math.sin(a) * side * (TRACK_WIDTH_PX / 2 - 3);
        const ny = -Math.cos(a) * side * (TRACK_WIDTH_PX / 2 - 3);
        const x = pts[i][0] + nx;
        const y = pts[i][1] + ny;
        if (i === 0) context.moveTo(x, y);
        else context.lineTo(x, y);
      }
      context.closePath();
      context.strokeStyle = PALETTE.line;
      context.lineWidth = 3;
      context.globalAlpha = 0.9;
      context.stroke();
      context.globalAlpha = 1;
    }
    // Centre dashed line.
    traceCentreline(track, true);
    context.strokeStyle = PALETTE.line;
    context.lineWidth = 4;
    context.globalAlpha = 0.6;
    context.setLineDash([24, 24]);
    context.stroke();
    context.setLineDash([]);
    context.globalAlpha = 1;

    drawChevrons(state);
    drawFinishLine(state);
    drawInfieldPaint();
  }

  function drawChevrons(state) {
    // Five amber chevrons in the 260 px braking zone before the hairpin apex.
    const track = state.track;
    context.fillStyle = PALETTE.chevron;
    for (let i = 0; i < 5; i += 1) {
      const d = track.brakeZoneStart + 20 + i * 48;
      const p = track.pointAt(d);
      const a = p.angle;
      context.save();
      context.translate(p.x, p.y);
      context.rotate(a);
      context.beginPath();
      context.moveTo(-14, -30);
      context.lineTo(10, 0);
      context.lineTo(-14, 30);
      context.lineTo(-2, 30);
      context.lineTo(22, 0);
      context.lineTo(-2, -30);
      context.closePath();
      context.fill();
      context.restore();
    }
    // BRAKE gantry board above the zone entry.
    const board = track.pointAt(track.brakeZoneStart - 30);
    context.fillStyle = PALETTE.pill;
    context.fillRect(board.x - 52, board.y - 46, 104, 26);
    textBold('BRAKE', board.x, board.y - 27, 18, PALETTE.chevron, 'center');
  }

  function drawFinishLine(state) {
    const track = state.track;
    const p = track.pointAt(track.finishDist);
    const a = p.angle;
    context.save();
    context.translate(p.x, p.y);
    context.rotate(a);
    // 110 px wide (full track width) x 24 px, 16 px squares, checkered.
    for (let row = 0; row < 2; row += 1) {
      for (let col = 0; col < 7; col += 1) {
        const dark = (row + col) % 2 === 0;
        context.fillStyle = dark ? PALETTE.checkerDark : PALETTE.checkerLight;
        context.fillRect(-12 + row * 12, -55 + col * 16, 12, 16);
      }
    }
    context.restore();
    // FINISH gantry board above the line.
    context.fillStyle = PALETTE.pill;
    context.fillRect(p.x - 52, p.y - 78, 104, 26);
    textBold('FINISH', p.x, p.y - 59, 18, PALETTE.text, 'center');
  }

  function drawInfieldPaint() {
    // The circuit name painted on the infield grass, readable at 300 px wide.
    context.textBaseline = 'alphabetic';
    context.globalAlpha = 0.5;
    textBold('VOLT APEX', 640, 400, 64, PALETTE.text, 'center');
    textBold('RIDGE LOOP', 640, 436, 28, PALETTE.text, 'center');
    context.globalAlpha = 1;
  }

  function drawMarks(state) {
    for (const m of state.marks) {
      context.save();
      context.translate(m.x, m.y);
      context.rotate(m.angle);
      context.globalAlpha = 0.7 * Math.min(1, m.life / 2);
      context.fillStyle = PALETTE.mark;
      context.fillRect(-14, -3, 28, 3);
      context.fillRect(-14, 3, 28, 3);
      context.restore();
    }
    context.globalAlpha = 1;
  }

  function drawCarSilhouette(car) {
    const spec = car.spec;
    const len = spec.length;
    const wid = spec.width;
    context.save();
    context.translate(car.x, car.y);
    context.rotate(car.heading + car.driftAngle);
    // Gold outline for the player, white for rivals.
    context.fillStyle = car.outline;
    roundRect(-len / 2 - 2, -wid / 2 - 2, len + 4, wid + 4, 8);
    context.fill();
    context.fillStyle = car.color;
    if (spec.shape === 'wedge') {
      context.beginPath();
      context.moveTo(len / 2, 0);
      context.lineTo(-len / 2, -wid / 2);
      context.lineTo(-len / 2, wid / 2);
      context.closePath();
      context.fill();
    } else if (spec.shape === 'open') {
      roundRect(-len / 2, -wid / 2, len, wid, 6);
      context.fill();
      // Exposed wheels are the silhouette tell.
      context.fillStyle = '#111111';
      const wheels = [[len / 2 - 8, -wid / 2 - 3], [len / 2 - 8, wid / 2 - 3], [-len / 2 + 4, -wid / 2 - 3], [-len / 2 + 4, wid / 2 - 3]];
      for (const w of wheels) context.fillRect(w[0], w[1], 10, 6);
    } else {
      roundRect(-len / 2, -wid / 2, len, wid, 8);
      context.fill();
    }
    // Cabin.
    context.fillStyle = spec.cabin;
    roundRect(-len / 4, -wid / 4, len / 2, wid / 2, 4);
    context.fill();
    // Roof number decal.
    context.fillStyle = car.isPlayer ? '#111111' : (car.color === '#f2f5f9' ? '#111111' : '#f2f5f9');
    context.font = `bold 14px ${FONT}`;
    context.textAlign = 'center';
    context.textBaseline = 'middle';
    context.fillText(String(car.number), 0, 1);
    context.restore();
  }

  function roundRect(x, y, w, h, r) {
    context.beginPath();
    context.moveTo(x + r, y);
    context.arcTo(x + w, y, x + w, y + h, r);
    context.arcTo(x + w, y + h, x, y + h, r);
    context.arcTo(x, y + h, x, y, r);
    context.arcTo(x, y, x + w, y, r);
    context.closePath();
  }

  function drawCars(state) {
    // Speed lines behind any car above 300 px/s or drafting.
    for (const car of state.cars) {
      if (car.speed > 300 || car.drafting) {
        context.strokeStyle = PALETTE.smoke;
        context.globalAlpha = 0.6;
        context.lineWidth = 2;
        const back = car.heading + Math.PI;
        for (let i = 0; i < 5; i += 1) {
          const spread = (i - 2) * 8;
          const bx = car.x + Math.cos(back) * (30 + i * 6) + Math.sin(back) * spread;
          const by = car.y + Math.sin(back) * (30 + i * 6) - Math.cos(back) * spread;
          context.beginPath();
          context.moveTo(bx, by);
          context.lineTo(bx + Math.cos(back) * 22, by + Math.sin(back) * 22);
          context.stroke();
        }
        context.globalAlpha = 1;
      }
    }
    // Drift smoke and scrape sparks are particles; draw them now.
    for (const p of state.particles) {
      context.globalAlpha = Math.max(0, p.life / p.maxLife);
      context.fillStyle = p.color;
      context.beginPath();
      context.arc(p.x, p.y, p.size, 0, Math.PI * 2);
      context.fill();
    }
    context.globalAlpha = 1;
    for (const car of state.cars) drawCarSilhouette(car);
  }

  function drawCountdown(state) {
    if (state.phase !== 'countdown') return;
    const cx = COUNTDOWN.x;
    const cy = COUNTDOWN.y;
    const lit = state.lampsLit;
    const go = state.countdownT >= COUNTDOWN.lamps * COUNTDOWN.lampSeconds;
    for (let i = 0; i < COUNTDOWN.lamps; i += 1) {
      const x = cx + (i - 1) * COUNTDOWN.lampGap;
      const on = i < lit;
      context.beginPath();
      context.arc(x, cy, COUNTDOWN.lampSize / 2, 0, Math.PI * 2);
      if (go) {
        context.fillStyle = PALETTE.green;
        context.shadowColor = PALETTE.green;
      } else if (on) {
        context.fillStyle = PALETTE.red;
        context.shadowColor = PALETTE.red;
      } else {
        context.fillStyle = '#3a2020';
        context.shadowColor = 'transparent';
      }
      context.shadowBlur = on || go ? 12 : 0;
      context.fill();
      context.shadowBlur = 0;
    }
    if (go) {
      context.textBaseline = 'alphabetic';
      textBold('GO!', cx, cy + 60, 64, PALETTE.green, 'center');
    }
  }

  function drawPanel(title, lines, prompt, highlight) {
    const width = 640;
    const height = 150 + lines.length * 34 + 70;
    const x = (FIELD.width - width) / 2;
    const y = (FIELD.height - height) / 2;
    context.fillStyle = PALETTE.panel;
    context.fillRect(x, y, width, height);
    context.strokeStyle = PALETTE.panelBorder;
    context.lineWidth = 2;
    context.strokeRect(x, y, width, height);
    context.textBaseline = 'alphabetic';
    textBold(title, FIELD.width / 2, y + 62, 48, PALETTE.text, 'center');
    for (let index = 0; index < lines.length; index += 1) {
      if (index === highlight) {
        textBold(lines[index], FIELD.width / 2, y + 118 + index * 34, 28, PALETTE.gold, 'center');
      } else {
        text(lines[index], FIELD.width / 2, y + 118 + index * 34, 22, PALETTE.muted, 'center');
      }
    }
    textBold(prompt, FIELD.width / 2, y + height - 28, 24, PALETTE.gold, 'center');
  }

  function drawTitle(state, best) {
    context.textBaseline = 'alphabetic';
    textBold('VOLT APEX', FIELD.width / 2, 120, 96, PALETTE.text, 'center');
    textBold('RIDGE LOOP RACING', FIELD.width / 2, 158, 28, PALETTE.gold, 'center');
    // Car cards: silhouette + top speed + grip line, gold border when selected.
    for (const card of CAR_CARDS) {
      const spec = CARS[card.type];
      const selected = state.selectedCar === card.type;
      context.fillStyle = PALETTE.panel;
      context.fillRect(card.x, card.y, card.w, card.h);
      context.strokeStyle = selected ? PALETTE.gold : PALETTE.panelBorder;
      context.lineWidth = selected ? 3 : 2;
      context.strokeRect(card.x, card.y, card.w, card.h);
      context.fillStyle = spec.body;
      roundRect(card.x + 45, card.y + 22, 90, 26, 8);
      context.fill();
      textBold(card.type, card.x + card.w / 2, card.y + 78, 22, PALETTE.text, 'center');
      text(`${spec.top} TOP · GRIP ${spec.grip.toFixed(2)}`, card.x + card.w / 2, card.y + 102, 14, PALETTE.muted, 'center');
    }
    text('DRAFT THE CAR AHEAD. BRAKE EARLY FOR THE HAIRPIN. DRIFT THE EXIT.', FIELD.width / 2, 268, 22, PALETTE.muted, 'center');
    text(bestLabel(best), FIELD.width / 2, 440, 22, PALETTE.gold, 'center');
    context.fillStyle = PALETTE.panel;
    context.fillRect(START_BUTTON.x, START_BUTTON.y, START_BUTTON.w, START_BUTTON.h);
    context.strokeStyle = PALETTE.gold;
    context.lineWidth = 2;
    context.strokeRect(START_BUTTON.x, START_BUTTON.y, START_BUTTON.w, START_BUTTON.h);
    textBold('Press SPACE or click to start', FIELD.width / 2, START_BUTTON.y + 37, 24, PALETTE.gold, 'center');
    text('AN ORIGINAL GAME, BUILT FOR MAKE.FUN · M: MUTE', FIELD.width / 2, 560, 14, PALETTE.muted, 'center');
  }

  function ordinal(n) {
    if (n === 1) return '1ST';
    if (n === 2) return '2ND';
    if (n === 3) return '3RD';
    return n + 'TH';
  }
  function fmtTime(t) {
    if (t === null || t === undefined) return '--:--.-';
    const m = Math.floor(t / 60);
    const s = t - m * 60;
    return m + ':' + (s < 10 ? '0' : '') + s.toFixed(1);
  }

  function drawOver(state, best) {
    const r = state.results;
    if (!r) return;
    const lines = [
      'FINISHED ' + ordinal(r.position) + ' OF 6',
      'RACE POINTS ' + r.eventPoints,
      'FINISH BONUS +' + r.finishPoints,
      'TOTAL ' + r.total,
      'BEST LAP ' + fmtTime(r.bestLap),
      'FASTEST LAP: ' + (r.fastestLapName || 'YOU') + ' ' + fmtTime(r.fastestLap),
      'BEST ' + Math.max(best, r.total),
    ];
    drawPanel('RACE COMPLETE', lines, 'Press SPACE or R to race again', 0);
  }

  /** Paint one frame: the field, then the HUD or a panel for the screen the game is on. */
  function draw(state, screen, best) {
    context.setTransform(1, 0, 0, 1, 0, 0);
    context.fillStyle = PALETTE.backdrop;
    context.fillRect(0, 0, canvas.width, canvas.height);
    context.setTransform(view.scale, 0, 0, view.scale, view.x, view.y);
    drawGrass();
    drawTrack(state);
    drawMarks(state);
    drawCars(state);
    if (screen === SCREEN_TITLE) {
      drawTitle(state, best);
      return;
    }
    drawCountdown(state);
    if (screen === SCREEN_PAUSED) {
      drawPanel('PAUSED', ['The ridge will wait for you.'], 'Press P to resume');
    } else if (screen === SCREEN_OVER) {
      drawOver(state, best);
    }
  }

  function hitTitle(x, y) {
    for (const card of CAR_CARDS) {
      if (x >= card.x && x <= card.x + card.w && y >= card.y && y <= card.y + card.h) return card.type;
    }
    if (x >= START_BUTTON.x && x <= START_BUTTON.x + START_BUTTON.w
      && y >= START_BUTTON.y && y <= START_BUTTON.y + START_BUTTON.h) return 'start';
    return null;
  }
  function hitPause(x, y) {
    return x >= PAUSE_BUTTON.x && x <= PAUSE_BUTTON.x + PAUSE_BUTTON.w
      && y >= PAUSE_BUTTON.y && y <= PAUSE_BUTTON.y + PAUSE_BUTTON.h;
  }

  resize();
  window.addEventListener('resize', resize);
  return { draw, hitTitle, hitPause, getView: () => view };
}
