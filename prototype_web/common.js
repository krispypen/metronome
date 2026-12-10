/*
 * Gedeeld door alle voorstellen: instellingen bewaren, drukknoppen,
 * het toetsenbord van de computer, en de klok die de tellen inplant en laat horen.
 */
(function (root) {
  'use strict';

  // ---------- instellingen (bewaard in de browser) ----------

  var FORMATS = {
    pct: function (value) { return Math.round(value * 100) + ' %'; },
    hz: function (value) { return value + ' Hz'; },
    ms: function (value) { return value + ' ms'; }
  };

  function createSettings(storageKey, defaults) {
    var values = Object.assign({}, defaults);
    try {
      var saved = JSON.parse(localStorage.getItem(storageKey) || '{}');
      Object.keys(defaults).forEach(function (key) {
        if (typeof saved[key] === typeof defaults[key]) values[key] = saved[key];
      });
    } catch (e) { /* geen opslag beschikbaar: gewoon de standaardwaarden */ }

    function save() {
      try { localStorage.setItem(storageKey, JSON.stringify(values)); } catch (e) { /* idem */ }
    }

    // Koppelt elk bedieningselement met data-setting aan zijn instelling en
    // roept apply() op bij de start en na elke wijziging.
    function bind(apply) {
      var controls = [];

      Array.prototype.forEach.call(document.querySelectorAll('[data-setting]'), function (element) {
        var key = element.dataset.setting;
        var output = element.parentNode.querySelector('output');

        function show() {
          if (element.type === 'checkbox') element.checked = values[key];
          else element.value = values[key];
          if (output) output.textContent = FORMATS[element.dataset.format](values[key]);
        }

        element.addEventListener('input', function () {
          if (element.type === 'checkbox') values[key] = element.checked;
          else if (element.type === 'range') values[key] = Number(element.value);
          else values[key] = element.value;
          save();
          apply();
          show();
        });

        controls.push(show);
      });

      document.getElementById('reset').addEventListener('click', function () {
        Object.assign(values, defaults);
        save();
        apply();
        controls.forEach(function (show) { show(); });
      });

      apply();
      controls.forEach(function (show) { show(); });
    }

    return { values: values, bind: bind };
  }

  // ---------- drukknoppen ----------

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

  function flashPressed(element) {
    element.classList.add('pressed');
    setTimeout(function () { element.classList.remove('pressed'); }, 110);
  }

  // ---------- toetsenbord van de computer ----------

  var METER_KEYS = { v: 0, t: 1, d: 2 };

  /*
   * options.keyElements   toetsen van het paneel, per naam ('0'-'9', 'enter', 'back')
   * options.meterButtons  de drie maatknoppen, in volgorde
   * options.pressKey(naam), options.pressMeter(index)
   */
  function bindKeyboard(options) {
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
        flashPressed(options.keyElements[key]);
        options.pressKey(key);
      } else if (METER_KEYS.hasOwnProperty(name)) {
        event.preventDefault();
        flashPressed(options.meterButtons[METER_KEYS[name]]);
        options.pressMeter(METER_KEYS[name]);
      }
    });
  }

  // ---------- tikken: timing + geluid ----------
  //
  // De tellen worden een fractie vooruit ingepland op de klok van de
  // geluidskaart (AudioContext). Die is veel stabieler dan setTimeout, zodat
  // het tempo niet gaat zweven. De lampjes volgen diezelfde klok.

  var SCHEDULE_EVERY_MS = 25;
  var SCHEDULE_AHEAD_S = 0.12;

  /*
   * options.settings  sound, volume, tokHz, tikHz, flashMs
   * options.bpm()     huidig tempo
   * options.beats()   aantal tellen in de huidige maat
   */
  function createEngine(options) {
    var settings = options.settings;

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
          this.beat = (this.beat + 1) % options.beats();
          this.nextTime += 60 / options.bpm();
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
      },

      // Welke tel is nu te horen? Geeft null zolang er nog geen tel geklonken
      // heeft, anders { beat, flash }: flash is true tijdens de flits van die tel.
      playing: function () {
        if (!this.ctx || !this.timer) return null;
        var now = this.ctx.currentTime - (this.ctx.outputLatency || 0);
        while (this.queue.length && this.queue[0].time <= now) this.shown = this.queue.shift();
        if (!this.shown) return null;
        // nooit langer aan dan 60% van een tel, anders zie je bij 400 BPM geen flits meer
        var flash = Math.min(settings.flashMs / 1000, 0.6 * 60 / options.bpm());
        return { beat: this.shown.beat, flash: now < this.shown.time + flash };
      }
    };

    return engine;
  }

  root.Common = {
    createSettings: createSettings,
    onPress: onPress,
    flashPressed: flashPressed,
    bindKeyboard: bindKeyboard,
    createEngine: createEngine
  };
})(window);
