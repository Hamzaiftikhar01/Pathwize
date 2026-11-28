import type {
  EngineAttempt,
  EngineScheme,
  RequiredSetResult,
  StudentContext,
} from '../shared/types.ts';
import { ancestors, buildGraph, computeChainHeights } from './graph.ts';
import { isConditionApplicable } from './prereq.ts';

export function computeRequiredSet(
  scheme: EngineScheme,
  attempts: readonly EngineAttempt[],
  context: StudentContext,
  lockedCourses: ReadonlySet<string> = new Set()
): RequiredSetResult {
  const graph = buildGraph(scheme);
  const heights = computeChainHeights(graph);

  const passedOrInProgress = new Set<string>();
  for (const a of attempts) {
    if (a.status === 'PASSED' || a.status === 'IN_PROGRESS') {
      passedOrInProgress.add(a.courseCode);
    }
  }

  const requiredSet = new Set<string>();
  const assumedPicks: Record<string, string[]> = {};

  // 1. All applicable ALL-category courses
  for (const cat of scheme.categories) {
    if (!isConditionApplicable(cat.condition, context)) continue;
    if (cat.rule === 'ALL') {
      for (const code of cat.courses) {
        const course = scheme.courses[code];
        if (course && isConditionApplicable(course.condition, context)) {
          requiredSet.add(code);
        }
      }
    }
  }

  // Compute all prerequisites needed by ALL-category courses (forces e.g. MTH104 for MTH105)
  const neededByRequired = new Set<string>();
  for (const code of requiredSet) {
    for (const anc of ancestors(graph, code)) {
      neededByRequired.add(anc);
    }
  }

  // 2. For each applicable CHOOSE_N category
  for (const cat of scheme.categories) {
    if (!isConditionApplicable(cat.condition, context)) continue;
    if (cat.rule !== 'CHOOSE_N' || !cat.choose) continue;

    const applicableCourses = cat.courses.filter((code) => {
      const c = scheme.courses[code];
      return c !== undefined && isConditionApplicable(c.condition, context);
    });

    const alreadyTaken = applicableCourses.filter((code) => passedOrInProgress.has(code));
    for (const code of alreadyTaken) {
      requiredSet.add(code);
    }

    const remainingNeeded = Math.max(0, cat.choose - alreadyTaken.length);
    if (remainingNeeded > 0) {
      const candidates = applicableCourses
        .filter((code) => !passedOrInProgress.has(code))
        .sort((a, b) => {
          // 1. Locked in student's saved plan
          const aLocked = lockedCourses.has(a) ? 0 : 1;
          const bLocked = lockedCourses.has(b) ? 0 : 1;
          if (aLocked !== bLocked) return aLocked - bLocked;

          // 2. Needed as prerequisite of a required course (e.g. MTH104 for MTH105)
          const aNeeded = neededByRequired.has(a) ? 0 : 1;
          const bNeeded = neededByRequired.has(b) ? 0 : 1;
          if (aNeeded !== bNeeded) return aNeeded - bNeeded;

          // 3. Lowest chainHeight
          const aHeight = heights.get(a) ?? 0;
          const bHeight = heights.get(b) ?? 0;
          if (aHeight !== bHeight) return aHeight - bHeight;

          // 4. Lowest code alphabetically
          return a.localeCompare(b);
        });

      const picks = candidates.slice(0, remainingNeeded);
      assumedPicks[cat.key] = picks;
      for (const pick of picks) {
        requiredSet.add(pick);
      }
    }
  }

  return {
    required: Array.from(requiredSet).sort(),
    assumedPicks,
  };
}
