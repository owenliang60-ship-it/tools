import express from 'express';
import { createServer } from 'http';
import { Server } from 'socket.io';
import { fileURLToPath } from 'url';
import { dirname, join } from 'path';
import { PTYManager } from './pty-manager.js';
import { setupSocketHandler } from './socket-handler.js';
import type { ClientToServerEvents, ServerToClientEvents } from './types.js';

const __filename = fileURLToPath(import.meta.url);
const __dirname = dirname(__filename);

const PORT = process.env.PORT || 3000;

const app = express();
const httpServer = createServer(app);

const io = new Server<ClientToServerEvents, ServerToClientEvents>(httpServer, {
  cors: {
    origin: '*',
    methods: ['GET', 'POST'],
  },
});

const ptyManager = new PTYManager();

// Serve static files from client directory
app.use(express.static(join(__dirname, '../client')));

// Serve xterm.js from node_modules
app.use('/xterm', express.static(join(__dirname, '../../node_modules/xterm')));
app.use('/xterm-addon-fit', express.static(join(__dirname, '../../node_modules/@xterm/addon-fit')));

// API endpoint to get home directory
app.get('/api/home', (_, res) => {
  res.json({ home: process.env.HOME || '~' });
});

// Workspace root directory
const WORKSPACE_ROOT = join(process.env.HOME || '~', 'CC workspace');

// API endpoint to get workspaces
app.get('/api/workspaces', async (_, res) => {
  try {
    const { readdir, stat } = await import('fs/promises');
    const entries = await readdir(WORKSPACE_ROOT, { withFileTypes: true });
    const workspaces = entries
      .filter(entry => entry.isDirectory() && !entry.name.startsWith('.'))
      .map(entry => ({
        name: entry.name,
        path: join(WORKSPACE_ROOT, entry.name),
      }));

    // Add "Claude (大管家)" as special entry
    workspaces.unshift({
      name: 'Claude (大管家)',
      path: WORKSPACE_ROOT,
    });

    res.json({ workspaces, root: WORKSPACE_ROOT });
  } catch (error) {
    res.status(500).json({ error: 'Failed to list workspaces' });
  }
});

// API endpoint to create new workspace
app.post('/api/workspaces', express.json(), async (req, res) => {
  try {
    const { name } = req.body;
    if (!name || typeof name !== 'string') {
      return res.status(400).json({ error: 'Workspace name is required' });
    }

    // Capitalize first letter
    const workspaceName = name.charAt(0).toUpperCase() + name.slice(1);
    const workspacePath = join(WORKSPACE_ROOT, workspaceName);

    const { mkdir, copyFile, access } = await import('fs/promises');

    // Check if already exists
    try {
      await access(workspacePath);
      return res.status(400).json({ error: 'Workspace already exists' });
    } catch {
      // Doesn't exist, good to create
    }

    // Create workspace directory
    await mkdir(workspacePath, { recursive: true });
    await mkdir(join(workspacePath, '.claude'), { recursive: true });

    // Copy template CLAUDE.md if exists
    const templatePath = join(WORKSPACE_ROOT, '.memory-template.md');
    try {
      await access(templatePath);
      await copyFile(templatePath, join(workspacePath, '.memory.md'));
    } catch {
      // No template, skip
    }

    res.json({
      name: workspaceName,
      path: workspacePath
    });
  } catch (error) {
    res.status(500).json({ error: 'Failed to create workspace' });
  }
});

// Setup Socket.IO handlers
setupSocketHandler(io, ptyManager);

// Cleanup on shutdown
const cleanup = () => {
  console.log('\nShutting down...');
  ptyManager.cleanup();
  process.exit(0);
};

process.on('SIGINT', cleanup);
process.on('SIGTERM', cleanup);

httpServer.listen(PORT, () => {
  console.log(`
╔══════════════════════════════════════════╗
║           CC Dashboard                   ║
║   http://localhost:${PORT}                  ║
╚══════════════════════════════════════════╝
  `);
});
