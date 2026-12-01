// Creates .dev.vars for local play, with a fresh random SESSION_SECRET.
// The secret stays on this computer: it is never printed, and .dev.vars is gitignored.
import { randomBytes } from 'node:crypto';
import { existsSync, readFileSync, writeFileSync } from 'node:fs';

if (existsSync('.dev.vars')) {
  console.log('.dev.vars already exists. Leaving it as it is.');
  process.exit(0);
}
const template = readFileSync('.dev.vars.example', 'utf8');
const secret = randomBytes(32).toString('hex');
writeFileSync('.dev.vars', template.replace(/^SESSION_SECRET=.*$/m, `SESSION_SECRET=${secret}`));
console.log('Created .dev.vars with a new random SESSION_SECRET (not shown). It stays on this computer.');
