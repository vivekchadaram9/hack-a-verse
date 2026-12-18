// WelHire Test Suites MongoDB + Atlas Schema & Index Initialization Script
// Run with: mongosh "<ATLAS_CONNECTION_STRING>/welhire" docs/mongo-schema.js

const tenantRequired = {
  organisation_id: { bsonType: 'string', description: 'UUID of owning organisation' }
};

// ============================================================================
// 1. COLLECTIONS WITH $jsonSchema VALIDATION
// ============================================================================
db.createCollection('organisations', {
  validator: {
    $jsonSchema: {
      bsonType: 'object',
      required: ['_id', 'name', 'slug', 'plan_tier', 'data_retention_days', 'status'],
      properties: {
        _id: { bsonType: 'string' },
        name: { bsonType: 'string', minLength: 2, maxLength: 150 },
        slug: { bsonType: 'string', minLength: 2, maxLength: 80 },
        plan_tier: { enum: ['FREE', 'STARTER', 'ENTERPRISE'] },
        data_retention_days: { bsonType: 'int', minimum: 30, maximum: 1825 },
        status: { enum: ['ACTIVE', 'SUSPENDED', 'ARCHIVED'] }
      }
    }
  }
});

db.createCollection('users', {
  validator: {
    $jsonSchema: {
      bsonType: 'object',
      required: ['_id', 'role_id', 'email_lower', 'full_name', 'password_hash', 'status'],
      properties: {
        _id: { bsonType: 'string' },
        organisation_id: { bsonType: ['string', 'null'] },
        role_id: { bsonType: 'string' },
        email_lower: { bsonType: 'string' },
        full_name: { bsonType: 'string' },
        password_hash: { bsonType: 'string' },
        status: { enum: ['INVITED', 'ACTIVE', 'DISABLED'] }
      }
    }
  }
});

db.createCollection('api_keys', {
  validator: {
    $jsonSchema: {
      bsonType: 'object',
      required: ['_id', 'organisation_id', 'created_by', 'name', 'key_prefix', 'key_hash', 'scopes', 'status'],
      properties: {
        ...tenantRequired,
        scopes: { bsonType: 'array', items: { bsonType: 'string' } },
        status: { enum: ['ACTIVE', 'REVOKED'] }
      }
    }
  }
});

db.createCollection('assessment_campaigns', {
  validator: {
    $jsonSchema: {
      bsonType: 'object',
      required: ['_id', 'organisation_id', 'title', 'target_seniority', 'status'],
      properties: {
        ...tenantRequired,
        title: { bsonType: 'string', minLength: 3, maxLength: 180 },
        target_seniority: { enum: ['INTERN', 'JUNIOR', 'MID', 'SENIOR', 'STAFF'] },
        status: { enum: ['DRAFT', 'SCHEDULED', 'ACTIVE', 'PAUSED', 'CLOSED', 'ARCHIVED'] },
        skill_tags_index: { bsonType: 'array', items: { bsonType: 'string' } }
      }
    }
  }
});

db.createCollection('job_descriptions', {
  validator: {
    $jsonSchema: {
      bsonType: 'object',
      required: ['_id', 'organisation_id', 'campaign_id', 'source_type', 'raw_text', 'skills', 'extraction_status'],
      properties: {
        ...tenantRequired,
        campaign_id: { bsonType: 'string' },
        source_type: { enum: ['MANUAL', 'PDF', 'DOCX', 'TXT'] },
        extraction_status: { enum: ['PENDING', 'PROCESSING', 'COMPLETED', 'FAILED'] },
        skills: {
          bsonType: 'array',
          items: {
            bsonType: 'object',
            required: ['skill_id', 'name', 'category', 'importance', 'source', 'is_selected'],
            properties: {
              skill_id: { bsonType: 'string' },
              name: { bsonType: 'string' },
              category: { enum: ['LANGUAGE', 'FRAMEWORK', 'DSA', 'SYSTEM_DESIGN', 'TOOLING', 'BEHAVIOURAL'] },
              importance: { enum: ['MUST_HAVE', 'NICE_TO_HAVE'] },
              source: { enum: ['AI_EXTRACTED', 'MANUAL'] },
              is_selected: { bsonType: 'bool' },
              sub_skills: { bsonType: 'array' }
            }
          }
        }
      }
    }
  }
});

db.createCollection('assessments', {
  validator: {
    $jsonSchema: {
      bsonType: 'object',
      required: ['_id', 'organisation_id', 'campaign_id', 'assessment_type', 'title', 'status', 'configuration'],
      properties: {
        ...tenantRequired,
        assessment_type: { enum: ['CODING', 'PSYCHOMETRIC', 'COMBINED'] },
        status: { enum: ['DRAFT', 'READY', 'LOCKED'] },
        configuration: {
          bsonType: 'object',
          required: ['difficulty', 'coding_duration_minutes', 'allowed_languages'],
          properties: {
            difficulty: { enum: ['EASY', 'MEDIUM', 'HARD', 'MIXED'] },
            coding_duration_minutes: { bsonType: 'int', minimum: 0, maximum: 240 },
            psychometric_soft_minutes: { bsonType: 'int', minimum: 0, maximum: 90 },
            allowed_languages: { bsonType: 'array', items: { bsonType: 'string' } }
          }
        }
      }
    }
  }
});

