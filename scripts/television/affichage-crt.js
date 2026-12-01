// Nine rows per character, each a five-bit mask encoded in base 32.
const osdGlyphs = {
  A: '4ahhhvhhh',
  B: 'uhhhuhhhu',
  C: 'ehggggghe',
  D: 'sihhhhhis',
  E: 'vgggugggv',
  F: 'vgggugggg',
  G: 'ehggnhhhe',
  H: 'hhhhvhhhh',
  I: 'e4444444e',
  J: '7222222ic',
  K: 'hijkokkih',
  L: 'ggggggggv',
  M: 'hrllhhhhh',
  N: 'hpppljjjh',
  O: 'ehhhhhhhe',
  P: 'uhhhugggg',
  Q: 'ehhhhhleh',
  R: 'uhhhukkih',
  S: 'ehgge11he',
  T: 'v44444444',
  U: 'hhhhhhhhe',
  V: 'hhhhhaaa4',
  W: 'hhhhlllra',
  X: 'hha444ahh',
  Y: 'hhaa44444',
  Z: 'v112488gv',
  0: '4ahhhhha4',
  1: '4ck44444e',
  2: 'eh11248gv',
  3: 'u111e111u',
  4: '226aiv222',
  5: 'vgggu111u',
  6: '688guhhhe',
  7: 'v11224488',
  8: 'ehhhehhhe',
  9: 'ehhhf122c',
  ':': '000400400',
  '.': '000000004',
  '…': '00000000l',
  ',': '000000048',
  '!': '444444404',
  '?': 'eh1124404',
  '-': '0000e0000',
  '–': '0000v0000',
  '+': '0004e4000',
  '/': '11224488g',
  '%': 'op12488j3',
  '&': '8kk8kiilh',
  "'": '440000000',
  '’': '440000000',
  '[': 'e8888888e',
  ']': 'e2222222e',
  '|': '444444444',
  '(': '248888842',
  ')': '842222248',
  '←': '0048v8400',
  '→': '0042v2400',
  '↑': '04eh44440',
  '↓': '04444he40',
  '▶': '0gosvsog0',
  '◀': '0137f7310',
  ' ': '000000000',
};

export function createCrtDisplay(display) {
  function paintOsdText(text, x, y, pixelWidth, glyphHeight, maxWidth, color, shadow = '#151a36') {
    const letters = Array.from(String(text).normalize('NFD').replace(/\p{M}/gu, '').toUpperCase());
    const width = Math.min(pixelWidth * 0.86, maxWidth / Math.max(1, letters.length * 6 - 1));
    const height = glyphHeight / 9;
    for (const offset of [1, 0]) {
      display.fillStyle = offset ? shadow : color;
      for (const [index, letter] of letters.entries()) {
        const glyph = osdGlyphs[letter] ?? osdGlyphs['?'];
        for (let row = 0; row < glyph.length; row++) {
          const mask = parseInt(glyph[row], 32);
          for (let column = 0; column < 5; column++) {
            if (mask & (16 >> column)) {
              display.fillRect(
                x + (index * 6 + column) * width + offset,
                y + row * height + offset,
                width,
                height
              );
            }
          }
        }
      }
    }
  }
  function triangle(x, y, reverse = false) {
    display.beginPath();
    display.moveTo(x + (reverse ? 10 : 0), y);
    display.lineTo(x + (reverse ? 0 : 10), y + 6);
    display.lineTo(x + (reverse ? 10 : 0), y + 12);
    display.closePath();
    display.fill();
  }
  function paintTransport(counter, mode) {
    const x = 19,
      y = 185;
    for (const offset of [1, 0]) {
      display.fillStyle = offset ? '#142943' : '#e6f5ec';
      if (mode === 'play') triangle(x + offset, y + offset);
      if (mode === 'ff' || mode === 'rew') {
        triangle(x + offset, y + offset, mode === 'rew');
        triangle(x + 9 + offset, y + offset, mode === 'rew');
      }
      if (mode === 'still' || mode === 'pause') {
        display.fillRect(x + offset, y + offset, 4, 12);
        display.fillRect(x + 7 + offset, y + offset, 4, 12);
      }
      if (mode === 'stop') display.fillRect(x + offset, y + offset, 11, 11);
      if (mode === 'record') {
        display.beginPath();
        display.arc(x + 5 + offset, y + 6 + offset, 5.5, 0, Math.PI * 2);
        display.fill();
      }
    }
    paintOsdText(counter, 44, y - 2, 2, 14, 250, '#e6f5ec', '#142943');
  }
  return { paintOsdText, paintTransport };
}
