import * as pty from 'node-pty';

const shell = process.env.SHELL || '/bin/zsh';
const cwd = '/Users/owen/CC workspace/Research';

console.log('Shell:', shell);
console.log('CWD:', cwd);

try {
  const ptyProcess = pty.spawn(shell, [], {
    name: 'xterm-256color',
    cols: 80,
    rows: 24,
    cwd: cwd,
    env: process.env,
  });

  console.log('PTY spawned successfully, PID:', ptyProcess.pid);

  ptyProcess.onData((data) => {
    console.log('Output:', data.substring(0, 100));
  });

  setTimeout(() => {
    ptyProcess.write('echo "test"\n');
  }, 500);

  setTimeout(() => {
    ptyProcess.kill();
    console.log('Test completed');
    process.exit(0);
  }, 2000);
} catch (err) {
  console.error('Error:', err);
}
