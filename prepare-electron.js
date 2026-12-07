// prepare-electron.js
// Pre-downloads and verifies Electron runtime zip binaries (x64 & ia32) using fast CDN mirrors
// with GitHub fallback so electron-builder avoids GitHub connection timeouts on Windows.
import fs from 'fs';
import path from 'path';
import os from 'os';
import crypto from 'crypto';
import http from 'http';
import https from 'https';

function getElectronVersion() {
  try {
    const pkgPath = path.join(process.cwd(), 'node_modules', 'electron', 'package.json');
    if (fs.existsSync(pkgPath)) {
      const pkg = JSON.parse(fs.readFileSync(pkgPath, 'utf8'));
      if (pkg.version) return pkg.version;
    }
  } catch {
    // Fallback below
  }
  return '30.5.1';
}

function getExpectedChecksums() {
  try {
    const checksumPath = path.join(process.cwd(), 'node_modules', 'electron', 'checksums.json');
    if (fs.existsSync(checksumPath)) {
      return JSON.parse(fs.readFileSync(checksumPath, 'utf8'));
    }
  } catch {
    // Optional checksum verification
  }
  return {};
}

function getElectronCacheDir() {
  if (process.env.ELECTRON_CACHE) {
    return process.env.ELECTRON_CACHE;
  }
  if (process.platform === 'win32') {
    const localAppData = process.env.LOCALAPPDATA || path.join(os.homedir(), 'AppData', 'Local');
    return path.join(localAppData, 'electron', 'Cache');
  }
  if (process.platform === 'darwin') {
    return path.join(os.homedir(), 'Library', 'Caches', 'electron');
  }
  return path.join(process.env.XDG_CACHE_HOME || path.join(os.homedir(), '.cache'), 'electron');
}

function sha256File(filePath) {
  return new Promise((resolve, reject) => {
    const hash = crypto.createHash('sha256');
    const stream = fs.createReadStream(filePath);
    stream.on('data', (chunk) => hash.update(chunk));
    stream.on('end', () => resolve(hash.digest('hex')));
    stream.on('error', reject);
  });
}

async function isValidZip(filePath, expectedSha256) {
  if (!fs.existsSync(filePath)) return false;
  const stats = fs.statSync(filePath);
  if (stats.size < 1024 * 1024) return false;
  if (expectedSha256) {
    const actual = await sha256File(filePath);
    return actual.toLowerCase() === expectedSha256.toLowerCase();
  }
  // Check PK zip magic header as fallback
  const fd = fs.openSync(filePath, 'r');
  try {
    const header = Buffer.alloc(2);
    fs.readSync(fd, header, 0, 2, 0);
    return header[0] === 0x50 && header[1] === 0x4b;
  } finally {
    fs.closeSync(fd);
  }
}

function findExistingCachedFile(cacheDir, fileName) {
  if (!fs.existsSync(cacheDir)) return null;
  const direct = path.join(cacheDir, fileName);
  if (fs.existsSync(direct)) return direct;

  // @electron/get stores zips inside hashed subdirectories under cacheDir
  try {
    const entries = fs.readdirSync(cacheDir, { withFileTypes: true });
    for (const entry of entries) {
      if (entry.isDirectory()) {
        const nested = path.join(cacheDir, entry.name, fileName);
        if (fs.existsSync(nested)) return nested;
      }
    }
  } catch {
    // Ignore read errors
  }
  return null;
}

