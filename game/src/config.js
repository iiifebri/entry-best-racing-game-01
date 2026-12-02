// VOLT APEX: every tuning number and colour in one place. The playfield is a fixed
// 1280x720 logical area; the renderer scales it to the window, so no rule below depends
// on the screen size. Values are DESIGN section 2.2 plus Appendix, with QC corrections
// M3-M13 applied (see the notes below each corrected value).

export const FIELD = { width: 1280, height: 720 };

/** The simulation's fixed step, in seconds: 60 updates a second whatever the display's rate. */
export const STEP = 1 / 60;

export const LAP_COUNT = 3;

/** Design target centreline length. track.js scales the spline to this length. */
export const TRACK_LENGTH_PX = 4200;

/**
 * Track segments in race order, lengths from DESIGN. A segment's corner cap is the
 * VOLT speed cap in px/s; multiply by the car's grip. Straights have cap null.
 * Distance 0 is the start of S1; the finish line sits 400 px into S1 (FINISH_DIST).
 * Note: the DESIGN turn angles sum to 510, not 360, so no literal arc turtle can close
 * this loop inside the field. track.js therefore builds a closed Catmull-Rom spline and
 * applies these segment lengths as distance fractions along it, which keeps the lap
 * time derivation, the corner caps and the hairpin position intact.
 */
export const TRACK_SEGMENTS = [
  { name: 'start straight', length: 800, cap: null },
  { name: 'sweeper', length: 283, cap: 220 },
  { name: 'ridge straight', length: 400, cap: null },
  { name: 'kink', length: 157, cap: 200 },
  { name: 'S link', length: 150, cap: null },
  { name: 'S left', length: 126, cap: 170 },
  { name: 'S right', length: 126, cap: 170 },
  { name: 'back straight', length: 700, cap: null },
  { name: 'hairpin', length: 377, cap: 110 },
  { name: 'connector', length: 480, cap: null },
  { name: 'turn 4', length: 314, cap: 190 },
  { name: 'link', length: 425, cap: null },
  // Fix round 1: the old link hid a second 180 degree fold at the top-left
  // corner with no corner cap, so cars entered it at full top speed and could
  // not turn fast enough. The fold is now its own segment, capped at 150.
  // Lengths of link/northwest are measured chords, so the nominal column no
  // longer sums to 4200; the built track is still scaled to exactly 4200.
  { name: 'northwest', length: 235, cap: 150 },
];

export const TRACK_WIDTH_PX = 110;
export const VERGE_PX = 40;
/** Half the asphalt (55) plus the verge (40): the wall sits here. */
export const WALL_LAT = 95;
/** M5: the centreline bounds leave 55 px of grass per side (110 px both sides together). */
export const TRACK_BOUNDS = { x0: 110, x1: 1170, y0: 150, y1: 620 };

/** Distance along the track of the checkered finish line (400 px into S1). */
export const FINISH_DIST = 400;

/** Display km/h = px/s x 0.9. VOLT top 330 px/s reads as 297 km/h. */
export const SPEED_KMH_FACTOR = 0.9;

/**
 * The three player cars. Lap times per QC M3 (recomputed from the DESIGN derivation,
 * order reversed from the DESIGN text): COMET 17.84 s, VOLT 18.02 s, EMBER 18.77 s.
 * The choice is feel, not a dominant pick: the spread is about 0.9 s.
 */
export const CARS = {
  COMET: { top: 300, accel: 260, brake: 420, grip: 1.15, driftFill: 35, length: 46, width: 22, body: '#ff8a3d', outline: '#f2f5f9', cabin: '#3a2410', shape: 'wedge' },
  VOLT: { top: 330, accel: 220, brake: 420, grip: 1.0, driftFill: 50, length: 44, width: 24, body: '#35c8ff', outline: '#ffd166', cabin: '#123043', shape: 'coupe' },
  EMBER: { top: 360, accel: 190, brake: 420, grip: 0.85, driftFill: 65, length: 48, width: 20, body: '#ff5a7a', outline: '#f2f5f9', cabin: '#111111', shape: 'open' },
};

export const BRAKE_DECEL = 420;
export const STEER_RATE = 2.6;
export const STEER_SPEED_FACTOR = 0.45;
export const OFFTRACK_FACTOR = 0.55;
export const SCRAPE_FACTOR = 0.85;
export const REVERSE_MAX = 80;

