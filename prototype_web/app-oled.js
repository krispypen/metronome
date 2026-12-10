/*
 * Voorstel 2: een OLED-scherm toont het tempo, de maat en de tel. De negen
 * lampjes zijn vervangen door twee grote leds, en de maat kies je met drie
 * toetsen recht onder het scherm. De bedieningsregels (metronome.js) zijn
 * dezelfde als in voorstel 1.
 */
(function () {
  'use strict';

  var Core = window.MetronomeCore;
  var Common = window.Common;
  var METERS = Core.METERS;

  // Maten in mm vanaf de linker- en bovenrand van het paneel (124 x 185).
  var KEY_PITCH = 19.05;                         // MX-schakelaars
  var SCREEN = { x: 62, width: 55.01 };          // zichtbaar beeld van het scherm
  var METER_KEYS_Y = 73.5;
  var KEYPAD = { x: 62, y: 124.5 };
  var KEYPAD_ROWS = [
    ['1', '2', '3'], ['4', '5', '6'], ['7', '8', '9'], ['back', '0', 'enter']
  ];
  var KEY_LABELS = { back: '←', enter: '▶‖' };

  var MESSAGE_MS = 1400;
  var CURSOR_BLINK_MS = 500;

  var DEFAULTS = {
    sound: true,
    volume: 0.6,
    tokHz: 800,
    tikHz: 1600,
    flashMs: 80,
    leds: true,
    accentColor: 'green',
    beatColor: 'yellow',
    oledColor: 'white',
    screenFlash: 'accent',
    meterStartsWhenStopped: true
  };
  var OLED_COLORS = { white: '#eef4ff', yellow: '#ffd21f' };
  var store = Common.createSettings('metronoom-prototype-oled-instellingen', DEFAULTS);
  var settings = store.values;

  // ---------- paneel opbouwen ----------

  var device = document.getElementById('device');
  var keysLayer = document.getElementById('keys');
  var info = document.getElementById('info');
  var canvas = document.getElementById('oled');
  var oled = window.Oled.create(canvas);
  var accentLed = document.getElementById('led-accent');
  var beatLed = document.getElementById('led-beat');

  function addCap(className, x, y, label, title) {
    var cap = document.createElement('button');
    cap.type = 'button';
    cap.className = 'cap ' + className;
    cap.style.setProperty('--x', x);
    cap.style.setProperty('--y', y);
    cap.textContent = label;
    if (title) { cap.title = title; cap.setAttribute('aria-label', title); }
    keysLayer.appendChild(cap);
    return cap;
  }

  // drie maattoetsen onder het scherm; het scherm toont boven elke toets zijn maat
  var meterX = METERS.map(function (meter, index) { return SCREEN.x + (index - 1) * KEY_PITCH; });
  var meterButtons = METERS.map(function (meter, index) {
    var cap = addCap('cap-meter', meterX[index], METER_KEYS_Y, meter.label, meter.label + ' maat');
    Common.onPress(cap, function () { core.pressMeter(index); });
    return cap;
  });
  // midden van elke maattoets, omgerekend naar beeldpunten van het scherm
  var meterPx = meterX.map(function (x) {
    return Math.round((x - (SCREEN.x - SCREEN.width / 2)) / (SCREEN.width / window.Oled.WIDTH));
  });

  var keyElements = {};
  KEYPAD_ROWS.forEach(function (row, r) {
    row.forEach(function (key, c) {
      var title = key === 'back' ? 'Wis laatste cijfer' : key === 'enter' ? 'Start / stop / bevestig' : null;
      var cap = addCap('cap-' + (key.length === 1 ? 'digit' : key),
        KEYPAD.x + (c - 1) * KEY_PITCH, KEYPAD.y + (r - 1.5) * KEY_PITCH, KEY_LABELS[key] || key, title);
      Common.onPress(cap, function () { pressKey(key); });
      keyElements[key] = cap;
    });
  });

  function pressKey(key) {
    if (key === 'enter') core.pressEnter();
    else if (key === 'back') core.pressBack();
    else core.pressDigit(key);
  }

  Common.bindKeyboard({
    keyElements: keyElements,
    meterButtons: meterButtons,
    pressKey: pressKey,
    pressMeter: function (index) { core.pressMeter(index); }
  });

  // ---------- logica ----------

  var messageTimer = null;
  var cursorVisible = true;

  var core = Core.createMetronome({
    meterStartsWhenStopped: settings.meterStartsWhenStopped,
    onChange: function (state, effect) {
      if (effect === 'start') engine.start();
      if (effect === 'stop') engine.stop();

      clearTimeout(messageTimer);
      if (state.message) messageTimer = setTimeout(core.clearMessage, MESSAGE_MS);

      cursorVisible = true;
      renderInfo();
    }
  });

  var engine = Common.createEngine({
    settings: settings,
    bpm: function () { return core.state.bpm; },
    beats: function () { return METERS[core.state.meter].beats; }
  });

  function renderInfo() {
    var meter = METERS[core.state.meter];
    var beatMs = 60000 / core.state.bpm;
    info.textContent =
      core.state.bpm + ' BPM: 1 tel = ' + Math.round(beatMs) + ' ms, 1 maat (' + meter.label + ') = ' +
      (beatMs * meter.beats / 1000).toFixed(2).replace('.', ',') + ' s';
  }

  setInterval(function () { cursorVisible = !cursorVisible; }, CURSOR_BLINK_MS);

  // ---------- wat er op het scherm staat (128 x 64 beeldpunten) ----------

  var DIGIT = { w: 18, h: 30, t: 5, gap: 4 };
  var RIGHT = 68;          // kolom rechts van de grote cijfers
  var BEATS = { y: 35, h: 11, gap: 3 };
  var LABELS = { y: 51, h: 13, w: 30 };

  function drawBigNumber(string, cursor) {
    for (var i = 0; i < 3; i++) {
      var x = i * (DIGIT.w + DIGIT.gap);
      if (i < string.length) oled.bigDigit(x, 0, DIGIT.w, DIGIT.h, DIGIT.t, string.charAt(i));
      else if (cursor && i === string.length) oled.rect(x, DIGIT.h - DIGIT.t, DIGIT.w, DIGIT.t);
    }
  }

  function drawPlay(x, y) {
    for (var r = 0; r < 14; r++) oled.rect(x, y + r, 2 * (r < 7 ? r + 1 : 14 - r), 1);
  }

  function drawHold(x, y) {
    oled.rect(x, y, 5, 14);
    oled.rect(x + 9, y, 5, 14);
  }

  // beat = de tel die nu klinkt (of -1), flash = scherm omkeren voor de flits
  function drawScreen(beat, flash) {
    var state = core.state;
    var meter = METERS[state.meter];
    oled.clear();

    if (state.message) {
      oled.text(Math.round((128 - oled.textWidth(state.message, 2)) / 2), 8, state.message, 2);
    } else if (state.input !== '') {
      drawBigNumber(state.input, cursorVisible);
      oled.text(RIGHT, 1, 'NIEUW');
      oled.text(RIGHT, 11, 'TEMPO');
      oled.text(RIGHT, 23, 'BPM');
    } else {
      drawBigNumber(('  ' + state.bpm).slice(-3), false);
      oled.text(RIGHT, 1, meter.label, 2);
      if (state.running) drawPlay(112, 1); else drawHold(112, 1);
      oled.text(RIGHT, 23, 'BPM');
    }

    // één blokje per tel; het eerste heeft een dikkere rand, de tel die klinkt is gevuld
    var width = Math.floor((128 - BEATS.gap * (meter.beats - 1)) / meter.beats);
    var left = Math.floor((128 - (width * meter.beats + BEATS.gap * (meter.beats - 1))) / 2);
    for (var i = 0; i < meter.beats; i++) {
      var x = left + i * (width + BEATS.gap);
      if (i === beat) oled.rect(x, BEATS.y, width, BEATS.h);
      else oled.frame(x, BEATS.y, width, BEATS.h, i === 0 ? 2 : 1);
    }

    // boven elke maattoets zijn maat; de gekozen maat staat in een gevuld vakje
    METERS.forEach(function (m, index) {
      var x = meterPx[index] - LABELS.w / 2;
      var textX = meterPx[index] - Math.floor(oled.textWidth(m.label) / 2);
      if (index === state.meter) {
        oled.rect(x, LABELS.y, LABELS.w, LABELS.h);
        oled.text(textX, LABELS.y + 3, m.label, 1, 0);
      } else {
        oled.text(textX, LABELS.y + 3, m.label);
      }
    });

    if (flash) oled.invert(0, 0, 128, 64);
  }

  // ---------- scherm en leds volgen de klok ----------

  var drawn = '';

  function frame() {
    var playing = core.state.running ? engine.playing() : null;
    var beat = playing ? playing.beat : -1;
    var flashing = !!(playing && playing.flash);
    var screenFlash = flashing &&
      (settings.screenFlash === 'all' || (settings.screenFlash === 'accent' && beat === 0));

    accentLed.classList.toggle('on', flashing && beat === 0);
    beatLed.classList.toggle('on', flashing && beat > 0);

    var resized = oled.fit();
    var signature = [core.state.meter, core.state.bpm, core.state.running, core.state.input, core.state.message,
      cursorVisible, beat, screenFlash, settings.oledColor].join('|');
    if (resized || signature !== drawn) {
      drawn = signature;
      drawScreen(beat, screenFlash);
      oled.show(OLED_COLORS[settings.oledColor]);
      canvas.setAttribute('aria-label', 'Scherm: ' + (core.state.message || (core.state.input !== ''
        ? 'nieuw tempo ' + core.state.input
        : METERS[core.state.meter].label + ', ' + core.state.bpm + ' BPM, ' + (core.state.running ? 'loopt' : 'staat stil'))));
    }
    requestAnimationFrame(frame);
  }

  // ---------- instellingen ----------

  function applySettings() {
    device.dataset.accent = settings.accentColor;
    device.dataset.beat = settings.beatColor;
    device.dataset.oled = settings.oledColor;
    device.dataset.leds = settings.leds ? 'on' : 'off';
    core.options.meterStartsWhenStopped = settings.meterStartsWhenStopped;
  }

  // ---------- start ----------

  store.bind(applySettings);
  renderInfo();
  requestAnimationFrame(frame);

  // handig om in de browserconsole mee te kijken
  window.metronoom = { core: core, engine: engine, settings: settings, oled: oled };
})();
