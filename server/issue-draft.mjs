import { ApiError, assertPlainObject, stringField } from "../shared/api-fields.mjs";
import { signalProcessTree } from "../shared/process-tree.mjs";
import { spawnCodexTurn } from "./ai-chat-process.mjs";

export async function generateIssueDraft(notes, options) {
  const prompt = [
    "Turn the supplied notes into one editable Taskboard issue draft, using the language of the notes.",
    "Write a concise one-line title and a Markdown description with the requested outcome and concrete acceptance criteria. Preserve the stated scope. Identify essential unknowns without inventing facts.",
    'Return only a JSON object with two string fields, "title" and "description". Do not call any tools or perform the work described in the notes.',
    JSON.stringify({ notes }),
  ].join("\n\n");
  return generateIssueJson(prompt, options, (draft) => {
    assertPlainObject(draft);
    return {
      title: stringField(draft.title, "title", { required: true, maxLength: 240 }).replace(/[\r\n]+/g, " "),
      description: stringField(draft.description, "description", { required: true, maxLength: 100_000 }),
    };
  }, "ISSUE_DRAFT_FAILED", "Codex could not generate an issue draft");
}

export async function generateIssueJson(prompt, { executable, workspacePath, env }, parse, errorCode, errorMessage) {
  let output;
  const { child, completion } = spawnCodexTurn({
    executable,
    args: [
      "exec", "--ephemeral", "--json", "--color", "never",
      "--ignore-user-config", "--ignore-rules", "--skip-git-repo-check",
      "--disable", "hooks", "--disable", "apps", "--disable", "plugins",
      "-C", workspacePath, "-s", "read-only",
      "-c", 'approval_policy="never"', "-c", "project_doc_max_bytes=0", "-",
    ],
    prompt,
    env,
    onRawEvent: (event) => {
      if (event.type === "item.completed" && event.item?.type === "agent_message") {
        output = event.item.text;
      }
    },
  });
  const timeout = setTimeout(() => signalProcessTree(child, "SIGKILL"), 90_000);
  try {
    const result = await completion;
    if (result.exitCode !== 0) throw new Error("Codex draft generation failed");
    return parse(JSON.parse(output));
  } catch {
    throw new ApiError(502, errorCode, errorMessage);
  } finally {
    clearTimeout(timeout);
  }
}