/**
 * Grid: 2 columns, 3 rows, 90 px apart, behind the finish line. M4: column offsets
 * are -27.5 / +27.5 px from the centreline (55 px apart, 31 px gap between 24 px
 * wide cars), not -55 / +55, which would put cars off the asphalt.
 */
export const GRID = { rows: [310, 220, 130], cols: [-27.5, 27.5] };

export const COUNTDOWN = { lamps: 3, lampSeconds: 0.6, goSeconds: 0.8, lampSize: 36, lampGap: 56, x: 640, y: 280 };
export const JUMP_START = { accelFactor: 0.4, seconds: 1.0 };

export const DRAFT = {
  windowMin: 30, windowMax: 110, lateralMax: 45, topBoost: 1.12,
  meterFill: 40, surgeBoost: 1.20, surgeBoostLap3: 1.25, surgeSeconds: 1.5, points: 60,
};

export const DRIFT = {
  triggerSpeed: 200, maxAngleDeg: 28, bleed: 30, boostThreshold: 50,
  boostTop: 1.10, boostSeconds: 1.0, points: 25, tyreMarkSeconds: 6, meterDecay: 25,
};

export const AI = {
  count: 5,
  baseFactor: [0.94, 0.96, 0.98, 0.97, 0.95],
  lateralOffset: [-30, -15, 0, 15, 30],
  names: ['AXEL', 'NOVA', 'PIKE', 'RUE', 'SOL'],
  colors: ['#f2f5f9', '#ff5a5a', '#35d07a', '#9a6bff', '#4f8cff'],
  types: ['VOLT', 'EMBER', 'COMET', 'VOLT', 'EMBER'],
  lap3Bonus: 0.03,
};

export const RUBBER_BAND = {
  deadZone: 300, aheadCut: 0.12, aheadOver: 4000,
  behindGain: 0.15, behindOver: 3000, min: 0.88, max: 1.15,
};

export const AI_MISTAKE = 0.25;

export const BRAKE_ZONE = { length: 260 };
export const EARLY_BRAKE = {
  windowMin: 200, windowMax: 260, entrySpeedMax: 130,
  points: 40, exitBoost: 1.15, exitSeconds: 1.2, maxPerRace: 3,
};
/** M8: the physics late-brake threshold is 115 px (the stopping distance from 330
 * px/s), not 120 px: at 116-119 px the car can still slow in time, so only a brake
 * started under 115 px before the apex counts as late. */
export const LATE_BRAKE_PX = 115;

export const FINISH_POINTS = [100, 80, 65, 50, 40, 30];
export const OVERTAKE = { points: 10, cooldown: 5 };
export const CLEAN_LAP = { points: 50 };
export const BEST_LAP_BONUS = 30;

export const MINIMAP = { x: 1056, y: 16, w: 200, h: 96, dot: 8 };

/** M7: one pool size, 64, for cars plus particles everywhere (DESIGN section 6 said
 * 96 for particles; 64 is enough and matches section 2.2). Tyre marks keep their
 * own pool of 48. */
export const POOL_SIZE = 64;
export const TYRE_POOL = 48;

export const PALETTE = {
  backdrop: '#0d0f16',
  grass: '#22402a',
  grassDeep: '#1a3321',
  patch: '#6b5a3e',
  asphalt: '#2e3340',
  line: '#e8ecf2',
  gravel: '#6b5a3e',
  barrier: '#e5534b',
  barrierWhite: '#f2f5f9',
  checkerDark: '#111111',
  checkerLight: '#f2f5f9',
  chevron: '#ffb020',
  player: '#35c8ff',
  gold: '#ffd166',
  cyan: '#4fc3f7',
  orange: '#ff8a3d',
  green: '#35d07a',
  red: '#ff5a5a',
  panel: '#1c2233',
  panelBorder: '#2e3752',
  pill: '#12172a',
  text: '#f2f5f9',
  /** M10: the starter muted #8b93a3 is 3.71:1 on grass, under the 4.5:1 floor for
   * small text. This lighter muted clears the floor on grass and asphalt. */
  muted: '#c3c9d4',
  smoke: '#dfe6f2',
  dust: '#6b5a3e',
  mark: '#111111',
};

export const FONT = 'system-ui, -apple-system, "Segoe UI", sans-serif';

/** Where the best score is kept between visits (this browser only). */
export const BEST_KEY = 'volt-apex.best';
export const MUTE_KEY = 'volt-apex.muted';
