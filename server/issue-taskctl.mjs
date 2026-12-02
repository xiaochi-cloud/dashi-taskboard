import { fileURLToPath } from "node:url";

const taskctlPath = fileURLToPath(new URL("../cli/taskctl.mjs", import.meta.url));

export function issueTaskctlCommand(runtimePath) {
  const powershell = process.platform === "win32";
  const quote = (value) => `'${value.replaceAll("'", powershell ? "''" : "'\\''")}'`;
  return `${powershell ? "& " : ""}${quote(process.execPath)} ${quote(taskctlPath)} --runtime-file ${quote(runtimePath)}`;
}
