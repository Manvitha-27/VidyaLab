import React, {useMemo, useState} from 'react';
import {CheckCircle2, Loader2, RefreshCw, XCircle} from 'lucide-react';
import {
  getSubjectsForGrade,
  getTierForGrade,
  type ChatSession,
  type QuizData,
  type StudentProfile,
} from '../types/app';
import {I18N} from '../data/i18n';
import {todayDateString} from '../lib/storage';
import {MathText} from './MathText';
import {SubjectIcon} from './TierIcons';

interface QuickQuizPanelProps {
  profile: StudentProfile;
  sessions: ChatSession[];
  onAwardPoints: (delta: number, label: string) => void;
  onRecordAttempt?: (subject: string, topic: string, isCorrect: boolean) => void;
  onGoToChat: () => void;
}

function normalizeSubject(raw: string | undefined, available: string[]): string | null {
  if (!raw) return null;
  const s = raw.trim().toLowerCase();
  for (const subj of available) {
    if (subj.toLowerCase() === s) return subj;
  }
  if (s.includes('math') || s.includes('arith') || s.includes('algebra') || s.includes('geom')) {
    return available.find((a) => a.toLowerCase().includes('math')) || null;
  }
  if (s.includes('phy')) {
    return available.find((a) => a.toLowerCase().includes('phy')) || null;
  }
  if (s.includes('chem')) {
    return available.find((a) => a.toLowerCase().includes('chem')) || null;
  }
  if (s.includes('sci') || s.includes('bio')) {
    return available.find((a) => a.toLowerCase().includes('sci')) || null;
  }
  if (s.includes('soc') || s.includes('hist') || s.includes('geo') || s.includes('civic')) {
    return available.find((a) => a.toLowerCase().includes('soc')) || null;
  }
  return null;
}

