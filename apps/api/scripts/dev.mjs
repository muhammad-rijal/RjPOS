// ANM-25: mode dev API yang tetap memvalidasi DTO.
// `tsx` (esbuild) tidak memancarkan metadata dekorator, sehingga ValidationPipe melewatkan semua DTO
// bila API dijalankan langsung dari source. Script ini mengompilasi dengan `tsc` (memancarkan metadata),
// lalu menjalankan hasil kompilasi (dist) dengan `tsx watch` agar tetap hot-reload.
import { spawn, spawnSync } from 'node:child_process';
import { readdirSync, readFileSync, rmSync, statSync } from 'node:fs';
import { createRequire } from 'node:module';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const apiDir = resolve(dirname(fileURLToPath(import.meta.url)), '..');
// Resolusi dari folder apps/api (paket bisa terpasang di apps/api/node_modules atau root).
// Lewat package.json + field "bin" karena subpath bin tidak selalu diekspor (mis. TypeScript 7).
const requireFromApi = createRequire(resolve(apiDir, 'package.json'));
const resolveBin = (pkg, name) => {
  const pkgJson = requireFromApi.resolve(`${pkg}/package.json`);
  const { bin } = JSON.parse(readFileSync(pkgJson, 'utf8'));
  return resolve(dirname(pkgJson), typeof bin === 'string' ? bin : bin[name]);
};
const tscCli = resolveBin('typescript', 'tsc');
const tsxCli = resolveBin('tsx', 'tsx');
const opts = { cwd: apiDir, stdio: 'inherit' };
const node = process.execPath;

rmSync(resolve(apiDir, 'dist'), { recursive: true, force: true });

console.log('[dev] Kompilasi awal API dengan tsc...');
const buildArgs = [tscCli, '-p', 'tsconfig.json', '--incremental', '--tsBuildInfoFile', 'dist/.tsbuildinfo'];
const first = spawnSync(node, buildArgs, opts);
if (first.status !== 0) {
  if (first.error) console.error('[dev]', first.error);
  console.error('[dev] Kompilasi awal gagal. Perbaiki error TypeScript di atas lalu jalankan ulang.');
  process.exit(first.status ?? 1);
}

const server = spawn(node, [tsxCli, 'watch', '--clear-screen=false', 'dist/main.js'], opts);

// Mode polling (default): perubahan file dari host Windows/macOS lewat bind mount Docker tidak memicu
// event file di dalam container, dan `tsc --watch` native (TS 7) tidak mendukung polling. Jadi src/ dipindai
// berkala lalu dikompilasi ulang. Set API_DEV_POLLING=0 untuk memakai `tsc --watch` biasa (host Linux/lokal).
const usePolling = process.env.API_DEV_POLLING !== '0';
let watcher = null;
let pollTimer = null;

if (usePolling) {
  const srcDir = resolve(apiDir, 'src');
  const snapshot = () => {
    const map = new Map();
    const walk = (dir) => {
      for (const entry of readdirSync(dir, { withFileTypes: true })) {
        const full = resolve(dir, entry.name);
        if (entry.isDirectory()) walk(full);
        else if (entry.name.endsWith('.ts')) map.set(full, statSync(full).mtimeMs);
      }
    };
    walk(srcDir);
    return map;
  };
  const changed = (a, b) => a.size !== b.size || [...b].some(([file, mtime]) => a.get(file) !== mtime);

  let last = snapshot();
  let building = false;
  let pending = false;
  const build = () => {
    if (building) {
      pending = true;
      return;
    }
    building = true;
    console.log('[dev] Perubahan terdeteksi, kompilasi ulang...');
    const child = spawn(node, buildArgs, opts);
    child.on('exit', (code) => {
      building = false;
      console.log(code === 0 ? '[dev] Kompilasi selesai.' : '[dev] Kompilasi gagal, server tetap memakai build terakhir.');
      if (pending) {
        pending = false;
        build();
      }
    });
  };
  pollTimer = setInterval(() => {
    try {
      const next = snapshot();
      if (changed(last, next)) {
        last = next;
        build();
      }
    } catch (err) {
      console.error('[dev] Gagal memindai src:', err.message);
    }
  }, Number(process.env.API_DEV_POLL_MS || 1000));
  console.log('[dev] Memantau src/ dengan polling (API_DEV_POLLING=0 untuk menonaktifkan).');
} else {
  watcher = spawn(node, [tscCli, '-p', 'tsconfig.json', '--watch', '--preserveWatchOutput'], opts);
  watcher.on('exit', (code) => {
    console.error(`[dev] tsc --watch berhenti (kode ${code}).`);
    server.kill();
    process.exit(code ?? 1);
  });
}

const stop = () => {
  if (pollTimer) clearInterval(pollTimer);
  watcher?.kill();
  server.kill();
  process.exit(0);
};
process.on('SIGINT', stop);
process.on('SIGTERM', stop);
server.on('exit', (code) => {
  console.error(`[dev] server berhenti (kode ${code}).`);
  if (pollTimer) clearInterval(pollTimer);
  watcher?.kill();
  process.exit(code ?? 1);
});
