import { clamp } from '../scene/vecteurs.js';

export const adventStorageKey = 'chalets-advent-v1';

// Lit aussi les sauvegardes des anciennes versions à une seule cassette.
export function createCalendarSave({
  scene,
  dayHintDemo,
  playlistTapePosition,
  mergeSnowRange,
  tapeStickerFaces,
  overTapeLid,
  stickerFits,
  stickerSpaceOccupied,
}) {
  // La progression et les autocollants sont enregistrés pour chaque mode.
  const advent = {
    mode: 'dated',
    open: 0,
    queued: 0,
    sticker: 0,
    chapter: 0,
    tapeEnd: false,
    tapeProgress: 0,
    tapePosition: 0,
    afterOpen: null,
    snowRanges: [],
    openedDays: new Set(),
    marks: new Map(),
    placing: null,
    reveal: null,
    awaitingTape: null,
    resume: Object.create(null),
  };
  const tapeSaves = { dated: {}, free: {} };
  function loadAdventTape(saved) {
    advent.snowRanges = [];
    advent.sticker = 0;
    advent.marks = new Map();
    advent.resume = Object.create(null);
    advent.tapePosition = 0;
    advent.tapeProgress = 0;
    const length = playlistTapePosition(24, Infinity);
    if (Array.isArray(saved.snowRanges)) {
      for (const range of saved.snowRanges) {
        if (Array.isArray(range) && range.length === 2 && range.every(Number.isFinite))
          mergeSnowRange(clamp(range[0], 0, length), clamp(range[1], 0, length));
      }
    }
    if (Number.isInteger(saved.sticker) && saved.sticker >= 1 && saved.sticker <= 24)
      advent.sticker = saved.sticker;
    const [width, , depth] = scene.tv.tapeDimensions;
    for (let day = 1; day <= 24; day++) {
      const mark = saved.marks?.[day];
      if (Array.isArray(mark) && Number.isFinite(mark[0]) && Number.isFinite(mark[1])) {
        // Les premières sauvegardes n’enregistraient que deux coordonnées, sur le dessus de la cassette.
        const seat =
          mark.length === 2
            ? [
                clamp(mark[0], -width * 0.5 + 0.12, width * 0.5 - 0.12),
                clamp(mark[1], -depth * 0.5 + 0.105, depth * 0.5 - 0.105),
              ]
            : mark;
        const face = seat[2] ?? 'top';
        const known =
          Object.hasOwn(tapeStickerFaces, face) &&
          face !== 'lid' &&
          ((mark.length === 2 && !overTapeLid(seat)) ||
            mark.length === 3 ||
            (mark.length === 4 && Number.isFinite(mark[3])) ||
            (mark.length === 5 && Number.isFinite(mark[3]) && [0.55, 0.66].includes(mark[4])));
        const prior = [
          seat[0],
          seat[1],
          face,
          seat[3] ?? 0,
          face === 'top' || face === 'bottom' ? 0.66 : 0.55,
        ];
        const available = [seat, prior].find(
          (position) => known && stickerFits(position, day) && !stickerSpaceOccupied(position, day)
        );
        if (available) advent.marks.set(day, available);
        else {
          if (advent.sticker === day) advent.sticker = 0;
        }
      }
      const position = saved.resume?.[day];
      if (Number.isFinite(position) && position >= 0) advent.resume[day] = position;
    }
    if (Number.isFinite(saved.tapePosition) && saved.tapePosition >= 0)
      advent.tapePosition = saved.tapePosition;
    else {
      const day = Math.max(0, ...Object.keys(advent.resume).map(Number));
      if (day) advent.tapePosition = playlistTapePosition(day, advent.resume[day] || Infinity) ?? 0;
    }
    if (Number.isFinite(saved.tapeProgress)) advent.tapeProgress = clamp(saved.tapeProgress, 0, 1);
    else {
      const last = Math.max(0, ...Object.keys(advent.resume).map(Number));
      if (last) advent.tapeProgress = (last - (advent.resume[last] > 0 ? 0.5 : 0)) / 24;
    }
    if (advent.sticker && !advent.marks.has(advent.sticker)) advent.marks.set(advent.sticker, [0, 0.23]);
  }
  function restoreAdvent() {
    try {
      const saved = dayHintDemo ? {} : JSON.parse(localStorage.getItem(adventStorageKey) || '{}');
      if (saved.mode === 'free') advent.mode = 'free';
      if (Array.isArray(saved.openedDays)) {
        for (const day of saved.openedDays)
          if (Number.isInteger(day) && day >= 1 && day <= 24) advent.openedDays.add(day);
      }
      tapeSaves.dated = saved.tapes?.dated ?? saved;
      tapeSaves.free = saved.tapes?.free ?? {};
      // Dans les anciennes sauvegardes, un autocollant posé fait foi pour l’ouverture de sa case.
      if (!Array.isArray(saved.openedDays)) {
        loadAdventTape(tapeSaves.dated);
        for (const day of advent.marks.keys()) advent.openedDays.add(day);
      }
      loadAdventTape(tapeSaves[advent.mode]);
    } catch {}
  }
  function saveAdvent() {
    tapeSaves[advent.mode] = {
      sticker: advent.sticker,
      marks: Object.fromEntries(advent.marks),
      resume: advent.resume,
      snowRanges: advent.snowRanges,
      tapeProgress: advent.tapeProgress,
      tapePosition: advent.tapePosition,
    };
    if (dayHintDemo) return;
    try {
      localStorage.setItem(
        adventStorageKey,
        JSON.stringify({
          mode: advent.mode,
          openedDays: [...advent.openedDays],
          tapes: tapeSaves,
        })
      );
    } catch {}
  }

  return { advent, tapeSaves, loadAdventTape, restoreAdvent, saveAdvent };
}
