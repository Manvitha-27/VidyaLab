import React, {useEffect, useMemo, useRef, useState} from 'react';
import {ChevronDown, ChevronUp, Gauge, LogOut, Moon, Sun, Wifi, X} from 'lucide-react';
import {
  ALL_CLASSES,
  ALL_LANGUAGES,
  getTierForGrade,
  getTierLabel,
  type LanguageName,
  type LearningPace,
  type StudentProfile,
  type ThemeMode,
} from '../types/app';
import {I18N} from '../data/i18n';
import {SearchableCombobox} from './SearchableCombobox';
import {PWAInstallButton} from './PWAControls';

interface SettingsModalProps {
  isOpen: boolean;
  profile: StudentProfile;
  cachedLessonCount: number;
  cachedLabCount: number;
  cachedGreetingCount: number;
  onClose: () => void;
  onUpdate: (patch: Partial<StudentProfile>) => void;
  onLogout: () => void;
}

const FONT_SIZE_PRESETS = [12, 14, 16, 18, 20, 22, 24];

export const SettingsModal: React.FC<SettingsModalProps> = ({
  isOpen,
  profile,
  cachedLessonCount,
  cachedLabCount,
  cachedGreetingCount,
  onClose,
  onUpdate,
  onLogout,
}) => {
  const t = I18N[profile.language];
  const currentTier = getTierForGrade(profile.grade);

  const [fontInput, setFontInput] = useState(String(profile.fontSizePx));
  const [fontMenuOpen, setFontMenuOpen] = useState(false);
  const [speedInput, setSpeedInput] = useState(profile.narrationSpeed.toFixed(1));
  const fontRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    setFontInput(String(profile.fontSizePx));
  }, [profile.fontSizePx]);

  useEffect(() => {
    setSpeedInput(profile.narrationSpeed.toFixed(1));
  }, [profile.narrationSpeed]);

  useEffect(() => {
    const onOutside = (e: MouseEvent) => {
      if (fontRef.current && !fontRef.current.contains(e.target as Node)) {
        setFontMenuOpen(false);
      }
    };
    document.addEventListener('mousedown', onOutside);
    return () => document.removeEventListener('mousedown', onOutside);
  }, []);

  const classOptions = useMemo(
    () =>
      ALL_CLASSES.map((num) => ({
        value: String(num),
        label: `Class ${num}`,
        sublabel: num <= 3 ? 'Classes 1–3' : num <= 5 ? 'Classes 4–5' : 'Classes 6–12',
        keywords: `${num} grade standard class ${num}`,
      })),
    [],
  );

  const languageOptions = useMemo(
    () =>
      ALL_LANGUAGES.map((lang) => ({
        value: lang.name,
        label: lang.name,
        sublabel: lang.nativeName !== lang.name ? lang.nativeName : undefined,
        keywords: `${lang.name} ${lang.nativeName}`,
      })),
    [],
  );

  if (!isOpen) return null;

  const commitFontPx = (raw: string) => {
    const num = Number.parseInt(raw, 10);
    if (Number.isFinite(num)) {
      const clamped = Math.min(24, Math.max(12, num));
      setFontInput(String(clamped));
      onUpdate({fontSizePx: clamped});
    } else {
      setFontInput(String(profile.fontSizePx));
    }
  };

  const commitSpeed = (rawVal: number) => {
    const clamped = Math.min(2.0, Math.max(0.5, Number(rawVal.toFixed(1))));
    setSpeedInput(clamped.toFixed(1));
    onUpdate({narrationSpeed: clamped});
  };

  return (
    <div
      className="fixed inset-0 z-50 flex justify-end bg-black/40 backdrop-blur-[2px]"
      onClick={onClose}
      role="dialog"
      aria-modal="true"
      aria-label={t.settings}
    >
      <div
        className="w-full max-w-md h-full bg-[var(--surface)] border-l border-[var(--border)] flex flex-col justify-between overflow-y-auto p-6 animate-fade-up"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="space-y-6">
          <div className="flex items-center justify-between pb-4 border-b border-[var(--border)]">
            <div>
              <h2 className="font-display text-xl font-bold text-[var(--ink)]">{t.settings}</h2>
              <p className="text-xs text-[var(--ink-soft)] mt-0.5">
                {getTierLabel(currentTier)} · {profile.language}
              </p>
            </div>
            <button
              type="button"
              onClick={onClose}
              aria-label={t.close}
              className="p-2 rounded-[var(--radius-btn)] text-[var(--ink-soft)] hover:text-[var(--ink)] hover:bg-[var(--surface-subtle)] transition-colors cursor-pointer"
            >
              <X className="h-5 w-5" />
            </button>
          </div>

          {/* Student Name */}
          <div>
            <label htmlFor="settings-name" className="block text-sm font-medium text-[var(--ink-muted)] mb-1.5">
              {t.nameLabel}
            </label>
            <input
              id="settings-name"
              type="text"
              value={profile.name}
              maxLength={60}
              onChange={(e) => onUpdate({name: e.target.value})}
              onBlur={(e) => {
                if (!e.target.value.trim()) onUpdate({name: 'Student'});
              }}
              className="w-full bg-[var(--surface)] border border-[var(--border-strong)] text-[var(--ink)] px-3.5 py-2.5 text-sm font-medium rounded-[var(--radius-input)] focus:outline-none focus:border-[var(--accent)] focus:ring-2 focus:ring-[var(--accent)]/20"
            />
          </div>

          <SearchableCombobox
            id="settings-class"
            label={t.classLabel}
            value={String(profile.grade)}
            options={classOptions}
            placeholder="Type a number (1–12)"
            onChange={(val) => onUpdate({grade: Number(val) || profile.grade})}
          />

          <SearchableCombobox
            id="settings-language"
            label={t.languageLabel}
            value={profile.language}
            options={languageOptions}
            placeholder="Type language name"
            onChange={(val) => onUpdate({language: val as LanguageName})}
          />

          {/* Theme Mode Toggle */}
          <div>
            <span className="block text-sm font-medium text-[var(--ink-muted)] mb-2">
              {t.themeLabel}
            </span>
            <div className="grid grid-cols-2 gap-1.5 p-1 bg-[var(--surface-subtle)] rounded-[var(--radius-btn)]">
              {(['light', 'dark'] as ThemeMode[]).map((mode) => {
                const active = profile.theme === mode;
                return (
                  <button
                    key={mode}
                    type="button"
                    onClick={() => onUpdate({theme: mode})}
                    className={`flex items-center justify-center gap-2 py-2 px-3 text-sm font-medium rounded-[calc(var(--radius-btn)*0.75)] transition-colors cursor-pointer whitespace-nowrap ${
                      active
                        ? 'bg-[var(--surface)] text-[var(--ink)] shadow-sm'
                        : 'text-[var(--ink-soft)] hover:text-[var(--ink)]'
                    }`}
                  >
                    {mode === 'light' ? <Sun className="h-4 w-4" /> : <Moon className="h-4 w-4" />}
                    <span>{mode === 'light' ? t.lightMode : t.darkMode}</span>
                  </button>
                );
              })}
            </div>
          </div>

          {/* Font Size: Typeable Input + Dropdown Arrow (12px to 24px) */}
          <div ref={fontRef} className="relative">
            <label htmlFor="settings-font-px" className="block text-sm font-medium text-[var(--ink-muted)] mb-1.5">
              {t.fontSizeLabel} (12px–24px)
            </label>
            <div className="relative">
              <input
                id="settings-font-px"
                type="number"
                min={12}
                max={24}
                step={1}
                value={fontInput}
                onChange={(e) => {
                  const val = e.target.value;
                  setFontInput(val);
                  const n = Number.parseInt(val, 10);
                  if (Number.isFinite(n) && n >= 12 && n <= 24) {
                    onUpdate({fontSizePx: n});
                  }
                }}
                onBlur={(e) => commitFontPx(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter') commitFontPx(fontInput);
                }}
                className="w-full bg-[var(--surface)] border border-[var(--border-strong)] text-[var(--ink)] font-mono tabular-nums pl-3.5 pr-16 py-2.5 text-sm font-medium rounded-[var(--radius-input)] focus:outline-none focus:border-[var(--accent)] focus:ring-2 focus:ring-[var(--accent)]/20 [appearance:textfield] [&::-webkit-outer-spin-button]:appearance-none [&::-webkit-inner-spin-button]:appearance-none"
              />
              <span className="pointer-events-none absolute right-10 top-1/2 -translate-y-1/2 text-xs text-[var(--ink-soft)] font-mono">
                px
              </span>
              <button
                type="button"
                aria-label="Toggle font size list"
                onClick={() => setFontMenuOpen((o) => !o)}
                className="absolute right-1.5 top-1/2 -translate-y-1/2 p-1.5 text-[var(--ink-soft)] hover:text-[var(--ink)] cursor-pointer"
              >
                <ChevronDown className={`h-4 w-4 transition-transform ${fontMenuOpen ? 'rotate-180' : ''}`} />
              </button>
            </div>

            {fontMenuOpen && (
              <ul className="absolute z-40 mt-1.5 w-full bg-[var(--surface-elevated)] border border-[var(--border-strong)] rounded-[var(--radius-input)] shadow-lg py-1 max-h-48 overflow-y-auto">
                {FONT_SIZE_PRESETS.map((px) => (
                  <li key={px}>
                    <button
                      type="button"
                      onClick={() => {
                        commitFontPx(String(px));
                        setFontMenuOpen(false);
                      }}
                      className={`w-full text-left px-3.5 py-2 text-sm font-mono tabular-nums cursor-pointer transition-colors ${
                        profile.fontSizePx === px
                          ? 'bg-[var(--accent-soft)] text-[var(--accent)] font-semibold'
                          : 'text-[var(--ink-muted)] hover:bg-[var(--surface-subtle)]'
                      }`}
                    >
                      {px}px
                    </button>
                  </li>
                ))}
              </ul>
            )}
          </div>

          {/* Voice Speed: Typeable Input (0.5 to 2.0) with Up (▲) and Down (▼) Stepper Arrows (0.1x step) */}
          <div>
            <label htmlFor="settings-voice-speed" className="block text-sm font-medium text-[var(--ink-muted)] mb-1.5">
              {t.voiceSpeedLabel} (0.5x–2.0x)
            </label>
            <div className="flex items-stretch gap-2">
              <div className="relative flex-1">
                <input
                  id="settings-voice-speed"
                  type="number"
                  min={0.5}
                  max={2.0}
                  step={0.1}
                  value={speedInput}
                  onChange={(e) => {
                    const val = e.target.value;
                    setSpeedInput(val);
                    const n = Number.parseFloat(val);
                    if (Number.isFinite(n) && n >= 0.5 && n <= 2.0) {
                      onUpdate({narrationSpeed: Number(n.toFixed(1))});
                    }
                  }}
                  onBlur={() => {
                    const n = Number.parseFloat(speedInput);
                    commitSpeed(Number.isFinite(n) ? n : profile.narrationSpeed);
                  }}
                  className="w-full bg-[var(--surface)] border border-[var(--border-strong)] text-[var(--ink)] font-mono tabular-nums pl-3.5 pr-9 py-2.5 text-sm font-medium rounded-[var(--radius-input)] focus:outline-none focus:border-[var(--accent)] focus:ring-2 focus:ring-[var(--accent)]/20 [appearance:textfield] [&::-webkit-outer-spin-button]:appearance-none [&::-webkit-inner-spin-button]:appearance-none"
                />
                <span className="pointer-events-none absolute right-3 top-1/2 -translate-y-1/2 text-xs text-[var(--ink-soft)] font-mono">
                  x
                </span>
              </div>

              <div className="flex flex-col border border-[var(--border-strong)] rounded-[var(--radius-input)] overflow-hidden bg-[var(--surface)]">
                <button
                  type="button"
                  aria-label="Increase voice speed by 0.1x"
                  onClick={() => commitSpeed(profile.narrationSpeed + 0.1)}
                  className="px-3 py-1 hover:bg-[var(--surface-subtle)] text-[var(--ink)] border-b border-[var(--border)] cursor-pointer transition-colors"
                >
                  <ChevronUp className="h-3.5 w-3.5" />
                </button>
                <button
                  type="button"
                  aria-label="Decrease voice speed by 0.1x"
                  onClick={() => commitSpeed(profile.narrationSpeed - 0.1)}
                  className="px-3 py-1 hover:bg-[var(--surface-subtle)] text-[var(--ink)] cursor-pointer transition-colors"
                >
                  <ChevronDown className="h-3.5 w-3.5" />
                </button>
              </div>
            </div>
          </div>

          {/* Learning Pace (Adaptive Tutoring Speed) */}
          <div>
            <span className="inline-flex items-center gap-1.5 text-sm font-medium text-[var(--ink-muted)] mb-2">
              <Gauge className="h-4 w-4 text-[var(--accent)]" />
              <span>Learning Pace</span>
            </span>
            <div className="grid grid-cols-3 gap-1.5 p-1 bg-[var(--surface-subtle)] rounded-[var(--radius-btn)]">
              {(
                [
                  {id: 'foundational', label: 'Gentle'},
                  {id: 'balanced', label: 'Balanced'},
                  {id: 'fast', label: 'Fast Track'},
                ] as Array<{id: LearningPace; label: string}>
              ).map((pace) => {
                const active = (profile.learningPace || 'balanced') === pace.id;
                return (
                  <button
                    key={pace.id}
                    type="button"
                    onClick={() => onUpdate({learningPace: pace.id})}
                    className={`py-2 px-2 text-xs font-semibold rounded-[calc(var(--radius-btn)*0.75)] transition-colors cursor-pointer whitespace-nowrap ${
                      active
                        ? 'bg-[var(--surface)] text-[var(--ink)] shadow-sm'
                        : 'text-[var(--ink-soft)] hover:text-[var(--ink)]'
                    }`}
                  >
                    {pace.label}
                  </button>
                );
              })}
            </div>
            <p className="text-[11px] text-[var(--ink-soft)] mt-1.5 leading-snug">
              Adapts explanation depth, steps, and hints automatically to your speed.
            </p>
          </div>

          {/* Low-Bandwidth / Data-Saver Toggle */}
          <div className="flex items-center justify-between gap-3 p-3.5 rounded-[var(--radius-btn)] bg-[var(--surface-subtle)] border border-[var(--border)]">
            <div className="min-w-0">
              <div className="inline-flex items-center gap-1.5 text-sm font-medium text-[var(--ink)]">
                <Wifi className="h-4 w-4 text-[var(--accent)] shrink-0" />
                <span>Low-Bandwidth Mode</span>
              </div>
              <p className="text-[11px] text-[var(--ink-soft)] mt-0.5 leading-snug">
                Compresses images, skips heavy audio downloads, and keeps answers concise.
              </p>
            </div>
            <button
              type="button"
              role="switch"
              aria-checked={Boolean(profile.lowBandwidth)}
              aria-label="Toggle Low-Bandwidth Mode"
              onClick={() => onUpdate({lowBandwidth: !profile.lowBandwidth})}
              className={`w-10 h-6 rounded-full p-0.5 transition-colors flex items-center shrink-0 cursor-pointer ${
                profile.lowBandwidth ? 'bg-[var(--accent)] justify-end' : 'bg-[var(--border-strong)] justify-start'
              }`}
            >
              <span className="h-5 w-5 rounded-full bg-white shadow-sm block" />
            </button>
          </div>

          <div className="pt-4 border-t border-[var(--border)] flex flex-col gap-3 text-sm text-[var(--ink-muted)]">
            <div className="flex flex-col gap-1">
              <span className="font-medium text-[var(--ink)]">{t.cacheStatusLabel}</span>
              <span className="text-xs text-[var(--ink-soft)] tabular-nums">
                {cachedLessonCount} video lessons · {cachedLabCount} interactive labs · {cachedGreetingCount} greetings cached
              </span>
            </div>
            <PWAInstallButton />
          </div>
        </div>

        <div className="pt-6 mt-6 border-t border-[var(--border)]">
          <button
            type="button"
            onClick={onLogout}
            className="w-full inline-flex items-center justify-center gap-2 py-2.5 px-4 text-sm font-medium text-red-600 dark:text-red-400 bg-red-50 dark:bg-red-950/35 hover:bg-red-100 dark:hover:bg-red-950/60 border border-red-200 dark:border-red-900/50 rounded-[var(--radius-btn)] transition-colors cursor-pointer whitespace-nowrap"
          >
            <LogOut className="h-4 w-4" />
            <span>{t.logoutBtn}</span>
          </button>
        </div>
      </div>
    </div>
  );
};
