// xterm.js and FitAddon are loaded via script tags
declare const Terminal: any;
declare const FitAddon: any;

interface SessionInfo {
  id: string;
  cwd: string;
  label: string;
  status: 'running' | 'waiting' | 'idle';
  createdAt: string;
}

interface Workspace {
  name: string;
  path: string;
}

interface CommandItem {
  name: string;
  command: string;
  description?: string;
}

interface CommandGroup {
  label: string;
  icon: string;
  commands: CommandItem[];
  color: string;
}

interface ProjectTask {
  name: string;
  status: string;
  progress: string;
  nextStep: string;
  blocker: string;
}

interface PendingDecision {
  emoji: string;
  description: string;
}

interface ProjectData {
  name: string;
  title: string;
  status: string;
  description: string;
  activeTasks: ProjectTask[];
  pendingDecisions: PendingDecision[];
  recentCompletions: { name: string; date: string }[];
  lastActivity: string;
  path: string;
}

interface MetricsData {
  model?: { display_name?: string; id?: string };
  context_window?: {
    used_percentage?: number;
    context_window_size?: number;
    total_input_tokens?: number;
    total_output_tokens?: number;
  };
  cost?: { total_cost_usd?: number };
}

interface UsageLimits {
  five_hour: { utilization: number; resets_at: string | null };
  seven_day: { utilization: number; resets_at: string | null };
}

// Declare socket.io client
declare const io: (url?: string) => Socket;

interface Socket {
  on(event: string, callback: (...args: any[]) => void): void;
  emit(event: string, ...args: any[]): void;
  connected: boolean;
}

// Built-in CLI commands (always shown)
const CLI_GROUP: CommandGroup = {
  label: 'CLI',
  icon: '⌘',
  color: 'builtin',
  commands: [
    { name: 'help', command: '/help', description: '帮助' },
    { name: 'clear', command: '/clear', description: '清屏' },
    { name: 'compact', command: '/compact', description: '压缩上下文' },
    { name: 'config', command: '/config', description: '配置' },
    { name: 'cost', command: '/cost', description: '查看花费' },
    { name: 'doctor', command: '/doctor', description: '诊断问题' },
    { name: 'init', command: '/init', description: '初始化项目' },
    { name: 'memory', command: '/memory', description: '管理记忆' },
    { name: 'review', command: '/review', description: '代码审查' },
    { name: 'status', command: '/status', description: '状态' },
  ]
};

// Fallback groups if dynamic loading fails
const FALLBACK_GROUPS: CommandGroup[] = [
  {
    label: '高频',
    icon: '★',
    color: 'primary',
    commands: [
      { name: 'journal', command: '/journal', description: '记录日志' },
      { name: 'log', command: '/log', description: '记忆点' },
      { name: 'agenda', command: '/agenda', description: '每日安排' },
      { name: 'think', command: '/think', description: '双模型思考' },
      { name: 'brainstorming', command: '/brainstorming', description: '头脑风暴' },
      { name: 'writing-plans', command: '/writing-plans', description: '写计划' },
    ]
  },
  {
    label: '开发',
    icon: '◆',
    color: 'dev',
    commands: [
      { name: 'tdd', command: '/test-driven-development', description: 'TDD' },
      { name: 'debug', command: '/systematic-debugging', description: '调试' },
      { name: 'code-review', command: '/code-review:code-review', description: '代码审查' },
      { name: 'feature-dev', command: '/feature-dev:feature-dev', description: '功能开发' },
      { name: 'verify', command: '/verification-before-completion', description: '完成验证' },
    ]
  },
  {
    label: '任务',
    icon: '◉',
    color: 'task',
    commands: [
      { name: 'parallel', command: '/dispatching-parallel-agents', description: '并行任务' },
      { name: 'execute', command: '/executing-plans', description: '执行计划' },
      { name: 'subagent', command: '/subagent-driven-development', description: '子代理开发' },
    ]
  },
  {
    label: '工具',
    icon: '◈',
    color: 'tool',
    commands: [
      { name: 'ui-ux', command: '/ui-ux-pro-max', description: '前端设计' },
      { name: 'writer', command: '/content-research-writer', description: '写内容' },
      { name: 'files', command: '/file-organizer', description: '整理文件' },
      { name: 'mcp', command: '/mcp-builder', description: '创建 MCP' },
    ]
  },
];

class CCDashboard {
  private socket: Socket;
  private sessions: Map<string, SessionInfo> = new Map();
  private terminals: Map<string, any> = new Map();
  private fitAddons: Map<string, any> = new Map();
  private activeSessionId: string | null = null;
  private historyLoaded: Set<string> = new Set();
  private currentTheme: 'light' | 'dark' = 'light';
  private homeDir: string = '~';
  private workspaces: Workspace[] = [];
  private workspaceRoot: string = '';

  // Panorama state
  private activeView: 'sessions' | 'panorama' = 'sessions';
  private panoramaData: ProjectData[] = [];
  private panoramaPollTimer: ReturnType<typeof setInterval> | null = null;

  // Dynamic commands state
  private dynamicGroups: CommandGroup[] | null = null;

  // DOM Elements
  private tabsContainer: HTMLElement;
  private terminalEl: HTMLElement;
  private terminalWrapper: HTMLElement;
  private noSessionEl: HTMLElement;
  private newSessionBtn: HTMLButtonElement;
  private createFirstSessionBtn: HTMLButtonElement;
  private modal: HTMLElement;
  private workspaceSelect: HTMLSelectElement;
  private newWorkspaceGroup: HTMLElement;
  private newWorkspaceInput: HTMLInputElement;
  private connectionStatus: HTMLElement;
  private connectionText: HTMLElement;
  private commandsPanel: HTMLElement;
  private themeToggle: HTMLButtonElement;

