// AudioManager: every sound in the game goes through here.
//
// Game code only ever calls audio.play('slot_id') (or playMusic / playSting).
// It never refers to a file. Which audio a slot holds is decided elsewhere
// (placeholders now, student files from the Sound Lab later).
//
// Mixer graph (Web Audio API):
//
//   voice source -> voice gain (slot volume) --+--> musicDuck --> Music bus --+
//     (music loops go through musicDuck)       |                              +--> Master --> Limiter --> make-up fix --> Ceiling --> speakers
//     (stings go straight to the Music bus) ---+--------------> Music bus     |
//     (everything else) ----------------------------------------> SFX bus ---+
//
// Each voice also has a mute gain (1 or 0) between its volume gain and the bus,
// so a slot can be muted without removing its file, and unmuted instantly.

export const dbToGain = (db) => Math.pow(10, db / 20);

// How much the compressor amplifies a quiet signal (its automatic make-up gain),
// measured by rendering a -40 dBFS constant through an identical compressor.
const makeupCache = new Map();
async function measureMakeupGain(comp) {
  const key = [comp.threshold.value, comp.knee.value, comp.ratio.value, comp.attack.value, comp.release.value].join();
  if (!makeupCache.has(key)) {
    makeupCache.set(key, (async () => {
      try {
        const Offline = window.OfflineAudioContext || window.webkitOfflineAudioContext;
        const sr = 22050;
        const ctx = new Offline(1, sr / 4, sr);
        const src = ctx.createConstantSource();
        src.offset.value = 0.01;
        const c = ctx.createDynamicsCompressor();
        for (const k of ['threshold', 'knee', 'ratio', 'attack', 'release']) c[k].value = comp[k].value;
        src.connect(c).connect(ctx.destination);
        src.start();
        const out = (await ctx.startRendering()).getChannelData(0);
        return Math.abs(out[out.length - 1]) / 0.01;
      } catch {
        return 1;
      }
    })());
  }
  return makeupCache.get(key);
}

// Curve for the output safety ceiling. The shaper's input x is half the signal,
// so curve(x) = f(2x): linear up to 0.85, then a tanh knee towards 0.98.
function softClipCurve(n = 4096) {
  const T = 0.85;
  const C = 0.98;
  const curve = new Float32Array(n);
  for (let i = 0; i < n; i++) {
    const x = ((i / (n - 1)) * 2 - 1) * 2;
    const a = Math.abs(x);
    const y = a <= T ? a : T + (C - T) * Math.tanh((a - T) / (C - T));
    curve[i] = Math.sign(x) * y;
  }
  return curve;
}

const DUCK_DB = -6;
const DUCK_RAMP_SEC = 0.25;
const CROSSFADE_SEC = 1;
const STOP_FADE_SEC = 0.02; // tiny fade when cutting a voice, to avoid clicks

export class AudioManager {
  constructor(manifest) {
    this.manifest = manifest;
    this.slots = new Map();
    for (const def of manifest.slots) {
      this.slots.set(def.id, {
        def,
        settings: { ...def.defaults },
        buffer: null,
        source: 'empty', // 'empty' | 'placeholder' | 'student'
        voices: [],
        lastTime: -Infinity,
      });
    }
    this.ctx = null;
    this.listeners = new Set();
    this.duckReasons = new Set();
    this.currentMusic = null;
  }

  // ---- Setup ------------------------------------------------------------------

  // Must be called from a user gesture (tap or key press). Browsers block audio until then.
  unlock() {
    if (!this.ctx) {
      const Ctx = window.AudioContext || window.webkitAudioContext;
      this.attachContext(new Ctx({ latencyHint: 'interactive' }));
    }
    if (this.ctx.state === 'suspended') this.ctx.resume();
  }

