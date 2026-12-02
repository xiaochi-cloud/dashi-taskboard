import { getTaskboardI18n, type TaskboardLanguage } from "./i18n";
import type { ActorIdentity, AssigneeTarget } from "./types";

export const CODEX_AGENT_ACTOR: ActorIdentity = {
  type: "agent",
  id: "codex-agent",
  name: "Codex Agent",
  avatarUrl: null,
};

export function actorKey(actor: ActorIdentity): string {
  return `${actor.type}:${actor.id}`;
}

export function actorForAssigneeTarget(
  target: AssigneeTarget,
  currentUser: ActorIdentity,
): ActorIdentity {
  return target === "codex-agent" ? CODEX_AGENT_ACTOR : currentUser;
}

export function assigneeTargetForActor(
  actor: ActorIdentity,
  currentUser: ActorIdentity,
): AssigneeTarget | undefined {
  if (actor.type === "agent") return "codex-agent";
  return actor.id === currentUser.id ? "current-user" : undefined;
}

export function assigneeWorkflowHint(language: TaskboardLanguage): string {
  return getTaskboardI18n(language).text(
    "选「我」由你负责，选 Codex Agent 标记为 AI 负责。改负责人只更新归属。项目开启自动认领后，两种负责人都适用。依赖已完成的「等待认领」议题由 Codex 认领后进入「处理中」，验证后转为「等你确认」。也可在议题详情页右上角点「立即触发」。",
    "Choose yourself to own the issue, or Codex Agent to assign it to AI. Changing the assignee only updates ownership. Project auto-claim applies to either assignee. Codex can claim To do issues with finished dependencies, move them to In progress, then to In review after verification. To start manually, select Run now in the top-right corner of the issue page.",
  );
}
