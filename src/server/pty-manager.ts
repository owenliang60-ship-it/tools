import * as pty from 'node-pty';
import type { IPty } from 'node-pty';
import type { Session, SessionInfo } from './types.js';
import { EventEmitter } from 'events';
import { stripVTControlCharacters } from 'util';

// Maximum size of output buffer per session (in characters)
const MAX_OUTPUT_BUFFER_SIZE = 100000;

export class PTYManager extends EventEmitter {
  private sessions: Map<string, Session> = new Map();
  private outputCallbacks: Map<string, ((data: string) => void)[]> = new Map();
  private exitCallbacks: Map<string, ((code: number) => void)[]> = new Map();
  private outputBuffers: Map<string, string> = new Map();
  private lineBuffers: Map<string, string> = new Map();
  private statusTimers: Map<string, NodeJS.Timeout> = new Map();

  createSession(id: string, cwd: string, label: string): SessionInfo {
    if (this.sessions.has(id)) {
      throw new Error(`Session ${id} already exists`);
    }

    const shell = process.platform === 'win32' ? 'powershell.exe' : process.env.SHELL || '/bin/zsh';

    const ptyProcess = pty.spawn(shell, [], {
      name: 'xterm-256color',
      cols: 120,
      rows: 30,
      cwd,
      env: {
        ...process.env,
        TERM: 'xterm-256color',
        COLORTERM: 'truecolor',
        CC_DASHBOARD_SESSION_ID: id,
        CC_DASHBOARD_URL: `http://localhost:${process.env.PORT || 3000}`,
      },
    });

    const session: Session = {
      id,
      pty: ptyProcess,
      cwd,
      label,
      status: 'idle',
      previousStatus: 'idle',
      createdAt: new Date(),
    };

    this.sessions.set(id, session);
    this.outputCallbacks.set(id, []);
    this.exitCallbacks.set(id, []);
    this.outputBuffers.set(id, '');
    this.lineBuffers.set(id, '');
    this.statusTimers.set(id, undefined as unknown as NodeJS.Timeout);

    // Handle PTY output
    ptyProcess.onData((data: string) => {
      // Store in buffer (with size limit)
      let buffer = this.outputBuffers.get(id) || '';
      buffer += data;
      if (buffer.length > MAX_OUTPUT_BUFFER_SIZE) {
        // Keep only the last portion
        buffer = buffer.slice(-MAX_OUTPUT_BUFFER_SIZE);
      }
      this.outputBuffers.set(id, buffer);

      const callbacks = this.outputCallbacks.get(id) || [];
      callbacks.forEach(cb => cb(data));
      this.emit('output', id, data);

      // Status detection based on output
      this.detectStatus(id, data);
    });

    // Handle PTY exit
    ptyProcess.onExit(({ exitCode }) => {
      const callbacks = this.exitCallbacks.get(id) || [];
      callbacks.forEach(cb => cb(exitCode));
      this.emit('exit', id, exitCode);
      // Clear status timer
      const timer = this.statusTimers.get(id);
      if (timer) clearTimeout(timer);
      this.sessions.delete(id);
      this.outputCallbacks.delete(id);
      this.exitCallbacks.delete(id);
      this.outputBuffers.delete(id);
      this.lineBuffers.delete(id);
      this.statusTimers.delete(id);
    });

    return this.toSessionInfo(session);
  }

