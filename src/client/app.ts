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

// Declare socket.io client
declare const io: (url?: string) => Socket;

interface Socket {
  on(event: string, callback: (...args: any[]) => void): void;
  emit(event: string, ...args: any[]): void;
  connected: boolean;
}

class CCDashboard {
  private socket: Socket;
  private sessions: Map<string, SessionInfo> = new Map();
  private terminals: Map<string, any> = new Map();
  private fitAddons: Map<string, any> = new Map();
  private activeSessionId: string | null = null;
  private homeDir: string = '~';
  private workspaces: Workspace[] = [];
  private workspaceRoot: string = '';

  // DOM Elements
  private tabsContainer: HTMLElement;
  private terminalEl: HTMLElement;
  private terminalWrapper: HTMLElement;
  private noSessionEl: HTMLElement;
  private inputField: HTMLInputElement;
  private sendBtn: HTMLButtonElement;
  private newSessionBtn: HTMLButtonElement;
  private createFirstSessionBtn: HTMLButtonElement;
  private modal: HTMLElement;
  private workspaceSelect: HTMLSelectElement;
  private newWorkspaceGroup: HTMLElement;
  private newWorkspaceInput: HTMLInputElement;
  private connectionStatus: HTMLElement;
  private connectionText: HTMLElement;

  constructor() {
    // Initialize DOM references
    this.tabsContainer = document.getElementById('tabs-container')!;
    this.terminalEl = document.getElementById('terminal')!;
    this.terminalWrapper = document.getElementById('terminal-wrapper')!;
    this.noSessionEl = document.getElementById('no-session')!;
    this.inputField = document.getElementById('input-field') as HTMLInputElement;
    this.sendBtn = document.getElementById('send-btn') as HTMLButtonElement;
    this.newSessionBtn = document.getElementById('new-session-btn')!;
    this.createFirstSessionBtn = document.getElementById('create-first-session')!;
    this.modal = document.getElementById('modal')!;
    this.workspaceSelect = document.getElementById('workspace-select') as HTMLSelectElement;
    this.newWorkspaceGroup = document.getElementById('new-workspace-group')!;
    this.newWorkspaceInput = document.getElementById('new-workspace-name') as HTMLInputElement;
    this.connectionStatus = document.getElementById('connection-status')!;
    this.connectionText = document.getElementById('connection-text')!;

    // Connect to server
    this.socket = io();

    // Fetch home directory and workspaces
    this.fetchHomeDir();
    this.fetchWorkspaces();

    // Setup event listeners
    this.setupSocketListeners();
    this.setupUIListeners();
    this.setupResizeObserver();
  }

  private async fetchHomeDir(): Promise<void> {
    try {
      const res = await fetch('/api/home');
      const data = await res.json();
      this.homeDir = data.home;
    } catch {
      console.error('Failed to fetch home directory');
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
      console.error('Failed to fetch workspaces');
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
    });

    this.socket.on('session:created', (session: SessionInfo) => {
      this.sessions.set(session.id, session);
      this.createTerminalForSession(session.id);
      this.renderTabs();
      this.selectSession(session.id);
      this.updateNoSessionState();
    });

    this.socket.on('session:output', ({ id, data }: { id: string; data: string }) => {
      const terminal = this.terminals.get(id);
      if (terminal) {
        terminal.write(data);
      }
    });

    this.socket.on('session:status', ({ id, status }: { id: string; status: string }) => {
      const session = this.sessions.get(id);
      if (session) {
        session.status = status as SessionInfo['status'];
        this.renderTabs();
      }
    });

    this.socket.on('session:exited', ({ id, code }: { id: string; code: number }) => {
      const terminal = this.terminals.get(id);
      if (terminal) {
        terminal.writeln(`\r\n\x1b[90m[Process exited with code ${code}]\x1b[0m`);
      }
      this.sessions.delete(id);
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
      console.error('Server error:', message);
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

    // Input field
    this.inputField.addEventListener('keydown', (e) => {
      if (e.key === 'Enter' && !e.shiftKey) {
        e.preventDefault();
        this.sendInput();
      }
    });

    this.sendBtn.addEventListener('click', () => this.sendInput());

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
      // Focus input on any key if terminal is active
      if (this.activeSessionId && !this.modal.classList.contains('hidden')) {
        if (e.key.length === 1 && !e.ctrlKey && !e.metaKey && !e.altKey) {
          this.inputField.focus();
        }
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
      theme: {
        background: '#0F172A',
        foreground: '#F1F5F9',
        cursor: '#00FF88',
        cursorAccent: '#0F172A',
        selectionBackground: '#334155',
        black: '#1E293B',
        red: '#EF4444',
        green: '#00FF88',
        yellow: '#F59E0B',
        blue: '#3B82F6',
        magenta: '#A855F7',
        cyan: '#22D3EE',
        white: '#F1F5F9',
        brightBlack: '#64748B',
        brightRed: '#F87171',
        brightGreen: '#4ADE80',
        brightYellow: '#FBBF24',
        brightBlue: '#60A5FA',
        brightMagenta: '#C084FC',
        brightCyan: '#67E8F9',
        brightWhite: '#FFFFFF',
      },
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
    this.activeSessionId = id;
    this.renderTabs();

    // Clear and re-attach terminal
    this.terminalEl.innerHTML = '';

    const terminal = this.terminals.get(id);
    if (terminal) {
      terminal.open(this.terminalEl);
      this.fitActiveTerminal();
      terminal.focus();
    }

    this.updateNoSessionState();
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

    this.sessions.forEach((session, id) => {
      const tab = document.createElement('div');
      tab.className = `tab${id === this.activeSessionId ? ' active' : ''}`;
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
    const hasSession = this.sessions.size > 0;
    this.noSessionEl.classList.toggle('hidden', hasSession);
    this.terminalWrapper.style.display = hasSession ? 'block' : 'none';
    this.inputField.disabled = !hasSession;
    this.sendBtn.disabled = !hasSession;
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
          alert(error.error || 'Failed to create workspace');
          return;
        }

        const workspace = await res.json();
        this.socket.emit('session:create', { cwd: workspace.path, label: workspace.name });
      } catch (error) {
        alert('Failed to create workspace');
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

  private sendInput(): void {
    if (!this.activeSessionId) return;

    const input = this.inputField.value;
    if (!input) return;

    this.socket.emit('session:input', {
      id: this.activeSessionId,
      data: input + '\n',
    });

    this.inputField.value = '';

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
}

// Initialize dashboard when DOM is ready
document.addEventListener('DOMContentLoaded', () => {
  new CCDashboard();
});
