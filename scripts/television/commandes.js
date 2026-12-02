import { clamp } from '../scene/vecteurs.js';

export function createTVCommands({
  tv,
  adventEnabled,
  advent,
  cassette,
  tapeRepair,
  vhsPlayback,
  reduced,
  stage,
  station,
  liveBroadcast,
  tvSettings,
  menuRows,
  menuFields,
  nav,
  sleepChoices,
  tvLanguages,
  colorStandards,
  displayModes,
  transportLabels,
  tapeButton,
  removeTapeButton,
  readout,
  saveAdvent,
  leaveEpisode,
  stopStationSearch,
  discardNextChapter,
  maskStation,
  pictureSourceName,
  dismissAdventNotice,
  requestDraw,
  setTVPower,
  twoDigits,
  tapeMoving,
  absoluteTapePosition,
  playlistTapePosition,
  stationRemote,
  updateAdventUI,
  tapeDuration,
  hasMainsPower,
  openTVAudio,
  updateTransportClock,
  syncTVAudio,
  deckFlap,
  startCassette,
  tapeHeld,
  restoreCameraAfterEject,
  beginTapeStartup,
  rememberEpisode,
  counterString,
  selectedMediaPosition,
  startAdventEpisode,
  sayAdvent,
  chaletMessage,
  playAtRecordedHead,
  startAdventIndex,
  transportState,
}) {
  let lastReadout = '';
  function tuneLiveTV(channel, now) {
    if (tv.transport === 'record') saveAdvent();
    leaveEpisode();
    transportState.adventIndexSearch = null;
    transportState.indexArmed = false;
    stopStationSearch();
    discardNextChapter();
    tv.menu = '';
    tv.transport = 'stop';
    tv.searchPicture = false;
    if (tv.liveChannel && channel !== tv.liveChannel) tv.lastLiveChannel = tv.liveChannel;
    tv.liveChannel = channel;
    tv.avMire = false;
    maskStation();
    liveBroadcast.setLiveAudio(false);
    liveBroadcast.syncLiveTV(now);
    indicate(pictureSourceName(), now, true);
    dismissAdventNotice('tape-needs-sticker');
    requestDraw();
  }
  function selectTVProgramme(number, now) {
    if (!adventEnabled) selectChannel(number, now);
    else if (number === 0) selectChannel(0, now);
    else tuneLiveTV(number, now);
  }
  const timecode = () =>
    `${Math.floor(tv.position / 3600)}:${twoDigits(Math.floor(tv.position / 60) % 60)}:${twoDigits(Math.floor(tv.position) % 60)}`;
  function indicateTransport(now, force = false) {
    tv.message = '';
    tv.transportOSDUntil = tv.osdMode === 1 && !force ? 0 : now + 3800;
    tv.expires = tv.transportOSDUntil;
  }
  function indicate(message, now, force = false) {
    tv.transportOSDUntil = 0;
    tv.message = tv.osdMode !== 1 || force ? message : '';
    tv.expires = Math.max(now, tv.crtReadyAt ?? 0) + 3200;
  }
  function selectChannel(channel, now) {
    tv.liveChannel = 0;
    if (adventEnabled) advent.tapeEnd = false;
    if (channel !== tv.channel) tv.previous = tv.channel;
    tv.channel = channel;
    tv.avMire = false;
    tv.tuning++;
    maskStation();
    setTVPower('on', now);
    if (tv.transport !== 'record') {
      tv.transport = 'stop';
      tv.searchPicture = false;
    }
    indicate(pictureSourceName(), now, true);
  }
  function transport(action, now) {
    if (tapeMoving()) return;
    if (!tv.tape) {
      indicate('INTRODUIRE UNE CASSETTE', now, true);
      return;
    }
    if (action === 'record') {
      if (stage.eraseTabBroken) {
        indicate('CASSETTE PROTEGEE', now, true);
        return false;
      }
      if (adventEnabled) {
        const position = absoluteTapePosition(now, true) ?? advent.tapePosition;
        if (position >= (playlistTapePosition(24, Infinity) ?? Infinity)) return false;
        if (advent.chapter) stationRemote('stop', now);
        leaveEpisode();
        tv.position = position;
        transportState.adventRecordHead = true;
        advent.tapeEnd = false;
        transportState.nextSnowSave = 0;
        updateAdventUI();
      }
    }
    if (adventEnabled && tv.transport === 'record' && action !== 'record') saveAdvent();
    if (action === 'stop' || action === 'pause') {
      tv.transport = action;
      tv.timerRecording = false;
      tv.recordUntil = 0;
      tv.searchPicture = false;
      indicateTransport(now);
      return;
    }
    if (action === 'still') {
      if (tv.transport === 'still') tv.position = Math.min(tv.position + 0.04, tapeDuration());
      if (tv.effects !== false && stage.stageVisible && !document.hidden) stage.applianceAudio?.stillTape();
    }
    if (transportState.indexArmed && (action === 'rew' || action === 'ff')) {
      tv.position = clamp(tv.position + (action === 'rew' ? -30 : 30), 0, tapeDuration());
      transportState.indexArmed = false;
      tv.transport = 'play';
      indicateTransport(now, true);
      return;
    }
    const watching =
      ['play', 'still', 'pause'].includes(tv.transport) ||
      (tv.searchPicture && ['rew', 'ff'].includes(tv.transport));
    tv.searchPicture = watching && ['rew', 'ff'].includes(action);
    if (action === 'play' && !watching && !reduced.matches) tv.syncUntil = now + 220;
    tv.transport = action;
    if (action !== 'record') {
      tv.timerRecording = false;
      tv.recordUntil = 0;
    }
    indicateTransport(now);
    return true;
  }
  function moveMenu(direction) {
    const rows = menuRows[tv.menu];
    tv.selection = (tv.selection + direction + rows.length) % rows.length;
    tvSettings.clockEntry = '';
  }
  function editMenu(direction, now, confirm = false) {
    const i = tv.selection;
    if (tv.menu === 'MENU PRINCIPAL') {
      if (direction > 0 || confirm) {
        tv.menu = nav[i];
        tv.selection = 0;
      }
      return;
    }
    if (tv.menu === 'TIMER') {
      if (!confirm && direction < 0) return;
      if (i === 0) tvSettings.setVhsTimer(now);
      else if (i === 1) {
        const start = tvSettings.clockDate(now + 60000);
        tvSettings.timerPlan = {
          minutes: start.getHours() * 60 + start.getMinutes(),
          channel: tv.channel || 1,
          duration: 30,
        };
        tv.menu = 'PROGRAMMATION';
        tv.selection = 0;
        tvSettings.clockEntry = '';
      } else tvSettings.clearVhsTimer(now);
      return;
    }
    if (tv.menu === 'PROGRAMMATION') {
      if (i === 3) {
        if (confirm || direction > 0) tvSettings.setVhsTimer(now, { ...tvSettings.timerPlan });
      } else if (confirm) {
        if (tvSettings.clockEntry && i === 0) tvSettings.timerClockEdit(Number(tvSettings.clockEntry));
        tvSettings.clockEntry = '';
        moveMenu(1);
      } else if (i === 0)
        tvSettings.timerPlan.minutes = (tvSettings.timerPlan.minutes + 1440 + direction) % 1440;
      else if (i === 1) tvSettings.timerPlan.channel = (tvSettings.timerPlan.channel + 25 + direction) % 25;
      else tvSettings.timerPlan.duration = clamp(tvSettings.timerPlan.duration + direction * 5, 5, 240);
      return;
    }
    if (tv.menu === 'HORLOGE') {
      if (confirm) {
        if (tvSettings.clockEntry) tvSettings.updateClock(now, Number(tvSettings.clockEntry), 0);
        tvSettings.clockEntry = '';
        tv.menu = 'INSTALLATION';
        tv.selection = 3;
      } else tvSettings.updateClock(now, null, direction);
      return;
    }
    const key = menuFields[tv.menu][i];
    if (key === 'sleep') {
      tvSettings.sleepChoice =
        (tvSettings.sleepChoice + direction + sleepChoices.length) % sleepChoices.length;
      tv.sleepUntil = tvSettings.sleepChoice ? now + sleepChoices[tvSettings.sleepChoice] * 60000 : 0;
      return;
    }
    if (key === 'mire' || key === 'clock') {
      if (direction > 0 || confirm) {
        tv.menu = key === 'clock' ? 'HORLOGE' : '';
        tv.selection = 0;
        tvSettings.clockEntry = '';
        if (key === 'mire') {
          selectChannel(0, now);
          tv.avMire = true;
        }
      }
      return;
    }
    if (confirm && typeof tv[key] !== 'boolean') return;
    if (key === 'language' || key === 'standard' || key === 'osdMode') {
      const length =
        key === 'language'
          ? tvLanguages.length
          : key === 'standard'
            ? colorStandards.length
            : displayModes.length;
      tv[key] = (tv[key] + direction + length) % length;
    } else if (typeof tv[key] === 'boolean') tv[key] = !tv[key];
    else tv[key] = clamp(tv[key] + direction, 0, 24);
    tvSettings.saveTVSettings();
  }
  function frontIndicators() {
    const powered = hasMainsPower();
    return {
      tv_standby: powered && tv.power === 'standby',
      tv_record: powered && tv.transport === 'record',
      tv_timer: powered && Boolean(tv.timer || tv.timerRecording),
    };
  }
  function command(action, now = Date.now(), searchStep) {
    if (action === 'play' && tv.liveChannel && !tv.tape) return;
    if (!hasMainsPower() && action !== 'mains') return;
    if (
      adventEnabled &&
      tv.power !== 'on' &&
      !['power', 'mains', 'tape', 'removeTape', 'stop', 'eject', 'forceEject'].includes(action)
    )
      return;
    if (tapeRepair.motion && action !== 'forceEject' && action !== 'mains') return;
    if (
      vhsPlayback.nextChapterPlayer?.ending &&
      [
        'stop',
        'still',
        'play',
        'rew',
        'ff',
        'record',
        'power',
        'mains',
        'eject',
        'forceEject',
        'tape',
      ].includes(action)
    )
      discardNextChapter();
    openTVAudio();
    updateTransportClock(now);
    if (transportState.adventIndexSearch) {
      if (action === 'rew' || action === 'ff' || action === 'index') return;
      if (['stop', 'play', 'record', 'eject', 'forceEject', 'power', 'mains'].includes(action)) {
        transportState.adventIndexSearch = null;
        tv.message = '';
      }
    }
    // En marche, le premier appui arrête la bande et le suivant l’éjecte. En veille, un seul suffit.
    if (action !== 'stop') transportState.stopArmed = false;
    if ((action === 'stop' || action === 'eject') && tv.tape && cassette.phase === 'loaded') {
      if (
        tv.transport === 'stop' &&
        (action === 'eject' || tv.power === 'standby' || transportState.stopArmed)
      )
        return command('forceEject', now);
      if (tv.effects !== false && stage.stageVisible && !document.hidden) stage.applianceAudio?.stopDeck();
      cassette.pendingPlay = false;
      cassette.focusOnPlay = false;
      stationRemote('stop', now);
      transport('stop', now);
      transportState.stopArmed = true;
    } else if (action === 'mains') {
      if (adventEnabled) {
        if (tv.transport === 'record') saveAdvent();
        leaveEpisode();
      }
      const cuttingPower = hasMainsPower();
      setTVPower(cuttingPower ? 'off' : 'standby', now);
      tv.menu = '';
      tv.transport = 'stop';
      if (cuttingPower) {
        if (tapeMoving()) cassette.pauseAt = now;
        Object.assign(cassette, { pendingPlay: false, resumeDay: 0, focusOnPlay: false });
        Object.assign(deckFlap, { from: 0, target: 0, duration: 0, releaseAt: 0 });
        tv.digits = '';
        tv.message = '';
        tv.transportOSDUntil = 0;
        transportState.indexArmed = false;
        tv.timer = 0;
        tvSettings.timerProgramme = null;
        tv.timerRecording = false;
        tv.sleepUntil = tv.recordUntil = 0;
        tvSettings.sleepChoice = 0;
      } else if (cassette.pauseAt !== null) {
        cassette.start += now - cassette.pauseAt;
        cassette.pauseAt = null;
        cassette.resumeInStandby = cassette.phase === 'load';
      }
    } else if (action === 'removeTape') {
      if (cassette.phase === 'out') startCassette('remove', now);
    } else if (action === 'tape' || action === 'forceEject') {
      if (tapeHeld() || tapeMoving() || (tv.power === 'off' && action !== 'tape')) return;
      if (cassette.phase === 'loaded') {
        if (adventEnabled) {
          if (tv.transport === 'record') saveAdvent();
          leaveEpisode();
        }
        tv.tape = false;
        tv.transport = 'stop';
        tv.position = 0;
        tv.timerRecording = false;
        tv.recordUntil = 0;
        tv.menu = '';
        tv.digits = '';
        tv.syncUntil = 0;
        transportState.indexArmed = false;
        startCassette('eject', now);
        restoreCameraAfterEject();
        if (tv.power === 'on') indicate('', now);
      } else if (action === 'tape') {
        tv.menu = '';
        tv.digits = '';
        transportState.indexArmed = false;
        startCassette('load', now);
      }
    } else if (
      action === 'play' &&
      (cassette.phase === 'load' ||
        stage.tapeStartup ||
        (tv.tape && tv.power === 'on' && now < tv.crtReadyAt))
    ) {
      cassette.pendingPlay = true;
      if (cassette.phase === 'loaded' && !stage.tapeStartup) beginTapeStartup(now);
    } else if (tv.power !== 'off') {
      const digit = /^\d$/.test(action);
      if (action !== 'index' && action !== 'rew' && action !== 'ff') transportState.indexArmed = false;
      if (!digit) tv.digits = '';
      if (action === 'power') {
        if (adventEnabled && tv.power === 'on') rememberEpisode();
        setTVPower(tv.power === 'on' ? 'standby' : 'on', now);
        if (adventEnabled && tv.power === 'on') {
          if (!tv.tape) tuneLiveTV(1, now);
          else tv.liveChannel = 0;
        }
        tv.menu = '';
        if (tv.transport !== 'record') {
          tv.transport = 'stop';
          tv.timerRecording = false;
          tv.recordUntil = 0;
        }
        if (tv.power === 'on') indicate(pictureSourceName(), now, true);
        else {
          tv.message = '';
          tv.transportOSDUntil = 0;
          tv.sleepUntil = 0;
          tvSettings.sleepChoice = 0;
        }
      } else if (action === 'menu' && tv.power === 'on') {
        tv.menu = tv.menu ? '' : 'MENU PRINCIPAL';
        tv.selection = 0;
        tvSettings.clockEntry = '';
      } else if (action === 'timer' && tv.power === 'on') {
        tv.menu = 'TIMER';
        tv.selection = 0;
      } else if (action === 'clear') {
        if (tv.menu === 'TIMER') {
          tv.timer = 0;
          tvSettings.timerProgramme = null;
        }
        if (tv.menu === 'HORLOGE' && tvSettings.clockEntry) {
          tvSettings.clockEntry = '';
        } else if (tv.menu) tv.menu = '';
        else if (tv.tape && !tapeMoving()) {
          const position = absoluteTapePosition(now, true);
          if (position !== null) {
            transportState.tapeCounterZero = position;
            indicate('COMPTEUR REMIS À ZÉRO', now, true);
            tv.transportOSDUntil = tv.expires;
          }
        } else indicate(pictureSourceName(), now, true);
        tv.digits = '';
      } else if (action === 'av' && tv.power === 'on') {
        tv.menu = '';
        if (adventEnabled && tv.channel === 0 && !tv.liveChannel) tuneLiveTV(tv.lastLiveChannel, now);
        else {
          if (tv.liveChannel) tv.lastLiveChannel = tv.liveChannel;
          selectChannel(!adventEnabled && tv.channel === 0 ? tv.previous || 1 : 0, now);
        }
      } else if (action === 'osd' && tv.power === 'on') {
        tv.osdMode = (tv.osdMode + 1) % displayModes.length;
        indicate('OSD ' + displayModes[tv.osdMode], now, true);
        tvSettings.saveTVSettings();
      } else if (action === 'standard' && tv.power === 'on') {
        tv.standard = (tv.standard + 1) % colorStandards.length;
        indicate('SYSTÈME ' + tvSettings.tr(colorStandards[tv.standard]), now, true);
        tvSettings.saveTVSettings();
      } else if (action === 'format' && tv.power === 'on') {
        tv.widescreen = !tv.widescreen;
        indicate('FORMAT ' + (tv.widescreen ? '16:9' : '4:3'), now, true);
        tvSettings.saveTVSettings();
      } else if (action === 'help' && tv.power === 'on') {
        tv.menu = '';
        indicate('AIDE : MENU POUR LES RÉGLAGES', now, true);
      } else if (tv.menu) {
        if (tv.menu === 'HORLOGE' && digit) tvSettings.enterClockDigit(action, now);
        else if (tv.menu === 'PROGRAMMATION' && digit && tv.selection === 0) {
          tvSettings.clockEntry += action;
          if (tvSettings.clockEntry.length >= 4) {
            tvSettings.timerClockEdit(Number(tvSettings.clockEntry));
            tvSettings.clockEntry = '';
          }
        }
        if (action === 'progUp' || action === 'progDown') moveMenu(action === 'progUp' ? -1 : 1);
        if (action === 'volUp' || action === 'volDown' || action === 'ok')
          editMenu(action === 'volDown' ? -1 : 1, now, action === 'ok');
      } else if (digit || action === 'progUp' || action === 'progDown' || action === 'previous') {
        if (digit) {
          if (!adventEnabled) setTVPower('on', now);
          if (tv.digits && now < tv.digitUntil) {
            const day = Number(tv.digits + action);
            selectTVProgramme(day, now);
            tv.digits = '';
          } else {
            tv.digits = action;
            tv.digitUntil = now + 780;
            indicate(`P ${action}–`, now, true);
          }
        } else {
          if (adventEnabled) {
            const direction = action === 'progUp' ? 1 : -1;
            const channels = liveBroadcast.liveChannelIds;
            const current = channels.indexOf(tv.liveChannel);
            const start = direction > 0 ? 0 : channels.length - 1;
            const next =
              action === 'previous'
                ? tv.lastLiveChannel
                : !tv.liveChannel
                  ? channels[start]
                  : channels[(Math.max(current, 0) + direction + channels.length) % channels.length];
            tuneLiveTV(next, now);
          } else
            selectChannel(
              action === 'previous'
                ? tv.previous
                : (Math.min(tv.channel, 24) + (action === 'progUp' ? 1 : -1) + 25) % 25,
              now
            );
        }
      } else if (tv.power === 'on') {
        if (action === 'volUp' || action === 'volDown') {
          tv.volume = clamp(tv.volume + (action === 'volUp' ? 1 : -1), 0, 24);
          tv.mute = false;
          tvSettings.saveTVSettings();
          indicate(`VOLUME ${String(tv.volume).padStart(2, '0')}`, now);
        } else if (action === 'mute') {
          tv.mute = !tv.mute;
          indicate(tv.mute ? 'SON COUPÉ' : `VOLUME ${tv.volume}`, now, true);
        } else if (action === 'ok') {
          if (tv.liveChannel) indicate(pictureSourceName(), now, true);
          else if (tv.tape) indicateTransport(now, true);
          else
            indicate(
              vhsPlayback.hasStation() && station.shown
                ? counterString(selectedMediaPosition(now))
                : pictureSourceName(),
              now,
              true
            );
        } else if (action === 'index' && !tv.liveChannel) {
          if (tv.tape || vhsPlayback.hasStation()) {
            transportState.indexArmed = true;
            indicate('INDEX  ◀◀ / ▶▶', now, true);
          } else indicate('INTRODUIRE UNE CASSETTE', now, true);
        } else if (action === 'record' && tv.transport === 'record' && tv.tape) {
          tv.recordUntil = (tv.recordUntil > now ? tv.recordUntil : now) + 1800000;
          const minutes = Math.ceil((tv.recordUntil - now) / 60000);
          indicate('OTR ' + minutes + ' MIN', now, true);
        } else if (tv.liveChannel && !tv.tape && ['rew', 'ff', 'record', 'still', 'stop'].includes(action)) {
          // The live schedule cannot be stopped or scrubbed.
        } else if (adventEnabled && action === 'play' && tv.tape && !advent.chapter) {
          if (tv.transport === 'record') transport('stop', now);
          playAtRecordedHead(now);
        } else if (adventEnabled && action === 'play' && !advent.chapter) {
          startAdventEpisode(advent.open, now);
        } else if (
          adventEnabled &&
          tv.tape &&
          transportState.indexArmed &&
          (action === 'rew' || action === 'ff')
        ) {
          transportState.indexArmed = false;
          startAdventIndex(action, now);
        } else if (action === 'stop') {
          stationRemote(action, now);
        } else if (stationRemote(action, now, searchStep)) {
          // Television transport is controlled through the embedded player.
        } else if (['rew', 'ff', 'record', 'play', 'still'].includes(action)) {
          transport(action === 'play' && tv.transport === 'play' ? 'pause' : action, now);
        }
      }
    }
    updateTVControls();
    syncTVAudio(now);
    requestDraw();
  }
  function updateTVControls() {
    const phaseLabel = {
      load: 'Insertion de la cassette',
      eject: 'Éjection de la cassette',
      out: 'Cassette éjectée',
      remove: 'Retrait de la cassette',
    }[cassette.phase];
    const indicators = frontIndicators();
    const state =
      (phaseLabel ||
        (tv.power === 'off'
          ? 'Hors tension'
          : tv.power === 'standby'
            ? 'En veille'
            : `${pictureSourceName()}${tv.tape ? ' · cassette insérée' : ''}${transportLabels[tv.transport] ? ' · ' + transportLabels[tv.transport] : ''}${tv.mute ? ' · son coupé' : ''}`)) +
      (tv.power === 'standby' && indicators.tv_record ? ' · ENREG.' : '') +
      (indicators.tv_timer ? ' · TIMER' : '');
    if (lastReadout !== state) {
      readout.textContent = state;
      lastReadout = state;
    }
    tapeButton.textContent =
      cassette.phase === 'out'
        ? 'Réinsérer la cassette'
        : tv.tape || cassette.phase === 'eject'
          ? 'Éjecter la cassette'
          : adventEnabled
            ? 'Insérer la cassette'
            : 'Insérer une cassette de démo';
    tapeButton.disabled = tapeMoving() || tv.power === 'off';
    removeTapeButton.disabled = tv.power === 'off';
    removeTapeButton.hidden = cassette.phase !== 'out';
  }
  return {
    indicate,
    indicateTransport,
    tuneLiveTV,
    selectTVProgramme,
    selectChannel,
    transport,
    command,
    updateTVControls,
    frontIndicators,
  };
}
