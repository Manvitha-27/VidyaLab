import type {
  ChatMessage,
  ChatSession,
  LabData,
  LearningPace,
  StudentProfile,
  TopicProgressEntry,
  VideoLessonData,
} from '../types/app';
import {getDefaultFontSizePx, getTierForGrade} from '../types/app';
import {BUILTIN_OFFLINE_LABS, BUILTIN_OFFLINE_VIDEOS} from '../data/offlineContent';

const PROFILE_KEY = 'vidyalab_profile_v1';
const SESSIONS_KEY = 'vidyalab_sessions_v2';
const LEGACY_MESSAGES_KEY = 'vidyalab_messages_v1';
const LABS_CACHE_KEY = 'vidyalab_labs_cache_v1';
const VIDEOS_CACHE_KEY = 'vidyalab_videos_cache_v1';
const TOPIC_PROGRESS_KEY = 'vidyalab_topic_progress_v1';

export function todayDateString(): string {
  const now = new Date();
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, '0');
  const d = String(now.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

export function yesterdayDateString(): string {
  const now = new Date(Date.now() - 86_400_000);
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, '0');
  const d = String(now.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

export function loadProfile(): {profile: StudentProfile | null; awardedDailyBonus: boolean} {
  try {
    const raw = localStorage.getItem(PROFILE_KEY);
    if (!raw) return {profile: null, awardedDailyBonus: false};
    const parsed = JSON.parse(raw) as Partial<StudentProfile> & {fontSize?: string};
    if (!parsed.name || !parsed.grade || !parsed.language) {
      return {profile: null, awardedDailyBonus: false};
    }

    const grade = Math.min(12, Math.max(1, Number(parsed.grade) || 5));
    const tier = getTierForGrade(grade);
    const defaultPx = getDefaultFontSizePx(tier);
    const migratedPx =
      typeof parsed.fontSizePx === 'number'
        ? Math.min(24, Math.max(12, Math.round(parsed.fontSizePx)))
        : parsed.fontSize === 'small'
          ? 14
          : parsed.fontSize === 'large'
            ? 19
            : defaultPx;

    const migratedSpeed =
      typeof parsed.narrationSpeed === 'number'
        ? Math.min(2.0, Math.max(0.5, Number(parsed.narrationSpeed.toFixed(1))))
        : 1.0;

    const validPace: LearningPace =
      parsed.learningPace === 'foundational' ||
      parsed.learningPace === 'balanced' ||
      parsed.learningPace === 'fast'
        ? parsed.learningPace
        : 'balanced';

    const profile: StudentProfile = {
      name: parsed.name,
      grade,
      language: parsed.language,
      theme: parsed.theme === 'dark' ? 'dark' : 'light',
      fontSizePx: migratedPx,
      narrationSpeed: migratedSpeed,
      points: typeof parsed.points === 'number' ? parsed.points : 10,
      streak: typeof parsed.streak === 'number' ? parsed.streak : 1,
      lastLoginDate: parsed.lastLoginDate || todayDateString(),
      createdAt: parsed.createdAt || new Date().toISOString(),
      learningPace: validPace,
      lowBandwidth: Boolean(parsed.lowBandwidth),
    };

    const today = todayDateString();
    let awardedDailyBonus = false;
    if (profile.lastLoginDate !== today) {
      profile.streak = profile.lastLoginDate === yesterdayDateString() ? profile.streak + 1 : 1;
      profile.points += 10;
      profile.lastLoginDate = today;
      awardedDailyBonus = true;
    }

    localStorage.setItem(PROFILE_KEY, JSON.stringify(profile));
    return {profile, awardedDailyBonus};
  } catch {
    return {profile: null, awardedDailyBonus: false};
  }
}

export function saveProfile(profile: StudentProfile): void {
  localStorage.setItem(PROFILE_KEY, JSON.stringify(profile));
}

export function clearProfile(): void {
  localStorage.removeItem(PROFILE_KEY);
}

export function loadChatSessions(): ChatSession[] {
  try {
    const raw = localStorage.getItem(SESSIONS_KEY);
    if (raw) {
      const parsed = JSON.parse(raw);
      return Array.isArray(parsed) ? (parsed as ChatSession[]) : [];
    }

    // One-time migration from legacy flat messages list
    const legacyRaw = localStorage.getItem(LEGACY_MESSAGES_KEY);
    if (legacyRaw) {
      const legacy = JSON.parse(legacyRaw) as ChatMessage[];
      if (Array.isArray(legacy) && legacy.length > 0) {
        const firstUser = legacy.find((m) => m.role === 'user');
        const migrated: ChatSession[] = [
          {
            id: `chat_${Date.now()}`,
            title: firstUser?.text.slice(0, 42) || 'Previous Doubt',
            date: todayDateString(),
            updatedAt: new Date().toISOString(),
            messages: legacy,
          },
        ];
        localStorage.setItem(SESSIONS_KEY, JSON.stringify(migrated));
        return migrated;
      }
    }
    return [];
  } catch {
    return [];
  }
}

export function saveChatSessions(sessions: ChatSession[]): void {
  try {
    const trimmed = sessions.slice(0, 30).map((s) => ({
      ...s,
      messages: s.messages.slice(-40).map((m) => ({
        ...m,
        isStreaming: false,
        attachment: m.attachment ? {kind: m.attachment.kind, name: m.attachment.name} : undefined,
      })),
    }));
    localStorage.setItem(SESSIONS_KEY, JSON.stringify(trimmed));
  } catch {
    // ignore quota errors
  }
}

export function getCachedLabs(): LabData[] {
  try {
    const raw = localStorage.getItem(LABS_CACHE_KEY);
    const saved: LabData[] = raw ? (JSON.parse(raw) as LabData[]) : [];
    const ids = new Set(saved.map((l) => l.id));
    return [...saved, ...BUILTIN_OFFLINE_LABS.filter((l) => !ids.has(l.id))];
  } catch {
    return [...BUILTIN_OFFLINE_LABS];
  }
}

export function saveCachedLab(lab: LabData): LabData[] {
  const existing = getCachedLabs().filter((l) => !l.isBuiltIn);
  const filtered = existing.filter((l) => l.id !== lab.id);
  const updated = [{...lab, cached: true}, ...filtered].slice(0, 25);
  try {
    localStorage.setItem(LABS_CACHE_KEY, JSON.stringify(updated));
  } catch {
    // ignore quota errors
  }
  return [...updated, ...BUILTIN_OFFLINE_LABS];
}

export function getCachedVideos(): VideoLessonData[] {
  try {
    const raw = localStorage.getItem(VIDEOS_CACHE_KEY);
    const saved: VideoLessonData[] = raw ? (JSON.parse(raw) as VideoLessonData[]) : [];
    const ids = new Set(saved.map((v) => v.id));
    return [...saved, ...BUILTIN_OFFLINE_VIDEOS.filter((v) => !ids.has(v.id))];
  } catch {
    return [...BUILTIN_OFFLINE_VIDEOS];
  }
}

export function saveCachedVideo(video: VideoLessonData): VideoLessonData[] {
  const existing = getCachedVideos().filter((v) => !v.isBuiltIn);
  const filtered = existing.filter((v) => v.id !== video.id);
  const updated = [{...video, cached: true}, ...filtered].slice(0, 25);
  try {
    localStorage.setItem(VIDEOS_CACHE_KEY, JSON.stringify(updated));
  } catch {
    // ignore quota errors
  }
  return [...updated, ...BUILTIN_OFFLINE_VIDEOS];
}

export function loadTopicProgress(): TopicProgressEntry[] {
  try {
    const raw = localStorage.getItem(TOPIC_PROGRESS_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? (parsed as TopicProgressEntry[]) : [];
  } catch {
    return [];
  }
}

export function recordTopicAttempt(
  subject: string,
  topic: string,
  correctDelta: number,
  attemptsDelta: number,
): TopicProgressEntry[] {
  const cleanSubj = (subject || 'General').trim();
  const cleanTopic = (topic || cleanSubj).trim();
  const existing = loadTopicProgress();
  const key = `${cleanSubj.toLowerCase()}::${cleanTopic.toLowerCase()}`;
  const now = new Date().toISOString();

  let found = false;
  const next = existing.map((entry) => {
    if (`${entry.subject.toLowerCase()}::${entry.topic.toLowerCase()}` === key) {
      found = true;
      return {
        ...entry,
        attempts: entry.attempts + attemptsDelta,
        correct: entry.correct + correctDelta,
        lastPracticedAt: now,
      };
    }
    return entry;
  });

  if (!found) {
    next.unshift({
      subject: cleanSubj,
      topic: cleanTopic,
      attempts: attemptsDelta,
      correct: correctDelta,
      lastPracticedAt: now,
    });
  }

  const trimmed = next.slice(0, 60);
  try {
    localStorage.setItem(TOPIC_PROGRESS_KEY, JSON.stringify(trimmed));
  } catch {
    // ignore quota errors
  }
  return trimmed;
}

export function computeRecommendedPace(entries: TopicProgressEntry[]): LearningPace {
  const totals = entries.reduce(
    (acc, e) => ({attempts: acc.attempts + e.attempts, correct: acc.correct + e.correct}),
    {attempts: 0, correct: 0},
  );
  if (totals.attempts < 4) return 'balanced';
  const accuracy = totals.correct / totals.attempts;
  if (accuracy < 0.55) return 'foundational';
  if (accuracy >= 0.85) return 'fast';
  return 'balanced';
}

