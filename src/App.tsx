import React, {useCallback, useEffect, useMemo, useRef, useState} from 'react';
import {
  ArrowUp,
  AudioLines,
  Award,
  Camera,
  FileText,
  FlaskConical,
  FolderOpen,
  Image as ImageIcon,
  Lightbulb,
  Loader2,
  MessageSquarePlus,
  Mic,
  PanelLeft,
  Play,
  Plus,
  ScanText,
  Settings,
  SlidersHorizontal,
  Square,
  Trophy,
  Volume2,
  X,
} from 'lucide-react';
import {onAuthStateChanged, type User} from 'firebase/auth';
import {
  getDefaultFontSizePx,
  getSubjectsForGrade,
  getTierForGrade,
  getTierLabel,
  type AppView,
  type AttachmentPayload,
  type ChatMessage,
  type ChatSession,
  type LabData,
  type LanguageName,
  type StudentProfile,
  type TopicProgressEntry,
  type VideoLessonData,
} from './types/app';
import {I18N} from './data/i18n';
import {
  clearProfile,
  getCachedLabs,
  getCachedVideos,
  loadChatSessions,
  loadProfile,
  loadTopicProgress,
  recordTopicAttempt,
  saveCachedLab,
  saveCachedVideo,
  saveChatSessions,
  saveProfile,
  todayDateString,
} from './lib/storage';
import {
  auth,
  signInWithGoogle,
  signOutGoogle,
  syncStudentToLeaderboard,
} from './lib/firebase';
import {playVoiceGreeting, speakWithWebSpeech, stopSpeaking} from './lib/speech';
import {ALL_LANGUAGES} from './types/app';
import {LoginScreen} from './components/LoginScreen';
import {SettingsModal} from './components/SettingsModal';
import {RewardBadge, SubjectIcon} from './components/TierIcons';
import {KaTeXFormula, MathText} from './components/MathText';
import {InteractiveLabView} from './components/InteractiveLabView';
import {InteractiveLabsHub} from './components/InteractiveLabsHub';
import {VideoLessonPlayer} from './components/VideoLessonPlayer';
import {QuickQuizPanel} from './components/QuickQuizPanel';
import {AchievementsView} from './components/AchievementsView';
import {CameraModal} from './components/CameraModal';
import {OfflineIndicator} from './components/PWAControls';

interface SpeechRecResultItem {
  0: {transcript: string};
}
interface SpeechRecEvent {
  results: ArrayLike<SpeechRecResultItem>;
}
interface SpeechRecInstance {
  continuous: boolean;
  interimResults: boolean;
  lang: string;
  onresult: ((ev: SpeechRecEvent) => void) | null;
  onerror: (() => void) | null;
  onend: (() => void) | null;
  start: () => void;
  stop: () => void;
}

const QUICK_STARTERS: Record<'tier1' | 'tier2' | 'tier3', Record<string, string>> = {
  tier1: {
    Maths: 'What is 2 + 2?',
    Science: 'Why do green plants need sunlight to grow?',
    Social: 'What are the helpers in our neighborhood?',
  },
  tier2: {
    Maths: 'Explain equivalent fractions like 1/2 and 2/4 with an example.',
    Science: 'How does photosynthesis work in leaves?',
    Social: 'How does a compass show north, south, east, and west?',
  },
  tier3: {
    Maths: 'How do I find the vertex and roots of y = x² - 2x - 3?',
    Physics: "Explain Ohm's Law and compare series vs parallel resistors.",
    Chemistry: 'How does raising temperature increase chemical reaction rate?',
  },
};

function createId(prefix: string): string {
  return `${prefix}_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`;
}

