# CC Dashboard

> Web dashboard for managing multiple Claude Code instances

---

## ⚠️ 优先级规则（最高）

1. **称呼规则**：每次回复前必须使用"Boss"作为称呼
2. **决策确认**：遇到不确定的代码设计问题时，必须先询问 Boss，不得直接行动
3. **代码开发管理**：所有涉及开发代码的任务，一律使用 git 和 worktree 进行开发管理

---

## 🚨 部署铁律（两次事故血的教训，再犯就换 Codex）

> **2026-02-06**: 直接改生产代码 → Dashboard 崩溃，所有对话丢失
> **2026-02-12**: 功能做完后未经确认直接重启生产服务

**功能做完之后的唯一正确动作：汇报结果，等 Boss 指令。**

以下三个命令，**每一个**都必须 Boss 明确说"行/好/做吧"之后才能执行：

1. `git merge` — 合并到 main
2. `npm run build` — 在 main/Tools/ 中构建
3. `launchctl kickstart` — 重启服务

**违规判定**：只要 Boss 没有在当前对话中明确确认，就视为未授权。"做完了"不等于"可以部署"。

---

## Quick Start

```bash
npm install
npm run dev
# Open http://localhost:3000
```

## 部署 (launchd 常驻服务)

Dashboard 通过 launchd 常驻运行，独立于 CC 会话。

- **plist**: `~/Library/LaunchAgents/com.owen.cc-dashboard.plist`
- **日志**: `~/.logs/cc-dashboard-stdout.log` / `cc-dashboard-stderr.log`
- **端口**: 3000
- **特性**: 开机自启 + 挂了自动重启

### 开发工作流 (Git Worktree)

> **2026-02-06 事故教训：绝对禁止在 main 分支 / Tools/ 目录直接开发。**
> 详见 `docs/issues/production-incidents.md`

**开发流程（强制执行）：**

```bash
# 1. 在 Tools/ (main) 中创建开发分支
cd ~/CC\ workspace/Tools
git checkout -b dev/feature-name
git checkout main

# 2. 创建 worktree
git worktree add ../Tools-dev dev/feature-name

# 3. 在 worktree 中开发
cd ~/CC\ workspace/Tools-dev
npm install
# ... 写代码、测试 ...

# 4. 验证构建
npm run build  # 在 worktree 中 build，不影响生产

# 5. 开发完成，提交
git add -A && git commit -m "描述"

# 6. ⚠️ 部署到生产 — 必须用户确认！
cd ~/CC\ workspace/Tools
git merge dev/feature-name
npm run build
# 告知用户：准备重启 dashboard，会中断所有活跃对话
# 用户确认后：
launchctl kickstart -k gui/$(id -u)/com.owen.cc-dashboard

# 7. 清理 worktree
git worktree remove ../Tools-dev
git branch -d dev/feature-name
```

**禁止事项：**
- 禁止在 `~/CC workspace/Tools/`（main 分支）直接改代码
- 禁止未经用户确认执行 `launchctl kickstart`
- 禁止未经用户确认执行 `npm run build`（在 main/Tools/ 中）

**允许事项：**
- 在 `Tools-dev/` worktree 中自由开发、build、测试
- 在 worktree 中 `npm run build` 验证编译（不影响生产）

```bash
# 其他常用命令
# 手动停止服务
launchctl bootout gui/$(id -u) ~/Library/LaunchAgents/com.owen.cc-dashboard.plist

# 手动启动服务
launchctl bootstrap gui/$(id -u) ~/Library/LaunchAgents/com.owen.cc-dashboard.plist
```

## Architecture

```
Browser (localhost:3000)
    │
    │ Socket.IO
    ▼
Node.js Backend (Express + Socket.IO)
    │
    ├── PTY Manager (node-pty)
    │   ├── Session 1 (cc instance)
    │   ├── Session 2 (cc instance)
    │   └── Session N...
```

## Project Structure

```
src/
├── server/
│   ├── index.ts          # Express + Socket.IO server
│   ├── pty-manager.ts    # PTY process management
│   ├── socket-handler.ts # WebSocket event handlers
│   └── types.ts          # TypeScript interfaces
│
└── client/
    ├── index.html        # Main page
    ├── app.ts            # Frontend logic + xterm.js
    └── style.css         # Terminal dark theme
```

## Commands

| Command | Description |
|---------|-------------|
| `npm run dev` | Build and start server |
| `npm run build` | Build for production |
| `npm start` | Start production server |

## Socket Events

### Client → Server
- `session:create` - Create new PTY session
- `session:input` - Send input to session
- `session:resize` - Resize terminal
- `session:kill` - Kill session
- `session:list` - Request session list

### Server → Client
- `session:created` - Session created confirmation
- `session:output` - Terminal output data
- `session:status` - Status change (running/waiting/idle)
- `session:exited` - Session terminated
- `session:list` - Current sessions

## Tech Stack

- **Backend**: Node.js, Express, Socket.IO, node-pty
- **Frontend**: Vanilla JS, xterm.js
- **Build**: esbuild, TypeScript
