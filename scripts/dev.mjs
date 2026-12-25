import { spawn } from 'node:child_process';
import { createRequire } from 'node:module';
import http from 'node:http';

const require = createRequire(import.meta.url);
const electronPath = String(require('electron'));

const isWin = process.platform === 'win32';
const npmCmd = isWin ? 'npm.cmd' : 'npm';

function runStep(cmd, args) {
  return new Promise((resolve, reject) => {
    const child = spawn(cmd, args, { stdio: 'inherit', shell: isWin });
    child.on('exit', (code) => {
      if (code === 0) resolve();
      else reject(new Error(`${cmd} ${args.join(' ')} exited with ${code}`));
    });
  });
}

function waitForServer(url, timeoutMs = 30000) {
  const start = Date.now();
  return new Promise((resolve, reject) => {
    const check = () => {
      const req = http.get(url, (res) => {
        res.resume();
        resolve();
      });
      req.on('error', () => {
        if (Date.now() - start > timeoutMs) {
          reject(new Error(`Timed out waiting for ${url}`));
        } else {
          setTimeout(check, 300);
        }
      });
    };
    check();
  });
}

await runStep(npmCmd, ['run', 'build:electron']);

const vite = spawn(npmCmd, ['exec', 'vite'], {
  stdio: 'inherit',
  shell: isWin,
});

await waitForServer('http://localhost:5173');

const electronEnv = {
  ...process.env,
  VITE_DEV_SERVER_URL: 'http://localhost:5173',
};
delete electronEnv.ELECTRON_RUN_AS_NODE;

const electron = spawn(electronPath, ['.'], {
  stdio: 'inherit',
  shell: false,
  env: electronEnv,
});

const cleanup = () => {
  if (!vite.killed) vite.kill();
  if (!electron.killed) electron.kill();
  process.exit(0);
};

electron.on('exit', () => cleanup());
process.on('SIGINT', cleanup);
process.on('SIGTERM', cleanup);
