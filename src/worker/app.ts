import { goals } from './routes/goals';
import { army } from './routes/army';
import { Hono } from 'hono';
import { ApiError } from './common';
import type { AppEnv } from './env';
import { auth } from './routes/auth';
import { base } from './routes/base';
import { missions } from './routes/missions';
import { campaign } from './routes/campaign';
import { units } from './routes/units';
import { bases } from './routes/bases';
import { rivals } from './routes/rivals';
import { collection } from './routes/collection';
import { pulse } from './routes/pulse';
import { world } from './routes/world';
import { MissingSecretError, readSession } from './session';

export const app = new Hono<AppEnv>();

app.use('/api/*', async (c, next) => {
  c.set('now', Date.now());
  await next();
  c.header('cache-control', 'no-store');
});

app.get('/api/health', (c) => c.json({ ok: true, name: 'nodehold', time: new Date(c.var.now).toISOString() }));

app.route('/api/auth', auth);

// Everything below needs a session.
app.use('/api/*', async (c, next) => {
  const pid = await readSession(c);
  if (!pid) throw new ApiError(401, 'signed_out', 'Tap Play free to start.');
  c.set('playerId', pid);
  await next();
});

app.route('/api', base);
app.route('/api', world);
app.route('/api', pulse);
app.route('/api', missions);
app.route('/api', campaign);
app.route('/api', units);
app.route('/api', bases);
app.route('/api', rivals);
app.route('/api', collection);
app.route('/api', army);
app.route('/api', goals);

app.notFound((c) => c.json({ error: 'not_found', message: 'Not found.' }, 404));

app.onError((err, c) => {
  if (err instanceof ApiError) {
    return c.json({ error: err.code, message: err.message, ...err.extra }, err.status);
  }
  if (err instanceof MissingSecretError) {
    return c.json({ error: 'setup', message: err.message }, 500);
  }
  console.error(err);
  return c.json({ error: 'server', message: 'Something went wrong on our side. Please try again.' }, 500);
});
