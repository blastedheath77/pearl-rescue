// Decoding student audio files, and reading facts about them.
//
// decodeAudioData resamples to its context's rate, so the file's own sample rate
// is read from its header first (WAV, FLAC, Ogg Vorbis/Opus, MP3), and the file is
// decoded at that rate so nothing is resampled until playback.

export const ACCEPT = '.wav,.mp3,.ogg,.oga,.m4a,.mp4,.aac,.flac,audio/*';
export const MAX_BYTES = 5 * 1024 * 1024;

const u32le = (v, o) => v.getUint32(o, true);
const ascii = (v, o, n) => String.fromCharCode(...new Uint8Array(v.buffer, v.byteOffset + o, Math.min(n, v.byteLength - o)));

// Best-effort header sniffing. Returns { format, sampleRate?, channels?, bitDepth? }.
export function sniffHeader(arrayBuffer) {
  const v = new DataView(arrayBuffer);
  const len = v.byteLength;
  try {
    if (len > 12 && ascii(v, 0, 4) === 'RIFF' && ascii(v, 8, 4) === 'WAVE') {
      let o = 12;
      while (o + 8 <= len) {
        const id = ascii(v, o, 4);
        const size = u32le(v, o + 4);
        if (id === 'fmt ') {
          return { format: 'WAV', channels: v.getUint16(o + 10, true), sampleRate: u32le(v, o + 12), bitDepth: v.getUint16(o + 22, true) };
        }
        o += 8 + size + (size % 2);
      }
      return { format: 'WAV' };
    }
    if (len > 26 && ascii(v, 0, 4) === 'fLaC') {
      // STREAMINFO: 20-bit sample rate, 3-bit channels-1, 5-bit bits-1.
      const b = (i) => v.getUint8(8 + i);
      const sampleRate = (b(10) << 12) | (b(11) << 4) | (b(12) >> 4);
      const channels = ((b(12) >> 1) & 7) + 1;
      const bitDepth = (((b(12) & 1) << 4) | (b(13) >> 4)) + 1;
      return { format: 'FLAC', sampleRate, channels, bitDepth };
    }
    if (len > 64 && ascii(v, 0, 4) === 'OggS') {
      const segs = v.getUint8(26);
      const p = 27 + segs;
      if (ascii(v, p + 1, 6) === 'vorbis') return { format: 'Ogg Vorbis', channels: v.getUint8(p + 11), sampleRate: u32le(v, p + 12) };
      if (ascii(v, p, 8) === 'OpusHead') return { format: 'Ogg Opus', channels: v.getUint8(p + 9), sampleRate: 48000 };
      return { format: 'Ogg' };
    }
    // MP3: skip an ID3v2 tag, then read the first frame header.
    let o = 0;
    if (ascii(v, 0, 3) === 'ID3') {
      const sz = ((v.getUint8(6) & 127) << 21) | ((v.getUint8(7) & 127) << 14) | ((v.getUint8(8) & 127) << 7) | (v.getUint8(9) & 127);
      o = 10 + sz;
    }
    for (let i = o; i < Math.min(len - 4, o + 4096); i++) {
      if (v.getUint8(i) === 0xff && (v.getUint8(i + 1) & 0xe0) === 0xe0) {
        const h = v.getUint8(i + 1);
        const version = (h >> 3) & 3; // 3 = MPEG1, 2 = MPEG2, 0 = MPEG2.5
        const layer = (h >> 1) & 3;
        const srIndex = (v.getUint8(i + 2) >> 2) & 3;
        if (layer === 0 || srIndex === 3 || version === 1) continue;
        const base = [44100, 48000, 32000][srIndex];
        const sampleRate = version === 3 ? base : version === 2 ? base / 2 : base / 4;
        const channels = (v.getUint8(i + 3) >> 6) === 3 ? 1 : 2;
        return { format: 'MP3', sampleRate, channels };
      }
    }
    if (len > 12 && ascii(v, 4, 4) === 'ftyp') return { format: 'M4A' };
  } catch {
    /* fall through */
  }
  return { format: 'Audio' };
}

// Decode to an AudioBuffer without needing a user gesture (OfflineAudioContext).
export async function decodeAudio(arrayBuffer) {
  const header = sniffHeader(arrayBuffer);
  const rate = header.sampleRate && header.sampleRate >= 8000 && header.sampleRate <= 192000 ? header.sampleRate : 48000;
  const Offline = window.OfflineAudioContext || window.webkitOfflineAudioContext;
  const ctx = new Offline(1, 1, rate);
  // decodeAudioData detaches the buffer it is given, so hand it a copy.
  const buffer = await new Promise((resolve, reject) => {
    const p = ctx.decodeAudioData(arrayBuffer.slice(0), resolve, reject);
    if (p && p.then) p.then(resolve, reject);
  });
  return { buffer, header };
}

// Facts and warnings for the Sound Lab.
export function analyse(buffer) {
  let peak = 0;
  const thresh = 0.001; // -60 dBFS counts as silence
  let first = buffer.length;
  let last = -1;
  for (let ch = 0; ch < buffer.numberOfChannels; ch++) {
    const d = buffer.getChannelData(ch);
    for (let i = 0; i < d.length; i++) {
      const a = Math.abs(d[i]);
      if (a > peak) peak = a;
      if (a > thresh) {
        if (i < first) first = i;
        if (i > last) last = i;
      }
    }
  }
  const sr = buffer.sampleRate;
  return {
    duration: buffer.duration,
    channels: buffer.numberOfChannels,
    peak,
    peakDb: peak > 0 ? 20 * Math.log10(peak) : -Infinity,
    leadingSilence: first === buffer.length ? buffer.duration : first / sr,
    trailingSilence: last < 0 ? buffer.duration : (buffer.length - 1 - last) / sr,
  };
}

// Min/max envelope per pixel column, for drawing a waveform.
export function waveformPeaks(buffer, columns) {
  const out = new Float32Array(columns * 2);
  const step = buffer.length / columns;
  const chans = [];
  for (let ch = 0; ch < buffer.numberOfChannels; ch++) chans.push(buffer.getChannelData(ch));
  for (let c = 0; c < columns; c++) {
    let min = 0;
    let max = 0;
    const start = Math.floor(c * step);
    const end = Math.min(buffer.length, Math.floor((c + 1) * step));
    const stride = Math.max(1, Math.floor((end - start) / 200)); // sample at most ~200 points per column
    for (const d of chans) {
      for (let i = start; i < end; i += stride) {
        const s = d[i];
        if (s < min) min = s;
        if (s > max) max = s;
      }
    }
    out[c * 2] = min;
    out[c * 2 + 1] = max;
  }
  return out;
}
