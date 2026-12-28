// build-presentasi.js
// Runner build terpisah khusus Animasi Presentasi Manajemen (3 Batching Plant + 15 Truck Mixer + RFID)
// - Web dev server -> port 3004 (VITE_APP_MODE=presentasi)
// - Standalone HTML -> dist-presentasi/index.html (single-file offline, JS+CSS inlined tanpa type="module"/CORS
//   sehingga bisa langsung di-double-click dari Windows Explorer tanpa perlu server!)
import { spawnSync } from 'child_process';
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
import { build as viteBuild } from 'vite';
import react from '@vitejs/plugin-react';
import tailwindcss from '@tailwindcss/vite';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const mode = (process.argv[2] || 'build').toLowerCase();

function runCmd(command, args) {
  const res = spawnSync(command, args, {
    stdio: 'inherit',
    shell: true,
    env: {
      ...process.env,
      VITE_APP_MODE: 'presentasi',
    },
  });
  if (res.status !== 0) {
    process.exit(res.status || 1);
  }
}

async function buildStandaloneHtml() {
  const tmpOutDir = path.join(__dirname, '.tmp-presentasi-build');
  const finalOutDir = path.join(__dirname, 'dist-presentasi');

  fs.rmSync(tmpOutDir, { recursive: true, force: true });
  fs.rmSync(finalOutDir, { recursive: true, force: true });
  fs.mkdirSync(finalOutDir, { recursive: true });

  console.log('=== MEMBANGUN STANDALONE PRESENTASI (OFFLINE SINGLE-FILE) -> dist-presentasi/index.html ===');

  await viteBuild({
    configFile: false,
    root: __dirname,
    base: './',
    plugins: [react(), tailwindcss()],
    define: {
      'process.env.NODE_ENV': JSON.stringify('production'),
      'import.meta.env.VITE_APP_MODE': JSON.stringify('presentasi'),
    },
    resolve: {
      alias: {
        '@': path.resolve(__dirname, '.'),
      },
    },
    build: {
      outDir: tmpOutDir,
      emptyOutDir: true,
      copyPublicDir: false,
      cssCodeSplit: false,
      minify: 'esbuild',
      lib: {
        entry: path.resolve(__dirname, 'src/presentasi-entry.tsx'),
        name: 'PresentationYardAppBundle',
        formats: ['iife'],
        fileName: () => 'presentasi.iife.js',
      },
      rollupOptions: {
        output: {
          inlineDynamicImports: true,
          assetFileNames: (assetInfo) => {
            if (assetInfo.name && assetInfo.name.endsWith('.css')) {
              return 'presentasi.css';
            }
            return '[name][extname]';
          },
        },
      },
    },
  });

  const emittedFiles = fs.readdirSync(tmpOutDir);
  const jsFile = emittedFiles.find((f) => f.endsWith('.js'));
  const cssFile = emittedFiles.find((f) => f.endsWith('.css'));

  if (!jsFile) {
    throw new Error('Bundle JS presentasi tidak ditemukan setelah Vite build.');
  }

  const rawJs = fs.readFileSync(path.join(tmpOutDir, jsFile), 'utf8');
  const rawCss = cssFile ? fs.readFileSync(path.join(tmpOutDir, cssFile), 'utf8') : '';

  const safeJs = rawJs.replace(/<\/script/gi, '<\\/script');
  const safeCss = rawCss.replace(/<\/style/gi, '<\\/style');

  let faviconHref = '';
  const iconPath = path.join(__dirname, 'public', 'icon-192.png');
  if (fs.existsSync(iconPath)) {
    const b64 = fs.readFileSync(iconPath).toString('base64');
    faviconHref = `data:image/png;base64,${b64}`;
  }

  const html = `<!doctype html>
<html lang="id">
  <head>
    <meta charset="UTF-8" />
    <meta name="viewport" content="width=device-width, initial-scale=1.0, maximum-scale=1.0, user-scalable=no, viewport-fit=cover" />
    <title>Simulasi Presentasi — 3 Batching Plant Otomatis &amp; RFID</title>
    <meta name="description" content="Simulasi Presentasi Manajemen - 3 Batching Plant Otomatis & RFID - PT. Farika Riau Perkasa" />
    <meta name="theme-color" content="#070d19" />${faviconHref ? `\n    <link rel="icon" type="image/png" href="${faviconHref}" />` : ''}
    <style>${safeCss}</style>
  </head>
  <body>
    <div id="root"></div>
    <script>${safeJs}</script>
  </body>
</html>
`;

  const outHtmlPath = path.join(finalOutDir, 'index.html');
  fs.writeFileSync(outHtmlPath, html, 'utf8');
  fs.rmSync(tmpOutDir, { recursive: true, force: true });

  const sizeKb = (Buffer.byteLength(html, 'utf8') / 1024).toFixed(1);
  console.log(`✓ Selesai! File tunggal siap langsung dibuka (double-click): dist-presentasi/index.html (${sizeKb} KB)`);
}

