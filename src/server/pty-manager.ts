import * as pty from 'node-pty';
import type { IPty } from 'node-pty';
import type { Session, SessionInfo } from './types.js';
import { EventEmitter } from 'events';

export class PTYManager extends EventEmitter {
  private sessions: Map<string, Session> = new Map();
  private outputCallbacks: Map<string, ((data: string) => void)[]> = new Map();
  private exitCallbacks: Map<string, ((code: number) => void)[]> = new Map();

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
      },
    });

    const session: Session = {
      id,
      pty: ptyProcess,
      cwd,
      label,
      status: 'idle',
      createdAt: new Date(),
    };

    this.sessions.set(id, session);
    this.outputCallbacks.set(id, []);
    this.exitCallbacks.set(id, []);

    // Handle PTY output
    ptyProcess.onData((data: string) => {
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
      this.sessions.delete(id);
      this.outputCallbacks.delete(id);
      this.exitCallbacks.delete(id);
    });

    return this.toSessionInfo(session);
  }

  private detectStatus(id: string, data: string): void {
    const session = this.sessions.get(id);
    if (!session) return;

    // Detect running state (processing indicator)
    if (data.includes('⠋') || data.includes('⠙') || data.includes('⠹') ||
        data.includes('⠸') || data.includes('⠼') || data.includes('⠴') ||
        data.includes('⠦') || data.includes('⠧') || data.includes('⠇') ||
        data.includes('⠏') || data.includes('Working') || data.includes('Thinking')) {
      session.status = 'running';
      this.emit('status', id, 'running');
    }
    // Detect waiting state (prompt waiting for input)
    else if (data.includes('> ') || data.includes('? ') || data.includes('❯')) {
      session.status = 'waiting';
      this.emit('status', id, 'waiting');
    }
    // Detect idle state (shell prompt)
    else if (data.includes('$ ') || data.includes('% ') || data.match(/\n[^\n]*[$%#>]\s*$/)) {
      session.status = 'idle';
      this.emit('status', id, 'idle');
    }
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
