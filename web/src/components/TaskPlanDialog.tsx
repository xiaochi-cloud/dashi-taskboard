import { useEffect, useRef, useState } from "react";
import { ApiError, createTaskPlan, requestTaskPlan } from "../api";
import { useTaskboardI18n } from "../i18n";
import type { CreatedTaskPlan, Task, TaskPlanDraft } from "../types";
import "./TaskPlanDialog.css";

interface TaskPlanDialogProps {
  goal: Task | null;
  projects: { id: string; name: string }[];
  initialProjectId: string;
  temporaryProjectId: string;
  onClose: () => void;
  onCreated: (result: CreatedTaskPlan) => void;
}

export function TaskPlanDialog({ goal, projects, initialProjectId, temporaryProjectId, onClose, onCreated }: TaskPlanDialogProps) {
  const { text, language } = useTaskboardI18n();
  const dialog = useRef<HTMLDialogElement>(null);
  const heading = useRef<HTMLHeadingElement>(null);
  const generation = useRef<AbortController | null>(null);
  const [projectId, setProjectId] = useState(goal?.projectId ?? initialProjectId);
  const [notes, setNotes] = useState("");
  const [includeProjectDocs, setIncludeProjectDocs] = useState(true);
  const [draft, setDraft] = useState<TaskPlanDraft | null>(null);
  const [instruction, setInstruction] = useState("");
  const [pending, setPending] = useState<"draft" | "create" | null>(null);
  const [error, setError] = useState("");
  const plan = draft?.plan;
  const hasPlan = Boolean(plan);
  const firstReady = plan?.tasks.find((task) => task.executor === "codex" && task.dependsOn.length === 0);
  const canStart = Boolean(firstReady && plan?.questions.length === 0 && projectId !== temporaryProjectId);

  useEffect(() => {
    const modal = dialog.current;
    modal?.showModal();
    return () => {
      generation.current?.abort();
      modal?.close();
    };
  }, []);

  useEffect(() => {
    if (hasPlan) heading.current?.focus();
  }, [hasPlan]);

  async function generate(revise: boolean) {
    if (pending || !projectId || (!goal && !notes.trim()) || (revise && !instruction.trim())) return;
    const controller = new AbortController();
    generation.current = controller;
    setPending("draft");
    setError("");
    try {
      setDraft(await requestTaskPlan({
        projectId,
        goalId: goal?.id,
        notes: notes.trim(),
        includeProjectDocs,
        ...(revise ? { plan, instruction: instruction.trim() } : {}),
      }, controller.signal));
      setInstruction("");
    } catch (cause) {
      if (!controller.signal.aborted) setError(cause instanceof ApiError && cause.code === "PLAN_GOAL_CHANGED"
        ? text("议题已变化，请回到详情重新打开计划。", "The issue changed. Reopen planning from its details.")
        : text("Codex 未能生成计划。请重试或检查本机 Codex 登录状态。", "Codex could not generate a plan. Retry or check that Codex is signed in."));
    } finally {
      if (!controller.signal.aborted) setPending(null);
    }
  }

  async function create(start: boolean) {
    if (!draft || pending || (start && !canStart)) return;
    setPending("create");
    setError("");
    try {
      onCreated(await createTaskPlan({
        projectId,
        goalId: goal?.id,
        goalVersion: draft.goalVersion,
        projectDocsVersion: draft.projectDocsVersion,
        notes: notes.trim(),
        plan: draft.plan,
        start,
        language,
      }));
    } catch (cause) {
      const needsWorkspace = cause instanceof ApiError
        && ["PLAN_WORKSPACE_REQUIRED", "PROJECT_WORKSPACE_UNAVAILABLE"].includes(cause.code);
      setError(needsWorkspace
        ? text("当前项目缺少可用工作区。可以仅创建任务，或关联工作区后再派发。", "This project needs an execution workspace. Create tasks now or link a workspace before dispatching.")
        : cause instanceof Error ? cause.message : text("任务计划保存失败。", "Could not save the task plan."));
    } finally {
      setPending(null);
    }
  }

  return (
    <dialog ref={dialog} className="task-dialog task-plan-dialog" aria-labelledby="task-plan-title"
      onCancel={(event) => {
        event.preventDefault();
        if (pending !== "create") onClose();
      }}>
      <header className="dialog-header">
        <div>
          <h1 id="task-plan-title">{goal ? text("AI 拆解任务", "Plan tasks with AI") : text("交给 AI 一件事", "Plan a goal with AI")}</h1>
          {goal && <p>{goal.identifier} · {goal.title}</p>}
        </div>
        <button type="button" className="button secondary" disabled={pending === "create"} onClick={onClose}>
          {text("关闭", "Close")}
        </button>
      </header>
      <div className="task-plan-body" aria-busy={pending !== null}>
        {!plan ? (
          <div className="task-plan-inputs">
            {!goal && <label>
              {text("项目", "Project")}
              <select value={projectId} disabled={pending !== null} onChange={(event) => setProjectId(event.target.value)}>
                {projects.map((project) => <option key={project.id} value={project.id}>{project.name}</option>)}
              </select>
            </label>}
            <label>
              {goal ? text("补充这次要做的事", "Add context for this plan") : text("想完成什么？", "What do you want to accomplish?")}
              <textarea value={notes} onChange={(event) => setNotes(event.target.value)} disabled={pending !== null}
                maxLength={20_000} rows={6} placeholder={goal
                  ? text("AI 会参考议题正文和近期评论。可以补充最新决定或来源链接。", "AI will use the issue and its recent comments. Add decisions or sources.")
                  : text("描述想要的结果，可以加上讨论、约束或来源链接。", "Describe the outcome. Add discussion notes, constraints or source links.")} />
            </label>
            <label className="task-plan-source">
              <input type="checkbox" checked={includeProjectDocs} disabled={pending !== null}
                onChange={(event) => setIncludeProjectDocs(event.target.checked)} />
              {text("参考项目文档", "Use project documentation")}
            </label>
          </div>
        ) : <>
          <div className="task-plan-summary">
            <div>
              <h2 ref={heading} tabIndex={-1}>{plan.title}</h2>
              <p>{plan.summary}</p>
              {Boolean(draft?.projectDocsVersion) && <p>{text(
                `已参考项目文档 v${draft?.projectDocsVersion}`,
                `Based on project documentation v${draft?.projectDocsVersion}`,
              )}</p>}
            </div>
            <button type="button" className="button secondary" disabled={pending !== null} onClick={() => setDraft(null)}>
              {text("修改上下文", "Edit context")}
            </button>
          </div>
          {plan.questions.length > 0 && <section className="task-plan-questions">
            <h3>{text("开工前需要确认", "Decisions needed before starting")}</h3>
            <ul>{plan.questions.map((question, index) => <li key={index}>{question}</li>)}</ul>
          </section>}
          <ol className="task-plan-list">
            {plan.tasks.map((task, index) => (
              <li key={task.key} className="task-plan-item">
                <div className="task-plan-item-header">
                  <h3>{task.title}</h3>
                  <select aria-label={text(`${task.title} 的负责人`, `Assignee for ${task.title}`)}
                    value={task.executor} disabled={pending !== null} onChange={(event) => {
                      const executor = event.target.value as "codex" | "user";
                      setDraft((current) => current && {
                        ...current,
                        plan: {
                          ...current.plan,
                          tasks: current.plan.tasks.map((item) => item.key === task.key ? { ...item, executor } : item),
                        },
                      });
                    }}>
                    <option value="codex">Codex</option>
                    <option value="user">{text("我负责", "I’ll do it")}</option>
                  </select>
                </div>
                <p>{task.output}</p>
                <p className="task-plan-dependencies">{task.dependsOn.length > 0
                  ? text("等待 ", "Waiting for ") + task.dependsOn.map((key) => plan.tasks.find((item) => item.key === key)?.title).join(" · ")
                  : text("可独立开始", "Can start independently")}</p>
                <details open={index === 0}>
                  <summary>{text("负责范围、输入和验收", "Responsibility, inputs and acceptance")}</summary>
                  <dl>
                    <dt>{text("负责范围", "Responsibility")}</dt><dd>{task.responsibility}</dd>
                    <dt>{text("所需输入", "Inputs")}</dt><dd>{task.input}</dd>
                    <dt>{text("验收标准", "Acceptance")}</dt><dd>{task.acceptance}</dd>
                  </dl>
                </details>
              </li>
            ))}
          </ol>
          <form className="task-plan-revise" onSubmit={(event) => { event.preventDefault(); void generate(true); }}>
            <label htmlFor="task-plan-instruction">{text("让 AI 修改计划", "Tell AI what to change")}</label>
            <div>
              <input id="task-plan-instruction" value={instruction} onChange={(event) => setInstruction(event.target.value)}
                maxLength={4000} disabled={pending !== null}
                placeholder={text("例如：联调由我负责，前后端并行", "For example: I’ll do integration. Build the UI and API in parallel.")} />
              <button className="button secondary" type="submit" disabled={pending !== null || !instruction.trim()}>
                {text("更新计划", "Revise plan")}
              </button>
            </div>
          </form>
        </>}
        {error && <p className="task-plan-error" role="alert">{error}</p>}
      </div>
      <footer className="dialog-footer task-plan-footer">
        <p role="status">{pending === "draft" ? text("Codex 正在整理计划…", "Codex is preparing the plan…")
          : pending === "create" ? text("正在创建目标和任务…", "Creating the goal and tasks…")
          : plan && canStart ? text(
            `首项执行：${firstReady?.title}。其余 Codex 任务进入待认领。`,
            `Starts with ${firstReady?.title}. Other Codex tasks move to Todo.`,
          ) : plan && projectId === temporaryProjectId ? text("临时任务可以保存。选择有工作区的项目即可派发。", "You can save temporary tasks. Choose a project with a workspace to dispatch.")
            : plan ? text("处理待确认问题，并保留一项可独立开始的 Codex 任务，即可派发。", "Resolve open questions and include a Codex task that can start independently.")
            : text("生成后可以先查看和修改计划。", "Review and revise the plan before creating issues.")}</p>
        <div className="dialog-actions">
          {plan ? <>
            <button type="button" className="button secondary" disabled={pending !== null} onClick={() => void create(false)}>
              {text("仅创建任务", "Create tasks only")}
            </button>
            <button type="button" className="button primary" disabled={pending !== null || !canStart} onClick={() => void create(true)}>
              {text("创建并开始执行", "Create and start")}
            </button>
          </> : <button type="button" className="button primary" disabled={pending !== null || !projectId || (!goal && !notes.trim())}
            onClick={() => void generate(false)}>{text("生成任务计划", "Generate plan")}</button>}
        </div>
      </footer>
    </dialog>
  );
}
