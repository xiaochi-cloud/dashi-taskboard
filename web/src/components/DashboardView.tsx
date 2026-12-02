import { useEffect, useMemo, useRef, useState } from "react";

import "./DashboardView.css";
import dueDoneIcon from "../assets/figma-taskboard/dashboard-due-done.svg";
import dueEditIcon from "../assets/figma-taskboard/dashboard-due-edit.svg";
import processingAnimation from "../assets/figma-taskboard/loading-16.svg";
import { getProjectSummary } from "../api";
import { displayedIssueStatus, type BoardIssue } from "../boardHierarchy";
import { taskPriorityLabel, taskStatusLabel, useTaskboardI18n } from "../i18n";
import { labelPresentation } from "../labels";
import { actorKey } from "../actors";
import type {
  TaskCardPresentation,
  TaskConversationItem,
} from "../taskConversations";
import type { ActorIdentity, ProjectSummary, Task } from "../types";
import { ActorAvatar } from "./ActorAvatar";
import { PriorityIcon, StatusIcon } from "./SemanticIcons";
import { TaskConversationMenu } from "./TaskConversationMenu";

export type DashboardQueue = "review" | "resume" | "blocked" | "overdue" | "claim";

interface DashboardViewProps {
  projectId: string;
  projectCreatedAt: string | null;
  isAllProjects: boolean;
  tasks: Task[];
  hierarchy: ReadonlyMap<string, BoardIssue>;
  projectNames?: Record<string, string>;
  queue?: DashboardQueue;
  onQueueChange: (queue: DashboardQueue) => void;
  recoverableTaskIds: ReadonlySet<string>;
  canClaimTask: (task: Task) => boolean;
  presentations: Record<string, TaskCardPresentation>;
  currentUser: ActorIdentity;
  animateSummary: boolean;
  onSummaryAnimationStart: (projectId: string) => void;
  onOpenTask: (task: Task) => void;
  onOpenConversation: (conversation: TaskConversationItem) => void;
}

const PRIORITIES = ["urgent", "high", "medium", "low", "none"] satisfies Task["priority"][];

const LABEL_COLORS = [
  "#5e6ad2",
  "#d25e5e",
  "#5eccd2",
  "#f9ac28",
  "#85d254",
  "#5482d2",
  "#bf49d7",
];

const DAY_MS = 86_400_000;
const STARTED_STATUSES = new Set<Task["status"]>([
  "in_progress",
  "in_review",
  "blocked",
]);

interface ProgressPoint {
  timestamp: number;
  scope: number;
  started: number;
  completed: number;
  completions: number;
}

function chartDate(value: number, locale: string) {
  return new Intl.DateTimeFormat(locale, {
    month: "short",
    day: "numeric",
  }).format(value);
}

function taskStartValue(task: Task) {
  const createdAt = new Date(task.createdAt).getTime();
  if (task.startDate) return Math.max(createdAt, dayValue(task.startDate));
  if (task.status === "done") return createdAt;
  return Math.max(createdAt, new Date(task.updatedAt).getTime());
}

function buildProgressData(tasks: Task[], todayValue: number, projectCreatedAt: string | null) {
  const scopeTasks = tasks.filter((task) => task.status !== "canceled");
  const completedTasks = scopeTasks.filter((task) => task.status === "done");
  const startedTasks = scopeTasks.filter((task) => (
    task.status === "done" || STARTED_STATUSES.has(task.status)
  ));
  const projectStart = projectCreatedAt
    ? new Date(projectCreatedAt).getTime()
    : todayValue;
  const historyStart = Math.min(projectStart, todayValue);
  const interval = (Date.now() - historyStart) / 12;
  const points = Array.from({ length: 13 }, (_, index): ProgressPoint => {
    const timestamp = historyStart + interval * index;
    const previousTimestamp = index === 0 ? historyStart - 1 : historyStart + interval * (index - 1);
    return {
      timestamp,
      scope: scopeTasks.filter((task) => new Date(task.createdAt).getTime() <= timestamp).length,
      started: startedTasks.filter((task) => taskStartValue(task) <= timestamp).length,
      completed: completedTasks.filter((task) => new Date(task.updatedAt).getTime() <= timestamp).length,
      completions: completedTasks.filter((task) => {
        const completedAt = new Date(task.updatedAt).getTime();
        return completedAt > previousTimestamp && completedAt <= timestamp;
      }).length,
    };
  });

  points[points.length - 1] = {
    ...points[points.length - 1],
    scope: scopeTasks.length,
    started: startedTasks.length,
    completed: completedTasks.length,
  };

  return {
    scope: scopeTasks.length,
    started: startedTasks.length,
    completed: completedTasks.length,
    points,
  };
}

function dateKey(value: Date) {
  const year = value.getFullYear();
  const month = String(value.getMonth() + 1).padStart(2, "0");
  const day = String(value.getDate()).padStart(2, "0");
  return `${year}-${month}-${day}`;
}

function dayValue(value: string) {
  return new Date(`${value}T00:00:00`).getTime();
}