  // Sound pack system
  private soundToggle: HTMLButtonElement;
  private soundPackBtn: HTMLButtonElement;
  private soundPackMenu: HTMLElement;
  private soundMuted: boolean = false;
  private currentPackId: string = 'peon';
  private currentAudio: HTMLAudioElement | null = null;
  private lastPlayedPerCategory: Map<string, string> = new Map();

  // Toast DOM ref
  private toastContainer: HTMLElement;

  // Panorama DOM refs
  private panoramaContainer: HTMLElement;
  private panoramaGrid: HTMLElement;
  private panoramaUpdated: HTMLElement;

  // Metrics state
  private sessionMetrics: Map<string, MetricsData> = new Map();
  private usageLimits: UsageLimits | null = null;
  private usagePollTimer: ReturnType<typeof setInterval> | null = null;
  private countdownTimer: ReturnType<typeof setInterval> | null = null;

  // Metrics DOM refs
  private metricsPanel!: HTMLElement;
  private metricsContextValue!: HTMLElement;
  private metricsContextFill!: HTMLElement;
  private metrics5hValue!: HTMLElement;
  private metrics5hFill!: HTMLElement;
  private metrics5hCountdown!: HTMLElement;
  private metrics7dValue!: HTMLElement;
  private metrics7dFill!: HTMLElement;

  constructor() {
    // Initialize DOM references
    this.tabsContainer = document.getElementById('tabs-container')!;
    this.terminalEl = document.getElementById('terminal')!;
    this.terminalWrapper = document.getElementById('terminal-wrapper')!;
    this.noSessionEl = document.getElementById('no-session')!;
    this.newSessionBtn = document.getElementById('new-session-btn')!;
    this.createFirstSessionBtn = document.getElementById('create-first-session')!;
    this.modal = document.getElementById('modal')!;
    this.workspaceSelect = document.getElementById('workspace-select') as HTMLSelectElement;
    this.newWorkspaceGroup = document.getElementById('new-workspace-group')!;
    this.newWorkspaceInput = document.getElementById('new-workspace-name') as HTMLInputElement;
    this.connectionStatus = document.getElementById('connection-status')!;
    this.connectionText = document.getElementById('connection-text')!;
    this.commandsPanel = document.getElementById('commands-panel')!;
    this.themeToggle = document.getElementById('theme-toggle') as HTMLButtonElement;
    this.soundToggle = document.getElementById('sound-toggle') as HTMLButtonElement;
    this.soundPackBtn = document.getElementById('sound-pack-btn') as HTMLButtonElement;
    this.soundPackMenu = document.getElementById('sound-pack-menu')!;

    // Toast DOM ref
    this.toastContainer = document.getElementById('toast-container')!;

    // Panorama DOM refs
    this.panoramaContainer = document.getElementById('panorama-container')!;
    this.panoramaGrid = document.getElementById('panorama-grid')!;
    this.panoramaUpdated = document.getElementById('panorama-updated')!;

    // Metrics DOM refs
    this.metricsPanel = document.getElementById('metrics-panel')!;
    this.metricsContextValue = document.getElementById('metrics-context-value')!;
    this.metricsContextFill = document.getElementById('metrics-context-fill')!;
    this.metrics5hValue = document.getElementById('metrics-5h-value')!;
    this.metrics5hFill = document.getElementById('metrics-5h-fill')!;
    this.metrics5hCountdown = document.getElementById('metrics-5h-countdown')!;
    this.metrics7dValue = document.getElementById('metrics-7d-value')!;
    this.metrics7dFill = document.getElementById('metrics-7d-fill')!;

    // Initialize theme
    this.initTheme();

    // Initialize sound system
    this.initSound();

    // Connect to server
    this.socket = io();

    // Fetch data
    this.fetchHomeDir();
    this.fetchWorkspaces();

    // Render commands panel (static first, then dynamic)
    this.renderCommandsPanel();
    this.fetchSkillsAndPlugins();

    // Setup event listeners
    this.setupSocketListeners();
    this.setupUIListeners();
    this.setupResizeObserver();

    // Start usage limits polling
    this.fetchUsageLimits();
    this.usagePollTimer = setInterval(() => this.fetchUsageLimits(), 30_000);

    // Start countdown timer (updates every second)
    this.countdownTimer = setInterval(() => this.updateCountdown(), 1_000);

    // Start panorama polling
    this.fetchPanorama();
    this.panoramaPollTimer = setInterval(() => this.fetchPanorama(), 60_000);

    // Refresh skills/plugins every 5 minutes
    setInterval(() => this.fetchSkillsAndPlugins(), 300_000);
  }

  private async fetchHomeDir(): Promise<void> {
    try {
      const res = await fetch('/api/home');
      const data = await res.json();
      this.homeDir = data.home;
    } catch {
      this.showToast('Failed to load home directory', 'error');
    }
  }

  private async fetchWorkspaces(): Promise<void> {
    try {
      const res = await fetch('/api/workspaces');
      const data = await res.json();
      this.workspaces = data.workspaces;
      this.workspaceRoot = data.root;
      this.populateWorkspaceSelect();
    } catch {
      this.showToast('Failed to load workspaces', 'error');
    }
  }

