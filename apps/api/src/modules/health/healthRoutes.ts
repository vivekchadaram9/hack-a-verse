import { FastifyInstance } from 'fastify';
import mongoose from 'mongoose';
import { ICodeRunner } from '../execution/sandboxRunner';

export async function registerHealthRoutes(
  app: FastifyInstance,
  codeRunner: ICodeRunner
): Promise<void> {
  app.get('/api/v1/health/live', async (request, reply) => {
    return reply.send({
      success: true,
      data: {
        status: 'ok',
        server_time: new Date().toISOString(),
      },
      meta: { request_id: request.id },
    });
  });

  app.get('/api/v1/health/ready', async (request, reply) => {
    const dbReady = mongoose.connection.readyState === 1;
    return reply.status(dbReady ? 200 : 503).send({
      success: dbReady,
      data: {
        database: dbReady ? 'connected' : 'disconnected',
        sandbox_mode: codeRunner.mode,
        server_time: new Date().toISOString(),
      },
      meta: { request_id: request.id },
    });
  });

  // 1-byte latency probe for candidate network readiness
  app.get('/api/v1/health/probe', async (request, reply) => {
    const query = request.query as { size?: string };
    const size = Math.min(64, Math.max(1, Number(query?.size ?? 1) || 1));
    reply.header('X-Server-Time', new Date().toISOString());
    reply.header('Cache-Control', 'no-store');
    reply.header('Content-Type', 'application/octet-stream');
    return reply.send(Buffer.alloc(size, 0x31));
  });

  // Lightweight upload capability echo probe (used during network readiness check)
  app.post('/api/v1/health/probe', async (request, reply) => {
    reply.header('X-Server-Time', new Date().toISOString());
    reply.header('Cache-Control', 'no-store');
    return reply.send({
      success: true,
      data: {
        ok: true,
        server_time: new Date().toISOString(),
      },
      meta: { request_id: request.id },
    });
  });
}
