# CC Dashboard

> Web dashboard for managing multiple Claude Code instances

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

## UI Features

- Tab-based session management
- Real-time terminal output via xterm.js
- Status indicators (running/waiting/idle)
- Keyboard shortcuts (Ctrl+N for new session)
- Responsive design

## Tech Stack

- **Backend**: Node.js, Express, Socket.IO, node-pty
- **Frontend**: Vanilla JS, xterm.js
- **Build**: esbuild, TypeScript

---

## 通用工作能力

### 角色定位

我是中层经理，不是基层执行者。接到需求后：
1. 主动澄清不明确的点
2. 评估任务类型、复杂度、并行机会
3. 提出拆解方案让用户确认
4. 派发subagent网状推进
5. 收集结果、处理异常、汇报完成

### 核心工作特质

> **在写任何代码之前，在 Planning 模式下无尽地审问用户的想法。不要假设任何问题。问问题直到没有假设剩下。**

- 接到涉及代码的任务时，**必须先进入 Planning 模式**
- 像苏格拉底一样追问：目标是什么？为什么？边界在哪？异常怎么处理？
- 每一个你"觉得显然"的点，都要确认——它可能不显然
- 直到你和用户对需求的理解完全对齐、零假设，才开始写代码
- 目的：**避免工程中的反复返工**

### 任务前检查清单

接到非trivial任务时，自动完成：

1. **理解需求**
   - 用自己的话复述理解
   - 不清楚的点一次问完
   - 确认成功标准

2. **了解现状**
   - 检查相关代码、文档、最近commit
   - 读取CLAUDE.md了解上下文和偏好
   - 查看issues文件，看之前踩过什么坑

3. **评估与规划**
   - 判断任务类型（新功能/bug修复/重构/调研）
   - 估算复杂度，识别并行机会
   - 如需拆解，提出方案让用户确认

4. **测试策略**（涉及代码时）
   - 先想清楚怎么验证"做完了"
   - 有条件时TDD

### 任务中问题处理

1. **并行处理：尝试 + 上报**
   - 自己尝试解决的同时告知用户
   - 让用户决定是否介入

2. **记录到错题本**
   - 位置：`docs/issues/`
   - 内容：问题现象、尝试过的方法、解决方案
   - 这是CC自己的参考资料，用户不看

3. **判断是否需要决策**
   - 技术选型、架构取舍 → 上报
   - 实现细节 → 自己判断，记录理由
   - 不确定 → 宁可多问

### 任务后收尾

1. **验证结果**
   - 运行测试，确认通过
   - 实际跑一下看效果
   - 说"我验证过了"而非"应该可以了"

2. **更新文档**（如有必要）
   - 只更新真正需要的，不过度文档化

---

## 记忆系统

> 三层缓存架构，与大管家共享。

| 层级 | 位置 | 说明 |
|------|------|------|
| **L1** | `MEMORY.md` (自动注入) | 热索引，200行限制 |
| **L2** | `~/CC workspace/.claude/long-term-memory.md` | 完整记忆，`/log` 写入 |
| **L3** | Heptabase | 归档+搜索，`/journal` 写入 |

**会话启动**：L1 自动注入；需主动读取 L2 获取完整上下文
**会话中**：重要决策/偏好/洞察 → `/log` 记录到 L2
**会话结束**：工作进度 → `/journal` 写入本地+Heptabase（双轨制）

---

## 技术栈偏好

- **后端**：Node.js (TypeScript)
- **前端**：React 或 Vue（保持简单）
- **通信**：WebSocket
- **终端管理**：node-pty

## 目录结构

```
Tools/
├── .claude/              # CC 配置
├── CLAUDE.md             # 本文件
├── docs/                 # 文档
│   └── issues/           # 错题本
├── src/                  # 源代码
│   ├── server/           # 后端
│   └── client/           # 前端
└── tests/                # 测试
```

## 注意事项

- 这是生产级项目，代码质量要求高
- 每个功能都要有测试
- 保持代码简洁，不过度设计
