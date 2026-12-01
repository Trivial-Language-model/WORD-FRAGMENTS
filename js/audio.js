const KEY = 'mushikui-go.audio.v1';
const defaults = { music: 45, effects: 65, muted: false };
const volume = (value, fallback) => Number.isFinite(value) ? Math.max(0, Math.min(100, value)) : fallback;

function readSettings() {
  try {
    const data = JSON.parse(localStorage.getItem(KEY)) ?? {};
    return {
      music: volume(data.music, defaults.music),
      effects: volume(data.effects, defaults.effects),
      muted: data.muted === true,
    };
  } catch {
    return { ...defaults };
  }
}

export const audioSettings = readSettings();

const tracks = {
  title: { bpm: 118, roots: [45, 48, 43, 50], lead: [0, 7, 12, null, 15, 12, 7, null, 0, 5, 12, 17, 15, null, 10, 7] },
  setup: { bpm: 88, roots: [48, 45, 41, 43], lead: [12, null, 19, null, 16, null, 14, 12, 9, null, 12, null, 16, null, 19, null] },
  play: { bpm: 154, roots: [43, 43, 46, 41], lead: [0, 12, 7, 12, 15, 12, 7, 10, 0, 12, 17, 12, 19, 17, 15, 12] },
  clear: { bpm: 128, roots: [48, 53, 55, 60], lead: [0, 4, 7, 12, 7, 9, 12, 16, 7, 11, 14, 19, 12, 16, 19, 24], once: true },
  loss: { bpm: 94, roots: [45, 41, 40], lead: [15, null, 12, 10, 7, null, 5, null, 3, null, 0, null], once: true },
};

const cues = {
  menu: [[66, 0, .06]], confirm: [[65, 0, .065], [72, .045, .09]],
  charge: [[41, 0, .39, 'triangle', 76]], appear: [[67, 0, .07], [79, .04, .16]],
  select: [[76, 0, .08]], fly: [[76, 0, .15, 'triangle', 47]], hit: [[50, 0, .09, 'square', 30], [82, .015, .10]],
  refill: [[89, 0, .06]], correct: [[72, 0, .115], [76, .065, .13], [79, .13, .19]],
  retry: [[57, 0, .09, 'triangle', 52]], timeout: [[51, 0, .22], [45, .12, .22]],
  life: [[44, 0, .23, 'triangle', 35]],
  line: [[72, 0, .17, 'triangle', 95]], recovery: [[64, 0, .14], [76, .08, .20]],
  time: [[65, 0, .27, 'triangle', 37]], resume: [[58, 0, .14, 'sine', 82]],
  change: [[57, 0, .32, 'triangle', 92]], burst: [[50, 0, .16], [74, .08, .22, 'square', 63]],
  bonusEarn: [[76, 0, .13], [81, .08, .17], [88, .16, .24]],
  bonusCharge: [[45, 0, .42, 'triangle', 81], [69, .12, .27, 'sine', 93]],
  bonusOpen: [[72, 0, .14], [79, .025, .17], [88, .055, .20]],
  clear: [[79, 0, .14], [84, .09, .23]], loss: [[46, 0, .28, 'triangle', 34]],
};

let ctx;
let musicBus;
let musicContext;
let musicPaused = false;
let effectsBus;
let desired = 'title';
let song;
let scheduler;

function applyVolume() {
  if (!ctx) return;
  const now = ctx.currentTime;
  musicBus.gain.setTargetAtTime(audioSettings.muted ? 0 : audioSettings.music / 100, musicContext.currentTime, .02);
  effectsBus.gain.setTargetAtTime(audioSettings.muted ? 0 : audioSettings.effects / 100, now, .02);
}

export function setAudioSettings(settings) {
  Object.assign(audioSettings, settings);
  applyVolume();
  try {
    localStorage.setItem(KEY, JSON.stringify(audioSettings));
  } catch {
    // The controls still apply for this session.
  }
}

export function unlockAudio() {
  const Audio = window.AudioContext || window.webkitAudioContext;
  if (!Audio) return;
  if (!ctx) {
    ctx = new Audio();
    musicContext = new Audio();
    musicBus = musicContext.createGain();
    effectsBus = ctx.createGain();
    musicBus.gain.value = effectsBus.gain.value = 0;
    musicBus.connect(musicContext.destination);
    effectsBus.connect(ctx.destination);
    applyVolume();
  }
  if (ctx.state !== 'running') ctx.resume().catch(() => {});
  if (!musicPaused && musicContext.state !== 'running') musicContext.resume().catch(() => {});
  if (!song) startSong();
}

function note(bus, pitch, start, duration, type, level, endPitch = pitch) {
  const oscillator = bus.context.createOscillator();
  const envelope = bus.context.createGain();
  const frequency = value => 440 * 2 ** ((value - 69) / 12);
  oscillator.type = type;
  oscillator.frequency.setValueAtTime(frequency(pitch), start);
  oscillator.frequency.exponentialRampToValueAtTime(frequency(endPitch), start + duration);
  envelope.gain.setValueAtTime(.0001, start);
  envelope.gain.linearRampToValueAtTime(level, start + .012);
  envelope.gain.exponentialRampToValueAtTime(.0001, start + duration);
  oscillator.connect(envelope).connect(bus);
  oscillator.start(start);
  oscillator.stop(start + duration + .015);
  oscillator.onended = () => { oscillator.disconnect(); envelope.disconnect(); };
}

export function sound(name, delay = 0) {
  if (!ctx) return;
  for (const [pitch, offset, duration, type = 'sine', endPitch] of cues[name]) {
    note(effectsBus, pitch, ctx.currentTime + .008 + delay + offset, duration, type, .11, endPitch);
  }
}

export function music(name) {
  if (name === desired) return;
  desired = name;
  if (ctx) startSong();
}

export function pauseMusic(paused) {
  if (musicPaused === paused) return;
  musicPaused = paused;
  if (musicContext) (paused ? musicContext.suspend() : musicContext.resume()).catch(() => {});
}

function startSong() {
  const now = musicContext.currentTime;
  clearInterval(scheduler);
  if (song) {
    const old = song.gain;
    old.gain.setTargetAtTime(0, now, .10);
    setTimeout(() => old.disconnect(), 650);
  }
  const gain = musicContext.createGain();
  gain.gain.value = 0;
  gain.connect(musicBus);
  gain.gain.linearRampToValueAtTime(.72, now + .28);
  song = { gain, track: tracks[desired], step: 0, next: now + .04 };
  scheduler = setInterval(schedule, 45);
  schedule();
}

function schedule() {
  if (musicPaused) return;
  const { track, gain } = song;
  const interval = 30 / track.bpm;
  if (song.next < musicContext.currentTime - .15) {
    const missed = Math.ceil((musicContext.currentTime - song.next) / interval);
    song.step += missed;
    song.next += missed * interval;
  }
  while (song.next < musicContext.currentTime + .16) {
    if (track.once && song.step >= track.lead.length) {
      clearInterval(scheduler);
      return;
    }
    const beat = song.step;
    const root = track.roots[Math.floor(beat / 4) % track.roots.length];
    const pitch = track.lead[beat % track.lead.length];
    if (pitch !== null) note(gain, root + pitch + 12, song.next, interval * 1.35, 'triangle', .11);
    if (beat % 2 === 0) note(gain, root - 12, song.next, interval * 1.65, 'sine', .22);
    if (beat % 4 === 0) note(gain, root - 18, song.next, .11, 'triangle', .10, root - 35);
    song.step++;
    song.next += interval;
  }
}
