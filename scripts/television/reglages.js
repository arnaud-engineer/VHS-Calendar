import { clamp } from '../scene/vecteurs.js';

export const tvSettingsStorageKey = 'philips-14pv101-settings';
export const twoDigits = (value) => String(value).padStart(2, '0');

export function createTVSettings(tv, indicate) {
  const tvLanguages = ['FRANÇAIS', 'ENGLISH'];
  const colorStandards = ['AUTO', 'PAL', 'SECAM', 'N&B'];
  const menuRows = {
    'MENU PRINCIPAL': ['Image', 'Son', 'Réglages', 'Bande', 'Installation'],
    IMAGE: ['Lumière', 'Couleur', 'Contraste', 'Définition'],
    SON: ['Volume', 'Contr. volume auto'],
    RÉGLAGES: ['OSD', 'Bruits de l’appareil', 'Format image', 'Horloge en veille', 'Mise en veille'],
    BANDE: ['Vitesse de bande', 'Lecture en boucle'],
    INSTALLATION: ['Langue', 'Système couleur', 'Fond bleu', 'Réglage horloge', 'Mire AV'],
    HORLOGE: ['Heure', 'Année', 'Mois', 'Jour'],
    TIMER: ['Démonstration dans 30 s', 'Programmer', 'Annuler la programmation'],
    PROGRAMMATION: ['Début', 'Programme', 'Durée', 'Confirmer'],
  };
  const menuFields = {
    IMAGE: ['brightness', 'color', 'contrast', 'detail'],
    SON: ['volume', 'avl'],
    RÉGLAGES: ['osdMode', 'effects', 'widescreen', 'standbyClock', 'sleep'],
    BANDE: ['speed', 'loop'],
    INSTALLATION: ['language', 'standard', 'blue', 'clock', 'mire'],
  };
  const nav = ['IMAGE', 'SON', 'RÉGLAGES', 'BANDE', 'INSTALLATION'];
  const englishOSD = {
    'MENU PRINCIPAL': 'MAIN MENU',
    IMAGE: 'PICTURE',
    SON: 'SOUND',
    RÉGLAGES: 'SETTINGS',
    BANDE: 'TAPE',
    INSTALLATION: 'INSTALLATION',
    HORLOGE: 'CLOCK',
    Image: 'Picture',
    Son: 'Sound',
    Réglages: 'Settings',
    Bande: 'Tape',
    Installation: 'Installation',
    Lumière: 'Brightness',
    Couleur: 'Colour',
    Contraste: 'Contrast',
    Définition: 'Sharpness',
    Volume: 'Volume',
    'Contr. volume auto': 'Auto volume',
    'Bruits de l’appareil': 'Appliance sounds',
    'Format image': 'Picture format',
    'Horloge en veille': 'Standby clock',
    'Vitesse de bande': 'Tape speed',
    'Lecture en boucle': 'Repeat play',
    Langue: 'Language',
    'Système couleur': 'Colour system',
    'Fond bleu': 'Blue background',
    'Réglage horloge': 'Set clock',
    'Mire AV': 'AV test card',
    'Mise en veille': 'Sleep timer',
    PROGRAMMATION: 'SCHEDULE',
    Programmer: 'Schedule',
    Début: 'Start',
    Programme: 'Programme',
    Durée: 'Length',
    Confirmer: 'Confirm',
    ARRÊT: 'OFF',
    Heure: 'Time',
    Année: 'Year',
    Mois: 'Month',
    Jour: 'Day',
    'Démonstration dans 30 s': 'Demo in 30 seconds',
    'Annuler la programmation': 'Cancel timer',
    OUI: 'ON',
    NON: 'OFF',
    'ACT.': 'ON',
    'DÉSACT.': 'OFF',
    'N&B': 'B&W',
    'INTRODUIRE UNE CASSETTE': 'INSERT A TAPE',
    'SON COUPÉ': 'MUTED',
    'TIMER PROGRAMMÉ': 'TIMER SET',
    'TIMER ANNULÉ': 'TIMER CANCELLED',
    'AIDE : MENU POUR LES RÉGLAGES': 'HELP: MENU FOR SETTINGS',
    'COMPTEUR REMIS À ZÉRO': 'COUNTER RESET',
    'CASSETTE PROTEGEE': 'CASSETTE PROTECTED',
    'CHARGEMENT…': 'LOADING…',
    '↑ ↓ Sélect.   OK Confirmer': '↑ ↓ Select   OK Confirm',
    '↑ ↓ Sélect.  ← → Réglage   MENU': '↑ ↓ Select  ← → Adjust   MENU',
    '0–9 Saisie   ← → Réglage   OK': '0–9 Entry   ← → Adjust   OK',
  };
  const tr = (text) => (tv.language === 1 ? (englishOSD[text] ?? text) : text);
  const settingKeys = [
    'language',
    'standard',
    'effects',
    'widescreen',
    'standbyClock',
    'clockOffset',
    'brightness',
    'color',
    'contrast',
    'detail',
    'avl',
    'loop',
    'speed',
    'osdMode',
    'blue',
    'volume',
  ];
  try {
    const saved = JSON.parse(localStorage.getItem(tvSettingsStorageKey) || '{}');
    for (const field of settingKeys) {
      const value = saved?.[field];
      if (typeof value !== typeof tv[field]) continue;
      if (typeof value === 'boolean') tv[field] = value;
      else if (Number.isFinite(value))
        tv[field] =
          field === 'clockOffset'
            ? clamp(value, -2e12, 2e12)
            : Math.round(clamp(value, 0, { language: 1, standard: 3, osdMode: 3 }[field] ?? 24));
    }
  } catch {}
  function saveTVSettings() {
    try {
      localStorage.setItem(
        tvSettingsStorageKey,
        JSON.stringify(Object.fromEntries(settingKeys.map((field) => [field, tv[field]])))
      );
    } catch {}
  }
  function speakerVolume() {
    const level = tv.volume / 24;
    return tv.avl ? 0.87 * level ** 1.16 : level;
  }
  let clockEntry = '';
  function clockDate(now) {
    return new Date(now + tv.clockOffset);
  }
  function clockText(now) {
    const date = clockDate(now);
    return twoDigits(date.getHours()) + ':' + twoDigits(date.getMinutes());
  }
  function clockDisplayValues(now) {
    const current = clockDate(now);
    return [
      clockText(now),
      String(current.getFullYear()),
      twoDigits(current.getMonth() + 1),
      twoDigits(current.getDate()),
    ];
  }
  function updateClock(now, value, direction) {
    const date = clockDate(now);
    const selected = tv.selection;
    const year = date.getFullYear(),
      month = date.getMonth();
    const day = date.getDate();
    if (selected === 0) {
      if (value === null) date.setMinutes(date.getMinutes() + direction);
      else {
        const hours = Math.floor(value / 100),
          minutes = value % 100;
        if (hours > 23 || minutes > 59) return;
        date.setHours(hours, minutes);
      }
    } else if (selected === 1) {
      const next = clamp(value ?? year + direction, 1970, 2099);
      date.setDate(1);
      date.setFullYear(next);
      date.setDate(Math.min(day, new Date(next, month + 1, 0).getDate()));
    } else if (selected === 2) {
      const next = value === null ? (month + direction + 12) % 12 : clamp(value - 1, 0, 11);
      date.setDate(1);
      date.setMonth(next);
      date.setDate(Math.min(day, new Date(year, next + 1, 0).getDate()));
    } else date.setDate(clamp(value ?? day + direction, 1, new Date(year, month + 1, 0).getDate()));
    tv.clockOffset = date.getTime() - now;
    saveTVSettings();
  }
  function enterClockDigit(action, now) {
    clockEntry += action;
    if (clockEntry.length >= (tv.selection < 2 ? 4 : 2)) {
      updateClock(now, Number(clockEntry), 0);
      clockEntry = '';
    }
  }
  const tapeDuration = () => (tv.speed ? 720 : 360);
  const sleepChoices = [0, 15, 30, 60, 90];
  let sleepChoice = 0,
    timerPlan = { minutes: 0, channel: 1, duration: 30 },
    timerProgramme = null;
  function setVhsTimer(now, programme = null) {
    timerProgramme = programme;
    if (programme) {
      const clock = clockDate(now);
      const start = clockDate(now);
      start.setHours(Math.floor(programme.minutes / 60), programme.minutes % 60, 0, 0);
      if (start <= clock) start.setDate(start.getDate() + 1);
      tv.timer = start.getTime() - tv.clockOffset;
    } else tv.timer = now + 30000;
    tv.menu = '';
    indicate('TIMER PROGRAMMÉ', now, true);
  }
  function timerClockEdit(value) {
    const hours = Math.floor(value / 100),
      minutes = value % 100;
    if (hours < 24 && minutes < 60) timerPlan.minutes = hours * 60 + minutes;
  }
  function clearVhsTimer(now) {
    tv.timer = 0;
    timerProgramme = null;
    tv.menu = '';
    indicate('TIMER ANNULÉ', now, true);
  }
  return {
    speakerVolume,
    tapeDuration,
    menuRows,
    menuFields,
    saveTVSettings,
    nav,
    setVhsTimer,
    clearVhsTimer,
    clockDate,
    timerClockEdit,
    updateClock,
    sleepChoices,
    tvLanguages,
    colorStandards,
    tr,
    enterClockDigit,
    clockDisplayValues,
    clockText,
    get clockEntry() {
      return clockEntry;
    },
    set clockEntry(value) {
      clockEntry = value;
    },
    get timerPlan() {
      return timerPlan;
    },
    set timerPlan(value) {
      timerPlan = value;
    },
    get timerProgramme() {
      return timerProgramme;
    },
    set timerProgramme(value) {
      timerProgramme = value;
    },
    get sleepChoice() {
      return sleepChoice;
    },
    set sleepChoice(value) {
      sleepChoice = value;
    },
  };
}