  private renderCommandsPanel(): void {
    const groups = [CLI_GROUP, ...(this.dynamicGroups || FALLBACK_GROUPS)];

    const groupsHtml = groups.map(group => {
      const buttonsHtml = group.commands.map(cmd =>
        `<button class="cmd-btn cmd-btn-${group.color}" data-cmd="${this.escapeHtml(cmd.command)}" data-tooltip="${this.escapeHtml(cmd.description || cmd.name)}">${this.escapeHtml(cmd.name)}</button>`
      ).join('');

      return `
        <div class="cmd-group">
          <div class="cmd-group-header">
            <span class="cmd-group-icon">${group.icon}</span>
            <span class="cmd-group-label">${group.label}</span>
          </div>
          <div class="cmd-group-buttons">${buttonsHtml}</div>
        </div>
      `;
    }).join('');

    this.commandsPanel.innerHTML = `<div class="commands-row">${groupsHtml}</div>`;

    // Attach click handlers
    this.commandsPanel.querySelectorAll('.cmd-btn').forEach((btn) => {
      btn.addEventListener('click', () => {
        const cmd = (btn as HTMLElement).dataset.cmd;
        if (cmd) {
          this.sendCommand(cmd);
        }
      });
    });
  }

  private async fetchSkillsAndPlugins(): Promise<void> {
    try {
      const [skillsRes, pluginsRes] = await Promise.all([
        fetch('/api/skills'),
        fetch('/api/plugins'),
      ]);

      const groups: CommandGroup[] = [];

      if (skillsRes.ok) {
        const { skills } = await skillsRes.json();
        if (skills && skills.length > 0) {
          groups.push({
            label: 'Skills',
            icon: '★',
            color: 'primary',
            commands: skills.map((s: { name: string; description: string; command: string }) => ({
              name: s.name,
              command: s.command,
              description: s.description || s.name,
            })),
          });
        }
      }

      if (pluginsRes.ok) {
        const { plugins } = await pluginsRes.json();
        if (plugins && plugins.length > 0) {
          groups.push({
            label: 'Plugins',
            icon: '◆',
            color: 'dev',
            commands: plugins.map((p: { name: string; command: string }) => ({
              name: p.name,
              command: p.command,
              description: p.name,
            })),
          });
        }
      }

      if (groups.length > 0) {
        this.dynamicGroups = groups;
        this.renderCommandsPanel();
      }
    } catch {
      // Keep fallback groups on failure
    }
  }

  private populateWorkspaceSelect(): void {
    this.workspaceSelect.innerHTML = '';

    // Add existing workspaces
    this.workspaces.forEach(ws => {
      const option = document.createElement('option');
      option.value = ws.path;
      option.textContent = ws.name;
      this.workspaceSelect.appendChild(option);
    });

    // Add "New Workspace" option
    const newOption = document.createElement('option');
    newOption.value = '__new__';
    newOption.textContent = '+ New Workspace...';
    this.workspaceSelect.appendChild(newOption);
  }

  private setupSocketListeners(): void {
    this.socket.on('connect', () => {
      this.updateConnectionStatus(true);
    });

    this.socket.on('disconnect', () => {
      this.updateConnectionStatus(false);
    });

    this.socket.on('session:list', (sessions: SessionInfo[]) => {
      sessions.forEach(session => {
        this.sessions.set(session.id, session);
        this.createTerminalForSession(session.id);
      });
      this.renderTabs();
      if (sessions.length > 0 && !this.activeSessionId) {
        this.selectSession(sessions[0].id);
      }
      this.updateNoSessionState();

      // Auto-request history for all reconnected sessions
      sessions.forEach(session => {
        if (!this.historyLoaded.has(session.id)) {
          this.socket.emit('session:select', { id: session.id });
        }
      });
    });

    this.socket.on('session:created', (session: SessionInfo) => {
      this.sessions.set(session.id, session);
      this.createTerminalForSession(session.id);
      // Mark as history loaded since it's a new session
      this.historyLoaded.add(session.id);
      this.renderTabs();
      this.selectSession(session.id);
      this.updateNoSessionState();

      // Play greeting sound for new session
      this.playSound('greeting');
    });

    this.socket.on('session:output', ({ id, data }: { id: string; data: string }) => {
      const terminal = this.terminals.get(id);
      if (terminal) {
        terminal.write(data);
      }
    });

    this.socket.on('session:history', ({ id, data }: { id: string; data: string }) => {
      const terminal = this.terminals.get(id);
      if (terminal && !this.historyLoaded.has(id)) {
        terminal.write(data);
        this.historyLoaded.add(id);
      }
    });

    this.socket.on('session:status', ({ id, status, previousStatus }: { id: string; status: string; previousStatus: string }) => {
      const session = this.sessions.get(id);
      if (session) {
        session.status = status as SessionInfo['status'];
        this.renderTabs();

        // Sound notifications based on status transitions
        if (previousStatus === 'running' && status === 'waiting') {
          // CC finished, waiting for user input
          this.playSound('permission');
        } else if (previousStatus !== 'running' && status === 'running') {
          // CC started working
          this.playSound('acknowledge');
        } else if (previousStatus === 'running' && status === 'idle') {
          // CC done, back to shell
          this.playSound('complete');
        }
      }
    });

    this.socket.on('metrics:statusline', ({ sessionId, statusLine }: { sessionId: string; statusLine: MetricsData }) => {
      this.sessionMetrics.set(sessionId, statusLine);
      if (sessionId === this.activeSessionId) {
        this.renderMetricsPanel();
      }
    });

    this.socket.on('session:exited', ({ id, code }: { id: string; code: number }) => {
      const terminal = this.terminals.get(id);
      if (terminal) {
        terminal.writeln(`\r\n\x1b[90m[Process exited with code ${code}]\x1b[0m`);
      }
      this.sessions.delete(id);
      this.historyLoaded.delete(id);
      this.sessionMetrics.delete(id);
      this.renderTabs();

      if (this.activeSessionId === id) {
        const remainingSessions = Array.from(this.sessions.keys());
        if (remainingSessions.length > 0) {
          this.selectSession(remainingSessions[0]);
        } else {
          this.activeSessionId = null;
          this.updateNoSessionState();
        }
      }
    });

    this.socket.on('error', ({ message }: { message: string }) => {
      this.showToast(message, 'error');
    });
  }