function shortDate(value: string, locale: string) {
  return new Intl.DateTimeFormat(locale, { month: "short", day: "numeric" })
    .format(new Date(`${value}T12:00:00`));
}

function DashboardSummary({
  projectId,
  summary,
  summaryReady,
  animateSummary,
  onSummaryAnimationStart,
}: Pick<DashboardViewProps, "projectId" | "animateSummary" | "onSummaryAnimationStart"> & {
  summary: string;
  summaryReady: boolean;
}) {
  const { text } = useTaskboardI18n();
  const [displayedSummary, setDisplayedSummary] = useState("");
  const [summaryTyping, setSummaryTyping] = useState(true);
  const [animateSummaryOnMount] = useState(animateSummary);
  const summaryAnimationStartedRef = useRef(false);
  const summaryTypedRef = useRef(false);

  useEffect(() => {
    if (!animateSummaryOnMount || summaryAnimationStartedRef.current) return;
    summaryAnimationStartedRef.current = true;
    onSummaryAnimationStart(projectId);
  }, [animateSummaryOnMount, onSummaryAnimationStart, projectId]);

  useEffect(() => {
    if (!summaryReady) {
      setDisplayedSummary("");
      setSummaryTyping(animateSummaryOnMount);
      return undefined;
    }

    if (!animateSummaryOnMount || summaryTypedRef.current) {
      setDisplayedSummary(summary);
      setSummaryTyping(false);
      return undefined;
    }

    const characters = Array.from(summary);
    let index = 0;
    let timer: ReturnType<typeof setTimeout>;
    summaryTypedRef.current = true;
    setDisplayedSummary("");
    setSummaryTyping(true);

    function typeNextCharacter() {
      index += 1;
      setDisplayedSummary(characters.slice(0, index).join(""));
      if (index >= characters.length) {
        setSummaryTyping(false);
        return;
      }

      const character = characters[index - 1];
      const delay = /[。！？]/.test(character)
        ? 140
        : /[，；：]/.test(character)
          ? 80
          : character === " "
            ? 12
            : 26;
      timer = setTimeout(typeNextCharacter, delay);
    }

    timer = setTimeout(typeNextCharacter, 180);
    return () => clearTimeout(timer);
  }, [animateSummaryOnMount, projectId, summary, summaryReady]);

  return (
    <section className="dashboard-codex-summary" aria-label={text("Codex 项目总结", "Codex project summary")}>
      <div className="dashboard-summary-bubble">
        <p
          className={summaryTyping ? "is-typing" : undefined}
          aria-label={summaryReady ? summary : text("Codex 正在整理项目总结", "Codex is preparing the project summary")}
        >{displayedSummary}</p>
      </div>
      <img className="dashboard-codex-mark" src="codex-agent-logo.png" alt="" aria-hidden="true" />
    </section>
  );
}

