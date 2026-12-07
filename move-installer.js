// move-installer.js
// Utility to locate all compiled Windows installers (.exe for x64 & ia32) and place them cleanly in the dist/ folder
import fs from 'fs';
import path from 'path';

const srcDir = path.join(process.cwd(), 'dist-package');
const destDir = path.join(process.cwd(), 'dist');

try {
  if (!fs.existsSync(srcDir)) {
    console.warn('⚠ HMI Packager WARNING: dist-package/ folder was not found. Skip copying.');
    process.exit(0);
  }

  const files = fs.readdirSync(srcDir);
  const exeFiles = files.filter((f) => {
    if (!f.toLowerCase().endsWith('.exe')) return false;
    if (f.startsWith('__')) return false;
    const fullPath = path.join(srcDir, f);
    return fs.statSync(fullPath).isFile();
  });

  if (exeFiles.length === 0) {
    console.warn('⚠ HMI Packager WARNING: No .exe installer was found in dist-package/. Skip copying.');
    process.exit(0);
  }

  if (!fs.existsSync(destDir)) {
    fs.mkdirSync(destDir, { recursive: true });
  }

  for (const exeFile of exeFiles) {
    const sourceFile = path.join(srcDir, exeFile);
    const targetFile = path.join(destDir, exeFile);
    console.log(`HMI Packager: Moving Windows installer ${sourceFile} -> ${targetFile}`);
    fs.copyFileSync(sourceFile, targetFile);
    console.log(`✓ Successfully copied installer package to dist/${exeFile}!`);
  }

  // Clean up temporary package directory to keep the workspace lightweight
  try {
    fs.rmSync(srcDir, { recursive: true, force: true });
    console.log('✓ Cleaned up intermediate packaging artifacts.');
  } catch (cleanErr) {
    console.log('Note: Intermediate artifacts cleanup skipped:', cleanErr.message);
  }
} catch (err) {
  console.error('⚠ HMI Packager Error during post-processing:', err.message);
}