  private setupUIListeners(): void {
    // New session buttons
    this.newSessionBtn.addEventListener('click', () => this.showModal());
    this.createFirstSessionBtn.addEventListener('click', () => this.showModal());

    // Modal controls
    document.getElementById('modal-close')!.addEventListener('click', () => this.hideModal());
    document.getElementById('modal-cancel')!.addEventListener('click', () => this.hideModal());
    document.getElementById('modal-create')!.addEventListener('click', () => this.createSession());
    document.querySelector('.modal-backdrop')!.addEventListener('click', () => this.hideModal());

    // Workspace select change handler
    this.workspaceSelect.addEventListener('change', () => {
      const isNew = this.workspaceSelect.value === '__new__';
      this.newWorkspaceGroup.classList.toggle('hidden', !isNew);
      if (isNew) {
        this.newWorkspaceInput.focus();
      }
    });

    // Modal keyboard navigation
    this.modal.addEventListener('keydown', (e) => {
      if (e.key === 'Escape') {
        this.hideModal();
      } else if (e.key === 'Enter') {
        this.createSession();
      }
    });

    // Global keyboard shortcuts
    document.addEventListener('keydown', (e) => {
      // Ctrl/Cmd + N for new session
      if ((e.ctrlKey || e.metaKey) && e.key === 'n') {
        e.preventDefault();
        this.showModal();
      }
    });
  }

  private setupResizeObserver(): void {
    const resizeObserver = new ResizeObserver(() => {
      this.fitActiveTerminal();
    });
    resizeObserver.observe(this.terminalWrapper);
  }

  private createTerminalForSession(id: string): void {
    if (this.terminals.has(id)) return;

    const terminal = new Terminal({
      fontFamily: "'JetBrains Mono', 'Fira Code', 'Consolas', monospace",
      fontSize: 14,
      lineHeight: 1.4,
      theme: this.getTerminalTheme(),
      cursorBlink: true,
      cursorStyle: 'bar',
      scrollback: 10000,
      allowProposedApi: true,
    });

    const fitAddon = new FitAddon.FitAddon();
    terminal.loadAddon(fitAddon);

    this.terminals.set(id, terminal);
    this.fitAddons.set(id, fitAddon);

    // Handle terminal input (for direct typing in terminal)
    terminal.onData((data: string) => {
      this.socket.emit('session:input', { id, data });
    });
  }

  private selectSession(id: string): void {
    this.activeView = 'sessions';
    this.activeSessionId = id;
    this.renderTabs();

    // Hide panorama, show terminal
    this.panoramaContainer.classList.add('hidden');
    this.terminalWrapper.style.display = 'block';
    this.metricsPanel.style.display = '';
    this.commandsPanel.style.display = '';

    // Clear and re-attach terminal
    this.terminalEl.innerHTML = '';

    const terminal = this.terminals.get(id);
    if (terminal) {
      terminal.open(this.terminalEl);
      this.fitActiveTerminal();
      terminal.focus();

      // Request history if not already loaded (e.g., after page refresh)
      if (!this.historyLoaded.has(id)) {
        this.socket.emit('session:select', { id });
      }
    }

    this.updateNoSessionState();
    this.renderMetricsPanel();
  }

  private fitActiveTerminal(): void {
    if (!this.activeSessionId) return;

    const fitAddon = this.fitAddons.get(this.activeSessionId);
    if (fitAddon) {
      try {
        fitAddon.fit();
        const terminal = this.terminals.get(this.activeSessionId);
        if (terminal) {
          this.socket.emit('session:resize', {
            id: this.activeSessionId,
            cols: terminal.cols,
            rows: terminal.rows,
          });
        }
      } catch {
        // Ignore fit errors
      }
    }
  }

  private renderTabs(): void {
    this.tabsContainer.innerHTML = '';

    // Panorama tab (fixed, always first)
    const panoramaTab = document.createElement('div');
    panoramaTab.className = `tab-panorama${this.activeView === 'panorama' ? ' active' : ''}`;
    panoramaTab.innerHTML = `
      <svg class="tab-panorama-icon" width="14" height="14" viewBox="0 0 16 16" fill="none">
        <circle cx="3" cy="3" r="1.5" fill="currentColor"/>
        <circle cx="8" cy="3" r="1.5" fill="currentColor"/>
        <circle cx="13" cy="3" r="1.5" fill="currentColor"/>
        <circle cx="3" cy="8" r="1.5" fill="currentColor"/>
        <circle cx="8" cy="8" r="1.5" fill="currentColor"/>
        <circle cx="13" cy="8" r="1.5" fill="currentColor"/>
        <circle cx="3" cy="13" r="1.5" fill="currentColor"/>
        <circle cx="8" cy="13" r="1.5" fill="currentColor"/>
        <circle cx="13" cy="13" r="1.5" fill="currentColor"/>
      </svg>
      <span>Panorama</span>
    `;
    panoramaTab.addEventListener('click', () => this.showPanorama());
    this.tabsContainer.appendChild(panoramaTab);

    // Session tabs
    this.sessions.forEach((session, id) => {
      const tab = document.createElement('div');
      const isActive = this.activeView === 'sessions' && id === this.activeSessionId;
      tab.className = `tab${isActive ? ' active' : ''}`;
      tab.innerHTML = `
        <span class="tab-status ${session.status}"></span>
        <span class="tab-label">${this.escapeHtml(session.label)}</span>
        <button class="tab-close" data-id="${id}">&times;</button>
      `;

      tab.addEventListener('click', (e) => {
        const target = e.target as HTMLElement;
        if (!target.classList.contains('tab-close')) {
          this.selectSession(id);
        }
      });

      const closeBtn = tab.querySelector('.tab-close')!;
      closeBtn.addEventListener('click', (e) => {
        e.stopPropagation();
        this.killSession(id);
      });

      this.tabsContainer.appendChild(tab);
    });
  }

