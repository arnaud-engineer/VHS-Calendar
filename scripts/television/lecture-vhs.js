import { clamp } from '../scene/vecteurs.js';

// L’état du lecteur YouTube reste distinct du transport physique de la VHS.
export function createVhsPlayback({
  tv,
  broadcast,
  broadcastSurface,
  broadcastCrop,
  sceneDemo,
  adventEnabled,
  runtime,
  requestDraw,
  speakerVolume,
  liveTVActive,
  takeIndexStep,
  indicate,
  selectedMediaPosition,
  tapeCounter,
  counterString,
  clickTapeLimit,
  allowedDay,
  finishAdventEpisode,
  adventRecordedSnow,
  sayAdvent,
  selectAdventTapeDay,
  saveAdvent,
  rememberEpisode,
}) {
  const firstPictureDelay = 5200;
  const resumePictureDelay = 3600;
  const stationState = { ended: 0, playing: 1, paused: 2, buffering: 3, cued: 5 };
  const stationPlayerVars = {
    controls: 0,
    cc_load_policy: 0,
    iv_load_policy: 3,
    disablekb: 1,
    fs: 0,
    playsinline: 1,
    rel: 0,
  };
  const adventPlaylistId = 'PL7acWpTt0PcCtnXxeMa2LEw9sMQpAZhKm';
  const broadcastStatus = document.querySelector('#broadcast-status');
  const station = {
    player: null,
    ready: false,
    loading: false,
    preparingFirst: false,
    firstPrepared: false,
    usingPrepared: false,
    revision: -1,
    index: -1,
    videoIds: null,
    playing: false,
    cuePending: false,
    shown: false,
    revealAt: 0,
    mediaStart: null,
    userPaused: false,
    ended: false,
    blocked: false,
    error: '',
    timeout: 0,
    audio: '',
    retryCount: 0,
    visible: false,
    lastState: null,
    captionChecks: [],
    captionHoldUntil: 0,
    seekTarget: 0,
    seekDisplayUntil: 0,
    seekSoundUntil: 0,
    seekDirection: 0,
    seekStarted: 0,
    seekPictureUntil: 0,
    seekHeld: false,
    seekWasPlaying: false,
    seekNeedsLock: false,
    seekDuration: 0,
    seekNetworkAt: 0,
    boundary: null,
    tapeLimit: null,
    deckStopped: false,
    stillFrame: false,
  };

  let nextChapterPlayer = null,
    continuousChapterRevision = -1;
  let nextChapterCheck = 0,
    nextChapterFailedRevision = -1;

  function discardNextChapter() {
    const next = nextChapterPlayer;
    if (!next) return;
    nextChapterPlayer = null;
    next.player?.destroy?.();
    next.slot.remove();
  }
  function chapterCanFollow(day) {
    return day > 1 && day <= 24 && allowedDay(day) && runtime.advent.marks.has(day);
  }
  function prepareNextChapter(day) {
    if (
      nextChapterPlayer ||
      nextChapterFailedRevision === tv.tuning ||
      typeof window === 'undefined' ||
      !window.YT?.Player ||
      !station.ready ||
      !station.videoIds?.[day - 1]
    )
      return;
    const slot = document.createElement('div');
    const mount = document.createElement('div');
    // Le chapitre suivant se charge dans un lecteur masqué et muet.
    slot.style.visibility = 'hidden';
    slot.append(mount);
    broadcastCrop.append(slot);
    const next = {
      day,
      revision: tv.tuning,
      slot,
      player: null,
      ready: false,
      ending: false,
      deadline: 0,
      start: runtime.advent.resume[day] || 0,
      videoId: station.videoIds[day - 1],
    };
    nextChapterPlayer = next;
    const failed = () => {
      if (next.player === station.player) {
        if (!retryStation())
          stationError('Impossible de lire le chapitre. Appuie sur Lecture pour réessayer.');
        return;
      }
      if (next !== nextChapterPlayer) return;
      const ended = next.ending && next.revision === tv.tuning;
      nextChapterFailedRevision = next.revision;
      discardNextChapter();
      if (ended) finishAdventEpisode(Date.now(), null, true);
    };
    next.player = new window.YT.Player(mount, {
      width: 480,
      height: 864,
      host: 'https://www.youtube-nocookie.com',
      playerVars: { ...stationPlayerVars, origin: location.origin },
      events: {
        onReady({ target }) {
          if (next !== nextChapterPlayer) return;
          const frame = target.getIframe();
          frame.tabIndex = -1;
          next.ready = true;
          target.mute();
          target.loadVideoById({ videoId: next.videoId, startSeconds: next.start });
        },
        onStateChange({ target, data }) {
          if (target === station.player) {
            acceptStationState(data, target);
            return;
          }
          if (next !== nextChapterPlayer || data !== stationState.playing) return;
          if (next.ending) {
            if (next.revision === tv.tuning && chapterCanFollow(next.day))
              finishAdventEpisode(Date.now(), next);
            else discardNextChapter();
            return;
          }
          target.pauseVideo();
          if ((target.getCurrentTime?.() ?? next.start) > next.start + 0.06) target.seekTo(next.start, true);
        },
        onApiChange({ target }) {
          if (target === station.player) queueCaptionChecks(target);
        },
        onAutoplayBlocked() {
          failed();
        },
        onError() {
          failed();
        },
      },
    });
  }
  function tickNextChapter(now) {
    const next = nextChapterPlayer;
    if (next) {
      if (!hasStation() || next.revision !== tv.tuning || !chapterCanFollow(next.day)) {
        discardNextChapter();
      } else if (next.ending && now >= next.deadline) {
        discardNextChapter();
        finishAdventEpisode(now, null, true);
      }
      return;
    }
    if (now < nextChapterCheck) return;
    nextChapterCheck = now + 500;
    if (
      !adventEnabled ||
      !runtime.stageVisible ||
      document.hidden ||
      !station.playing ||
      station.userPaused ||
      station.seekHeld ||
      !hasStation() ||
      !chapterCanFollow(runtime.advent.chapter + 1)
    )
      return;
    const end = station.player?.getDuration?.(),
      position = station.player?.getCurrentTime?.();
    if (Number.isFinite(end) && Number.isFinite(position) && end > 0 && end - position <= 14)
      prepareNextChapter(runtime.advent.chapter + 1);
  }
  function waitForNextChapter(day, now) {
    if (!nextChapterPlayer) return false;
    const next = nextChapterPlayer;
    if (next.day !== day || next.revision !== tv.tuning) return false;
    next.ending = true;
    next.deadline = now + 4500;
    if (next.ready) next.player.playVideo();
    requestDraw();
    return true;
  }
  function switchToPreparedChapter(next, now) {
    const previous = station.player;
    const previousSlot = station.slot;
    clearTimeout(station.timeout);
    nextChapterPlayer = null;
    Object.assign(station, {
      player: next.player,
      slot: next.slot,
      ready: true,
      revision: tv.tuning,
      index: next.day - 1,
      playing: true,
      cuePending: false,
      shown: true,
      revealAt: now,
      mediaStart: null,
      userPaused: false,
      ended: false,
      blocked: false,
      error: '',
      audio: '',
      lastState: stationState.playing,
      captionChecks: [],
      captionHoldUntil: 0,
      seekDisplayUntil: 0,
      seekNeedsLock: false,
      boundary: null,
      tapeLimit: null,
      deckStopped: false,
      stillFrame: false,
      retryCount: 0,
    });
    stopStationSearch();
    next.slot.style.visibility = '';
    previous.destroy?.();
    previousSlot?.remove();
    broadcast.hidden = Boolean(tv.menu);
    pictureAudioReady = Boolean(tv.menu);
    if (tv.menu) syncStationAudio(true);
    queueCaptionChecks(next.player, false);
    stationStatus('');
    requestDraw();
  }

  function stationStatus(message) {
    if (broadcastStatus.textContent !== message) broadcastStatus.textContent = message;
  }
  function maskStation(keepPicture = false) {
    if (!keepPicture) broadcast.hidden = true;
    station.playing = false;
    syncStationAudio(false);
  }
  let pictureAudioReady = false,
    pictureAudioTicket = null;
  function syncStationAudio(showPicture) {
    if (!showPicture) {
      pictureAudioReady = false;
      pictureAudioTicket = null;
    }
    if (!station.ready) return;
    const volume = Math.round(speakerVolume() * 100);
    const muted = tv.mute || !showPicture;
    const key = `${volume}/${muted}`;
    if (station.audio === key) return;
    station.audio = key;
    station.player.setVolume(volume);
    if (muted) station.player.mute();
    else station.player.unMute();
  }
  function syncAudioAfterPicture(visible, presentable = true) {
    if (!visible) {
      syncStationAudio(false);
      return;
    }
    if (pictureAudioReady) {
      syncStationAudio(true);
      return;
    }
    if (!presentable) {
      pictureAudioTicket = null;
      return;
    }
    if (pictureAudioTicket) return;
    const ticket = { revision: tv.tuning, player: station.player };
    pictureAudioTicket = ticket;
    // Let the projected iframe be painted before opening the soundtrack.
    requestAnimationFrame(() =>
      requestAnimationFrame(() => {
        if (pictureAudioTicket !== ticket) return;
        pictureAudioTicket = null;
        if (
          ticket.revision !== tv.tuning ||
          ticket.player !== station.player ||
          broadcast.hidden ||
          document.hidden ||
          !runtime.stageVisible ||
          !station.playing
        )
          return;
        pictureAudioReady = true;
        syncStationAudio(true);
      })
    );
  }
  function playStation(player) {
    syncStationAudio(false);
    player.playVideo();
  }
  function reportStation(type, detail) {
    document.dispatchEvent?.(new CustomEvent('station-report', { detail: { type, detail } }));
  }
  function stationCaptionTrack(player) {
    try {
      const modules = player.getOptions?.();
      if (Array.isArray(modules) && !modules.includes('captions')) return null;
      return player.getOption?.('captions', 'track') ?? null;
    } catch {
      return null;
    }
  }
  function hasStationCaptionTrack(track) {
    return Boolean(track?.languageCode || track?.vssId || track?.id);
  }
  function disableStationCaptions(player, force = false) {
    const active = hasStationCaptionTrack(stationCaptionTrack(player));
    if (active) {
      if (Date.now() < station.revealAt) {
        station.captionHoldUntil = Math.max(station.captionHoldUntil, Date.now() + 180);
      }
    }
    try {
      const modules = player.getOptions?.();
      if ((active || force) && (!Array.isArray(modules) || modules.includes('captions'))) {
        player.setOption?.('captions', 'track', {});
      }
    } catch {
      // The module can appear after CUED, even on a previously loaded channel.
    }
    if (active) reportStation('Sous-titres', 'Tentative de désactivation');
  }
  function queueCaptionChecks(player, force = true) {
    disableStationCaptions(player, force);
    const now = Date.now();
    station.captionChecks = [now + 250, now + 750, now + 1600];
    requestDraw();
  }
  function checkStationCaptions(now) {
    if (!station.captionChecks.length || now < station.captionChecks[0]) return;
    station.captionChecks = station.captionChecks.filter((time) => time > now);
    disableStationCaptions(station.player);
  }

  const searchRunout = 240;
  let searchPlayback = null;
  function slowSearchPicture() {
    const player = station.player;
    if (searchPlayback?.player === player || !player?.setPlaybackRate) return;
    const rate = player.getPlaybackRate?.() || 1;
    const slowRate = Math.min(
      ...(player.getAvailablePlaybackRates?.() ?? [0.25]).filter((value) => value > 0)
    );
    if (slowRate >= rate) return;
    searchPlayback = { player, rate };
    player.setPlaybackRate(slowRate);
  }
  function restoreSearchPlayback() {
    if (!searchPlayback) return;
    searchPlayback.player.setPlaybackRate(searchPlayback.rate);
    searchPlayback = null;
  }
  let stationSearchVisible = false;
  function stationShowSearch(now) {
    return (
      station.visible &&
      station.shown &&
      !station.error &&
      station.revision === tv.tuning &&
      stationPictureSelected() &&
      !station.deckStopped &&
      now < station.seekPictureUntil
    );
  }
  function releaseStationSearch(action, now = Date.now()) {
    if (station.boundary?.revision === tv.tuning && station.boundary.action === action)
      station.boundary.held = false;
    if (
      !station.seekHeld ||
      station.revision !== tv.tuning ||
      (action === 'rew' ? -1 : 1) !== station.seekDirection
    )
      return;
    station.seekHeld = false;
    restoreSearchPlayback();
    const oldPictureEnd = station.seekPictureUntil;
    station.seekPictureUntil = now + searchRunout;
    if (tv.expires === oldPictureEnd) tv.expires = station.seekPictureUntil;
    station.seekSoundUntil = now + 95;
    if (station.ready && !station.error) {
      // Commit the final position once. During the hold, use already buffered
      // frames so repeated seeks do not keep restarting the video download.
      station.seekNeedsLock = station.shown;
      const resume =
        station.seekWasPlaying &&
        (station.ended || !station.playing || station.player.getPlayerState?.() === stationState.paused);
      station.player.seekTo(station.seekTarget, true);
      if (resume) {
        station.ended = false;
        station.userPaused = false;
        station.lastState = null;
        playStation(station.player);
      }
    }
    requestDraw();
  }
  function stopStationSearch() {
    restoreSearchPlayback();
    station.seekHeld = station.seekNeedsLock = false;
    station.seekPictureUntil = station.seekSoundUntil = 0;
  }

  let recordedSnowVisible = false;
  function stationNeedsDraw() {
    if (recordedSnowVisible !== adventRecordedSnow(Date.now())) return true;
    if (stationSearchVisible !== stationShowSearch(Date.now())) return true;
    return station.visible && station.playing && broadcast.hidden && !station.error;
  }
  function stationTapePicture() {
    return (
      (!adventEnabled || !runtime.advent.chapter) &&
      tv.tape &&
      (['play', 'pause', 'still'].includes(tv.transport) ||
        (tv.searchPicture && ['rew', 'ff'].includes(tv.transport)))
    );
  }
  function stationPictureSelected() {
    if (adventEnabled && liveTVActive()) return !tv.menu;
    return hasStation() && !tv.menu && !stationTapePicture();
  }
  function stationError(message) {
    stopStationSearch();
    clearTimeout(station.timeout);
    maskStation();
    station.error = message;
    stationStatus(message);
    reportStation('Erreur', message);
    if (adventEnabled && runtime.advent.chapter) sayAdvent(message);
    requestDraw();
  }
  function resolveAdventVideos(complete) {
    const mount = document.createElement('div');
    mount.id = 'advent-playlist-resolver';
    broadcastSurface.append(mount);
    let interval,
      deadline,
      finished = false;
    function finish(player, ids) {
      if (finished) return;
      finished = true;
      clearInterval(interval);
      clearTimeout(deadline);
      player.destroy();
      if (ids) {
        station.videoIds = ids;
        complete();
      } else {
        station.loading = false;
        if (station.visible) stationError('La playlist de l’Avent est inaccessible.');
      }
    }
    const resolver = new window.YT.Player(mount, {
      width: 480,
      height: 864,
      host: 'https://www.youtube-nocookie.com',
      playerVars: { ...stationPlayerVars, origin: location.origin },
      events: {
        onReady({ target }) {
          target.getIframe().tabIndex = -1;
          target.cuePlaylist({ listType: 'playlist', list: adventPlaylistId });
          interval = setInterval(() => {
            const ids = target.getPlaylist();
            if (Array.isArray(ids) && ids.length) finish(target, ids.slice(0, 24));
          }, 180);
        },
        onError({ target }) {
          finish(target, null);
        },
      },
    });
    deadline = setTimeout(() => finish(resolver, null), 14000);
  }

  let youtubeAPIRequested = false;
  const youtubePlayerQueue = [];
  function withYouTubePlayer(ready, failed) {
    if (window.YT?.Player) {
      ready();
      return;
    }
    youtubePlayerQueue.push({ ready, failed });
    if (youtubeAPIRequested) return;
    youtubeAPIRequested = true;
    window.onYouTubeIframeAPIReady = () => {
      youtubeAPIRequested = false;
      for (const client of youtubePlayerQueue.splice(0)) client.ready();
    };
    const script = document.createElement('script');
    script.src = 'https://www.youtube.com/iframe_api';
    script.onerror = () => {
      youtubeAPIRequested = false;
      script.remove();
      for (const client of youtubePlayerQueue.splice(0)) client.failed();
    };
    document.head.append(script);
  }
  function startStationPlayer() {
    if (typeof sceneDemo !== 'undefined' && sceneDemo === 'reparation-vhs') return;
    if (station.player || station.loading) return;
    station.loading = true;
    const create = () => {
      station.player = new window.YT.Player('advent-player', {
        width: 480,
        height: 864,
        host: 'https://www.youtube-nocookie.com',
        playerVars: { ...stationPlayerVars, origin: location.origin },
        events: {
          onReady(event) {
            station.ready = true;
            station.loading = false;
            event.target.getIframe().tabIndex = -1;
            queueCaptionChecks(event.target);
            if (!syncStation() && !station.visible && station.videoIds[0]) {
              syncStationAudio(false);
              station.preparingFirst = true;
              event.target.cueVideoById(station.videoIds[0]);
            }
            requestDraw();
          },
          onApiChange(event) {
            if (event.target === station.player) queueCaptionChecks(event.target);
          },
          onStateChange(event) {
            if (station.preparingFirst && event.data === stationState.cued) {
              station.firstPrepared = true;
              station.preparingFirst = false;
            }
            if (event.target === station.player) acceptStationState(event.data, event.target);
          },
          onAutoplayBlocked(event) {
            if (
              (event?.target && event.target !== station.player) ||
              !station.visible ||
              station.cuePending ||
              station.userPaused ||
              (event?.target && !playingVideoMatches(event.target))
            )
              return;
            station.blocked = true;
            station.userPaused = true;
            stationError('Appuie sur Lecture pour démarrer la chaîne.');
          },
          onError(event) {
            if (event?.target && event.target !== station.player) return;
            if (!station.visible) {
              station.preparingFirst = false;
              station.firstPrepared = false;
              return;
            }
            if (event?.target && !playingVideoMatches(event.target)) return;
            const code = event?.data;
            reportStation('Erreur YouTube', code ?? 'inconnue');
            if ((station.usingPrepared || [5, 153].includes(code)) && retryStation()) return;
            const reason =
              {
                2: 'Identifiant vidéo invalide',
                5: 'Impossible de décoder la vidéo',
                100: 'Vidéo supprimée ou privée',
                101: 'Intégration refusée par YouTube',
                150: 'Intégration refusée par YouTube',
                153: 'Le lecteur n’a pas reçu l’identification du site',
              }[code] ?? 'Vidéo indisponible';
            stationError(reason + (Number.isInteger(code) ? ` (YouTube ${code}).` : '.'));
            station.index = -1;
          },
        },
      });
    };
    const prepare = () => (station.videoIds ? create() : resolveAdventVideos(create));
    withYouTubePlayer(prepare, () => {
      station.loading = false;
      if (station.visible) stationError('YouTube est inaccessible.');
    });
  }
  function playingVideoMatches(player) {
    const expected = station.videoIds?.[station.index];
    const url = player.getVideoUrl?.();
    if (!expected || !url) return true;
    try {
      const parsed = new URL(url, location.origin);
      const id =
        parsed.searchParams.get('v') ||
        (parsed.hostname === 'youtu.be' ? parsed.pathname.slice(1) : null) ||
        parsed.pathname.match(/^\/(?:embed|shorts)\/([^/]+)/)?.[1];
      return !id || id === expected;
    } catch {
      return true;
    }
  }
  function acceptStationState(data, player) {
    // Un événement YouTube en retard peut encore concerner une autre vidéo ou une ancienne sélection.
    if (station.revision !== tv.tuning || station.index < 0 || !playingVideoMatches(player)) return;
    if (data !== station.lastState)
      reportStation('État', Object.keys(stationState).find((key) => stationState[key] === data) ?? data);
    if (data === stationState.cued) {
      if (station.cuePending) {
        station.cuePending = false;
        station.lastState = data;
        queueCaptionChecks(player);
        if (station.visible && !station.userPaused && !station.blocked) {
          watchStation();
          playStation(player);
        } else if (station.userPaused && !station.error) {
          clearTimeout(station.timeout);
          stationStatus('');
        }
      }
      requestDraw();
      return;
    }
    if (station.cuePending || data === station.lastState) return;
    if (
      data === stationState.paused &&
      !station.userPaused &&
      player.getPlayerState?.() === stationState.playing
    )
      return;
    station.lastState = data;
    const wasPlaying = station.playing;
    const now = Date.now();
    const searching = stationShowSearch(now);
    if (
      data === stationState.ended &&
      adventEnabled &&
      station.shown &&
      !station.seekHeld &&
      !station.tapeLimit &&
      !station.stillFrame &&
      chapterCanFollow(runtime.advent.chapter + 1)
    ) {
      prepareNextChapter(runtime.advent.chapter + 1);
    }
    const keepChapterPicture =
      data === stationState.ended &&
      station.shown &&
      nextChapterPlayer?.revision === tv.tuning &&
      nextChapterPlayer.day === runtime.advent.chapter + 1 &&
      chapterCanFollow(nextChapterPlayer.day);
    if (data !== stationState.playing)
      maskStation(
        keepChapterPicture ||
          station.stillFrame ||
          (searching &&
            (data === stationState.buffering ||
              data === stationState.paused ||
              (data === stationState.ended && station.seekHeld)))
      );
    if (data === stationState.playing) {
      if (!station.visible || station.userPaused) {
        maskStation();
        player.pauseVideo();
        return;
      }
      clearTimeout(station.timeout);
      if (!station.playing) {
        const relocking = station.shown && station.seekNeedsLock;
        station.seekNeedsLock = false;
        station.revealAt =
          now +
          (continuousChapterRevision === tv.tuning
            ? 0
            : relocking
              ? 100
              : station.shown
                ? resumePictureDelay
                : firstPictureDelay);
        station.mediaStart = player.getCurrentTime?.() ?? null;
        queueCaptionChecks(player, false);
      }
      station.playing = true;
      station.usingPrepared = false;
      station.error = '';
      stationStatus('');
    } else if (data === stationState.paused && station.visible) {
      if (station.seekWasPlaying && (searching || station.seekNeedsLock)) {
        station.userPaused = false;
        playStation(player);
      } else if (wasPlaying) {
        station.userPaused = true;
      }
    } else if (data === stationState.buffering && wasPlaying && !station.userPaused) {
      watchStation();
    } else if (data === stationState.ended) {
      station.ended = true;
      station.userPaused = true;
      if (adventEnabled && !station.seekHeld && !station.tapeLimit && !station.stillFrame)
        finishAdventEpisode(Date.now());
    }
    requestDraw();
  }
  function hasStation() {
    return (
      (!adventEnabled ||
        (!tv.liveChannel &&
          tv.tape &&
          runtime.advent.chapter === tv.channel &&
          runtime.advent.open === tv.channel)) &&
      tv.tuning > 0 &&
      tv.channel >= 1 &&
      tv.channel <= 24 &&
      tv.power === 'on'
    );
  }
  function retryStation() {
    if (!station.ready || !station.visible || station.userPaused || station.retryCount >= 1) return false;
    station.retryCount++;
    station.index = -1;
    station.lastState = null;
    station.cuePending = false;
    maskStation();
    stationStatus('Nouvel essai de chargement…');
    reportStation('Reprise', 'Un nouvel essai de la chaîne');
    watchStation();
    requestDraw();
    return true;
  }
  function watchStation() {
    clearTimeout(station.timeout);
    station.timeout = setTimeout(() => {
      if (!retryStation()) stationError('La chaîne ne répond pas. Appuie sur Lecture pour réessayer.');
    }, 12000);
  }
  function crossTapeDay(action, position, duration, skip, held, now) {
    const direction = action === 'rew' ? -1 : 1;
    const day = runtime.advent.chapter + direction;
    const nextPosition = position + direction * skip;
    if (
      !adventEnabled ||
      !runtime.advent.chapter ||
      !allowedDay(day) ||
      !runtime.advent.marks.has(day) ||
      (direction < 0 ? nextPosition >= 0 : !(duration > 0 && nextPosition >= duration))
    )
      return false;
    const paused = station.userPaused;
    const deckStopped = station.deckStopped;
    const offset = direction < 0 ? -nextPosition : nextPosition - duration;
    if (!selectAdventTapeDay(day, now)) return false;
    station.boundary = { revision: tv.tuning, action, offset, held, paused, deckStopped };
    runtime.advent.tapeProgress = (direction < 0 ? day : day - 1) / 24;
    saveAdvent();
    requestDraw();
    return true;
  }
  function settleTapeBoundary(now) {
    const boundary = station.boundary;
    if (!boundary || boundary.revision !== tv.tuning || !playingVideoMatches(station.player)) return;
    const duration = station.player.getDuration?.();
    if (!Number.isFinite(duration) || duration <= 0) return;
    station.boundary = null;
    const rewind = boundary.action === 'rew';
    const position = rewind ? duration - boundary.offset : boundary.offset;
    station.seekTarget = clamp(position, 0, Math.max(0, duration - 0.65));
    station.seekDisplayUntil = now + 900;
    station.seekPictureUntil = now + (boundary.held ? 840 : 570);
    station.seekSoundUntil = now + (boundary.held ? 660 : 420);
    station.seekDirection = rewind ? -1 : 1;
    station.seekHeld = boundary.held;
    station.deckStopped = boundary.deckStopped;
    station.seekWasPlaying = !boundary.paused;
    station.seekStarted = station.seekNetworkAt = now;
    station.player.seekTo(station.seekTarget, true);
    if (boundary.paused) station.player.pauseVideo();
    else if (boundary.held) slowSearchPicture();
  }
  function stationRemote(action, now, searchStep) {
    if (
      tv.liveChannel ||
      !stationPictureSelected() ||
      (tv.tape && (!adventEnabled || !runtime.advent.chapter)) ||
      !['play', 'stop', 'still', 'rew', 'ff'].includes(action)
    )
      return false;
    if (station.revision !== tv.tuning) syncStation();
    if (action === 'still') {
      if (
        !station.ready ||
        station.index < 0 ||
        station.cuePending ||
        !station.shown ||
        station.error ||
        station.deckStopped ||
        station.tapeLimit === 'ff'
      )
        return true;
      const position = selectedMediaPosition(now, true);
      const duration = station.player.getDuration?.();
      const stepping = station.stillFrame;
      stopStationSearch();
      station.tapeLimit = null;
      station.stillFrame = true;
      station.userPaused = true;
      station.ended = false;
      station.seekWasPlaying = false;
      station.seekTarget = stepping
        ? Math.min(position + 0.04, duration > 0 ? Math.max(position, duration - 0.04) : Infinity)
        : position;
      station.seekDisplayUntil = 0;
      maskStation(true);
      station.player.pauseVideo();
      if (stepping) station.player.seekTo(station.seekTarget, true);
      if (tv.tape && tv.effects !== false && runtime.stageVisible && !document.hidden)
        runtime.applianceAudio?.stillTape();
      indicate('ARRÊT IMAGE', now, true);
      return true;
    }
    if (action === 'rew' || action === 'ff') {
      if (station.boundary?.revision === tv.tuning) return true;
      if (!station.ready || station.index < 0 || station.cuePending || station.error) {
        indicate('CHARGEMENT…', now, true);
        return true;
      }
      const direction = action === 'rew' ? -1 : 1;
      const position = selectedMediaPosition(now, true);
      const duration = station.player.getDuration?.();
      station.seekDuration = Number.isFinite(duration) && duration > 0 ? duration : 0;
      const end = station.seekDuration
        ? Math.max(0, station.seekDuration - (searchStep === undefined ? 0.25 : 0.65))
        : Infinity;
      const indexStep = takeIndexStep();
      const skip = (searchStep ?? (indexStep ? 30 : 10)) * (station.deckStopped ? 5 : 1);
      if (tv.tape && adventEnabled && station.tapeLimit === action) return true;
      station.tapeLimit = null;
      station.stillFrame = false;
      if (crossTapeDay(action, position, station.seekDuration, skip, searchStep !== undefined, now))
        return true;
      const next = position + direction * skip;
      if (
        tv.tape &&
        adventEnabled &&
        (direction < 0
          ? runtime.advent.chapter === 1 && next <= 0
          : runtime.advent.chapter === 24 && station.seekDuration > 0 && next >= station.seekDuration)
      ) {
        stopStationSearch();
        station.tapeLimit = action;
        station.seekTarget = direction < 0 ? 0 : station.seekDuration;
        station.seekWasPlaying = false;
        station.ended = false;
        station.userPaused = true;
        maskStation(direction < 0);
        station.player.pauseVideo();
        station.player.seekTo(direction < 0 ? 0 : Math.max(0, station.seekDuration - 0.25), true);
        tv.message = '';
        rememberEpisode();
        clickTapeLimit();
        requestDraw();
        return true;
      }
      const continuing =
        station.seekHeld && station.seekDirection === direction && station.seekPictureUntil > now;
      if (!continuing) {
        station.seekStarted = now;
        station.seekNetworkAt = now;
        station.seekWasPlaying = !station.userPaused && !station.ended;
      }
      station.seekDirection = direction;
      station.seekHeld = searchStep !== undefined;
      if (station.seekHeld && station.seekWasPlaying) slowSearchPicture();
      else restoreSearchPlayback();
      station.seekTarget = clamp(position + direction * skip, 0, end);
      station.seekDisplayUntil = now + 900;
      station.seekPictureUntil = now + (station.seekHeld ? 840 : 570);
      station.seekSoundUntil = now + (station.seekHeld ? 660 : 420);
      if (!continuing || station.seekTarget !== position || !station.ended) {
        const actual = station.player.getCurrentTime?.();
        const buffering = station.player.getPlayerState?.() === stationState.buffering;
        const networkDue =
          Number.isFinite(actual) &&
          Math.abs(station.seekTarget - actual) >= 3.5 &&
          now - station.seekNetworkAt >= (buffering ? 1200 : 700);
        if (!station.seekHeld || !buffering || networkDue) {
          station.ended = false;
          station.seekNeedsLock = station.shown;
          if (networkDue) station.seekNetworkAt = now;
          station.player.seekTo(station.seekTarget, !station.seekHeld || networkDue);
        }
      }
      indicate(
        (direction < 0 ? '◀◀  ' : '▶▶  ') +
          (adventEnabled ? tapeCounter(now) : counterString(station.seekTarget)),
        now,
        true
      );
      tv.expires = station.seekPictureUntil;
      return true;
    }
    if (station.boundary?.revision === tv.tuning) {
      station.boundary.paused = action !== 'play';
      station.boundary.deckStopped = tv.tape && action === 'stop';
      station.boundary.held = false;
    }
    if (action === 'play' && station.tapeLimit === 'ff') return true;
    station.stillFrame = false;
    station.deckStopped = tv.tape && action === 'stop';
    if (action === 'play' || station.tapeLimit === 'rew') station.tapeLimit = null;
    stopStationSearch();
    const resume =
      action === 'play' && (station.userPaused || station.ended || station.blocked || Boolean(station.error));
    if (adventEnabled && action === 'play' && !resume && !station.playing) return true;
    station.userPaused = !resume;
    station.lastState = null;
    if (!resume) {
      maskStation();
      if (station.ready && station.index >= 0 && !station.cuePending) {
        clearTimeout(station.timeout);
        station.player.pauseVideo();
      }
      return true;
    }

    const reload = Boolean(station.error) && !station.blocked;
    station.error = '';
    station.blocked = false;
    if (reload) {
      station.index = -1;
      station.cuePending = false;
      station.retryCount = 0;
    }
    stationStatus('');
    watchStation();
    if (!station.ready) {
      startStationPlayer();
    } else if (station.index >= 0 && !station.cuePending) {
      const replay = station.ended;
      if (replay) station.player.seekTo(0, true);
      station.ended = false;
      playStation(station.player);
    }
    return true;
  }
  function syncStation() {
    if (typeof window === 'undefined') return false;
    const isolatedVHS = runtime.cassetteDemo;
    const visible =
      hasStation() &&
      !stationTapePicture() &&
      runtime.stageVisible &&
      !document.hidden &&
      !isolatedVHS &&
      (!tv.crtReadyAt || Date.now() >= tv.crtReadyAt);
    // Warm the iframe during the CRT rise, but keep YouTube out of a cold scene.
    if (
      tv.power === 'on' &&
      !tv.liveChannel &&
      runtime.stageVisible &&
      !document.hidden &&
      !isolatedVHS &&
      !station.error
    )
      startStationPlayer();
    const wasVisible = station.visible;
    station.visible = visible;
    if (!visible) {
      maskStation();
      if (wasVisible) {
        stopStationSearch();
        clearTimeout(station.timeout);
        station.lastState = null;
        if (station.ready && !station.cuePending) station.player.pauseVideo();
      }
      stationStatus('');
      return false;
    }
    if (!wasVisible && station.error) stationStatus(station.error);
    if (station.revision !== tv.tuning) {
      station.revision = tv.tuning;
      station.index = -1;
      station.cuePending = false;
      station.lastState = null;
      station.shown = false;
      station.retryCount = 0;
      station.captionChecks = [];
      station.captionHoldUntil = 0;
      station.seekDisplayUntil = 0;
      station.tapeLimit = null;
      station.stillFrame = false;
      stopStationSearch();
      maskStation();
      station.error = '';
      if (station.boundary?.revision !== tv.tuning) station.boundary = null;
      station.deckStopped = station.boundary?.deckStopped ?? false;
      station.userPaused = station.boundary?.paused ?? false;
      station.ended = false;
      station.blocked = false;
      stationStatus('Chargement de la chaîne…');
      watchStation();
      startStationPlayer();
    }
    if (!wasVisible && !station.playing && !station.userPaused && !station.error) watchStation();
    if (!station.ready || station.error) return false;
    if (station.index !== tv.channel - 1) {
      station.index = tv.channel - 1;
      const videoId = station.videoIds[station.index];
      if (!videoId) {
        stationError('Aucune vidéo sur cette chaîne.');
        return false;
      }
      const startAt = station.boundary
        ? station.boundary.action === 'ff'
          ? station.boundary.offset
          : 0
        : adventEnabled
          ? runtime.advent.resume[tv.channel] || 0
          : 0;
      const prepared = station.firstPrepared && station.index === 0 && !startAt;
      station.firstPrepared = false;
      station.preparingFirst = false;
      station.usingPrepared = prepared && !station.userPaused;
      station.cuePending = station.userPaused && !prepared;
      syncStationAudio(false);
      if (station.cuePending) {
        reportStation('Chaîne', 'Préparation de la vidéo ' + tv.channel);
        station.player.cueVideoById(startAt ? { videoId, startSeconds: startAt } : videoId);
      } else if (station.usingPrepared) {
        reportStation('Chaîne', 'Lecture de la première vidéo préparée');
        playStation(station.player);
      } else if (!prepared) {
        reportStation('Chaîne', 'Chargement direct de la vidéo ' + tv.channel);
        station.player.loadVideoById(startAt ? { videoId, startSeconds: startAt } : videoId);
      }
    } else if (!wasVisible && !station.userPaused && !station.cuePending) playStation(station.player);

    const now = Date.now();
    checkStationCaptions(now);
    const observed = station.player.getPlayerState?.();
    if (
      (station.cuePending && observed === stationState.cued) ||
      (!station.userPaused && observed === stationState.playing && station.lastState !== observed) ||
      (station.playing && Number.isInteger(observed) && observed !== stationState.playing)
    ) {
      acceptStationState(observed, station.player);
    }
    if (
      station.boundary &&
      !station.cuePending &&
      [stationState.playing, stationState.paused, stationState.cued].includes(observed)
    )
      settleTapeBoundary(now);
    if (station.boundary) return false;
    if (station.tapeLimit === 'rew' || station.stillFrame) return true;
    if (!station.playing || station.userPaused || now < Math.max(station.revealAt, station.captionHoldUntil))
      return false;
    const mediaTime = station.player.getCurrentTime?.();
    const progressing =
      station.seekDisplayUntil > now ||
      station.mediaStart === null ||
      !Number.isFinite(mediaTime) ||
      mediaTime >= station.mediaStart + 0.45;
    if (!progressing) {
      if (now >= station.revealAt + 4500 && now >= station.seekDisplayUntil) {
        if (!retryStation()) {
          stationError('L’image ne se stabilise pas. Appuie sur Lecture pour réessayer.');
          station.player.pauseVideo();
        }
      }
      return false;
    }
    station.shown = true;
    return true;
  }

  function setPictureVisibility({ snow, searching }) {
    recordedSnowVisible = snow;
    stationSearchVisible = searching;
  }

  return {
    station,
    stationPlayerVars,
    stationState,
    resumePictureDelay,
    startStationPlayer,
    stationPictureSelected,
    stationNeedsDraw,
    stopStationSearch,
    discardNextChapter,
    maskStation,
    releaseStationSearch,
    stationRemote,
    hasStation,
    tickNextChapter,
    withYouTubePlayer,
    disableStationCaptions,
    stationShowSearch,
    searchRunout,
    syncStation,
    syncAudioAfterPicture,
    syncStationAudio,
    chapterCanFollow,
    waitForNextChapter,
    switchToPreparedChapter,
    get nextChapterPlayer() {
      return nextChapterPlayer;
    },
    get pictureAudioReady() {
      return pictureAudioReady;
    },
    allowPictureAudio() {
      pictureAudioReady = true;
    },
    continueChapterAt(revision) {
      continuousChapterRevision = revision;
    },
    setPictureVisibility,
  };
}
