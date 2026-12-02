import { useEffect, useState } from "react";
import { getAiChatCatalog } from "../api";
import { useTaskboardI18n } from "../i18n";
import { DISPATCH_MODEL_STORAGE_KEY, taskboardStorage } from "../storage";
import type { AiChatModel } from "../types";
import { LinearIcon } from "./LinearIcon";

const EFFORT_LABELS: Record<string, [string, string]> = {
  none: ["关闭", "Off"],
  minimal: ["最低", "Minimal"],
  low: ["低", "Low"],
  medium: ["中", "Medium"],
  high: ["高", "High"],
  xhigh: ["极高", "Extra high"],
  max: ["最高", "Maximum"],
  ultra: ["超高", "Ultra"],
};

type DispatchSettings = { model?: string; reasoningEffort?: string };

export function readDispatchSettings(): DispatchSettings {
  const stored = taskboardStorage.getItem(DISPATCH_MODEL_STORAGE_KEY);
  if (!stored) return {};
  if (!stored.startsWith("{")) return { model: stored };
  try {
    const { model, reasoningEffort } = JSON.parse(stored);
    return typeof model === "string"
      ? { model, reasoningEffort: typeof reasoningEffort === "string" ? reasoningEffort : undefined }
      : {};
  } catch {
    return {};
  }
}

export function DispatchModelSettings() {
  const { text } = useTaskboardI18n();
  const [settings, setSettings] = useState(readDispatchSettings);
  const { model = "", reasoningEffort = "" } = settings;
  const [models, setModels] = useState<AiChatModel[] | null>(null);
  const [error, setError] = useState(false);
  const selectedModel = models?.find((candidate) => candidate.slug === model);
  const modelName = selectedModel?.displayName ?? model;
  const efforts = ["", ...(selectedModel?.supportedReasoningEfforts.filter(Boolean) ?? [])];
  const level = Math.max(0, efforts.indexOf(reasoningEffort));
  const effortName = (value: string) => value
    ? text(...(EFFORT_LABELS[value] ?? [value, value]))
    : text("模型默认", "Model default");
  const effortValue = effortName(efforts[level]);

  function save(next: DispatchSettings) {
    if (next.model) taskboardStorage.setItem(DISPATCH_MODEL_STORAGE_KEY, JSON.stringify(next));
    else taskboardStorage.removeItem(DISPATCH_MODEL_STORAGE_KEY);
    setSettings(next);
  }

  useEffect(() => {
    const controller = new AbortController();
    void getAiChatCatalog("local", controller.signal).then((catalog) => {
      setModels(catalog.models);
    }, () => {
      if (!controller.signal.aborted) setError(true);
    });
    return () => controller.abort();
  }, []);

  return (
    <div className="dispatch-model-settings no-drag">
      <button
        className="issue-run-trigger dispatch-model-trigger"
        type="button"
        popoverTarget="dispatch-model-settings"
        aria-label={modelName ? text(`提交模型 · ${modelName}`, `Submission model · ${modelName}`) : text("提交模型", "Submission model")}
        title={modelName
          ? `${modelName} · ${effortValue}`
          : text("跟随 Codex 默认", "Use Codex default")}
      >
        <LinearIcon name="terminal" />
        <span>{modelName || text("提交模型", "Submission model")}</span>
        <LinearIcon name="chevronDown" />
      </button>
      <div className="dispatch-model-panel" id="dispatch-model-settings" popover="auto">
        <label htmlFor="dispatch-model">{text("提交模型", "Submission model")}</label>
        <select
          id="dispatch-model"
          value={model}
          onChange={(event) => {
            const value = event.currentTarget.value;
            const nextModel = models?.find((candidate) => candidate.slug === value);
            save({
              model: value || undefined,
              reasoningEffort: nextModel?.supportedReasoningEfforts.includes(reasoningEffort)
                ? reasoningEffort || undefined
                : undefined,
            });
          }}
        >
          <option value="">{text("跟随 Codex 默认", "Use Codex default")}</option>
          {model && !models?.some((candidate) => candidate.slug === model) && (
            <option value={model} disabled>{modelName}</option>
          )}
          {models?.map((candidate) => (
            <option key={candidate.slug} value={candidate.slug}>{candidate.displayName}</option>
          ))}
        </select>
        <div className="dispatch-effort">
          <div className="dispatch-effort-heading">
            <label htmlFor={efforts.length > 1 ? "dispatch-effort" : undefined}>
              {text("推理强度", "Reasoning effort")}
            </label>
            <output htmlFor={efforts.length > 1 ? "dispatch-effort" : undefined}>
              {efforts.length > 1 ? effortValue : selectedModel
                ? text("不可调", "Fixed by model")
                : text("选择模型后可调", "Select a model to adjust")}
            </output>
          </div>
          {efforts.length > 1 && <>
            <input
              id="dispatch-effort"
              type="range"
              min={0}
              max={efforts.length - 1}
              step={1}
              value={level}
              aria-valuetext={effortValue}
              list="dispatch-effort-levels"
              onChange={(event) => save({
                model,
                reasoningEffort: efforts[Number(event.currentTarget.value)] || undefined,
              })}
            />
            <datalist id="dispatch-effort-levels">
              {efforts.map((effort, index) => (
                <option key={effort} value={index} label={effortName(effort)} />
              ))}
            </datalist>
          </>}
        </div>
        <p>{error || models?.length === 0
          ? text("无法读取 Codex 模型目录。", "Could not load the Codex model catalog.")
          : models === null
            ? text("正在读取模型…", "Loading models…")
            : text("适用于所有项目的手动议题提交。", "Applies to manual issue submissions across all projects.")}</p>
      </div>
    </div>
  );
}
