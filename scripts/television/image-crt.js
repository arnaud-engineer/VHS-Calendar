export function createCrtImage({
  cassette,
  adventEnabled,
  tv,
  adventTapeSnow,
  stationPictureSelected,
  programName,
  hasStation,
  tapeCounter,
  counterString,
  selectedMediaPosition,
  adventRecordedSnow,
  reduced,
  tapeBlackAtEnd,
  blindDeckWind,
  untunedLiveTV,
  displayModes,
  tvLanguages,
  colorStandards,
  clockDisplayValues,
  twoDigits,
  tvSettings,
  tr,
  display,
  uploadCRTLayer,
  osdLayer,
  gl,
  paintTapePicture,
  videoLayer,
  paintOsdText,
  menuRows,
  paintTransport,
}) {
  let osdKey = '',
    videoKey = '';

  function paintCRT(now, { station, broadcast, advent, adventIndexSearch, tapeStartup }) {
    const showingDeck = !tv.liveChannel;
    const waitingForTapePicture =
      showingDeck && cassette.focusOnPlay && adventEnabled && advent.chapter && !station.error;
    let caption = (now < tv.expires && tv.message) || (waitingForTapePicture ? 'VHS  ▶' : '');
    if (
      !adventEnabled &&
      !caption &&
      !adventTapeSnow() &&
      (tv.osdMode === 2 ||
        (stationPictureSelected() && !station.userPaused && !station.error && broadcast.hidden))
    )
      caption = programName();
    const showTapeCounter =
      showingDeck && tv.tape && (!adventEnabled || !advent.chapter) && (now < tv.transportOSDUntil || tv.osdMode === 3);
    const showVideoCounter =
      showingDeck &&
      (!tv.tape || (adventEnabled && advent.chapter)) &&
      (tv.osdMode === 3 || (adventEnabled && tv.osdMode === 2) || (tv.tape && now < tv.transportOSDUntil)) &&
      hasStation() &&
      (station.shown || station.playing);
    const indexSearch = showingDeck && adventIndexSearch;
    const transportVisible = indexSearch || showTapeCounter || showVideoCounter;
    const counter = transportVisible
      ? tv.tape
        ? tapeCounter(now)
        : counterString(selectedMediaPosition(now))
      : '';
    const pausedChannel =
      showingDeck && stationPictureSelected() && station.revision === tv.tuning && station.userPaused && !station.error;
    const deckStopped =
      showingDeck &&
      tv.tape &&
      station.revision === tv.tuning &&
      adventEnabled &&
      advent.chapter &&
      station.deckStopped &&
      station.tapeLimit !== 'rew';
    const mode = indexSearch
      ? indexSearch.direction < 0
        ? 'rew'
        : 'ff'
      : showTapeCounter
        ? tv.transport
        : deckStopped
          ? station.seekSoundUntil > now
            ? station.seekDirection < 0
              ? 'rew'
              : 'ff'
            : 'stop'
          : pausedChannel
            ? station.stillFrame
              ? 'still'
              : 'pause'
            : showVideoCounter
              ? 'play'
              : '';
    const searching = tv.searchPicture && ['rew', 'ff'].includes(tv.transport);
    const menu = tv.menu;
    const tapePicture =
      !tv.liveChannel && tv.tape && (['play', 'still', 'pause'].includes(tv.transport) || searching);
    const acquiring = tapePicture && now < tv.syncUntil;
    const snowOnTape = adventRecordedSnow(now);
    const videoSource =
      tv.power !== 'on' || menu || acquiring || tapeStartup || snowOnTape
        ? 0
        : tapePicture
          ? searching
            ? 3
            : 2
          : tv.channel === 0 && tv.avMire
            ? 1
            : 0;
    const rate = reduced.matches ? 1 : 25;
    const pictureIndex = tapePicture ? Math.floor(tv.position * rate + 1e-6) : 0;
    if (videoSource) {
      const searchField = searching ? (reduced.matches ? 5 : Math.floor(now / 40)) : null;
      const key = `${videoSource}:${pictureIndex}:${tv.standard}:${tv.speed}:${searchField}`;
      if (videoKey !== key) {
        paintTapePicture(tapePicture, pictureIndex / rate, searchField);
        uploadCRTLayer(videoLayer, gl.TEXTURE5);
        videoKey = key;
      }
    }
    const blackBackground =
      !menu &&
      !snowOnTape &&
      Boolean(indexSearch || tapeBlackAtEnd() || deckStopped || blindDeckWind());
    const blueBackground =
      !snowOnTape &&
      !blackBackground &&
      !tapeStartup &&
      Boolean(
        menu ||
          ((tv.blue || (!tv.liveChannel && tv.channel === 0)) &&
            !untunedLiveTV() &&
            !adventTapeSnow() &&
            !videoSource &&
            !acquiring &&
            !stationPictureSelected())
      );
    const hasTimer = Boolean(tv.timer);
    const settings =
      menu === 'IMAGE'
        ? [tv.brightness, tv.color, tv.contrast, tv.detail]
        : menu === 'SON'
          ? [tv.volume, tv.avl ? 'OUI' : 'NON']
          : menu === 'RÉGLAGES'
            ? [
                displayModes[tv.osdMode],
                tv.effects ? 'OUI' : 'NON',
                tv.widescreen ? '16:9' : '4:3',
                tv.standbyClock ? 'OUI' : 'NON',
                tv.sleepUntil > now ? Math.ceil((tv.sleepUntil - now) / 60000) + ' MIN' : 'ARRÊT',
              ]
            : menu === 'BANDE'
              ? [tv.speed ? 'LP' : 'SP', tv.loop ? 'ACT.' : 'DÉSACT.']
              : menu === 'INSTALLATION'
                ? [tvLanguages[tv.language], colorStandards[tv.standard], tv.blue ? 'OUI' : 'NON', null, null]
                : menu === 'HORLOGE'
                  ? clockDisplayValues(now)
                  : menu === 'PROGRAMMATION'
                    ? [
                        twoDigits(Math.floor(tvSettings.timerPlan.minutes / 60)) +
                          ':' +
                          twoDigits(tvSettings.timerPlan.minutes % 60),
                        tvSettings.timerPlan.channel === 0 ? 'AV' : String(tvSettings.timerPlan.channel),
                        tvSettings.timerPlan.duration + ' MIN',
                        null,
                      ]
                    : null;
    if (tvSettings.clockEntry && (menu === 'HORLOGE' || menu === 'PROGRAMMATION'))
      settings[tv.selection] = tvSettings.clockEntry + '–';
    caption = tr(caption);
    const key = JSON.stringify([
      tv.language,
      tv.power,
      caption,
      menu,
      tv.selection,
      hasTimer,
      blueBackground,
      counter,
      mode,
      settings,
      blackBackground,
    ]);
    if (key === osdKey) return videoSource;
    osdKey = key;
    display.clearRect(0, 0, 320, 240);
    if (tv.power === 'on') {
      if (blueBackground || blackBackground) {
        display.fillStyle = blackBackground ? '#000000' : '#13268a';
        display.fillRect(0, 0, 320, 240);
      }
      if (menu) {
        paintOsdText(tr(menu), 23, 27, 1.7, 14, 274, '#fff6a9');
        for (let i = 0; i < menuRows[menu].length; i++) {
          let y = 55 + i * 25;
          if (i === tv.selection) {
            display.fillStyle = '#356bb0';
            display.fillRect(17, y - 3, 286, 20);
          }
          paintOsdText(tr(menuRows[menu][i]), 23, y, 1.5, 14, 181, '#e8f2e5');
          if (settings?.[i] != null) {
            const value = settings[i];
            const shown =
              typeof value === 'number'
                ? `[${'|'.repeat(Math.round(value / 3))}${'-'.repeat(8 - Math.round(value / 3))}]`
                : tr(value);
            paintOsdText(shown, 206, y, 1.5, 14, 95, '#e8f2e5');
          }
        }
        paintOsdText(
          tr(
            menu === 'TIMER'
              ? '↑ ↓ Sélect.   OK Confirmer'
              : menu === 'HORLOGE' || menu === 'PROGRAMMATION'
                ? '0–9 Saisie   ← → Réglage   OK'
                : '↑ ↓ Sélect.  ← → Réglage   MENU'
          ),
          21,
          210,
          1.35,
          9,
          278,
          '#fff6a9'
        );
      } else {
        if (transportVisible || pausedChannel) paintTransport(counter, mode);
        if (caption) {
          paintOsdText(caption, 68, 43, 1.6, 14, 214, '#dbeff3');
          if (caption.startsWith('VOLUME')) {
            display.fillStyle = '#dbeff3';
            for (let i = 0; i < tv.volume; i++) display.fillRect(68 + i * 7, 65, 5, 7);
          }
        }
      }
    }
    uploadCRTLayer(osdLayer, gl.TEXTURE4);
    return videoSource;
  }
  return {
    paintCRT,
    get osdKey() {
      return osdKey;
    },
    get videoKey() {
      return videoKey;
    },
  };
}
