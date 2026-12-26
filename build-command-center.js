// build-command-center.js
// Cross-platform runner (Windows/macOS/Linux) for FRP Command Center dev, web build, and Electron .exe packaging.
// 100% terpisah dari build HMI Cabang & build Admin Ticketing:
// - Web bundle -> dist-command-center-web/
// - Electron main -> electron-command-center.cjs
// - Installer Windows .exe -> dist-command-center/FRP Command Center_Setup_x64.exe
import fs from 'fs';
import path from 'path';
import { spawnSync } from 'child_process';

const mode = (process.argv[2] || 'build').toLowerCase();
const env = {
  ...process.env,
  VITE_APP_MODE: 'command-center',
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

function moveCommandCenterInstaller() {
  const srcDir = path.join(process.cwd(), 'dist-command-center-package');
  const destDir = path.join(process.cwd(), 'dist-command-center');

  if (!fs.existsSync(srcDir)) {
    console.warn('⚠ Command Center Packager: Folder dist-command-center-package/ tidak ditemukan.');
    return;
  }

  const exeFiles = fs.readdirSync(srcDir).filter((f) => {
    if (!f.toLowerCase().endsWith('.exe')) return false;
    if (f.startsWith('__')) return false;
    return fs.statSync(path.join(srcDir, f)).isFile();
  });

  if (exeFiles.length === 0) {
    console.warn('⚠ Command Center Packager: File .exe installer tidak ditemukan.');
    return;
  }

  fs.mkdirSync(destDir, { recursive: true });
  for (const exeFile of exeFiles) {
    const from = path.join(srcDir, exeFile);
    const to = path.join(destDir, exeFile);
    fs.copyFileSync(from, to);
    console.log(`✓ Installer FRP Command Center siap di: dist-command-center/${exeFile}`);
  }

  try {
    fs.rmSync(srcDir, { recursive: true, force: true });
  } catch {
    // ignore cleanup errors
  }
}

if (mode === 'dev') {
  console.log('=== MENJALANKAN FRP COMMAND CENTER (MODE DEV - VITE_APP_MODE=command-center) ===');
  runCmd('npx', ['vite', '--port=3003', '--host=0.0.0.0']);
} else if (mode === 'build') {
  console.log('=== MEMBANGUN WEB BUILD FRP COMMAND CENTER -> dist-command-center-web/ ===');
  runCmd('node', ['download-icons.js']);
  runCmd('npx', ['vite', 'build', '--outDir', 'dist-command-center-web']);
} else if (mode === 'pack') {
  console.log('=== MEMBANGUN INSTALLER WINDOWS .EXE FRP COMMAND CENTER -> dist-command-center/ ===');
  runCmd('node', ['download-icons.js']);
  runCmd('npx', ['vite', 'build', '--outDir', 'dist-command-center-web']);
  runCmd('node', ['prepare-electron.js', 'x64']);
  runCmd('npx', ['electron-builder', '--win', '--x64', '--config', 'electron-builder-command-center.json']);
  moveCommandCenterInstaller();
} else {
  console.error(`Unknown mode: ${mode}. Use "dev", "build", or "pack".`);
  process.exit(1);
}
