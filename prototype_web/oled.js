/*
 * Simulatie van een grafisch OLED-scherm van 128 x 64 beeldpunten (zoals de
 * Waveshare 2,42 inch met SSD1309). Alles wordt eerst in een buffer van
 * 128 x 64 punten getekend en dan punt per punt op het canvas gezet, zodat je
 * ziet wat er op het echte scherm past. De tekenfuncties zijn bewust beperkt
 * tot wat een schermbibliotheek op de ESP32 ook kan: rechthoeken, tekst in een
 * vast lettertype en omkeren.
 */
(function (root) {
  'use strict';

  var W = 128;
  var H = 64;
  var FONT = root.Font5x7;

  // Grote cijfers uit zeven balkjes: a boven, b/c rechts, d onder, e/f links, g midden.
  var SEGMENTS = {
    '0': 'abcdef', '1': 'bc', '2': 'abged', '3': 'abgcd', '4': 'fgbc',
    '5': 'afgcd', '6': 'afgecd', '7': 'abc', '8': 'abcdefg', '9': 'abcfgd'
  };

  function createOled(canvas) {
    var buffer = new Uint8Array(W * H);
    var ctx = canvas.getContext('2d');
    var dot = 0;   // schermpixels per beeldpunt

    function clear() { buffer.fill(0); }

    function rect(x, y, w, h, on) {
      var value = on === 0 ? 0 : 1;
      for (var yy = Math.max(0, y); yy < Math.min(H, y + h); yy++) {
        for (var xx = Math.max(0, x); xx < Math.min(W, x + w); xx++) buffer[yy * W + xx] = value;
      }
    }

    // rand van t punten dik
    function frame(x, y, w, h, t) {
      t = t || 1;
      rect(x, y, w, t); rect(x, y + h - t, w, t);
      rect(x, y, t, h); rect(x + w - t, y, t, h);
    }

    function invert(x, y, w, h) {
      for (var yy = Math.max(0, y); yy < Math.min(H, y + h); yy++) {
        for (var xx = Math.max(0, x); xx < Math.min(W, x + w); xx++) buffer[yy * W + xx] ^= 1;
      }
    }

    function textWidth(string, scale) {
      return string.length * 6 * (scale || 1) - (scale || 1);
    }

    function text(x, y, string, scale, on) {
      scale = scale || 1;
      for (var i = 0; i < string.length; i++) {
        var glyph = FONT[string.charAt(i)] || FONT['?'];
        for (var r = 0; r < 7; r++) {
          for (var c = 0; c < 5; c++) {
            if (glyph[r].charAt(c) === '1') rect(x + (i * 6 + c) * scale, y + r * scale, scale, scale, on);
          }
        }
      }
    }

    // één groot cijfer in een vak van w x h, balkjes t punten dik
    function bigDigit(x, y, w, h, t, digit) {
      var segments = SEGMENTS[digit] || '';
      var mid = Math.floor((h - t) / 2);
      if (segments.indexOf('a') >= 0) rect(x, y, w, t);
      if (segments.indexOf('g') >= 0) rect(x, y + mid, w, t);
      if (segments.indexOf('d') >= 0) rect(x, y + h - t, w, t);
      if (segments.indexOf('f') >= 0) rect(x, y, t, mid + t);
      if (segments.indexOf('b') >= 0) rect(x + w - t, y, t, mid + t);
      if (segments.indexOf('e') >= 0) rect(x, y + mid, t, h - mid);
      if (segments.indexOf('c') >= 0) rect(x + w - t, y + mid, t, h - mid);
    }

    // Het canvas krijgt een heel aantal schermpixels per beeldpunt, anders
    // worden de punten wazig bij het schalen.
    function fit() {
      var ratio = window.devicePixelRatio || 1;
      var wanted = Math.max(2, Math.round(canvas.clientWidth * ratio / W));
      if (wanted === dot) return false;
      dot = wanted;
      canvas.width = W * dot;
      canvas.height = H * dot;
      return true;
    }

    function show(color) {
      fit();
      // smal spleetje tussen de punten, zoals op het echte scherm; alleen als de
      // punten groot genoeg zijn, anders geeft het een storend patroon
      var size = dot >= 6 ? dot - 1 : dot;
      ctx.clearRect(0, 0, canvas.width, canvas.height);
      ctx.fillStyle = color;
      for (var y = 0; y < H; y++) {
        for (var x = 0; x < W; x++) {
          if (buffer[y * W + x]) ctx.fillRect(x * dot, y * dot, size, size);
        }
      }
    }

    function lit() {
      var count = 0;
      for (var i = 0; i < buffer.length; i++) count += buffer[i];
      return count;
    }

    return {
      clear: clear, rect: rect, frame: frame, invert: invert, text: text, textWidth: textWidth,
      bigDigit: bigDigit, fit: fit, show: show, lit: lit
    };
  }

  root.Oled = { WIDTH: W, HEIGHT: H, create: createOled };
})(window);
