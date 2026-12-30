import type {LanguageName, NarrationSpeed} from '../types/app';
import {ALL_LANGUAGES} from '../types/app';

let activeAudio: HTMLAudioElement | null = null;
let speechToken = 0;

export function stopSpeaking(): void {
  speechToken += 1;
  if (activeAudio) {
    activeAudio.pause();
    activeAudio.currentTime = 0;
    activeAudio = null;
  }
  if (typeof window !== 'undefined' && 'speechSynthesis' in window) {
    window.speechSynthesis.cancel();
  }
}

function getBcp47(language: LanguageName): string {
  return ALL_LANGUAGES.find((l) => l.name === language)?.bcp47 || 'en-IN';
}

export function speakWithWebSpeech(
  text: string,
  language: LanguageName,
  speed: NarrationSpeed,
  onEnd?: () => void,
  onError?: () => void,
): void {
  if (typeof window === 'undefined' || !('speechSynthesis' in window)) {
    onError?.();
    return;
  }

  stopSpeaking();
  const myToken = speechToken;
  const cleanText = text.replace(/\$+/g, '').replace(/\\[a-zA-Z]+/g, ' ').replace(/\s+/g, ' ').trim();
  if (!cleanText) {
    onEnd?.();
    return;
  }

  const utterance = new SpeechSynthesisUtterance(cleanText);
  const targetLang = getBcp47(language);
  const langPrefix = targetLang.split('-')[0].toLowerCase();

  utterance.lang = targetLang;
  utterance.rate = speed;
  utterance.pitch = 1.0;

  const voices = window.speechSynthesis.getVoices();
  const exactMatch = voices.find((v) => v.lang.toLowerCase() === targetLang.toLowerCase());
  const prefixMatch = voices.find((v) => v.lang.toLowerCase().startsWith(langPrefix));
  const englishFallback = voices.find((v) => v.lang.toLowerCase().startsWith('en'));

  if (exactMatch) {
    utterance.voice = exactMatch;
  } else if (prefixMatch) {
    utterance.voice = prefixMatch;
  } else if (englishFallback && language === 'English') {
    utterance.voice = englishFallback;
  }

  utterance.onend = () => {
    if (myToken === speechToken) {
      onEnd?.();
    }
  };
  utterance.onerror = () => {
    if (myToken === speechToken) {
      onError?.();
    }
  };

  window.speechSynthesis.speak(utterance);
}

export async function playVoiceGreeting(
  name: string,
  language: LanguageName,
  speed: NarrationSpeed,
  fallbackText: string,
  onEnd?: () => void,
): Promise<{text: string; engine: string; voice: string; usedServerAudio: boolean}> {
  stopSpeaking();

  try {
    const res = await fetch('/api/voice/greeting', {
      method: 'POST',
      headers: {'Content-Type': 'application/json'},
      body: JSON.stringify({name, language, speed}),
    });

    if (res.ok) {
      const data = (await res.json()) as {
        text: string;
        engine: string;
        voice: string;
        audioDataUrl?: string | null;
      };

      if (data.audioDataUrl) {
        const audio = new Audio(data.audioDataUrl);
        audio.playbackRate = speed;
        activeAudio = audio;
        audio.onended = () => {
          activeAudio = null;
          onEnd?.();
        };
        audio.onerror = () => {
          activeAudio = null;
          speakWithWebSpeech(data.text, language, speed, onEnd);
        };
        await audio.play();
        return {text: data.text, engine: data.engine, voice: data.voice, usedServerAudio: true};
      }

      speakWithWebSpeech(data.text, language, speed, onEnd);
      return {text: data.text, engine: data.engine, voice: data.voice, usedServerAudio: false};
    }
  } catch {
    // Offline fallback to browser Web Speech API
  }

  speakWithWebSpeech(fallbackText, language, speed, onEnd);
  return {
    text: fallbackText,
    engine: 'web-speech-fallback',
    voice: getBcp47(language),
    usedServerAudio: false,
  };
}
