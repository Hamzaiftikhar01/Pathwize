import type { EngineScheme } from '../shared/types.ts';

export interface PrereqGraph {
  /** prerequisite -> courses that depend on it */
  successors: Map<string, string[]>;
  /** course -> direct prerequisite codes */
  predecessors: Map<string, string[]>;
  nodes: string[];
}

export function buildGraph(scheme: EngineScheme): PrereqGraph {
  const nodes = Object.keys(scheme.courses).sort();
  const successors = new Map<string, Set<string>>();
  const predecessors = new Map<string, Set<string>>();

  for (const code of nodes) {
    successors.set(code, new Set());
    predecessors.set(code, new Set());
  }

  for (const code of nodes) {
    const course = scheme.courses[code];
    for (const group of course.prereqs) {
      for (const reqCode of group) {
        if (!successors.has(reqCode)) {
          successors.set(reqCode, new Set());
        }
        successors.get(reqCode)!.add(code);
        predecessors.get(code)!.add(reqCode);
      }
    }
  }

  const sortedSuccessors = new Map<string, string[]>();
  const sortedPredecessors = new Map<string, string[]>();
  for (const [k, set] of successors.entries()) {
    sortedSuccessors.set(k, Array.from(set).sort());
  }
  for (const [k, set] of predecessors.entries()) {
    sortedPredecessors.set(k, Array.from(set).sort());
  }

  return {
    successors: sortedSuccessors,
    predecessors: sortedPredecessors,
    nodes,
  };
}

/**
 * White (0) / Grey (1) / Black (2) DFS over prerequisite -> course edges.
 * Returns the cycle path e.g. ["A", "B", "A"] if a cycle exists, else null.
 */
export function findCycle(graph: PrereqGraph): string[] | null {
  const color = new Map<string, 0 | 1 | 2>();
  const stack: string[] = [];

  for (const node of graph.nodes) {
    color.set(node, 0);
  }

  const dfs = (u: string): string[] | null => {
    color.set(u, 1);
    stack.push(u);

    const nexts = graph.successors.get(u) ?? [];
    for (const v of nexts) {
      const state = color.get(v) ?? 0;
      if (state === 1) {
        const startIdx = stack.indexOf(v);
        return [...stack.slice(startIdx), v];
      }
      if (state === 0) {
        const found = dfs(v);
        if (found) return found;
      }
    }

    stack.pop();
    color.set(u, 2);
    return null;
  };

  for (const node of graph.nodes) {
    if (color.get(node) === 0) {
      const cycle = dfs(node);
      if (cycle) return cycle;
    }
  }

  return null;
}

/**
 * Memoised chainHeight(c): number of terms needed after c (0 if leaf, else 1 + max successor height).
 */
export function computeChainHeights(graph: PrereqGraph): Map<string, number> {
  const memo = new Map<string, number>();
  const visiting = new Set<string>();

  const height = (code: string): number => {
    const cached = memo.get(code);
    if (cached !== undefined) return cached;
    if (visiting.has(code)) return 0; // Guard against malformed cyclic graphs

    visiting.add(code);
    const succs = graph.successors.get(code) ?? [];
    let maxSucc = -1;
    for (const s of succs) {
      const h = height(s);
      if (h > maxSucc) maxSucc = h;
    }
    visiting.delete(code);

    const result = maxSucc === -1 ? 0 : 1 + maxSucc;
    memo.set(code, result);
    return result;
  };

  for (const node of graph.nodes) {
    height(node);
  }

  return memo;
}

export function chainHeight(graph: PrereqGraph, courseCode: string): number {
  return computeChainHeights(graph).get(courseCode) ?? 0;
}

/**
 * Returns all transitive successors of courseCode sorted alphabetically.
 */
export function descendants(graph: PrereqGraph, courseCode: string): string[] {
  const visited = new Set<string>();
  const queue: string[] = [...(graph.successors.get(courseCode) ?? [])];

  while (queue.length > 0) {
    const curr = queue.shift()!;
    if (visited.has(curr) || curr === courseCode) continue;
    visited.add(curr);
    for (const next of graph.successors.get(curr) ?? []) {
      if (!visited.has(next)) {
        queue.push(next);
      }
    }
  }

  return Array.from(visited).sort();
}

/**
 * Finds shortest prerequisite path from rootCode to targetCode (inclusive).
 */
export function shortestDependencyChain(
  graph: PrereqGraph,
  rootCode: string,
  targetCode: string
): string[] {
  if (rootCode === targetCode) return [rootCode];
  const queue: string[][] = [[rootCode]];
  const visited = new Set<string>([rootCode]);

  while (queue.length > 0) {
    const path = queue.shift()!;
    const last = path[path.length - 1];
    for (const next of graph.successors.get(last) ?? []) {
      if (next === targetCode) {
        return [...path, next];
      }
      if (!visited.has(next)) {
        visited.add(next);
        queue.push([...path, next]);
      }
    }
  }
  return [rootCode, targetCode];
}

/**
 * Returns all transitive prerequisites of courseCode.
 */
export function ancestors(graph: PrereqGraph, courseCode: string): string[] {
  const visited = new Set<string>();
  const queue: string[] = [...(graph.predecessors.get(courseCode) ?? [])];

  while (queue.length > 0) {
    const curr = queue.shift()!;
    if (visited.has(curr) || curr === courseCode) continue;
    visited.add(curr);
    for (const prev of graph.predecessors.get(curr) ?? []) {
      if (!visited.has(prev)) {
        queue.push(prev);
      }
    }
  }

  return Array.from(visited).sort();
}
