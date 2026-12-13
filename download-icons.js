// download-icons.js
// Ultra-robust loader and generator for PT. Farika Riau Perkasa - Lisa Batch Plant HMI
import fs from 'fs';
import path from 'path';
import https from 'https';

const buildDir = path.join(process.cwd(), 'build');

// Create build directory if it doesn't exist
if (!fs.existsSync(buildDir)) {
  fs.mkdirSync(buildDir, { recursive: true });
}

const pngPath = path.join(buildDir, 'icon.png');
const icoPath = path.join(buildDir, 'icon.ico');

// A reliable, beautiful 256x256 industrial red tech icon URL (official Node-RED logo)
const FALLBACK_PNG_URL = 'https://raw.githubusercontent.com/node-red/node-red/master/packages/resources/node-red-icon-256.png';

// Standard 256x256 fallback PNG in base64 if network is completely down
const BASE64_FALLBACK_PNG = 
  'iVBORw0KGgoAAAANSUhEUgAAAQAAAAEAAQMAAABF96nDAAAABlBMVEUAAAD///+l2Z/dAAABF0lEQV' +
  'RoHe3XMQ6EMAwEQMD+/6UPQAki0ZByKzY6Z7m6bZInSMyvbe4XgP+0XwAAAAAAAAAAAAAAAAAAAAAA' +
  'AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA' +
  'AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA' +
  'AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA' +
  'AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAnpnb3AnAf9rP' +
  'GgAAAAAAAAAAAAAAAAAAAAB6E6RMAAAAAElFTkSuQmCC';

/**
 * Downloads a file from a URL with redirection handling and short timeout
 */
function downloadFile(url, dest) {
  return new Promise((resolve, reject) => {
    const req = https.get(url, (response) => {
      if (response.statusCode === 200) {
        const fileStream = fs.createWriteStream(dest);
        response.pipe(fileStream);
        fileStream.on('finish', () => {
          fileStream.close();
          resolve(true);
        });
      } else if (response.statusCode === 301 || response.statusCode === 302) {
        // Redirection
        downloadFile(response.headers.location, dest).then(resolve).catch(reject);
      } else {
        reject(new Error(`HTTP status: ${response.statusCode}`));
      }
    });

    req.on('error', reject);
    req.setTimeout(2500, () => {
      req.destroy();
      reject(new Error('Network timeout'));
    });
  });
}

/**
 * Converts a 256x256 PNG file into a fully compliant Windows .ico containing the PNG
 */
function compilePngToIco(srcPngPath, destIcoPath) {
  try {
    const pngBuffer = fs.readFileSync(srcPngPath);
    const pngSize = pngBuffer.length;

    // Create the 22-byte ICO header & directory entry for a single 256x256 image
    const header = Buffer.alloc(22);
    
    // --- ICO Header ---
    header.writeUInt16LE(0, 0);   // Reserved, must be 0
    header.writeUInt16LE(1, 2);   // Type: 1 = Icon (.ico)
    header.writeUInt16LE(1, 4);   // Number of images in file: 1

    // --- Directory Entry ---
    header.writeUInt8(0, 6);      // Width: 0 means 256 pixels
    header.writeUInt8(0, 7);      // Height: 0 means 256 pixels
    header.writeUInt8(0, 8);      // Color palette size: 0 (No palette)
    header.writeUInt8(0, 9);      // Reserved, must be 0
    header.writeUInt16LE(1, 10);  // Color planes: 1
    header.writeUInt16LE(32, 12); // Bits per pixel: 32 (Standard RGBA)
    header.writeUInt32LE(pngSize, 14); // Size of target image entry in bytes
    header.writeUInt32LE(22, 18); // Offset of image bytes in file (header + 1 entry = 22)

    // Concatenate the header and the raw PNG bytes
    const icoBuffer = Buffer.concat([header, pngBuffer]);
    fs.writeFileSync(destIcoPath, icoBuffer);
    console.log(`✓ Compiled PNG to 256x256 .ico successfully: ${destIcoPath}`);
    return true;
  } catch (err) {
    console.error('⚠ ICO Compilation failed:', err.message);
    return false;
  }
}

async function start() {
  console.log('HMI Packager: Initializing packaging assets...');

  // 1. Ensure crisp Batching Plant app icon.png exists in build folder
  const publicDir = path.join(process.cwd(), 'public');
  const bundledPngPath = path.join(publicDir, 'icon-512.png');
  const bundledIcoPath = path.join(publicDir, 'app-icon.ico');
  let pngExists = fs.existsSync(pngPath) && fs.statSync(pngPath).size > 1000;

  if (pngExists) {
    console.log('✓ Found Batching Plant icon.png in build folder.');
  } else if (fs.existsSync(bundledPngPath) && fs.statSync(bundledPngPath).size > 1000) {
    fs.copyFileSync(bundledPngPath, pngPath);
    console.log('✓ Restored Batching Plant icon-512.png to build/icon.png.');
    pngExists = true;
  } else {
    console.log('No custom icon.png found. Attempting to download fallback icon...');
    try {
      await downloadFile(FALLBACK_PNG_URL, pngPath);
      console.log('✓ Downloaded industrial template icon!');
      pngExists = true;
    } catch (err) {
      console.log(`Fallback download failed (${err.message}). Using synthetic launcher icon...`);
      try {
        fs.writeFileSync(pngPath, Buffer.from(BASE64_FALLBACK_PNG, 'base64'));
        pngExists = true;
      } catch (writeErr) {
        console.error('Failed to write fallback icon:', writeErr.message);
      }
    }
  }

  // 2. Preserve existing multi-resolution build/icon.ico (16..256px) or restore from public/app-icon.ico
  if (fs.existsSync(icoPath) && fs.statSync(icoPath).size > 1000) {
    console.log('✓ Found existing multi-resolution Batching Plant build/icon.ico. Preserving crisp Windows Control Panel & Desktop icon...');
  } else if (fs.existsSync(bundledIcoPath) && fs.statSync(bundledIcoPath).size > 1000) {
    fs.copyFileSync(bundledIcoPath, icoPath);
    console.log('✓ Restored multi-resolution Batching Plant build/icon.ico from public/app-icon.ico.');
  } else if (pngExists) {
    compilePngToIco(pngPath, icoPath);
  } else {
    console.error('⚠ Error: Could not prepare PNG file. Cannot generate .ico file.');
  }

  // 3. Ensure PWA launcher icons exist inside /public without overwriting properly sized icons
  try {
    const publicDir = path.join(process.cwd(), 'public');
    if (!fs.existsSync(publicDir)) {
      fs.mkdirSync(publicDir, { recursive: true });
    }

    const icon192Path = path.join(publicDir, 'icon-192.png');
    const icon512Path = path.join(publicDir, 'icon-512.png');
    const finalPngBuffer = pngExists ? fs.readFileSync(pngPath) : Buffer.from(BASE64_FALLBACK_PNG, 'base64');

    if (!fs.existsSync(icon192Path) || fs.statSync(icon192Path).size < 1000) {
      fs.writeFileSync(icon192Path, finalPngBuffer);
    }
    if (!fs.existsSync(icon512Path) || fs.statSync(icon512Path).size < 1000) {
      fs.writeFileSync(icon512Path, finalPngBuffer);
    }
    console.log('✓ PWA launcher icons in /public/ verified!');
  } catch (err) {
    console.error('⚠ Failed to verify PWA PNG files:', err.message);
  }

  console.log('✓ HMI Launcher & Installer asset preparations complete!');
}

start();
