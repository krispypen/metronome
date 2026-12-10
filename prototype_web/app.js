/*
 * Koppelt de bedieningslogica (metronome.js) aan het getekende paneel:
 * toetsen, lampjes, LCD en geluid.
 */
(function () {
  'use strict';

  var Core = window.MetronomeCore;
  var Common = window.Common;
  var METERS = Core.METERS;

  // Midden van elk lampje / knopje, in mm vanaf de linkerrand van het paneel.
  // Wijkt af van de tekening: daar staan de lampjes op 5 mm van elkaar, maar de
  // leds die er liggen zijn 5 mm dik (kraag bijna 6 mm). Daarom 8 mm tussen de
  // lampjes, 8 mm tot het knopje en 10 mm tot de volgende groep; de rij is
  // gecentreerd op het paneel van 124 mm.
  var LED_LAYOUT = [
    { leds: [16, 24, 32, 40], button: 48 },
    { leds: [58, 66], button: 74 },
    { leds: [84, 92, 100], button: 108 }
  ];
  var MESSAGE_MS = 1400;
  var CURSOR_BLINK_MS = 500;

  // ---------- instellingen (bewaard in de browser) ----------

  var DEFAULTS = {
    sound: true,
    volume: 0.6,
    tokHz: 800,
    tikHz: 1600,
    flashMs: 80,
    accentColor: 'green',
    beatColor: 'yellow',
    lcdColor: 'blue',
    meterStartsWhenStopped: true
  };
  var store = Common.createSettings('metronoom-prototype-instellingen', DEFAULTS);
  var settings = store.values;

  // ---------- paneel opbouwen ----------

  var device = document.getElementById('device');
  var ledRow = document.getElementById('led-row');
  var info = document.getElementById('info');
  var lcdGlass = document.getElementById('lcd');
  var lcd = window.Lcd.create(lcdGlass, Core.LCD_COLS);

  // LCD-puntjes op hele pixels houden, anders worden ze wazig bij het schalen.
  function fitLcdDots() {
    var pxPerMm = device.offsetWidth / 124;
    lcdGlass.style.setProperty('--dot', Math.max(2, Math.round(pxPerMm * 1.2)) + 'px');
  }
  window.addEventListener('resize', fitLcdDots);
  fitLcdDots();

  var leds = [];          // leds[maat][tel]
  var meterButtons = [];

  LED_LAYOUT.forEach(function (group, meterIndex) {
    leds.push(group.leds.map(function (x, beat) {
      var led = document.createElement('span');
      led.className = beat === 0 ? 'led accent' : 'led';
      led.style.setProperty('--x', x);
      ledRow.appendChild(led);
      return led;
    }));

    var button = document.createElement('button');
    button.type = 'button';
    button.className = 'meter-button';
    button.style.setProperty('--x', group.button);
    button.title = METERS[meterIndex].label + ' maat';
    button.setAttribute('aria-label', METERS[meterIndex].label + ' maat');
    Common.onPress(button, function () { core.pressMeter(meterIndex); });
    ledRow.appendChild(button);
    meterButtons.push(button);

    var label = document.createElement('span');
    label.className = 'meter-label';
    label.style.setProperty('--x', (group.leds[0] + group.leds[group.leds.length - 1]) / 2);
    label.textContent = METERS[meterIndex].label;
    ledRow.appendChild(label);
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
      render();
    }
  });

  function render() {
    lcd.setText(core.lcdText(cursorVisible));

    var meter = METERS[core.state.meter];
    var beatMs = 60000 / core.state.bpm;
    info.textContent =
      core.state.bpm + ' BPM: 1 tel = ' + Math.round(beatMs) + ' ms, 1 maat (' + meter.label + ') = ' +
      (beatMs * meter.beats / 1000).toFixed(2).replace('.', ',') + ' s';
  }

  setInterval(function () {
    cursorVisible = !cursorVisible;
    if (core.state.input !== '') render();
  }, CURSOR_BLINK_MS);

  // ---------- tikken: timing + geluid (zie common.js) ----------

  var engine = Common.createEngine({
    settings: settings,
    bpm: function () { return core.state.bpm; },
    beats: function () { return METERS[core.state.meter].beats; }
  });

  // ---------- lampjes ----------

  var litLed = null;

  function frame() {
    var led = null;
    var playing = core.state.running ? engine.playing() : null;
    if (playing && playing.flash) led = leds[core.state.meter][playing.beat] || null;
    if (led !== litLed) {
      if (litLed) litLed.classList.remove('on');
      if (led) led.classList.add('on');
      litLed = led;
    }
    requestAnimationFrame(frame);
  }

  // ---------- toetsen ----------

  function pressKey(key) {
    if (key === 'enter') core.pressEnter();
    else if (key === 'back') core.pressBack();
    else core.pressDigit(key);
  }

  var keyElements = {};
  Array.prototype.forEach.call(document.querySelectorAll('.key'), function (element) {
    keyElements[element.dataset.key] = element;
    Common.onPress(element, function () { pressKey(element.dataset.key); });
  });

  Common.bindKeyboard({
    keyElements: keyElements,
    meterButtons: meterButtons,
    pressKey: pressKey,
    pressMeter: function (index) { core.pressMeter(index); }
  });

  // ---------- instellingen ----------

  function applySettings() {
    device.dataset.accent = settings.accentColor;
    device.dataset.beat = settings.beatColor;
    device.dataset.lcd = settings.lcdColor;
    core.options.meterStartsWhenStopped = settings.meterStartsWhenStopped;
  }

  // ---------- start ----------

  store.bind(applySettings);
  render();
  requestAnimationFrame(frame);

  // handig om in de browserconsole mee te kijken
  window.metronoom = { core: core, engine: engine, settings: settings };
})();