function movePortableExe() {
  const srcDir = path.join(__dirname, 'dist-presentasi-package');
  const destDir = path.join(__dirname, 'dist-presentasi');

  if (!fs.existsSync(srcDir)) {
    console.warn('⚠ Presentasi Packager: Folder dist-presentasi-package/ tidak ditemukan.');
    return;
  }

  const exeFiles = fs.readdirSync(srcDir).filter((f) => {
    if (!f.toLowerCase().endsWith('.exe')) return false;
    if (f.startsWith('__')) return false;
    return fs.statSync(path.join(srcDir, f)).isFile();
  });

  if (exeFiles.length === 0) {
    console.warn('⚠ Presentasi Packager: File .exe portable tidak ditemukan.');
    return;
  }

  fs.mkdirSync(destDir, { recursive: true });
  for (const exeFile of exeFiles) {
    const from = path.join(srcDir, exeFile);
    const to = path.join(destDir, exeFile);
    fs.copyFileSync(from, to);
    const sizeMb = (fs.statSync(to).size / (1024 * 1024)).toFixed(1);
    console.log(`✓ Aplikasi Portable Presentasi siap di: dist-presentasi/${exeFile} (${sizeMb} MB)`);
  }

  try {
    fs.rmSync(srcDir, { recursive: true, force: true });
  } catch {
    // ignore cleanup errors
  }
}

if (mode === 'dev') {
  console.log('=== MENJALANKAN PRESENTASI BATCHING PLANT (MODE DEV - VITE_APP_MODE=presentasi) ===');
  runCmd('npx', ['vite', '--port=3004', '--host=0.0.0.0']);
} else if (mode === 'build') {
  buildStandaloneHtml().catch((err) => {
    console.error('Gagal membangun bundle presentasi:', err);
    process.exit(1);
  });
} else if (mode === 'electron') {
  buildStandaloneHtml()
    .then(() => {
      console.log('=== MEMBUKA PREVIEW ELECTRON PORTABLE PRESENTASI ===');
      runCmd('npx', ['electron', 'electron-presentasi.cjs']);
    })
    .catch((err) => {
      console.error('Gagal menjalankan Electron presentasi:', err);
      process.exit(1);
    });
} else if (mode === 'pack') {
  buildStandaloneHtml()
    .then(() => {
      console.log('=== MEMBANGUN APLIKASI PORTABLE WINDOWS .EXE PRESENTASI (TANPA INSTALLER) ===');
      runCmd('node', ['download-icons.js']);
      runCmd('npx', ['electron-builder', '--win', '--x64', '--config', 'electron-builder-presentasi.json']);
      movePortableExe();
    })
    .catch((err) => {
      console.error('Gagal membangun portable .exe presentasi:', err);
      process.exit(1);
    });
} else {
  console.error(`Unknown mode: ${mode}. Use "dev", "build", "electron", or "pack".`);
  process.exit(1);
}
