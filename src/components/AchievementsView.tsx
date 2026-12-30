import React, {useEffect, useState} from 'react';
import {ArrowRight, Flame, Loader2, Lock, LogOut, Target, Trophy, Users} from 'lucide-react';
import type {User} from 'firebase/auth';
import {getSubjectsForGrade, getTierForGrade, type StudentProfile, type TopicProgressEntry} from '../types/app';
import {getBadgeProgress} from '../lib/gamification';
import {computeRecommendedPace} from '../lib/storage';
import {
  subscribeClassLeaderboard,
  type LeaderboardEntry,
} from '../lib/firebase';

interface AchievementsViewProps {
  profile: StudentProfile;
  topicProgress?: TopicProgressEntry[];
  authUser: User | null;
  authReady: boolean;
  syncing: boolean;
  syncError: string;
  onConnectGoogle: () => Promise<void>;
  onDisconnectGoogle: () => Promise<void>;
  onAskTopic?: (prompt: string) => void;
}

export const AchievementsView: React.FC<AchievementsViewProps> = ({
  profile,
  topicProgress = [],
  authUser,
  authReady,
  syncing,
  syncError,
  onConnectGoogle,
  onDisconnectGoogle,
  onAskTopic,
}) => {
  const tier = getTierForGrade(profile.grade);
  const progress = getBadgeProgress(profile.grade, profile.points);
  const subjects = getSubjectsForGrade(profile.grade);
  const recommendedPace = computeRecommendedPace(topicProgress);

  const [entries, setEntries] = useState<LeaderboardEntry[]>([]);
  const [boardLoading, setBoardLoading] = useState(false);
  const [boardError, setBoardError] = useState('');

  const uid = authUser?.uid;
  const emailVerified = Boolean(authUser?.emailVerified);

  useEffect(() => {
    if (!authReady || !uid || !emailVerified || syncing) {
      return;
    }

    setBoardLoading(true);
    setBoardError('');

    const unsubscribe = subscribeClassLeaderboard(
      profile.grade,
      (list) => {
        setEntries(list);
        setBoardLoading(false);
      },
      (err) => {
        const msg = err instanceof Error ? err.message : 'Unable to load class leaderboard.';
        if (msg.includes('Quota exceeded')) {
          setBoardError('Daily database quota reached. Leaderboard will refresh tomorrow.');
        } else {
          setBoardError('Could not load the leaderboard right now. Please try again.');
        }
        setBoardLoading(false);
      },
    );

    return () => unsubscribe();
  }, [authReady, uid, emailVerified, profile.grade, syncing]);

  return (
    <div className="max-w-3xl mx-auto w-full px-4 sm:px-6 py-8 space-y-6 animate-fade-up">
      {/* Header Summary */}
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="font-display text-2xl sm:text-3xl font-bold text-[var(--ink)]">
            Achievements
          </h1>
          <p className="text-sm text-[var(--ink-soft)] mt-1">
            Class {profile.grade} · Earn +10 pts daily on login and +10 pts per correct Quick Quiz answer
          </p>
        </div>

        <div className="flex items-center gap-3 px-4 py-2 rounded-full bg-[var(--surface)] border border-[var(--border)] text-sm font-semibold tabular-nums text-[var(--ink)]">
          <span aria-hidden="true" className="text-base leading-none">
            {progress.current.icon}
          </span>
          <span>{progress.current.name}</span>
          <span aria-hidden="true" className="text-[var(--border-strong)]">
            •
          </span>
          <span>{profile.points.toLocaleString()} pts</span>
          <span aria-hidden="true" className="text-[var(--border-strong)]">
            •
          </span>
          <span className="inline-flex items-center gap-1 text-orange-600 dark:text-orange-400">
            <Flame className="h-4 w-4 fill-orange-500 text-orange-500" />
            {profile.streak}d
          </span>
        </div>
      </div>

      {/* Section A: Class-Tier Milestone Badges & Rounded Pill Progress Bar */}
      <section className="p-5 sm:p-6 bg-[var(--surface)] border border-[var(--border)] rounded-[var(--radius-card)] space-y-6">
        <div className="flex items-center justify-between gap-3">
          <div className="flex items-center gap-2">
            <Trophy className="h-4 w-4 text-[var(--accent)]" />
            <h2 className="font-display text-base font-bold text-[var(--ink)]">
              Milestone Badges
            </h2>
          </div>
          <span className="text-xs font-medium text-[var(--ink-soft)] tabular-nums">
            {progress.currentIndex + 1} / {progress.badges.length} unlocked
          </span>
        </div>

        <div className="grid grid-cols-2 sm:grid-cols-5 gap-3">
          {progress.badges.map((badge, idx) => {
            const unlocked = idx <= progress.currentIndex;
            const isCurrent = idx === progress.currentIndex;
            return (
              <div
                key={badge.name}
                className={`relative flex flex-col items-center text-center p-3.5 rounded-[var(--radius-btn)] border transition-all ${
                  isCurrent
                    ? 'bg-[var(--accent-soft)] border-[var(--accent)] shadow-sm'
                    : unlocked
                      ? 'bg-[var(--surface-subtle)] border-[var(--border-strong)]'
                      : 'bg-[var(--surface-subtle)]/50 border-[var(--border)] opacity-60'
                }`}
              >
                {!unlocked && (
                  <Lock
                    className="h-3.5 w-3.5 text-[var(--ink-soft)] absolute top-2 right-2"
                    aria-label="Locked"
                  />
                )}
                <div
                  className={`text-3xl leading-none mb-2 ${unlocked ? '' : 'grayscale opacity-70'}`}
                  aria-hidden="true"
                >
                  {badge.icon}
                </div>
                <div className="text-xs font-bold text-[var(--ink)] leading-tight">
                  {badge.name}
                </div>
                <div className="text-[11px] font-mono text-[var(--ink-soft)] mt-1 tabular-nums">
                  {badge.rangeLabel} pts
                </div>
              </div>
            );
          })}
        </div>

        {/* Rounded Pill Progress Bar */}
        <div className="space-y-2.5 pt-1">
          <div
            role="progressbar"
            aria-valuenow={progress.progressPct}
            aria-valuemin={0}
            aria-valuemax={100}
            aria-label="Progress toward next milestone badge"
            className="w-full h-4 bg-[var(--surface-subtle)] border border-[var(--border)] overflow-hidden"
            style={{borderRadius: '9999px'}}
          >
            <div
              className="h-full bg-[var(--accent)] transition-all duration-500 ease-out"
              style={{
                width: `${progress.progressPct}%`,
                borderRadius: '9999px',
                minWidth: progress.progressPct > 0 ? '14px' : '0px',
              }}
            />
          </div>

          <div className="flex flex-wrap items-center justify-between gap-2 text-xs sm:text-sm">
            <span className="font-semibold text-[var(--ink)]">
              {progress.remainingLabel}
            </span>
            <span className="font-mono text-xs text-[var(--ink-soft)] tabular-nums">
              {progress.next
                ? `${profile.points.toLocaleString()} / ${progress.next.minPoints.toLocaleString()} pts`
                : `${profile.points.toLocaleString()} pts`}
            </span>
          </div>
        </div>
      </section>

      {/* Section B: Real-Time Class-Only Leaderboard */}
      <section className="p-5 sm:p-6 bg-[var(--surface)] border border-[var(--border)] rounded-[var(--radius-card)] space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2">
            <Users className="h-4 w-4 text-[var(--accent)]" />
            <h2 className="font-display text-base font-bold text-[var(--ink)]">
              Class {profile.grade} Leaderboard
            </h2>
          </div>

          {authUser && (
            <button
              type="button"
              onClick={() => void onDisconnectGoogle()}
              className="inline-flex items-center gap-1.5 text-xs font-medium text-[var(--ink-soft)] hover:text-[var(--ink)] cursor-pointer transition-colors"
            >
              <LogOut className="h-3.5 w-3.5" />
              <span>Disconnect</span>
            </button>
          )}
        </div>

        {syncError && (
          <div className="p-3 text-xs text-red-700 dark:text-red-300 bg-red-50 dark:bg-red-950/35 border border-red-200 dark:border-red-900/50 rounded-[var(--radius-btn)]">
            {syncError}
          </div>
        )}

        {!authReady ? (
          <div className="py-8 flex items-center justify-center gap-2 text-sm text-[var(--ink-soft)]">
            <Loader2 className="h-4 w-4 animate-spin text-[var(--accent)]" />
            <span>Checking sync status...</span>
          </div>
        ) : !authUser ? (
          <div className="p-6 text-center bg-[var(--surface-subtle)] border border-[var(--border)] rounded-[var(--radius-btn)] space-y-3">
            <p className="text-sm text-[var(--ink-muted)] max-w-md mx-auto leading-relaxed">
              Connect with Google to join the live Class {profile.grade} leaderboard and sync your points across devices.
            </p>
            <button
              type="button"
              disabled={syncing}
              onClick={() => void onConnectGoogle()}
              className="inline-flex items-center gap-2 px-5 py-2.5 bg-[var(--accent)] hover:bg-[var(--accent-hover)] text-[var(--accent-ink)] text-sm font-semibold rounded-[var(--radius-btn)] cursor-pointer transition-colors disabled:opacity-60"
            >
              {syncing && <Loader2 className="h-4 w-4 animate-spin" />}
              <span>Connect with Google</span>
            </button>
          </div>
        ) : !emailVerified ? (
          <div className="p-5 text-center text-sm text-[var(--ink-muted)] bg-[var(--surface-subtle)] border border-[var(--border)] rounded-[var(--radius-btn)]">
            Please sign in with a verified Google account to appear on the Class {profile.grade} leaderboard.
          </div>
        ) : boardLoading || syncing ? (
          <div className="py-8 flex items-center justify-center gap-2 text-sm text-[var(--ink-soft)]">
            <Loader2 className="h-4 w-4 animate-spin text-[var(--accent)]" />
            <span>Loading Class {profile.grade} rankings...</span>
          </div>
        ) : boardError ? (
          <div className="p-4 text-sm text-red-700 dark:text-red-300 bg-red-50 dark:bg-red-950/35 border border-red-200 dark:border-red-900/50 rounded-[var(--radius-btn)]">
            {boardError}
          </div>
        ) : (
          <div className="space-y-3">
            {entries.length > 0 && (
              <div className="space-y-2">
                {entries.map((entry, idx) => {
                  const rank = idx + 1;
                  const isMe = entry.uid === uid;
                  const entryBadge = getBadgeProgress(entry.grade, entry.points).current;
                  return (
                    <div
                      key={entry.uid}
                      className={`flex items-center justify-between gap-3 px-4 py-3 rounded-[var(--radius-btn)] border transition-colors ${
                        isMe
                          ? 'bg-[var(--accent-soft)] border-[var(--accent)]'
                          : 'bg-[var(--surface-subtle)] border-[var(--border)]'
                      }`}
                    >
                      <div className="flex items-center gap-3 min-w-0">
                        <span
                          className={`w-7 text-center font-mono text-xs font-bold tabular-nums shrink-0 ${
                            rank === 1
                              ? 'text-amber-600 dark:text-amber-400'
                              : rank === 2
                                ? 'text-slate-500 dark:text-slate-300'
                                : rank === 3
                                  ? 'text-orange-700 dark:text-orange-400'
                                  : 'text-[var(--ink-soft)]'
                          }`}
                        >
                          #{rank}
                        </span>
                        <span className="text-lg leading-none shrink-0" aria-hidden="true">
                          {entryBadge.icon}
                        </span>
                        <div className="min-w-0">
                          <div className="text-sm font-semibold text-[var(--ink)] truncate">
                            {entry.name}
                            {isMe && (
                              <span className="ml-2 text-[11px] font-medium text-[var(--accent)]">
                                (You)
                              </span>
                            )}
                          </div>
                          <div className="text-xs text-[var(--ink-soft)] truncate">
                            {entryBadge.name}
                          </div>
                        </div>
                      </div>

                      <div className="flex items-center gap-3 shrink-0 tabular-nums text-xs sm:text-sm font-semibold">
                        <span className="text-[var(--ink)]">
                          {entry.points.toLocaleString()} pts
                        </span>
                        <span
                          className={`inline-flex items-center gap-1 ${
                            tier === 'tier3'
                              ? 'text-amber-600 dark:text-amber-400 font-mono text-xs'
                              : 'text-orange-600 dark:text-orange-400'
                          }`}
                        >
                          <Flame className="h-3.5 w-3.5" />
                          {entry.streak}d
                        </span>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}

            {entries.length <= 1 && (
              <p className="text-center text-xs sm:text-sm text-[var(--ink-soft)] py-3 px-4 bg-[var(--surface-subtle)]/60 border border-dashed border-[var(--border-strong)] rounded-[var(--radius-btn)]">
                You are the first in your class—invite classmates from Class {profile.grade} to join the leaderboard!
              </p>
            )}
          </div>
        )}
      </section>

      {/* Section C: Adaptive Learning Progress & Next Topics */}
      <section className="p-5 sm:p-6 bg-[var(--surface)] border border-[var(--border)] rounded-[var(--radius-card)] space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <Target className="h-4 w-4 text-[var(--accent)]" />
            <h2 className="font-display text-base font-bold text-[var(--ink)]">
              Learning Progress &amp; Next Topics
            </h2>
          </div>
          <span className="text-xs font-medium text-[var(--ink-soft)] capitalize">
            Recommended pace: <strong className="text-[var(--ink)]">{recommendedPace}</strong>
          </span>
        </div>

        {topicProgress.length === 0 ? (
          <div className="p-4 text-sm text-[var(--ink-soft)] bg-[var(--surface-subtle)] border border-[var(--border)] rounded-[var(--radius-btn)]">
            Complete a Quick Quiz to track your topic accuracy and unlock personalized next-topic recommendations.
          </div>
        ) : (
          <div className="space-y-2.5">
            {topicProgress.slice(0, 6).map((item) => {
              const pct = item.attempts > 0 ? Math.round((item.correct / item.attempts) * 100) : 0;
              const statusLabel =
                pct >= 80 ? 'Mastered' : pct >= 50 ? 'Improving' : 'Needs Practice';
              const statusTone =
                pct >= 80
                  ? 'text-emerald-600 dark:text-emerald-400'
                  : pct >= 50
                    ? 'text-amber-600 dark:text-amber-400'
                    : 'text-rose-600 dark:text-rose-400';
              return (
                <div
                  key={`${item.subject}-${item.topic}`}
                  className="p-3 bg-[var(--surface-subtle)] border border-[var(--border)] rounded-[var(--radius-btn)] space-y-1.5"
                >
                  <div className="flex items-center justify-between gap-2 text-xs">
                    <span className="font-semibold text-[var(--ink)] truncate">
                      {item.subject} · {item.topic}
                    </span>
                    <span className={`font-semibold tabular-nums shrink-0 ${statusTone}`}>
                      {pct}% · {statusLabel}
                    </span>
                  </div>
                  <div className="w-full h-2 bg-[var(--surface)] rounded-full overflow-hidden">
                    <div
                      className={`h-full rounded-full transition-all ${
                        pct >= 80 ? 'bg-emerald-500' : pct >= 50 ? 'bg-amber-500' : 'bg-rose-500'
                      }`}
                      style={{width: `${pct}%`}}
                    />
                  </div>
                </div>
              );
            })}
          </div>
        )}

        {onAskTopic && (
          <div className="pt-2 border-t border-[var(--border)] space-y-2">
            <div className="text-xs font-semibold text-[var(--ink-muted)]">
              Suggested Next Topics to Practice
            </div>
            <div className="flex flex-wrap gap-2">
              {subjects.map((subj) => {
                const weakest = topicProgress
                  .filter((p) => p.subject.toLowerCase() === subj.toLowerCase())
                  .sort((a, b) => a.correct / Math.max(1, a.attempts) - b.correct / Math.max(1, b.attempts))[0];
                const promptText = weakest
                  ? `Give me a quick guided revision and practice problem on ${weakest.topic} in ${subj} for Class ${profile.grade}.`
                  : `Teach me one foundational ${subj} topic for Class ${profile.grade} with a real-life example.`;
                const label = weakest ? `Revise ${weakest.topic}` : `Explore ${subj}`;
                return (
                  <button
                    key={subj}
                    type="button"
                    onClick={() => onAskTopic(promptText)}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold rounded-[var(--radius-btn)] bg-[var(--accent-soft)] text-[var(--accent)] border border-[var(--accent)]/25 hover:bg-[var(--accent)] hover:text-[var(--accent-ink)] cursor-pointer transition-colors"
                  >
                    <span className="truncate max-w-[180px]">{label}</span>
                    <ArrowRight className="h-3 w-3 shrink-0" />
                  </button>
                );
              })}
            </div>
          </div>
        )}
      </section>
    </div>
  );
};
