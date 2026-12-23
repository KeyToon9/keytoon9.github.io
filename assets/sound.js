/* Mechanical archive terminal. Pure Web Audio, no samples or network requests. */
(() => {
  'use strict';
  const Audio = window.AudioContext || window.webkitAudioContext;
  const controls = [...document.querySelectorAll('[data-audio]')];
  const key = 'kt:audio';
  let enabled = false, ctx, master, noise, rustle, active, suspendTimer;
  let lastCue = '', lastTime = -Infinity, returning = false, onPage = true;
  const types = new Set(['boot', 'hover', 'pick', 'clamp', 'extract', 'travel', 'dock',
    'release', 'open', 'scan', 'return', 'close', 'insert', 'cancel']);

  function reflect() {
    for (const button of controls) {
      button.disabled = !Audio;
      button.setAttribute('aria-pressed', String(enabled));
      button.title = !Audio ? '浏览器不支持音效' : enabled ? '关闭音效' : '开启音效';
      button.setAttribute('aria-label', button.title);
    }
  }

  // Paper flexes in little bursts; a fine layer of continuous noise sits underneath.
  function makeNoise(paper) {
    const rate = ctx.sampleRate;
    const buffer = ctx.createBuffer(1, Math.floor(rate * (paper ? 1.5 : 2.6)), rate);
    const samples = buffer.getChannelData(0);
    let snap = 0, drag = 0;
    const decay = Math.exp(-1 / (rate * .0035));
    for (let i = 0; i < samples.length; i++) {
      if (paper) {
        if (Math.random() < 110 / rate) snap = Math.random() ** 2;
        snap *= decay;
        drag += .48 * (snap - drag);
      }
      samples[i] = (2 * Math.random() - 1) * (paper ? .12 + .88 * drag : 1);
    }
    return buffer;
  }

  function makeGraph() {
    ctx = new Audio({latencyHint:'interactive'});
    master = ctx.createGain();
    master.gain.value = .42;
    const limiter = ctx.createDynamicsCompressor();
    limiter.threshold.value = -15;
    limiter.knee.value = 7;
    limiter.ratio.value = 5;
    limiter.attack.value = .003;
    limiter.release.value = .085;
    // Dull the upper harmonics as if heard through the enclosure.
    const housing = ctx.createBiquadFilter();
    housing.type = 'lowpass';
    housing.frequency.value = 3250;
    housing.Q.value = .58;
    master.connect(housing).connect(limiter).connect(ctx.destination);
    noise = makeNoise(false);
    rustle = makeNoise(true);
  }

  // One transport at a time, including already scheduled relay clicks.
  function fade(immediate = false) {
    if (!active) return;
    const {bus, voices} = active;
    const now = ctx.currentTime;
    if (immediate) bus.disconnect();
    else bus.gain.setTargetAtTime(0, now, .004);
    // An animation frame can cross several event markers. Never start a
    // delayed voice once the corresponding physical action is over.
    for (const [source, at] of voices) source.stop(immediate || at >= now ? now : now + .019);
    active = null;
  }
  function silence(immediate = false) {
    clearTimeout(suspendTimer);
    lastTime = -Infinity;
    returning = false;
    if (!ctx) return;
    fade(immediate);
    const pause = () => {
      if (ctx.state === 'running') ctx.suspend().catch(() => {});
    };
    if (immediate) pause();
    else suspendTimer = setTimeout(pause, 45);
  }
  function unlock() {
    if (!enabled || !Audio || !onPage || document.hidden) return;
    clearTimeout(suspendTimer);
    try {
      if (!ctx) makeGraph();
      if (ctx.state !== 'running') ctx.resume().catch(() => {});
    } catch {
      enabled = false;
      reflect();
    }
  }

  function play(type) {
    if (!enabled || !ctx || !onPage || document.hidden || !types.has(type)) return;
    const now = performance.now();
    // Ignore pointer jitter. Do not restart an ongoing grab just for a passing hover.
    if (type === 'hover' && (now - lastTime < 115 ||
      (active && !['hover', 'cancel', 'release', 'boot'].includes(lastCue)))) return;
    if (type === lastCue && now - lastTime < 60) return;
    if (ctx.state !== 'running') {
      if (type === 'hover') return;
      unlock();
      if (!enabled) return;
    }
    if (type === 'return' || type === 'close' || type === 'cancel') returning = true;
    if (['pick','hover','open','boot'].includes(type)) returning = false;
    lastTime = now;
    lastCue = type;
    fade();
    const bus = ctx.createGain();
    const start = ctx.currentTime + .006;
    const travelTime = returning ? 1.4 : 1.85;
    const pan = ctx.createStereoPanner?.();
    if (pan) {
      // The rail is on the right; the open folder reaches the reader in front.
      const atRail = ['pick','hover','extract','insert'].includes(type) ||
        (type === 'clamp' && !returning) || (type === 'release' && returning);
      if (type === 'travel') {
        pan.pan.setValueAtTime(returning ? 0 : .31, start);
        pan.pan.linearRampToValueAtTime(returning ? .31 : 0, start + travelTime);
      } else pan.pan.value = atRail ? .31 : 0;
      bus.connect(pan).connect(master);
    } else bus.connect(master);
    const voices = new Map();
    active = {bus, voices};

    // Both motor pitch and noise resonances follow the same acceleration curve.
    function ramp(param, at, seconds, points) {
      param.setValueAtTime(points[0], at);
      for (let i = 1; i < points.length; i++) {
        param.exponentialRampToValueAtTime(points[i], at + seconds * i / (points.length - 1));
      }
    }
    function voice(source, node, offset, duration, level, attack, sustain) {
      const t = start + offset;
      const amp = ctx.createGain();
      node.connect(amp).connect(bus);
      amp.gain.setValueAtTime(0, t);
      amp.gain.linearRampToValueAtTime(level, t + attack);
      if (sustain) amp.gain.linearRampToValueAtTime(level * .79, t + duration * sustain);
      amp.gain.exponentialRampToValueAtTime(.0001, t + duration);
      voices.set(source, t);
      source.onended = () => {
        voices.delete(source);
        if (!voices.size) {
          bus.disconnect();
          pan?.disconnect();
          if (active?.bus === bus) active = null;
        }
      };
      if (source.buffer) source.start(t, Math.random() * .65);
      else source.start(t);
      source.stop(t + duration + .004);
    }
    function tone(offset, length, pitch, level, attack=.002, sustain=0, shape='sine') {
      const osc = ctx.createOscillator();
      osc.type = shape;
      ramp(osc.frequency, start + offset, length, pitch);
      voice(osc, osc, offset, length, level, attack, sustain);
    }
    function hiss(offset, length, bands, level, q, paper=false, attack=.002, sustain=0) {
      const src = ctx.createBufferSource();
      src.buffer = paper ? rustle : noise;
      const filter = ctx.createBiquadFilter();
      filter.type = 'bandpass';
      filter.Q.value = q;
      ramp(filter.frequency, start + offset, length, bands);
      src.connect(filter);
      voice(src, filter, offset, length, level, attack, sustain);
    }
    // Short metal strike, a damped case resonance, then a lighter contact bounce.
    function latch(at, force=1) {
      const p = .95 + Math.random() * .1;
      hiss(at, .034, [2360*p, 1020*p], .36*force, .9);
      tone(at, .084, [306*p, 172*p, 137*p], .22*force);
      tone(at, .045, [917*p, 806*p], .043*force);
      hiss(at + .018, .039, [1430*p, 710*p], .2*force, 1.4);
    }
    function servo(at, length, force, reverse=false, gear=1) {
      const scale = (.96 + Math.random() * .08) * (reverse ? .89 : 1) * gear;
      const longRun = length > 1;
      const rpm = (longRun ? [54,108,138,143,140,142,141,138,109,52] : [68,133,166,175,162,87]).map(x => x * scale);
      if (reverse) rpm.reverse();
      const partial = ratio => rpm.map(f=>f*ratio);
      const cruise = longRun ? .9 : .77;
      tone(at, length, rpm, .105*force, .021, cruise, 'triangle');
      tone(at, length, partial(3.05), .031*force, .035, cruise-.06);
      tone(at, length, partial(5.93), .012*force, .032, cruise-.08);
      hiss(at, length, partial(4.8), .215*force, 2.3, false, .025, cruise);
      hiss(at, length, partial(8.8), .117*force, 2, false, .031, cruise-.1);
    }
    function paper(at, length, force) {
      hiss(at, length, [910,2170,2670,1050], .77*force, .75, true, .013, .8);
      hiss(at+.009, length*.81, [390,995,360], .85*force, 1.1, true, .015, .56);
    }
    function rail(length, reverse) {
      // The paper edge drags against the runners under the geared motor.
      servo(0, length, .74, reverse, .8);
      hiss(0, length, reverse ? [650,1380,880] : [1080,1490,540], .34, 1.3, true, .011, .85);
      hiss(.008, length*.9, [245,440,270], .18, 1.1, false, .012, .64);
      tone(0, .066, reverse ? [134,86] : [86,147], .099);
    }
    function impact(force) {
      tone(0, .13, [144,86,66], .23*force, .004);
      hiss(0, .091, [580,240,154], .45*force, .81);
    }

    // Each case only sounds the current movement. Contact, lifting, transit
    // and release are triggered independently by the animation timeline.
    switch (type) {
      case 'boot':
        latch(0,.8);
        tone(.04,.35,[54,101,117,100],.115,.04,.45,'triangle');
        hiss(.035,.29,[490,1850,2400],.063,.75,false,.06,.49);
        tone(.135,.18,[1120,1100],.034,.01,.26);
        break;
      case 'hover':
        servo(0,.172,.46);
        latch(.115,.23);
        break;
      case 'pick':
        servo(0,.33,.72,false,.85);
        hiss(0,.053,[750,415],.17,1.3);
        break;
      case 'clamp':
        latch(0,.8);
        paper(0,.144,.55);
        tone(.012,.072,[184,96],.124);
        hiss(0,returning ? .16 : .207,[580,835,332],.14,1.6,false,.012,.6);
        break;
      case 'extract':
        rail(.65,false);
        break;
      case 'travel': {
        servo(0,travelTime,.9,returning);
        hiss(0,travelTime,[143,235,247,230,241,167],.26,1.7,false,.018,.91);
        tone(0,travelTime,[52,87,89,86,85,59],.066,.027,.9);
        break;
      }
      case 'dock':
        impact(.93);
        paper(0,.138,.66);
        latch(0,.34);
        break;
      case 'release':
        latch(0,.42);
        hiss(0,.171,[470,1270,682],.19,1.3,false,.005,.56);
        tone(0,.072,[174,333,213],.068);
        break;
      case 'open':
        paper(0,.725,1.14);
        paper(.029,.42,.57);
        hiss(0,.633,[380,960,520],.13,1.05,false,.012,.67);
        tone(0,.102,[167,87,76],.085);
        break;
      case 'scan':
        latch(0,.34);
        hiss(0,.895,[680,1170,1460,1370,640],.143,2.2,false,.022,.9);
        tone(0,.895,[119,196,198,197,196,196,116],.077,.018,.91,'triangle');
        tone(0,.87,[405,728,731,723,718,405],.015,.027,.84);
        break;
      case 'return':
        tone(0,.125,[147,118,68],.105,.005,.34,'triangle');
        hiss(0,.095,[730,366],.116,1.23);
        break;
      case 'close':
        paper(0,.592,1.08);
        hiss(0,.52,[1210,603,283],.22,1.12,false,.01,.7);
        impact(.44);
        break;
      case 'insert':
        rail(.5,true);
        break;
      case 'cancel':
        latch(0,.46);
        tone(.009,.088,[224,112],.065);
        break;
    }
  }

  // Saved opt-in still needs a deliberate gesture on each fresh page.
  try { enabled = !!Audio && localStorage.getItem(key) === 'on'; } catch {}
  reflect();
  for (const button of controls) {
    button.addEventListener('click', () => {
      enabled = !enabled;
      if (enabled) {
        unlock();
        play('boot');
      } else silence();
      reflect();
      try { localStorage.setItem(key, enabled ? 'on' : 'off'); } catch {}
    });
  }
  for (const event of ['pointerdown','keydown']) {
    document.addEventListener(event, e => {
      if (e.isTrusted && !e.target.closest?.('[data-audio]')) unlock();
    }, true);
  }
  document.addEventListener('kt:audio', event => play(event.detail));
  document.addEventListener('visibilitychange', () => { if (document.hidden) silence(true); });
  window.addEventListener('pagehide', () => { onPage=false; silence(true); });
  window.addEventListener('pageshow', event => {
    onPage=true;
    if (!event.persisted) return;
    try { enabled = !!Audio && localStorage.getItem(key) === 'on'; } catch {}
    reflect();
  });
  window.addEventListener('storage', event => {
    if (event.key !== null && event.key !== key) return;
    enabled = !!Audio && event.newValue === 'on';
    if (!enabled) silence();
    reflect();
  });
})();
