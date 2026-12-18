import {
  DimensionCode,
  DimensionScoreResult,
  PsychometricEvaluationDTO,
} from '@signalbench/contracts';
import { WBPI_40_ITEMS, WBPI_DIMENSIONS, WBPIItemDefinition } from './catalog';

export interface PsychometricResponseInput {
  item_code: string;
  dimension_code: DimensionCode;
  response_value: string;
  latency_ms?: number;
}

export const WBPI_DISCLAIMER =
  'This Workplace Behavioural Preferences Inventory (WBPI-40) reflects self-reported workplace preferences and tendencies, not clinical diagnoses, personality disorders, or definitive predictors of job performance.';

export const WBPI_LIMITATIONS = [
  'Self-reported preferences describe how a candidate tends to approach work situations, not technical skill or ability.',
  'High or low scores on bipolar dimensions represent distinct working styles rather than inherently "good" or "bad" outcomes.',
  'Results should be used strictly as one contextual input alongside structured interviews and technical evaluations.',
  'This inventory is non-clinical and must never be used for medical, psychological, or protected-class screening.',
];

const ALL_DIMENSIONS: DimensionCode[] = [
  'DOM',
  'EXT',
  'PAT',
  'FRM',
  'DEC',
  'ADP',
  'LED',
  'COL',
];

function normalizeItemScore(item: WBPIItemDefinition, rawValue: string): number | null {
  if (item.item_type === 'LIKERT_5') {
    const parsed = Number(rawValue);
    if (!Number.isInteger(parsed) || parsed < 1 || parsed > 5) {
      return null;
    }
    const effective = item.reverse_scored ? 6 - parsed : parsed;
    // Map 1..5 -> 0..100
    return ((effective - 1) / 4) * 100;
  }

  // FORCED_CHOICE ('A' | 'B')
  const normalized = rawValue.trim().toUpperCase();
  if (normalized !== 'A' && normalized !== 'B') {
    return null;
  }
  const highChoice = item.high_pole_choice ?? 'A';
  const isHighPole = normalized === highChoice;
  // Forced choice contributes 85 for high pole, 15 for low pole so balanced profiles stay nuanced
  return isHighPole ? 85 : 15;
}

function getBand(score: number): 'LOW' | 'BALANCED' | 'HIGH' {
  if (score <= 35) return 'LOW';
  if (score >= 65) return 'HIGH';
  return 'BALANCED';
}

function median(values: number[]): number {
  if (values.length === 0) return 0;
  const sorted = [...values].sort((a, b) => a - b);
  const mid = Math.floor(sorted.length / 2);
  return sorted.length % 2 === 0
    ? Math.round((sorted[mid - 1] + sorted[mid]) / 2)
    : Math.round(sorted[mid]);
}

