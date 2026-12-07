import { useEffect, useMemo, useRef, useState } from "react";
import { getAiChatThread, getNativeIssueRunHistory } from "../api";
import { aiChatEventStatus, filterVisibleAiEvents } from "../aiChatState";
import { useTaskboardI18n } from "../i18n";
import type { AiChatEvent, AiChatThreadSnapshot, Task } from "../types";
import { LinearIcon } from "./LinearIcon";
import "./IssueRunHistory.css";

type RunHistory = Pick<AiChatThreadSnapshot, "runs" | "events">;

function stepKind(event: AiChatEvent) {
  if (event.role === "user" || event.role === "assistant") return "message";
  if (event.type === "command" || event.type === "command_execution") return "command";
  return "activity";
}

function stepDetails(event: AiChatEvent) {
  return [event.data?.command, event.data?.output, event.data?.detail]
    .filter((value): value is string => typeof value === "string" && value !== event.content)
    .join("\n\n");
}

export function IssueRunHistory({ task, threadId, nativeIssueAvailable, commentId, commentAt, onClose }: {
  task: Pick<Task, "id" | "identifier" | "title">;
  threadId?: string;
  nativeIssueAvailable?: boolean;
  commentId?: string;
  commentAt?: string;
  onClose: () => void;
}) {
  const { text, locale } = useTaskboardI18n();
  const dialog = useRef<HTMLDialogElement>(null);
  const [history, setHistory] = useState<RunHistory | null>(null);
  const [nativeHistory, setNativeHistory] = useState(!threadId);
  const [loadError, setLoadError] = useState(false);
  const [retry, setRetry] = useState(0);
  const [selectedId, setSelectedId] = useState<string>();
  const [query, setQuery] = useState("");
  const [filter, setFilter] = useState("all");
  const [checkedAt, setCheckedAt] = useState(Date.now);
  const taskId = task.id;

  useEffect(() => {
    const modal = dialog.current;
    modal?.showModal();
    return () => modal?.close();
  }, []);

  useEffect(() => {
    const controller = new AbortController();
    let useNative = !threadId;
    let timer: number;
    async function refresh() {
      try {
        let result: RunHistory | null = threadId && !useNative ? await getAiChatThread(threadId, controller.signal) : null;
        if (controller.signal.aborted) return;
        if (!result || (nativeIssueAvailable && result.runs.length === 0)) {
          useNative = true;
          result = await getNativeIssueRunHistory(taskId, commentId, controller.signal);
        }
        if (controller.signal.aborted) return;
        setHistory(result);
        setNativeHistory(useNative);
        setCheckedAt(Date.now());
        setLoadError(false);
        if (result.runs.some((run) => run.status === "running")) {
          timer = window.setTimeout(refresh, 2_000);
        }
      } catch {
        if (!controller.signal.aborted) setLoadError(true);
      }
    }
    void refresh();
    return () => {
      controller.abort();
      window.clearTimeout(timer);
    };
  }, [taskId, threadId, nativeIssueAvailable, commentId, retry]);

  const runs = useMemo(() => [...(history?.runs ?? [])].reverse(), [history]);
  const commentRun = commentAt ? runs.find((run) => run.startedAt && Date.parse(run.startedAt) <= Date.parse(commentAt)) : undefined;
  const run = runs.find(({ id }) => id === selectedId) ?? commentRun ?? runs[0];
  const index = runs.indexOf(run);
  const steps = useMemo(() => run
    ? filterVisibleAiEvents(history?.events.filter(({ runId }) => runId === run.id) ?? [])
    : [], [history, run]);
  const term = query.trim().toLocaleLowerCase();
  const visible = steps.filter((step) => (
    (filter === "all" || stepKind(step) === filter) &&
    (!term || [step.content, stepDetails(step)].some((value) => value.toLocaleLowerCase().includes(term)))
  ));
  const commands = steps.filter((step) => stepKind(step) === "command").length;
  const statusLabels = {
    running: text("运行中", "Running"),
    completed: text("已完成", "Completed"),
    failed: text("失败", "Failed"),
    interrupted: text("已中断", "Interrupted"),
  };
  const start = run?.startedAt ? Date.parse(run.startedAt) : NaN;
  const end = run?.finishedAt ? Date.parse(run.finishedAt) : run?.status === "running" ? checkedAt : NaN;
  const duration = end - start;
  const durationLabel = Number.isFinite(duration) && duration >= 0
    ? new Intl.NumberFormat(locale, { style: "unit", unit: "second", maximumFractionDigits: 1 }).format(duration / 1000)
    : null;
  const time = new Intl.DateTimeFormat(locale, { timeStyle: "medium" });
  const dateTime = new Intl.DateTimeFormat(locale, { dateStyle: "medium", timeStyle: "short" });
  const timedSteps = steps.flatMap((step) => {
    const timestamp = step.createdAt ? Date.parse(step.createdAt) : NaN;
    return timestamp >= start && timestamp <= end ? [{ step, timestamp }] : [];
  });

  function switchRun(offset: number) {
    setSelectedId(runs[index + offset]?.id);
    setQuery("");
    setFilter("all");
  }

  return (
    <dialog className="task-dialog issue-run-history" ref={dialog} aria-labelledby="issue-run-title"
      onKeyDown={(event) => { if (event.key === "Escape") event.stopPropagation(); }}
      onCancel={(event) => { event.preventDefault(); onClose(); }}>
      <header className="issue-run-header">
        <div className="issue-run-heading">
          <h2 id="issue-run-title">{nativeHistory
            ? text("关联会话运行日志", "Linked conversation run log")
            : text("运行进度", "Run progress")}</h2>
          <p>{task.identifier} · {task.title}</p>
        </div>
        <button type="button" className="issue-run-icon" onClick={onClose} aria-label={text("关闭运行进度", "Close run progress")}>
          <LinearIcon name="close" />
        </button>
      </header>
      {loadError && (
        <div className="issue-run-empty" role="alert">
          {text("无法读取运行记录。", "Could not load run history.")}
          <button type="button" className="button secondary" onClick={() => { setLoadError(false); setRetry(retry + 1); }}>
            {text("重试", "Retry")}
          </button>
        </div>
      )}
      {!history && !loadError && <p className="issue-run-empty" role="status">{text("正在读取运行记录…", "Loading run history…")}</p>}
      {history && !run && !loadError && <p className="issue-run-empty">{text("此会话暂无运行记录。", "This conversation has no runs yet.")}</p>}
      {run && (
        <>
          <div className="issue-run-summary">
            <span className="issue-run-status" data-status={run.status} role="status">{statusLabels[run.status]}</span>
            {Number.isFinite(start) && <time dateTime={run.startedAt}>{dateTime.format(start)}</time>}
            {durationLabel && <span>{text("用时", "Elapsed")} {durationLabel}</span>}
            <span>{text(`${commands} 条命令`, `${commands} commands`)}</span>
            {runs.length > 1 && (
              <div className="issue-run-navigation" role="group" aria-label={text("切换运行", "Switch run")}>
                <button type="button" className="issue-run-icon" aria-label={text("较新一轮", "Newer run")} disabled={index === 0} onClick={() => switchRun(-1)}>
                  <LinearIcon name="chevronLeft" />
                </button>
                <span>{index + 1} / {runs.length}</span>
                <button type="button" className="issue-run-icon" aria-label={text("较早一轮", "Older run")} disabled={index === runs.length - 1} onClick={() => switchRun(1)}>
                  <LinearIcon name="chevronRight" />
                </button>
              </div>
            )}
          </div>
          {duration > 0 && timedSteps.length > 0 && (
            <div className="issue-run-timing" aria-hidden="true">
              <span>0s</span>
              <div className="issue-run-track">
                {timedSteps.map(({ step, timestamp }) => <i key={step.id} data-kind={stepKind(step)}
                  style={{ left: `${((timestamp - start) / duration) * 100}%` }} />)}
              </div>
              <span>{durationLabel}</span>
            </div>
          )}
          <div className="issue-run-toolbar">
            <label className="issue-run-search">
              <LinearIcon name="search" />
              <input type="search" placeholder={text("搜索本次运行", "Search this run")}
                aria-label={text("搜索本次运行", "Search this run")} value={query} onChange={(event) => setQuery(event.target.value)} />
            </label>
            <span className="issue-run-count" role="status">{text(`${visible.length} 个步骤`, `${visible.length} steps`)}</span>
            <select aria-label={text("筛选步骤", "Filter steps")} value={filter} onChange={(event) => setFilter(event.target.value)}>
              <option value="all">{text("全部步骤", "All steps")}</option>
              <option value="message">{text("消息", "Messages")}</option>
              <option value="command">{text("命令", "Commands")}</option>
              <option value="activity">{text("其他活动", "Other activity")}</option>
            </select>
          </div>
          <div className="issue-run-body" key={run.id}>
            {run.error && <p className="issue-run-error">{run.error}</p>}
            {visible.length ? (
              <ol className="issue-run-steps">
                {visible.map((step) => {
                  const kind = stepKind(step);
                  const label = kind === "command" ? text("命令", "Command")
                    : step.role === "assistant" ? "Codex"
                    : step.role === "user" ? text("请求", "Request")
                    : step.role === "error" ? text("错误", "Error")
                    : text("活动", "Activity");
                  const detail = stepDetails(step);
                  const eventTime = step.createdAt ? Date.parse(step.createdAt) : NaN;
                  return (
                    <li key={step.id} className="issue-run-step" data-kind={kind} data-status={aiChatEventStatus(step)}>
                      <div className="issue-run-step-meta">
                        {Number.isFinite(eventTime) && <time dateTime={step.createdAt}>{time.format(eventTime)}</time>}
                        <strong>{label}</strong>
                        {kind !== "message" && aiChatEventStatus(step) === "failed" && <span>{statusLabels.failed}</span>}
                      </div>
                      <details>
                        <summary>{step.content.trim().split("\n")[0] || label}</summary>
                        <pre>{[step.content, detail].filter(Boolean).join("\n\n")}</pre>
                      </details>
                    </li>
                  );
                })}
              </ol>
            ) : <p className="issue-run-empty">{steps.length
              ? text("未找到匹配的步骤。试试其他关键词或筛选。", "No matching steps. Try another search or filter.")
              : text("本次运行暂无步骤。", "No steps recorded for this run yet.")}</p>}
          </div>
        </>
      )}
    </dialog>
  );
}