function DashboardProgressChart({ progressData, todayValue }: {
  progressData: ReturnType<typeof buildProgressData>;
  todayValue: number;
}) {
  const { locale, text } = useTaskboardI18n();
  const [progressHoverIndex, setProgressHoverIndex] = useState<number | null>(null);
  const progressChart = useMemo(() => {
    const left = 0;
    const right = 426;
    const top = 28;
    const bottom = 227;
    const currentX = right - 4;
    const valueMaximum = Math.max(1, progressData.scope);
    const y = (value: number) => bottom - (value / valueMaximum) * (bottom - top);
    const points = progressData.points.map((point, index) => ({
      ...point,
      x: left + ((currentX - left) * index) / (progressData.points.length - 1),
    }));
    const path = (key: "scope" | "started" | "completed") => points
      .map((point, index) => `${index === 0 ? "M" : "L"}${point.x.toFixed(2)} ${y(point[key]).toFixed(2)}`)
      .join(" ");
    const completedPath = path("completed");
    return {
      left,
      right,
      top,
      bottom,
      currentX,
      y,
      points,
      scopePath: path("scope"),
      startedPath: path("started"),
      completedPath,
      completedArea: `${completedPath} L${currentX} ${bottom} L${left} ${bottom} Z`,
      maximumCompletions: Math.max(1, ...progressData.points.map((point) => point.completions)),
    };
  }, [progressData]);
  const hoveredProgressPoint = progressHoverIndex === null
    ? null
    : progressChart.points[progressHoverIndex];

  return (
    <section className="dashboard-panel dashboard-tertiary-panel dashboard-progress-panel">
      <header className="dashboard-progress-header">
        <div className="dashboard-progress-title">
          <span>{text("进度趋势（估算）", "Progress trend (estimate)")}</span>
        </div>
        <div className="dashboard-progress-legend">
          <span className="tone-scope"><i />{text("范围", "Scope")} <strong>{progressData.scope}</strong></span>
          <span className="tone-started"><i />{text("已开始", "Started")} <strong>{progressData.started}</strong></span>
          <span className="tone-completed"><i />{text("已完成", "Completed")} <strong>{progressData.completed}</strong></span>
        </div>
      </header>
      <div className="dashboard-progress-body">
        <p className="dashboard-progress-note">{text(
          "只统计当前未归档议题。历史开始和完成时间依据计划日期与更新时间估算。",
          "Includes current unarchived issues. Historical start and completion times are estimated from scheduled dates and updates.",
        )}</p>
        <svg
          className="dashboard-progress-chart"
          viewBox="0 0 426 272"
          role="img"
          aria-label={text(
            `项目累计进度：范围 ${progressData.scope}，已开始 ${progressData.started}，已完成 ${progressData.completed}`,
            `Cumulative project progress: scope ${progressData.scope}, started ${progressData.started}, completed ${progressData.completed}`,
          )}
        >
          <defs>
            <linearGradient id="dashboard-progress-area" x1="0" y1="0" x2="0" y2="1">
              <stop offset="0" stopColor="#22b889" stopOpacity=".18" />
              <stop offset="1" stopColor="#22b889" stopOpacity="0" />
            </linearGradient>
          </defs>

          <line
            className="dashboard-progress-baseline"
            x1={progressChart.left}
            y1={progressChart.bottom}
            x2={progressChart.right}
            y2={progressChart.bottom}
          />
          <path className="dashboard-progress-completed-area" d={progressChart.completedArea} />
          <path className="dashboard-progress-line tone-scope" d={progressChart.scopePath} />
          <path className="dashboard-progress-line tone-started" d={progressChart.startedPath} />
          <path className="dashboard-progress-line tone-completed" d={progressChart.completedPath} />

          {progressChart.points.slice(1).map((point, index) => {
            if (!point.completions) return null;
            const width = 4;
            const height = 8 + (point.completions / progressChart.maximumCompletions) * 20;
            return (
              <rect
                className="dashboard-progress-delivery-bar"
                x={point.x - width / 2}
                y={progressChart.bottom - height}
                width={width}
                height={height}
                rx="2"
                key={`${point.timestamp}-${index}`}
              />
            );
          })}

          <line
            className="dashboard-progress-now-line"
            x1={progressChart.currentX}
            y1={progressChart.top - 4}
            x2={progressChart.currentX}
            y2={progressChart.bottom + 7}
          />
          <circle className="dashboard-progress-point tone-scope" cx={progressChart.currentX} cy={progressChart.y(progressData.scope)} r="4" />
          <circle className="dashboard-progress-point tone-started" cx={progressChart.currentX} cy={progressChart.y(progressData.started)} r="4" />
          <circle className="dashboard-progress-point tone-completed" cx={progressChart.currentX} cy={progressChart.y(progressData.completed)} r="4" />

          {hoveredProgressPoint ? (
            <>
              <line
                className="dashboard-progress-hover-line"
                x1={hoveredProgressPoint.x}
                y1={progressChart.top - 2}
                x2={hoveredProgressPoint.x}
                y2={progressChart.bottom + 5}
              />
              <g
                className="dashboard-progress-tooltip"
                transform={`translate(${hoveredProgressPoint.x > progressChart.right - 172 ? hoveredProgressPoint.x - 172 : hoveredProgressPoint.x + 10} 8)`}
              >
                <rect width="162" height="80" rx="9" />
                <text className="dashboard-progress-tooltip-date" x="12" y="20">
                  {chartDate(hoveredProgressPoint.timestamp, locale)}
                </text>
                <text x="12" y="40">{text("范围", "Scope")} {hoveredProgressPoint.scope}</text>
                <text x="12" y="58">{text("已开始", "Started")} {hoveredProgressPoint.started}</text>
                <text x="88" y="58">{text("已完成", "Completed")} {hoveredProgressPoint.completed}</text>
                <text className="dashboard-progress-tooltip-delta" x="88" y="40">
                  Δ {hoveredProgressPoint.scope - (progressChart.points[Math.max(0, progressHoverIndex! - 1)]?.scope ?? hoveredProgressPoint.scope)}
                </text>
              </g>
            </>
          ) : null}

          {progressChart.points.map((point, index) => {
            const hitWidth = (progressChart.currentX - progressChart.left) / (progressChart.points.length - 1);
            return (
              <rect
                className="dashboard-progress-hitbox"
                x={Math.max(progressChart.left, point.x - hitWidth / 2)}
                y={progressChart.top - 6}
                width={index === 0 || index === progressChart.points.length - 1 ? hitWidth / 2 : hitWidth}
                height={progressChart.bottom - progressChart.top + 16}
                fill="transparent"
                role="button"
                tabIndex={0}
                aria-label={text(
                  `${chartDate(point.timestamp, locale)}：范围 ${point.scope}，已开始 ${point.started}，已完成 ${point.completed}`,
                  `${chartDate(point.timestamp, locale)}: scope ${point.scope}, started ${point.started}, completed ${point.completed}`,
                )}
                onMouseEnter={() => setProgressHoverIndex(index)}
                onMouseLeave={() => setProgressHoverIndex(null)}
                onFocus={() => setProgressHoverIndex(index)}
                onBlur={() => setProgressHoverIndex(null)}
                onClick={() => setProgressHoverIndex(index)}
                onKeyDown={(event) => {
                  if (event.key === "Enter" || event.key === " ") setProgressHoverIndex(index);
                }}
                key={`${point.timestamp}-${index}`}
              />
            );
          })}

          <text className="dashboard-progress-axis-label" x={progressChart.left} y="260">
            {chartDate(progressChart.points[0].timestamp, locale)}
          </text>
          <text className="dashboard-progress-axis-label is-current" x={progressChart.currentX} y="260" textAnchor="end">
            {chartDate(todayValue, locale)}
          </text>
        </svg>
      </div>
    </section>
  );
}