  private updateNoSessionState(): void {
    if (this.activeView === 'panorama') {
      this.noSessionEl.classList.add('hidden');
      this.terminalWrapper.style.display = 'none';
      return;
    }
    const hasSession = this.sessions.size > 0;
    this.noSessionEl.classList.toggle('hidden', hasSession);
    this.terminalWrapper.style.display = hasSession ? 'block' : 'none';
  }

  private updateConnectionStatus(connected: boolean): void {
    this.connectionStatus.className = `status-dot status-${connected ? 'connected' : 'disconnected'}`;
    this.connectionText.textContent = connected ? 'Connected' : 'Disconnected';
  }

  private async showModal(): Promise<void> {
    this.modal.classList.remove('hidden');
    // Refresh workspaces list
    await this.fetchWorkspaces();
    this.workspaceSelect.value = this.workspaces[0]?.path || '';
    this.newWorkspaceGroup.classList.add('hidden');
    this.newWorkspaceInput.value = '';
    this.workspaceSelect.focus();
  }

  private hideModal(): void {
    this.modal.classList.add('hidden');
  }

  private async createSession(): Promise<void> {
    const selectedValue = this.workspaceSelect.value;
    console.log('createSession called, selectedValue:', selectedValue);
    console.log('workspaces:', this.workspaces);

    if (selectedValue === '__new__') {
      // Create new workspace
      const name = this.newWorkspaceInput.value.trim();
      if (!name) {
        this.newWorkspaceInput.focus();
        return;
      }

      try {
        const res = await fetch('/api/workspaces', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ name }),
        });

        if (!res.ok) {
          const error = await res.json();
          this.showToast(error.error || 'Failed to create workspace', 'error');
          return;
        }

