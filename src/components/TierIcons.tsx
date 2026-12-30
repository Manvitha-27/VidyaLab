import React from 'react';
import {
  Atom,
  Beaker,
  Compass,
  FlaskConical,
  Globe2,
  Sigma,
} from 'lucide-react';
import type {GradeTier} from '../types/app';
import {getBadgeProgress} from '../lib/gamification';

export const SubjectIcon: React.FC<{
  subject: string;
  tier: GradeTier;
  size?: 'sm' | 'md' | 'lg';
}> = ({subject, tier, size = 'md'}) => {
  const s = subject.toLowerCase();
  const dim = size === 'lg' ? 42 : size === 'sm' ? 22 : 30;

  if (tier === 'tier1') {
    // Chunky, colorful sticker-style SVG icons for Class 1–3
    if (s.includes('math')) {
      return (
        <span
          className="inline-flex items-center justify-center rounded-[18px] bg-amber-100 dark:bg-amber-900/40 p-2 shadow-sm tier1-bounce shrink-0"
          aria-hidden="true"
        >
          <svg width={dim} height={dim} viewBox="0 0 48 48" fill="none">
            <rect x="4" y="4" width="18" height="18" rx="6" fill="#EA580C" />
            <path d="M13 8v10M8 13h10" stroke="#FFF" strokeWidth="3.5" strokeLinecap="round" />
            <rect x="26" y="4" width="18" height="18" rx="6" fill="#0284C7" />
            <path d="M31 13h8" stroke="#FFF" strokeWidth="3.5" strokeLinecap="round" />
            <rect x="4" y="26" width="18" height="18" rx="6" fill="#16A34A" />
            <path d="M9.5 31.5l7 7M16.5 31.5l-7 7" stroke="#FFF" strokeWidth="3.2" strokeLinecap="round" />
            <rect x="26" y="26" width="18" height="18" rx="6" fill="#EAB308" />
            <path d="M30 32.5h10M30 37.5h10" stroke="#FFF" strokeWidth="3.2" strokeLinecap="round" />
          </svg>
        </span>
      );
    }
    if (s.includes('sci') || s.includes('phy') || s.includes('chem')) {
      return (
        <span
          className="inline-flex items-center justify-center rounded-[18px] bg-emerald-100 dark:bg-emerald-900/40 p-2 shadow-sm tier1-bounce shrink-0"
          aria-hidden="true"
        >
          <svg width={dim} height={dim} viewBox="0 0 48 48" fill="none">
            <path d="M24 42V22" stroke="#15803D" strokeWidth="4" strokeLinecap="round" />
            <path d="M24 26c0-9 7-16 17-16 0 10-7 16-17 16z" fill="#22C55E" />
            <path d="M24 30c0-8-6-14-16-14 0 9 6 14 16 14z" fill="#4ADE80" />
            <ellipse cx="24" cy="41" rx="11" ry="4" fill="#A16207" />
          </svg>
        </span>
      );
    }
    return (
      <span
        className="inline-flex items-center justify-center rounded-[18px] bg-sky-100 dark:bg-sky-900/40 p-2 shadow-sm tier1-bounce shrink-0"
        aria-hidden="true"
      >
        <svg width={dim} height={dim} viewBox="0 0 48 48" fill="none">
          <circle cx="24" cy="24" r="19" fill="#0EA5E9" />
          <path d="M12 18c4-2 9 1 10 5s-4 8-8 9-6-11-2-14z" fill="#22C55E" />
          <path d="M29 12c5 1 9 6 8 11s-8 7-10 4 0-16 2-15z" fill="#4ADE80" />
          <path d="M24 30c4 0 8 4 7 9-5 3-11 2-13-1 1-4 3-8 6-8z" fill="#22C55E" />
        </svg>
      </span>
    );
  }

  if (tier === 'tier2') {
    // Vibrant dual-tone badge icons for Class 4–5
    const iconClass = size === 'lg' ? 'h-8 w-8' : size === 'sm' ? 'h-4 w-4' : 'h-6 w-6';
    if (s.includes('math')) {
      return (
        <span className="inline-flex items-center justify-center rounded-[14px] bg-teal-50 dark:bg-teal-900/35 text-teal-700 dark:text-teal-300 p-2 shrink-0 border border-teal-200/80 dark:border-teal-800/60">
          <Compass className={iconClass} strokeWidth={2} />
        </span>
      );
    }
    if (s.includes('sci')) {
      return (
        <span className="inline-flex items-center justify-center rounded-[14px] bg-blue-50 dark:bg-blue-900/35 text-blue-700 dark:text-blue-300 p-2 shrink-0 border border-blue-200/80 dark:border-blue-800/60">
          <Beaker className={iconClass} strokeWidth={2} />
        </span>
      );
    }
    return (
      <span className="inline-flex items-center justify-center rounded-[14px] bg-amber-50 dark:bg-amber-900/35 text-amber-700 dark:text-amber-300 p-2 shrink-0 border border-amber-200/80 dark:border-amber-800/60">
        <Globe2 className={iconClass} strokeWidth={2} />
      </span>
    );
  }

  // Tier 3: Sleek minimal thin-line academic vector icons for Class 6–12
  const iconClass = size === 'lg' ? 'h-7 w-7' : size === 'sm' ? 'h-4 w-4' : 'h-5 w-5';
  if (s.includes('math')) {
    return (
      <span className="inline-flex items-center justify-center rounded-[8px] bg-[var(--surface-subtle)] text-[var(--accent)] p-2 shrink-0 border border-[var(--border)]">
        <Sigma className={iconClass} strokeWidth={1.5} />
      </span>
    );
  }
  if (s.includes('phy')) {
    return (
      <span className="inline-flex items-center justify-center rounded-[8px] bg-[var(--surface-subtle)] text-[var(--accent)] p-2 shrink-0 border border-[var(--border)]">
        <Atom className={iconClass} strokeWidth={1.5} />
      </span>
    );
  }
  return (
    <span className="inline-flex items-center justify-center rounded-[8px] bg-[var(--surface-subtle)] text-[var(--accent-secondary)] p-2 shrink-0 border border-[var(--border)]">
      <FlaskConical className={iconClass} strokeWidth={1.5} />
    </span>
  );
};

export const RewardBadge: React.FC<{
  grade: number;
  points: number;
  streak: number;
  onClick?: () => void;
}> = ({grade, points, streak, onClick}) => {
  const {current} = getBadgeProgress(grade, points);

  return (
    <button
      type="button"
      onClick={onClick}
      title={`${current.name} • ${points.toLocaleString()} pts • ${streak}d streak`}
      className="inline-flex items-center gap-1.5 sm:gap-2 px-3 py-1.5 rounded-full bg-[var(--surface-subtle)] hover:bg-[var(--accent-soft)] border border-[var(--border)] hover:border-[var(--accent)] text-xs sm:text-sm font-semibold tabular-nums whitespace-nowrap shrink-0 text-[var(--ink)] cursor-pointer transition-colors"
    >
      <span aria-hidden="true" className="leading-none">
        {current.icon}
      </span>
      <span className="hidden md:inline">{current.name}</span>
      <span aria-hidden="true" className="hidden md:inline text-[var(--border-strong)]">
        •
      </span>
      <span>{points.toLocaleString()} pts</span>
      <span aria-hidden="true" className="text-[var(--border-strong)]">
        •
      </span>
      <span className="inline-flex items-center gap-0.5 text-orange-600 dark:text-orange-400">
        <span aria-hidden="true">🔥</span>
        <span>{streak}d</span>
      </span>
    </button>
  );
};
