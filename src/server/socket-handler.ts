import { Server, Socket } from 'socket.io';
import { PTYManager } from './pty-manager.js';
import { MetricsStore } from './metrics-store.js';
import type { ClientToServerEvents, ServerToClientEvents, SessionInfo } from './types.js';
import { randomUUID } from 'crypto';

type TypedSocket = Socket<ClientToServerEvents, ServerToClientEvents>;

export function setupSocketHandler(
  io: Server<ClientToServerEvents, ServerToClientEvents>,
  ptyManager: PTYManager,
  metricsStore: MetricsStore
): void {
  io.on('connection', (socket: TypedSocket) => {
    console.log(`Client connected: ${socket.id}`);

    // Send current session list on connect
    socket.emit('session:list', ptyManager.getAllSessions());

    // Create new session
    socket.on('session:create', ({ cwd, label }) => {
      try {
        const id = randomUUID();
        const session = ptyManager.createSession(id, cwd, label);

        // Setup output forwarding for this session
        ptyManager.onOutput(id, (data) => {
          io.emit('session:output', { id, data });
        });

        ptyManager.onExit(id, (code) => {
          metricsStore.removeSession(id);
          io.emit('session:exited', { id, code });
        });

        // Listen for status changes
        const statusHandler = (sessionId: string, status: string, previousStatus: string) => {
          if (sessionId === id) {
            io.emit('session:status', { id: sessionId, status, previousStatus });
          }
        };
        ptyManager.on('status', statusHandler);

        // Auto-start claude command after a short delay
        setTimeout(() => {
          try {
            ptyManager.writeToSession(id, 'claude\n');
          } catch {
            // Session might have been closed
          }
        }, 100);

        io.emit('session:created', session);
        console.log(`Session created: ${id} (${label}) at ${cwd}`);
      } catch (error) {
        const message = error instanceof Error ? error.message : 'Unknown error';
        socket.emit('error', { message });
        console.error('Failed to create session:', message);
      }
    });

    // Handle input to session
    socket.on('session:input', ({ id, data }) => {
      try {
        ptyManager.writeToSession(id, data);
      } catch (error) {
        const message = error instanceof Error ? error.message : 'Unknown error';
        socket.emit('error', { message });
      }
    });

    // Handle terminal resize
    socket.on('session:resize', ({ id, cols, rows }) => {
      try {
        ptyManager.resizeSession(id, cols, rows);
      } catch (error) {
        const message = error instanceof Error ? error.message : 'Unknown error';
        socket.emit('error', { message });
      }
    });

    // Kill session
    socket.on('session:kill', ({ id }) => {
      try {
        ptyManager.killSession(id);
        console.log(`Session killed: ${id}`);
      } catch (error) {
        const message = error instanceof Error ? error.message : 'Unknown error';
        socket.emit('error', { message });
      }
    });

    // List sessions
    socket.on('session:list', () => {
      socket.emit('session:list', ptyManager.getAllSessions());
    });

    // Select session - send history buffer
    socket.on('session:select', ({ id }) => {
      const history = ptyManager.getOutputBuffer(id);
      if (history) {
        socket.emit('session:history', { id, data: history });
      }
    });

    socket.on('disconnect', () => {
      console.log(`Client disconnected: ${socket.id}`);
    });
  });
}
