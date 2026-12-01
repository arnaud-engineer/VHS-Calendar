export function createCalendarNotices(adventNotice) {
  let noticeTimer, noticeKind;
  function noticeReadingTime(message) {
    const text = message.trim();
    const words = text.split(/\s+/u).length;
    // Leave time to notice the letter and read it after the entrance animation.
    return Math.max(4500, 1800 + Math.max(words * 350, text.length * 60));
  }
  function sayAdvent(message, kind = null) {
    if (!message) return;
    clearTimeout(noticeTimer);
    noticeKind = kind;
    if (kind === 'sticker-placement') adventNotice.setAttribute('data-sticker-placement', '');
    else adventNotice.removeAttribute('data-sticker-placement');
    if (kind === 'tape-needs-sticker') adventNotice.setAttribute('data-tape-needs-sticker', '');
    else adventNotice.removeAttribute('data-tape-needs-sticker');
    adventNotice.removeAttribute('data-leaving');
    const wasVisible = Boolean(adventNotice.textContent);
    adventNotice.textContent = message;
    if (wasVisible) {
      const entrance = adventNotice
        .getAnimations?.()
        .find((animation) => animation.animationName === 'notice-slide-in');
      if (entrance) {
        entrance.currentTime = 0;
        entrance.play();
      }
    }
    noticeTimer = setTimeout(dismissAdventNotice, noticeReadingTime(message));
  }
  function dismissAdventNotice(kind) {
    if ((kind && noticeKind !== kind) || !adventNotice.textContent) return;
    clearTimeout(noticeTimer);
    noticeKind = null;
    adventNotice.setAttribute('data-leaving', '');
    const exit = adventNotice
      .getAnimations?.()
      .find((animation) => animation.animationName === 'notice-slide-out');
    const clear = () => {
      adventNotice.textContent = '';
      adventNotice.removeAttribute('data-sticker-placement');
      adventNotice.removeAttribute('data-tape-needs-sticker');
      adventNotice.removeAttribute('data-leaving');
    };
    if (exit) noticeTimer = setTimeout(clear, exit.effect.getTiming().duration);
    else clear();
  }
  return { sayAdvent, dismissAdventNotice };
}