  private static readonly BRAILLE_SPINNERS = /[⠋⠙⠹⠸⠼⠴⠦⠧⠇⠏]/;
  private static readonly RUNNING_KEYWORDS = /\b(Thinking|Working|Reading|Writing|Editing|Searching|Running|Executing)\b/;
  private static readonly WAITING_PROMPT = /(?:^|\n)\s*[❯>]\s*$/;
  private static readonly IDLE_PROMPT = /[$%#]\s*$/;

  private detectStatus(id: string, data: string): void {
    const session = this.sessions.get(id);
    if (!session) return;

    // Strip ANSI escape sequences
    const clean = stripVTControlCharacters(data);

    // Line buffering: append to buffer, split by newline
    let buffer = (this.lineBuffers.get(id) || '') + clean;
    const lines = buffer.split('\n');
    // Last element is the incomplete line — keep it in buffer
    this.lineBuffers.set(id, lines.pop() || '');

    // Also check the incomplete tail for prompt detection
    const allLines = [...lines, this.lineBuffers.get(id) || ''];

    let detectedStatus: 'running' | 'waiting' | 'idle' | null = null;

    for (const line of allLines) {
      // Priority 1: Braille spinner → running (strongest signal)
      if (PTYManager.BRAILLE_SPINNERS.test(line)) {
        detectedStatus = 'running';
        break; // Highest priority, no need to check further
      }

      // Priority 2: Running keywords
      if (PTYManager.RUNNING_KEYWORDS.test(line)) {
        detectedStatus = 'running';
        // Don't break — braille in a later line would still win (but we break above)
      }
    }

    // Only check waiting/idle if no running signal found
    if (!detectedStatus) {
      // Check the tail (last incomplete line) for prompt patterns
      const tail = this.lineBuffers.get(id) || '';
      const lastCompleteLine = lines.length > 0 ? lines[lines.length - 1] : '';

      // Priority 3: Waiting prompt (❯ or standalone >)
      if (PTYManager.WAITING_PROMPT.test('\n' + tail) || PTYManager.WAITING_PROMPT.test('\n' + lastCompleteLine)) {
        detectedStatus = 'waiting';
      }
      // Priority 4: Shell prompt ($ % #)
      else if (PTYManager.IDLE_PROMPT.test(tail) || PTYManager.IDLE_PROMPT.test(lastCompleteLine)) {
        detectedStatus = 'idle';
      }
    }

    // Only cancel pending timers when we detect a conflicting status.
    // Previously, ANY output would cancel timers — this caused waiting/idle sounds
    // to be swallowed by trailing terminal output (ANSI cleanup, rendering artifacts).
    // Now: only a 'running' signal cancels pending waiting/idle timers.
    if (detectedStatus === 'running') {
      const existingTimer = this.statusTimers.get(id);
      if (existingTimer) clearTimeout(existingTimer);
    }

    if (!detectedStatus) return;

    // Cancel existing timer before setting a new one for the same session
    const existingTimer = this.statusTimers.get(id);
    if (existingTimer) clearTimeout(existingTimer);

    // Debounce: running → 50ms (fast response), waiting/idle → 2s (reduced from 5s)
    const delay = detectedStatus === 'running' ? 50 : 2000;

    const newStatus = detectedStatus;
    const timer = setTimeout(() => {
      if (session.status !== newStatus) {
        const prev = session.status;
        session.previousStatus = prev;
        session.status = newStatus;
        this.emit('status', id, newStatus, prev);
      }
    }, delay);

    this.statusTimers.set(id, timer);
  }

  writeToSession(id: string, data: string): void {
    const session = this.sessions.get(id);
    if (!session) {
      throw new Error(`Session ${id} not found`);
    }
    session.pty.write(data);
  }

  killSession(id: string): void {
    const session = this.sessions.get(id);
    if (!session) {
      throw new Error(`Session ${id} not found`);
    }
    session.pty.kill();
  }

  resizeSession(id: string, cols: number, rows: number): void {
    const session = this.sessions.get(id);
    if (!session) {
      throw new Error(`Session ${id} not found`);
    }
    session.pty.resize(cols, rows);
  }

  getSession(id: string): SessionInfo | undefined {
    const session = this.sessions.get(id);
    return session ? this.toSessionInfo(session) : undefined;
  }

  getOutputBuffer(id: string): string {
    return this.outputBuffers.get(id) || '';
  }

  getAllSessions(): SessionInfo[] {
    return Array.from(this.sessions.values()).map(s => this.toSessionInfo(s));
  }

  onOutput(id: string, callback: (data: string) => void): void {
    const callbacks = this.outputCallbacks.get(id) || [];
    callbacks.push(callback);
    this.outputCallbacks.set(id, callbacks);
  }

  onExit(id: string, callback: (code: number) => void): void {
    const callbacks = this.exitCallbacks.get(id) || [];
    callbacks.push(callback);
    this.exitCallbacks.set(id, callbacks);
  }

  private toSessionInfo(session: Session): SessionInfo {
    return {
      id: session.id,
      cwd: session.cwd,
      label: session.label,
      status: session.status,
      createdAt: session.createdAt.toISOString(),
    };
  }

  // Cleanup all sessions on shutdown
  cleanup(): void {
    for (const [id] of this.sessions) {
      try {
        this.killSession(id);
      } catch {
        // Ignore errors during cleanup
      }
    }
  }
}
