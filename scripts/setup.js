#!/usr/bin/env node
// Downloads the official yt-dlp binary for this platform into ./bin and checks ffmpeg.
// Usage: npm run setup   (safe to run again; it skips what is already there)
'use strict';
const fs = require('fs');
const path = require('path');
const https = require('https');
const { spawnSync } = require('child_process');

const BIN = path.join(__dirname, '..', 'bin');
const RELEASE = 'https://github.com/yt-dlp/yt-dlp/releases/latest/download/';

function assetName() {
  if (process.platform === 'win32') return { asset: 'yt-dlp.exe', file: 'yt-dlp.exe' };
  if (process.platform === 'darwin') return { asset: 'yt-dlp_macos', file: 'yt-dlp' };
  if (process.platform === 'linux') return { asset: process.arch === 'arm64' ? 'yt-dlp_linux_aarch64' : 'yt-dlp_linux', file: 'yt-dlp' };
  return null;
}

function download(url, dest, redirects = 5) {
  return new Promise((resolve, reject) => {
    https.get(url, { headers: { 'User-Agent': 'office-radio-setup' } }, res => {
      if (res.statusCode >= 300 && res.statusCode < 400 && res.headers.location && redirects > 0) {
        res.resume();
        return resolve(download(new URL(res.headers.location, url).toString(), dest, redirects - 1));
      }
      if (res.statusCode !== 200) { res.resume(); return reject(new Error(`HTTP ${res.statusCode} for ${url}`)); }
      const tmp = dest + '.part';
      const out = fs.createWriteStream(tmp);
      res.pipe(out);
      out.on('finish', () => out.close(() => { fs.renameSync(tmp, dest); resolve(); }));
      out.on('error', reject);
    }).on('error', reject);
  });
}

const works = (cmd, args) => {
  const r = spawnSync(cmd, args, { encoding: 'utf8', windowsHide: true });
  return r.status === 0 ? (r.stdout || '').split('\n')[0].trim() : null;
};

(async () => {
  fs.mkdirSync(BIN, { recursive: true });

  // yt-dlp
  const a = assetName();
  const local = a && path.join(BIN, a.file);
  let ytdlp = local && fs.existsSync(local) ? works(local, ['--version']) : null;
  if (!ytdlp) ytdlp = works('yt-dlp', ['--version']) && 'system';
  if (ytdlp) {
    console.log(`✓ yt-dlp ${ytdlp === 'system' ? '(installed on the system)' : ytdlp}`);
  } else if (!a) {
    console.error('✗ yt-dlp: unsupported platform, install it yourself: https://github.com/yt-dlp/yt-dlp');
    process.exitCode = 1;
  } else {
    console.log(`… downloading yt-dlp (${a.asset}) from the official GitHub release`);
    await download(RELEASE + a.asset, local);
    if (process.platform !== 'win32') fs.chmodSync(local, 0o755);
    console.log(`✓ yt-dlp ${works(local, ['--version']) || '(downloaded)'}`);
  }

  // ffmpeg
  const exe = process.platform === 'win32' ? 'ffmpeg.exe' : 'ffmpeg';
  const ff = works(path.join(BIN, exe), ['-version']) || works('ffmpeg', ['-version']);
  if (ff) console.log('✓ ' + ff.split(' Copyright')[0]);
  else {
    console.error('✗ ffmpeg not found. Install it, or put the ffmpeg binary into ./bin:');
    console.error('    Windows:  winget install Gyan.FFmpeg');
    console.error('    macOS:    brew install ffmpeg');
    console.error('    Linux:    sudo apt install ffmpeg   (or your distro\'s package manager)');
    process.exitCode = 1;
  }

  // Node
  const major = Number(process.versions.node.split('.')[0]);
  if (major < 20) { console.error(`✗ Node ${process.versions.node}: version 20 or newer is required`); process.exitCode = 1; }
  else console.log(`✓ node ${process.versions.node}`);
})().catch(e => { console.error('✗ ' + e.message); process.exitCode = 1; });
