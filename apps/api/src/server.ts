import { loadConfig } from './config/env';
import { connectDatabase, disconnectDatabase } from './db/connection';
import { OrganisationModel } from './db/models';
import { ensurePredefinedSkillsSeeded } from './db/predefinedSkills';
import { buildApp } from './app';
import { logger } from './shared/logger';

async function start() {
  const config = loadConfig();
  await connectDatabase(config.mongodbUri);

  const skillCount = await ensurePredefinedSkillsSeeded();
  logger.info({ predefinedSkills: skillCount }, 'Predefined skills catalog ready (transactional collections kept clean)');

  const { app, notifications } = await buildApp({ config });
  const orgWithSmtp = await OrganisationModel.findOne({ smtp_settings: { $ne: null } })
    .sort({ updated_at: -1 })
    .lean();
  if (orgWithSmtp?.smtp_settings) {
    void notifications.configureSmtp(orgWithSmtp.smtp_settings as any).catch((err) => {
      logger.warn({ err: (err as Error).message }, 'Saved organisation SMTP settings failed verification');
    });
  } else {
    void notifications.verifyStartup?.();
  }

  const shutdown = async () => {
    await app.close();
    await disconnectDatabase();
    process.exit(0);
  };

  process.on('SIGINT', shutdown);
  process.on('SIGTERM', shutdown);

  await app.listen({ port: config.port, host: config.host });
  logger.info(`WelHire Test Labs API listening on http://${config.host}:${config.port}`);
}

start().catch((err) => {
  logger.error({ err: (err as Error).message }, 'Failed to start WelHire Test Labs API');
  process.exit(1);
});