export const QuickQuizPanel: React.FC<QuickQuizPanelProps> = ({
  profile,
  sessions,
  onAwardPoints,
  onRecordAttempt,
}) => {
  const t = I18N[profile.language];
  const tier = getTierForGrade(profile.grade);
  const subjects = getSubjectsForGrade(profile.grade);
  const today = todayDateString();

  // Strictly group doubts by subject so no subject ever receives another subject's questions
  const doubtsBySubject = useMemo(() => {
    const todayMap: Record<string, string[]> = {};
    const earlierMap: Record<string, string[]> = {};
    for (const subj of subjects) {
      todayMap[subj] = [];
      earlierMap[subj] = [];
    }

    for (const s of sessions) {
      const targetMap = s.date === today ? todayMap : earlierMap;
      for (let i = 0; i < s.messages.length; i++) {
        const msg = s.messages[i];
        if (msg.role !== 'assistant' || msg.isError) continue;
        const matchedSubj = normalizeSubject(msg.subject, subjects);
        if (!matchedSubj) continue;

        let questionText = msg.originalQuestion?.trim() || '';
        if (!questionText) {
          // Fallback to the immediately preceding user message in the same thread
          for (let j = i - 1; j >= 0; j--) {
            if (s.messages[j].role === 'user' && s.messages[j].text.trim()) {
              questionText = s.messages[j].text.trim();
              break;
            }
          }
        }
        if (questionText) {
          targetMap[matchedSubj].push(questionText);
        }
      }
    }

    const dedupe = (arr: string[]) => Array.from(new Set(arr)).slice(0, 8);
    const result: Record<string, string[]> = {};
    for (const subj of subjects) {
      const todayList = dedupe(todayMap[subj]);
      const earlierList = dedupe(earlierMap[subj]);
      result[subj] = todayList.length > 0 ? todayList : earlierList;
    }
    return result;
  }, [sessions, subjects, today]);

  const [selectedSubject, setSelectedSubject] = useState<string | null>(null);
  const [quiz, setQuiz] = useState<QuizData | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [currentIdx, setCurrentIdx] = useState(0);
  const [chosenOption, setChosenOption] = useState<number | null>(null);
  const [correctCount, setCorrectCount] = useState(0);
  const [finished, setFinished] = useState(false);

  const startQuizForSubject = async (subject: string) => {
    const subjectDoubts = doubtsBySubject[subject] || [];
    setSelectedSubject(subject);
    setError('');
    setQuiz(null);
    setCurrentIdx(0);
    setChosenOption(null);
    setCorrectCount(0);
    setFinished(false);

    // Strictly 0 questions if no doubts were asked in this subject
    if (subjectDoubts.length === 0) {
      setLoading(false);
      return;
    }

    setLoading(true);
    try {
      const res = await fetch('/api/quiz/generate', {
        method: 'POST',
        headers: {'Content-Type': 'application/json'},
        body: JSON.stringify({
          subject,
          grade: profile.grade,
          language: profile.language,
          doubts: subjectDoubts,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        setError(data.error || 'Could not load quiz questions right now.');
        return;
      }
      setQuiz(data as QuizData);
    } catch {
      setError('Unable to reach quiz service. Check your connection and try again.');
    } finally {
      setLoading(false);
    }
  };

  const activeQuestion = quiz?.questions[currentIdx];

  const handleAnswer = (optIndex: number) => {
    if (chosenOption !== null || !activeQuestion) return;
    setChosenOption(optIndex);
    const isCorrect = optIndex === activeQuestion.correctIndex;
    if (selectedSubject) {
      const topicLabel = doubtsBySubject[selectedSubject]?.[0]?.slice(0, 48) || selectedSubject;
      onRecordAttempt?.(selectedSubject, topicLabel, isCorrect);
    }
    if (isCorrect) {
      setCorrectCount((c) => c + 1);
      onAwardPoints(10, '+10 points for a correct answer');
    }
  };

  const handleNext = () => {
    if (!quiz) return;
    if (currentIdx < quiz.questions.length - 1) {
      setCurrentIdx((i) => i + 1);
      setChosenOption(null);
    } else {
      setFinished(true);
    }
  };

  const selectedCount = selectedSubject ? (doubtsBySubject[selectedSubject]?.length || 0) : 0;

  return (
    <div className="max-w-3xl mx-auto w-full px-4 sm:px-6 py-8 space-y-6">
      <div>
        <h1 className="font-display text-2xl sm:text-3xl font-bold text-[var(--ink)]">{t.quickQuiz}</h1>
        <p className="text-sm text-[var(--ink-soft)] mt-1">
          Class {profile.grade} · {profile.language} · {t.quizEarnNote}
        </p>
      </div>

      {/* Subject-wise cards with distinct colored icons and question count */}
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
        {subjects.map((subject) => {
          const isActive = selectedSubject === subject;
          const hasQuestions = (doubtsBySubject[subject]?.length || 0) > 0;
          return (
            <button
              key={subject}
              type="button"
              disabled={loading}
              onClick={() => void startQuizForSubject(subject)}
              className={`flex items-center gap-3.5 p-4 text-left border rounded-[var(--radius-card)] cursor-pointer transition-all tier1-bounce disabled:opacity-70 ${
                isActive
                  ? 'bg-[var(--accent-soft)] border-[var(--accent)] shadow-sm'
                  : 'bg-[var(--surface)] border-[var(--border)] hover:border-[var(--accent)]'
              } ${!hasQuestions ? 'opacity-75' : ''}`}
            >
              <SubjectIcon subject={subject} tier={tier} size="md" />
              <div className="min-w-0">
                <div className="font-display font-semibold text-sm text-[var(--ink)] truncate">
                  {subject}
                </div>
                <div className="text-xs text-[var(--ink-soft)] mt-0.5 tabular-nums">
                  {hasQuestions ? '4 questions' : '0 questions'}
                </div>
              </div>
            </button>
          );
        })}
      </div>

      {!loading && selectedSubject && selectedCount === 0 && (
        <div className="p-8 text-center bg-[var(--surface)] border border-[var(--border)] rounded-[var(--radius-card)] space-y-2 animate-fade-up">
          <div className="font-display text-lg font-semibold text-[var(--ink)]">
            0 questions in {selectedSubject}
          </div>
          <p className="text-sm text-[var(--ink-soft)]">
            Ask a {selectedSubject} question in chat first to unlock questions for this subject.
          </p>
        </div>
      )}

      {loading && (
        <div className="py-12 flex flex-col items-center justify-center gap-3 bg-[var(--surface)] border border-[var(--border)] rounded-[var(--radius-card)]">
          <Loader2 className="h-6 w-6 animate-spin text-[var(--accent)]" />
          <p className="text-sm text-[var(--ink-soft)]">Preparing your quiz...</p>
        </div>
      )}

      {error && (
        <div className="p-4 bg-red-50 dark:bg-red-950/35 border border-red-200 dark:border-red-900/50 text-red-700 dark:text-red-300 text-sm rounded-[var(--radius-card)]">
          {error}
        </div>
      )}

      {!loading && quiz && !finished && activeQuestion && (
        <div className="p-6 bg-[var(--surface)] border border-[var(--border)] rounded-[var(--radius-card)] space-y-5 animate-fade-up">
          <div className="flex items-center justify-between text-xs text-[var(--ink-soft)] font-mono tabular-nums">
            <span>
              Question {currentIdx + 1} / {quiz.questions.length}
            </span>
            <span>{correctCount * 10} pts earned</span>
          </div>

          <div className="scaled-text font-semibold text-[var(--ink)]">
            <MathText text={activeQuestion.question} />
          </div>

          <div className="space-y-2.5">
            {activeQuestion.options.map((opt, idx) => {
              const isSelected = chosenOption === idx;
              const isCorrect = idx === activeQuestion.correctIndex;
              const showOutcome = chosenOption !== null;

              let style =
                'bg-[var(--surface-subtle)] border-[var(--border)] text-[var(--ink)] hover:border-[var(--accent)]';
              if (showOutcome && isCorrect) {
                style =
                  'bg-emerald-50 dark:bg-emerald-950/40 border-emerald-500 text-emerald-900 dark:text-emerald-200';
              } else if (showOutcome && isSelected && !isCorrect) {
                style = 'bg-red-50 dark:bg-red-950/40 border-red-400 text-red-900 dark:text-red-200';
              }

              return (
                <button
                  key={idx}
                  type="button"
                  disabled={showOutcome}
                  onClick={() => handleAnswer(idx)}
                  className={`w-full flex items-center justify-between gap-3 px-4 py-3 text-left text-sm font-medium border rounded-[var(--radius-btn)] cursor-pointer transition-colors disabled:cursor-default ${style}`}
                >
                  <span>
                    <MathText text={opt} />
                  </span>
                  {showOutcome && isCorrect && <CheckCircle2 className="h-5 w-5 text-emerald-600 shrink-0" />}
                  {showOutcome && isSelected && !isCorrect && <XCircle className="h-5 w-5 text-red-500 shrink-0" />}
                </button>
              );
            })}
          </div>

          {chosenOption !== null && (
            <div className="pt-4 border-t border-[var(--border)] space-y-4">
              <div className="text-sm text-[var(--ink-muted)] leading-relaxed">
                <strong className="text-[var(--ink)]">
                  {chosenOption === activeQuestion.correctIndex ? 'Correct! (+10 pts) ' : 'Not quite: '}
                </strong>
                <MathText text={activeQuestion.explanation} className="inline" />
              </div>
              <button
                type="button"
                onClick={handleNext}
                className="px-5 py-2.5 bg-[var(--accent)] hover:bg-[var(--accent-hover)] text-[var(--accent-ink)] text-sm font-semibold rounded-[var(--radius-btn)] cursor-pointer transition-colors"
              >
                {currentIdx < quiz.questions.length - 1 ? 'Next Question' : 'See Results'}
              </button>
            </div>
          )}
        </div>
      )}

      {finished && quiz && (
        <div className="p-8 text-center bg-[var(--surface)] border border-[var(--border)] rounded-[var(--radius-card)] space-y-4 animate-fade-up">
          <div className="font-display text-3xl font-bold text-[var(--ink)] tabular-nums">
            {correctCount} / {quiz.questions.length} Correct
          </div>
          <p className="text-sm text-[var(--ink-muted)]">
            You earned <strong className="text-[var(--ink)]">+{correctCount * 10} {t.pointsWord}</strong> in this quiz.
          </p>
          <button
            type="button"
            onClick={() => selectedSubject && void startQuizForSubject(selectedSubject)}
            className="inline-flex items-center gap-2 px-5 py-2.5 bg-[var(--accent)] hover:bg-[var(--accent-hover)] text-[var(--accent-ink)] text-sm font-semibold rounded-[var(--radius-btn)] cursor-pointer transition-colors"
          >
            <RefreshCw className="h-4 w-4" />
            <span>Try Again</span>
          </button>
        </div>
      )}
    </div>
  );
};
