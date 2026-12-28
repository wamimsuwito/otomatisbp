// Pengumuman suara panggilan sopir ala speaker PA lapangan (Chime "ding-dong" + Speech Synthesis Bahasa Indonesia)

import type { PresentationPlantSlot } from '../../lib/presentationLiveBridge';
import { DRIVER_CALLOUT_AUDIO_DATA_URLS } from './driverCalloutAudioData';

let activeAudioCtx: AudioContext | null = null;
let activeAudioEl: HTMLAudioElement | null = null;
let speakTimer: number | null = null;
let cachedAudioByPlant: Partial<Record<PresentationPlantSlot, HTMLAudioElement>> = {};

export function buildDriverCalloutText(plantId: PresentationPlantSlot): string {
  return `pak sopir silakan masuk ke ${plantId}, loading telah selesai dan siap untuk dituang ke truck mixer`;
}

function buildSpokenText(plantId: PresentationPlantSlot): string {
  const spokenPlant = plantId.replace('BP#', 'BP ');
  return `Pak sopir silakan masuk ke ${spokenPlant}, loading telah selesai dan siap untuk dituang ke truk mixer.`;
}

function playPaChime(): void {
  if (typeof window === 'undefined') return;
  try {
    const AudioCtx = window.AudioContext || (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!AudioCtx) return;
    if (!activeAudioCtx) {
      activeAudioCtx = new AudioCtx();
    }
    const ctx = activeAudioCtx;
    if (ctx.state === 'suspended') {
      void ctx.resume().catch(() => {});
    }

    const now = ctx.currentTime;
    const notes = [
      { freq: 659.25, start: 0, dur: 0.28 },   // E5
      { freq: 523.25, start: 0.26, dur: 0.42 }, // C5
    ];

    for (const note of notes) {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(note.freq, now + note.start);

      gain.gain.setValueAtTime(0.0001, now + note.start);
      gain.gain.exponentialRampToValueAtTime(0.18, now + note.start + 0.03);
      gain.gain.exponentialRampToValueAtTime(0.0001, now + note.start + note.dur);

      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start(now + note.start);
      osc.stop(now + note.start + note.dur + 0.02);
    }
  } catch {
    // ignore Web Audio autoplay restrictions
  }
}

function getEmbeddedAudio(plantId: PresentationPlantSlot): HTMLAudioElement | null {
  if (typeof window === 'undefined' || typeof Audio === 'undefined') return null;
  const src = DRIVER_CALLOUT_AUDIO_DATA_URLS[plantId];
  if (!src) return null;
  let el = cachedAudioByPlant[plantId];
  if (!el) {
    el = new Audio(src);
    el.preload = 'auto';
    el.volume = 1.0;
    cachedAudioByPlant[plantId] = el;
  }
  return el;
}

function pickIndonesianFemaleVoice(): SpeechSynthesisVoice | null {
  if (typeof window === 'undefined' || !('speechSynthesis' in window)) return null;
  const voices = window.speechSynthesis.getVoices();
  if (!voices || voices.length === 0) return null;
  const idVoices = voices.filter((v) => {
    const lang = v.lang.toLowerCase();
    return lang === 'id-id' || lang.startsWith('id') || /indonesia|damayanti|gadis|ardi/i.test(v.name);
  });
  if (idVoices.length === 0) return null;
  return (
    idVoices.find((v) => /google bahasa indonesia|gadis|damayanti|female|perempuan/i.test(v.name)) ||
    idVoices.find((v) => !/ardi|male|laki/i.test(v.name)) ||
    idVoices[0]
  );
}

function fallbackSpeechSynthesis(plantId: PresentationPlantSlot): void {
  if (typeof window === 'undefined' || !('speechSynthesis' in window)) return;
  const idVoice = pickIndonesianFemaleVoice();
  // Jangan pernah memakai suara pria asing (mis. David English) untuk membaca teks Bahasa Indonesia
  if (!idVoice) return;
  try {
    const utter = new SpeechSynthesisUtterance(buildSpokenText(plantId));
    utter.voice = idVoice;
    utter.lang = idVoice.lang || 'id-ID';
    utter.rate = 0.96;
    utter.pitch = 1.02;
    utter.volume = 1.0;
    window.speechSynthesis.speak(utter);
  } catch {
    // ignore speech errors
  }
}

export function stopDriverCallout(): void {
  if (speakTimer !== null) {
    window.clearTimeout(speakTimer);
    speakTimer = null;
  }
  if (activeAudioEl) {
    try {
      activeAudioEl.pause();
      activeAudioEl.currentTime = 0;
    } catch {
      // ignore
    }
    activeAudioEl = null;
  }
  if (typeof window !== 'undefined' && 'speechSynthesis' in window) {
    try {
      window.speechSynthesis.cancel();
    } catch {
      // ignore
    }
  }
}

export function announceDriverCallout(plantId: PresentationPlantSlot): void {
  if (typeof window === 'undefined') return;
  stopDriverCallout();
  playPaChime();

  speakTimer = window.setTimeout(() => {
    speakTimer = null;
    const audio = getEmbeddedAudio(plantId);
    if (audio) {
      try {
        audio.pause();
        audio.currentTime = 0;
        audio.playbackRate = 0.98;
        audio.volume = 1.0;
        activeAudioEl = audio;
        const playPromise = audio.play();
        if (playPromise && typeof playPromise.catch === 'function') {
          playPromise.catch(() => {
            if (activeAudioEl === audio) activeAudioEl = null;
            fallbackSpeechSynthesis(plantId);
          });
        }
        return;
      } catch {
        activeAudioEl = null;
      }
    }
    fallbackSpeechSynthesis(plantId);
  }, 560);
}
