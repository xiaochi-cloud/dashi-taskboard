import type { Task, TaskStatus } from "./types";

export interface BoardIssue {
  task: Task;
  children: BoardIssue[];
  status: TaskStatus;
  total: number;
  completed: number;
  awaitingReview: number;
  reveal: boolean;
}

export function buildBoardHierarchy(
  tasks: Task[],
  referenceTasks: Task[],
  matches: (task: Task, status: TaskStatus) => boolean,
  revealMatches: boolean,
) {
  const activeIds = new Set(tasks.map((task) => task.id));
  const childrenByParent = new Map<string, Task[]>();
  for (const task of referenceTasks) {
    const parentId = task.relations.parent?.id;
    if (!parentId || (task.archivedAt && task.status !== "done")) continue;
    const children = childrenByParent.get(parentId) ?? [];
    children.push(task);
    childrenByParent.set(parentId, children);
  }
  const issues = new Map<string, BoardIssue>();

  function build(task: Task): BoardIssue {
    const existing = issues.get(task.id);
    if (existing) return existing;
    const children = (childrenByParent.get(task.id) ?? [])
      .filter((child) => !task.archivedAt || child.archivedAt)
      .map(build);
    const effectiveChildren = children.filter((child) => child.status !== "canceled");
    const total = effectiveChildren.reduce((sum, child) => sum + (child.children.length ? child.total : 1), 0);
    const completed = effectiveChildren.reduce((sum, child) => sum
      + (child.children.length ? child.completed : Number(child.status === "done")), 0);
    const awaitingReview = effectiveChildren.reduce((sum, child) => sum
      + (child.children.length ? child.awaitingReview : Number(child.status === "in_review")), 0);
    const isRoot = !activeIds.has(task.relations.parent?.id ?? "");
    let status = task.status;
    if (total > 0 && status !== "canceled") {
      if (completed === total) status = status === "done" || !isRoot ? "done" : "in_review";
      else if (status !== "blocked" && (
        !["backlog", "todo"].includes(status)
        || effectiveChildren.some((child) => !["backlog", "todo"].includes(child.status))
      )) status = "in_progress";
    }
    const reveal = revealMatches && children.some((child) => matches(child.task, child.status) || child.reveal);
    const issue = { task, children, status, total, completed, awaitingReview, reveal };
    issues.set(task.id, issue);
    return issue;
  }

  const roots = tasks.filter((task) => !activeIds.has(task.relations.parent?.id ?? "")).map(build);
  return {
    issues,
    roots: roots.filter(({ task, status, reveal }) => matches(task, status) || reveal),
  };
}
