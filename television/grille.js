'use strict';

// All scheduling uses integer centiseconds measured from the same UTC epoch.
function createChaletSchedule(films, data, epoch, programmes, filmBreaks) {
  const HOUR = 360000;
  const DAY = 24 * HOUR;
  const WEEK = 7 * DAY;
  const strategies = [
    { shift: 0, reserve: 'public' },
    { shift: -420, reserve: 'public' },
    { shift: -720, reserve: 'public' },
    { shift: -960, reserve: 'public' },
    { shift: -420, reserve: 'none' },
    { shift: -720, reserve: 'none' },
    { shift: -420, stagger: 180, reserve: 'boundary' },
    { shift: -720, stagger: -180, reserve: 'boundary' },
    { shift: -1080, reserve: 'public' },
    { shift: -900, reserve: 'none' },
    { shift: -600, stagger: 300, reserve: 'public' },
    { shift: -360, stagger: 300, reserve: 'none' },
    { shift: -840, reserve: 'boundary' },
    { shift: 480, reserve: 'public' },
    { shift: -600, stagger: -300, reserve: 'none' },
    { shift: -480, stagger: -240, reserve: 'public' },
  ];
  let strategy = strategies[0];
  const asTicks = (seconds) => Math.round(seconds * 100);
  const hourlyFor = (channel) => asTicks(data.hourlyOverrides[channel] ?? data.hourlyLimit);
  const featureFilms = films.filter((film) => film.duration >= 1800);
  let states = [1, 2, 3, 5, 6].map((channel, phase) => ({
    channel,
    phase,
    filmIndex: Math.floor((featureFilms.length * phase) / 5),
    programmeIndex: phase,
    programmeQueue: [],
    isFilm: phase % 2 === 0,
    cursor: 0,
    history: [],
    segments: [],
    used: new Map(),
    pages: data.pages[channel].map(([label, clips]) => ({
      label,
      clips,
      length: clips.reduce((total, [, start, end]) => total + asTicks(end) - asTicks(start), 0),
    })),
  }));
  let busyUntil = 0;
  let builtThrough = -1;

  function append(state, id, sourceStart, length, adPage) {
    const start = state.cursor;
    state.cursor += length;
    const previous = state.segments.at(-1);
    if (
      !adPage &&
      previous?.id === id &&
      previous.airingStart === state.airingStart &&
      previous.contentKey === state.film.key &&
      previous.isFilm === state.isFilm &&
      !previous.adPage &&
      previous.sourceStart + previous.end - previous.start === sourceStart
    ) {
      previous.end = state.cursor;
      return;
    }
    state.segments.push({
      id,
      sourceStart,
      start,
      end: state.cursor,
      adPage,
      contentKey: state.film.key,
      airingStart: state.airingStart,
      isFilm: !adPage && state.isFilm,
    });
  }

  function startFilm(state) {
    for (let i = 0; i < featureFilms.length - 1; i++) {
      if (!states.some((other) => other !== state && other.film?.id === featureFilms[state.filmIndex].id))
        break;
      state.filmIndex = (state.filmIndex + 1) % featureFilms.length;
    }
    const film = featureFilms[state.filmIndex];
    state.film = { ...film, key: film.id, sourceStart: 0 };
    state.offset = 0;
    state.slot = 0;
    state.slots = [];
    const duration = asTicks(film.duration);
    const points = (filmBreaks[film.id] ?? []).map(([time, quality]) => [asTicks(time), quality]);
    const maximum = data.insideCounts[state.channel];
    const separation = asTicks(data.minimumSeparation);
    const second = Math.round(duration * 0.62);
    const first = Math.round(duration * 0.3);
    if (maximum > 1 && second - first >= separation + asTicks(360)) {
      const split = Math.max(first, second - separation);
      addFilmSlot(state, points, first, 0, split);
      addFilmSlot(state, points, second, split, duration - 1);
    } else if (maximum) {
      addFilmSlot(state, points, Math.round(duration * 0.5), 0, duration - 1);
    }
    state.slots.push({ time: duration, end: duration, boundary: true });
  }

  // On choisit une coupe par fenêtre. Les autres repères restent disponibles si une chaîne diffuse déjà une pub.
  function addFilmSlot(state, points, nominal, start, end) {
    const target = nominal + asTicks(strategy.shift + (strategy.stagger ?? 0) * (state.phase - 2));
    const eligible = points.filter(([time]) => time > start && time <= end);
    if (!eligible.length) return;
    let selected = eligible[0];
    const cost = ([time, quality]) => Math.abs(time - target) - quality * asTicks(70);
    for (const point of eligible) {
      if (cost(point) < cost(selected)) selected = point;
    }
    state.slots.push({ time: selected[0], end, points: eligible.map(([time]) => time) });
  }

  function startProgramme(state) {
    const catalogue = programmes[state.channel];
    while (state.programmeQueue.length < 12) {
      state.programmeQueue.push(catalogue[state.programmeIndex++ % catalogue.length]);
    }
    // Prefer a natural ending just after the current ad break on another channel.
    let choice = 0;
    const handoff = busyUntil - state.cursor;
    if (handoff > 0 && handoff < asTicks(900)) {
      let best = Infinity;
      for (const [index, [, , start, end]] of state.programmeQueue.entries()) {
        const lag = asTicks(end) - asTicks(start) - handoff;
        if (lag < 0 || lag > asTicks(220)) continue;
        const score = lag + asTicks(index * 18);
        if (score < best) {
          best = score;
          choice = index;
        }
      }
    }
    const [[key, id, start, end, breaks]] = state.programmeQueue.splice(choice, 1);
    state.film = { id, key, sourceStart: asTicks(start), duration: end - start };
    state.offset = 0;
    state.slot = 0;
    const duration = asTicks(end) - asTicks(start);
    let remaining = data.insideCounts[state.channel];
    state.slots = [];
    for (const [stop, resume, strip] of breaks) {
      if (!strip && remaining === 0) continue;
      const time = asTicks(stop) - asTicks(start);
      state.slots.push({
        time,
        end: time,
        points: [],
        resume: asTicks(resume) - asTicks(start),
        strip,
        allowAds: remaining > 0,
      });
      if (remaining > 0) remaining--;
    }
    state.slots.push({ time: duration, end: duration, boundary: true });
  }

  function startContent(state) {
    state.airingStart = state.cursor;
    if (state.isFilm) startFilm(state);
    else startProgramme(state);
  }

  function eventTime(state) {
    return state.cursor + Math.max(0, state.slots[state.slot].time - state.offset);
  }

  function fitsBudget(history, end, duration, period, maximum) {
    let occupied = duration;
    for (let i = history.length - 1; i >= 0; i--) {
      const [start, stop] = history[i];
      if (stop <= end - period) break;
      occupied += stop - Math.max(start, end - period);
      if (occupied > maximum) return false;
    }
    return occupied <= maximum;
  }

  function availableBudget(history, at, limit, hourly, daily) {
    const fits = (duration) =>
      fitsBudget(history, at + duration, duration, HOUR, hourly) &&
      fitsBudget(history, at + duration, duration, DAY, daily);
    if (fits(limit)) return limit;
    let low = 0;
    let high = limit - 1;
    // During a continuous break, rolling ad time peaks at the end of the break.
    while (low < high) {
      const duration = Math.ceil((low + high) / 2);
      if (fits(duration)) low = duration;
      else high = duration - 1;
    }
    return low;
  }

  function choosePages(state, limit) {
    if (limit <= 0) return [];
    let best = [];
    let bestScore = Infinity;
    const eligible = state.pages.filter((page) => page.length <= limit);
    function compare(i, chosen, length, repeats) {
      if (chosen.length) {
        const score = limit - length + repeats;
        if (score < bestScore) {
          best = chosen;
          bestScore = score;
        }
      }
      if (chosen.length >= 6 || length >= limit) return;
      for (; i < eligible.length; i++) {
        const page = eligible[i];
        if (length + page.length > limit) continue;
        const previous = state.used.get(page.label) ?? -Infinity;
        const recent = Math.max(0, HOUR * 2 - (state.cursor - previous));
        compare(i + 1, [...chosen, page], length + page.length, recent / 60);
      }
    }
    compare(0, [], 0, 0);
    return best;
  }

  function place(state, at) {
    const slot = state.slots[state.slot];
    const channelTarget = data.targets[state.channel];
    const hourly = hourlyFor(state.channel);
    const daily = asTicks(channelTarget * 24);
    const programmeTime = Math.max(0, slot.time - state.offset);
    if (programmeTime)
      append(state, state.film.id, state.film.sourceStart + state.offset, programmeTime, null);
    state.offset += programmeTime;

    if (!slot.boundary && at < busyUntil) {
      const earliest = state.offset + busyUntil - at;
      const resumeAt = slot.points.find((point) => point >= earliest && point <= slot.end);
      if (resumeAt <= slot.end) {
        slot.time = resumeAt;
        return;
      }
    }

    let airedAds = false;
    if (at >= busyUntil && slot.allowAds !== false) {
      let limit = availableBudget(state.history, at, hourly, hourly, daily);
      // Reserve only boundaries where the next channel can actually air a page.
      for (const other of states) {
        if (
          other === state ||
          !other.slots[other.slot].boundary ||
          strategy.reserve === 'none' ||
          (strategy.reserve === 'public' && data.insideCounts[other.channel] !== 1)
        )
          continue;
        const next = eventTime(other);
        const gap = next - at;
        if (gap <= 0 || gap >= limit || (slot.boundary && gap < asTicks(30))) continue;
        const shortest = Math.min(...other.pages.map((page) => page.length));
        if (
          fitsBudget(other.history, next + shortest, shortest, HOUR, hourlyFor(other.channel)) &&
          fitsBudget(other.history, next + shortest, shortest, DAY, asTicks(data.targets[other.channel] * 24))
        ) {
          limit = gap;
        }
      }
      const pages = choosePages(state, limit);
      if (!pages.length && !slot.boundary) {
        const retry = slot.points.find((point) => point > state.offset);
        if (retry !== undefined) {
          slot.time = retry;
          return;
        }
      }
      if (pages.length) {
        airedAds = true;
        for (const page of pages) {
          state.used.set(page.label, state.cursor);
          for (const [id, from, to] of page.clips) {
            append(state, id, asTicks(from), asTicks(to) - asTicks(from), page.label);
          }
        }
        state.history.push([at, state.cursor]);
        while (state.history[0][1] <= at - DAY) state.history.shift();
        busyUntil = state.cursor;
        const next = state.slots[state.slot + 1];
        if (state.isFilm && next && !next.boundary) {
          const earliest = state.offset + asTicks(data.minimumSeparation);
          if (next.time < earliest) {
            const later = next.points.find((point) => point >= earliest);
            if (later === undefined) state.slots.splice(state.slot + 1, 1);
            else next.time = later;
          }
        }
      }
    }
    if (slot.boundary) {
      if (state.isFilm) state.filmIndex = (state.filmIndex + 1) % featureFilms.length;
      // A single ad break can take one channel out of either category.
      // Keep at least two channels carrying each kind of content.
      // Follow short programmes with more programmes when possible, so the
      // next ad break can take place at a natural boundary.
      const canSwitch = states.filter((other) => other.isFilm === state.isFilm).length > 2;
      if (canSwitch && (state.isFilm || state.film.duration > 1200)) {
        state.isFilm = !state.isFilm;
      }
      startContent(state);
    } else {
      if (slot.strip || (airedAds && slot.resume !== undefined)) state.offset = slot.resume;
      state.slot++;
    }
  }

  for (const state of states) startContent(state);

  function build(to) {
    for (;;) {
      let next = states[0];
      for (const state of states) {
        if (
          eventTime(state) < eventTime(next) ||
          (eventTime(state) === eventTime(next) &&
            state.slots[state.slot].boundary &&
            !next.slots[next.slot].boundary)
        ) {
          next = state;
        }
      }
      const at = eventTime(next);
      if (at > to) break;
      place(next, at);
    }
  }

  function planWeek(from, to) {
    const committed = states;
    const previousBusyUntil = busyUntil;
    let best = null;
    for (const variant of strategies) {
      // Chaque essai repart de la grille déjà établie. On copie son dernier segment, que la simulation peut prolonger.
      strategy = variant;
      busyUntil = previousBusyUntil;
      states = committed.map((state) => ({
        ...state,
        slots: state.slots.map((slot) => ({ ...slot })),
        history: [...state.history],
        programmeQueue: [...state.programmeQueue],
        used: new Map(state.used),
        segments: state.segments.length ? [{ ...state.segments.at(-1) }] : [],
      }));
      build(to - 1);
      const intervals = states.flatMap((state, index) =>
        state.segments
          .slice(Number(Boolean(committed[index].segments.length)))
          .filter((item) => item.adPage && item.start < to)
      );
      intervals.sort((a, b) => a.start - b.start);
      let end = Math.min(to, Math.max(from, previousBusyUntil));
      let covered = end - from;
      let gapCost = 0;
      let largestGap = 0;
      for (const item of intervals) {
        largestGap = Math.max(largestGap, item.start - end);
        gapCost += (item.start - end) ** 2;
        end = Math.min(to, item.end);
        covered += end - item.start;
      }
      gapCost += (to - end) ** 2;
      largestGap = Math.max(largestGap, to - end);
      // Penalize long gaps so a little extra airtime cannot hide a poor handoff.
      const score = covered - Math.max(0, largestGap - asTicks(900)) * 40;
      if (!best || score > best.score || (score === best.score && gapCost < best.gapCost)) {
        best = { states, busyUntil, score, gapCost };
      }
    }
    states = best.states;
    busyUntil = best.busyUntil;
    strategy = strategies[0];
    for (const [index, state] of states.entries()) {
      const segments = committed[index].segments;
      if (segments.length) segments.pop();
      for (const segment of state.segments) segments.push(segment);
      state.segments = segments;
    }
  }

  function extend(to) {
    if (builtThrough >= to) return;
    while (builtThrough < to) {
      const from = builtThrough + 1;
      const until = from + WEEK;
      planWeek(from, until);
      builtThrough = until - 1;
    }
  }

  function locate(channel, now) {
    const time = Math.floor((now - epoch) / 10);
    if (!data.pages[channel] || time < 0) return null;
    // Build far enough to read the rest of the airing for a replacement.
    extend(time + HOUR * 3);
    const segments = states.find((item) => item.channel === channel)?.segments;
    if (!segments) return null;
    let index = 0;
    let hi = segments.length;
    while (index < hi) {
      const mid = (index + hi) >>> 1;
      if (segments[mid].end <= time) index = mid + 1;
      else hi = mid;
    }
    return segments[index] ? { segments, index, time } : null;
  }

  return {
    programme(channel, now) {
      const match = locate(channel, now);
      if (!match) return null;
      const { segments, index, time } = match;
      const item = segments[index];
      return {
        id: item.id,
        offset: (item.sourceStart + time - item.start) / 100,
        endSeconds: (item.sourceStart + item.end - item.start) / 100,
        startsAt: epoch + item.start * 10,
        endsAt: epoch + item.end * 10,
        adPage: item.adPage,
        isFilm: item.isFilm,
      };
    },
    replacementSlot(channel, now) {
      const match = locate(channel, now);
      if (!match) return null;
      const { segments, index } = match;
      const item = segments[index];
      // Un téléfilm conserve le même créneau de part et d’autre de ses coupures pub.
      const sameSlot = (other) => other?.airingStart === item.airingStart && other.adPage === item.adPage;
      let first = index;
      let last = index;
      while (
        first &&
        (item.adPage ? sameSlot(segments[first - 1]) : segments[first - 1].airingStart === item.airingStart)
      )
        first--;
      while (
        last + 1 < segments.length &&
        (item.adPage ? sameSlot(segments[last + 1]) : segments[last + 1].airingStart === item.airingStart)
      )
        last++;
      const pieces = segments
        .slice(first, last + 1)
        .filter(sameSlot)
        .map((piece) => ({
          id: piece.id,
          startsAt: epoch + piece.start * 10,
          endsAt: epoch + piece.end * 10,
        }));
      return {
        startsAt: pieces[0].startsAt,
        endsAt: pieces.at(-1).endsAt,
        kind: item.adPage ? 'ads' : item.isFilm ? 'film' : 'programme',
        pieces,
      };
    },
  };
}
