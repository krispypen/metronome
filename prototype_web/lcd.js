/*
 * Simulatie van een alfanumeriek LCD (HD44780-stijl): elk teken is een
 * rooster van 5x8 puntjes. Zo zie je meteen wat er op een echt 8x1 schermpje
 * wel en niet past.
 */
(function (root) {
  'use strict';

  var ROWS = 8; // 7 rijen voor het teken + 1 cursor-rij
  var COLS = 5;

  var FONT = root.Font5x7;

  var UNKNOWN = ['11111', '11111', '11111', '11111', '11111', '11111', '11111'];

  function createLcd(container, columns) {
    var cells = [];
    var shown = [];
    container.textContent = '';

    for (var c = 0; c < columns; c++) {
      var cell = document.createElement('div');
      cell.className = 'lcd-char';
      var dots = [];
      for (var i = 0; i < ROWS * COLS; i++) {
        var dot = document.createElement('i');
        dot.className = 'lcd-dot';
        cell.appendChild(dot);
        dots.push(dot);
      }
      container.appendChild(cell);
      cells.push(dots);
      shown.push(null);
    }

    function setText(text) {
      for (var c = 0; c < columns; c++) {
        var ch = text.charAt(c) || ' ';
        if (shown[c] === ch) continue;
        shown[c] = ch;
        var glyph = FONT[ch] || UNKNOWN;
        for (var r = 0; r < ROWS; r++) {
          var row = glyph[r] || '00000';
          for (var x = 0; x < COLS; x++) {
            cells[c][r * COLS + x].classList.toggle('on', row.charAt(x) === '1');
          }
        }
      }
      container.setAttribute('aria-label', 'LCD: ' + text);
    }

    return { setText: setText };
  }

  root.Lcd = { create: createLcd };
})(window);
