import React, {useMemo, useState} from 'react';
import {
  ArrowRight,
  FlaskConical,
  Search,
  Sparkles,
  X,
} from 'lucide-react';
import type {LabData, StudentProfile} from '../types/app';
import {getSubjectsForGrade, getTierForGrade} from '../types/app';
import {
  getInteractiveLabsForGrade,
  type CatalogLabEntry,
} from '../data/interactiveLabsCatalog';
import {SubjectIcon} from './TierIcons';
import {InteractiveLabView} from './InteractiveLabView';

interface InteractiveLabsHubProps {
  profile: StudentProfile;
  savedLabs?: LabData[];
}

function getSubjectAccentBar(subject: string): string {
  const s = subject.toLowerCase();
  if (s.includes('math')) return 'bg-blue-600';
  if (s.includes('phy')) return 'bg-teal-600';
  if (s.includes('chem')) return 'bg-violet-600';
  if (s.includes('sci')) return 'bg-emerald-600';
  if (s.includes('soc')) return 'bg-amber-600';
  return 'bg-[var(--accent)]';
}

function getSubjectTextColor(subject: string): string {
  const s = subject.toLowerCase();
  if (s.includes('math')) return 'text-blue-700 dark:text-blue-300';
  if (s.includes('phy')) return 'text-teal-700 dark:text-teal-300';
  if (s.includes('chem')) return 'text-violet-700 dark:text-violet-300';
  if (s.includes('sci')) return 'text-emerald-700 dark:text-emerald-300';
  if (s.includes('soc')) return 'text-amber-700 dark:text-amber-300';
  return 'text-[var(--accent)]';
}

function getLabTypeLabel(labType: LabData['labType']): string {
  switch (labType) {
    case 'math_graph':
      return 'Graph Lab';
    case 'counting_blocks':
      return 'Block Lab';
    case 'fraction_ratio':
      return 'Visual Lab';
    case 'physics_circuit':
      return 'Circuit Sim';
    case 'physics_motion':
      return 'Motion Sim';
    case 'chemistry_reaction':
      return 'Particle Sim';
    case 'science_cycle':
      return 'Cycle Explorer';
    default:
      return 'Interactive';
  }
}

