import { AsyncLocalStorage } from 'node:async_hooks';
import mongoose, { Schema } from 'mongoose';

const tenantStorage = new AsyncLocalStorage<{ organisationId: string }>();

export const TenantContext = {
  run<T>(organisationId: string, fn: () => T): T {
    return tenantStorage.run({ organisationId }, fn);
  },
  getOrgId(): string | undefined {
    return tenantStorage.getStore()?.organisationId;
  },
  requireOrgId(): string {
    const orgId = tenantStorage.getStore()?.organisationId;
    if (!orgId) {
      const err = new Error('TENANT_CONTEXT_MISSING: Query executed without an active tenant scope');
      err.name = 'TenantContextMissingError';
      throw err;
    }
    return orgId;
  },
};

const QUERY_HOOKS = [
  'find',
  'findOne',
  'countDocuments',
  'updateOne',
  'updateMany',
  'deleteOne',
  'deleteMany',
  'findOneAndUpdate',
] as const;

export function tenantIsolationPlugin(schema: Schema): void {
  schema.add({
    organisation_id: {
      type: String,
      required: true,
      index: true,
      immutable: true,
    },
  });

  schema.pre('validate', function (next) {
    const doc = this as mongoose.Document & { organisation_id?: string };
    if (!doc.organisation_id) {
      const orgId = TenantContext.getOrgId();
      if (!orgId) {
        return next(
          new Error('TENANT_CONTEXT_MISSING: Document missing organisation_id outside TenantContext')
        );
      }
      doc.organisation_id = orgId;
    }
    next();
  });

  for (const hook of QUERY_HOOKS) {
    schema.pre(hook, function (next) {
      const query = this as mongoose.Query<unknown, unknown>;
      const opts = query.getOptions() as { bypassTenantScope?: boolean };
      if (opts?.bypassTenantScope) {
        return next();
      }
      try {
        const orgId = TenantContext.requireOrgId();
        query.where({ organisation_id: orgId });
        next();
      } catch (err) {
        next(err as Error);
      }
    });
  }

  schema.pre('aggregate', function (next) {
    const agg = this as mongoose.Aggregate<unknown[]> & {
      options?: { bypassTenantScope?: boolean };
    };
    if (agg.options?.bypassTenantScope) {
      return next();
    }
    try {
      const orgId = TenantContext.requireOrgId();
      agg.pipeline().unshift({ $match: { organisation_id: orgId } });
      next();
    } catch (err) {
      next(err as Error);
    }
  });
}
