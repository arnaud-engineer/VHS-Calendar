const recoveryKey = 'chalet-webgl-recovery';
const recoveryInterval = 30_000;

export function bindContextRecovery(canvas, { pause }) {
  const stage = canvas.parentElement;
  const message = document.querySelector('#error');

  function reload() {
    window.location.reload();
  }
  function recover() {
    if (document.hidden) return;
    document.removeEventListener('visibilitychange', recover);
    try {
      const now = Date.now();
      if (now - Number(sessionStorage.getItem(recoveryKey)) < recoveryInterval) return;
      sessionStorage.setItem(recoveryKey, String(now));
      reload();
    } catch {
      // Si le navigateur bloque le stockage de session, le bouton reste disponible.
    }
  }

  canvas.addEventListener('webglcontextlost', (event) => {
    event.preventDefault();
    stage.dataset.contextLost = '';
    message.style.display = 'block';
    const retry = document.createElement('button');
    retry.type = 'button';
    retry.textContent = 'Réessayer';
    retry.addEventListener('click', reload);
    message.replaceChildren('Le rendu 3D a été interrompu. ', retry);
    pause();
  });
  canvas.addEventListener('webglcontextrestored', () => {
    if (document.hidden) document.addEventListener('visibilitychange', recover);
    else recover();
  });
}
