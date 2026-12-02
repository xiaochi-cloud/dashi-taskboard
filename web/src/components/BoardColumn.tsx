import { useState, type DragEvent } from "react";
import type { BoardIssue } from "../boardHierarchy";
import { useTaskCardDragPreview } from "../useTaskCardDragPreview";
import type { ActorIdentity, Task, TaskDraft, TaskStatus } from "../types";
import { taskStatusLabel, useTaskboardI18n } from "../i18n";
import type { TaskCardPresentation, TaskConversationItem } from "../taskConversations";
import { TaskCard } from "./TaskCard";
import { PlusIcon, StatusIcon } from "./SemanticIcons";

export const STATUS_DETAILS: Record<
  TaskStatus,
  { label: string; tone: string }
> = {
  backlog: { label: "待立项", tone: "backlog" },
  todo: { label: "等待认领", tone: "todo" },
  in_progress: { label: "处理中", tone: "progress" },
  in_review: { label: "等你确认", tone: "review" },
  blocked: { label: "遇到阻碍", tone: "blocked" },
  done: { label: "完成", tone: "done" },
  canceled: { label: "取消", tone: "canceled" },
};

interface BoardColumnProps {
  scrollRef: (element: HTMLDivElement | null) => void;
  status: TaskStatus;
  tasks: Task[];
  hierarchy: Map<string, BoardIssue>;
  presentations: Record<string, TaskCardPresentation>;
  emptyMessage: string;
  isDropTarget: boolean;
  draggedTaskId: string | null;
  draggedTaskHeight: number;
  movingTaskId: string | null;
  settlingTaskId: string | null;
  contextMenuTaskId: string | null;
  availableLabels: string[];
  projectNames?: Record<string, string>;
  currentUser: ActorIdentity;
  showCover: boolean;
  showBody: boolean;
  showCreatedAt: boolean;
  createEnabled?: boolean;
  onCreateLabel: (label: string, projectId?: string) => Promise<void>;
  onCreate: (status: TaskStatus) => void;
  onEdit: (task: Task) => void;
  onUpdate: (task: Task, changes: Partial<TaskDraft>) => Promise<Task>;
  canClaim: (task: Task) => boolean;
  onClaim: (task: Task) => Promise<boolean>;
  onClaimAll: (tasks: Task[]) => Promise<void>;
  recoverableCount: number;
  recoverableTaskIds: ReadonlySet<string>;
  onRecover: (task: Task) => Promise<void>;
  onRecoverAll: () => Promise<void>;
  onDispatch: (task: Task) => Promise<void>;
  canDispatch: (task: Task) => boolean;
  openingThreadTaskId: string | null;
  onContextMenu: (task: Task, position: { x: number; y: number }) => void;
  onDragStart: (task: Task, height: number) => void;
  onDragEnd: () => void;
  onDragEnter: (status: TaskStatus) => void;
  onDrop: (status: TaskStatus, taskId: string, beforeTaskId: string | null) => void;
  onOpenConversation: (conversation: TaskConversationItem) => void;
}

