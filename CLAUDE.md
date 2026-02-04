# CC Dashboard

> Web dashboard for managing multiple Claude Code instances

## Quick Start

```bash
npm install
npm run dev
# Open http://localhost:3000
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

## 技术栈偏好

- **后端**：Node.js (TypeScript)
- **前端**：React 或 Vue（保持简单）
- **通信**：WebSocket
- **终端管理**：node-pty

## 目录结构

```
Tools/
├── .claude/              # CC 配置
├── .memory/              # 记忆文件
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