  // Build the mixer graph on a given context. unlock() uses a live AudioContext;
  // tests can pass an OfflineAudioContext to render the mix faster than real time.
  attachContext(ctx) {
    this.ctx = ctx;
    this.limiter = ctx.createDynamicsCompressor();
    this.limiter.threshold.value = -6;
    this.limiter.knee.value = 6;
    this.limiter.ratio.value = 12;
    this.limiter.attack.value = 0.003;
    this.limiter.release.value = 0.25;

    // Safety ceiling after the limiter. The compressor is not a hard limit, so
    // a soft clipper catches the last overshoots: transparent below about
    // -1.4 dBFS, rounding peaks off so the output never passes about -0.2 dBFS.
    // (Input is halved first so the curve covers peaks up to +6 dBFS.)
    // No oversampling: its filters ring slightly past the curve, and this must
    // be a hard guarantee. It only shapes peaks, so aliasing is negligible.
    this.ceilingIn = ctx.createGain();
    this.ceilingIn.gain.value = 0.5;
    this.ceiling = ctx.createWaveShaper();
    this.ceiling.curve = softClipCurve();
    this.ceiling.oversample = 'none';

    // The browser's compressor adds automatic make-up gain (about +2 dB in
    // Chrome), which would make everything louder than the student's files.
    // Measure it once in this browser and take it back off.
    this.makeupComp = ctx.createGain();
    this.limiter.connect(this.makeupComp);
    this.makeupComp.connect(this.ceilingIn);
    this.ceilingIn.connect(this.ceiling);
    this.ceiling.connect(ctx.destination);
    measureMakeupGain(this.limiter).then((g) => {
      if (g > 0.5 && g < 4) this.makeupComp.gain.value = 1 / g;
    });

    this.master = ctx.createGain();
    this.master.connect(this.limiter);
    this.musicBus = ctx.createGain();
    this.musicBus.connect(this.master);
    this.sfxBus = ctx.createGain();
    this.sfxBus.connect(this.master);
    this.musicDuck = ctx.createGain();
    this.musicDuck.connect(this.musicBus);
  }

  get unlocked() {
    return this.ctx !== null;
  }

  setBuffer(id, buffer, source = buffer ? 'placeholder' : 'empty') {
    const slot = this.slots.get(id);
    if (!slot) return;
    slot.buffer = buffer;
    slot.source = buffer ? source : 'empty';
  }

  // Change a slot's settings. Applies straight away to voices already playing:
  // volume and loop (pitch, cooldown and voices take effect on the next play).
  // Voices marked `managed` (the adaptive tension stem) get their volume from
  // their owner instead.
  setSettings(id, partial) {
    const slot = this.slots.get(id);
    if (!slot) return;
    slot.settings = { ...slot.settings, ...partial };
    if (!this.ctx) return;
    const now = this.ctx.currentTime;
    for (const v of slot.voices) {
      if (v.ended) continue;
      v.source.loop = slot.settings.loop;
      if (!v.managed && 'volumeDb' in partial) v.gain.gain.setTargetAtTime(dbToGain(slot.settings.volumeDb), now, 0.03);
      if ('muted' in partial && !v.ignoreMute) v.muteGain.gain.setTargetAtTime(slot.settings.muted ? 0 : 1, now, 0.02);
    }
    this.onSettings?.(id);
  }

  resetSettings(id) {
    const slot = this.slots.get(id);
    if (slot) this.setSettings(id, { ...slot.def.defaults });
  }

  // Listen to every play attempt: fn({ id, status, cents, time }).
  // status: 'played' | 'empty' | 'cooldown'. Used by the debug overlay.
  onPlay(fn) {
    this.listeners.add(fn);
    return () => this.listeners.delete(fn);
  }

  notify(id, status, extra = {}) {
    for (const fn of this.listeners) fn({ id, status, time: performance.now(), ...extra });
  }

  isSting(def) {
    return def.bus === 'music' && def.id.startsWith('sting_');
  }

  busFor(def) {
    if (def.bus !== 'music') return this.sfxBus;
    return this.isSting(def) ? this.musicBus : this.musicDuck;
  }

  // ---- Playback ---------------------------------------------------------------

