import type { AgentRef, WorkspaceRef } from "@getpaseo/plugin/client";

interface AgentGroup {
  readonly key: string;
  readonly items: readonly AgentRef[];
}

/** Compare two host-scoped workspace refs or keys so same-ID workspaces on different hosts stay distinct. */
export function sameWorkspaceRef(
  left: Pick<WorkspaceRef, "hostId" | "id" | "key"> | string | undefined,
  right: Pick<WorkspaceRef, "hostId" | "id" | "key"> | string | undefined,
): boolean {
  if (!left || !right) return false;
  if (typeof left === "string" || typeof right === "string") return left === right;
  if (left.key && right.key) return left.key === right.key;
  return left.hostId === right.hostId && left.id === right.id;
}

/**
 * Build sidebar agent relationships from host-scoped workspace (`w:<workspaceRef.key>`) and
 * parent (`a:<agentRef.key>`) groups.
 *
 * Follows Paseo's workspace-root policy: any agent whose ancestor chain stays within the same
 * host-scoped workspace is an in-workspace tab and is excluded from sidebar lists, counts,
 * rails, and navigation. Cross-workspace children (including those spawned from in-workspace
 * tabs, or same workspace ID on another host) link up to the ancestor's visible workspace root.
 * If a parent is not in the visible set, no link is fabricated.
 */
export function agentRelationships(groups: readonly AgentGroup[]) {
  const rawAgents = new Map<string, AgentRef>();
  const rawWorkspaces = new Map<string, string>();
  const rawByWorkspace = new Map<string, readonly AgentRef[]>();
  for (const group of groups) {
    if (!group.key.startsWith("w:")) continue;
    const key = group.key.slice(2);
    rawByWorkspace.set(key, group.items);
    for (const agent of group.items) {
      rawAgents.set(agent.key, agent);
      rawWorkspaces.set(agent.key, key);
    }
  }

  const rawParents = new Map<string, AgentRef>();
  for (const group of groups) {
    if (!group.key.startsWith("a:")) continue;
    const parent = rawAgents.get(group.key.slice(2));
    if (!parent) continue;
    for (const child of group.items) {
      if (child.key === parent.key || !rawAgents.has(child.key)) continue;
      rawParents.set(child.key, parent);
    }
  }

  // Transitive same-workspace closure (cycle-safe): walk up `rawParents` while staying in the
  // same workspace to identify in-workspace tabs (`excluded`) and map every agent (visible root
  // or hidden tab) to its visible workspace root (`rootOf`).
  const excluded = new Set<string>();
  const rootOf = new Map<string, AgentRef>();
  const resolveWorkspaceRoot = (startKey: string): AgentRef => {
    const cached = rootOf.get(startKey);
    if (cached) return cached;
    const ws = rawWorkspaces.get(startKey);
    const visited = new Set<string>([startKey]);
    let curKey = startKey;
    let cyclic = false;
    while (true) {
      const parent = rawParents.get(curKey);
      if (!parent || !sameWorkspaceRef(ws, rawWorkspaces.get(parent.key))) break;
      if (visited.has(parent.key)) {
        cyclic = true;
        break;
      }
      visited.add(parent.key);
      curKey = parent.key;
    }
    const root = rawAgents.get(cyclic ? startKey : curKey)!;
    rootOf.set(startKey, root);
    if (!cyclic && root.key !== startKey) excluded.add(startKey);
    return root;
  };
  for (const agentKey of rawAgents.keys()) {
    resolveWorkspaceRoot(agentKey);
  }

  const agents = new Map<string, AgentRef>();
  const workspaces = new Map<string, string>();
  const byWorkspace = new Map<string, readonly AgentRef[]>();
  for (const [workspaceKey, items] of rawByWorkspace) {
    const roots = items.filter((agent) => !excluded.has(agent.key));
    if (roots.length) byWorkspace.set(workspaceKey, roots);
    for (const agent of roots) {
      agents.set(agent.key, agent);
      workspaces.set(agent.key, workspaceKey);
    }
  }

  const parents = new Map<string, AgentRef>();
  const children = new Map<string, AgentRef[]>();
  for (const [childKey, rawParent] of rawParents) {
    if (excluded.has(childKey)) continue;
    const child = agents.get(childKey);
    if (!child) continue;
    // If a cross-workspace child was spawned from an in-workspace tab, attach it to that tab's
    // visible workspace root.
    const parent = rootOf.get(rawParent.key) ?? rawParent;
    if (parent.key === childKey || !agents.has(parent.key)) continue;
    parents.set(childKey, parent);
    const siblings = children.get(parent.key);
    if (siblings) siblings.push(child);
    else children.set(parent.key, [child]);
  }

  return { agents, workspaces, byWorkspace, parents, children, rootOf };
}

