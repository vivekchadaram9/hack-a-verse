import crypto from 'node:crypto';
import { WebhookEventType } from '@signalbench/contracts';
import {
  WebhookDeliveryModel,
  WebhookEndpointModel,
  WebhookEventModel,
} from '../../db/models';
import { TenantContext } from '../../db/tenantContext';
import { hmacSha256Hex } from '../../shared/crypto';
import { logger } from '../../shared/logger';

export function isAllowedWebhookUrl(rawUrl: string, allowLocal: boolean): boolean {
  try {
    const parsed = new URL(rawUrl);
    const host = parsed.hostname.toLowerCase();
    // Always block link-local / cloud metadata IPs
    if (host === '169.254.169.254' || host.startsWith('169.254.')) {
      return false;
    }
    if (!allowLocal) {
      if (parsed.protocol !== 'https:') return false;
      if (
        host === 'localhost' ||
        host === '127.0.0.1' ||
        host === '::1' ||
        host.startsWith('10.') ||
        host.startsWith('192.168.') ||
        /^172\.(1[6-9]|2\d|3[0-1])\./.test(host)
      ) {
        return false;
      }
    } else if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
      return false;
    }
    return true;
  } catch {
    return false;
  }
}

export async function emitWebhookEvent(
  eventType: WebhookEventType,
  aggregateId: string,
  payload: Record<string, unknown>,
  allowLocalWebhooks = true
): Promise<string> {
  const orgId = TenantContext.requireOrgId();
  const eventId = `evt_${crypto.randomUUID().replace(/-/g, '')}`;
  const eventVersion = '2026-12-01';

  const sanitizedEnvelope = {
    event_id: eventId,
    event_type: eventType,
    event_version: eventVersion,
    organisation_id: orgId,
    campaign_id: (payload.campaign_id as string) ?? null,
    candidate_reference:
      (payload.external_candidate_id as string) ??
      (payload.campaign_candidate_id as string) ??
      null,
    assessment_reference:
      (payload.assessment_id as string) ?? (payload.session_id as string) ?? aggregateId,
    occurred_at: new Date().toISOString(),
    data: payload,
  };

  await WebhookEventModel.create({
    _id: eventId,
    organisation_id: orgId,
    event_type: eventType,
    event_version: eventVersion,
    aggregate_id: aggregateId,
    payload: sanitizedEnvelope,
  });

  // Asynchronous delivery fan-out with exponential backoff retries
  setImmediate(() => {
    void TenantContext.run(orgId, async () => {
      try {
        const endpoints = await WebhookEndpointModel.find({
          is_active: true,
          subscribed_events: eventType,
        }).lean();

        for (const ep of endpoints) {
          if (!isAllowedWebhookUrl(ep.url, allowLocalWebhooks)) {
            continue;
          }
          await deliverWithRetry(
            eventId,
            eventType,
            ep._id,
            ep.url,
            ep.signing_secret,
            sanitizedEnvelope
          );
        }
      } catch (err) {
        logger.warn({ err: (err as Error).message, eventId }, 'Webhook fan-out error');
      }
    });
  });

  return eventId;
}

async function deliverWithRetry(
  eventId: string,
  eventType: WebhookEventType,
  endpointId: string,
  url: string,
  signingSecret: string,
  envelope: Record<string, unknown>,
  maxAttempts = 3
): Promise<void> {
  for (let attempt = 1; attempt <= maxAttempts; attempt += 1) {
    const result = await deliverSingleWebhook(
      eventId,
      eventType,
      endpointId,
      url,
      signingSecret,
      envelope,
      attempt,
      maxAttempts
    );
    if (result.delivered) {
      return;
    }
    if (attempt < maxAttempts) {
      const delayMs = 500 * Math.pow(3, attempt - 1);
      await new Promise((resolve) => setTimeout(resolve, delayMs));
    }
  }
}

