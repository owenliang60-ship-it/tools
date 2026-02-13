# CC Dashboard

Web dashboard for managing multiple [Claude Code](https://docs.anthropic.com/en/docs/claude-code) instances in one browser tab.

在浏览器中同时管理多个 Claude Code 会话的 Web 仪表盘。

## Features / 功能

- Multi-session terminal management / 多会话终端管理
- Real-time status indicators (running / waiting / idle) / 实时状态指示
- Sound notifications (Warcraft & Red Alert voice packs) / 声音提醒（魔兽 & 红警语音包）
- Token usage tracking / Token 用量追踪

## Prerequisites / 前置要求

- **Node.js** >= 18
- **Claude Code** CLI installed / 已安装 Claude Code CLI

## Quick Start / 快速开始

```bash
git clone https://github.com/owenliang60-ship-it/tools.git cc-dashboard
cd cc-dashboard
npm install
npm run dev
```

Open / 打开 http://localhost:3000

## Commands / 命令

| Command | Description |
|---------|-------------|
| `npm run dev` | Build & start / 构建并启动 |
| `npm run build` | Build only / 仅构建 |
| `npm start` | Start (requires build first) / 启动（需先构建） |

## Tech Stack / 技术栈

Node.js, Express, Socket.IO, node-pty, xterm.js, esbuild, TypeScript

## License

MIT