export function scoreWBPI40(
  responses: PsychometricResponseInput[],
  computedAt: Date = new Date()
): PsychometricEvaluationDTO {
  const itemByCode = new Map<string, WBPIItemDefinition>(
    WBPI_40_ITEMS.map((item) => [item.item_code, item])
  );

  const responseByCode = new Map<string, PsychometricResponseInput>();
  for (const resp of responses) {
    if (itemByCode.has(resp.item_code)) {
      responseByCode.set(resp.item_code, resp);
    }
  }

  const dimensionValues = new Map<DimensionCode, number[]>();
  const forwardValues = new Map<DimensionCode, number[]>();
  const reverseValues = new Map<DimensionCode, number[]>();
  const latencies: number[] = [];

  for (const dim of ALL_DIMENSIONS) {
    dimensionValues.set(dim, []);
    forwardValues.set(dim, []);
    reverseValues.set(dim, []);
  }

  let answeredCount = 0;
  for (const [code, resp] of responseByCode.entries()) {
    const item = itemByCode.get(code);
    if (!item) continue;
    const score = normalizeItemScore(item, resp.response_value);
    if (score === null) continue;

    answeredCount += 1;
    dimensionValues.get(item.dimension_code)!.push(score);
    if (item.item_type === 'LIKERT_5') {
      if (item.reverse_scored) {
        reverseValues.get(item.dimension_code)!.push(score);
      } else {
        forwardValues.get(item.dimension_code)!.push(score);
      }
    }
    if (typeof resp.latency_ms === 'number' && resp.latency_ms >= 0) {
      latencies.push(resp.latency_ms);
    }
  }

  const dimensions = {} as Record<DimensionCode, DimensionScoreResult>;
  const consistencyDiffs: number[] = [];

  for (const dim of ALL_DIMENSIONS) {
    const meta = WBPI_DIMENSIONS[dim];
    const scores = dimensionValues.get(dim)!;
    const isAnswered = scores.length > 0;
    const avg = isAnswered
      ? Math.round(scores.reduce((sum, v) => sum + v, 0) / scores.length)
      : 0;
    const band: DimensionScoreResult['band'] = isAnswered ? getBand(avg) : 'NOT_ANSWERED';

    const pole_description = !isAnswered
      ? 'No items answered for this dimension.'
      : band === 'LOW'
        ? meta.low_pole
        : band === 'HIGH'
          ? meta.high_pole
          : meta.balanced_pole;

    dimensions[dim] = {
      dimension: dim,
      label: meta.label,
      score: avg,
      band,
      pole_description,
    };

    const fwd = forwardValues.get(dim)!;
    const rev = reverseValues.get(dim)!;
    if (fwd.length > 0 && rev.length > 0) {
      const fwdAvg = fwd.reduce((s, v) => s + v, 0) / fwd.length;
      const revAvg = rev.reduce((s, v) => s + v, 0) / rev.length;
      consistencyDiffs.push(Math.abs(fwdAvg - revAvg));
    }
  }

  const avgDiscrepancy =
    consistencyDiffs.length > 0
      ? consistencyDiffs.reduce((s, v) => s + v, 0) / consistencyDiffs.length
      : 0;
  const consistencyIndex =
    answeredCount === 0
      ? 0
      : Math.max(0, Math.min(100, Math.round(100 - avgDiscrepancy)));
  const medianLatencyMs = median(latencies);

  let consistencyFlag: PsychometricEvaluationDTO['consistency_flag'] =
    answeredCount === 0 ? 'INSUFFICIENT_DATA' : 'CONSISTENT';
  if (answeredCount > 0 && latencies.length >= 10 && medianLatencyMs > 0 && medianLatencyMs < 800) {
    consistencyFlag = 'RAPID_RESPONSE_DETECTED';
  } else if (answeredCount > 0 && consistencyIndex < 60) {
    consistencyFlag = 'MODERATE_VARIANCE';
  }

  const behaviouralSummary: string[] = [];
  if (answeredCount === 0) {
    behaviouralSummary.push(
      `Psychometric inventory was not answered (0/${WBPI_40_ITEMS.length} items completed). Dimension scores remain 0 and no behavioural profile can be derived.`
    );
  } else {
    for (const dim of ALL_DIMENSIONS) {
      const res = dimensions[dim];
      if (res.band !== 'BALANCED' && res.band !== 'NOT_ANSWERED') {
        behaviouralSummary.push(`${res.label} (${res.band}): ${res.pole_description}.`);
      }
    }
    if (behaviouralSummary.length === 0) {
      behaviouralSummary.push(
        'Demonstrates a balanced, context-adaptive profile across all eight workplace preference dimensions.'
      );
    }
  }

  return {
    disclaimer_version: 'WBPI-v1',
    disclaimer: WBPI_DISCLAIMER,
    limitations: WBPI_LIMITATIONS,
    items_answered: answeredCount,
    items_total: WBPI_40_ITEMS.length,
    consistency_index: consistencyIndex,
    consistency_flag: consistencyFlag,
    median_latency_ms: medianLatencyMs,
    dimensions,
    behavioural_summary: behaviouralSummary,
    computed_at: computedAt.toISOString(),
  };
}
