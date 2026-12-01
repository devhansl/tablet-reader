// Writes public/icon.svg (source of all generated app icons) from the logo module.
// Run with: node scripts/build-icon.ts
import { writeFileSync } from 'node:fs';
import { iconSvg } from '../src/brand/wordmark.ts';

writeFileSync(new URL('../public/icon.svg', import.meta.url), iconSvg());
console.log('public/icon.svg written');
