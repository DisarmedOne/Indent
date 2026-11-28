// Fetches the C++ compiler Indent ships with (w64devkit, a portable GCC for Windows) into toolchain/gcc,
// keeping only what compiling a single C++ file needs. Run before `npm run dist`; CI runs it too.
// The download is unpacked with 7-Zip as an archive. The self-extracting .exe is never run.
const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');
const { execFileSync } = require('node:child_process');
const { path7za } = require('7zip-bin');

const VERSION = '2.11.0';
const URL = `https://github.com/skeeto/w64devkit/releases/download/v${VERSION}/w64devkit-x64-${VERSION}.7z.exe`;
// Pinned, so a changed download is refused instead of shipped.
const SHA256 = process.env.W64DEVKIT_SHA256 || '';

const root = path.join(__dirname, '..');
const out = path.join(root, 'toolchain', 'gcc');
const cache = path.join(root, 'toolchain', 'cache');

async function main() {
  if (fs.existsSync(path.join(out, 'bin', 'g++.exe'))) return console.log('toolchain/gcc is already there.');
  fs.mkdirSync(cache, { recursive: true });
  const archive = path.join(cache, path.basename(URL));
  if (!fs.existsSync(archive)) {
    console.log('Downloading', URL);
    const res = await fetch(URL);
    if (!res.ok) throw new Error(`Download failed: HTTP ${res.status}`);
    fs.writeFileSync(archive, Buffer.from(await res.arrayBuffer()));
  }
  const hash = crypto.createHash('sha256').update(fs.readFileSync(archive)).digest('hex');
  const expected = SHA256 || fs.readFileSync(path.join(__dirname, 'toolchain.sha256'), 'utf8').trim();
  if (hash !== expected) throw new Error(`w64devkit checksum mismatch: got ${hash}`);

  const tmp = path.join(cache, 'extract');
  fs.rmSync(tmp, { recursive: true, force: true });
  execFileSync(path7za, ['x', '-y', `-o${tmp}`, archive], { stdio: 'ignore' });
  const kit = path.join(tmp, 'w64devkit');

  // Only the C++ compiler, assembler, linker and the headers and libraries they read.
  const GCC = 'gcc/x86_64-w64-mingw32/[0-9.]+';
  const rules = [
    /^bin\/(g\+\+|as|ld)\.exe$/,
    new RegExp(`^libexec/${GCC}/(cc1plus|collect2)\\.exe$`),
    new RegExp(`^lib/${GCC}/(crtbegin\\.o|crtend\\.o|libgcc\\.a|libgcc_eh\\.a|libstdc\\+\\+\\.a|libsupc\\+\\+\\.a)$`),
    new RegExp(`^lib/${GCC}/(include|include-fixed)/`),
    /^lib\/(crt2\.o|dllcrt2\.o|lib(mingw32|mingwex|msvcrt|moldname|pthread|winpthread|advapi32|shell32|user32|kernel32)\.a)$/,
    /^include\/(?!.*\.idl$)/,
    /^(COPYING|LICENSE|README)/i,
  ];
  const keep = (rel) => rules.some((r) => r.test(rel));
  const walk = (dir, rel = '') => {
    for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
      const r = rel ? `${rel}/${e.name}` : e.name;
      const from = path.join(dir, e.name);
      if (e.isDirectory()) walk(from, r);
      else if (keep(r)) {
        fs.mkdirSync(path.dirname(path.join(out, r)), { recursive: true });
        fs.copyFileSync(from, path.join(out, r));
      }
    }
  };
  walk(kit);
  fs.rmSync(tmp, { recursive: true, force: true });
  console.log('toolchain/gcc ready.');
}

main().catch((e) => {
  console.error(e.message);
  process.exit(1);
});
