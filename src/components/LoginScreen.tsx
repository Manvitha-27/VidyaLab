import React, {useMemo, useState} from 'react';
import {ArrowRight, Flame} from 'lucide-react';
import {
  ALL_CLASSES,
  ALL_LANGUAGES,
  getTierForGrade,
  getTierImage,
  getTierLabel,
  getSubjectsForGrade,
  type LanguageName,
} from '../types/app';
import {I18N} from '../data/i18n';
import {SearchableCombobox} from './SearchableCombobox';

interface LoginScreenProps {
  onLogin: (payload: {name: string; grade: number; language: LanguageName}) => void;
}

export const LoginScreen: React.FC<LoginScreenProps> = ({onLogin}) => {
  const [name, setName] = useState('');
  const [grade, setGrade] = useState(5);
  const [language, setLanguage] = useState<LanguageName>('English');
  const [error, setError] = useState('');

  const tier = getTierForGrade(grade);
  const t = I18N[language];
  const subjects = getSubjectsForGrade(grade);

  const classOptions = useMemo(
    () =>
      ALL_CLASSES.map((num) => ({
        value: String(num),
        label: `Class ${num}`,
        sublabel: num <= 3 ? 'Primary' : num <= 5 ? 'Explorer' : 'Academic',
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

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const cleaned = name.trim();
    if (!cleaned) {
      setError('Please enter your name to get started.');
      return;
    }
    setError('');
    onLogin({name: cleaned, grade, language});
  };

  return (
    <div
      data-tier={tier}
      className="min-h-screen w-full bg-[var(--canvas)] text-[var(--ink)] flex items-center justify-center p-4 sm:p-8 transition-colors duration-200"
    >
      <div className="w-full max-w-4xl grid grid-cols-1 md:grid-cols-12 overflow-hidden bg-[var(--surface)] border border-[var(--border)] rounded-[var(--radius-card)] shadow-sm">
        {/* Left Visual Preview responding live to selected class tier */}
        <div className="md:col-span-5 relative flex flex-col justify-between bg-[var(--surface-subtle)] border-b md:border-b-0 md:border-r border-[var(--border)] p-6">
          <div>
            <div className="font-display text-xl font-bold tracking-tight text-[var(--ink)]">
              VidyaLab
            </div>
            <p className="mt-1.5 text-sm text-[var(--ink-soft)] leading-relaxed">
              {getTierLabel(tier)} · {subjects.join(', ')}
            </p>
          </div>

          <div className="my-6 overflow-hidden rounded-[calc(var(--radius-card)*0.7)] border border-[var(--border)] bg-[var(--surface)] aspect-[4/3]">
            <img
              src={getTierImage(tier)}
              alt={`Learning studio for ${getTierLabel(tier)}`}
              referrerPolicy="no-referrer"
              className="w-full h-full object-cover transition-transform duration-300"
            />
          </div>

          <div className="flex items-center gap-2 text-xs text-[var(--ink-muted)]">
            <Flame className="h-4 w-4 text-orange-500 shrink-0" />
            <span>{t.dailyBonusNote}</span>
          </div>
        </div>

        {/* Right Clean Login Form */}
        <form onSubmit={handleSubmit} className="md:col-span-7 p-6 sm:p-9 flex flex-col justify-center gap-5">
          <div>
            <h1 className="font-display text-2xl sm:text-3xl font-bold tracking-tight text-[var(--ink)] [text-wrap:balance]">
              {t.loginTitle}
            </h1>
            <p className="mt-1.5 text-sm text-[var(--ink-soft)] leading-relaxed">
              {t.loginSubtitle}
            </p>
          </div>

          <div className="space-y-4">
            <div>
              <label
                htmlFor="student-name"
                className="block text-sm font-medium text-[var(--ink-muted)] mb-1.5"
              >
                {t.nameLabel}
              </label>
              <input
                id="student-name"
                type="text"
                value={name}
                onChange={(e) => {
                  setName(e.target.value);
                  if (error) setError('');
                }}
                placeholder={t.namePlaceholder}
                maxLength={60}
                className="w-full bg-[var(--surface)] border border-[var(--border-strong)] text-[var(--ink)] placeholder:text-[var(--ink-soft)] px-3.5 py-2.5 text-sm font-medium rounded-[var(--radius-input)] focus:outline-none focus:border-[var(--accent)] focus:ring-2 focus:ring-[var(--accent)]/20 transition-colors"
              />
              {error && <p className="mt-1.5 text-xs text-red-600 dark:text-red-400">{error}</p>}
            </div>

            <SearchableCombobox
              id="login-class"
              label={t.classLabel}
              value={String(grade)}
              options={classOptions}
              placeholder="Type a number (e.g. 6)"
              onChange={(val) => setGrade(Number(val) || 5)}
            />

            <SearchableCombobox
              id="login-language"
              label={t.languageLabel}
              value={language}
              options={languageOptions}
              placeholder="Type to filter (e.g. T for Telugu, Tamil)"
              onChange={(val) => setLanguage(val as LanguageName)}
            />
          </div>

          <button
            type="submit"
            className="mt-2 inline-flex items-center justify-center gap-2 w-full bg-[var(--accent)] hover:bg-[var(--accent-hover)] text-[var(--accent-ink)] font-semibold text-sm py-3 px-5 rounded-[var(--radius-btn)] cursor-pointer transition-colors tier1-bounce whitespace-nowrap"
          >
            <span>{t.startBtn}</span>
            <ArrowRight className="h-4 w-4" />
          </button>
        </form>
      </div>
    </div>
  );
};
