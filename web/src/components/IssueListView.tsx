import { useState, type RefObject } from "react";
import { CODEX_AGENT_ACTOR, actorKey, assigneeTargetForActor, assigneeWorkflowHint } from "../actors";
import { displayedIssueStatus, type BoardIssue } from "../boardHierarchy";
import { taskPriorityLabel, taskStatusLabel, useTaskboardI18n } from "../i18n";
import { labelPresentation } from "../labels";
import type { TaskCardPresentation } from "../taskConversations";
import { TASK_PRIORITIES, type ActorIdentity, type Task, type TaskDraft, type TaskStatus } from "../types";
import { ActorAvatar } from "./ActorAvatar";
import { LinearIcon } from "./LinearIcon";
import { DueDateIcon, PriorityIcon, StatusIcon } from "./SemanticIcons";
import { TaskConversationMenu } from "./TaskConversationMenu";
import { TaskPropertyPicker } from "./TaskPropertyPicker";

const STATUS_ORDER: TaskStatus[] = ["in_progress", "in_review", "blocked", "todo", "backlog", "done", "canceled"];
export type IssueListScope = "all" | "mine" | "ai" | "todo" | "review";

interface IssueListViewProps {
  scrollRef: RefObject<HTMLDivElement | null>;
  tasks: Task[];
  hierarchy: ReadonlyMap<string, BoardIssue>;
  presentations: Record<string, TaskCardPresentation>;
  currentUser: ActorIdentity;
  hasActiveFilters: boolean;
  scope: IssueListScope;
  onScopeChange: (scope: IssueListScope) => void;
  collapsedStatuses: ReadonlySet<TaskStatus>;
  onToggleStatus: (status: TaskStatus) => void;
  onClearFilters: () => void;
  canClearFilters: boolean;
  canClaim: (task: Task) => boolean;
  onClaim: (task: Task) => Promise<boolean>;
  canDispatch: (task: Task) => boolean;
  onDispatch: (task: Task) => void;
  recoverableTaskIds: ReadonlySet<string>;
  onRecover: (task: Task) => Promise<void>;
  actionPending: boolean;
  onOpenTask: (task: Task) => void;
  onOpenConversation: (conversation: TaskCardPresentation["conversations"][number]) => void;
  onUpdate: (task: Task, changes: Partial<TaskDraft>) => Promise<Task>;
}

function createdDate(value: string, locale: string) {
  return new Intl.DateTimeFormat(locale, { month: "short", day: "numeric" }).format(new Date(value));
}

function calendarDate(value: string, locale: string) {
  return new Intl.DateTimeFormat(locale, { month: "numeric", day: "numeric" })
    .format(new Date(`${value}T12:00:00`));
}