        const workspace = await res.json();
        this.socket.emit('session:create', { cwd: workspace.path, label: workspace.name });
      } catch (error) {
        this.showToast('Failed to create workspace', 'error');
        return;
      }
    } else {
      // Use existing workspace
      const workspace = this.workspaces.find(ws => ws.path === selectedValue);
      console.log('Found workspace:', workspace);
      if (workspace) {
        console.log('Emitting session:create', { cwd: workspace.path, label: workspace.name });
        this.socket.emit('session:create', { cwd: workspace.path, label: workspace.name });
      } else {
        console.error('Workspace not found for path:', selectedValue);
      }
    }

    this.hideModal();
  }

  private killSession(id: string): void {
    this.socket.emit('session:kill', { id });
  }

  private sendCommand(cmd: string): void {
    if (!this.activeSessionId) return;

    this.socket.emit('session:input', {
      id: this.activeSessionId,
      data: cmd + '\n',
    });

    // Focus the terminal after sending
    const terminal = this.terminals.get(this.activeSessionId);
    if (terminal) {
      terminal.focus();
    }
  }

  private escapeHtml(text: string): string {
    const div = document.createElement('div');
    div.textContent = text;
    return div.innerHTML;
  }

  // Metrics
  private async fetchUsageLimits(): Promise<void> {
    try {
      const res = await fetch('/api/usage-limits');
      this.usageLimits = await res.json();
      this.renderMetricsPanel();
    } catch {
      // Silently fail
    }
  }

  private renderMetricsPanel(): void {
    const metrics = this.activeSessionId ? this.sessionMetrics.get(this.activeSessionId) : null;

    // Context Window
    const ctxPct = metrics?.context_window?.used_percentage ?? 0;
    this.metricsContextValue.textContent = metrics ? `${Math.round(ctxPct)}%` : '--%';
    this.metricsContextFill.style.width = `${ctxPct}%`;
    this.setProgressLevel(this.metricsContextFill, ctxPct);

    // 5-hour utilization
    const fiveHPct = this.usageLimits?.five_hour?.utilization ?? 0;
    this.metrics5hValue.textContent = `${Math.round(fiveHPct)}%`;
    this.metrics5hFill.style.width = `${fiveHPct}%`;
    this.setProgressLevel(this.metrics5hFill, fiveHPct);

    // 7-day utilization
    const sevenDPct = this.usageLimits?.seven_day?.utilization ?? 0;
    this.metrics7dValue.textContent = `${Math.round(sevenDPct)}%`;
    this.metrics7dFill.style.width = `${sevenDPct}%`;
    this.setProgressLevel(this.metrics7dFill, sevenDPct);
  }

  private setProgressLevel(el: HTMLElement, pct: number): void {
    el.classList.remove('level-warning', 'level-danger');
    if (pct > 90) {
      el.classList.add('level-danger');
    } else if (pct > 70) {
      el.classList.add('level-warning');
    }
  }

  private updateCountdown(): void {
    const resetsAt = this.usageLimits?.five_hour?.resets_at;
    if (!resetsAt) {
      this.metrics5hCountdown.textContent = '';
      return;
    }

    const now = Date.now();
    const resetTime = new Date(resetsAt).getTime();
    const diffMs = resetTime - now;

    if (diffMs <= 0) {
      this.metrics5hCountdown.textContent = '(resetting...)';
      return;
    }

    const totalSec = Math.floor(diffMs / 1000);
    const h = Math.floor(totalSec / 3600);
    const m = Math.floor((totalSec % 3600) / 60);
    const s = totalSec % 60;

    const pad = (n: number) => String(n).padStart(2, '0');
    this.metrics5hCountdown.textContent = `${h}:${pad(m)}:${pad(s)}`;
  }

  // Sound Pack System
  private static readonly SOUND_PACKS: Record<string, { display_name: string; categories: Record<string, { file: string; ext: string }[]> }> = {
    peon: {
      display_name: 'Orc Peon',
      categories: {
        greeting: [
          { file: 'PeonReady1', ext: 'wav' },
          { file: 'PeonWhat1', ext: 'wav' },
          { file: 'PeonWhat3', ext: 'wav' },
        ],
        acknowledge: [
          { file: 'PeonYes1', ext: 'wav' },
          { file: 'PeonYes2', ext: 'wav' },
          { file: 'PeonYes3', ext: 'wav' },
          { file: 'PeonYes4', ext: 'wav' },
          { file: 'PeonYesAttack1', ext: 'wav' },
          { file: 'PeonYesAttack2', ext: 'wav' },
          { file: 'PeonYesAttack3', ext: 'wav' },
        ],
        complete: [
          { file: 'PeonReady1', ext: 'wav' },
          { file: 'PeonWhat4', ext: 'wav' },
          { file: 'PeonYes3', ext: 'wav' },
        ],
        permission: [
          { file: 'PeonWhat4', ext: 'wav' },
          { file: 'PeonWhat2', ext: 'wav' },
          { file: 'PeonWhat3', ext: 'wav' },
          { file: 'PeonWhat1', ext: 'wav' },
        ],
        error: [
          { file: 'PeonAngry4', ext: 'wav' },
        ],
        annoyed: [
          { file: 'PeonAngry1', ext: 'wav' },
          { file: 'PeonAngry2', ext: 'wav' },
          { file: 'PeonAngry3', ext: 'wav' },
        ],
      },
    },
    peasant: {
      display_name: 'Human Peasant',
      categories: {
        greeting: [
          { file: 'PeasantReady1', ext: 'wav' },
          { file: 'PeasantWhat1', ext: 'wav' },
          { file: 'PeasantWhat2', ext: 'wav' },
        ],
        acknowledge: [
          { file: 'PeasantYes1', ext: 'wav' },
          { file: 'PeasantYes2', ext: 'wav' },
          { file: 'PeasantYes3', ext: 'wav' },
          { file: 'PeasantYes4', ext: 'wav' },
          { file: 'PeasantYesAttack1', ext: 'wav' },
          { file: 'PeasantYesAttack2', ext: 'wav' },
        ],
        complete: [
          { file: 'PeasantReady1', ext: 'wav' },
          { file: 'PeasantYes1', ext: 'wav' },
          { file: 'PeasantYes3', ext: 'wav' },
          { file: 'PeasantWhat3', ext: 'wav' },
        ],
        permission: [
          { file: 'PeasantWhat1', ext: 'wav' },
          { file: 'PeasantWhat2', ext: 'wav' },
          { file: 'PeasantWhat3', ext: 'wav' },
          { file: 'PeasantWhat4', ext: 'wav' },
        ],
        error: [
          { file: 'PeasantYesAttack4', ext: 'wav' },
          { file: 'PeasantYesAttack3', ext: 'wav' },
        ],
        annoyed: [
          { file: 'PeasantAngry1', ext: 'wav' },
          { file: 'PeasantAngry2', ext: 'wav' },
          { file: 'PeasantAngry3', ext: 'wav' },
          { file: 'PeasantAngry4', ext: 'wav' },
          { file: 'PeasantAngry5', ext: 'wav' },
        ],
      },
    },
    ra2_soviet_engineer: {
      display_name: 'RA2 Soviet Engineer',
      categories: {
        greeting: [
          { file: 'ToolsReady', ext: 'mp3' },
          { file: 'YesCommander', ext: 'mp3' },
          { file: 'Engineering', ext: 'mp3' },
        ],
        acknowledge: [
          { file: 'PowerUp', ext: 'mp3' },
          { file: 'Engineering', ext: 'mp3' },
          { file: 'CheckingDesigns', ext: 'mp3' },
          { file: 'ExaminingDiagrams', ext: 'mp3' },
        ],
        complete: [
          { file: 'Engineering', ext: 'mp3' },
        ],
        permission: [
          { file: 'Information', ext: 'mp3' },
        ],
        error: [
          { file: 'GetMeOuttaHere', ext: 'mp3' },
        ],
        annoyed: [
          { file: 'GetMeOuttaHere', ext: 'mp3' },
        ],
      },
    },
  };

  private initSound(): void {
    // Restore mute state
    const savedMuted = localStorage.getItem('cc-dashboard-sound-muted');
    this.soundMuted = savedMuted === 'true';
    if (this.soundMuted) {
      this.soundToggle.classList.add('muted');
    }

    // Restore selected pack
    const savedPack = localStorage.getItem('cc-dashboard-sound-pack');
    if (savedPack && CCDashboard.SOUND_PACKS[savedPack]) {
      this.currentPackId = savedPack;
    }
    this.updatePackMenuSelection();

    // Mute/unmute toggle
    this.soundToggle.addEventListener('click', () => this.toggleSound());

    // Pack dropdown toggle
    this.soundPackBtn.addEventListener('click', (e) => {
      e.stopPropagation();
      this.soundPackMenu.classList.toggle('hidden');
    });

    // Pack selection
    this.soundPackMenu.querySelectorAll('.sound-pack-option').forEach(option => {
      option.addEventListener('click', (e) => {
        e.stopPropagation();
        const packId = (option as HTMLElement).dataset.pack;
        if (packId && CCDashboard.SOUND_PACKS[packId]) {
          this.currentPackId = packId;
          localStorage.setItem('cc-dashboard-sound-pack', packId);
          this.updatePackMenuSelection();
          this.soundPackMenu.classList.add('hidden');
          // Play greeting as preview
          this.playSound('greeting');
        }
      });
    });

    // Close menu when clicking outside
    document.addEventListener('click', () => {
      this.soundPackMenu.classList.add('hidden');
    });
  }

  private updatePackMenuSelection(): void {
    this.soundPackMenu.querySelectorAll('.sound-pack-option').forEach(option => {
      const packId = (option as HTMLElement).dataset.pack;
      option.classList.toggle('active', packId === this.currentPackId);
    });
  }

  private toggleSound(): void {
    this.soundMuted = !this.soundMuted;
    localStorage.setItem('cc-dashboard-sound-muted', String(this.soundMuted));
    this.soundToggle.classList.toggle('muted', this.soundMuted);
    // Stop any currently playing audio
    if (this.soundMuted && this.currentAudio) {
      this.currentAudio.pause();
      this.currentAudio = null;
    }
  }

  private playSound(category: string): void {
    if (this.soundMuted) return;

    const pack = CCDashboard.SOUND_PACKS[this.currentPackId];
    if (!pack) return;

    const sounds = pack.categories[category];
    if (!sounds || sounds.length === 0) return;

    // Pick a random sound, avoiding the last played one for this category
    const lastPlayed = this.lastPlayedPerCategory.get(category);
    let candidates = sounds.filter(s => s.file !== lastPlayed);
    if (candidates.length === 0) candidates = sounds;

    const picked = candidates[Math.floor(Math.random() * candidates.length)];
    this.lastPlayedPerCategory.set(category, picked.file);

    // Stop any currently playing audio
    if (this.currentAudio) {
      this.currentAudio.pause();
      this.currentAudio = null;
    }

    const audio = new Audio(`audio/${this.currentPackId}/${picked.file}.${picked.ext}`);
    this.currentAudio = audio;
    audio.play().catch(() => {
      // Autoplay may be blocked — ignore silently
    });
  }

  // Panorama
  private showPanorama(): void {
    this.activeView = 'panorama';
    this.activeSessionId = null;
    this.renderTabs();

    // Hide terminal/metrics/commands, show panorama
    this.terminalWrapper.style.display = 'none';
    this.noSessionEl.classList.add('hidden');
    this.metricsPanel.style.display = 'none';
    this.commandsPanel.style.display = 'none';
    this.panoramaContainer.classList.remove('hidden');

    this.renderPanorama();
  }

  private async fetchPanorama(): Promise<void> {
    try {
      const res = await fetch('/api/panorama');
      const data = await res.json();
      this.panoramaData = data.projects || [];
      if (this.activeView === 'panorama') {
        this.renderPanorama();
      }
    } catch {
      // Silently fail
    }
  }

  private renderPanorama(): void {
    // Update timestamp
    this.panoramaUpdated.textContent = `Updated ${new Date().toLocaleTimeString()}`;

    if (this.panoramaData.length === 0) {
      this.panoramaGrid.innerHTML = '<div class="panorama-no-tasks">No projects found</div>';
      return;
    }

    this.panoramaGrid.innerHTML = this.panoramaData.map(project => {
      const statusClass = this.statusToClass(project.status);
      const tasksHtml = project.activeTasks.length > 0
        ? project.activeTasks.map(task => {
            const dotClass = this.taskStatusToDotClass(task.status);
            return `<div class="panorama-task">
              <span class="panorama-task-dot ${dotClass}"></span>
              <span class="panorama-task-name">${this.escapeHtml(task.name)}</span>
            </div>`;
          }).join('')
        : '<div class="panorama-no-tasks">No active tasks</div>';

      const decisionsHtml = project.pendingDecisions.length > 0
        ? project.pendingDecisions.map(d =>
            `<div class="panorama-decision">${d.emoji} ${this.escapeHtml(d.description)}</div>`
          ).join('')
        : '';

      const timeAgo = this.formatTimeAgo(project.lastActivity);

      return `<div class="panorama-card" data-path="${this.escapeHtml(project.path)}">
        <div class="panorama-card-header">
          <span class="panorama-card-name">${this.escapeHtml(project.name)}</span>
          <span class="panorama-status-badge ${statusClass}">${this.escapeHtml(project.status)}</span>
        </div>
        <div class="panorama-card-desc">${this.escapeHtml(project.description)}</div>
        <div class="panorama-card-divider"></div>
        <div class="panorama-tasks">${tasksHtml}</div>
        ${decisionsHtml ? `<div class="panorama-decisions">${decisionsHtml}</div>` : ''}
        <div class="panorama-card-footer">
          <span class="panorama-last-activity">${timeAgo}</span>
          <button class="panorama-open-btn" data-path="${this.escapeHtml(project.path)}" data-name="${this.escapeHtml(project.name)}">Open Session</button>
        </div>
      </div>`;
    }).join('');

    // Attach click handlers for "Open Session" buttons
    this.panoramaGrid.querySelectorAll('.panorama-open-btn').forEach(btn => {
      btn.addEventListener('click', (e) => {
        e.stopPropagation();
        const el = btn as HTMLElement;
        const path = el.dataset.path || '';
        const name = el.dataset.name || '';
        this.socket.emit('session:create', { cwd: path, label: name });
      });
    });
  }

  private statusToClass(status: string): string {
    const map: Record<string, string> = {
      '运行中': 'status-running',
      '开发中': 'status-dev',
      '活跃': 'status-active',
      '暂停': 'status-paused',
      '待定': 'status-pending',
      '初建': 'status-new',
      '已合并→Finance': 'status-merged',
    };
    return map[status] || 'status-pending';
  }

  private taskStatusToDotClass(status: string): string {
    if (status.includes('执行')) return 'executing';
    if (status.includes('规划')) return 'planning';
    if (status.includes('探索')) return 'exploring';
    if (status.includes('验证') || status.includes('待验证')) return 'verifying';
    return 'default';
  }

  private formatTimeAgo(isoString: string): string {
    const now = Date.now();
    const then = new Date(isoString).getTime();
    const diffMs = now - then;

    const minutes = Math.floor(diffMs / 60_000);
    if (minutes < 1) return 'just now';
    if (minutes < 60) return `${minutes}m ago`;

    const hours = Math.floor(minutes / 60);
    if (hours < 24) return `${hours}h ago`;

    const days = Math.floor(hours / 24);
    return `${days}d ago`;
  }

  // Toast Notifications
  private showToast(message: string, type: 'error' | 'warning' | 'info'): void {
    const toast = document.createElement('div');
    toast.className = `toast toast-${type}`;
    toast.textContent = message;
    this.toastContainer.appendChild(toast);

    // Enforce max 3 toasts
    while (this.toastContainer.children.length > 3) {
      this.toastContainer.removeChild(this.toastContainer.children[0]);
    }

    // Auto-dismiss after 4 seconds
    setTimeout(() => {
      toast.classList.add('toast-dismiss');
      setTimeout(() => {
        if (toast.parentNode) {
          toast.parentNode.removeChild(toast);
        }
      }, 300);
    }, 4000);
  }

  // Theme Management
  private initTheme(): void {
    // Check localStorage first
    const savedTheme = localStorage.getItem('cc-dashboard-theme') as 'light' | 'dark' | null;

    if (savedTheme) {
      this.currentTheme = savedTheme;
    } else {
      // Fall back to system preference
      this.currentTheme = window.matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light';
    }

    this.applyTheme();

    // Listen for system theme changes
    window.matchMedia('(prefers-color-scheme: dark)').addEventListener('change', (e) => {
      if (!localStorage.getItem('cc-dashboard-theme')) {
        this.currentTheme = e.matches ? 'dark' : 'light';
        this.applyTheme();
      }
    });

    // Theme toggle button
    this.themeToggle.addEventListener('click', () => this.toggleTheme());
  }

  private applyTheme(): void {
    document.documentElement.setAttribute('data-theme', this.currentTheme);

    // Update all existing terminals with new theme
    this.terminals.forEach((terminal, id) => {
      this.updateTerminalTheme(terminal);
    });
  }

  private toggleTheme(): void {
    this.currentTheme = this.currentTheme === 'light' ? 'dark' : 'light';
    localStorage.setItem('cc-dashboard-theme', this.currentTheme);
    this.applyTheme();
  }

  private updateTerminalTheme(terminal: any): void {
    terminal.options.theme = this.getTerminalTheme();
  }

  private getTerminalTheme(): Record<string, string> {
    const isDark = this.currentTheme === 'dark';

    return isDark ? {
      background: '#0F172A',
      foreground: '#F1F5F9',
      cursor: '#34D399',
      cursorAccent: '#0F172A',
      selectionBackground: '#334155',
      black: '#1E293B',
      red: '#F87171',
      green: '#34D399',
      yellow: '#FBBF24',
      blue: '#60A5FA',
      magenta: '#C084FC',
      cyan: '#67E8F9',
      white: '#F1F5F9',
      brightBlack: '#64748B',
      brightRed: '#FCA5A5',
      brightGreen: '#6EE7B7',
      brightYellow: '#FCD34D',
      brightBlue: '#93C5FD',
      brightMagenta: '#D8B4FE',
      brightCyan: '#A5F3FC',
      brightWhite: '#FFFFFF',
    } : {
      background: '#1E293B',
      foreground: '#F1F5F9',
      cursor: '#10B981',
      cursorAccent: '#1E293B',
      selectionBackground: '#475569',
      black: '#334155',
      red: '#EF4444',
      green: '#10B981',
      yellow: '#F59E0B',
      blue: '#3B82F6',
      magenta: '#A855F7',
      cyan: '#06B6D4',
      white: '#F1F5F9',
      brightBlack: '#64748B',
      brightRed: '#F87171',
      brightGreen: '#34D399',
      brightYellow: '#FBBF24',
      brightBlue: '#60A5FA',
      brightMagenta: '#C084FC',
      brightCyan: '#22D3EE',
      brightWhite: '#FFFFFF',
    };
  }
}

// Initialize dashboard when DOM is ready
document.addEventListener('DOMContentLoaded', () => {
  new CCDashboard();
});
