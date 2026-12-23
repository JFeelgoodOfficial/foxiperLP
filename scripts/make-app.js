// Builds "Lesson Planner.app" and puts it in ~/Applications. Run on her Mac: npm run make-app
// Other uses: node scripts/make-app.js --platform darwin --arch arm64 --no-install
const { execFileSync } = require('child_process');
const fs = require('fs');
const os = require('os');
const path = require('path');
const root = path.join(__dirname, '..'), arg = k => { const i = process.argv.indexOf('--' + k); return i > 0 ? process.argv[i + 1] : null; };
const platform = arg('platform') || process.platform, arch = arg('arch') || process.arch, install = platform === 'darwin' && process.platform === 'darwin' && !process.argv.includes('--no-install');

(async () => {
  const { packager } = await import('@electron/packager');
  const [out] = await packager({
    dir: root, out: arg('out') || path.join(root, 'dist'), overwrite: true, platform, arch, name: 'Lesson Planner', appBundleId: 'com.foxiper.lessonplanner', appCategoryType: 'public.app-category.education', icon: path.join(root, 'assets/icon.icns'), asar: false, prune: true,
    // Left out of the app: tests, papers, and the language data size we don't use.
    ignore: [/^\/(?:test|mockup|foxiper|dist|scripts|\.git|\.github)(?:\/|$)/, /^\/(?:PLAN|AGENTS|README)\.md$/, /^\/samples\/make_sample\.py$/, /@tesseract\.js-data\/eng\/4\.0\.0(?:\/|$)/, /pdfjs-dist\/(?:web|types|image_decoders)(?:\/|$)/, /\.map$/],
  });
  if (platform !== 'darwin') return console.log('Built', out);
  const app = path.join(out, 'Lesson Planner.app');
  if (process.platform !== 'darwin') return console.log('Built', app, '(not signed; that step needs a Mac)');
  // An ad-hoc signature: enough for an app that runs on the Mac it was built on. Apple silicon refuses unsigned code.
  execFileSync('codesign', ['--force', '--deep', '--sign', '-', app], { stdio: 'inherit' });
  if (!install) return console.log('Built', app);
  const dest = path.join(os.homedir(), 'Applications', 'Lesson Planner.app');
  try { execFileSync('pgrep', ['-f', dest + '/Contents/MacOS/'], { stdio: 'ignore' }); console.error('Lesson Planner is open. Quit it, then run this again.'); process.exitCode = 1; return; } catch {}
  fs.mkdirSync(path.dirname(dest), { recursive: true });
  fs.rmSync(dest, { recursive: true, force: true });
  execFileSync('ditto', [app, dest]);
  console.log(`Installed. Open it from ${dest}, or press the button in Foxiper.`);
})().catch(e => { console.error(e.message); process.exit(1); });
