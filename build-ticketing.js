// build-ticketing.js
// Cross-platform runner (Windows/macOS/Linux) for Admin Ticketing dev, web build, and Electron .exe packaging.
// 100% terpisah dari build HMI Operator:
// - Web bundle -> dist-ticketing-web/
// - Electron main -> electron-ticketing.cjs (1 jendela normal, bukan fullscreen, tanpa Mimic Panel)
// - Installer Windows .exe -> dist-ticketing/FRP Admin Ticketing_Setup_x64.exe
import fs from 'fs';
import path from 'path';
import { spawnSync } from 'child_process';

const mode = (process.argv[2] || 'build').toLowerCase();
const env = {
  ...process.env,
  VITE_APP_MODE: 'ticketing',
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

function moveTicketingInstaller() {
  const srcDir = path.join(process.cwd(), 'dist-ticketing-package');
  const destDir = path.join(process.cwd(), 'dist-ticketing');

  if (!fs.existsSync(srcDir)) {
    console.warn('⚠ Ticketing Packager: Folder dist-ticketing-package/ tidak ditemukan.');
    return;
  }

  const exeFiles = fs.readdirSync(srcDir).filter((f) => {
    if (!f.toLowerCase().endsWith('.exe')) return false;
    if (f.startsWith('__')) return false;
    return fs.statSync(path.join(srcDir, f)).isFile();
  });

  if (exeFiles.length === 0) {
    console.warn('⚠ Ticketing Packager: File .exe installer tidak ditemukan.');
    return;
  }

  fs.mkdirSync(destDir, { recursive: true });
  for (const exeFile of exeFiles) {
    const from = path.join(srcDir, exeFile);
    const to = path.join(destDir, exeFile);
    fs.copyFileSync(from, to);
    console.log(`✓ Installer Admin Ticketing siap di: dist-ticketing/${exeFile}`);
  }

  try {
    fs.rmSync(srcDir, { recursive: true, force: true });
  } catch {
    // ignore cleanup errors
  }
}

if (mode === 'dev') {
  console.log('=== MENJALANKAN FRP ADMIN TICKETING (MODE DEV - VITE_APP_MODE=ticketing) ===');
  runCmd('npx', ['vite', '--port=3002', '--host=0.0.0.0']);
} else if (mode === 'build') {
  console.log('=== MEMBANGUN WEB BUILD FRP ADMIN TICKETING -> dist-ticketing-web/ ===');
  runCmd('node', ['download-icons.js']);
  runCmd('npx', ['vite', 'build', '--outDir', 'dist-ticketing-web']);
} else if (mode === 'pack') {
  console.log('=== MEMBANGUN INSTALLER WINDOWS .EXE FRP ADMIN TICKETING -> dist-ticketing/ ===');
  runCmd('node', ['download-icons.js']);
  runCmd('npx', ['vite', 'build', '--outDir', 'dist-ticketing-web']);
  runCmd('node', ['prepare-electron.js', 'x64']);
  runCmd('npx', ['electron-builder', '--win', '--x64', '--config', 'electron-builder-ticketing.json']);
  moveTicketingInstaller();
} else {
  console.error(`Unknown mode: ${mode}. Use "dev", "build", or "pack".`);
  process.exit(1);
}
