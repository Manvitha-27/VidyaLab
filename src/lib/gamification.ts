import {getTierForGrade, type GradeTier} from '../types/app';

export interface MilestoneBadge {
  name: string;
  icon: string;
  minPoints: number;
  maxPoints: number | null; // null = 3000+
  rangeLabel: string;
}

export const TIER_MILESTONES: Record<GradeTier, MilestoneBadge[]> = {
  tier1: [
    {name: 'Rising Star', icon: '⭐', minPoints: 0, maxPoints: 249, rangeLabel: '0–249'},
    {name: 'Super Star', icon: '🌟', minPoints: 250, maxPoints: 749, rangeLabel: '250–749'},
    {name: 'Mega Star', icon: '✨', minPoints: 750, maxPoints: 1499, rangeLabel: '750–1,499'},
    {name: 'Royal Star', icon: '👑', minPoints: 1500, maxPoints: 2999, rangeLabel: '1,500–2,999'},
    {name: 'Galaxy Champion', icon: '🚀', minPoints: 3000, maxPoints: null, rangeLabel: '3,000+'},
  ],
  tier2: [
    {name: 'Bronze Explorer', icon: '🥉', minPoints: 0, maxPoints: 249, rangeLabel: '0–249'},
    {name: 'Silver Explorer', icon: '🥈', minPoints: 250, maxPoints: 749, rangeLabel: '250–749'},
    {name: 'Gold Explorer', icon: '🥇', minPoints: 750, maxPoints: 1499, rangeLabel: '750–1,499'},
    {name: 'Platinum Explorer', icon: '💎', minPoints: 1500, maxPoints: 2999, rangeLabel: '1,500–2,999'},
    {name: 'Diamond Explorer', icon: '🏆', minPoints: 3000, maxPoints: null, rangeLabel: '3,000+'},
  ],
  tier3: [
    {name: 'Bronze Scholar', icon: '🥉', minPoints: 0, maxPoints: 249, rangeLabel: '0–249'},
    {name: 'Silver Scholar', icon: '🥈', minPoints: 250, maxPoints: 749, rangeLabel: '250–749'},
    {name: 'Gold Scholar', icon: '🥇', minPoints: 750, maxPoints: 1499, rangeLabel: '750–1,499'},
    {name: 'Platinum Scholar', icon: '💎', minPoints: 1500, maxPoints: 2999, rangeLabel: '1,500–2,999'},
    {name: 'Diamond Scholar', icon: '🏆', minPoints: 3000, maxPoints: null, rangeLabel: '3,000+'},
  ],
};

export interface BadgeProgress {
  badges: MilestoneBadge[];
  current: MilestoneBadge;
  currentIndex: number;
  next: MilestoneBadge | null;
  progressPct: number;
  pointsRemaining: number;
  remainingLabel: string;
}

export function getBadgeProgress(grade: number, points: number): BadgeProgress {
  const safePoints = Math.max(0, Math.floor(Number.isFinite(points) ? points : 0));
  const tier = getTierForGrade(grade);
  const badges = TIER_MILESTONES[tier];

  let currentIndex = 0;
  for (let i = 0; i < badges.length; i++) {
    if (safePoints >= badges[i].minPoints) {
      currentIndex = i;
    }
  }

  const current = badges[currentIndex];
  const next = currentIndex < badges.length - 1 ? badges[currentIndex + 1] : null;

  if (!next) {
    return {
      badges,
      current,
      currentIndex,
      next: null,
      progressPct: 100,
      pointsRemaining: 0,
      remainingLabel: 'Maximum tier unlocked!',
    };
  }

  const span = Math.max(1, next.minPoints - current.minPoints);
  const earnedInTier = Math.max(0, safePoints - current.minPoints);
  const progressPct = Math.min(100, Math.max(0, Math.round((earnedInTier / span) * 100)));
  const pointsRemaining = Math.max(0, next.minPoints - safePoints);

  return {
    badges,
    current,
    currentIndex,
    next,
    progressPct,
    pointsRemaining,
    remainingLabel: `${pointsRemaining.toLocaleString()} more points to reach ${next.name}!`,
  };
}
