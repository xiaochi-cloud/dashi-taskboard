import { useEffect, useState } from "react";
import { getAiChatCatalog } from "../api";
import { useTaskboardI18n } from "../i18n";
import { DISPATCH_MODEL_STORAGE_KEY, taskboardStorage } from "../storage";
import type { AiChatModel } from "../types";

export function readDispatchModel() {
  return taskboardStorage.getItem(DISPATCH_MODEL_STORAGE_KEY) ?? "";
}

export function DispatchModelSettings() {
  const { text } = useTaskboardI18n();
  const [model, setModel] = useState(readDispatchModel);
  const [models, setModels] = useState<AiChatModel[] | null>(null);
  const [error, setError] = useState(false);
  const modelName = models?.find((candidate) => candidate.slug === model)?.displayName ?? model;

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
        className="project-automation-trigger"
        type="button"
        popoverTarget="dispatch-model-settings"
        title={modelName || text("跟随 Codex 默认", "Use Codex default")}
      >
        {text("提交模型", "Submission model")}{modelName && ` · ${modelName}`}
      </button>
      <div className="dispatch-model-panel" id="dispatch-model-settings" popover="auto">
        <label htmlFor="dispatch-model">{text("提交模型", "Submission model")}</label>
        <select
          id="dispatch-model"
          value={model}
          onChange={(event) => {
            const value = event.currentTarget.value;
            if (value) taskboardStorage.setItem(DISPATCH_MODEL_STORAGE_KEY, value);
            else taskboardStorage.removeItem(DISPATCH_MODEL_STORAGE_KEY);
            setModel(value);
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
        <p>{error || models?.length === 0
          ? text("无法读取 Codex 模型目录。", "Could not load the Codex model catalog.")
          : models === null
            ? text("正在读取模型…", "Loading models…")
            : text("适用于所有项目的手动议题提交。", "Applies to manual issue submissions across all projects.")}</p>
      </div>
    </div>
  );
}
