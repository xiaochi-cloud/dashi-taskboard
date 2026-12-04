---
name: taskboard-release
description: 执行 Codex Taskboard 仓库的基础交付流程，包括同步 develop、验收功能、部署本机 App、推送 master 和编写中文提交说明。用户要求合并 Taskboard 改动、更新本地安装或完成一轮交付时使用。单独管理议题用 manage-taskboard。
---

# Taskboard 发布流程

按仓库根目录的 `AGENTS.md` 执行评审和验收。先确认本轮要交付的功能、对应提交和授权范围。默认只维护 `develop` 和 `master` 两条长期分支。只有用户要求公开发布版本时才走标签、安装包和 GitHub Release 流程。

1. **同步开发分支。** `git fetch origin` 后核对工作树和两条远端分支。从最新 `origin/develop` 开始，把 `origin/master` 的最新提交同步进开发基线。有并行工作时用隔离工作树。合并现有改动前检查是否已包含、是否是同一功能的不同移植，以及是否还在开发或评审。保留无关工作树里的未提交改动。
2. **开发并验收。** 在开发分支完成改动，写中文提交标题，说明用户能使用什么功能或哪个问题被修复。交付合并提交也用中文，如「交付议题创建、评论派发和交付验收」。保留已有的贡献者提交。实走入口、操作、数据变化和可见结果，核对对应提交的检查结果。需要用户确认或 GPT-6 Pro 评审时，按 `AGENTS.md` 在正式交付前完成。验收预览可使用独立运行环境。
3. **合入本地 `master`，部署并验证。** 从最新 `origin/master` 合入已验收的开发提交，从合并后的 `master` 提交构建。macOS 本地目标为 `~/Applications/Codex Taskboard Local.app`。Web 改动运行 `npm run build:web`，把 `dist/web` 的新静态资源复制到 App 内的 `Contents/Resources/app/dist/web`，最后替换入口 HTML。更新已签名的 App 时，先在临时副本更新资源，按本机原有签名方式签名并校验，再切换安装。服务端或注入逻辑改动按 `npm run app:prepare` 生成 App 运行资源并让对应进程重新加载。原生 Launcher 改动走仓库的 macOS 本地打包流程。沿用用户数据目录，串行更新本机安装。用桌面启动器的实际运行描述符核对服务返回的入口及资源，打开 Codex 内的 Taskboard 验证本轮功能。记录构建提交 SHA、运行验证和仍待确认的项。
4. **推送并核对。** 本地交付通过后，按授权推送 `develop` 和 `master`，核对远端 `master` 包含已验证的提交。遇到远端推进或合并冲突，先查清差异并重新验证受影响的路径，再以可快进的方式推送。部署未通过时暂停推送并报告具体阻塞。交付结果写明功能、运行证据、远端提交和 CI 状态。
