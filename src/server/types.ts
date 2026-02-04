import type { IPty } from 'node-pty';

export interface Session {
  id: string;
  pty: IPty;
  cwd: string;
  label: string;
  status: 'running' | 'waiting' | 'idle';
  createdAt: Date;
}

export interface SessionInfo {
  id: string;
  cwd: string;
  label: string;
  status: 'running' | 'waiting' | 'idle';
  createdAt: string;
}

// Client → Server events
export interface ClientToServerEvents {
  'session:create': (data: { cwd: string; label: string }) => void;
  'session:input': (data: { id: string; data: string }) => void;
  'session:resize': (data: { id: string; cols: number; rows: number }) => void;
  'session:kill': (data: { id: string }) => void;
  'session:list': () => void;
  'session:select': (data: { id: string }) => void;
}

// Server → Client events
export interface ServerToClientEvents {
  'session:created': (data: SessionInfo) => void;
  'session:output': (data: { id: string; data: string }) => void;
  'session:status': (data: { id: string; status: string }) => void;
  'session:exited': (data: { id: string; code: number }) => void;
  'session:list': (sessions: SessionInfo[]) => void;
  'error': (data: { message: string }) => void;
}
