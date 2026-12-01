import { app } from './app';
import type { Env } from './env';
import { refreshProducers } from './producers';

export default {
  fetch: app.fetch,
  /** Every 15 minutes: refresh the public producer VHP cache (free-plan cron). */
  async scheduled(_event: ScheduledController, env: Env, ctx: ExecutionContext): Promise<void> {
    ctx.waitUntil(refreshProducers(env, Date.now()).then(() => undefined));
  },
} satisfies ExportedHandler<Env>;
