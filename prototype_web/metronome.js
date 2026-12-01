/*
 * Metronoom unit — bedieningslogica (los van scherm, geluid en browser).
 *
 * Dit bestand bevat enkel "wat gebeurt er als je op een toets drukt".
 * Het is bewust klein en zonder browser-afhankelijkheden gehouden, zodat
 * dezelfde regels later 1-op-1 naar de ESP32-firmware kunnen.
 */
(function (root) {
  'use strict';

  // Volgorde = volgorde van de lampjesgroepen op het paneel (links -> rechts).
  var METERS = [
    { label: '4/4', beats: 4 },
    { label: '2/4', beats: 2 },
    { label: '3/4', beats: 3 }
  ];

  var BPM_MIN = 10;
  var BPM_MAX = 400;
  var LCD_COLS = 8;

  // Eigen LCD-tekens (op een HD44780 zijn dit "custom characters").
  var CHAR_PLAY = '▶';
  var CHAR_HOLD = '‖';

  function pad(text) {
    return (text + '        ').slice(0, LCD_COLS);
  }

  /*
   * options.meterStartsWhenStopped  true  = een maatknop start altijd meteen
   *                                 false = een ANDERE maat kiezen terwijl de
   *                                         metronoom stilstaat, kiest enkel
   * options.onChange(state, effect) effect is 'start', 'stop' of null.
   *                                 'start' betekent altijd: (her)start op tel 1.
   */
  function createMetronome(options) {
    options = options || {};
    if (options.meterStartsWhenStopped === undefined) options.meterStartsWhenStopped = true;

    var state = {
      meter: 0,        // index in METERS
      bpm: 120,
      running: false,
      input: '',       // cijfers die ingetoetst maar nog niet ge-enterd zijn
      message: ''      // tijdelijke melding op het LCD (bv. "MAX 400")
    };

    function emit(effect) {
      if (options.onChange) options.onChange(state, effect || null);
    }

    function start() { state.running = true; return 'start'; }
    function stop() { state.running = false; return 'stop'; }

    // Zwart knopje naast een lampjesgroep.
    function pressMeter(index) {
      var effect = null;
      state.message = '';
      if (state.running && index === state.meter) {
        effect = stop();                       // zelfde knop = hold
      } else if (state.running) {
        state.meter = index;                   // andere maat, opnieuw vanaf tel 1
        effect = start();
      } else if (index === state.meter || options.meterStartsWhenStopped) {
        state.meter = index;
        effect = start();
      } else {
        state.meter = index;                   // enkel kiezen
      }
      emit(effect);
    }

    function pressDigit(digit) {
      state.message = '';
      if (state.input.length < 3) state.input += String(digit);
      emit();
    }

    function pressBack() {
      state.message = '';
      state.input = state.input.slice(0, -1);
      emit();
    }

    function pressEnter() {
      var effect = null;
      state.message = '';
      if (state.input !== '') {
        var value = parseInt(state.input, 10);
        state.input = '';
        if (value < BPM_MIN) {
          state.message = 'MIN ' + BPM_MIN;
        } else if (value > BPM_MAX) {
          state.message = 'MAX ' + BPM_MAX;
        } else {
          state.bpm = value;
          effect = start();                    // nieuw tempo heft de hold op
        }
      } else {
        effect = state.running ? stop() : start();
      }
      emit(effect);
    }

    function clearMessage() {
      if (state.message === '') return;
      state.message = '';
      emit();
    }

    // De 8 tekens die op het LCD horen te staan.
    function lcdText(cursorVisible) {
      if (state.message) return pad(state.message);
      if (state.input !== '') {
        var cursor = cursorVisible && state.input.length < 3 ? '_' : '';
        return pad('BPM:' + state.input + cursor);
      }
      var bpm = ('  ' + state.bpm).slice(-3);
      return pad(METERS[state.meter].label + ' ' + (state.running ? CHAR_PLAY : CHAR_HOLD) + bpm);
    }

    return {
      state: state,
      options: options,
      pressMeter: pressMeter,
      pressDigit: pressDigit,
      pressBack: pressBack,
      pressEnter: pressEnter,
      clearMessage: clearMessage,
      lcdText: lcdText
    };
  }

  var api = {
    METERS: METERS,
    BPM_MIN: BPM_MIN,
    BPM_MAX: BPM_MAX,
    LCD_COLS: LCD_COLS,
    CHAR_PLAY: CHAR_PLAY,
    CHAR_HOLD: CHAR_HOLD,
    createMetronome: createMetronome
  };

  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else root.MetronomeCore = api;
})(typeof window !== 'undefined' ? window : this);
