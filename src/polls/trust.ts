import type { UserRow } from './types.js';

/** Matches `users.trust_level_check` in migrations. */
export const TRUST_LEVELS = ['low', 'official'] as const;

export type TrustLevel = (typeof TRUST_LEVELS)[number];

export function isTrustLevel(value: string): value is TrustLevel {
  return (TRUST_LEVELS as readonly string[]).includes(value);
}

export function hasCompleteOfficialVoteProfile(
  user: Pick<UserRow, 'birth_year_month' | 'residential_region'>,
): boolean {
  return user.birth_year_month != null && Boolean(user.residential_region?.trim());
}

export function derivedTrustLevel(
  user: Pick<UserRow, 'birth_year_month' | 'residential_region'>,
): TrustLevel {
  return hasCompleteOfficialVoteProfile(user) ? 'official' : 'low';
}

export function isLowTrustUser(
  user: Pick<UserRow, 'birth_year_month' | 'residential_region'>,
): boolean {
  return !hasCompleteOfficialVoteProfile(user);
}

export function isOfficialVoteUser(
  user: Pick<UserRow, 'birth_year_month' | 'residential_region'>,
): boolean {
  return hasCompleteOfficialVoteProfile(user);
}
