export function createDeckDisplay({ gl, makeCRTLayer, uploadCRTLayer, panelContents }) {
  // Two split horizontal bars, four half-height sides, four diagonals and
  // two central uprights: sixteen individually switchable phosphor segments.
  const segmentStrokes = {
    A: [3, 2, 13, 2],
    B: [16, 2, 26, 2],
    C: [28, 3, 28, 17],
    D: [28, 22, 28, 36],
    E: [16, 38, 26, 38],
    F: [3, 38, 13, 38],
    G: [1, 22, 1, 36],
    H: [1, 3, 1, 17],
    I: [3, 20, 13, 20],
    J: [16, 20, 26, 20],
    K: [4, 5, 12, 17],
    L: [24, 5, 17, 17],
    M: [17, 23, 24, 35],
    N: [12, 23, 4, 35],
    O: [14.5, 4, 14.5, 17],
    P: [14.5, 23, 14.5, 36],
  };
  const segmentGlyphs = {
    0: 'ABCDEFGH',
    1: 'CD',
    2: 'ABCIJGEF',
    3: 'ABCIJDEF',
    4: 'HIJCD',
    5: 'ABHIJDEF',
    6: 'ABHGIJDEF',
    7: 'ABCD',
    8: 'ABCDEFGHIJ',
    9: 'ABCHIJDEF',
    A: 'ABCHGIJD',
    B: 'ABCDEFOJP',
    C: 'ABHGEF',
    D: 'ABCDEFOP',
    E: 'ABHGFIJE',
    F: 'ABHGIJ',
    G: 'ABHGEFDJ',
    H: 'HGIJCD',
    I: 'ABEFOP',
    J: 'CDEFG',
    K: 'HGLM',
    L: 'HGEF',
    M: 'HGCDKL',
    N: 'HGCDKM',
    O: 'ABCDEFGH',
    P: 'ABCIJHG',
    Q: 'ABCDEFGHM',
    R: 'ABCIJHGM',
    S: 'ABHIJDEF',
    T: 'ABOP',
    U: 'HGFECD',
    V: 'HGLN',
    W: 'HGCDMN',
    X: 'KLMN',
    Y: 'KLP',
    Z: 'ABLNFE',
    '-': 'IJ',
    _: 'EF',
    '/': 'LN',
    '+': 'IJOP',
    '=': 'IJEF',
    '&': 'ABHIKGFMJ',
    '!': 'OP',
    '?': 'ABCJP',
  };
  const deckDisplay = makeCRTLayer(512, 128);
  deckDisplay.ctx.scale(512 / 384, 128 / 84);
  const panelReadout = document.querySelector('#deck-readout');
  let panelDisplayKey = '';
  function drawVFDLine(ctx, message, top, scale, shade) {
    const text = message
      .normalize('NFD')
      .replace(/[\u0300-\u036f]/g, '')
      .toUpperCase()
      .slice(0, 16);
    const step = 35 * scale;
    const start = (384 - text.length * step) / 2;
    for (let index = 0; index < text.length; index++) {
      const x = start + index * step + 3 * scale;
      const glyph = text[index];
      const lit = segmentGlyphs[glyph] ?? '';
      for (const [id, [x1, y1, x2, y2]] of Object.entries(segmentStrokes)) {
        const on = lit.includes(id);
        ctx.strokeStyle = on ? shade : '#122024';
        ctx.lineWidth = (on ? 4.3 : 1.25) * scale;
        ctx.lineCap = 'round';
        ctx.beginPath();
        ctx.moveTo(x + x1 * scale, top + y1 * scale);
        ctx.lineTo(x + x2 * scale, top + y2 * scale);
        ctx.stroke();
      }
      if (glyph === ':' || glyph === '.') {
        ctx.fillStyle = shade;
        for (const y of glyph === ':' ? [13, 28] : [35])
          ctx.fillRect(x + 13 * scale, top + y * scale, 3.1 * scale, 3.1 * scale);
      }
    }
  }
  function paintDeckDisplay(now) {
    const [headline, subtitle] = panelContents(now);
    const key = headline + '\u0000' + subtitle;
    if (key === panelDisplayKey) return;
    panelDisplayKey = key;
    panelReadout.textContent = [headline, subtitle].filter(Boolean).join(' · ');
    const { ctx } = deckDisplay;
    ctx.clearRect(0, 0, 384, 84);
    drawVFDLine(ctx, headline, 3, Math.min(1.23, 364 / (35 * headline.length)), '#d0f1e5');
    drawVFDLine(ctx, subtitle, 57, 0.55, '#93c5b6');
    uploadCRTLayer(deckDisplay, gl.TEXTURE6, true);
  }
  return { deckDisplay, paintDeckDisplay };
}
