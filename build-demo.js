// build-demo.js
// Cross-platform runner (Windows/macOS/Linux) for Demo mode dev, web build, and Electron .exe packaging
// Sets VITE_DEMO_MODE=true without modifying the default Full production build pipeline.
import { spawnSync } from 'child_process';

const mode = (process.argv[2] || 'build').toLowerCase();
const env = {
  ...process.env,
  VITE_DEMO_MODE: 'true',
};

function runCmd(command, args) {
  const res = spawnSync(command, args, {
    stdio: 'inherit',
    shell: true,
    env,
  });
  if (res.status !== 0) {
    process.exit(res.status || 1);
  }
}

if (mode === 'dev') {
  console.log('=== MENJALANKAN LISA BATCH PLANT HMI (VERSI DEMO - HANYA SIMULASI) ===');
  runCmd('npx', ['vite', '--port=3000', '--host=0.0.0.0']);
} else if (mode === 'build') {
  console.log('=== MEMBANGUN WEB BUILD VERSI DEMO (VITE_DEMO_MODE=true) ===');
  runCmd('node', ['download-icons.js']);
  runCmd('npx', ['vite', 'build']);
} else if (mode === 'pack') {
  console.log('=== MEMBANGUN INSTALLER WINDOWS .EXE VERSI DEMO (VITE_DEMO_MODE=true) ===');
  runCmd('node', ['download-icons.js']);
  runCmd('npx', ['vite', 'build']);
  runCmd('node', ['prepare-electron.js', 'x64']);
  runCmd('npx', ['electron-builder', '--win', '--x64', '--config', 'electron-builder-demo.json']);
  runCmd('node', ['move-installer.js']);
} else {
  console.error(`Unknown mode: ${mode}. Use "dev", "build", or "pack".`);
  process.exit(1);
}
