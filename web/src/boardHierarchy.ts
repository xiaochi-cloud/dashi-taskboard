import type { Task, TaskStatus } from "./types";

export interface BoardIssue {
  task: Task;
  children: BoardIssue[];
  ancestors: Task[];
  status: TaskStatus;
  total: number;
  completed: number;
  awaitingReview: number;
}

export function displayedIssueStatus(issues: ReadonlyMap<string, BoardIssue>, task: Task) {
  return issues.get(task.id)?.status ?? task.status;
}

export function buildBoardHierarchy(tasks: Task[], referenceTasks: Task[]) {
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

  function build(task: Task, ancestors: Task[]): BoardIssue {
    const existing = issues.get(task.id);
    if (existing) return existing;
    const children = (childrenByParent.get(task.id) ?? [])
      .filter((child) => !task.archivedAt || child.archivedAt)
      .map((child) => build(child, [...ancestors, task]));
    const effectiveChildren = children.filter((child) => child.status !== "canceled");
    const total = effectiveChildren.reduce((sum, child) => sum + (child.children.length ? child.total : 1), 0);
    const completed = effectiveChildren.reduce((sum, child) => sum
      + (child.children.length ? child.completed : Number(child.status === "done")), 0);
    const awaitingReview = effectiveChildren.reduce((sum, child) => sum
      + (child.children.length ? child.awaitingReview : Number(child.status === "in_review")), 0);
    const isRoot = !activeIds.has(task.relations.parent?.id ?? "");
    let status = task.status;
    if (total > 0 && status !== "canceled" && status !== "blocked") {
      if (completed === total) status = status === "done" || !isRoot ? "done" : "in_review";
      else if (!["backlog", "todo"].includes(status)
        || effectiveChildren.some((child) => !["backlog", "todo"].includes(child.status))
      ) status = "in_progress";
    }
    const issue = { task, children, ancestors, status, total, completed, awaitingReview };
    issues.set(task.id, issue);
    return issue;
  }

  const roots = tasks.filter((task) => !activeIds.has(task.relations.parent?.id ?? "")).map((task) => build(task, []));
  return {
    issues,
    roots,
  };
}
