/* 介面音效：以 Web Audio API 即時合成，不需額外音檔 */
window.SFX = (function () {
  let ctx = null;
  let enabled = true;

  function ac() {
    if (!ctx) {
      const AC = window.AudioContext || window.webkitAudioContext;
      if (!AC) return null;
      ctx = new AC();
    }
    if (ctx.state === 'suspended') ctx.resume();
    return ctx;
  }

  function tone(freq, start, dur, type = 'sine', gain = 0.18) {
    const c = ac(); if (!c) return;
    const t = c.currentTime + start;
    const o = c.createOscillator();
    const g = c.createGain();
    o.type = type;
    o.frequency.setValueAtTime(freq, t);
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(gain, t + 0.015);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    o.connect(g).connect(c.destination);
    o.start(t); o.stop(t + dur + 0.05);
  }

  const fx = {
    click()  { tone(880, 0, 0.07, 'triangle', 0.12); },
    tab()    { tone(660, 0, 0.06, 'triangle', 0.1); tone(990, 0.05, 0.08, 'triangle', 0.1); },
    toggle() { tone(523.25, 0, 0.08, 'sine', 0.14); tone(783.99, 0.06, 0.1, 'sine', 0.14); },
    open()   { tone(392, 0, 0.12, 'sine', 0.1); tone(587.33, 0.06, 0.12, 'sine', 0.1); tone(783.99, 0.12, 0.16, 'sine', 0.1); },
    close()  { tone(783.99, 0, 0.1, 'sine', 0.1); tone(523.25, 0.07, 0.14, 'sine', 0.1); },
    correct(){ [523.25, 659.25, 783.99, 1046.5].forEach((f, i) => tone(f, i * 0.08, 0.22, 'triangle', 0.15)); },
    wrong()  { tone(220, 0, 0.18, 'sawtooth', 0.07); tone(196, 0.14, 0.24, 'sawtooth', 0.07); },
    stamp()  { tone(659.25, 0, 0.12, 'square', 0.06); tone(987.77, 0.1, 0.3, 'triangle', 0.14); },
    fanfare(){ [392, 523.25, 659.25, 783.99, 659.25, 783.99, 1046.5].forEach((f, i) => tone(f, i * 0.11, i === 6 ? 0.6 : 0.16, 'triangle', 0.14)); }
  };

  return {
    setEnabled(v) { enabled = !!v; },
    isEnabled() { return enabled; },
    play(name) { if (enabled && fx[name]) { try { fx[name](); } catch (e) {} } },
    /* 起音提示屬教學功能，不受音效開關影響 */
    pitch(chord, start) {
      chord.forEach(f => tone(f, 0, 1.4, 'sine', 0.09));
      tone(start, 1.5, 1.4, 'triangle', 0.2);
    }
  };
})();
