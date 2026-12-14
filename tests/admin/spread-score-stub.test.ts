import { describe, expect, it } from 'vitest';
import {
  calculateSpreadScore,
  calculateSpreadScoreFields,
  isHighSpread,
  buildSpreadScoreStubFields,
  calculateSpreadScoreWindows,
} from '../../src/admin/spread-score-stub.js';

describe('Spread Score calculation & fields', () => {
  const submittedAt = new Date('2026-06-01T12:00:00.000Z');

  describe('calculateSpreadScore', () => {
    it('returns exact vote count when 0 <= N < 100', () => {
      expect(calculateSpreadScore(0)).toBe(0);
      expect(calculateSpreadScore(1)).toBe(1);
      expect(calculateSpreadScore(50)).toBe(50);
      expect(calculateSpreadScore(99)).toBe(99);
      expect(calculateSpreadScore(0n)).toBe(0);
      expect(calculateSpreadScore(99n)).toBe(99);
    });

    it('caps score at 100 when N >= 100', () => {
      expect(calculateSpreadScore(100)).toBe(100);
      expect(calculateSpreadScore(101)).toBe(100);
      expect(calculateSpreadScore(1000)).toBe(100);
      expect(calculateSpreadScore(100n)).toBe(100);
      expect(calculateSpreadScore(101n)).toBe(100);
      expect(calculateSpreadScore(10_000n)).toBe(100);
    });

    it('handles large BigInt safely without precision loss', () => {
      // 2^53 + 100
      const largeBigInt = 9007199254740992n + 100n;
      expect(calculateSpreadScore(largeBigInt)).toBe(100);
    });

    it('rejects negative vote counts', () => {
      expect(() => calculateSpreadScore(-1)).toThrow();
      expect(() => calculateSpreadScore(-1n)).toThrow();
    });
  });

  describe('isHighSpread', () => {
    it('returns false for scores < 100', () => {
      expect(isHighSpread(0)).toBe(false);
      expect(isHighSpread(50)).toBe(false);
      expect(isHighSpread(99)).toBe(false);
    });

    it('returns true for scores >= 100', () => {
      expect(isHighSpread(100)).toBe(true);
      expect(isHighSpread(101)).toBe(true);
    });
  });

  describe('calculateSpreadScoreFields', () => {
    it('builds fields with score, dual-admin true, +24h locked_until, +7d valid_until', () => {
      const fields = calculateSpreadScoreFields(50, submittedAt);

      expect(fields.spreadScoreAtSubmit).toBe(50);
      expect(fields.requiresDualAdmin).toBe(true);
      expect(fields.spreadScoreLockedUntil.toISOString()).toBe('2026-06-02T12:00:00.000Z');
      expect(fields.validUntil.toISOString()).toBe('2026-06-08T12:00:00.000Z');
    });

    it('caps spreadScoreAtSubmit at 100 for N >= 100', () => {
      const fields = calculateSpreadScoreFields(500n, submittedAt);
      expect(fields.spreadScoreAtSubmit).toBe(100);
      expect(fields.requiresDualAdmin).toBe(true);
    });
  });

  describe('calculateSpreadScoreWindows', () => {
    it('returns windows without fabricating a score', () => {
      const windows = calculateSpreadScoreWindows(submittedAt);

      expect(windows).not.toHaveProperty('spreadScoreAtSubmit');
      expect(windows.requiresDualAdmin).toBe(true);
      expect(windows.spreadScoreLockedUntil.toISOString()).toBe('2026-06-02T12:00:00.000Z');
      expect(windows.validUntil.toISOString()).toBe('2026-06-08T12:00:00.000Z');
    });
  });

  describe('buildSpreadScoreStubFields backward compatibility', () => {
    it('returns score 0, dual-admin true, +24h locked_until, +7d valid_until', () => {
      const fields = buildSpreadScoreStubFields(submittedAt);

      expect(fields.spreadScoreAtSubmit).toBe(0);
      expect(fields.requiresDualAdmin).toBe(true);
      expect(fields.spreadScoreLockedUntil.toISOString()).toBe('2026-06-02T12:00:00.000Z');
      expect(fields.validUntil.toISOString()).toBe('2026-06-08T12:00:00.000Z');
    });
  });
});
