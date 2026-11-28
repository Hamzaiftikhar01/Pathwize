import type { Season, Term } from '../shared/types.ts';

const SEASON_ORDER: Record<Season, number> = {
  SPRING: 0,
  SUMMER: 1,
  FALL: 2,
};

export function compareTerms(a: Term, b: Term): number {
  if (a.year !== b.year) {
    return a.year - b.year;
  }
  return SEASON_ORDER[a.season] - SEASON_ORDER[b.season];
}

export function isSameTerm(a: Term, b: Term): boolean {
  return a.year === b.year && a.season === b.season;
}

export function formatTermKey(term: Term): string {
  return `${term.season}-${term.year}`;
}

export function formatTermLabel(term: Term): string {
  const label =
    term.season === 'FALL' ? 'Fall' : term.season === 'SPRING' ? 'Spring' : 'Summer';
  return `${label} ${term.year}`;
}

export function parseTermKey(key: string): Term | null {
  const match = /^(FALL|SPRING|SUMMER)-(\d{4})$/i.exec(key.trim());
  if (!match) return null;
  return {
    season: match[1].toUpperCase() as Season,
    year: Number(match[2]),
  };
}

export function nextTerm(term: Term, includeSummer = false): Term {
  if (term.season === 'SPRING') {
    return includeSummer
      ? { season: 'SUMMER', year: term.year }
      : { season: 'FALL', year: term.year };
  }
  if (term.season === 'SUMMER') {
    return { season: 'FALL', year: term.year };
  }
  return { season: 'SPRING', year: term.year + 1 };
}

function regularSlot(term: Term): number {
  // Maps each regular semester to a sequential integer:
  // SPRING Y -> 2*Y, FALL Y -> 2*Y + 1.
  // SUMMER Y sits between SPRING Y and FALL Y; we treat it as SPRING Y slot
  // so moving SPRING Y -> FALL Y is +1 regular term and FALL Y -> SPRING Y+1 is +1.
  return term.year * 2 + (term.season === 'FALL' ? 1 : 0);
}

export function regularTermsBetween(from: Term, to: Term): number {
  return regularSlot(to) - regularSlot(from);
}
