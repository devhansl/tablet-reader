// GitHub Pages has no SPA rewrites: unknown paths (e.g. a reader link opened
// directly) are answered with 404.html, so it must contain the app as well.
// .nojekyll stops Pages from hiding files that start with an underscore.
import { copyFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

const dist = join(process.cwd(), 'dist');
copyFileSync(join(dist, 'index.html'), join(dist, '404.html'));
writeFileSync(join(dist, '.nojekyll'), '');
console.log('GitHub Pages fallback written (404.html, .nojekyll)');
