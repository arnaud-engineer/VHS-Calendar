'use strict';

function createChaletBroadcastFallback(schedule, films, programmes, pages, filmBreaks) {
  const unavailable = new Set();
  const active = new Map();

  // Fit complete source sections between the existing ad breaks.
  function fitContent(pieces, from, to, cues) {
    const points = [...cues.filter((time) => time > from && time < to), to].sort((a, b) => a - b);
    const duration = pieces.reduce((sum, piece) => sum + piece.endsAt - piece.startsAt, 0) / 1000;
    if (to - from > duration + 0.001 || duration - (to - from) > 360) return null;
    function fit(index, previous) {
      if (index === pieces.length) return [];
      const piece = pieces[index];
      const length = (piece.endsAt - piece.startsAt) / 1000;
      const last = index === pieces.length - 1;
      for (let i = points.length - 1; i >= 0; i--) {
        const next = points[i];
        if (next <= previous || (next === to) !== last) continue;
        const slack = length - (next - previous);
        if (slack < -1e-6 || slack > 180) continue;
        const rest = fit(index + 1, next);
        if (rest)
          return [
            {
              startsAt: piece.startsAt,
              endsAt: piece.startsAt + Math.round((next - previous) * 1000),
              from: previous,
              to: next,
            },
            ...rest,
          ];
      }
      return null;
    }
    return fit(0, from);
  }

  function orderKey(value) {
    let hash = 2166136261;
    for (const character of value) hash = Math.imul(hash ^ character.charCodeAt(0), 16777619);
    return hash >>> 0;
  }

  function makePlan(channel, slot, adPage) {
    const originals = new Set(slot.pieces.map((piece) => piece.id));
    const eligible = (id) => !unavailable.has(id) && !originals.has(id);
    // À créneau et vidéos indisponibles identiques, le départage donne le même résultat sur chaque appareil.
    const seed = [channel, slot.kind, slot.startsAt].join(':');
    if (slot.kind === 'ads') {
      const room = slot.endsAt - slot.startsAt;
      const options = (pages[channel] ?? [])
        .filter(([label, clips]) => label !== adPage && clips.every(([id]) => eligible(id)))
        .map(([label, clips]) => ({
          label,
          clips,
          length: clips.reduce((sum, [, from, to]) => sum + Math.round((to - from) * 1000), 0),
        }))
        .filter((page) => page.length <= room)
        .sort((a, b) => b.length - a.length || orderKey(seed + a.label) - orderKey(seed + b.label));
      const choice = options[0];
      if (!choice) return [];
      let at = slot.startsAt;
      return choice.clips.map(([id, from, to]) => {
        const startsAt = at;
        at += Math.round((to - from) * 1000);
        return { id, from, to, startsAt, endsAt: at, adPage: choice.label };
      });
    }

    const catalogue =
      slot.kind === 'film'
        ? films
            .filter((film) => film.duration >= 1800)
            .map(({ id, duration }) => [id, 0, duration, (filmBreaks[id] ?? []).map(([time]) => time)])
        : (programmes[channel] ?? [])
            .filter(([, , , , breaks]) => breaks.every(([stop, resume]) => stop === resume))
            .map(([, id, from, to, breaks]) => [id, from, to, breaks.map(([stop]) => stop)]);
    const options = catalogue
      .filter(([id]) => eligible(id))
      .map(([id, from, to, cues]) => ({
        id,
        length: to - from,
        pieces: fitContent(slot.pieces, from, to, cues),
      }))
      .filter((option) => option.pieces)
      .sort((a, b) => b.length - a.length || orderKey(seed + a.id) - orderKey(seed + b.id));
    const choice = options[0];
    return choice ? choice.pieces.map((piece) => ({ ...piece, id: choice.id })) : [];
  }

  return {
    exclude(id) {
      unavailable.add(id);
    },
    programme(channel, now, original) {
      if (!unavailable.size) return original;
      const kind = original.adPage ? 'ads' : original.isFilm ? 'film' : 'programme';
      const key = channel + ':' + kind;
      let entry = active.get(key);
      if (entry && now >= entry.slot.endsAt) {
        active.delete(key);
        entry = null;
      }
      if (!entry || !entry.slot.pieces.some((piece) => piece.startsAt === original.startsAt)) {
        if (!unavailable.has(original.id)) return original;
        const slot = schedule.replacementSlot(channel, now) ?? {
          kind,
          startsAt: original.startsAt,
          endsAt: original.endsAt,
          pieces: [original],
        };
        entry = { slot, plan: makePlan(channel, slot, original.adPage) };
        active.set(key, entry);
      } else if (entry.plan.some((piece) => unavailable.has(piece.id))) {
        entry.plan = makePlan(channel, entry.slot, original.adPage);
      }
      const piece = entry.plan.find((part) => now >= part.startsAt && now < part.endsAt);
      // L’interlude couvre les portions du créneau que le remplacement ne remplit pas.
      if (!piece) return { ...original, id: null, interlude: true };
      return {
        ...original,
        id: piece.id,
        offset: piece.from + (now - piece.startsAt) / 1000,
        endSeconds: piece.to,
        endsAt: piece.endsAt,
        adPage: piece.adPage ?? original.adPage,
      };
    },
  };
}