export function BoardColumn({
  scrollRef,
  status,
  tasks,
  hierarchy,
  presentations,
  emptyMessage,
  isDropTarget,
  draggedTaskId,
  draggedTaskHeight,
  movingTaskId,
  settlingTaskId,
  contextMenuTaskId,
  availableLabels,
  projectNames,
  currentUser,
  showCover,
  showBody,
  showCreatedAt,
  createEnabled = true,
  onCreateLabel,
  onCreate,
  onEdit,
  onUpdate,
  canClaim,
  onClaim,
  onClaimAll,
  recoverableCount,
  recoverableTaskIds,
  onRecover,
  onRecoverAll,
  onDispatch,
  canDispatch,
  openingThreadTaskId,
  onContextMenu,
  onDragStart,
  onDragEnd,
  onDragEnter,
  onDrop,
  onOpenConversation,
}: BoardColumnProps) {
  const { language, text } = useTaskboardI18n();
  const [claimingAll, setClaimingAll] = useState(false);
  const [recoveringAll, setRecoveringAll] = useState(false);
  const claimableTasks = status === "todo" ? tasks.filter(canClaim) : [];

  async function claimAll() {
    setClaimingAll(true);
    try {
      await onClaimAll(claimableTasks);
    } finally {
      setClaimingAll(false);
    }
  }

  async function recoverAll() {
    setRecoveringAll(true);
    try {
      await onRecoverAll();
    } finally {
      setRecoveringAll(false);
    }
  }
  const details = STATUS_DETAILS[status];
  const label = taskStatusLabel(language, status);
  const runningCount = status === "in_progress"
    ? tasks.filter((task) => presentations[task.id]?.processing.running).length
    : 0;
  const { findDropBefore, clearDropPreview, updateDropPreview, leaveDropPreview, getTaskDragShift } =
    useTaskCardDragPreview({ tasks, draggedTaskId, draggedTaskHeight, isDropTarget });

  function handleDrop(event: DragEvent<HTMLElement>) {
    event.preventDefault();
    const taskId =
      event.dataTransfer.getData("application/x-taskboard-task") ||
      event.dataTransfer.getData("text/plain");
    if (taskId) onDrop(status, taskId, findDropBefore(event.currentTarget, event.clientY));
    clearDropPreview();
  }

  return (
    <section
      className={`board-column status-${status}${isDropTarget ? " is-drop-target" : ""}`}
      aria-labelledby={`column-${status}`}
      onDragEnter={() => onDragEnter(status)}
      onDragOver={(event) => {
        onDragEnter(status);
        updateDropPreview(event);
      }}
      onDragLeave={leaveDropPreview}
      onDrop={handleDrop}
    >
      <header className="column-header">
        <div className="column-heading">
          <span className={`column-status-icon status-icon-${details.tone}`}>
            <StatusIcon status={status} color="var(--column-status-color)" size={14} />
          </span>
          <h2 id={`column-${status}`}>
            {label}{tasks.length > 0 ? ` ${tasks.length}` : ""}
          </h2>
          {status === "in_progress" && tasks.length > 0 && (
            <span className="column-running-count">{text(`正在执行 ${runningCount}`, `Running ${runningCount}`)}</span>
          )}
        </div>
        {(createEnabled || claimableTasks.length > 0 || claimingAll || status === "in_progress") && (
          <div className="column-actions">
            {(claimableTasks.length > 0 || claimingAll) && (
              <button
                type="button"
                className="issue-run-trigger"
                disabled={claimingAll || openingThreadTaskId !== null}
                aria-busy={claimingAll}
                title={text("将当前视图内的待办议题认领给我", "Claim the To do issues in the current view for myself")}
                onClick={() => void claimAll()}
              >
                {claimingAll ? text("认领中…", "Claiming…") : text(`认领 ${claimableTasks.length} 项`, `Claim ${claimableTasks.length}`)}
              </button>
            )}
            {status === "in_progress" && (
              <span title={recoverableCount === 0
                ? text("当前范围内没有可恢复的 Codex 议题", "No Codex issues can be resumed in the current view")
                : text("继续当前视图内的原 Codex 会话，并跳过正在运行的会话", "Resume the original Codex conversations in the current view and skip active conversations")}
              >
                <button
                  type="button"
                  className="issue-run-trigger"
                  disabled={recoveringAll || openingThreadTaskId !== null || recoverableCount === 0}
                  aria-busy={recoveringAll}
                  onClick={() => void recoverAll()}
                >
                  {recoveringAll ? text("恢复中…", "Resuming…") : text(`恢复 ${recoverableCount} 项`, `Resume ${recoverableCount}`)}
                </button>
              </span>
            )}
            {createEnabled && (
              <button
                type="button"
                className="icon-button add-task-button"
                onClick={() => onCreate(status)}
                aria-label={text(`在${label}中新建议题`, `Create issue in ${label}`)}
                title={text(`添加到${label}`, `Add to ${label}`)}
              >
                <PlusIcon color="var(--column-status-color)" size={12} />
              </button>
            )}
          </div>
        )}
      </header>

      <div className="column-list" ref={scrollRef}>
        {tasks.map((task) => {
          const dragShift = getTaskDragShift(task.id);
          return (
            <TaskCard
              key={task.id}
              task={task}
              issue={hierarchy.get(task.id)}
              presentation={presentations[task.id]}
              isDragging={draggedTaskId === task.id}
              dragShift={dragShift}
              isMoving={movingTaskId === task.id}
              completionPending={movingTaskId !== null}
              isSettling={settlingTaskId === task.id}
              isContextMenuOpen={contextMenuTaskId === task.id}
              availableLabels={availableLabels}
              projectName={projectNames?.[task.projectId]}
              currentUser={currentUser}
              showCover={showCover}
              showBody={showBody}
              showCreatedAt={showCreatedAt}
              onCreateLabel={(label) => onCreateLabel(label, task.projectId)}
              onEdit={onEdit}
              onUpdate={onUpdate}
              onClaim={canClaim(task) ? onClaim : undefined}
              onDispatch={task.status === "todo" && canDispatch(task) ? onDispatch : undefined}
              onRecover={recoverableTaskIds.has(task.id) ? onRecover : undefined}
              dispatchPending={openingThreadTaskId !== null || claimingAll}
              dispatching={openingThreadTaskId === task.id}
              onContextMenu={onContextMenu}
              onDragStart={onDragStart}
              onDragEnd={onDragEnd}
              onOpenConversation={onOpenConversation}
            />
          );
        })}
        {tasks.length === 0 && <div className="column-empty">{emptyMessage}</div>}
      </div>
    </section>
  );
}
