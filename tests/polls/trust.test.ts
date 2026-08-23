import { describe, expect, it } from 'vitest';
import {
  derivedTrustLevel,
  hasCompleteOfficialVoteProfile,
  isLowTrustUser,
  isOfficialVoteUser,
} from '../../src/polls/trust.js';
import type { UserRow } from '../../src/polls/types.js';

function user(
  profile: Partial<Pick<UserRow, 'birth_year_month' | 'residential_region' | 'trust_level'>>,
): UserRow {
  const now = new Date('2026-01-01T00:00:00.000Z');
  return {
    id: '11111111-1111-4111-8111-111111111111',
    display_name: 'Trust',
    trust_level: profile.trust_level ?? 'low',
    status: 'active',
    birth_year_month: profile.birth_year_month ?? null,
    residential_region: profile.residential_region ?? null,
    created_at: now,
    updated_at: now,
  };
}

describe('official vote identity is derived from complete profile', () => {
  it('treats complete birth month and region as official, ignoring stored trust_level', () => {
    const complete = user({
      trust_level: 'low',
      birth_year_month: new Date('1998-07-01T00:00:00.000Z'),
      residential_region: 'TW-TPE',
    });

    expect(hasCompleteOfficialVoteProfile(complete)).toBe(true);
    expect(derivedTrustLevel(complete)).toBe('official');
    expect(isOfficialVoteUser(complete)).toBe(true);
    expect(isLowTrustUser(complete)).toBe(false);
  });

  it('treats missing or blank profile fields as low-trust even if stored trust_level is official', () => {
    const missing = user({ trust_level: 'official' });
    const blankRegion = user({
      trust_level: 'official',
      birth_year_month: new Date('1998-07-01T00:00:00.000Z'),
      residential_region: '   ',
    });

    expect(isOfficialVoteUser(missing)).toBe(false);
    expect(isLowTrustUser(missing)).toBe(true);
    expect(derivedTrustLevel(missing)).toBe('low');
    expect(isOfficialVoteUser(blankRegion)).toBe(false);
    expect(isLowTrustUser(blankRegion)).toBe(true);
  });
});