  // Play a slot. Options:
  //   pitchCents  fixed pitch shift (e.g. chain steps), added to the slot's random variation
  //   delay       seconds from now (sample-accurate scheduling)
  //   when        absolute AudioContext time (overrides delay)
  //   noRandomPitch  ignore the slot's random pitch (music stems must stay in sync)
  //   logAs       status reported to listeners (e.g. 'started silent')
  //   ignoreMute  play even if the slot is muted (Sound Lab auditioning)
  // Returns a voice handle, or null if nothing played.
  play(id, { pitchCents = 0, delay = 0, when = null, noRandomPitch = false, logAs = 'played', ignoreMute = false } = {}) {
    const slot = this.slots.get(id);
    if (!slot || !this.ctx) return null;
    const ctx = this.ctx;
    const t = when ?? ctx.currentTime + delay;
    const s = slot.settings;

    // Silent fallback: an empty slot plays nothing and throws nothing.
    if (!slot.buffer) {
      this.notify(id, 'empty');
      return null;
    }

    // Muted: one-shots simply don't play. Loops still run at zero volume, so
    // music stems stay in sync and unmuting brings them straight back.
    const muted = s.muted && !ignoreMute;
    if (muted && !s.loop) {
      this.notify(id, 'muted');
      return null;
    }

    // Cooldown: ignore triggers that come too soon after the last one.
    if (t - slot.lastTime < s.cooldownMs / 1000) {
      this.notify(id, 'cooldown');
      return null;
    }
    slot.lastTime = t;

    // Voice limiting: if the slot is full, stop the oldest instance first.
    slot.voices = slot.voices.filter((v) => !v.ended);
    while (slot.voices.length >= Math.max(1, s.maxVoices)) slot.voices.shift().stop();

    const src = ctx.createBufferSource();
    src.buffer = slot.buffer;
    src.loop = s.loop; // loops the whole buffer, sample-accurately
    const randomCents = s.pitchRandomCents && !noRandomPitch ? (Math.random() * 2 - 1) * s.pitchRandomCents : 0;
    const cents = pitchCents + randomCents;
    src.playbackRate.value = Math.pow(2, cents / 1200);

    const gain = ctx.createGain();
    gain.gain.value = dbToGain(s.volumeDb);
    const muteGain = ctx.createGain();
    muteGain.gain.value = muted ? 0 : 1;
    src.connect(gain);
    gain.connect(muteGain);
    muteGain.connect(this.busFor(slot.def));
    src.start(t);

    const voice = {
      id,
      source: src,
      gain,
      muteGain,
      ignoreMute,
      startTime: t,
      ended: false,
      onended: null,
      stop: (fade = STOP_FADE_SEC) => {
        if (voice.ended) return;
        voice.ended = true;
        const now = ctx.currentTime;
        const p = gain.gain;
        p.cancelScheduledValues(now);
        p.setValueAtTime(p.value, now);
        p.linearRampToValueAtTime(0, now + fade);
        try {
          src.stop(Math.max(now, t) + fade + 0.01);
        } catch {
          /* already stopped */
        }
      },
    };
    src.onended = () => {
      voice.ended = true;
      slot.voices = slot.voices.filter((v) => v !== voice);
      gain.disconnect();
      muteGain.disconnect();
      voice.onended?.();
    };
    slot.voices.push(voice);

    // Stings duck the music while they play.
    if (this.isSting(slot.def)) {
      const token = Symbol(id);
      this.setDuck(token, true);
      const prev = voice.onended;
      voice.onended = () => {
        this.setDuck(token, false);
        prev?.();
      };
    }

    this.notify(id, muted ? 'muted' : logAs, { cents: Math.round(cents) });
    return voice;
  }

  stop(id, fade = STOP_FADE_SEC) {
    const slot = this.slots.get(id);
    if (!slot) return;
    slot.voices.forEach((v) => v.stop(fade));
    slot.voices = [];
  }

  // Switch the background music track with a crossfade. Pass null to fade out.
  playMusic(id, fadeSec = CROSSFADE_SEC) {
    if (!this.ctx) return;
    if (id && this.currentMusic && this.currentMusic.id === id && !this.currentMusic.ended) return;
    this.setMusicHandle(null, fadeSec);
    if (!id) return;
    const v = this.play(id);
    if (!v) return;
    const p = v.gain.gain;
    const target = p.value;
    p.setValueAtTime(0, v.startTime);
    p.linearRampToValueAtTime(target, v.startTime + fadeSec);
    this.currentMusic = v;
  }

  // Make `handle` the current background music, fading out whatever was playing.
  // A handle is anything with { id, ended, stop(fadeSec) } - a single voice, or
  // the adaptive game music (base + tension stems together).
  setMusicHandle(handle, fadeSec = CROSSFADE_SEC) {
    if (this.currentMusic && this.currentMusic !== handle) this.currentMusic.stop(fadeSec);
    this.currentMusic = handle;
  }

  // Play a sting, then call `after` when it finishes (or straight away if the slot is empty).
  playSting(id, after) {
    const v = this.play(id);
    if (!v) {
      after?.();
      return null;
    }
    const prev = v.onended;
    v.onended = () => {
      prev?.();
      after?.();
    };
    return v;
  }

  // Duck the music tracks by 6 dB while any reason is active (pause, a sting playing...).
  setDuck(reason, on) {
    if (on) this.duckReasons.add(reason);
    else this.duckReasons.delete(reason);
    if (!this.ctx) return;
    const target = this.duckReasons.size ? dbToGain(DUCK_DB) : 1;
    const p = this.musicDuck.gain;
    const now = this.ctx.currentTime;
    p.cancelScheduledValues(now);
    p.setValueAtTime(p.value, now);
    p.linearRampToValueAtTime(target, now + DUCK_RAMP_SEC);
  }

  // Bus levels, 0..1 (for the settings screen in stage 4).
  setVolume(bus, value) {
    const node = { master: this.master, music: this.musicBus, sfx: this.sfxBus }[bus];
    if (node && this.ctx) node.gain.setTargetAtTime(value, this.ctx.currentTime, 0.02);
  }
}
