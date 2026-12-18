import { loadConfig } from '../config/env';
import { connectDatabase, disconnectDatabase } from './connection';
import { seedDemoAssessmentData } from './seed';

async function main() {
  const config = loadConfig();
  await connectDatabase(config.mongodbUri);
  const seeded = await seedDemoAssessmentData();
  console.log('Seeded WelHire Test Labs Demo Data:', JSON.stringify(seeded, null, 2));
  await disconnectDatabase();
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
