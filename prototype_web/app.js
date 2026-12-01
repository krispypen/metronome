/*
 * Koppelt de bedieningslogica (metronome.js) aan het getekende paneel:
 * toetsen, lampjes, LCD en geluid.
 */
(function () {
  'use strict';

  var Core = window.MetronomeCore;
  var METERS = Core.METERS;

  // Midden van elk lampje / knopje, in mm vanaf de linkerrand van het paneel
  // (opgemeten op de tekening).
  var LED_LAYOUT = [
    { leds: [25, 30, 35, 40], button: 47 },
    { leds: [56, 61], button: 70 },
    { leds: [79, 84, 89], button: 98 }
  ];
  var METER_KEYS = { v: 0, t: 1, d: 2 };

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
  var STORAGE_KEY = 'metronoom-prototype-instellingen';
  var settings = loadSettings();

  function loadSettings() {
    var result = Object.assign({}, DEFAULTS);
    try {
      var saved = JSON.parse(localStorage.getItem(STORAGE_KEY) || '{}');
      Object.keys(DEFAULTS).forEach(function (key) {
        if (typeof saved[key] === typeof DEFAULTS[key]) result[key] = saved[key];
      });
    } catch (e) { /* geen opslag beschikbaar: gewoon de standaardwaarden */ }
    return result;
  }

  function saveSettings() {
    try { localStorage.setItem(STORAGE_KEY, JSON.stringify(settings)); } catch (e) { /* idem */ }
  }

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
    onPress(button, function () { core.pressMeter(meterIndex); });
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

  // ---------- tikken: timing + geluid ----------
  //
  // De tellen worden een fractie vooruit ingepland op de klok van de
  // geluidskaart (AudioContext). Die is veel stabieler dan setTimeout, zodat
  // het tempo niet gaat zweven. De lampjes volgen diezelfde klok.

  var SCHEDULE_EVERY_MS = 25;
  var SCHEDULE_AHEAD_S = 0.12;

  var engine = {
    ctx: null,
    out: null,      // uitgang van de huidige run; loskoppelen = meteen stil
    timer: null,
    nextTime: 0,
    beat: 0,
    queue: [],      // ingeplande tellen die de lampjes nog moeten tonen
    shown: null,

    start: function () {
      this.stop();
      if (!this.ctx) {
        var AudioContextClass = window.AudioContext || window.webkitAudioContext;
        this.ctx = new AudioContextClass();
      }
      if (this.ctx.state === 'suspended') this.ctx.resume();

      this.out = this.ctx.createGain();
      this.out.connect(this.ctx.destination);
      this.beat = 0;
      this.nextTime = this.ctx.currentTime + 0.05;
      this.timer = setInterval(this.schedule.bind(this), SCHEDULE_EVERY_MS);
      this.schedule();
    },

    stop: function () {
      clearInterval(this.timer);
      this.timer = null;
      if (this.out) this.out.disconnect();
      this.out = null;
      this.queue.length = 0;
      this.shown = null;
    },

    schedule: function () {
      var now = this.ctx.currentTime;
      // tabblad was even in slaap: niet alle gemiste tellen inhalen
      if (this.nextTime < now - 0.2) this.nextTime = now + 0.05;

      while (this.nextTime < now + SCHEDULE_AHEAD_S) {
        this.click(this.nextTime, this.beat === 0);
        this.queue.push({ time: this.nextTime, beat: this.beat });
        this.beat = (this.beat + 1) % METERS[core.state.meter].beats;
        this.nextTime += 60 / core.state.bpm;
      }
    },

    click: function (time, accent) {
      if (!settings.sound) return;
      var duration = accent ? 0.07 : 0.045;
      var peak = Math.max(0.0001, settings.volume * (accent ? 1 : 0.7));

      var osc = this.ctx.createOscillator();
      var gain = this.ctx.createGain();
      osc.frequency.value = accent ? settings.tokHz : settings.tikHz;
      gain.gain.setValueAtTime(0.0001, time);
      gain.gain.exponentialRampToValueAtTime(peak, time + 0.002);
      gain.gain.exponentialRampToValueAtTime(0.0001, time + duration);
      osc.connect(gain);
      gain.connect(this.out);
      osc.start(time);
      osc.stop(time + duration + 0.01);
    }
  };

  // ---------- lampjes ----------

  var litLed = null;

  function frame() {
    var led = null;
    if (engine.ctx && core.state.running) {
      var now = engine.ctx.currentTime - (engine.ctx.outputLatency || 0);
      while (engine.queue.length && engine.queue[0].time <= now) engine.shown = engine.queue.shift();
      if (engine.shown) {
        // nooit langer aan dan 60% van een tel, anders zie je bij 400 BPM geen flits meer
        var flash = Math.min(settings.flashMs / 1000, 0.6 * 60 / core.state.bpm);
        if (now < engine.shown.time + flash) led = leds[core.state.meter][engine.shown.beat] || null;
      }
    }
    if (led !== litLed) {
      if (litLed) litLed.classList.remove('on');
      if (led) led.classList.add('on');
      litLed = led;
    }
    requestAnimationFrame(frame);
  }

  // ---------- toetsen ----------

  // Een echte drukknop reageert bij het indrukken, niet bij het loslaten.
  function onPress(element, handler) {
    // muisklik mag de focus niet verleggen (anders blijft er een focusrand staan)
    element.addEventListener('mousedown', function (event) { event.preventDefault(); });
    element.addEventListener('pointerdown', function (event) {
      if (event.button === 0) handler();
    });
    // klik zonder muis/vinger = bediening via Tab + spatie
    element.addEventListener('click', function (event) {
      if (event.detail === 0) handler();
    });
  }

  function pressKey(key) {
    if (key === 'enter') core.pressEnter();
    else if (key === 'back') core.pressBack();
    else core.pressDigit(key);
  }

  var keyElements = {};
  Array.prototype.forEach.call(document.querySelectorAll('.key'), function (element) {
    keyElements[element.dataset.key] = element;
    onPress(element, function () { pressKey(element.dataset.key); });
  });

  function flashPressed(element) {
    element.classList.add('pressed');
    setTimeout(function () { element.classList.remove('pressed'); }, 110);
  }

  document.addEventListener('keydown', function (event) {
    if (event.repeat || event.ctrlKey || event.metaKey || event.altKey) return;
    if (event.target.closest && event.target.closest('#settings')) return;

    var name = event.key.length === 1 ? event.key.toLowerCase() : event.key;
    var key = null;
    if (name >= '0' && name <= '9' && name.length === 1) key = name;
    else if (name === 'Enter') key = 'enter';
    else if (name === 'Backspace') key = 'back';

    if (key !== null) {
      event.preventDefault();
      flashPressed(keyElements[key]);
      pressKey(key);
    } else if (METER_KEYS.hasOwnProperty(name)) {
      event.preventDefault();
      flashPressed(meterButtons[METER_KEYS[name]]);
      core.pressMeter(METER_KEYS[name]);
    }
  });

  // ---------- instellingenpaneel ----------

  var FORMATS = {
    pct: function (value) { return Math.round(value * 100) + ' %'; },
    hz: function (value) { return value + ' Hz'; },
    ms: function (value) { return value + ' ms'; }
  };
  var controls = [];

  Array.prototype.forEach.call(document.querySelectorAll('[data-setting]'), function (element) {
    var key = element.dataset.setting;
    var output = element.parentNode.querySelector('output');

    function show() {
      if (element.type === 'checkbox') element.checked = settings[key];
      else element.value = settings[key];
      if (output) output.textContent = FORMATS[element.dataset.format](settings[key]);
    }

    element.addEventListener('input', function () {
      if (element.type === 'checkbox') settings[key] = element.checked;
      else if (element.type === 'range') settings[key] = Number(element.value);
      else settings[key] = element.value;
      saveSettings();
      applySettings();
      show();
    });

    controls.push(show);
  });

  document.getElementById('reset').addEventListener('click', function () {
    Object.assign(settings, DEFAULTS);
    saveSettings();
    applySettings();
    controls.forEach(function (show) { show(); });
  });

  function applySettings() {
    device.dataset.accent = settings.accentColor;
    device.dataset.beat = settings.beatColor;
    device.dataset.lcd = settings.lcdColor;
    core.options.meterStartsWhenStopped = settings.meterStartsWhenStopped;
  }

  // ---------- start ----------

  applySettings();
  controls.forEach(function (show) { show(); });
  render();
  requestAnimationFrame(frame);

  // handig om in de browserconsole mee te kijken
  window.metronoom = { core: core, engine: engine, settings: settings };
})();