function downloadWithRedirects(url, destPath, redirectsLeft = 5) {
  return new Promise((resolve, reject) => {
    const client = url.startsWith('https:') ? https : http;
    const req = client.get(url, { headers: { 'User-Agent': 'LisaBatchPlantHMI-Packager/1.0' } }, (res) => {
      if (res.statusCode >= 300 && res.statusCode < 400 && res.headers.location) {
        res.resume();
        if (redirectsLeft <= 0) {
          reject(new Error('Too many redirects'));
          return;
        }
        const nextUrl = new URL(res.headers.location, url).toString();
        downloadWithRedirects(nextUrl, destPath, redirectsLeft - 1).then(resolve).catch(reject);
        return;
      }

      if (res.statusCode !== 200) {
        res.resume();
        reject(new Error(`HTTP ${res.statusCode}`));
        return;
      }

      const totalBytes = parseInt(res.headers['content-length'] || '0', 10);
      let downloadedBytes = 0;
      let lastLoggedPct = -10;

      const fileStream = fs.createWriteStream(destPath);
      res.on('data', (chunk) => {
        downloadedBytes += chunk.length;
        if (totalBytes > 0) {
          const pct = Math.floor((downloadedBytes / totalBytes) * 100);
          if (pct >= lastLoggedPct + 20) {
            lastLoggedPct = pct;
            const mbDone = (downloadedBytes / (1024 * 1024)).toFixed(1);
            const mbTotal = (totalBytes / (1024 * 1024)).toFixed(1);
            console.log(`  ... ${pct}% (${mbDone}/${mbTotal} MB)`);
          }
        }
      });

      let settled = false;
      const fail = (err) => {
        if (settled) return;
        settled = true;
        fileStream.destroy();
        fs.rmSync(destPath, { force: true });
        reject(err);
      };

      res.on('error', fail);
      res.pipe(fileStream);

      fileStream.on('finish', () => {
        fileStream.close(() => {
          if (!settled) {
            settled = true;
            resolve();
          }
        });
      });

      fileStream.on('error', fail);
    });

    req.setTimeout(30000, () => {
      req.destroy(new Error('Connection timeout (30s)'));
    });

    req.on('error', (err) => {
      fs.rmSync(destPath, { force: true });
      reject(err);
    });
  });
}

async function ensureElectronZip(version, arch, cacheDir, checksums) {
  const zipName = `electron-v${version}-win32-${arch}.zip`;
  const targetPath = path.join(cacheDir, zipName);
  const expectedSha = checksums[zipName];

  fs.mkdirSync(cacheDir, { recursive: true });

  // 1. Check direct or nested cache
  const existingPath = findExistingCachedFile(cacheDir, zipName);
  if (existingPath) {
    const valid = await isValidZip(existingPath, expectedSha);
    if (valid) {
      if (existingPath !== targetPath) {
        fs.copyFileSync(existingPath, targetPath);
      }
      console.log(`✓ Electron cache ready (${arch}): ${targetPath}`);
      return true;
    }
    console.warn(`⚠ Cached ${zipName} is incomplete/corrupt. Removing and re-downloading...`);
    fs.rmSync(existingPath, { force: true });
  }

  // 2. Download from fast mirrors first, GitHub last
  const mirrors = [
    `https://cdn.npmmirror.com/binaries/electron/${version}/${zipName}`,
    `https://npmmirror.com/mirrors/electron/v${version}/${zipName}`,
    `https://github.com/electron/electron/releases/download/v${version}/${zipName}`,
  ];

  const tmpPath = `${targetPath}.tmp`;
  for (const url of mirrors) {
    try {
      console.log(`HMI Packager: Downloading ${zipName} from ${url}`);
      fs.rmSync(tmpPath, { force: true });
      await downloadWithRedirects(url, tmpPath);

      const valid = await isValidZip(tmpPath, expectedSha);
      if (!valid) {
        throw new Error('Checksum or ZIP verification failed');
      }

      fs.renameSync(tmpPath, targetPath);
      console.log(`✓ Downloaded & verified ${zipName}`);
      return true;
    } catch (err) {
      fs.rmSync(tmpPath, { force: true });
      console.warn(`⚠ Mirror failed (${url}): ${err.message}`);
    }
  }

  console.warn(`⚠ Could not pre-download ${zipName}; electron-builder will attempt download directly.`);
  return false;
}

async function main() {
  const requestedArches = process.argv.slice(2).filter((a) => a === 'x64' || a === 'ia32');
  const arches = requestedArches.length > 0 ? requestedArches : ['x64', 'ia32'];
  const version = getElectronVersion();
  const cacheDir = getElectronCacheDir();
  const checksums = getExpectedChecksums();

  console.log(`HMI Packager: Checking Electron v${version} binaries (${arches.join(', ')})...`);
  for (const arch of arches) {
    await ensureElectronZip(version, arch, cacheDir, checksums);
  }
}

main().catch((err) => {
  console.warn('⚠ prepare-electron warning:', err.message);
});
