import express from 'express';
import { createServer } from 'http';
import { Server } from 'socket.io';
import { fileURLToPath } from 'url';
import { dirname, join } from 'path';
import { PTYManager } from './pty-manager.js';
import { setupSocketHandler } from './socket-handler.js';
import { MetricsStore } from './metrics-store.js';
import { PanoramaStore } from './panorama-store.js';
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
const metricsStore = new MetricsStore();
const panoramaStore = new PanoramaStore();

// Serve static files from client directory
app.use(express.static(join(__dirname, '../client')));

// Serve xterm.js from node_modules
app.use('/xterm', express.static(join(__dirname, '../../node_modules/xterm')));
app.use('/xterm-addon-fit', express.static(join(__dirname, '../../node_modules/@xterm/addon-fit')));

// API endpoint to get home directory
app.get('/api/home', (_, res) => {
  res.json({ home: process.env.HOME || '~' });
});

// Claude config directory
const CLAUDE_DIR = join(process.env.HOME || '~', '.claude');

// API endpoint to get skills
app.get('/api/skills', async (_, res) => {
  try {
    const { readdir, readFile, stat } = await import('fs/promises');
    const skillsDir = join(CLAUDE_DIR, 'skills');
    const entries = await readdir(skillsDir, { withFileTypes: true });

    const skills: { name: string; description: string; command: string }[] = [];

    for (const entry of entries) {
      if (entry.name.startsWith('.')) continue;

      let content: string | null = null;
      let skillPath: string;

      if (entry.isDirectory()) {
        // Directory: read skill.md or SKILL.md inside
        skillPath = join(skillsDir, entry.name, 'skill.md');
        try {
          content = await readFile(skillPath, 'utf-8');
        } catch {
          // Try uppercase SKILL.md
          try {
            skillPath = join(skillsDir, entry.name, 'SKILL.md');
            content = await readFile(skillPath, 'utf-8');
          } catch {
            // No skill.md found, skip
            continue;
          }
        }
      } else if (entry.name.endsWith('.md')) {
        // Single .md file
        skillPath = join(skillsDir, entry.name);
        content = await readFile(skillPath, 'utf-8');
      } else {
        continue;
      }

      // Parse YAML frontmatter (handle both \n and \r\n line endings)
      const frontmatterMatch = content.match(/^---\r?\n([\s\S]*?)\r?\n---/);
      if (frontmatterMatch) {
        const frontmatter = frontmatterMatch[1];
        const nameMatch = frontmatter.match(/^name:\s*(.+)$/m);
        const descMatch = frontmatter.match(/^description:\s*["']?(.+?)["']?$/m);

        if (nameMatch) {
          // Clean up name: remove quotes and \r
          const name = nameMatch[1].trim().replace(/\r/g, '').replace(/^["']|["']$/g, '');
          const description = descMatch ? descMatch[1].trim().replace(/\r/g, '') : '';
          skills.push({
            name,
            description,
            command: `/${name}`,
          });
        }
      }
    }

    // Sort by name
    skills.sort((a, b) => a.name.localeCompare(b.name));
    res.json({ skills });
  } catch (error) {
    console.error('Failed to list skills:', error);
    res.status(500).json({ error: 'Failed to list skills' });
  }
});

// API endpoint to get plugins
app.get('/api/plugins', async (_, res) => {
  try {
    const { readFile } = await import('fs/promises');
    const pluginsFile = join(CLAUDE_DIR, 'plugins', 'installed_plugins.json');

    const content = await readFile(pluginsFile, 'utf-8');
    const data = JSON.parse(content);

    const plugins: { name: string; command: string }[] = [];

    if (data.plugins) {
      for (const key of Object.keys(data.plugins)) {
        // key format: "name@marketplace"
        const [name] = key.split('@');
        plugins.push({
          name,
          command: `/${name}`,
        });
      }
    }

    // Sort by name
    plugins.sort((a, b) => a.name.localeCompare(b.name));
    res.json({ plugins });
  } catch (error) {
    console.error('Failed to list plugins:', error);
    res.json({ plugins: [] });
  }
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

// Status line data from bridge script
app.post('/api/status-line/:sessionId', express.json(), (req, res) => {
  const { sessionId } = req.params;
  const data = req.body;

  metricsStore.updateStatusLine(sessionId, data);
  io.emit('metrics:statusline', { sessionId, statusLine: data });

  res.json({ ok: true });
});

// Panorama API
app.get('/api/panorama', async (_, res) => {
  try {
    const projects = await panoramaStore.getProjects();
    res.json({ projects });
  } catch (error) {
    console.error('Failed to get panorama data:', error);
    res.status(500).json({ error: 'Failed to get panorama data' });
  }
});

// Usage limits from Anthropic OAuth API (5h / 7d)
app.get('/api/usage-limits', async (_, res) => {
  try {
    const limits = await metricsStore.getUsageLimits();
    res.json(limits);
  } catch (error) {
    res.status(500).json({ error: 'Failed to fetch usage limits' });
  }
});

// Setup Socket.IO handlers
setupSocketHandler(io, ptyManager, metricsStore);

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
