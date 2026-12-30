import React, {useCallback, useEffect, useMemo, useRef, useState} from 'react';
import {
  ChevronLeft,
  ChevronRight,
  Pause,
  Play,
  RotateCcw,
  RotateCw,
  Volume2,
  VolumeX,
  X,
} from 'lucide-react';
import type {LanguageName, NarrationSpeed, VideoLessonData, VideoScene} from '../types/app';
import {speakWithWebSpeech, stopSpeaking} from '../lib/speech';
import {KaTeXFormula} from './MathText';

interface VideoLessonPlayerProps {
  lesson: VideoLessonData;
  language: LanguageName;
  speed: NarrationSpeed;
  onClose: () => void;
}

function sanitizeClientSvg(raw: string | undefined): string {
  if (!raw || typeof raw !== 'string') return '';
  const match = raw.match(/<svg[\s\S]*?<\/svg>/i);
  if (!match) return '';
  return match[0]
    .replace(/<script[\s\S]*?<\/script>/gi, '')
    .replace(/<foreignObject[\s\S]*?<\/foreignObject>/gi, '')
    .replace(/<style[\s\S]*?<\/style>/gi, '')
    .replace(/<image[\s\S]*?\/?>/gi, '')
    .replace(/<a[\s\S]*?>/gi, '')
    .replace(/<\/a>/gi, '')
    .replace(/<use[\s\S]*?\/?>/gi, '')
    .replace(/\son[a-z]+\s*=\s*(?:"[^"]*"|'[^']*'|[^\s>]+)/gi, '')
    .replace(/\s(?:href|xlink:href)\s*=\s*(?:"[^"]*"|'[^']*'|[^\s>]+)/gi, '')
    .replace(/javascript:/gi, '');
}

function formatTime(sec: number): string {
  const clamped = Math.max(0, Math.floor(sec));
  const m = Math.floor(clamped / 60);
  const s = clamped % 60;
  return `${m}:${String(s).padStart(2, '0')}`;
}

const SceneVisualSvg: React.FC<{scene: VideoScene; isPlaying: boolean}> = ({scene, isPlaying}) => {
  const safeCustomSvg = sanitizeClientSvg(scene.svgMarkup);
  if (safeCustomSvg) {
    return (
      <div
        className={`w-full max-w-xl mx-auto flex items-center justify-center [&>svg]:w-full [&>svg]:h-auto [&>svg]:max-h-[250px] ${
          isPlaying ? 'animate-fade-up' : ''
        }`}
        dangerouslySetInnerHTML={{__html: safeCustomSvg}}
      />
    );
  }

  const accent = scene.accentColor || '#1d4ed8';
  const labels = scene.visualLabels?.length ? scene.visualLabels : ['Step A', 'Step B'];

  switch (scene.visualType) {
    case 'blocks':
      return (
        <svg viewBox="0 0 560 220" className="w-full max-w-xl h-auto">
          <g className={isPlaying ? 'animate-float-slow' : ''}>
            {[0, 1, 2, 3].map((i) => (
              <rect
                key={i}
                x={100 + i * 92}
                y={58}
                width="78"
                height="78"
                rx="16"
                fill={i < 3 ? accent : '#e2e8f0'}
                fillOpacity={i < 3 ? 0.92 : 0.35}
                stroke={i < 3 ? accent : '#94a3b8'}
                strokeWidth="2.5"
              />
            ))}
            {[0, 1, 2, 3].map((i) => (
              <text
                key={i}
                x={139 + i * 92}
                y={104}
                textAnchor="middle"
                fontSize="18"
                fontWeight="700"
                fontFamily="IBM Plex Mono, monospace"
                fill={i < 3 ? '#ffffff' : '#64748b'}
              >
                1/4
              </text>
            ))}
          </g>
          <text x="280" y="178" textAnchor="middle" fontSize="14" fontWeight="600" fill="currentColor" opacity="0.85">
            {labels.join('  ·  ')}
          </text>
        </svg>
      );

    case 'circuit':
      return (
        <svg viewBox="0 0 560 220" className="w-full max-w-xl h-auto">
          <rect x="85" y="42" width="390" height="120" rx="14" fill="none" stroke="#94a3b8" strokeWidth="3.5" />
          <rect
            x="85"
            y="42"
            width="390"
            height="120"
            rx="14"
            fill="none"
            stroke={accent}
            strokeWidth="3.5"
            strokeDasharray="10 14"
            className={isPlaying ? 'animate-dash-flow' : ''}
          />
          <rect x="64" y="76" width="42" height="52" rx="8" fill={accent} />
          <text x="85" y="107" textAnchor="middle" fontSize="13" fontWeight="700" fill="#ffffff">V</text>
          <rect x="225" y="24" width="110" height="36" rx="8" fill="#0f766e" />
          <text x="280" y="47" textAnchor="middle" fontSize="13" fontWeight="700" fill="#ffffff">Resistor R</text>
          <circle cx="475" cy="102" r="24" fill="#fbbf24" fillOpacity="0.85" stroke="#d97706" strokeWidth="2.5" />
          <text x="280" y="196" textAnchor="middle" fontSize="14" fontWeight="600" fill="currentColor" opacity="0.85">
            {labels.join('  ·  ')}
          </text>
        </svg>
      );

    case 'cycle':
      return (
        <svg viewBox="0 0 560 220" className="w-full max-w-xl h-auto">
          <circle cx="280" cy="106" r="68" fill="none" stroke="#94a3b8" strokeOpacity="0.35" strokeWidth="8" />
          <circle
            cx="280"
            cy="106"
            r="68"
            fill="none"
            stroke={accent}
            strokeWidth="6"
            strokeDasharray="36 24"
            className={isPlaying ? 'animate-dash-flow' : ''}
          />
          {[
            {x: 280, y: 38, idx: 0},
            {x: 348, y: 106, idx: 1},
            {x: 280, y: 174, idx: 2},
            {x: 212, y: 106, idx: 3},
          ].map((pt) => (
            <g key={pt.idx}>
              <circle cx={pt.x} cy={pt.y} r="18" fill={accent} />
              <text x={pt.x} y={pt.y + 5} textAnchor="middle" fontSize="12" fontWeight="700" fill="#fff">
                {pt.idx + 1}
              </text>
            </g>
          ))}
          <text x="280" y="111" textAnchor="middle" fontSize="13" fontWeight="600" fill="currentColor">
            {labels[0] || 'Cycle'}
          </text>
          <text x="280" y="208" textAnchor="middle" fontSize="12" fill="currentColor" opacity="0.75">
            {labels.join(' → ')}
          </text>
        </svg>
      );

    case 'wave':
      return (
        <svg viewBox="0 0 560 220" className="w-full max-w-xl h-auto">
          <line x1="60" y1="108" x2="500" y2="108" stroke="#94a3b8" strokeWidth="1.5" />
          <line x1="120" y1="26" x2="120" y2="180" stroke="#94a3b8" strokeWidth="1.5" />
          <path
            d="M 60 108 Q 130 32, 200 108 T 340 108 T 480 108"
            fill="none"
            stroke={accent}
            strokeWidth="4"
            strokeDasharray="12 10"
            className={isPlaying ? 'animate-dash-flow' : ''}
          />
          <text x="280" y="202" textAnchor="middle" fontSize="14" fontWeight="600" fill="currentColor" opacity="0.85">
            {labels.join('  ·  ')}
          </text>
        </svg>
      );

    case 'molecules':
      return (
        <svg viewBox="0 0 560 220" className="w-full max-w-xl h-auto">
          <g className={isPlaying ? 'animate-float-slow' : ''}>
            <circle cx="170" cy="96" r="24" fill={accent} fillOpacity="0.9" />
            <circle cx="235" cy="70" r="18" fill="#0d9488" fillOpacity="0.9" />
            <circle cx="220" cy="128" r="16" fill="#0284c7" fillOpacity="0.9" />
            <path d="M 278 100 L 328 100" stroke="currentColor" strokeWidth="3" strokeLinecap="round" opacity="0.6" />
            <path d="M 318 90 L 330 100 L 318 110" fill="none" stroke="currentColor" strokeWidth="3" strokeLinecap="round" opacity="0.6" />
            <circle cx="385" cy="98" r="28" fill="#0f766e" fillOpacity="0.92" />
            <circle cx="425" cy="76" r="15" fill="#fbbf24" />
            <circle cx="425" cy="120" r="15" fill="#fbbf24" />
          </g>
          <text x="280" y="192" textAnchor="middle" fontSize="14" fontWeight="600" fill="currentColor" opacity="0.85">
            {labels.join('  ·  ')}
          </text>
        </svg>
      );

    case 'trajectory':
      return (
        <svg viewBox="0 0 560 220" className="w-full max-w-xl h-auto">
          <line x1="70" y1="164" x2="490" y2="164" stroke="#94a3b8" strokeWidth="2.5" />
          <path
            d="M 80 162 Q 280 14, 470 162"
            fill="none"
            stroke={accent}
            strokeWidth="4"
            strokeDasharray="10 10"
            className={isPlaying ? 'animate-dash-flow' : ''}
          />
          <circle cx="280" cy="88" r="14" fill={accent} className={isPlaying ? 'animate-float-slow' : ''} />
          <text x="280" y="198" textAnchor="middle" fontSize="14" fontWeight="600" fill="currentColor" opacity="0.85">
            {labels.join('  ·  ')}
          </text>
        </svg>
      );

    case 'orbit':
      return (
        <svg viewBox="0 0 560 220" className="w-full max-w-xl h-auto">
          <circle cx="280" cy="104" r="18" fill="#ea580c" />
          <ellipse cx="280" cy="104" rx="115" ry="40" fill="none" stroke={accent} strokeWidth="2.5" />
          <ellipse cx="280" cy="104" rx="75" ry="56" fill="none" stroke="#0d9488" strokeWidth="2.5" transform="rotate(-18 280 104)" />
          <circle cx="395" cy="104" r="9" fill="#0284c7" className={isPlaying ? 'animate-float-slow' : ''} />
          <text x="280" y="198" textAnchor="middle" fontSize="14" fontWeight="600" fill="currentColor" opacity="0.85">
            {labels.join('  ·  ')}
          </text>
        </svg>
      );

    default: // balance
      return (
        <svg viewBox="0 0 560 220" className="w-full max-w-xl h-auto">
          <rect x="130" y="56" width="120" height="96" rx="12" fill={accent} fillOpacity="0.9" />
          <rect x="310" y="88" width="120" height="64" rx="12" fill="#0d9488" fillOpacity="0.85" />
          <line x1="90" y1="158" x2="470" y2="158" stroke="#94a3b8" strokeWidth="3" />
          <text x="190" y="110" textAnchor="middle" fontSize="14" fontWeight="700" fill="#fff">
            {labels[0] || 'A'}
          </text>
          <text x="370" y="126" textAnchor="middle" fontSize="14" fontWeight="700" fill="#fff">
            {labels[1] || 'B'}
          </text>
        </svg>
      );
  }
};

function estimateSceneDuration(scene: VideoScene): number {
  const narration = (scene.narration || '').replace(/\$+/g, '').replace(/\\[a-zA-Z]+/g, ' ').trim();
  const words = narration ? narration.split(/\s+/).length : 0;
  if (words > 0) {
    // Natural speaking pace (~2.4 words/sec) with a minimal pause, no forced 10s wait
    return Math.max(2.5, Math.ceil((words / 2.4 + 0.4) * 2) / 2);
  }
  return Math.max(3, Number(scene.durationSeconds) || 5);
}

export const VideoLessonPlayer: React.FC<VideoLessonPlayerProps> = ({
  lesson,
  language,
  speed,
  onClose,
}) => {
  const scenes = lesson.scenes;

  // Compute natural start/end timestamps per scene based on actual narration length
  const {sceneOffsets, totalDurationSec} = useMemo(() => {
    const offsets: Array<{start: number; end: number; duration: number}> = [];
    let cursor = 0;
    for (const sc of scenes) {
      const dur = estimateSceneDuration(sc);
      offsets.push({start: cursor, end: cursor + dur, duration: dur});
      cursor += dur;
    }
    return {sceneOffsets: offsets, totalDurationSec: Math.max(3, cursor)};
  }, [scenes]);

  const [currentTimeSec, setCurrentTimeSec] = useState(0);
  const [isPlaying, setIsPlaying] = useState(true);
  const [isMuted, setIsMuted] = useState(false);
  const [overlayFlash, setOverlayFlash] = useState<{
    id: number;
    kind: 'play' | 'pause' | 'back10' | 'fwd10';
  } | null>(null);

  const flashTimerRef = useRef<number | null>(null);
  const advanceTimerRef = useRef<number | null>(null);
  const narrationSceneRef = useRef<number | null>(null);
  const isNarratingRef = useRef(false);
  const speechFailedRef = useRef(false);
  const isPlayingRef = useRef(isPlaying);
  const currentTimeRef = useRef(currentTimeSec);
  const sceneIdxRef = useRef(0);
  isPlayingRef.current = isPlaying;
  currentTimeRef.current = currentTimeSec;

  const sceneIdx = useMemo(() => {
    for (let i = 0; i < sceneOffsets.length; i++) {
      if (currentTimeSec < sceneOffsets[i].end) return i;
    }
    return Math.max(0, scenes.length - 1);
  }, [currentTimeSec, sceneOffsets, scenes.length]);
  sceneIdxRef.current = sceneIdx;

  const activeScene = scenes[sceneIdx] || scenes[0];

  const clearAdvanceTimer = useCallback(() => {
    if (advanceTimerRef.current) {
      window.clearTimeout(advanceTimerRef.current);
      advanceTimerRef.current = null;
    }
  }, []);

  const triggerFlash = useCallback((kind: 'play' | 'pause' | 'back10' | 'fwd10') => {
    if (flashTimerRef.current) window.clearTimeout(flashTimerRef.current);
    setOverlayFlash({id: Date.now(), kind});
    flashTimerRef.current = window.setTimeout(() => {
      setOverlayFlash(null);
    }, 650);
  }, []);

  const advanceFromScene = useCallback(
    (fromIdx: number) => {
      clearAdvanceTimer();
      isNarratingRef.current = false;
      speechFailedRef.current = false;
      if (!isPlayingRef.current) return;
      if (fromIdx < scenes.length - 1) {
        const nextStart = sceneOffsets[fromIdx + 1]?.start ?? totalDurationSec;
        narrationSceneRef.current = null;
        setCurrentTimeSec(nextStart);
      } else {
        setIsPlaying(false);
        setCurrentTimeSec(totalDurationSec);
      }
    },
    [clearAdvanceTimer, scenes.length, sceneOffsets, totalDurationSec],
  );

  const togglePlayPause = useCallback(() => {
    clearAdvanceTimer();
    isNarratingRef.current = false;
    setIsPlaying((prev) => {
      const next = !prev;
      if (next && currentTimeRef.current >= totalDurationSec - 0.1) {
        setCurrentTimeSec(0);
        narrationSceneRef.current = null;
        speechFailedRef.current = false;
      }
      triggerFlash(next ? 'play' : 'pause');
      return next;
    });
  }, [clearAdvanceTimer, totalDurationSec, triggerFlash]);

  const seekTo = useCallback(
    (targetSec: number, flashKind?: 'back10' | 'fwd10') => {
      clearAdvanceTimer();
      isNarratingRef.current = false;
      speechFailedRef.current = false;
      const clamped = Math.max(0, Math.min(totalDurationSec, targetSec));
      stopSpeaking();
      narrationSceneRef.current = null;
      setCurrentTimeSec(clamped);
      if (flashKind) triggerFlash(flashKind);
    },
    [clearAdvanceTimer, totalDurationSec, triggerFlash],
  );

  const skipBy = useCallback(
    (deltaSec: number) => {
      seekTo(currentTimeRef.current + deltaSec, deltaSec < 0 ? 'back10' : 'fwd10');
    },
    [seekTo],
  );

  // Smooth playback clock:
  // - While voice narration is actively speaking, never cut off early or wait past speech end.
  // - When muted (or if Web Speech is unavailable), advance cleanly at the natural estimated pace.
  useEffect(() => {
    if (!isPlaying) return;
    const tickMs = 150;
    const id = window.setInterval(() => {
      setCurrentTimeSec((prev) => {
        const idx = sceneIdxRef.current;
        const offset = sceneOffsets[idx];
        const next = prev + (tickMs / 1000) * speed;

        if (!isMuted && isNarratingRef.current && !speechFailedRef.current && offset) {
          // Hold slightly before the end of this scene so the voice finishes without cutting off
          const holdCap = Math.max(offset.start, offset.end - 0.08);
          return Math.min(next, holdCap);
        }

        if (next >= totalDurationSec) {
          setIsPlaying(false);
          stopSpeaking();
          return totalDurationSec;
        }
        return next;
      });
    }, tickMs);
    return () => window.clearInterval(id);
  }, [isPlaying, isMuted, speed, sceneOffsets, totalDurationSec]);

  // Speak scene narration and immediately move to the next slide once finished
  useEffect(() => {
    if (!isPlaying || isMuted || !activeScene) {
      clearAdvanceTimer();
      isNarratingRef.current = false;
      stopSpeaking();
      return;
    }
    if (narrationSceneRef.current === sceneIdx) return;
    narrationSceneRef.current = sceneIdx;
    isNarratingRef.current = true;
    speechFailedRef.current = false;
    clearAdvanceTimer();

    const currentIdx = sceneIdx;
    const estDur = sceneOffsets[currentIdx]?.duration ?? 5;
    // Safety net only if a browser speech engine stalls without firing onend
    const stallFallbackMs = Math.max(12000, Math.round(((estDur * 2.2) / Math.max(0.5, speed)) * 1000));
    const stallTimer = window.setTimeout(() => {
      if (isPlayingRef.current && narrationSceneRef.current === currentIdx && isNarratingRef.current) {
        advanceFromScene(currentIdx);
      }
    }, stallFallbackMs);

    stopSpeaking();
    speakWithWebSpeech(
      activeScene.narration,
      language,
      speed,
      () => {
        window.clearTimeout(stallTimer);
        if (!isPlayingRef.current || narrationSceneRef.current !== currentIdx) return;
        // Move immediately to the next slide with just a tiny natural breath
        advanceTimerRef.current = window.setTimeout(() => {
          advanceFromScene(currentIdx);
        }, 200);
      },
      () => {
        window.clearTimeout(stallTimer);
        isNarratingRef.current = false;
        speechFailedRef.current = true;
      },
    );

    return () => {
      window.clearTimeout(stallTimer);
      clearAdvanceTimer();
      isNarratingRef.current = false;
      stopSpeaking();
    };
  }, [sceneIdx, isPlaying, isMuted, activeScene, language, speed, sceneOffsets, clearAdvanceTimer, advanceFromScene]);

  // Reset narration ref when pausing so resuming replays the current scene's narration
  useEffect(() => {
    if (!isPlaying) {
      clearAdvanceTimer();
      isNarratingRef.current = false;
      narrationSceneRef.current = null;
      stopSpeaking();
    }
  }, [isPlaying, clearAdvanceTimer]);

  // YouTube-style laptop keyboard shortcuts: ArrowLeft (-10s), ArrowRight (+10s), Space/K (Play/Pause), Escape (Close)
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      const tag = target?.tagName?.toLowerCase();
      if (tag === 'input' || tag === 'textarea' || tag === 'select' || target?.isContentEditable) {
        return;
      }

      if (e.key === 'ArrowLeft') {
        e.preventDefault();
        skipBy(-10);
      } else if (e.key === 'ArrowRight') {
        e.preventDefault();
        skipBy(10);
      } else if (e.key === ' ' || e.key.toLowerCase() === 'k') {
        e.preventDefault();
        togglePlayPause();
      } else if (e.key === 'Escape') {
        e.preventDefault();
        stopSpeaking();
        onClose();
      }
    };

    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [skipBy, togglePlayPause, onClose]);

  useEffect(() => {
    return () => {
      if (flashTimerRef.current) window.clearTimeout(flashTimerRef.current);
      stopSpeaking();
    };
  }, []);

  if (!activeScene) return null;

  const progressPct = Math.min(100, Math.max(0, (currentTimeSec / totalDurationSec) * 100));

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/65 backdrop-blur-[3px] p-3 sm:p-6"
      role="dialog"
      aria-modal="true"
      aria-label={lesson.title}
      onClick={() => {
        stopSpeaking();
        onClose();
      }}
    >
      <div
        className="w-full max-w-4xl overflow-hidden bg-[var(--surface)] border border-[var(--border)] rounded-[var(--radius-card)] shadow-2xl animate-fade-up"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Top Video Header */}
        <div className="flex items-center justify-between gap-4 px-5 py-4 border-b border-[var(--border)]">
          <div className="min-w-0">
            <div className="text-xs text-[var(--ink-soft)] truncate">
              {lesson.subject} · Class {lesson.grade} · {lesson.language} · Scene {sceneIdx + 1} of {scenes.length}
            </div>
            <h2 className="font-display text-lg sm:text-xl font-bold text-[var(--ink)] truncate">
              {lesson.title}
            </h2>
          </div>
          <button
            type="button"
            onClick={() => {
              stopSpeaking();
              onClose();
            }}
            aria-label="Close video lesson"
            className="p-2 rounded-[var(--radius-btn)] text-[var(--ink-soft)] hover:text-[var(--ink)] hover:bg-[var(--surface-subtle)] cursor-pointer transition-colors shrink-0"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        {/* Click-to-Play/Pause Visual Stage (YouTube-style) */}
        <div
          onClick={togglePlayPause}
          role="button"
          tabIndex={0}
          aria-label={isPlaying ? 'Pause video lesson' : 'Play video lesson'}
          onKeyDown={(e) => {
            if (e.key === 'Enter') {
              e.preventDefault();
              togglePlayPause();
            }
          }}
          className="bg-slate-950 text-slate-100 p-6 sm:p-8 flex flex-col items-center justify-between min-h-[340px] sm:min-h-[390px] relative cursor-pointer select-none focus:outline-none"
        >
          <div className="w-full flex items-center justify-between text-xs text-slate-400">
            <span className="font-medium text-slate-200">{activeScene.title}</span>
            <span className="font-mono tabular-nums">{speed.toFixed(speed === 1.25 ? 2 : 1)}x</span>
          </div>

          <div className="w-full flex flex-col items-center justify-center my-4 gap-4 pointer-events-none">
            <SceneVisualSvg scene={activeScene} isPlaying={isPlaying} />
            {activeScene.formulaLatex && (
              <div className="px-5 py-2.5 rounded-lg bg-slate-900/90 border border-slate-700/80 text-white max-w-full overflow-x-auto">
                <KaTeXFormula latex={activeScene.formulaLatex} display />
              </div>
            )}
          </div>

          {/* Captions bar */}
          <div className="w-full max-w-2xl text-center pointer-events-none">
            <p className="text-sm sm:text-base font-medium text-slate-100 leading-relaxed">
              {activeScene.caption}
            </p>
            <p className="text-xs text-slate-400 mt-1.5 leading-relaxed">
              {activeScene.narration}
            </p>
          </div>

          {/* Center Paused Indicator or Brief YouTube-style Action Flash */}
          {overlayFlash ? (
            <div
              key={overlayFlash.id}
              className="pointer-events-none absolute inset-0 flex items-center justify-center"
            >
              <div className="h-20 w-20 rounded-full bg-black/65 backdrop-blur-sm border border-white/20 flex flex-col items-center justify-center text-white shadow-xl animate-fade-up">
                {overlayFlash.kind === 'play' && <Play className="h-8 w-8 fill-white ml-0.5" />}
                {overlayFlash.kind === 'pause' && <Pause className="h-8 w-8 fill-white" />}
                {overlayFlash.kind === 'back10' && (
                  <>
                    <RotateCcw className="h-6 w-6" />
                    <span className="text-xs font-mono font-bold mt-0.5">-10s</span>
                  </>
                )}
                {overlayFlash.kind === 'fwd10' && (
                  <>
                    <RotateCw className="h-6 w-6" />
                    <span className="text-xs font-mono font-bold mt-0.5">+10s</span>
                  </>
                )}
              </div>
            </div>
          ) : (
            !isPlaying && (
              <div className="pointer-events-none absolute inset-0 flex items-center justify-center bg-black/20">
                <div className="h-16 w-16 rounded-full bg-black/65 border border-white/25 flex items-center justify-center text-white shadow-lg">
                  <Play className="h-7 w-7 fill-white ml-0.5" />
                </div>
              </div>
            )
          )}
        </div>

        {/* Clickable YouTube-style Timeline Scrubber */}
        <div
          role="slider"
          aria-label="Video progress"
          aria-valuemin={0}
          aria-valuemax={Math.round(totalDurationSec)}
          aria-valuenow={Math.round(currentTimeSec)}
          tabIndex={0}
          onClick={(e) => {
            const rect = e.currentTarget.getBoundingClientRect();
            const pct = Math.min(1, Math.max(0, (e.clientX - rect.left) / rect.width));
            seekTo(pct * totalDurationSec);
          }}
          className="h-2.5 w-full bg-[var(--surface-subtle)] cursor-pointer relative group"
        >
          <div
            className="h-full bg-[var(--accent)] transition-all duration-150"
            style={{width: `${progressPct}%`}}
          />
        </div>

        {/* Video Controls */}
        <div className="px-5 py-3.5 flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-1.5 sm:gap-2">
            <button
              type="button"
              disabled={sceneIdx === 0}
              onClick={() => seekTo(sceneOffsets[Math.max(0, sceneIdx - 1)]?.start ?? 0)}
              aria-label="Previous scene"
              title="Previous scene"
              className="p-2 rounded-[var(--radius-btn)] bg-[var(--surface-subtle)] text-[var(--ink)] disabled:opacity-40 cursor-pointer transition-opacity"
            >
              <ChevronLeft className="h-4 w-4" />
            </button>

            <button
              type="button"
              onClick={() => skipBy(-10)}
              aria-label="Back 10 seconds"
              title="Back 10 seconds (Left Arrow)"
              className="inline-flex items-center gap-1 px-2.5 py-2 rounded-[var(--radius-btn)] bg-[var(--surface-subtle)] hover:bg-[var(--border)] text-[var(--ink)] text-xs font-mono font-semibold cursor-pointer transition-colors"
            >
              <RotateCcw className="h-3.5 w-3.5" />
              <span>10s</span>
            </button>

            <button
              type="button"
              onClick={togglePlayPause}
              className="inline-flex items-center gap-2 px-4 py-2 rounded-[var(--radius-btn)] bg-[var(--accent)] hover:bg-[var(--accent-hover)] text-[var(--accent-ink)] text-sm font-semibold cursor-pointer transition-colors"
            >
              {isPlaying ? <Pause className="h-4 w-4" /> : <Play className="h-4 w-4" />}
              <span>{isPlaying ? 'Pause' : 'Play'}</span>
            </button>

            <button
              type="button"
              onClick={() => skipBy(10)}
              aria-label="Forward 10 seconds"
              title="Forward 10 seconds (Right Arrow)"
              className="inline-flex items-center gap-1 px-2.5 py-2 rounded-[var(--radius-btn)] bg-[var(--surface-subtle)] hover:bg-[var(--border)] text-[var(--ink)] text-xs font-mono font-semibold cursor-pointer transition-colors"
            >
              <span>10s</span>
              <RotateCw className="h-3.5 w-3.5" />
            </button>

            <button
              type="button"
              disabled={sceneIdx >= scenes.length - 1}
              onClick={() => seekTo(sceneOffsets[Math.min(scenes.length - 1, sceneIdx + 1)]?.start ?? 0)}
              aria-label="Next scene"
              title="Next scene"
              className="p-2 rounded-[var(--radius-btn)] bg-[var(--surface-subtle)] text-[var(--ink)] disabled:opacity-40 cursor-pointer transition-opacity"
            >
              <ChevronRight className="h-4 w-4" />
            </button>

            <span className="ml-1 font-mono text-xs text-[var(--ink-soft)] tabular-nums whitespace-nowrap">
              {formatTime(currentTimeSec)} / {formatTime(totalDurationSec)}
            </span>
          </div>

          {/* Scene Dots Scrubber */}
          <div className="flex items-center gap-1.5">
            {scenes.map((sc, idx) => (
              <button
                key={idx}
                type="button"
                onClick={() => seekTo(sceneOffsets[idx]?.start ?? 0)}
                className={`px-2.5 py-1 text-xs font-mono tabular-nums rounded-[var(--radius-btn)] cursor-pointer transition-colors ${
                  idx === sceneIdx
                    ? 'bg-[var(--accent-soft)] text-[var(--accent)] font-semibold'
                    : 'text-[var(--ink-soft)] hover:bg-[var(--surface-subtle)]'
                }`}
              >
                {sc.sceneNumber || idx + 1}
              </button>
            ))}
          </div>

          <button
            type="button"
            onClick={() => setIsMuted((m) => !m)}
            aria-label={isMuted ? 'Unmute narration' : 'Mute narration'}
            className="inline-flex items-center gap-1.5 px-3 py-2 rounded-[var(--radius-btn)] text-sm text-[var(--ink-muted)] hover:bg-[var(--surface-subtle)] cursor-pointer transition-colors"
          >
            {isMuted ? <VolumeX className="h-4 w-4" /> : <Volume2 className="h-4 w-4" />}
            <span>{isMuted ? 'Muted' : 'Voice On'}</span>
          </button>
        </div>
      </div>
    </div>
  );
};
