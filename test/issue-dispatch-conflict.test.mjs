import assert from "node:assert/strict";
import { mkdtemp, realpath, rm, writeFile } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { test } from "node:test";

import { createTaskboardServer } from "../server/index.mjs";

test("a saved comment can be retried after the bound Codex session releases its writer", async () => {
  const directory = await realpath(await mkdtemp(path.join(os.tmpdir(), "taskboard-dispatch-conflict-")));
  const executable = path.join(directory, "fake-codex.mjs");
  await writeFile(executable, `#!/usr/bin/env node
import { createInterface } from "node:readline";
let busy = true;
for await (const line of createInterface({ input: process.stdin })) {
  const { id, method, params } = JSON.parse(line);
  if (id === undefined) continue;
  let result;
  if (method === "initialize") result = {};
  if (method === "thread/resume") {
    if (busy) {
      busy = false;
      console.log(JSON.stringify({ id, error: { code: -32600,
        message: "thread " + params.threadId + " already has an active writer" } }));
      continue;
    }
    result = { thread: { id: params.threadId } };
  }
  if (method === "turn/start") result = { turn: { id: "retry-turn" } };
  console.log(JSON.stringify({ id, result }));
}
`, { mode: 0o755 });
  const app = createTaskboardServer({
    dataDirectory: directory,
    codexExecutable: executable,
    codexStatePath: path.join(directory, "missing-codex-state.json"),
  });
  try {
    const project = app.database.createProject({ id: "project", name: "Project", workspacePath: directory });
    const actor = { type: "user", id: "test-user", name: "Test User", avatarUrl: null };
    const binding = {
      threadId: "bound-thread",
      codexProjectId: project.id,
      codexProjectKind: "local",
      codexHostId: "local",
      workspacePath: directory,
    };
    const task = app.database.createTask({
      title: "Retry feedback", projectId: project.id, status: "in_review", actor, threadBinding: binding,
      description: "", priority: "none", labels: [], assignee: actor, startDate: null, dueDate: null,
    });
    const comment = app.database.createComment(task.id, { actor, body: "Saved feedback" });
    const thread = app.database.createAiChatThread({
      title: task.title,
      origin: { projectId: project.id, projectName: project.name, issueId: task.id, workspacePath: directory },
      model: "gpt-test", reasoningEffort: "low", sandbox: "workspace-write",
    });
    app.database.updateAiChatThread(thread.id, { codexThreadId: binding.threadId });
    const address = await app.listen({ host: "127.0.0.1", port: 0 });
    const dispatch = () => fetch(`http://127.0.0.1:${address.port}/api/local/ai/issues/${task.id}/dispatch`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ commentId: comment.id }),
    });

    const conflict = await dispatch();
    assert.equal(conflict.status, 409);
    assert.equal((await conflict.json()).error.code, "CODEX_THREAD_IN_USE");
    assert.equal(app.database.listAiChatRuns(thread.id).length, 0);

    const retry = await dispatch();
    assert.equal(retry.status, 202);
    const dispatched = await retry.json();
    assert.equal(dispatched.thread.codexThreadId, binding.threadId);
    assert.equal(app.database.listComments(task.id).length, 1);
    assert.equal(app.database.listAiChatEvents(thread.id)[0].data.taskboardCommentId, comment.id);
  } finally {
    await app.close();
    await rm(directory, { recursive: true, force: true });
  }
});
