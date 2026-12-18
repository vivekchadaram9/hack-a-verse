import mongoose from 'mongoose';
import { logger } from '../shared/logger';

let memoryServer: { stop: () => Promise<boolean | void> } | null = null;

export async function connectDatabase(mongodbUri?: string): Promise<void> {
  if (mongoose.connection.readyState === 1) {
    return;
  }

  let uri = mongodbUri?.trim();
  if (!uri) {
    if (process.env.NODE_ENV === 'test') {
      logger.info('NODE_ENV=test without MONGODB_URI; starting test-only MongoMemoryServer');
      const { MongoMemoryServer } = await import('mongodb-memory-server');
      const ms = await MongoMemoryServer.create({
        instance: { dbName: 'welhire_test_labs_test', launchTimeout: 30000 },
      });
      memoryServer = ms;
      uri = ms.getUri('welhire_test_labs_test');
    } else {
      throw new Error(
        'MONGODB_URI is required. Configure your MongoDB cluster connection string in apps/api/.env.'
      );
    }
  }

  await mongoose.connect(uri);
  logger.info('Connected to MongoDB cluster');
}

export async function disconnectDatabase(): Promise<void> {
  if (mongoose.connection.readyState !== 0) {
    await mongoose.disconnect();
  }
  if (memoryServer) {
    await memoryServer.stop();
    memoryServer = null;
  }
}
