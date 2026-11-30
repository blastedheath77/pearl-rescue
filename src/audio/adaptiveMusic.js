// Adaptive game music: one extra layer.
//
// music_game_base and music_game_tension start at exactly the same AudioContext
// time and loop forever, so they stay phase-locked (provided the two files are
// the same length). The tension layer sits at zero volume until the player is
// in danger, then fades in; it fades back out when they recover.
//
// Fades are linear ramps on the tension voice's gain AudioParam. With
// "quantise to bar" on, a fade waits for the next bar line, worked out from
// the BPM and beats per bar.

const START_DELAY_SEC = 0.05; // schedule slightly ahead so both stems start together

export class AdaptiveMusic {
  // settings: { bpm, beatsPerBar, fadeInSec, fadeOutSec, quantiseToBar }
  constructor(audio, settings) {
    this.audio = audio;
    this.settings = { ...settings };
    this.base = null;
    this.tension = null;
    this.tensionTarget = 0; // the tension slot's own volume, as a gain
    this.startTime = 0;
    this.danger = false;
    // The tension fade we last scheduled, tracked here rather than read back from
    // the AudioParam (whose .value is unreliable mid-automation in some browsers).
    this.ramp = { from: 0, to: 0, start: 0, end: 0 };
  }

  // Tension gain at AudioContext time t, according to the scheduled ramp.
  gainAt(t) {
    const r = this.ramp;
    if (t <= r.start) return r.from;
    if (t >= r.end) return r.to;
    return r.from + ((r.to - r.from) * (t - r.start)) / (r.end - r.start);
  }

  get barSec() {
    return (this.settings.beatsPerBar * 60) / this.settings.bpm;
  }

  // Start both stems together. fadeInSec fades the base in (the tension stays silent).
  start(fadeInSec = 0.05) {
    const a = this.audio;
    if (!a.ctx) return;
    const when = a.ctx.currentTime + START_DELAY_SEC;
    const opts = { when, noRandomPitch: true };
    const base = a.play('music_game_base', opts);
    const tension = a.play('music_game_tension', { ...opts, logAs: 'started silent' });

    this.base = base;
    this.tension = tension;
    this.startTime = when;
    this.danger = false;
    this.ramp = { from: 0, to: 0, start: when, end: when };

    if (base) {
      const p = base.gain.gain;
      const target = p.value;
      p.setValueAtTime(0, when);
      p.linearRampToValueAtTime(target, when + fadeInSec);
    }
    if (tension) {
      tension.managed = true; // its volume follows the danger fades, not the slot setting directly
      this.tensionTarget = tension.gain.gain.value;
      tension.gain.gain.setValueAtTime(0, when);
    }

    // Register as the current music, so any playMusic() later crossfades both stems out.
    const handle = {
      id: 'music_game',
      ended: false,
      stop: (fadeSec) => {
        handle.ended = true;
        base?.stop(fadeSec);
        tension?.stop(fadeSec);
        if (this.base === base) this.base = null;
        if (this.tension === tension) this.tension = null;
        this.danger = false;
      },
    };
    a.setMusicHandle(handle);

    const mismatch = this.stemMismatch();
    if (mismatch) {
      console.warn(`Tension stem (${mismatch.tension.toFixed(3)} s) and base stem (${mismatch.base.toFixed(3)} s) differ in length; they will drift out of sync.`);
    }
    return handle;
  }

  // Time of the next bar line at or after `now`, counted from when the stems started.
  nextBarTime(now) {
    if (now <= this.startTime) return this.startTime;
    const bars = Math.ceil((now - this.startTime) / this.barSec - 1e-6);
    return this.startTime + bars * this.barSec;
  }

  // Fade the tension layer in (true) or out (false).
  setDanger(on) {
    if (on === this.danger) return;
    this.danger = on;
    const v = this.tension;
    if (!v || v.ended) return;

    const ctx = this.audio.ctx;
    const now = ctx.currentTime;
    const at = Math.max(this.startTime, this.settings.quantiseToBar ? this.nextBarTime(now) : now);
    const fade = on ? this.settings.fadeInSec : this.settings.fadeOutSec;
    const target = on ? this.tensionTarget : 0;

    // Hold the current level until `at`, then ramp. Reversing mid-fade starts
    // from wherever the gain has got to, so there is never a jump.
    const p = v.gain.gain;
    const current = this.gainAt(now);
    const end = at + Math.max(0.01, fade);
    p.cancelScheduledValues(now);
    p.setValueAtTime(current, now);
    if (at > now) p.setValueAtTime(current, at);
    p.linearRampToValueAtTime(target, end);
    this.ramp = { from: current, to: target, start: at, end };

    this.audio.notify('music_game_tension', on ? 'fade in' : 'fade out', {
      note: `${fade}s${at > now ? `, waits ${(at - now).toFixed(2)}s for bar` : ''}`,
    });
  }

  get playing() {
    return !!(this.base && !this.base.ended) || !!(this.tension && !this.tension.ended);
  }

  // The tension slot's volume setting changed: move the faded-in level to match.
  refreshTensionVolume() {
    const slot = this.audio.slots.get('music_game_tension');
    const v = this.tension;
    if (!slot || !v || v.ended) return;
    const target = Math.pow(10, slot.settings.volumeDb / 20);
    const wasIn = this.danger;
    this.tensionTarget = target;
    if (!wasIn) return;
    const now = this.audio.ctx.currentTime;
    const current = this.gainAt(now);
    const p = v.gain.gain;
    p.cancelScheduledValues(now);
    p.setValueAtTime(current, now);
    p.linearRampToValueAtTime(target, now + 0.1);
    this.ramp = { from: current, to: target, start: now, end: now + 0.1 };
  }

  // Restart both stems together (e.g. after a stem's file was replaced),
  // keeping the danger state.
  restart() {
    const wasDanger = this.danger;
    this.start(0.3);
    if (wasDanger) this.setDanger(true);
  }

  // 0..1: how far the tension layer is faded in (for meters).
  tensionLevel() {
    if (!this.tension || this.tension.ended || !this.tensionTarget) return 0;
    return Math.min(1, this.gainAt(this.audio.ctx.currentTime) / this.tensionTarget);
  }

  // Returns { base, tension } durations in seconds if they differ, else null.
  stemMismatch() {
    const b = this.audio.slots.get('music_game_base')?.buffer;
    const t = this.audio.slots.get('music_game_tension')?.buffer;
    if (!b || !t || Math.abs(b.duration - t.duration) < 0.001) return null;
    return { base: b.duration, tension: t.duration };
  }
}