export default function App() {
  const [profile, setProfile] = useState<StudentProfile | null>(null);
  const [booted, setBooted] = useState(false);

  const [view, setView] = useState<AppView>('chat');
  const [sidebarOpen, setSidebarOpen] = useState(true);
  const [mobileDrawerOpen, setMobileDrawerOpen] = useState(false);
  const [settingsOpen, setSettingsOpen] = useState(false);

  const [sessions, setSessions] = useState<ChatSession[]>([]);
  const [activeSessionId, setActiveSessionId] = useState<string | null>(null);

  const [inputText, setInputText] = useState('');
  const [attachment, setAttachment] = useState<AttachmentPayload | null>(null);
  const [uploadMenuOpen, setUploadMenuOpen] = useState(false);
  const [cameraOpen, setCameraOpen] = useState(false);
  const [isSending, setIsSending] = useState(false);
  const [isExtractingOcr, setIsExtractingOcr] = useState(false);
  const [topicProgress, setTopicProgress] = useState<TopicProgressEntry[]>(() => loadTopicProgress());

  const [voiceMode, setVoiceMode] = useState<'off' | 'greeting' | 'listening' | 'speaking'>('off');
  const [voiceBanner, setVoiceBanner] = useState<string | null>(null);
  const [hasGreetedInSession, setHasGreetedInSession] = useState(false);
  const [readingMessageId, setReadingMessageId] = useState<string | null>(null);

  const [toast, setToast] = useState<string | null>(null);

  const [cachedLabs, setCachedLabs] = useState<LabData[]>([]);
  const [cachedVideos, setCachedVideos] = useState<VideoLessonData[]>([]);
  const [serverGreetingsCount, setServerGreetingsCount] = useState(0);

  const [activeLab, setActiveLab] = useState<LabData | null>(null);
  const [loadingLabId, setLoadingLabId] = useState<string | null>(null);

  const [activeVideo, setActiveVideo] = useState<VideoLessonData | null>(null);
  const [loadingVideoId, setLoadingVideoId] = useState<string | null>(null);

  const [authUser, setAuthUser] = useState<User | null>(null);
  const [authReady, setAuthReady] = useState(false);
  const [syncingBoard, setSyncingBoard] = useState(false);
  const [syncError, setSyncError] = useState('');
  const lastSyncedKeyRef = useRef('');

  const textareaRef = useRef<HTMLTextAreaElement | null>(null);
  const imageInputRef = useRef<HTMLInputElement | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const uploadMenuRef = useRef<HTMLDivElement | null>(null);
  const messagesEndRef = useRef<HTMLDivElement | null>(null);
  const recognitionRef = useRef<SpeechRecInstance | null>(null);
  const silenceTimerRef = useRef<number | null>(null);
  const spokenTextRef = useRef<string>('');
  const voiceActiveRef = useRef(false);

  const showToast = (msg: string) => {
    setToast(msg);
    window.setTimeout(() => {
      setToast((curr) => (curr === msg ? null : curr));
    }, 3400);
  };

  useEffect(() => {
    const {profile: loaded, awardedDailyBonus} = loadProfile();
    const loadedSessions = loadChatSessions();
    setProfile(loaded);
    setSessions(loadedSessions);
    setCachedLabs(getCachedLabs());
    setCachedVideos(getCachedVideos());
    if (window.innerWidth < 1024) {
      setSidebarOpen(false);
    }
    setBooted(true);
    if (loaded && awardedDailyBonus) {
      showToast('+10 daily login bonus added to your streak!');
    }
  }, []);

  const refreshCacheStats = async () => {
    try {
      const res = await fetch('/api/cache/stats');
      if (res.ok) {
        const data = (await res.json()) as {greetingsCount?: number};
        setServerGreetingsCount(data.greetingsCount || 0);
      }
    } catch {
      // ignore offline error
    }
  };

  useEffect(() => {
    if (profile) void refreshCacheStats();
  }, [profile]);

  useEffect(() => {
    const unsubscribe = onAuthStateChanged(auth, (user) => {
      setAuthUser(user);
      setAuthReady(true);
      if (!user) {
        lastSyncedKeyRef.current = '';
      }
    });
    return () => unsubscribe();
  }, []);

  useEffect(() => {
    if (!authReady || !authUser || !authUser.emailVerified || !profile) return;
    const syncKey = `${authUser.uid}|${profile.name}|${profile.grade}|${profile.points}|${profile.streak}|${profile.lastLoginDate}`;
    if (lastSyncedKeyRef.current === syncKey) return;
    lastSyncedKeyRef.current = syncKey;

    let cancelled = false;
    setSyncingBoard(true);
    setSyncError('');

    void syncStudentToLeaderboard(profile, authUser)
      .then((merged) => {
        if (cancelled) return;
        if (merged.points > profile.points || merged.streak > profile.streak) {
          const nextKey = `${authUser.uid}|${profile.name}|${profile.grade}|${merged.points}|${merged.streak}|${profile.lastLoginDate}`;
          lastSyncedKeyRef.current = nextKey;
          setProfile((prev) => {
            if (!prev) return prev;
            const updated: StudentProfile = {
              ...prev,
              points: Math.max(prev.points, merged.points),
              streak: Math.max(prev.streak, merged.streak),
            };
            saveProfile(updated);
            return updated;
          });
        }
      })
      .catch(() => {
        if (cancelled) return;
        lastSyncedKeyRef.current = '';
        setSyncError('Could not sync your leaderboard profile right now.');
      })
      .finally(() => {
        if (!cancelled) setSyncingBoard(false);
      });

    return () => {
      cancelled = true;
    };
  }, [
    authReady,
    authUser,
    profile?.name,
    profile?.grade,
    profile?.points,
    profile?.streak,
    profile?.lastLoginDate,
  ]);

  const handleConnectGoogle = async () => {
    setSyncError('');
    setSyncingBoard(true);
    try {
      const user = await signInWithGoogle();
      setAuthUser(user);
      if (profile && user.emailVerified) {
        const merged = await syncStudentToLeaderboard(profile, user);
        lastSyncedKeyRef.current = `${user.uid}|${profile.name}|${profile.grade}|${merged.points}|${merged.streak}|${profile.lastLoginDate}`;
        if (merged.points > profile.points || merged.streak > profile.streak) {
          setProfile((prev) => {
            if (!prev) return prev;
            const updated: StudentProfile = {
              ...prev,
              points: Math.max(prev.points, merged.points),
              streak: Math.max(prev.streak, merged.streak),
            };
            saveProfile(updated);
            return updated;
          });
        }
      }
      showToast('Connected to live class leaderboard!');
    } catch (err) {
      const msg = err instanceof Error ? err.message : '';
      if (!msg.includes('popup-closed-by-user')) {
        setSyncError('Could not sign in with Google. Please try again.');
      }
    } finally {
      setSyncingBoard(false);
    }
  };

  const handleDisconnectGoogle = async () => {
    try {
      await signOutGoogle();
      lastSyncedKeyRef.current = '';
      setSyncError('');
      showToast('Disconnected from leaderboard sync.');
    } catch {
      setSyncError('Could not disconnect right now.');
    }
  };

  const tier = profile ? getTierForGrade(profile.grade) : 'tier2';

  useEffect(() => {
    const root = document.documentElement;
    root.dataset.tier = tier;
    root.style.setProperty('--font-px', `${profile?.fontSizePx ?? 16}px`);
    if (profile?.theme === 'dark') {
      root.classList.add('dark');
    } else {
      root.classList.remove('dark');
    }
    if (profile?.lowBandwidth) {
      root.classList.add('low-bandwidth');
    } else {
      root.classList.remove('low-bandwidth');
    }
  }, [profile?.theme, profile?.fontSizePx, profile?.lowBandwidth, tier]);

  useEffect(() => {
    if (booted) saveChatSessions(sessions);
  }, [sessions, booted]);

  useEffect(() => {
    const handler = (e: MouseEvent) => {
      if (uploadMenuRef.current && !uploadMenuRef.current.contains(e.target as Node)) {
        setUploadMenuOpen(false);
      }
    };
    document.addEventListener('mousedown', handler);
    return () => document.removeEventListener('mousedown', handler);
  }, []);

  useEffect(() => {
    const el = textareaRef.current;
    if (!el) return;
    el.style.height = '36px';
    if (inputText.length > 0) {
      el.style.height = `${Math.min(Math.max(36, el.scrollHeight), 140)}px`;
    }
    el.style.overflowY = el.scrollHeight > 140 ? 'auto' : 'hidden';
  }, [inputText, profile?.fontSizePx]);

  const activeSession = useMemo(
    () => sessions.find((s) => s.id === activeSessionId) || null,
    [sessions, activeSessionId],
  );
  const messages = activeSession?.messages || [];

  useEffect(() => {
    if (view === 'chat' && messages.length > 0) {
      messagesEndRef.current?.scrollIntoView({behavior: 'smooth', block: 'end'});
    }
  }, [messages.length, view]);

  const t = profile ? I18N[profile.language] : I18N.English;
  const subjects = useMemo(
    () => (profile ? getSubjectsForGrade(profile.grade) : ['Maths', 'Science', 'Social']),
    [profile],
  );

  const handleLogin = ({
    name,
    grade,
    language,
  }: {
    name: string;
    grade: number;
    language: LanguageName;
  }) => {
    const loginTier = getTierForGrade(grade);
    const newProfile: StudentProfile = {
      name,
      grade,
      language,
      theme: 'light',
      fontSizePx: getDefaultFontSizePx(loginTier),
      narrationSpeed: 1.0,
      points: 10,
      streak: 1,
      lastLoginDate: todayDateString(),
      createdAt: new Date().toISOString(),
      learningPace: 'balanced',
      lowBandwidth: false,
    };
    saveProfile(newProfile);
    setProfile(newProfile);
    setHasGreetedInSession(false);
    setView('chat');
    showToast(`Welcome ${name}! +10 daily login bonus awarded.`);
  };

  const handleUpdateProfile = (patch: Partial<StudentProfile>) => {
    setProfile((prev) => {
      if (!prev) return prev;
      const prevTier = getTierForGrade(prev.grade);
      const next: StudentProfile = {...prev, ...patch};
      const nextTier = getTierForGrade(next.grade);
      saveProfile(next);

      if (patch.grade !== undefined && prevTier !== nextTier) {
        showToast(`Switched to ${getTierLabel(nextTier)} workspace`);
      }
      return next;
    });
  };

  const handleAwardPoints = (delta: number, label: string) => {
    setProfile((prev) => {
      if (!prev) return prev;
      const next = {...prev, points: prev.points + delta};
      saveProfile(next);
      return next;
    });
    showToast(label);
  };

  const stopVoiceAssistant = useCallback(() => {
    voiceActiveRef.current = false;
    if (silenceTimerRef.current) {
      window.clearTimeout(silenceTimerRef.current);
      silenceTimerRef.current = null;
    }
    if (recognitionRef.current) {
      try {
        recognitionRef.current.onend = null;
        recognitionRef.current.stop();
      } catch {
        // ignore stop errors
      }
      recognitionRef.current = null;
    }
    stopSpeaking();
    setVoiceMode('off');
  }, []);

  useEffect(() => {
    return () => {
      if (silenceTimerRef.current) window.clearTimeout(silenceTimerRef.current);
      if (recognitionRef.current) {
        try {
          recognitionRef.current.stop();
        } catch {
          // ignore
        }
      }
    };
  }, []);

  const handleLogout = () => {
    stopVoiceAssistant();
    clearProfile();
    setProfile(null);
    setActiveSessionId(null);
    setAttachment(null);
    setInputText('');
    setVoiceBanner(null);
    setHasGreetedInSession(false);
    setSettingsOpen(false);
    setView('chat');
  };

  const handleRecordQuizAttempt = (subject: string, topic: string, isCorrect: boolean) => {
    const updated = recordTopicAttempt(subject, topic, isCorrect ? 1 : 0, 1);
    setTopicProgress(updated);
  };

  const compressImageForLowBandwidth = (dataUrl: string): Promise<string> =>
    new Promise((resolve) => {
      const img = new Image();
      img.onload = () => {
        const maxSide = 960;
        const scale = Math.min(1, maxSide / Math.max(img.width, img.height));
        const canvas = document.createElement('canvas');
        canvas.width = Math.max(1, Math.round(img.width * scale));
        canvas.height = Math.max(1, Math.round(img.height * scale));
        const ctx = canvas.getContext('2d');
        if (!ctx) {
          resolve(dataUrl);
          return;
        }
        ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
        resolve(canvas.toDataURL('image/jpeg', 0.68));
      };
      img.onerror = () => resolve(dataUrl);
      img.src = dataUrl;
    });

  const readFileAsAttachment = (file: File, kind: 'image' | 'file') => {
    if (file.size > 6 * 1024 * 1024) {
      showToast('Please choose a file smaller than 6 MB.');
      return;
    }
    const reader = new FileReader();
    reader.onload = async () => {
      let result = typeof reader.result === 'string' ? reader.result : '';
      let mime = file.type || (kind === 'image' ? 'image/png' : 'text/plain');
      if (kind === 'image' && profile?.lowBandwidth && result) {
        result = await compressImageForLowBandwidth(result);
        mime = 'image/jpeg';
        showToast('Image compressed for low-bandwidth mode.');
      }
      setAttachment({
        kind,
        name: file.name,
        mimeType: mime,
        base64Data: result,
        previewUrl: kind === 'image' ? result : undefined,
      });
    };
    reader.readAsDataURL(file);
  };

  const handleExtractTextFromAttachment = async () => {
    if (!attachment || attachment.kind !== 'image' || !profile || isExtractingOcr) return;
    setIsExtractingOcr(true);
    try {
      const res = await fetch('/api/ocr/transcribe', {
        method: 'POST',
        headers: {'Content-Type': 'application/json'},
        body: JSON.stringify({
          mimeType: attachment.mimeType,
          base64Data: attachment.base64Data,
          language: profile.language,
        }),
      });
      const data = (await res.json()) as {text?: string; error?: string};
      if (!res.ok || !data.text) {
        showToast(data.error || 'Could not extract text from image.');
        return;
      }
      setInputText((prev) => (prev.trim() ? `${prev.trim()}\n${data.text}` : data.text || ''));
      textareaRef.current?.focus();
      showToast('Handwritten notes converted to editable text!');
    } catch {
      showToast('Unable to reach OCR service. Check your connection.');
    } finally {
      setIsExtractingOcr(false);
    }
  };

  const updateSessionMessages = useCallback(
    (sessionId: string, updater: (prev: ChatMessage[]) => ChatMessage[]) => {
      setSessions((prevSessions) =>
        prevSessions.map((s) =>
          s.id === sessionId
            ? {
                ...s,
                updatedAt: new Date().toISOString(),
                messages: updater(s.messages),
              }
            : s,
        ),
      );
    },
    [],
  );

  const handleSendDoubt = async (
    overrideText?: string,
    onAnswerReady?: (answerText: string) => void,
  ) => {
    if (!profile || isSending) return;
    const text = (overrideText ?? inputText).trim();
    const pendingAttachment = overrideText ? null : attachment;
    if (!text && !pendingAttachment) return;

    const today = todayDateString();
    let targetSessionId = activeSessionId;
    const userMsg: ChatMessage = {
      id: createId('msg'),
      role: 'user',
      text: text || (pendingAttachment ? `Uploaded ${pendingAttachment.name}` : ''),
      timestamp: new Date().toISOString(),
      attachment: pendingAttachment
        ? {
            kind: pendingAttachment.kind,
            name: pendingAttachment.name,
            previewUrl: pendingAttachment.previewUrl,
          }
        : undefined,
    };

    const assistantMsgId = createId('msg');
    const placeholderMsg: ChatMessage = {
      id: assistantMsgId,
      role: 'assistant',
      text: '',
      timestamp: new Date().toISOString(),
      isStreaming: true,
      originalQuestion: text || pendingAttachment?.name || '',
    };

    const existingSession = sessions.find((s) => s.id === targetSessionId);
    const recentHistory = existingSession
      ? existingSession.messages
          .filter((m) => !m.isError && m.text)
          .slice(-6)
          .map((m) => ({role: m.role, text: m.text}))
      : [];

    if (!targetSessionId || !existingSession) {
      targetSessionId = createId('chat');
      const newSession: ChatSession = {
        id: targetSessionId,
        title: (text || pendingAttachment?.name || 'New Doubt').slice(0, 44),
        date: today,
        updatedAt: new Date().toISOString(),
        messages: [userMsg, placeholderMsg],
      };
      setSessions((prev) => [newSession, ...prev]);
      setActiveSessionId(targetSessionId);
    } else {
      updateSessionMessages(targetSessionId, (prev) => [...prev, userMsg, placeholderMsg]);
    }

    setInputText('');
    setAttachment(null);
    if (textareaRef.current) {
      textareaRef.current.value = '';
      textareaRef.current.style.height = '36px';
      textareaRef.current.style.overflowY = 'hidden';
    }
    setIsSending(true);
    setView('chat');

    const sessionIdFinal = targetSessionId;

    try {
      const weakTopics = topicProgress
        .filter((tp) => tp.attempts > 0 && tp.correct / tp.attempts < 0.65)
        .slice(0, 4)
        .map((tp) => `${tp.subject}: ${tp.topic}`);

      const res = await fetch('/api/doubt/stream', {
        method: 'POST',
        headers: {'Content-Type': 'application/json'},
        body: JSON.stringify({
          question: text,
          studentName: profile.name,
          grade: profile.grade,
          language: profile.language,
          history: recentHistory,
          learningPace: profile.learningPace || 'balanced',
          weakTopics,
          lowBandwidth: Boolean(profile.lowBandwidth),
          attachment: pendingAttachment
            ? {
                kind: pendingAttachment.kind,
                name: pendingAttachment.name,
                mimeType: pendingAttachment.mimeType,
                base64Data: pendingAttachment.base64Data,
              }
            : null,
        }),
      });

      if (!res.ok || !res.body) {
        const errPayload = await res.json().catch(() => ({error: 'Could not reach the tutor right now.'}));
        updateSessionMessages(sessionIdFinal, (prev) =>
          prev.map((m) =>
            m.id === assistantMsgId
              ? {...m, text: errPayload.error || 'Unable to answer right now.', isStreaming: false, isError: true}
              : m,
          ),
        );
        return;
      }

      const reader = res.body.getReader();
      const decoder = new TextDecoder();
      let buffer = '';
      let currentEvent = 'message';
      let accumulatedText = '';

      while (true) {
        const {done, value} = await reader.read();
        if (done) break;
        buffer += decoder.decode(value, {stream: true});

        const parts = buffer.split('\n\n');
        buffer = parts.pop() || '';

        for (const block of parts) {
          const lines = block.split('\n');
          let dataLine = '';
          for (const line of lines) {
            if (line.startsWith('event:')) {
              currentEvent = line.slice(6).trim();
            } else if (line.startsWith('data:')) {
              dataLine += line.slice(5).trim();
            }
          }
          if (!dataLine) continue;

          try {
            const payload = JSON.parse(dataLine) as Record<string, unknown>;
            if (currentEvent === 'delta' && typeof payload.text === 'string') {
              accumulatedText += payload.text;
              updateSessionMessages(sessionIdFinal, (prev) =>
                prev.map((m) =>
                  m.id === assistantMsgId ? {...m, text: accumulatedText, isStreaming: true} : m,
                ),
              );
            } else if (currentEvent === 'done') {
              const finalText = typeof payload.answer === 'string' && payload.answer ? payload.answer : accumulatedText;
              updateSessionMessages(sessionIdFinal, (prev) =>
                prev.map((m) =>
                  m.id === assistantMsgId
                    ? {
                        ...m,
                        text: finalText,
                        topic: typeof payload.topic === 'string' ? payload.topic : undefined,
                        subject: typeof payload.subject === 'string' ? payload.subject : subjects[0],
                        keyFormula: typeof payload.keyFormula === 'string' ? payload.keyFormula : '',
                        needsLab: Boolean(payload.needsLab),
                        labType: typeof payload.labType === 'string' ? (payload.labType as ChatMessage['labType']) : undefined,
                        labTitle: typeof payload.labTitle === 'string' ? payload.labTitle : undefined,
                        realWorldExample:
                          typeof payload.realWorldExample === 'string' && payload.realWorldExample.trim()
                            ? payload.realWorldExample.trim()
                            : undefined,
                        nextTopics: Array.isArray(payload.nextTopics)
                          ? payload.nextTopics.filter((x): x is string => typeof x === 'string' && x.trim().length > 0).slice(0, 2)
                          : undefined,
                        isStreaming: false,
                      }
                    : m,
                ),
              );
              onAnswerReady?.(finalText);
            } else if (currentEvent === 'error') {
              updateSessionMessages(sessionIdFinal, (prev) =>
                prev.map((m) =>
                  m.id === assistantMsgId
                    ? {
                        ...m,
                        text: typeof payload.error === 'string' ? payload.error : 'Unable to answer right now.',
                        isStreaming: false,
                        isError: true,
                      }
                    : m,
                ),
              );
            }
          } catch {
            // ignore malformed SSE chunk
          }
        }
      }
    } catch {
      updateSessionMessages(sessionIdFinal, (prev) =>
        prev.map((m) =>
          m.id === assistantMsgId
            ? {
                ...m,
                text: 'Network error while sending your doubt. Please check your connection and try again.',
                isStreaming: false,
                isError: true,
              }
            : m,
        ),
      );
    } finally {
      setIsSending(false);
    }
  };

  const handleToggleReadAloud = (msg: ChatMessage) => {
    if (!profile) return;
    if (readingMessageId === msg.id) {
      stopSpeaking();
      setReadingMessageId(null);
      return;
    }
    setReadingMessageId(msg.id);
    speakWithWebSpeech(msg.text, profile.language, profile.narrationSpeed, () => {
      setReadingMessageId((curr) => (curr === msg.id ? null : curr));
    });
  };

  const handleOpenLabForMessage = async (msg: ChatMessage) => {
    if (!profile) return;
    setLoadingLabId(msg.id);

    try {
      const res = await fetch('/api/lab/generate', {
        method: 'POST',
        headers: {'Content-Type': 'application/json'},
        body: JSON.stringify({
          topic: msg.topic || 'Concept Lab',
          question: msg.originalQuestion || msg.text,
          grade: profile.grade,
          language: profile.language,
          subject: msg.subject || subjects[0],
          preferredLabType: msg.labType,
        }),
      });

      const data = await res.json();
      if (!res.ok) {
        showToast(data.error || 'Could not generate lab right now.');
        return;
      }

      const labObj: LabData = {
        ...(data as Omit<LabData, 'id'>),
        id: `lab_${(msg.topic || 'topic').toLowerCase().replace(/[^a-z0-9]+/g, '_')}_c${profile.grade}_${profile.language}`,
      };
      setCachedLabs(saveCachedLab(labObj));
      setActiveLab(labObj);
    } catch {
      const fallback = cachedLabs.find((l) => l.labType === msg.labType) || cachedLabs[0];
      if (fallback) {
        setActiveLab(fallback);
        showToast('Opened offline interactive lab.');
      }
    } finally {
      setLoadingLabId(null);
    }
  };

  const handleOpenVideoForMessage = async (msg: ChatMessage) => {
    if (!profile) return;
    setLoadingVideoId(msg.id);

    try {
      const res = await fetch('/api/video/generate', {
        method: 'POST',
        headers: {'Content-Type': 'application/json'},
        body: JSON.stringify({
          topic: msg.topic || 'Concept Lesson',
          question: msg.originalQuestion || msg.text,
          grade: profile.grade,
          language: profile.language,
          subject: msg.subject || subjects[0],
        }),
      });

      const data = await res.json();
      if (!res.ok) {
        showToast(data.error || 'Opened offline sample lesson instead.');
        const fallback =
          cachedVideos.find((v) =>
            tier === 'tier1' ? v.grade <= 3 : tier === 'tier2' ? v.grade >= 4 && v.grade <= 5 : v.grade >= 6,
          ) || cachedVideos[0];
        if (fallback) setActiveVideo(fallback);
        return;
      }

      const videoObj: VideoLessonData = {
        ...(data as Omit<VideoLessonData, 'id'>),
        id: `video_${(msg.topic || 'topic').toLowerCase().replace(/[^a-z0-9]+/g, '_')}_c${profile.grade}_${profile.language}`,
      };
      setCachedVideos(saveCachedVideo(videoObj));
      setActiveVideo(videoObj);
    } catch {
      const fallback =
        cachedVideos.find((v) =>
          tier === 'tier1' ? v.grade <= 3 : tier === 'tier2' ? v.grade >= 4 && v.grade <= 5 : v.grade >= 6,
        ) || cachedVideos[0];
      if (fallback) {
        setActiveVideo(fallback);
        showToast('Offline mode: playing built-in sample video lesson.');
      }
    } finally {
      setLoadingVideoId(null);
    }
  };

  const handleNewDoubt = () => {
    stopSpeaking();
    setReadingMessageId(null);
    setActiveSessionId(null);
    setAttachment(null);
    setInputText('');
    setView('chat');
    setMobileDrawerOpen(false);
    textareaRef.current?.focus();
  };

  if (!booted) return null;
  if (!profile) return <LoginScreen onLogin={handleLogin} />;

  // Clean Sidebar: ONLY New Doubt, Quick Quiz, and Previous Chats history
  const renderSidebarContent = () => (
    <div className="flex flex-col h-full p-3.5 gap-3">
      <button
        type="button"
        onClick={handleNewDoubt}
        className="w-full inline-flex items-center gap-2.5 px-3.5 py-2.5 bg-[var(--accent)] hover:bg-[var(--accent-hover)] text-[var(--accent-ink)] text-sm font-semibold rounded-[var(--radius-btn)] cursor-pointer transition-colors tier1-bounce whitespace-nowrap"
      >
        <MessageSquarePlus className="h-4 w-4 shrink-0" />
        <span className="truncate">{t.newDoubt}</span>
      </button>

      <button
        type="button"
        onClick={() => {
          setView('labs');
          setMobileDrawerOpen(false);
        }}
        className={`w-full flex items-center gap-2.5 px-3 py-2.5 text-sm font-medium rounded-[var(--radius-btn)] cursor-pointer transition-colors text-left ${
          view === 'labs'
            ? 'bg-[var(--accent-soft)] text-[var(--accent)]'
            : 'text-[var(--ink-muted)] hover:bg-[var(--surface-subtle)] hover:text-[var(--ink)]'
        }`}
      >
        <FlaskConical className="h-4 w-4 shrink-0" strokeWidth={tier === 'tier3' ? 1.5 : 2} />
        <span className="truncate">Interactive Lab</span>
      </button>

      <button
        type="button"
        onClick={() => {
          setView('quiz');
          setMobileDrawerOpen(false);
        }}
        className={`w-full flex items-center gap-2.5 px-3 py-2.5 text-sm font-medium rounded-[var(--radius-btn)] cursor-pointer transition-colors text-left ${
          view === 'quiz'
            ? 'bg-[var(--accent-soft)] text-[var(--accent)]'
            : 'text-[var(--ink-muted)] hover:bg-[var(--surface-subtle)] hover:text-[var(--ink)]'
        }`}
      >
        <Trophy className="h-4 w-4 shrink-0" strokeWidth={tier === 'tier3' ? 1.5 : 2} />
        <span className="truncate">{t.quickQuiz}</span>
      </button>

      <button
        type="button"
        onClick={() => {
          setView('achievements');
          setMobileDrawerOpen(false);
        }}
        className={`w-full flex items-center gap-2.5 px-3 py-2.5 text-sm font-medium rounded-[var(--radius-btn)] cursor-pointer transition-colors text-left ${
          view === 'achievements'
            ? 'bg-[var(--accent-soft)] text-[var(--accent)]'
            : 'text-[var(--ink-muted)] hover:bg-[var(--surface-subtle)] hover:text-[var(--ink)]'
        }`}
      >
        <Award className="h-4 w-4 shrink-0" strokeWidth={tier === 'tier3' ? 1.5 : 2} />
        <span className="truncate">Achievements</span>
      </button>

      <div className="pt-3 mt-1 border-t border-[var(--border)] flex-1 overflow-y-auto">
        <div className="px-2 text-xs font-medium text-[var(--ink-soft)] mb-2">
          Previous Chats
        </div>
        {sessions.length === 0 ? (
          <p className="px-2 text-xs text-[var(--ink-soft)]">No doubts asked yet.</p>
        ) : (
          <div className="flex flex-col gap-1">
            {sessions.map((sess) => {
              const isSelected = view === 'chat' && activeSessionId === sess.id;
              return (
                <button
                  key={sess.id}
                  type="button"
                  onClick={() => {
                    setActiveSessionId(sess.id);
                    setView('chat');
                    setMobileDrawerOpen(false);
                  }}
                  className={`w-full text-left px-2.5 py-2 text-xs rounded-[var(--radius-btn)] truncate cursor-pointer transition-colors ${
                    isSelected
                      ? 'bg-[var(--accent-soft)] text-[var(--accent)] font-medium'
                      : 'text-[var(--ink-muted)] hover:bg-[var(--surface-subtle)] hover:text-[var(--ink)]'
                  }`}
                >
                  {sess.title}
                </button>
              );
            })}
          </div>
        )}
      </div>

      <div className="mt-auto pt-3 border-t border-[var(--border)] text-xs text-[var(--ink-soft)] px-2 truncate">
        {profile.name} · {profile.language}
      </div>
    </div>
  );

  const startInlineListening = (currentProfile: StudentProfile) => {
    if (!voiceActiveRef.current) return;
    const w = window as unknown as {
      SpeechRecognition?: new () => SpeechRecInstance;
      webkitSpeechRecognition?: new () => SpeechRecInstance;
    };
    const RecognitionCtor = w.SpeechRecognition || w.webkitSpeechRecognition;
    if (!RecognitionCtor) {
      setVoiceMode('off');
      showToast('Voice recognition is not supported in this browser.');
      return;
    }

    const bcp47 = ALL_LANGUAGES.find((l) => l.name === currentProfile.language)?.bcp47 || 'en-IN';
    try {
      const rec = new RecognitionCtor();
      rec.continuous = true;
      rec.interimResults = true;
      rec.lang = bcp47;
      spokenTextRef.current = '';
      setVoiceMode('listening');
      setVoiceBanner('Listening... speak your doubt out loud');

      rec.onresult = (ev) => {
        let full = '';
        for (let i = 0; i < ev.results.length; i++) {
          full += ev.results[i][0].transcript + ' ';
        }
        const cleaned = full.trim();
        spokenTextRef.current = cleaned;
        setInputText(cleaned);

        if (silenceTimerRef.current) window.clearTimeout(silenceTimerRef.current);
        if (cleaned) {
          silenceTimerRef.current = window.setTimeout(() => {
            if (!voiceActiveRef.current) return;
            const spokenQuery = spokenTextRef.current.trim();
            if (!spokenQuery) return;
            try {
              rec.onresult = null;
              rec.onerror = null;
              rec.onend = null;
              rec.stop();
            } catch {
              // ignore
            }
            recognitionRef.current = null;
            spokenTextRef.current = '';
            setInputText('');
            if (textareaRef.current) {
              textareaRef.current.value = '';
              textareaRef.current.style.height = '36px';
              textareaRef.current.style.overflowY = 'hidden';
            }
            setVoiceBanner(null);
            setVoiceMode('off');
            voiceActiveRef.current = false;

            void handleSendDoubt(spokenQuery);
          }, 2200);
        }
      };

      rec.onerror = () => {
        if (voiceActiveRef.current) {
          setVoiceMode('off');
          voiceActiveRef.current = false;
          setVoiceBanner(null);
        }
      };

      rec.onend = () => {
        if (voiceActiveRef.current && !spokenTextRef.current.trim()) {
          setVoiceMode('off');
          voiceActiveRef.current = false;
          setVoiceBanner(null);
        }
      };

      recognitionRef.current = rec;
      rec.start();
    } catch {
      setVoiceMode('off');
      voiceActiveRef.current = false;
      setVoiceBanner(null);
      showToast('Please allow microphone access to use Voice Assistant.');
    }
  };

  const handleToggleVoiceAssistant = () => {
    if (!profile) return;
    if (voiceMode !== 'off') {
      stopVoiceAssistant();
      setVoiceBanner(null);
      return;
    }

    stopSpeaking();
    setReadingMessageId(null);
    voiceActiveRef.current = true;

    if (!hasGreetedInSession) {
      setHasGreetedInSession(true);
      const greetText = t.greetingTemplate.replace('{name}', profile.name);
      setVoiceMode('greeting');
      setVoiceBanner(greetText);

      if (profile.lowBandwidth) {
        // Zero-data mode: use on-device Web Speech API instead of fetching audio
        speakWithWebSpeech(greetText, profile.language, profile.narrationSpeed, () => {
          if (voiceActiveRef.current) {
            startInlineListening(profile);
          }
        });
      } else {
        void playVoiceGreeting(
          profile.name,
          profile.language,
          profile.narrationSpeed,
          greetText,
          () => {
            if (voiceActiveRef.current) {
              startInlineListening(profile);
            }
          },
        );
      }
      void refreshCacheStats();
    } else {
      startInlineListening(profile);
    }
  };

  const renderComposer = (compact = false) => (
    <div className={`w-full ${compact ? 'max-w-3xl mx-auto' : 'max-w-2xl mx-auto'}`}>
      {/* Inline Voice Greeting / Listening Bar directly on the main page */}
      {voiceBanner && (
        <div className="mb-3 px-4 py-2.5 bg-[var(--accent-soft)] border border-[var(--border)] rounded-[var(--radius-btn)] flex items-center justify-between gap-3 animate-fade-up">
          <div className="flex items-center gap-2.5 min-w-0 text-sm text-[var(--ink)]">
            {voiceMode === 'listening' ? (
              <Mic className="h-4 w-4 shrink-0 text-[var(--accent)]" />
            ) : (
              <Volume2 className="h-4 w-4 shrink-0 text-[var(--accent)]" />
            )}
            <span className="truncate font-medium">{voiceBanner}</span>
          </div>
          <button
            type="button"
            onClick={() => {
              stopVoiceAssistant();
              setVoiceBanner(null);
            }}
            aria-label="Stop voice assistant"
            className="p-1 text-[var(--ink-soft)] hover:text-[var(--ink)] cursor-pointer shrink-0"
          >
            <X className="h-4 w-4" />
          </button>
        </div>
      )}

      {/* Hidden File Inputs */}
      <input
        ref={imageInputRef}
        type="file"
        accept="image/png,image/jpeg,image/webp,image/gif"
        className="hidden"
        onChange={(e) => {
          const f = e.target.files?.[0];
          if (f) readFileAsAttachment(f, 'image');
          e.target.value = '';
        }}
      />
      <input
        ref={fileInputRef}
        type="file"
        accept=".pdf,.txt,.md,.csv,application/pdf,text/plain"
        className="hidden"
        onChange={(e) => {
          const f = e.target.files?.[0];
          if (f) readFileAsAttachment(f, 'file');
          e.target.value = '';
        }}
      />

      <div className="bg-[var(--surface)] border border-[var(--border-strong)] rounded-[var(--radius-card)] shadow-sm focus-within:border-[var(--accent)] focus-within:ring-1 focus-within:ring-[var(--accent)]/15 transition-all px-2 py-1.5">
        {/* Preview Thumbnail / File Chip INSIDE typing bar */}
        {attachment && (
          <div className="px-2 pt-1 pb-2 flex items-center gap-2">
            <div className="inline-flex items-center gap-2.5 p-1.5 pr-2.5 bg-[var(--surface-subtle)] border border-[var(--border)] rounded-[calc(var(--radius-btn)*0.75)] max-w-full">
              {attachment.kind === 'image' && attachment.previewUrl ? (
                <img
                  src={attachment.previewUrl}
                  alt={attachment.name}
                  className="h-10 w-10 rounded-[6px] object-cover shrink-0"
                />
              ) : (
                <div className="h-10 w-10 rounded-[6px] bg-[var(--accent-soft)] text-[var(--accent)] flex items-center justify-center shrink-0">
                  <FileText className="h-5 w-5" />
                </div>
              )}
              <span className="text-xs font-medium text-[var(--ink)] truncate max-w-[180px]">
                {attachment.name}
              </span>
              {attachment.kind === 'image' && (
                <button
                  type="button"
                  disabled={isExtractingOcr}
                  onClick={() => void handleExtractTextFromAttachment()}
                  className="inline-flex items-center gap-1 px-2 py-1 text-[11px] font-semibold rounded-[6px] bg-[var(--accent-soft)] text-[var(--accent)] hover:bg-[var(--accent)] hover:text-[var(--accent-ink)] cursor-pointer transition-colors disabled:opacity-60 shrink-0"
                  title="Convert handwritten notes or equation image into editable text"
                >
                  {isExtractingOcr ? (
                    <Loader2 className="h-3 w-3 animate-spin" />
                  ) : (
                    <ScanText className="h-3 w-3" />
                  )}
                  <span>{isExtractingOcr ? 'Reading...' : 'Extract Text'}</span>
                </button>
              )}
              <button
                type="button"
                onClick={() => setAttachment(null)}
                aria-label="Remove attachment"
                className="p-0.5 text-[var(--ink-soft)] hover:text-[var(--ink)] cursor-pointer"
              >
                <X className="h-3.5 w-3.5" />
              </button>
            </div>
          </div>
        )}

        <div className="flex items-end gap-2">
          {/* Left Side: + Attachment Menu (Camera, Photos, Files) */}
          <div ref={uploadMenuRef} className="relative shrink-0">
            <button
              type="button"
              onClick={() => setUploadMenuOpen((o) => !o)}
              aria-label="Add attachment"
              aria-expanded={uploadMenuOpen}
              className="h-9 w-9 flex items-center justify-center rounded-[var(--radius-btn)] text-[var(--ink-muted)] hover:text-[var(--ink)] hover:bg-[var(--surface-subtle)] cursor-pointer transition-colors"
            >
              <Plus className={`h-5 w-5 transition-transform duration-150 ${uploadMenuOpen ? 'rotate-45' : ''}`} />
            </button>

            {uploadMenuOpen && (
              <div className="absolute bottom-12 left-0 z-40 w-44 bg-[var(--surface-elevated)] border border-[var(--border-strong)] rounded-[var(--radius-btn)] shadow-lg py-1.5 animate-fade-up">
                <button
                  type="button"
                  onClick={() => {
                    setUploadMenuOpen(false);
                    setCameraOpen(true);
                  }}
                  className="w-full flex items-center gap-2.5 px-3.5 py-2 text-sm text-[var(--ink)] hover:bg-[var(--surface-subtle)] cursor-pointer transition-colors text-left"
                >
                  <Camera className="h-4 w-4 text-[var(--accent)]" />
                  <span>Camera</span>
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setUploadMenuOpen(false);
                    imageInputRef.current?.click();
                  }}
                  className="w-full flex items-center gap-2.5 px-3.5 py-2 text-sm text-[var(--ink)] hover:bg-[var(--surface-subtle)] cursor-pointer transition-colors text-left"
                >
                  <ImageIcon className="h-4 w-4 text-[var(--accent)]" />
                  <span>Photos</span>
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setUploadMenuOpen(false);
                    fileInputRef.current?.click();
                  }}
                  className="w-full flex items-center gap-2.5 px-3.5 py-2 text-sm text-[var(--ink)] hover:bg-[var(--surface-subtle)] cursor-pointer transition-colors text-left"
                >
                  <FolderOpen className="h-4 w-4 text-[var(--accent-secondary)]" />
                  <span>Files</span>
                </button>
              </div>
            )}
          </div>

          <textarea
            ref={textareaRef}
            rows={1}
            value={inputText}
            onChange={(e) => setInputText(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Enter' && !e.shiftKey) {
                e.preventDefault();
                void handleSendDoubt();
              }
            }}
            placeholder={t.askPlaceholder}
            className="flex-1 block m-0 h-9 resize-none overflow-hidden [scrollbar-width:none] [&::-webkit-scrollbar]:hidden bg-transparent py-[7px] px-1.5 text-[var(--ink)] placeholder:text-[var(--ink-soft)] focus:outline-none max-h-[140px] text-[length:var(--font-px,16px)] leading-[22px]"
          />

          {/* Right Side: Inline Voice Assistant (Waveform) + Send */}
          <div className="flex items-center gap-1 shrink-0">
            <button
              type="button"
              onClick={handleToggleVoiceAssistant}
              aria-label={voiceMode !== 'off' ? 'Stop Voice Assistant' : 'Voice Assistant'}
              title={voiceMode !== 'off' ? 'Stop Voice Assistant' : 'Voice Assistant'}
              className={`h-9 w-9 flex items-center justify-center rounded-[var(--radius-btn)] cursor-pointer transition-colors ${
                voiceMode !== 'off'
                  ? 'bg-[var(--accent-soft)] text-[var(--accent)]'
                  : 'text-[var(--ink-muted)] hover:text-[var(--ink)] hover:bg-[var(--surface-subtle)]'
              }`}
            >
              {voiceMode === 'listening' ? (
                <Mic className="h-[18px] w-[18px]" />
              ) : (
                <AudioLines className="h-[18px] w-[18px]" />
              )}
            </button>

            <button
              type="button"
              disabled={isSending || (!inputText.trim() && !attachment)}
              onClick={() => void handleSendDoubt()}
              aria-label={t.sendBtn}
              className="h-9 w-9 flex items-center justify-center rounded-[var(--radius-btn)] bg-[var(--accent)] hover:bg-[var(--accent-hover)] text-[var(--accent-ink)] disabled:opacity-40 cursor-pointer transition-colors tier1-bounce"
            >
              {isSending ? <Loader2 className="h-4 w-4 animate-spin" /> : <ArrowUp className="h-[18px] w-[18px]" />}
            </button>
          </div>
        </div>
      </div>
    </div>
  );

  return (
    <div
      data-tier={tier}
      className="h-screen w-full overflow-hidden flex flex-col bg-[var(--canvas)] text-[var(--ink)] transition-colors duration-200"
    >
      {/* Minimal Top Bar */}
      <header className="h-14 shrink-0 px-3 sm:px-5 flex items-center justify-between gap-4 border-b border-[var(--border)] bg-[var(--surface)]">
        <div className="flex items-center gap-2.5 min-w-0">
          <button
            type="button"
            onClick={() => {
              if (window.innerWidth < 1024) setMobileDrawerOpen((o) => !o);
              else setSidebarOpen((o) => !o);
            }}
            aria-label="Toggle sidebar"
            className="p-2 rounded-[var(--radius-btn)] text-[var(--ink-muted)] hover:text-[var(--ink)] hover:bg-[var(--surface-subtle)] cursor-pointer transition-colors"
          >
            <PanelLeft className="h-5 w-5" strokeWidth={tier === 'tier3' ? 1.5 : 2} />
          </button>

          <button
            type="button"
            onClick={() => setView('chat')}
            className="font-display text-lg font-bold tracking-tight text-[var(--ink)] whitespace-nowrap shrink-0 cursor-pointer"
          >
            VidyaLab
          </button>
        </div>

        <div className="flex items-center gap-3 sm:gap-5 shrink-0">
          <span className="text-xs sm:text-sm font-semibold text-[var(--ink-muted)] whitespace-nowrap shrink-0">
            {t.classWord} {profile.grade}
          </span>

          <span aria-hidden="true" className="hidden sm:inline text-[var(--border-strong)]">
            |
          </span>

          <RewardBadge
            grade={profile.grade}
            points={profile.points}
            streak={profile.streak}
            onClick={() => setView('achievements')}
          />

          <button
            type="button"
            onClick={() => setSettingsOpen(true)}
            aria-label={t.settings}
            title={t.settings}
            className="p-2 rounded-[var(--radius-btn)] text-[var(--ink-muted)] hover:text-[var(--ink)] hover:bg-[var(--surface-subtle)] cursor-pointer transition-colors shrink-0"
          >
            <Settings className="h-5 w-5" strokeWidth={tier === 'tier3' ? 1.5 : 2} />
          </button>
        </div>
      </header>

      <div className="flex-1 flex min-h-0 relative">
        {sidebarOpen && (
          <aside className="hidden lg:block w-64 shrink-0 border-r border-[var(--border)] bg-[var(--surface)] overflow-y-auto">
            {renderSidebarContent()}
          </aside>
        )}

        {mobileDrawerOpen && (
          <div
            className="fixed inset-0 z-40 lg:hidden bg-black/40"
            onClick={() => setMobileDrawerOpen(false)}
          >
            <aside
              className="w-72 max-w-[82vw] h-full bg-[var(--surface)] border-r border-[var(--border)]"
              onClick={(e) => e.stopPropagation()}
            >
              {renderSidebarContent()}
            </aside>
          </div>
        )}

        <main className="flex-1 flex flex-col min-w-0 min-h-0 overflow-hidden">
          {view === 'labs' && (
            <div className="flex-1 overflow-y-auto">
              <InteractiveLabsHub profile={profile} savedLabs={cachedLabs} />
            </div>
          )}

          {view === 'quiz' && (
            <div className="flex-1 overflow-y-auto">
              <QuickQuizPanel
                profile={profile}
                sessions={sessions}
                onAwardPoints={handleAwardPoints}
                onRecordAttempt={handleRecordQuizAttempt}
                onGoToChat={() => setView('chat')}
              />
            </div>
          )}

          {view === 'achievements' && (
            <div className="flex-1 overflow-y-auto">
              <AchievementsView
                profile={profile}
                topicProgress={topicProgress}
                authUser={authUser}
                authReady={authReady}
                syncing={syncingBoard}
                syncError={syncError}
                onConnectGoogle={handleConnectGoogle}
                onDisconnectGoogle={handleDisconnectGoogle}
                onAskTopic={(prompt) => {
                  setView('chat');
                  void handleSendDoubt(prompt);
                }}
              />
            </div>
          )}

          {view === 'chat' && messages.length === 0 && (
            <div className="flex-1 overflow-y-auto flex flex-col items-center justify-center px-4 sm:px-6 py-10">
              <div className="w-full max-w-3xl flex flex-col items-center gap-7 animate-fade-up">
                <div className="text-center space-y-2.5 max-w-xl">
                  <h1 className="font-display text-3xl sm:text-4xl font-bold tracking-tight text-[var(--ink)] [text-wrap:balance]">
                    {t.welcomeTitle}
                  </h1>
                  <p className="scaled-text text-[var(--ink-soft)] leading-relaxed">
                    {t.welcomeSubtitle}
                  </p>
                </div>

                {renderComposer(false)}

                <div className="w-full max-w-2xl grid grid-cols-1 sm:grid-cols-3 gap-3 pt-1">
                  {subjects.map((subject) => {
                    const prompt =
                      QUICK_STARTERS[tier][subject] || `Explain an important ${subject} topic for Class ${profile.grade}.`;
                    return (
                      <button
                        key={subject}
                        type="button"
                        onClick={() => void handleSendDoubt(prompt)}
                        className="flex flex-col items-start gap-2.5 p-4 text-left bg-[var(--surface)] border border-[var(--border)] hover:border-[var(--accent)] rounded-[var(--radius-card)] cursor-pointer transition-all tier1-bounce"
                      >
                        <SubjectIcon subject={subject} tier={tier} size={tier === 'tier1' ? 'lg' : 'md'} />
                        <div>
                          <div className="font-display font-semibold text-sm text-[var(--ink)]">
                            {subject}
                          </div>
                          <div className="text-xs text-[var(--ink-soft)] line-clamp-2 mt-0.5 leading-snug">
                            {prompt}
                          </div>
                        </div>
                      </button>
                    );
                  })}
                </div>
              </div>
            </div>
          )}

          {view === 'chat' && messages.length > 0 && (
            <>
              <div className="flex-1 overflow-y-auto px-4 sm:px-6 py-6">
                <div className="max-w-3xl mx-auto space-y-6">
                  {messages.map((msg) => {
                    if (msg.role === 'user') {
                      return (
                        <div key={msg.id} className="flex justify-end animate-fade-up">
                          <div className="max-w-[82%] bg-[var(--accent-soft)] border border-[var(--border)] text-[var(--ink)] px-4 py-3 rounded-[var(--radius-card)] space-y-2">
                            {msg.attachment && (
                              <div className="flex items-center gap-2 text-xs text-[var(--ink-muted)]">
                                {msg.attachment.kind === 'image' && msg.attachment.previewUrl ? (
                                  <img
                                    src={msg.attachment.previewUrl}
                                    alt={msg.attachment.name}
                                    className="max-h-40 rounded-[8px] border border-[var(--border)] object-contain"
                                  />
                                ) : (
                                  <span className="inline-flex items-center gap-1.5 font-medium">
                                    <FileText className="h-4 w-4" />
                                    {msg.attachment.name}
                                  </span>
                                )}
                              </div>
                            )}
                            <p className="scaled-text whitespace-pre-wrap">{msg.text}</p>
                          </div>
                        </div>
                      );
                    }

                    const isReadingThis = readingMessageId === msg.id;

                    return (
                      <div key={msg.id} className="flex items-start gap-3 animate-fade-up">
                        <div className="hidden sm:flex shrink-0 mt-0.5">
                          <SubjectIcon subject={msg.subject || subjects[0]} tier={tier} size="sm" />
                        </div>

                        <div
                          className={`flex-1 min-w-0 p-5 border rounded-[var(--radius-card)] space-y-4 ${
                            msg.isError
                              ? 'bg-red-50 dark:bg-red-950/30 border-red-200 dark:border-red-900/50 text-red-700 dark:text-red-300'
                              : 'bg-[var(--surface)] border-[var(--border)] text-[var(--ink)]'
                          }`}
                        >
                          {!msg.isError && msg.isStreaming && !msg.text && (
                            <div className="flex items-center gap-2 text-sm text-[var(--ink-soft)]">
                              <Loader2 className="h-4 w-4 animate-spin text-[var(--accent)]" />
                              <span>Preparing your answer...</span>
                            </div>
                          )}

                          {!msg.isError && msg.topic && (
                            <div className="text-xs text-[var(--ink-soft)] flex items-center gap-2 flex-wrap">
                              <span className="font-medium text-[var(--ink-muted)]">{msg.subject}</span>
                              <span aria-hidden="true">·</span>
                              <span>{msg.topic}</span>
                              <span aria-hidden="true">·</span>
                              <span>{t.classWord} {profile.grade}</span>
                            </div>
                          )}

                          {msg.text && (
                            <MathText text={msg.text} className="scaled-text text-[var(--ink)]" />
                          )}

                          {!msg.isError && !msg.isStreaming && msg.keyFormula && (
                            <div className="px-4 py-3 rounded-[calc(var(--radius-card)*0.65)] bg-[var(--accent-soft)] border border-[var(--border)] overflow-x-auto">
                              <div className="text-xs font-medium text-[var(--accent)] mb-1">
                                {t.keyFormulaLabel}
                              </div>
                              <KaTeXFormula latex={msg.keyFormula} display />
                            </div>
                          )}

                          {!msg.isError && !msg.isStreaming && msg.realWorldExample && (
                            <div className="px-4 py-3 rounded-[calc(var(--radius-card)*0.65)] bg-[var(--surface-subtle)] border border-[var(--border)] flex items-start gap-2.5 text-sm text-[var(--ink-muted)] leading-relaxed">
                              <Lightbulb className="h-4 w-4 text-amber-500 shrink-0 mt-0.5" />
                              <div>
                                <div className="text-xs font-semibold text-[var(--ink)] mb-0.5">
                                  Real-World Application
                                </div>
                                <MathText text={msg.realWorldExample} />
                              </div>
                            </div>
                          )}

                          {/* Bottom Action Buttons (only shown once streaming finishes) */}
                          {!msg.isError && !msg.isStreaming && msg.text && (
                            <div className="pt-3 border-t border-[var(--border)] flex flex-wrap items-center gap-2.5">
                              {/* Conditional Interactive Lab button */}
                              {msg.needsLab && (
                                <button
                                  type="button"
                                  disabled={loadingLabId === msg.id}
                                  onClick={() => void handleOpenLabForMessage(msg)}
                                  className="inline-flex items-center gap-2 px-4 py-2 text-xs sm:text-sm font-semibold bg-[var(--accent)] hover:bg-[var(--accent-hover)] text-[var(--accent-ink)] rounded-[var(--radius-btn)] cursor-pointer transition-colors tier1-bounce disabled:opacity-60 whitespace-nowrap"
                                >
                                  {loadingLabId === msg.id ? (
                                    <Loader2 className="h-4 w-4 animate-spin" />
                                  ) : (
                                    <SlidersHorizontal className="h-4 w-4" />
                                  )}
                                  <span>{t.interactiveLabBtn}</span>
                                </button>
                              )}

                              <button
                                type="button"
                                disabled={loadingVideoId === msg.id}
                                onClick={() => void handleOpenVideoForMessage(msg)}
                                className="inline-flex items-center gap-2 px-4 py-2 text-xs sm:text-sm font-semibold bg-[var(--surface-subtle)] hover:bg-[var(--border)] text-[var(--ink)] border border-[var(--border-strong)] rounded-[var(--radius-btn)] cursor-pointer transition-colors tier1-bounce disabled:opacity-60 whitespace-nowrap"
                              >
                                {loadingVideoId === msg.id ? (
                                  <Loader2 className="h-4 w-4 animate-spin" />
                                ) : (
                                  <Play className="h-4 w-4 fill-current" />
                                )}
                                <span>{t.explainVideoBtn}</span>
                              </button>

                              {/* Clean Read Aloud Icon Button right next to Explain with Video */}
                              <button
                                type="button"
                                onClick={() => handleToggleReadAloud(msg)}
                                aria-label={isReadingThis ? 'Stop reading aloud' : 'Read aloud'}
                                title={isReadingThis ? 'Stop reading aloud' : 'Read aloud'}
                                className={`h-9 w-9 inline-flex items-center justify-center rounded-[var(--radius-btn)] border cursor-pointer transition-colors shrink-0 ${
                                  isReadingThis
                                    ? 'bg-[var(--accent-soft)] border-[var(--accent)] text-[var(--accent)]'
                                    : 'bg-[var(--surface-subtle)] border-[var(--border-strong)] text-[var(--ink-muted)] hover:text-[var(--ink)]'
                                }`}
                              >
                                {isReadingThis ? (
                                  <Square className="h-3.5 w-3.5 fill-current" />
                                ) : (
                                  <Volume2 className="h-4 w-4" />
                                )}
                              </button>
                            </div>
                          )}

                          {!msg.isError && !msg.isStreaming && msg.nextTopics && msg.nextTopics.length > 0 && (
                            <div className="flex flex-wrap items-center gap-2 pt-1">
                              <span className="text-[11px] font-semibold text-[var(--ink-soft)]">
                                Next to explore:
                              </span>
                              {msg.nextTopics.map((topicName) => (
                                <button
                                  key={topicName}
                                  type="button"
                                  onClick={() =>
                                    void handleSendDoubt(
                                      `Explain ${topicName} for Class ${profile.grade} with a simple example.`,
                                    )
                                  }
                                  className="px-2.5 py-1 text-xs font-medium rounded-[var(--radius-btn)] bg-[var(--surface-subtle)] hover:bg-[var(--accent-soft)] text-[var(--ink-muted)] hover:text-[var(--accent)] border border-[var(--border)] hover:border-[var(--accent)]/40 cursor-pointer transition-colors"
                                >
                                  {topicName} →
                                </button>
                              ))}
                            </div>
                          )}
                        </div>
                      </div>
                    );
                  })}

                  <div ref={messagesEndRef} />
                </div>
              </div>

              <div className="shrink-0 px-4 sm:px-6 pb-4 pt-2 border-t border-[var(--border)] bg-[var(--canvas)]">
                {renderComposer(true)}
              </div>
            </>
          )}
        </main>
      </div>

      {/* Modals */}
      <SettingsModal
        isOpen={settingsOpen}
        profile={profile}
        cachedLessonCount={cachedVideos.length}
        cachedLabCount={cachedLabs.length}
        cachedGreetingCount={serverGreetingsCount}
        onClose={() => setSettingsOpen(false)}
        onUpdate={handleUpdateProfile}
        onLogout={handleLogout}
      />

      {cameraOpen && (
        <CameraModal
          onCapture={(att) => setAttachment(att)}
          onFallbackUpload={() => imageInputRef.current?.click()}
          onClose={() => setCameraOpen(false)}
        />
      )}

      {activeLab && (
        <InteractiveLabView
          lab={activeLab}
          theme={profile.theme}
          onClose={() => setActiveLab(null)}
        />
      )}

      {activeVideo && (
        <VideoLessonPlayer
          lesson={activeVideo}
          language={profile.language}
          speed={profile.narrationSpeed}
          onClose={() => setActiveVideo(null)}
        />
      )}

      <OfflineIndicator />

      {toast && (
        <div
          role="status"
          className="fixed bottom-5 right-5 z-50 px-4 py-2.5 bg-[var(--ink)] text-[var(--canvas)] text-sm font-medium rounded-[var(--radius-btn)] shadow-lg animate-fade-up"
        >
          {toast}
        </div>
      )}
    </div>
  );
}