export const InteractiveLabsHub: React.FC<InteractiveLabsHubProps> = ({
  profile,
  savedLabs = [],
}) => {
  const tier = getTierForGrade(profile.grade);
  const subjects = useMemo(() => getSubjectsForGrade(profile.grade), [profile.grade]);
  const catalogLabs = useMemo(() => getInteractiveLabsForGrade(profile.grade), [profile.grade]);

  const [selectedSubject, setSelectedSubject] = useState<string>('All');
  const [searchQuery, setSearchQuery] = useState('');
  const [activeLab, setActiveLab] = useState<LabData | null>(null);

  const normalizedQuery = searchQuery.trim().toLowerCase();

  const filteredLabs = useMemo(() => {
    return catalogLabs.filter((lab) => {
      const matchesSubject =
        selectedSubject === 'All' || lab.subject.toLowerCase() === selectedSubject.toLowerCase();
      if (!matchesSubject) return false;
      if (!normalizedQuery) return true;
      const haystack = `${lab.title} ${lab.summary} ${lab.subject} ${lab.topic} ${lab.categoryTag}`.toLowerCase();
      return haystack.includes(normalizedQuery);
    });
  }, [catalogLabs, selectedSubject, normalizedQuery]);

  const subjectCounts = useMemo(() => {
    const map: Record<string, number> = {All: catalogLabs.length};
    for (const s of subjects) {
      map[s] = catalogLabs.filter((l) => l.subject.toLowerCase() === s.toLowerCase()).length;
    }
    return map;
  }, [catalogLabs, subjects]);

  const sameSubjectLabs = useMemo(() => {
    if (!activeLab) return [];
    return catalogLabs.filter((l) => l.subject.toLowerCase() === activeLab.subject.toLowerCase());
  }, [activeLab, catalogLabs]);

  const userSavedDoubtLabs = useMemo(
    () => savedLabs.filter((l) => !l.isBuiltIn && l.grade === profile.grade).slice(0, 6),
    [savedLabs, profile.grade],
  );

  // When a lab is launched, render it right inside the same single Interactive Lab page
  if (activeLab) {
    return (
      <div className="max-w-7xl mx-auto px-4 sm:px-6 py-5 space-y-4">
        {/* Quick switcher strip for labs in the same subject */}
        {sameSubjectLabs.length > 1 && (
          <div className="flex items-center gap-2 overflow-x-auto pb-1">
            <span className="text-xs font-semibold text-[var(--ink-soft)] shrink-0 mr-1">
              {activeLab.subject} Labs:
            </span>
            {sameSubjectLabs.map((item) => {
              const isCurrent = item.id === activeLab.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => setActiveLab(item)}
                  className={`px-3 py-1.5 text-xs font-medium rounded-[var(--radius-btn)] border shrink-0 cursor-pointer transition-colors ${
                    isCurrent
                      ? 'bg-[var(--accent)] text-[var(--accent-ink)] border-[var(--accent)]'
                      : 'bg-[var(--surface)] text-[var(--ink-muted)] border-[var(--border)] hover:border-[var(--accent)] hover:text-[var(--ink)]'
                  }`}
                >
                  {item.title}
                </button>
              );
            })}
          </div>
        )}

        <InteractiveLabView
          key={activeLab.id}
          lab={activeLab}
          theme={profile.theme}
          embedded
          backLabel="All Interactive Labs"
          onClose={() => setActiveLab(null)}
        />
      </div>
    );
  }

  // Group by subject when viewing All with no search filter so all 3 subjects shine clearly
  const showGrouped = selectedSubject === 'All' && !normalizedQuery;

  const renderLabCard = (lab: CatalogLabEntry) => (
    <button
      key={lab.id}
      type="button"
      onClick={() => setActiveLab(lab)}
      className="group flex flex-col text-left bg-[var(--surface)] border border-[var(--border)] hover:border-[var(--accent)] rounded-[var(--radius-card)] overflow-hidden transition-all shadow-xs hover:shadow-md cursor-pointer tier1-bounce"
    >
      <div className={`h-1 w-full ${getSubjectAccentBar(lab.subject)}`} />
      <div className="p-5 flex-1 flex flex-col gap-3">
        <div className="flex items-start justify-between gap-3">
          <div className="flex items-center gap-2.5 min-w-0">
            <SubjectIcon subject={lab.subject} tier={tier} size="sm" />
            <div className="min-w-0">
              <div className={`text-xs font-semibold ${getSubjectTextColor(lab.subject)}`}>
                {lab.subject}
              </div>
              <div className="text-[11px] text-[var(--ink-soft)] truncate">
                {lab.categoryTag} · {getLabTypeLabel(lab.labType)}
              </div>
            </div>
          </div>
        </div>

        <div className="space-y-1.5">
          <h3 className="font-display text-base font-bold text-[var(--ink)] group-hover:text-[var(--accent)] transition-colors leading-snug">
            {lab.title}
          </h3>
          <p className="text-xs text-[var(--ink-soft)] leading-relaxed line-clamp-2">
            {lab.summary}
          </p>
        </div>

        {lab.formulaPreview && (
          <div className="mt-auto px-3 py-2 rounded-[8px] bg-[var(--surface-subtle)] border border-[var(--border)] font-mono text-xs text-[var(--ink-muted)] truncate">
            {lab.formulaPreview}
          </div>
        )}

        <div className={`${lab.formulaPreview ? 'pt-1' : 'mt-auto pt-2'} flex items-center justify-between text-xs font-semibold text-[var(--accent)]`}>
          <span>Launch Lab</span>
          <ArrowRight className="h-3.5 w-3.5 transition-transform group-hover:translate-x-0.5" />
        </div>
      </div>
    </button>
  );

  return (
    <div className="max-w-7xl mx-auto px-4 sm:px-6 py-7 space-y-6">
      {/* Unified Visualizations Header */}
      <div className="bg-[var(--surface)] border border-[var(--border)] rounded-[var(--radius-card)] p-5 sm:p-6 flex flex-col lg:flex-row lg:items-center justify-between gap-5">
        <div className="space-y-1.5 max-w-2xl">
          <div className="inline-flex items-center gap-2 text-xs font-semibold text-[var(--accent)]">
            <FlaskConical className="h-4 w-4" />
            <span>Class {profile.grade} · Interactive Visualizations</span>
          </div>
          <h1 className="font-display text-2xl sm:text-3xl font-bold tracking-tight text-[var(--ink)]">
            Interactive Lab
          </h1>
          <p className="text-sm text-[var(--ink-soft)] leading-relaxed">
            Hands-on simulations and visual explorers for {subjects[0]}, {subjects[1]}, and {subjects[2]} — all in one workspace.
          </p>
        </div>

        <div className="relative w-full lg:w-72 shrink-0">
          <Search className="h-4 w-4 text-[var(--ink-soft)] absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
          <input
            type="text"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder="Search labs or topics..."
            aria-label="Search interactive labs"
            className="w-full pl-9 pr-8 py-2.5 text-sm bg-[var(--canvas)] border border-[var(--border-strong)] rounded-[var(--radius-input)] text-[var(--ink)] placeholder:text-[var(--ink-soft)] focus:outline-none focus:border-[var(--accent)] focus:ring-2 focus:ring-[var(--accent)]/15"
          />
          {searchQuery && (
            <button
              type="button"
              onClick={() => setSearchQuery('')}
              aria-label="Clear search"
              className="absolute right-2.5 top-1/2 -translate-y-1/2 text-[var(--ink-soft)] hover:text-[var(--ink)] cursor-pointer"
            >
              <X className="h-4 w-4" />
            </button>
          )}
        </div>
      </div>

      {/* Subject Filter Bar */}
      <div className="flex flex-wrap items-center gap-2 border-b border-[var(--border)] pb-3">
        {['All', ...subjects].map((subj) => {
          const isActive = selectedSubject === subj;
          const count = subjectCounts[subj] ?? 0;
          return (
            <button
              key={subj}
              type="button"
              onClick={() => setSelectedSubject(subj)}
              className={`inline-flex items-center gap-2 px-3.5 py-2 text-sm font-medium rounded-[var(--radius-btn)] border cursor-pointer transition-colors ${
                isActive
                  ? 'bg-[var(--accent)] text-[var(--accent-ink)] border-[var(--accent)] shadow-xs'
                  : 'bg-[var(--surface)] text-[var(--ink-muted)] border-[var(--border)] hover:border-[var(--accent)] hover:text-[var(--ink)]'
              }`}
            >
              <span>{subj === 'All' ? 'All Subjects' : subj}</span>
              <span
                className={`text-xs font-mono tabular-nums ${
                  isActive ? 'opacity-90' : 'text-[var(--ink-soft)]'
                }`}
              >
                {count}
              </span>
            </button>
          );
        })}
      </div>

      {/* Labs Grid: Grouped by subject when viewing All, or flat when filtered */}
      {showGrouped ? (
        <div className="space-y-8">
          {subjects.map((subject) => {
            const groupLabs = catalogLabs.filter(
              (l) => l.subject.toLowerCase() === subject.toLowerCase(),
            );
            return (
              <section key={subject} className="space-y-3.5">
                <div className="flex items-center justify-between gap-3">
                  <div className="flex items-center gap-2.5">
                    <SubjectIcon subject={subject} tier={tier} size="sm" />
                    <h2 className="font-display text-lg font-bold text-[var(--ink)]">
                      {subject}
                    </h2>
                    <span className="text-xs text-[var(--ink-soft)] font-mono">
                      {groupLabs.length} labs
                    </span>
                  </div>
                  <button
                    type="button"
                    onClick={() => setSelectedSubject(subject)}
                    className="text-xs font-semibold text-[var(--accent)] hover:underline cursor-pointer"
                  >
                    View {subject} only
                  </button>
                </div>

                <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-4 gap-4">
                  {groupLabs.map(renderLabCard)}
                </div>
              </section>
            );
          })}
        </div>
      ) : filteredLabs.length > 0 ? (
        <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4">
          {filteredLabs.map(renderLabCard)}
        </div>
      ) : (
        <div className="bg-[var(--surface)] border border-[var(--border)] rounded-[var(--radius-card)] p-10 text-center space-y-2">
          <div className="font-display text-base font-semibold text-[var(--ink)]">
            No matching interactive labs found
          </div>
          <p className="text-sm text-[var(--ink-soft)]">
            Try clearing your search or switching back to All Subjects.
          </p>
        </div>
      )}

      {/* Optional Saved Labs generated from the student's doubts */}
      {userSavedDoubtLabs.length > 0 && selectedSubject === 'All' && !normalizedQuery && (
        <section className="space-y-3.5 pt-2 border-t border-[var(--border)]">
          <div className="flex items-center gap-2">
            <Sparkles className="h-4 w-4 text-[var(--accent)]" />
            <h2 className="font-display text-base font-bold text-[var(--ink)]">
              Saved from Your Doubts
            </h2>
          </div>
          <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4">
            {userSavedDoubtLabs.map((lab) => (
              <button
                key={lab.id}
                type="button"
                onClick={() => setActiveLab(lab)}
                className="group flex flex-col text-left p-4 bg-[var(--surface)] border border-[var(--border)] hover:border-[var(--accent)] rounded-[var(--radius-card)] cursor-pointer transition-colors"
              >
                <div className="text-xs font-semibold text-[var(--ink-soft)]">
                  {lab.subject} · {lab.topic}
                </div>
                <div className="font-display text-sm font-bold text-[var(--ink)] group-hover:text-[var(--accent)] mt-1">
                  {lab.title}
                </div>
                <div className="text-xs text-[var(--ink-soft)] line-clamp-2 mt-1">
                  {lab.summary}
                </div>
              </button>
            ))}
          </div>
        </section>
      )}
    </div>
  );
};