export function IssueListView({
  scrollRef,
  tasks,
  hierarchy,
  presentations,
  currentUser,
  hasActiveFilters,
  scope,
  onScopeChange,
  collapsedStatuses,
  onToggleStatus,
  onClearFilters,
  canClearFilters,
  canClaim,
  onClaim,
  canDispatch,
  onDispatch,
  recoverableTaskIds,
  onRecover,
  actionPending,
  onOpenTask,
  onOpenConversation,
  onUpdate,
}: IssueListViewProps) {
  const { language, locale, text } = useTaskboardI18n();
  const [priorityMenuTaskId, setPriorityMenuTaskId] = useState<string | null>(null);
  const [assigneeMenuTaskId, setAssigneeMenuTaskId] = useState<string | null>(null);
  const [claimingTaskId, setClaimingTaskId] = useState<string | null>(null);
  const assigneeOptions = [currentUser, CODEX_AGENT_ACTOR].map((actor) => ({
    value: actorKey(actor),
    label: actor === currentUser ? text(`${actor.name}（我）`, `${actor.name} (me)`) : actor.name,
    icon: <ActorAvatar actor={actor} className="task-property-assignee-avatar" />,
  }));

  const scopedTasks: Record<IssueListScope, Task[]> = {
    all: tasks,
    mine: tasks.filter((task) => assigneeTargetForActor(task.assignee, currentUser) === "current-user"),
    ai: tasks.filter((task) => task.assignee.type === "agent" || presentations[task.id]?.processing.running),
    todo: tasks.filter((task) => displayedIssueStatus(hierarchy, task) === "todo"),
    review: tasks.filter((task) => displayedIssueStatus(hierarchy, task) === "in_review"),
  };
  const scopes: { value: IssueListScope; label: string }[] = [
    { value: "all", label: text("全部", "All issues") },
    { value: "todo", label: text("待认领", "To claim") },
    { value: "review", label: text("待确认", "Needs review") },
    { value: "mine", label: text("我负责", "Assigned to me") },
    { value: "ai", label: text("AI 协作", "AI work") },
  ];
  const groups = new Map<TaskStatus, Task[]>();
  for (const task of scopedTasks[scope]) {
    const status = displayedIssueStatus(hierarchy, task);
    const group = groups.get(status);
    if (group) group.push(task);
    else groups.set(status, [task]);
  }

  return (
    <div className="issue-list-view" ref={scrollRef}>
      <div className="issue-list-scopes" role="group" aria-label={text("议题快捷筛选", "Quick issue filters")}>
        {scopes.map(({ value, label }) => (
          <button key={value} type="button" aria-pressed={scope === value} onClick={() => onScopeChange(value)}>
            {label}
            <span>{scopedTasks[value].length}</span>
          </button>
        ))}
      </div>
      <div className="issue-list-groups">
        {groups.size === 0 && (
          <div className="issue-list-empty">
            <span role="status">{hasActiveFilters || scope !== "all"
              ? text("当前筛选下没有匹配议题", "No issues match the current filters")
              : text("暂无议题", "No issues yet")}</span>
            {(canClearFilters || scope !== "all") && (
              <button type="button" onClick={() => {
                if (canClearFilters) onClearFilters();
                onScopeChange("all");
              }}>{text("查看当前范围内的全部议题", "Show all issues in this scope")}</button>
            )}
          </div>
        )}
        {STATUS_ORDER.map((status) => {
          const statusTasks = groups.get(status);
          if (!statusTasks) return null;
          const isCollapsed = collapsedStatuses.has(status);
          const statusLabel = taskStatusLabel(language, status);
          return (
            <section className={`issue-list-group status-${status}`} key={status}>
              <button className="issue-list-group-header" type="button" onClick={() => onToggleStatus(status)} aria-expanded={!isCollapsed}>
                <LinearIcon name={isCollapsed ? "chevronRight" : "chevronDown"} />
                <span className="issue-list-status-icon"><StatusIcon status={status} color="currentColor" size={14} /></span>
                <strong>{statusLabel}</strong>
                <span className="issue-list-group-count">{statusTasks.length}</span>
              </button>
              {!isCollapsed && (
                <ul className="issue-list-rows">
                  {statusTasks.map((task) => {
                    const presentation = presentations[task.id];
                    const processing = presentation?.processing;
                    const displayIdentifier = task.externalKey ?? task.identifier;
                    const currentAssigneeKey = actorKey(task.assignee);
                    const rowAssigneeOptions = assigneeOptions.some((option) => option.value === currentAssigneeKey)
                      ? assigneeOptions
                      : [{ value: currentAssigneeKey, label: task.assignee.name, icon: <ActorAvatar actor={task.assignee} /> }, ...assigneeOptions];
                    return (
                      <li className={`issue-list-row${presentation?.unread ? " is-unread" : ""}`} key={task.id}>
                        <button className="issue-list-title-cell" data-issue-entry={`list-${task.id}`} type="button" onClick={() => onOpenTask(task)} title={task.title}>
                          <small>{displayIdentifier}</small>
                          <strong>{task.title}</strong>
                          {presentation?.unread && <span className="task-unread-dot" role="img" aria-label={text("有未读更新", "Unread updates")} />}
                        </button>
                        <span className="issue-list-metadata" aria-label={text("议题属性", "Issue properties")}>
                          {status === "todo" && canDispatch(task) && (
                            <button type="button" className="issue-run-trigger" disabled={actionPending || claimingTaskId !== null}
                              aria-label={text(`交给 AI ${displayIdentifier}`, `Send ${displayIdentifier} to AI`)}
                              onClick={() => onDispatch(task)}>
                              {text("交给 AI", "Send to AI")}
                            </button>
                          )}
                          {canClaim(task) && (
                            <button type="button" className="issue-run-trigger" disabled={actionPending || claimingTaskId !== null}
                              aria-label={text(`认领给我 ${displayIdentifier}`, `Claim ${displayIdentifier} for myself`)}
                              onClick={async () => {
                                setClaimingTaskId(task.id);
                                try {
                                  await onClaim(task);
                                } finally {
                                  setClaimingTaskId(null);
                                }
                              }}>
                              {claimingTaskId === task.id
                                ? text("认领中…", "Claiming…") : text("认领给我", "Claim for myself")}
                            </button>
                          )}
                          {recoverableTaskIds.has(task.id) && (
                            <button type="button" className="issue-run-trigger" disabled={actionPending}
                              aria-label={text(`继续原会话 ${displayIdentifier}`, `Resume conversation for ${displayIdentifier}`)}
                              onClick={() => void onRecover(task)}>
                              {text("继续原会话", "Resume original conversation")}
                            </button>
                          )}
                          {processing?.running && (
                            <span className="issue-list-processing">
                              <span aria-hidden="true" />
                              {text("AI 处理中", "AI working")}
                              {processing.total !== null && processing.total > 0 && processing.completed !== null
                                ? ` ${processing.completed}/${processing.total}`
                                : ""}
                            </span>
                          )}
                          <span className="issue-list-priority-control">
                            <TaskPropertyPicker
                              value={task.priority}
                              options={TASK_PRIORITIES.map((priority) => ({
                                value: priority,
                                label: taskPriorityLabel(language, priority),
                                icon: <PriorityIcon priority={priority} size={14} />,
                                className: `priority-${priority}`,
                              }))}
                              open={priorityMenuTaskId === task.id}
                              className="issue-list-property-picker"
                              triggerClassName={`issue-list-priority priority-${task.priority}`}
                              ariaLabel={text(`${displayIdentifier} 优先级`, `${displayIdentifier} priority`)}
                              onOpenChange={(open) => setPriorityMenuTaskId(open ? task.id : null)}
                              onChange={(priority) => void onUpdate(task, { priority }).catch(() => {})}
                            />
                          </span>
                          <span className="issue-list-labels">
                            {task.labels.slice(0, 2).map((label) => {
                              const presentation = labelPresentation(label, language);
                              return (
                                <i className={presentation.tone ? `tone-${presentation.tone}` : ""} key={label}>
                                  {presentation.tone && <span aria-hidden="true" />}
                                  <b>{presentation.name}</b>
                                </i>
                              );
                            })}
                            {task.labels.length > 2 && <b>+{task.labels.length - 2}</b>}
                          </span>
                          {task.dueDate && (
                            <label className="issue-list-date">
                              <DueDateIcon color="currentColor" size={12} />
                              <span>{calendarDate(task.dueDate, locale)}</span>
                              <input
                                type="date"
                                aria-label={text(`${displayIdentifier} 截止日期`, `${displayIdentifier} due date`)}
                                value={task.dueDate}
                                onChange={(event) => void onUpdate(task, {
                                  dueDate: event.target.value || null,
                                  ...(event.target.value ? {} : { recurrence: null }),
                                }).catch(() => {})}
                              />
                            </label>
                          )}
                          <TaskConversationMenu
                            conversations={presentation?.conversations ?? []}
                            onOpenConversation={onOpenConversation}
                          />
                          <TaskPropertyPicker
                            value={currentAssigneeKey}
                            options={rowAssigneeOptions}
                            open={assigneeMenuTaskId === task.id}
                            disabled={task.source === "jira"}
                            className="issue-list-property-picker"
                            triggerClassName="issue-list-assignee"
                            triggerContent={<><ActorAvatar actor={task.assignee} /><span>{task.assignee.name}</span></>}
                            ariaLabel={text(`${displayIdentifier} 负责人`, `${displayIdentifier} assignee`)}
                            title={task.assignee.name}
                            description={assigneeWorkflowHint(language)}
                            popoverClassName="assignee-popover"
                            onOpenChange={(open) => setAssigneeMenuTaskId(open ? task.id : null)}
                            onChange={(value) => {
                              const actor = [currentUser, CODEX_AGENT_ACTOR].find((actor) => actorKey(actor) === value);
                              const assigneeTarget = actor && assigneeTargetForActor(actor, currentUser);
                              if (assigneeTarget) void onUpdate(task, { assigneeTarget }).catch(() => {});
                            }}
                          />
                        </span>
                        <time
                          dateTime={task.createdAt}
                          title={text(
                            `创建于 ${new Date(task.createdAt).toLocaleString(locale)}`,
                            `Created ${new Date(task.createdAt).toLocaleString(locale)}`,
                          )}
                        >
                          {createdDate(task.createdAt, locale)}
                        </time>
                      </li>
                    );
                  })}
                </ul>
              )}
            </section>
          );
        })}
      </div>
    </div>
  );
}