db.createCollection('questions', {
  validator: {
    $jsonSchema: {
      bsonType: 'object',
      required: ['_id', 'organisation_id', 'assessment_id', 'category', 'question_type', 'title', 'prompt_markdown', 'status'],
      properties: {
        ...tenantRequired,
        category: { enum: ['CODING', 'PSYCHOMETRIC'] },
        question_type: { enum: ['ALGORITHM', 'DEBUGGING', 'LIKERT_5', 'FORCED_CHOICE'] },
        status: { enum: ['DRAFT', 'APPROVED', 'ARCHIVED'] },
        variants: { bsonType: 'array' },
        test_cases: { bsonType: 'array' }
      }
    }
  }
});

db.createCollection('candidates');
db.createCollection('campaign_candidates');
db.createCollection('assessment_sessions');
db.createCollection('coding_submissions');
db.createCollection('code_executions');
db.createCollection('psychometric_responses');
db.createCollection('psychometric_results');
db.createCollection('proctoring_events');
db.createCollection('assessment_reports');
db.createCollection('webhook_endpoints');
db.createCollection('webhook_events');
db.createCollection('webhook_deliveries');
db.createCollection('idempotency_keys');
db.createCollection('audit_logs');
db.createCollection('roles');
db.createCollection('permissions');
db.createCollection('role_permissions');

// ============================================================================
// 2. COMPOUND, UNIQUE & TTL INDEXES
// ============================================================================
db.organisations.createIndex({ slug: 1 }, { unique: true });
db.roles.createIndex({ organisation_id: 1, code: 1 }, { unique: true });
db.permissions.createIndex({ code: 1 }, { unique: true });
db.role_permissions.createIndex({ role_id: 1, permission_id: 1 }, { unique: true });

db.users.createIndex({ organisation_id: 1, email_lower: 1 }, { unique: true });
db.users.createIndex({ organisation_id: 1, status: 1 });

db.api_keys.createIndex({ key_hash: 1 }, { unique: true });
db.api_keys.createIndex({ organisation_id: 1, status: 1 });

db.assessment_campaigns.createIndex({ organisation_id: 1, status: 1, created_at: -1 });
db.assessment_campaigns.createIndex({ organisation_id: 1, skill_tags_index: 1 });
db.job_descriptions.createIndex({ organisation_id: 1, campaign_id: 1 }, { unique: true });
db.assessments.createIndex({ organisation_id: 1, campaign_id: 1 }, { unique: true });
db.questions.createIndex({ organisation_id: 1, assessment_id: 1, display_order: 1 });

db.candidates.createIndex({ organisation_id: 1, email_lower: 1 }, { unique: true });
db.candidates.createIndex({ organisation_id: 1, external_candidate_id: 1 });

db.campaign_candidates.createIndex({ invite_token_hash: 1 }, { unique: true });
db.campaign_candidates.createIndex({ organisation_id: 1, campaign_id: 1, candidate_id: 1 }, { unique: true });
db.campaign_candidates.createIndex({ organisation_id: 1, status: 1 });

db.assessment_sessions.createIndex({ organisation_id: 1, campaign_candidate_id: 1 }, { unique: true });
db.assessment_sessions.createIndex({ organisation_id: 1, status: 1 });

db.coding_submissions.createIndex({ organisation_id: 1, session_id: 1, question_id: 1, is_final: 1 });
db.code_executions.createIndex({ organisation_id: 1, submission_id: 1 });

db.psychometric_responses.createIndex({ organisation_id: 1, session_id: 1, item_code: 1 }, { unique: true });
db.psychometric_results.createIndex({ organisation_id: 1, session_id: 1 }, { unique: true });
db.proctoring_events.createIndex({ organisation_id: 1, session_id: 1, occurred_at: 1 });

db.assessment_reports.createIndex({ organisation_id: 1, campaign_candidate_id: 1 }, { unique: true });
db.assessment_reports.createIndex({ organisation_id: 1, generated_at: -1 });

db.webhook_endpoints.createIndex({ organisation_id: 1, is_active: 1 });
db.webhook_events.createIndex({ organisation_id: 1, created_at: -1 });
db.webhook_deliveries.createIndex({ status: 1, next_retry_at: 1 });
db.webhook_deliveries.createIndex({ organisation_id: 1, webhook_event_id: 1 });

db.idempotency_keys.createIndex({ organisation_id: 1, idempotency_key: 1 }, { unique: true });
db.idempotency_keys.createIndex({ expires_at: 1 }, { expireAfterSeconds: 0 }); // TTL auto-cleanup

db.audit_logs.createIndex({ organisation_id: 1, created_at: -1 });

// ============================================================================
// 3. MONGODB ATLAS SEARCH INDEX DEFINITION (Apply via Atlas UI / Atlas CLI)
// ============================================================================
/*
Collection: candidates | Index Name: candidates_search
{
  "mappings": {
    "dynamic": false,
    "fields": {
      "organisation_id": { "type": "token" },
      "full_name_lower": [
        { "type": "string" },
        { "type": "autocomplete", "minGrams": 2, "maxGrams": 15 }
      ],
      "email_lower": [
        { "type": "string" },
        { "type": "autocomplete", "minGrams": 2, "maxGrams": 15 }
      ],
      "external_candidate_id": { "type": "token" }
    }
  }
}
*/