export async function deliverSingleWebhook(
  eventId: string,
  eventType: WebhookEventType,
  endpointId: string,
  url: string,
  signingSecret: string,
  envelope: Record<string, unknown>,
  attemptNumber = 1,
  maxAttempts = 3
): Promise<{ delivered: boolean; deliveryId: string }> {
  const orgId = TenantContext.requireOrgId();
  const timestamp = Math.floor(Date.now() / 1000).toString();
  const rawBody = JSON.stringify(
    envelope.event_id
      ? envelope
      : {
          event_id: eventId,
          event_type: eventType,
          event_version: '2026-12-01',
          organisation_id: orgId,
          occurred_at: new Date().toISOString(),
          data: envelope,
        }
  );
  const sig = hmacSha256Hex(signingSecret, `${timestamp}.${rawBody}`);
  const started = performance.now();

  try {
    const res = await fetch(url, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'X-SignalBench-Event': eventType,
        'X-SignalBench-Event-Version': '2026-12-01',
        'X-SignalBench-Event-Id': eventId,
        'X-SignalBench-Timestamp': timestamp,
        'X-SignalBench-Signature': `t=${timestamp},v1=${sig}`,
      },
      body: rawBody,
      redirect: 'manual',
      signal: AbortSignal.timeout(5000),
    });

    const excerpt = (await res.text().catch(() => '')).slice(0, 500);
    const status = res.ok
      ? 'DELIVERED'
      : attemptNumber >= maxAttempts
        ? 'DEAD_LETTER'
        : 'RETRYING';

    const doc = await WebhookDeliveryModel.create({
      organisation_id: orgId,
      webhook_event_id: eventId,
      webhook_endpoint_id: endpointId,
      attempt_number: attemptNumber,
      max_attempts: maxAttempts,
      status,
      http_status: res.status,
      response_body_excerpt: excerpt,
      latency_ms: Math.round(performance.now() - started),
      next_retry_at:
        status === 'RETRYING'
          ? new Date(Date.now() + 500 * Math.pow(3, attemptNumber - 1))
          : null,
      delivered_at: res.ok ? new Date() : null,
    });

    if (res.ok) {
      await WebhookEndpointModel.updateOne({ _id: endpointId }, { $set: { failure_count: 0 } });
    } else {
      await WebhookEndpointModel.updateOne({ _id: endpointId }, { $inc: { failure_count: 1 } });
    }

    return { delivered: res.ok, deliveryId: doc._id };
  } catch (err) {
    const status = attemptNumber >= maxAttempts ? 'DEAD_LETTER' : 'RETRYING';
    const doc = await WebhookDeliveryModel.create({
      organisation_id: orgId,
      webhook_event_id: eventId,
      webhook_endpoint_id: endpointId,
      attempt_number: attemptNumber,
      max_attempts: maxAttempts,
      status,
      http_status: null,
      response_body_excerpt: (err as Error).message.slice(0, 500),
      latency_ms: Math.round(performance.now() - started),
      next_retry_at:
        status === 'RETRYING'
          ? new Date(Date.now() + 500 * Math.pow(3, attemptNumber - 1))
          : null,
      delivered_at: null,
    });
    await WebhookEndpointModel.updateOne({ _id: endpointId }, { $inc: { failure_count: 1 } });
    return { delivered: false, deliveryId: doc._id };
  }
}

export async function manualRetryWebhookDelivery(
  deliveryId: string,
  allowLocalWebhooks = true
): Promise<Record<string, unknown>> {
  const existing = await WebhookDeliveryModel.findById(deliveryId).lean();
  if (!existing) {
    throw new Error('Webhook delivery record not found');
  }
  const [event, endpoint] = await Promise.all([
    WebhookEventModel.findById(existing.webhook_event_id).lean(),
    WebhookEndpointModel.findById(existing.webhook_endpoint_id).lean(),
  ]);
  if (!event || !endpoint) {
    throw new Error('Webhook event or endpoint no longer exists');
  }
  if (!isAllowedWebhookUrl(endpoint.url, allowLocalWebhooks)) {
    throw new Error('Webhook endpoint URL failed SSRF policy');
  }

  const nextAttempt = (existing.attempt_number ?? 1) + 1;
  const res = await deliverSingleWebhook(
    event._id,
    event.event_type as WebhookEventType,
    endpoint._id,
    endpoint.url,
    endpoint.signing_secret,
    event.payload as Record<string, unknown>,
    nextAttempt,
    Math.max(nextAttempt, existing.max_attempts ?? 3)
  );
  await WebhookDeliveryModel.updateOne(
    { _id: deliveryId },
    { $inc: { manual_retry_count: 1 } }
  );
  const newDelivery = await WebhookDeliveryModel.findById(res.deliveryId).lean();
  return (newDelivery ?? {}) as Record<string, unknown>;
}
