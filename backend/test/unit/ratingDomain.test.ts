import { describe, expect, it } from 'vitest';
import { calculateOverallScore } from '../../src/domain/ratings';

describe('calculateOverallScore', () => {
  it('averages the three dimensions', () => {
    expect(calculateOverallScore({ creativity: 5, visual: 4, experience: 3 })).toBe(4);
  });

  it('rounds the average to two decimal places', () => {
    expect(calculateOverallScore({ creativity: 5, visual: 5, experience: 4 })).toBe(4.67);
  });
});
