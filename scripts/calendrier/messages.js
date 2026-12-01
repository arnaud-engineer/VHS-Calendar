const chaletMessages = {
  'sticker-for-position': 'La magie de Noël semble bloquer la lecture de ce jour. Et si un autocollant magique pouvait lever le sort ?',
  'tape-needs-sticker': 'Pour lancer la lecture, sors la VHS et colle dessus l’autocollant d’une case ouverte.',
  'insert-required': 'Insère la cassette dans le lecteur.',
  'eject-for-sticker': 'Sors la VHS du magnétoscope pour poser l’autocollant.',
  'reset-failed': 'Impossible de réinitialiser les données locales.',
  'progress-reset': 'Progression vidéo réinitialisée.',
  'repair-complete': 'Le programme original est de retour.',
  'inspect-flap': 'Clique sur le volet ou fais-le glisser.',
  'inspect-latch': 'Appuie sur le poussoir.',
  'inspect-unavailable': 'Sors la cassette et reviens au chalet pour l’examiner.',
  'mode-free': 'Mode libre activé.',
  'mode-calendar': 'Mode calendrier activé.',
  'drawer-date': 'Case disponible à partir du {date}.',
  'sticker-placed': 'Clique sur la cassette pour l’insérer.',
  'chapter-wait': 'Une mystérieuse magie de Noël semble retenir la suite… Réessaie demain !',
  'placement-pointer': 'Fais glisser la VHS pour la tourner. Fais glisser l’autocollant sur la VHS.',
  'preset-none': 'Autocollants remis dans les cases.',
  'preset-half': 'Autocollants des jours 01 à 12 collés.',
  'preset-full': 'Les 24 autocollants sont collés.',
  'placement-technical': 'Choisis une zone libre de la coque, à l’écart des parties techniques.',
  'reset-confirm': 'Réinitialiser le chalet ? Les autocollants, la progression vidéo, la languette et les réglages seront remis à zéro.',
  'placement-occupied': 'Choisis une place libre sur la cassette.',
  'insert-hint': 'Touche la cassette pour l’insérer.',
  'repair-title': 'Réparer la VHS ?',
  'repair-description': 'Veux-tu utiliser la baguette magique pour retrouver le programme original ?',
  'repair-yes': 'Oui',
  'repair-no': 'Non',
};

const chaletMessageKey = 'chalet-avent:message-drafts';
function readChaletMessageDrafts() {
  try {
    return JSON.parse(localStorage.getItem(chaletMessageKey)) ?? {};
  } catch {
    return {};
  }
}
export function chaletMessage(id, values = {}, drafts = readChaletMessageDrafts()) {
  const draft = drafts[id];
  const original = chaletMessages[id];
  const text =
    draft?.mode === 'hide'
      ? ''
      : draft?.mode === 'edit' && typeof draft.text === 'string' && draft.text.trim()
        ? draft.text
        : original;
  return text.replace(/\{(\w+)\}/g, (match, key) => values[key] ?? match);
}