export function DashboardView({
  projectId,
  projectCreatedAt,
  isAllProjects,
  tasks,
  hierarchy,
  projectNames,
  queue,
  onQueueChange,
  recoverableTaskIds,
  canClaimTask,
  presentations,
  currentUser,
  animateSummary,
  onSummaryAnimationStart,
  onOpenTask,
  onOpenConversation,
}: DashboardViewProps) {
  const { language, locale, text } = useTaskboardI18n();
  const [projectSummary, setProjectSummary] = useState<ProjectSummary | null>(null);
  const [summaryLoadFailed, setSummaryLoadFailed] = useState(false);
  useEffect(() => {
    if (isAllProjects) {
      setProjectSummary(null);
      setSummaryLoadFailed(false);
      return undefined;
    }
    let disposed = false;
    let timer: ReturnType<typeof setTimeout> | undefined;
    const controller = new AbortController();
    setProjectSummary(null);
    setSummaryLoadFailed(false);

    async function loadSummary() {
      let delay = 60_000;
      try {
        const next = await getProjectSummary(projectId, controller.signal);
        if (disposed) return;
        setProjectSummary(next);
        setSummaryLoadFailed(false);
        if (next.refreshing) delay = 2_000;
      } catch (error) {
        if (disposed || (error instanceof Error && error.name === "AbortError")) return;
        setSummaryLoadFailed(true);
      }
      if (!disposed) timer = setTimeout(loadSummary, delay);
    }

    void loadSummary();
    return () => {
      disposed = true;
      controller.abort();
      if (timer) clearTimeout(timer);
    };
  }, [isAllProjects, projectId]);

  const today = new Date();
  today.setHours(0, 0, 0, 0);
  const todayValue = today.getTime();

  const {
    activeTasks, completedTasks, overdueTasks, upcomingTasks, projectCompletion,
    roleContributions, completedTotal, priorityCounts, labelCounts, totalLabelAssignments,
    visibleLabelCounts, maximumVisibleLabelCount, contributionWeeks, contributionMaximum,
    contributionDateFormatter, monthMarkers, metrics,
  } = useMemo(() => {
    const upcomingEnd = todayValue + 14 * 86_400_000;
    const activeTasks = tasks.filter((task) => !["done", "canceled"].includes(displayedIssueStatus(hierarchy, task)));
    const completedTasks = tasks.filter((task) => displayedIssueStatus(hierarchy, task) === "done");
    const overdueTasks = activeTasks.filter((task) => task.dueDate && dayValue(task.dueDate) < todayValue);
    const upcomingTasks = activeTasks
      .filter((task) => task.dueDate && dayValue(task.dueDate) <= upcomingEnd)
      .sort((left, right) => (left.dueDate ?? "").localeCompare(right.dueDate ?? ""))
      .slice(0, 5);
    const topLevelTasks = tasks.filter((task) => task.relations.parent === null && task.status !== "canceled");
    const acceptedTopLevel = topLevelTasks.filter((task) => displayedIssueStatus(hierarchy, task) === "done").length;
    const objectives = topLevelTasks.filter((task) => (hierarchy.get(task.id)?.total ?? 0) > 0);
    const workItems = objectives.reduce((totals, task) => {
      const issue = hierarchy.get(task.id)!;
      return { completed: totals.completed + issue.completed, total: totals.total + issue.total };
    }, { completed: 0, total: 0 });
    const projectCompletion = {
      accepted: acceptedTopLevel,
      total: topLevelTasks.length,
      percentage: topLevelTasks.length ? Math.round(acceptedTopLevel / topLevelTasks.length * 100) : 0,
      workItems,
    };
    const roleContributionMap = new Map<string, { actor: Task["assignee"]; count: number }>();
    for (const task of completedTasks) {
      const key = `${task.assignee.type}:${task.assignee.id}`;
      const current = roleContributionMap.get(key);
      roleContributionMap.set(key, {
        actor: task.assignee,
        count: (current?.count ?? 0) + 1,
      });
    }
    const roleContributions = [...roleContributionMap.values()]
      .sort((left, right) => right.count - left.count);
    const completedTotal = Math.max(1, completedTasks.length);

    const priorityCounts = PRIORITIES.map((priority) => ({
      priority,
      label: taskPriorityLabel(language, priority),
      count: tasks.filter((task) => task.priority === priority).length,
    }));

    const labelCountMap = new Map<string, number>();
    for (const task of tasks) {
      for (const label of task.labels) {
        labelCountMap.set(label, (labelCountMap.get(label) ?? 0) + 1);
      }
    }
    const labelCounts = [...labelCountMap.entries()]
      .map(([label, count]) => ({
        label,
        count,
        sortName: labelPresentation(label).name,
        presentation: labelPresentation(label, language),
      }))
      .sort((left, right) => (
        right.count - left.count
        || left.sortName.localeCompare(right.sortName)
      ));
    const totalLabelAssignments = Math.max(
      1,
      labelCounts.reduce((total, item) => total + item.count, 0),
    );
    const visibleLabelCounts = (labelCounts.length > 12
      ? [
          ...labelCounts.slice(0, 11),
          {
            label: "__other__",
            count: labelCounts.slice(11).reduce((total, item) => total + item.count, 0),
            presentation: {
              ...labelPresentation("其他"),
              name: text(`其他（${labelCounts.length - 11}个）`, `Other (${labelCounts.length - 11})`),
            },
          },
        ]
      : labelCounts
    ).map((item, index) => ({
      ...item,
      color: item.label === "__other__" ? "var(--dashboard-other-label-color)" : LABEL_COLORS[index % LABEL_COLORS.length],
    }));
    const maximumVisibleLabelCount = Math.max(1, ...visibleLabelCounts.map((item) => item.count));

    const activityByDay = new Map<string, number>();
    for (const task of tasks) {
      const key = dateKey(new Date(task.activityUpdatedAt));
      activityByDay.set(key, (activityByDay.get(key) ?? 0) + 1);
    }
    const contributionStart = new Date(todayValue);
    contributionStart.setDate(contributionStart.getDate() - contributionStart.getDay() - 51 * 7);
    const contributionWeeks = Array.from({ length: 52 }, (_, weekIndex) => (
      Array.from({ length: 7 }, (_, dayIndex) => {
        const date = new Date(contributionStart);
        date.setDate(date.getDate() + weekIndex * 7 + dayIndex);
        const key = dateKey(date);
        return {
          date,
          key,
          count: activityByDay.get(key) ?? 0,
          future: date.getTime() > todayValue,
        };
      })
    ));
    const contributionMaximum = Math.max(1, ...contributionWeeks.flat().map((day) => day.count));
    const monthFormatter = new Intl.DateTimeFormat(locale, { month: "short" });
    const contributionDateFormatter = new Intl.DateTimeFormat(locale, {
      year: "numeric",
      month: "short",
      day: "numeric",
    });
    const monthMarkers = contributionWeeks.flatMap((week, weekIndex) => {
      const firstDay = week.find((day) => day.date.getDate() === 1);
      return firstDay ? [{ weekIndex, label: monthFormatter.format(firstDay.date) }] : [];
    });
    if (monthMarkers[0]?.weekIndex !== 0) {
      monthMarkers.unshift({ weekIndex: 0, label: monthFormatter.format(contributionStart) });
    }

    const metrics = [
      {
        label: taskStatusLabel(language, "in_progress"),
        value: tasks.filter((task) => displayedIssueStatus(hierarchy, task) === "in_progress").length,
        tone: "progress",
      },
      {
        label: taskStatusLabel(language, "in_review"),
        value: tasks.filter((task) => displayedIssueStatus(hierarchy, task) === "in_review").length,
        tone: "review",
      },
      {
        label: taskStatusLabel(language, "blocked"),
        value: tasks.filter((task) => displayedIssueStatus(hierarchy, task) === "blocked").length,
        tone: "blocked",
      },
      { label: text("已逾期", "Overdue"), value: overdueTasks.length, tone: "overdue" },
      {
        label: taskStatusLabel(language, "backlog"),
        value: tasks.filter((task) => displayedIssueStatus(hierarchy, task) === "backlog").length,
        tone: "backlog",
      },
    ];

    return {
      activeTasks, completedTasks, overdueTasks, upcomingTasks, projectCompletion,
      roleContributions, completedTotal, priorityCounts, labelCounts, totalLabelAssignments,
      visibleLabelCounts, maximumVisibleLabelCount, contributionWeeks, contributionMaximum,
      contributionDateFormatter, monthMarkers, metrics,
    };
  }, [hierarchy, language, locale, tasks, text, todayValue]);

  const progressData = useMemo(() => {
    const aggregateCreatedAt = isAllProjects
      ? tasks.reduce<string | null>((earliest, task) => (
          !earliest || task.createdAt < earliest ? task.createdAt : earliest
        ), null)
      : null;
    return buildProgressData(
      tasks,
      todayValue,
      projectCreatedAt ?? aggregateCreatedAt,
    );
  }, [isAllProjects, projectCreatedAt, tasks, todayValue]);

  const runningTasks = useMemo(() => tasks.filter(
    (task) => presentations[task.id]?.processing.running,
  ), [presentations, tasks]);

  const blockedCount = metrics.find((metric) => metric.tone === "blocked")?.value ?? 0;
  const priorityOrder = (left: Task, right: Task) => (
    PRIORITIES.indexOf(left.priority) - PRIORITIES.indexOf(right.priority)
    || right.activityUpdatedAt.localeCompare(left.activityUpdatedAt)
  );
  const attentionOrder = (left: Task, right: Task) => (
    Number(Boolean(presentations[right.id]?.unread)) - Number(Boolean(presentations[left.id]?.unread))
    || priorityOrder(left, right)
  );
  const queues: { id: DashboardQueue; label: string; action: string; empty: string; items: Task[] }[] = [
    {
      id: "review",
      label: text("待确认", "To review"),
      action: text("查看交付", "View delivery"),
      empty: text("当前没有待确认的交付。", "No deliveries are waiting for review."),
      items: activeTasks.filter((task) => displayedIssueStatus(hierarchy, task) === "in_review").sort(attentionOrder),
    },
    {
      id: "resume",
      label: text("可继续", "Can resume"),
      action: text("查看执行", "View execution"),
      empty: text("当前没有可继续的 Codex 会话。", "No Codex conversations can be resumed."),
      items: activeTasks.filter((task) => recoverableTaskIds.has(task.id)).sort(priorityOrder),
    },
    {
      id: "blocked",
      label: text("阻塞", "Blocked"),
      action: text("查看阻塞", "View blocker"),
      empty: text("当前没有阻塞的议题。", "No issues are blocked."),
      items: activeTasks.filter((task) => displayedIssueStatus(hierarchy, task) === "blocked").sort(attentionOrder),
    },
    {
      id: "overdue",
      label: text("已逾期", "Overdue"),
      action: text("打开议题", "Open issue"),
      empty: text("当前没有逾期的议题。", "No issues are overdue."),
      items: [...overdueTasks].sort((left, right) => left.dueDate!.localeCompare(right.dueDate!) || priorityOrder(left, right)),
    },
    {
      id: "claim",
      label: text("待认领", "To claim"),
      action: text("打开议题", "Open issue"),
      empty: text("当前没有可认领的议题。", "No issues are available to claim."),
      items: activeTasks.filter((task) => displayedIssueStatus(hierarchy, task) === "todo" && canClaimTask(task))
        .sort(priorityOrder),
    },
  ];
  const selectedQueue = queues.find((item) => item.id === queue)
    ?? queues.find((item) => item.items.length > 0)
    ?? queues[0];

  const summaryBody = isAllProjects
    ? text(
        `所有项目共有 ${tasks.length} 个议题，${completedTasks.length} 个已完成，${activeTasks.length} 个尚未结束。当前 ${blockedCount} 个遇到阻碍，${overdueTasks.length} 个已逾期。`,
        `Across all projects, ${tasks.length} issues are tracked, with ${completedTasks.length} completed and ${activeTasks.length} still open. ${blockedCount} are blocked and ${overdueTasks.length} overdue.`,
      )
    : projectSummary?.summary
      ?? (projectSummary?.refreshing
        ? text(
            "Codex 正在整理当前项目的进展、风险和下一步重点…",
            "Codex is reviewing the project's progress, risks, and next steps…",
          )
        : summaryLoadFailed || projectSummary?.error
          ? text("Codex 暂时无法生成项目总结。", "Codex cannot generate the project summary now.")
          : text(
              "Codex 正在整理当前项目的进展、风险和下一步重点…",
              "Codex is reviewing the project's progress, risks, and next steps…",
            ));
  const summaryReady = isAllProjects || projectSummary !== null || summaryLoadFailed;

  return (
    <div className="dashboard-view">
      <div className="dashboard-content">
        <div className="dashboard-work">
          <section className="dashboard-panel dashboard-queue" aria-labelledby="dashboard-queue-title">
            <header><h1 id="dashboard-queue-title">{text("待处理议题", "Issues to act on")}</h1></header>
            <div className="dashboard-queue-options" role="group" aria-label={text("按处理类型查看", "Filter by next action")}>
              {queues.map((item) => (
                <button
                  type="button"
                  className="dashboard-queue-option"
                  aria-pressed={item.id === selectedQueue.id}
                  aria-controls="dashboard-queue-items"
                  onClick={() => onQueueChange(item.id)}
                  key={item.id}
                >
                  <span>{item.label}</span><b>{item.items.length}</b>
                </button>
              ))}
            </div>
            <div className="dashboard-queue-items" id="dashboard-queue-items" key={selectedQueue.id}>
              {selectedQueue.items.length ? selectedQueue.items.map((task) => {
                const status = displayedIssueStatus(hierarchy, task);
                const projectName = projectNames?.[task.projectId];
                return (
                  <button className="dashboard-queue-row" type="button" onClick={() => {
                    onQueueChange(selectedQueue.id);
                    onOpenTask(task);
                  }} key={task.id}>
                    <span className="dashboard-queue-status" title={taskStatusLabel(language, status)}>
                      <StatusIcon status={status} size={15} aria-hidden="true" />
                      {presentations[task.id]?.unread && <i title={text("有未读更新", "Unread updates")} />}
                    </span>
                    <span className="dashboard-queue-task">
                      <strong title={task.title}>{task.title}</strong>
                      <small>{[projectName, task.externalKey ?? task.identifier, task.assignee.name].filter(Boolean).join(" · ")}</small>
                    </span>
                    {selectedQueue.id === "overdue" && task.dueDate &&
                      <time dateTime={task.dueDate}>{shortDate(task.dueDate, locale)}</time>}
                    <span className="dashboard-queue-action">{selectedQueue.action} <span aria-hidden="true">→</span></span>
                  </button>
                );
              }) : <div className="dashboard-empty" role="status">{selectedQueue.empty}</div>}
            </div>
          </section>

          <section className="dashboard-panel dashboard-running-panel">
            <header><span>{text("正在执行", "Running now")}</span><b>{runningTasks.length}</b></header>
            <div className="dashboard-task-list">
              {runningTasks.length ? runningTasks.map((task) => (
                <article className="dashboard-running-card" key={task.id}>
                  <button type="button" className="dashboard-running-open" onClick={() => onOpenTask(task)}>
                    <small>{[projectNames?.[task.projectId], task.externalKey ?? task.identifier].filter(Boolean).join(" · ")}</small>
                    <strong>{task.title}</strong>
                  </button>
                  <div className="dashboard-running-footer">
                    <span className="task-processing is-running">
                      <img className="task-processing-glyph" src={processingAnimation} alt="" aria-hidden="true" />
                      <span className="task-processing-label">{text("AI 正在处理", "AI working")}</span>
                    </span>
                    <TaskConversationMenu
                      conversations={presentations[task.id].conversations}
                      onOpenConversation={onOpenConversation}
                    />
                  </div>
                </article>
              )) : <div className="dashboard-empty">{text("当前没有运行中的 Codex 会话。", "No Codex conversations are running.")}</div>}
            </div>
          </section>
        </div>

        <div className="dashboard-overview">
          <header className="dashboard-heading">
            <h2>{text("顶层议题完成度", "Top-level issue completion")}</h2>
            <div className="dashboard-hero-value">
              <strong>{projectCompletion.total > 0 ? `${projectCompletion.percentage}%` : "—"}</strong>
              <span>{projectCompletion.total > 0
                ? text(`${projectCompletion.accepted}/${projectCompletion.total} 个顶层议题完成`, `${projectCompletion.accepted}/${projectCompletion.total} top-level issues complete`)
                : text("暂无顶层议题", "No top-level issues")}
                {projectCompletion.workItems.total > 0 && <>
                  <br />
                  {text(
                    `${projectCompletion.workItems.completed}/${projectCompletion.workItems.total} 个目标执行项完成`,
                    `${projectCompletion.workItems.completed}/${projectCompletion.workItems.total} goal work items complete`,
                  )}
                </>}
              </span>
            </div>
          </header>

          <DashboardSummary
            projectId={projectId}
            summary={summaryBody}
            summaryReady={summaryReady}
            animateSummary={animateSummary}
            onSummaryAnimationStart={onSummaryAnimationStart}
          />
          {projectSummary?.summary && projectSummary.updatedAt && <p className="dashboard-summary-time">{text(
            `AI 总结更新于 ${new Date(projectSummary.updatedAt).toLocaleString(locale)}`,
            `AI summary updated ${new Date(projectSummary.updatedAt).toLocaleString(locale)}`,
          )}</p>}
        </div>

        <div className="dashboard-metrics">
          {metrics.map((metric) => {
            const percent = activeTasks.length ? Math.round((metric.value / activeTasks.length) * 100) : 0;
            return (
              <article className={`dashboard-metric tone-${metric.tone}`} key={metric.label}>
                <span className="dashboard-metric-label">{metric.label}</span>
                <div className="dashboard-metric-value">
                  <strong>{metric.value}</strong>
                  <b>{percent}%</b>
                </div>
                <span className="dashboard-metric-meter" aria-hidden="true">
                  <i style={{ width: `${percent}%` }} />
                </span>
              </article>
            );
          })}
        </div>

        <div className="dashboard-analysis-heading">
          <h2>{text("项目分析", "Project analysis")}</h2>
        </div>

        <div className="dashboard-grid">
          <section className="dashboard-panel dashboard-primary-panel dashboard-priority-panel">
            <header><span>{text("优先级", "Priority")}</span></header>
            <div className="dashboard-priority-list">
              {priorityCounts.map((item) => (
                <div className={`dashboard-priority-row priority-${item.priority}`} key={item.priority}>
                  <span className="dashboard-priority-name">
                    <PriorityIcon priority={item.priority} size={13} />
                    {item.label}
                  </span>
                  <span className="dashboard-priority-track">
                    <i style={{ width: `${tasks.length ? (item.count / tasks.length) * 100 : 0}%` }} />
                  </span>
                  <strong>{item.count}</strong>
                </div>
              ))}
            </div>
          </section>

          <section className="dashboard-panel dashboard-secondary-panel dashboard-role-panel">
            <header><span>{text("完成议题的负责人", "Completed issues by assignee")}</span><b>{roleContributions.length}</b></header>
            {roleContributions.length ? (
              <div className="dashboard-role-body">
                <div className="dashboard-role-stack" aria-hidden="true">
                  {roleContributions.map((item, index) => (
                    <i
                      className={`tone-${index % 5}`}
                      style={{ width: `${(item.count / completedTotal) * 100}%` }}
                      key={`${item.actor.type}:${item.actor.id}`}
                    />
                  ))}
                </div>
                <div className="dashboard-role-list">
                  {roleContributions.map((item, index) => (
                    <div className="dashboard-role-row" key={`${item.actor.type}:${item.actor.id}`}>
                      <ActorAvatar actor={actorKey(item.actor) === actorKey(currentUser) ? currentUser : item.actor} />
                      <span className="dashboard-role-copy">
                        <strong>{item.actor.name}</strong>
                        <small>{text(
                          `${item.count} 个已完成议题`,
                          `${item.count} completed ${item.count === 1 ? "issue" : "issues"}`,
                        )}</small>
                      </span>
                      <span className={`dashboard-role-share tone-${index % 5}`}>
                        {Math.round((item.count / completedTotal) * 100)}%
                      </span>
                    </div>
                  ))}
                </div>
              </div>
            ) : (
              <div className="dashboard-empty">{text("当前没有角色数据", "No role data")}</div>
            )}
          </section>

          <section className="dashboard-panel dashboard-secondary-panel dashboard-contribution-panel">
            <header><span>{text("议题最近更新分布", "Most recent issue updates")}</span></header>
            <div className="dashboard-contribution-body">
              <div className="dashboard-contribution-chart">
                <div className="dashboard-contribution-months" aria-hidden="true">
                  {monthMarkers.map((marker) => (
                    <span
                      style={{ gridColumn: marker.weekIndex + 1 }}
                      key={`${marker.weekIndex}-${marker.label}`}
                    >
                      {marker.label}
                    </span>
                  ))}
                </div>
                <div className="dashboard-contribution-main">
                  <div className="dashboard-contribution-weekdays" aria-hidden="true">
                    <span style={{ gridRow: 2 }}>{text("一", "M")}</span>
                    <span style={{ gridRow: 4 }}>{text("三", "W")}</span>
                    <span style={{ gridRow: 6 }}>{text("五", "F")}</span>
                  </div>
                  <div className="dashboard-contribution-grid" aria-label={text("按每个议题的最后更新日期计数", "Counts issues by their most recent update date")}>
                    {contributionWeeks.flat().map((day) => {
                      const level = day.count === 0
                        ? 0
                        : Math.min(4, Math.ceil((day.count / contributionMaximum) * 4));
                      return (
                        <span
                          className={`dashboard-contribution-cell level-${level}${day.future ? " is-future" : ""}`}
                          title={day.future ? undefined : text(
                            `${contributionDateFormatter.format(day.date)} · ${day.count} 个议题更新`,
                            `${contributionDateFormatter.format(day.date)} · ${day.count} issue ${day.count === 1 ? "update" : "updates"}`,
                          )}
                          key={day.key}
                        />
                      );
                    })}
                  </div>
                </div>
                <div className="dashboard-contribution-legend" aria-label={text("贡献强度图例", "Contribution intensity legend")}>
                  <span>{text("少", "Less")}</span>
                  {[0, 1, 2, 3, 4].map((level) => (
                    <i className={`dashboard-contribution-cell level-${level}`} key={level} />
                  ))}
                  <span>{text("多", "More")}</span>
                </div>
              </div>
            </div>
          </section>

          <section className="dashboard-panel dashboard-tertiary-panel dashboard-upcoming-panel">
            <header><span>{text("即将到期", "Due soon")}</span></header>
            <div className="dashboard-task-list">
              {upcomingTasks.length ? upcomingTasks.map((task) => (
                <button
                  type="button"
                  className="dashboard-upcoming-row"
                  onClick={() => onOpenTask(task)}
                  key={task.id}
                >
                  <img
                    src={displayedIssueStatus(hierarchy, task) === "in_review" ? dueDoneIcon : dueEditIcon}
                    alt=""
                    aria-hidden="true"
                  />
                  <strong>{task.title}</strong>
                  <time>ID: {task.externalKey ?? task.identifier} | {shortDate(task.dueDate!, locale)}</time>
                </button>
              )) : (
                <div className="dashboard-empty">{text("近期没有到期议题", "No issues are due soon")}</div>
              )}
            </div>
          </section>

          <section className="dashboard-panel dashboard-tertiary-panel dashboard-label-panel">
            <header><span>{text("标签分布", "Label distribution")} {Math.min(12, labelCounts.length)}</span></header>
            {visibleLabelCounts.length ? (
              <div className="dashboard-label-chart">
                {visibleLabelCounts.map((item) => (
                  <div className="dashboard-label-chart-row" key={item.label}>
                    <strong>{item.presentation.name}</strong>
                    <span>{Math.round((item.count / totalLabelAssignments) * 100)}% | <b>{item.count}</b></span>
                    <i
                      aria-hidden="true"
                      style={{
                        width: `${(item.count / maximumVisibleLabelCount) * 100}%`,
                        background: item.color,
                      }}
                    />
                  </div>
                ))}
              </div>
            ) : (
              <div className="dashboard-empty">{text("当前没有标签数据", "No label data")}</div>
            )}
          </section>

          <DashboardProgressChart progressData={progressData} todayValue={todayValue} />
        </div>
      </div>
    </div>
  );
}
