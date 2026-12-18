import { describe, expect, it } from 'vitest';
import {
  getPublicPsychometricItems,
  scoreWBPI40,
  WBPI_40_ITEMS,
  WBPI_DISCLAIMER,
} from '../src/index';

describe('WBPI-40 Psychometric Engine', () => {
  it('contains exactly 40 original items (5 per 8 dimensions) with unique codes', () => {
    expect(WBPI_40_ITEMS).toHaveLength(40);
    const codes = new Set(WBPI_40_ITEMS.map((i) => i.item_code));
    expect(codes.size).toBe(40);

    const counts: Record<string, number> = {};
    for (const item of WBPI_40_ITEMS) {
      counts[item.dimension_code] = (counts[item.dimension_code] ?? 0) + 1;
    }
    expect(Object.keys(counts)).toHaveLength(8);
    for (const count of Object.values(counts)) {
      expect(count).toBe(5);
    }
  });

  it('strips internal scoring keys from public candidate items', () => {
    const publicItems = getPublicPsychometricItems();
    expect(publicItems).toHaveLength(40);
    for (const item of publicItems as Array<Record<string, unknown>>) {
      expect(item.reverse_scored).toBeUndefined();
      expect(item.high_pole_choice).toBeUndefined();
    }
  });

  it('scores forward and reverse-scored items accurately and includes non-diagnostic disclaimer', () => {
    const responses = WBPI_40_ITEMS.map((item) => {
      if (item.dimension_code === 'DOM') {
        if (item.item_type === 'FORCED_CHOICE') {
          return {
            item_code: item.item_code,
            dimension_code: item.dimension_code,
            response_value: 'A',
            latency_ms: 2500,
          };
        }
        return {
          item_code: item.item_code,
          dimension_code: item.dimension_code,
          response_value: item.reverse_scored ? '1' : '5',
          latency_ms: 2500,
        };
      }
      return {
        item_code: item.item_code,
        dimension_code: item.dimension_code,
        response_value: item.item_type === 'FORCED_CHOICE' ? 'B' : '3',
        latency_ms: 2200,
      };
    });

    const result = scoreWBPI40(responses);
    expect(result.disclaimer_version).toBe('WBPI-v1');
    expect(result.disclaimer).toBe(WBPI_DISCLAIMER);
    expect(result.limitations.length).toBeGreaterThanOrEqual(3);
    expect(result.items_answered).toBe(40);
    expect(result.dimensions.DOM.score).toBeGreaterThanOrEqual(90);
    expect(result.dimensions.DOM.band).toBe('HIGH');
    expect(result.consistency_index).toBe(100);
    expect(result.consistency_flag).toBe('CONSISTENT');
  });

  it('flags rapid responses when median latency is below 800ms', () => {
    const responses = WBPI_40_ITEMS.slice(0, 15).map((item) => ({
      item_code: item.item_code,
      dimension_code: item.dimension_code,
      response_value: item.item_type === 'FORCED_CHOICE' ? 'A' : '4',
      latency_ms: 250,
    }));

    const result = scoreWBPI40(responses);
    expect(result.consistency_flag).toBe('RAPID_RESPONSE_DETECTED');
  });

  it('scores 0 and NOT_ANSWERED for dimensions when candidate answers 0 items', () => {
    const result = scoreWBPI40([]);
    expect(result.items_answered).toBe(0);
    expect(result.consistency_index).toBe(0);
    expect(result.consistency_flag).toBe('INSUFFICIENT_DATA');
    for (const dim of Object.values(result.dimensions)) {
      expect(dim.score).toBe(0);
      expect(dim.band).toBe('NOT_ANSWERED');
    }
  });
});
