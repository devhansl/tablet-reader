// Publishes dist/ to the gh-pages branch of origin (GitHub Pages).
// The branch only ever holds the latest build (single commit, force-pushed).
// Commit author is taken from this repository's git config.
import { execFileSync } from 'node:child_process';
import { existsSync, rmSync } from 'node:fs';
import { join } from 'node:path';

const root = process.cwd();
const dist = join(root, 'dist');
const git = (args, cwd = root) => execFileSync('git', args, { cwd, encoding: 'utf8' }).trim();

if (!existsSync(join(dist, 'index.html')) || !existsSync(join(dist, '404.html'))) {
  console.error('dist/ is missing or was not built for GitHub Pages – run "npm run build:pages" first.');
  process.exit(1);
}

const remote = git(['remote', 'get-url', 'origin']);
const name = git(['config', 'user.name']);
const email = git(['config', 'user.email']);
const source = git(['rev-parse', '--short', 'HEAD']);

rmSync(join(dist, '.git'), { recursive: true, force: true });
try {
  git(['init', '-q', '-b', 'gh-pages'], dist);
  // Publish files byte-for-byte, regardless of the global line-ending setting.
  git(['config', 'core.autocrlf', 'false'], dist);
  git(['add', '-A'], dist);
  git(['-c', `user.name=${name}`, '-c', `user.email=${email}`, 'commit', '-q', '-m', `Deploy ${source}`], dist);
  git(['push', '-f', remote, 'gh-pages'], dist);
  console.log(`Deployed ${source} to gh-pages.`);
} finally {
  rmSync(join(dist, '.git'), { recursive: true, force: true });
}
