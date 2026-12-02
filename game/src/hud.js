// Everything that is interface, nothing that is road: wordmark, SPEED, TIME, LAP,
// POSITION, MINIMAP, DRAFT and DRIFT meters, BEST LAP, SOUND state, floating texts
// and the FINAL LAP banner. Drawn after the renderer, in the same field transform.

import { FIELD, FONT, MINIMAP, PALETTE, SPEED_KMH_FACTOR } from './config.js';

function ordinal(n) {
  if (n === 1) return '1ST';
  if (n === 2) return '2ND';
  if (n === 3) return '3RD';
  return n + 'TH';
}
function fmtTime(t) {
  if (t === null || t === undefined) return '0:00.0';
  const m = Math.floor(t / 60);
  const s = t - m * 60;
  return m + ':' + (s < 10 ? '0' : '') + s.toFixed(1);
}

export function createHud(canvas) {
  const context = canvas.getContext('2d');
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
  function measure(value, size, bold) {
    const key = (bold ? 'b' : '') + size;
    if (!fonts.has(key)) fonts.set(key, `${bold ? 'bold ' : ''}${size}px ${FONT}`);
    context.font = fonts.get(key);
    return context.measureText(value).width;
  }

  function drawMinimap(state) {
    const track = state.track;
    const b = track.bounds;
    const sx = MINIMAP.w / (b.x1 - b.x0);
    const sy = MINIMAP.h / (b.y1 - b.y0);
    const s = Math.min(sx, sy);
    const ox = MINIMAP.x + (MINIMAP.w - (b.x1 - b.x0) * s) / 2;
    const oy = MINIMAP.y + (MINIMAP.h - (b.y1 - b.y0) * s) / 2;
    const px = (x) => ox + (x - b.x0) * s;
    const py = (y) => oy + (y - b.y0) * s;
    context.beginPath();
    const pts = track.samples;
    context.moveTo(px(pts[0][0]), py(pts[0][1]));
    for (let i = 1; i < pts.length; i += 1) context.lineTo(px(pts[i][0]), py(pts[i][1]));
    context.closePath();
    context.strokeStyle = PALETTE.text;
    context.globalAlpha = 0.55;
    context.lineWidth = 6;
    context.stroke();
    context.globalAlpha = 1;
    // Finish tick at the checkered line.
    const f = track.pointAt(track.finishDist);
    context.strokeStyle = PALETTE.text;
    context.lineWidth = 3;
    context.beginPath();
    context.moveTo(px(f.x) - 5, py(f.y));
    context.lineTo(px(f.x) + 5, py(f.y));
    context.stroke();
    // Six dots: the player gold, the rivals white.
    for (const car of state.cars) {
      context.fillStyle = car.isPlayer ? PALETTE.gold : PALETTE.text;
      context.beginPath();
      context.arc(px(car.x), py(car.y), MINIMAP.dot / 2, 0, Math.PI * 2);
      context.fill();
    }
  }

  /** Paint the HUD for one frame. `view` is the renderer's { scale, x, y }. */
  function draw(state, screen, best, muted, view) {
    context.setTransform(view.scale, 0, 0, view.scale, view.x, view.y);
    context.textBaseline = 'top';
    const player = state.player;
    const speedKmh = Math.round(Math.abs(player.speed) * SPEED_KMH_FACTOR);
    const drafting = player.drafting || player.surge > 0;

    // Wordmark, top centre.
    textBold('VOLT APEX', FIELD.width / 2, 14, 16, PALETTE.gold, 'center');
    // SPEED: the biggest number on the screen, gold while slipstreaming.
    const speedText = String(speedKmh);
    const unitW = measure('km/h', 20, false);
    const numW = measure(speedText, 56, true);
    const totalW = numW + 8 + unitW;
    const startX = FIELD.width / 2 - totalW / 2;
    textBold(speedText, startX, 30, 56, drafting ? PALETTE.gold : PALETTE.text, 'left');
    text('km/h', startX + numW + 8, 58, 20, PALETTE.muted, 'left');
    // TIME under the speed.
    text('TIME ' + fmtTime(state.time), FIELD.width / 2, 96, 20, PALETTE.muted, 'center');
    // LAP and POSITION, top left.
    textBold('LAP ' + Math.min(player.lap, 3) + '/3', 24, 14, 32, PALETTE.text, 'left');
    text('RIDGE LOOP', 24, 52, 12, PALETTE.muted, 'left');
    const posText = ordinal(player.rank);
    textBold(posText, 24, 68, 40, PALETTE.gold, 'left');
    text('OF 6', 24 + measure(posText, 40, true) + 10, 82, 20, PALETTE.muted, 'left');
    drawMinimap(state);

    // DRAFT meter, bottom centre.
    const draftX0 = 480;
    const draftW = 320;
    const draftY = 690;
    text('DRAFT', FIELD.width / 2, 668, 14, PALETTE.muted, 'center');
    context.strokeStyle = PALETTE.muted;
    context.lineWidth = 1;
    context.strokeRect(draftX0, draftY, draftW, 14);
    if (player.draftMeter > 0) {
      context.fillStyle = player.draftMeter >= 100 || player.surge > 0 ? PALETTE.gold : PALETTE.cyan;
      context.fillRect(draftX0 + 1, draftY + 1, (draftW - 2) * Math.min(1, player.draftMeter / 100), 12);
    }
    if (player.surge > 0) {
      textBold('SLIPSTREAM +' + (player.lap >= 3 ? '25%' : '20%'), FIELD.width / 2, 640, 18, PALETTE.gold, 'center');
    } else if (player.draftMeter >= 99) {
      textBold('SLIPSTREAM READY', FIELD.width / 2, 640, 18, PALETTE.gold, 'center');
    }
    // DRIFT meter, directly above DRAFT.
    if (player.drifting || player.driftMeter > 0) {
      const driftX0 = 520;
      const driftW = 240;
      const driftY = 652;
      text('DRIFT', driftX0 - 8, driftY - 2, 12, PALETTE.muted, 'right');
      context.strokeStyle = PALETTE.muted;
      context.strokeRect(driftX0, driftY, driftW, 10);
      context.fillStyle = PALETTE.orange;
      context.fillRect(driftX0 + 1, driftY + 1, (driftW - 2) * Math.min(1, player.driftMeter / 100), 8);
    }
    // BEST LAP and the lap 1 hint, bottom left.
    text('BEST LAP ' + fmtTime(state.bestLap), 24, 672, 18, PALETTE.text, 'left');
    if (player.lap === 1 && state.phase === 'race') {
      text('SPACE DRIFT - BRAKE AT THE CHEVRONS', 24, 696, 14, PALETTE.muted, 'left');
    }
    // Sound state, bottom right.
    text(muted ? 'SOUND OFF' : 'SOUND ON', FIELD.width - 24, 690, 14, PALETTE.muted, 'right');
    // Pause button, top right just below the minimap.
    context.fillStyle = PALETTE.panel;
    context.fillRect(1244, 120, 28, 28);
    context.strokeStyle = PALETTE.panelBorder;
    context.strokeRect(1244, 120, 28, 28);
    context.fillStyle = PALETTE.text;
    context.fillRect(1253, 128, 4, 12);
    context.fillRect(1261, 128, 4, 12);

    // Floating texts at their event positions.
    for (const f of state.floats) {
      context.globalAlpha = Math.max(0, Math.min(1, f.life / 0.5));
      textBold(f.text, f.x, f.y, 22, f.color, 'center');
    }
    context.globalAlpha = 1;
    // FINAL LAP banner, centre.
    if (state.bannerT > 0 && state.banner === 'FINAL LAP') {
      context.globalAlpha = Math.min(1, state.bannerT / 0.5);
      textBold('FINAL LAP', FIELD.width / 2, 300, 44, PALETTE.gold, 'center');
      text('LAST CHANCE TO PASS', FIELD.width / 2, 352, 20, PALETTE.muted, 'center');
      context.globalAlpha = 1;
    }
  }

  return { draw };
}
