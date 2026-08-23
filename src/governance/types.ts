export const GOVERNANCE_RULE_ADMIN_TYPO_CORRECTION = 'admin_typo_correction';
export const GOVERNANCE_RULE_EMERGENCY_SAFETY = 'emergency_safety';
export const GOVERNANCE_RULE_COMMUNITY_REPORT_JURY = 'community_report_jury';

export const GOVERNANCE_ACTION_APPLIED = 'applied';
export const GOVERNANCE_ACTION_POLL_HIDDEN = 'poll_hidden';
export const GOVERNANCE_ACTION_POLL_RESTORED = 'poll_restored';
export const GOVERNANCE_ACTION_UPHELD = 'upheld';
export const GOVERNANCE_ACTION_REJECTED = 'rejected';

export const GOVERNANCE_RULE_CODES = [
  GOVERNANCE_RULE_ADMIN_TYPO_CORRECTION,
  GOVERNANCE_RULE_EMERGENCY_SAFETY,
  GOVERNANCE_RULE_COMMUNITY_REPORT_JURY,
] as const;

export const GOVERNANCE_ACTION_CODES = [
  GOVERNANCE_ACTION_APPLIED,
  GOVERNANCE_ACTION_POLL_HIDDEN,
  GOVERNANCE_ACTION_POLL_RESTORED,
  GOVERNANCE_ACTION_UPHELD,
  GOVERNANCE_ACTION_REJECTED,
] as const;

export type GovernanceRuleCode = (typeof GOVERNANCE_RULE_CODES)[number];
export type GovernanceActionCode = (typeof GOVERNANCE_ACTION_CODES)[number];

export const PUBLIC_GOVERNANCE_EVENT_LIST_LIMIT = 50;

export type PublicGovernanceEventRow = {
  id: string;
  poll_id: string;
  rule_code: GovernanceRuleCode;
  action_code: GovernanceActionCode;
  is_emergency: boolean;
  occurred_at: Date;
};

export type PublicGovernanceEvent = {
  event_id: string;
  poll_id: string;
  rule_code: GovernanceRuleCode;
  action_code: GovernanceActionCode;
  is_emergency: boolean;
  occurred_at: string;
};

export type PublicGovernanceEventList = {
  events: PublicGovernanceEvent[];
};

export type InsertPublicGovernanceEventRow = {
  id?: string;
  poll_id: string;
  rule_code: GovernanceRuleCode;
  action_code: GovernanceActionCode;
  is_emergency: boolean;
  occurred_at: Date;
};