export type AgentRelationships = ReturnType<typeof agentRelationships>;

export interface RelationshipFamily {
  readonly parent: AgentRef;
  readonly children: readonly AgentRef[];
}

/** All visible cross-workspace parent-child families in deterministic order. */
export function relationshipFamilies(relationships: AgentRelationships): RelationshipFamily[] {
  const families: RelationshipFamily[] = [];
  for (const [parentKey, children] of relationships.children) {
    if (!children.length) continue;
    const parent = relationships.agents.get(parentKey);
    if (parent) families.push({ parent, children });
  }
  return families;
}

/** Show the selected agent's parent and siblings, or its own children if it is a root. */
export function activeFamily(relationships: AgentRelationships, key: string | null): RelationshipFamily | null {
  if (!key) return null;
  const resolvedKey = relationships.rootOf.get(key)?.key ?? key;
  if (!relationships.agents.has(resolvedKey)) return null;
  const parent = relationships.parents.get(resolvedKey) ?? relationships.agents.get(resolvedKey);
  const children = parent && relationships.children.get(parent.key);
  return parent && children?.length ? { parent, children } : null;
}

/** Maximum ancestor guide slots actually rendered by `TreeGuides` (4 indent levels -> 3 guides). */
const MAX_GUIDE_LEVELS = 3;
const EMPTY_GUIDES: readonly boolean[] = [];

export interface RelationshipRow {
  readonly agent: AgentRef;
  readonly depth: number;
  readonly last: boolean;
  /** Up to `MAX_GUIDE_LEVELS` ancestor guide flags needed by `TreeGuides`. */
  readonly guides: readonly boolean[];
}

/**
 * Flatten the tree for rendering with an explicit iterative stack, surviving stale/cyclic links
 * and arbitrarily deep chains without stack overflow or quadratic guide array copying. `compare`
 * orders the roots and each family's children alike; without it, the model's order is kept.
 */
export function relationshipRows(
  relationships: AgentRelationships,
  compare?: (left: AgentRef, right: AgentRef) => number,
): RelationshipRow[] {
  const sorted = (agents: readonly AgentRef[]) => (compare ? [...agents].sort(compare) : agents);
  const rows: RelationshipRow[] = [];
  const seen = new Set<string>();

  const visitAll = (starts: readonly AgentRef[]) => {
    for (const start of starts) {
      if (seen.has(start.key)) continue;
      const stack: RelationshipRow[] = [{ agent: start, depth: 0, last: true, guides: EMPTY_GUIDES }];
      while (stack.length > 0) {
        const frame = stack.pop()!;
        if (seen.has(frame.agent.key)) continue;
        seen.add(frame.agent.key);
        rows.push(frame);
        const rawChildren = relationships.children.get(frame.agent.key);
        if (!rawChildren?.length) continue;
        const children = sorted(rawChildren);
        const nextGuides =
          frame.depth === 0 || frame.guides.length >= MAX_GUIDE_LEVELS
            ? frame.guides
            : [...frame.guides, !frame.last];
        for (let index = children.length - 1; index >= 0; index--) {
          const child = children[index]!;
          if (seen.has(child.key)) continue;
          stack.push({
            agent: child,
            depth: frame.depth + 1,
            last: index === children.length - 1,
            guides: nextGuides,
          });
        }
      }
    }
  };

  const roots: AgentRef[] = [];
  for (const agent of relationships.agents.values()) {
    if (!relationships.parents.has(agent.key)) roots.push(agent);
  }
  visitAll(sorted(roots));
  // Stale or inconsistent parent links must not hide an agent or loop forever.
  visitAll([...relationships.agents.values()]);
  return rows;
}
