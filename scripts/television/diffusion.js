// Le lecteur suit la grille commune. Changer de chaîne ne relance pas le programme.
export function createLiveBroadcast({
  tv,
  broadcast,
  adventEnabled,
  requestDraw,
  speakerVolume,
  isVisible,
  tapeIsStarting,
  withYouTubePlayer,
  stationPlayerVars,
  disableStationCaptions,
  stationState,
  resumePictureDelay,
}) {
  const liveChannelIds = [1, 2, 3, 4, 5, 6];
  const liveChannelPhases = [0, 2, 4, 5, 6, 8];
  const liveLogos = {
    1: 'medias/logos/tf1.svg',
    2: 'medias/logos/france-2.svg',
    3: 'medias/logos/france-3.svg',
    5: 'medias/logos/la-cinquieme.png',
    6: 'medias/logos/m6.svg',
  };
  let liveCycle = 0;
  // Les bornes relevées dans la source donnent le centre du logo, avant le recadrage par le tube.
  const liveFilmLogoAnchors = new Map(
    chaletFilms.flatMap(([id, , , audit]) => {
      const logo = audit?.logos.find(
        (mark) => mark.overlayEligible !== false && mark.sourceBounds && mark.sourceAspectRatio > 0
      );
      if (!logo) return [];
      const { left, right, top, bottom } = logo.sourceBounds;
      return [
        [
          id,
          {
            x: (left + right) / 2,
            y: (top + bottom) / 2,
            aspect: logo.sourceAspectRatio,
          },
        ],
      ];
    })
  );
  const liveFilms = chaletFilms.map(([id, duration]) => {
    const start = liveCycle;
    liveCycle += duration;
    return { id, duration, start, end: liveCycle };
  });
  // Quand la grille ne fournit aucun créneau, l’heure UTC et le décalage de la chaîne fixent le point de lecture.
  const liveEpoch = Date.UTC(2026, 0, 1);
  const liveSchedule = createChaletSchedule(
    liveFilms,
    chaletGrilleDonnees,
    Date.UTC(2026, 10, 30),
    chaletProgrammes,
    chaletFilmBreaks
  );
  const liveFallback = createChaletBroadcastFallback(
    liveSchedule,
    liveFilms,
    chaletProgrammes,
    chaletGrilleDonnees.pages,
    chaletFilmBreaks
  );
  const broadcastInterlude = document.querySelector('#broadcast-interlude');
  // La chaîne reprend à l’heure de diffusion, y compris après un changement de source.
  function liveProgramme(channel, now) {
    const scheduled = liveSchedule.programme(channel, now);
    if (scheduled) return liveFallback.programme(channel, now, scheduled);
    const elapsed = (now - liveEpoch) / 1000;
    const modulo = (value, length) => ((value % length) + length) % length;
    const phase = liveChannelPhases[channel - 1];
    if (phase === undefined) return null;
    const position = modulo(elapsed + Math.floor((liveCycle * phase) / 10), liveCycle);
    const film = liveFilms.find((item) => position < item.end);
    const endsAt = Math.round(now + (film.end - position) * 1000);
    return liveFallback.programme(channel, now, {
      id: film.id,
      offset: position - film.start,
      endSeconds: film.duration,
      startsAt: endsAt - film.duration * 1000,
      endsAt,
      isFilm: true,
    });
  }

  const livePlayer = {
    player: null,
    loading: false,
    ready: false,
    programme: null,
    channel: 0,
    playing: false,
    failed: false,
    retryCount: 0,
    retryAt: 0,
    checkAt: 0,
    showAt: 0,
    audio: '',
    sourceLines: 0,
  };
  const liveQualityLines = {
    tiny: 144,
    small: 240,
    medium: 360,
    large: 480,
    hd720: 720,
    hd1080: 1080,
    hd1440: 1440,
    hd2160: 2160,
    hd2880: 2880,
    highres: 4320,
  };

  function liveProgrammePicture() {
    const item = livePlayer.programme;
    if (!item || item.isFilm || item.adPage) return;
    return chaletProgrammePicture[tv.liveChannel]?.[item.id];
  }

  function setLiveAudio(audible) {
    if (!livePlayer.ready) return;
    const volume = Math.round(speakerVolume() * 100);
    const muted = !audible || tv.mute || tv.liveChannel === 4;
    const key = volume + '/' + muted;
    if (livePlayer.audio === key) return;
    livePlayer.audio = key;
    livePlayer.player.setVolume(volume);
    if (muted) livePlayer.player.mute();
    else livePlayer.player.unMute();
  }

  function startLivePlayer() {
    if (typeof window === 'undefined' || livePlayer.player || livePlayer.loading) return;
    livePlayer.loading = true;
    withYouTubePlayer(
      () => {
        livePlayer.player = new window.YT.Player('live-tv-player', {
          width: 480,
          height: 864,
          host: 'https://www.youtube-nocookie.com',
          playerVars: { ...stationPlayerVars, origin: location.origin },
          events: {
            onReady({ target }) {
              livePlayer.ready = true;
              livePlayer.loading = false;
              target.getIframe().tabIndex = -1;
              target.getIframe().setAttribute('allow', 'autoplay; encrypted-media');
              setLiveAudio(false);
              disableStationCaptions(target, true);
              requestDraw();
            },
            onStateChange({ data, target }) {
              const id = target.getVideoData?.()?.video_id;
              if (id && id !== livePlayer.programme?.id) return;
              livePlayer.playing = data === stationState.playing && Boolean(livePlayer.programme?.id);
              if (livePlayer.playing) {
                livePlayer.showAt = Date.now() + resumePictureDelay;
                disableStationCaptions(target);
              }
              if (data === stationState.ended) livePlayer.checkAt = 0;
              requestDraw();
            },
            onPlaybackQualityChange({ target, data }) {
              if (target.getVideoData?.()?.video_id !== livePlayer.programme?.id || !livePlayer.programme)
                return;
              livePlayer.sourceLines = liveQualityLines[data] ?? 0;
              requestDraw();
            },
            onError({ target, data }) {
              const id = target.getVideoData?.()?.video_id;
              if (!livePlayer.programme?.id || (id && id !== livePlayer.programme.id)) return;
              if ([100, 101, 150].includes(data)) liveFallback.exclude(livePlayer.programme.id);
              if ([5, 153].includes(data) && !livePlayer.retryCount) {
                livePlayer.retryCount++;
                livePlayer.retryAt = Date.now() + 1500;
              }
              livePlayer.failed = true;
              livePlayer.playing = false;
              setLiveAudio(false);
              requestDraw();
            },
            onAutoplayBlocked() {
              livePlayer.playing = false;
              requestDraw();
            },
          },
        });
      },
      () => {
        livePlayer.loading = false;
        livePlayer.failed = true;
        requestDraw();
      }
    );
  }

  function liveTVActive() {
    return Boolean(
      adventEnabled && liveChannelIds.includes(tv.liveChannel) && tv.power === 'on' && !tapeIsStarting()
    );
  }

  function syncLiveTV(now) {
    const active = liveTVActive() && isVisible();
    if (!active) {
      if (livePlayer.programme) {
        livePlayer.programme = null;
        livePlayer.playing = false;
        livePlayer.player.pauseVideo();
        setLiveAudio(false);
      }
      return false;
    }
    if (tv.liveChannel !== livePlayer.channel) {
      livePlayer.channel = tv.liveChannel;
      livePlayer.programme = null;
      livePlayer.playing = false;
      livePlayer.failed = false;
      livePlayer.retryCount = 0;
      livePlayer.retryAt = 0;
    }
    if (!livePlayer.failed) startLivePlayer();
    if (!livePlayer.ready || now < (tv.crtReadyAt || 0)) return false;
    const current = liveProgramme(tv.liveChannel, now);
    const newProgramme =
      !livePlayer.programme ||
      livePlayer.programme.id !== current.id ||
      livePlayer.programme.endsAt !== current.endsAt;
    if (newProgramme || (livePlayer.retryAt && now >= livePlayer.retryAt)) {
      if (newProgramme) {
        livePlayer.retryCount = 0;
        livePlayer.sourceLines = 0;
      }
      livePlayer.retryAt = 0;
      livePlayer.programme = current;
      livePlayer.playing = false;
      livePlayer.failed = false;
      livePlayer.checkAt = now + 3500;
      setLiveAudio(false);
      if (current.interlude) livePlayer.player.pauseVideo();
      else
        livePlayer.player.loadVideoById({
          videoId: current.id,
          startSeconds: current.offset,
          endSeconds: current.endSeconds,
        });
    } else if (!current.interlude && now >= livePlayer.checkAt && !livePlayer.failed) {
      livePlayer.checkAt = now + 6000;
      const position = livePlayer.player.getCurrentTime();
      if (Number.isFinite(position) && Math.abs(position - current.offset) > 2.5)
        livePlayer.player.seekTo(current.offset, true);
    }
    return (
      livePlayer.playing &&
      !livePlayer.failed &&
      now >= livePlayer.showAt &&
      Number.isFinite(livePlayer.player.getCurrentTime())
    );
  }

  function liveTVNeedsDraw(now) {
    return (
      liveTVActive() &&
      livePlayer.ready &&
      (!livePlayer.programme ||
        now >= livePlayer.programme.endsAt ||
        (livePlayer.playing &&
          now >= livePlayer.showAt &&
          (broadcast.hidden || broadcast.dataset.crtSignal === 'carrier') &&
          !tv.menu) ||
        (livePlayer.retryAt && now >= livePlayer.retryAt) ||
        (now >= livePlayer.checkAt && !livePlayer.failed && !livePlayer.programme.interlude))
    );
  }

  function replayLiveTV() {
    livePlayer.failed = false;
    livePlayer.programme = null;
    syncLiveTV(Date.now());
    requestDraw();
  }

  return {
    liveChannelIds,
    liveLogos,
    liveFilmLogoAnchors,
    broadcastInterlude,
    livePlayer,
    liveProgrammePicture,
    setLiveAudio,
    liveTVActive,
    syncLiveTV,
    liveTVNeedsDraw,
    replayLiveTV,
  };
}
