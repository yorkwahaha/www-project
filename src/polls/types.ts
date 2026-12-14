import type { TrustLevel } from './trust.js';

export const POLL_STATUSES = [
  'draft',
  'active',
  'closed',
  'deleted',
  'suspended',
  'correction_pending',
] as const;

export type PollStatus = (typeof POLL_STATUSES)[number];

export const PUBLIC_LIFECYCLE_STATES = [
  'draft',
  'collecting',
  'cancelled',
  'revealed',
  'locked',
  'post_lock',
  'unpublished',
] as const;

export type PublicLifecycleState = (typeof PUBLIC_LIFECYCLE_STATES)[number];

export type PollRow = {
  id: string;
  creator_id: string;
  title: string;
  description: string;
  category: string;
  status: PollStatus;
  public_lifecycle_state: PublicLifecycleState;
  eligible_rule_id: string | null;
  published_at: Date | null;
  archived_at: Date | null;
  closes_at: Date;
  revealed_at: Date | null;
  public_lock_ends_at: Date | null;
  cancelled_at: Date | null;
  unpublished_at: Date | null;
  deleted_at: Date | null;
  final_review_declared_at?: Date | null;
  created_at: Date;
  updated_at: Date;
};

export type PollOptionRow = {
  id: string;
  poll_id: string;
  option_order: number;
  option_text: string;
  created_at: Date;
  updated_at: Date;
};

export type UserRow = {
  id: string;
  display_name: string;
  trust_level: TrustLevel;
  status: string;
  birth_year_month: Date | null;
  residential_region: string | null;
  created_at: Date;
  updated_at: Date;
};

export type UserProfile = {
  birth_year_month: string | null;
  residential_region: string | null;
};

export type CurrentUserIdentity = {
  user_id: string;
  display_name: string;
};

export const ANONYMIZED_USER_DISPLAY_NAME = '已刪除的使用者';

export type UserAccountExport = {
  user_id: string;
  display_name: string;
  trust_level: TrustLevel;
  status: string;
  created_at: string;
  updated_at: string;
  profile: UserProfile;
};

export type UserAccountDeletionResult = {
  deleted: true;
  anonymized: true;
  user_id: string;
};

export type UpdateUserProfileInput = {
  birth_year_month: Date | null;
  residential_region: string | null;
};

export type PollEligibilityRuleType =
  | 'unrestricted'
  | 'age'
  | 'region'
  | 'age_region';

export type PollEligibilityRuleRow = {
  poll_id: string;
  rule_type: PollEligibilityRuleType;
  min_birth_year_month: Date | null;
  max_birth_year_month: Date | null;
  allowed_regions: string[];
  created_at: Date;
  updated_at: Date;
};

export type PollReferenceAnswerTokenRow = {
  id: string;
  user_id: string;
  poll_id: string;
  answered_at: Date;
  expires_at: Date;
  created_at: Date;
};

export type PollVoteTokenRow = {
  id: string;
  user_id: string;
  poll_id: string;
  voted_at_minute: Date;
  expires_at: Date;
  created_at: Date;
};

export type PollOptionVoteCounterRow = {
  poll_id: string;
  option_id: string;
  shard_id: number;
  vote_count: number;
};

export type PollOptionVoteAggregateRow = {
  option_id: string;
  option_order: number;
  option_text: string;
  vote_count: string;
};

export type PublicFeedPollRow = {
  id: string;
  title: string;
  category: string;
  status: 'active';
  published_at: Date;
};

export type CreatorOwnedPollRow = {
  id: string;
  title: string;
  category: string;
  public_lifecycle_state: PublicLifecycleState;
  closes_at: Date;
  revealed_at: Date | null;
  public_lock_ends_at: Date | null;
  cancelled_at: Date | null;
  unpublished_at: Date | null;
  created_at: Date;
};

export type CreatePollInput = {
  creatorId: string;
  title: string;
  description: string;
  category: string;
  options: string[];
  eligibleRuleId: string | null;
  closesAt: Date;
  publish: boolean;
  finalReviewDeclared?: boolean;
};

export type PollDetail = {
  poll_id: string;
  public_lifecycle_state: PublicLifecycleState;
  title: string;
  description: string;
  category: string;
  status: PollStatus;
  closes_at: string;
  created_at: string;
  published_at: string | null;
  options: Array<{
    option_index: number;
    label: string;
  }>;
  user_participation_state: null;
  quality_badge: QualityBadge;
};

export type CreatePollResult = {
  poll_id: string;
  status: PollStatus;
  created_at: string;
};

export type DeletePollResult = {
  poll_id: string;
  status: 'deleted';
  deleted_at: string;
};

export type CancelPollResult = {
  public_lifecycle_state: 'cancelled';
  message: '問卷已取消，不會產生公開結果。';
};

export type RevealPollResult = {
  public_lifecycle_state: 'revealed';
  revealed_at: string;
  public_lock_ends_at: string;
};

export type AdvancePublicLifecycleResult = {
  public_lifecycle_state: 'locked' | 'post_lock';
  revealed_at: string;
  public_lock_ends_at: string;
};

export type UnpublishPollResult = {
  public_lifecycle_state: 'unpublished';
  user_message: '此問卷已結束公開鎖定期，並由發起者下架。';
};

export type ReferenceAnswerResult = {
  status: 'recorded';
  reference_answered: true;
};

export type OfficialVoteResult = {
  status: 'voted';
  voted: true;
};

export const QUALITY_FEEDBACK_TAGS = [
  '表達清楚',
  '選項公平',
  '值得思考',
  '期待結果',
  '題目不優',
] as const;

export type QualityFeedbackTag = (typeof QUALITY_FEEDBACK_TAGS)[number];

export const POSITIVE_QUALITY_FEEDBACK_TAGS = [
  '表達清楚',
  '選項公平',
  '值得思考',
  '期待結果',
] as const satisfies readonly QualityFeedbackTag[];

export type QualityBadge = null | 'positive_feedback';

export type QualityFeedbackResult = {
  ok: true;
};

export const POLL_REPORT_REASON_CODES = [
  'personal_data',
  'hate_or_harassment',
  'category_mismatch',
  'duplicate',
  'misleading_typo',
  'spam_or_ads',
] as const;

export type PollReportReasonCode = (typeof POLL_REPORT_REASON_CODES)[number];

export type PollReportRow = {
  id: string;
  poll_id: string;
  reporter_id: string;
  reason_code: PollReportReasonCode;
  reason_text: string | null;
  created_at: Date;
};

export type SubmitPollReportInput = {
  reasonCode: PollReportReasonCode;
  reasonText: string | null;
};

export type PollReportResult = {
  reported: true;
};

export const JURY_CASE_STATUSES = ['open', 'completed'] as const;
export type JuryCaseStatus = (typeof JURY_CASE_STATUSES)[number];

export const JURY_CASE_OUTCOMES = ['upheld', 'rejected'] as const;
export type JuryCaseOutcome = (typeof JURY_CASE_OUTCOMES)[number];

export const JURY_JUDGMENTS = ['uphold', 'reject', 'insufficient'] as const;
export type JuryJudgment = (typeof JURY_JUDGMENTS)[number];

export type JuryCaseRow = {
  id: string;
  poll_id: string;
  reason_code: PollReportReasonCode;
  round: 1 | 2;
  status: JuryCaseStatus;
  outcome: JuryCaseOutcome | null;
  opened_at: Date;
  completed_at: Date | null;
};

export type JuryAssignment = {
  case_id: string;
  poll_id: string;
  reason_code: PollReportReasonCode;
  round: 1 | 2;
};

export type JuryAssignmentResult = {
  assigned: false;
} | {
  assigned: true;
  poll_id: string;
  reason_code: PollReportReasonCode;
};

export type UserOpenJuryAssignment = {
  poll_id: string;
  title: string;
  reason_code: PollReportReasonCode;
};

export type UserJuryAssignmentList = {
  assignments: UserOpenJuryAssignment[];
};

export type JuryJudgmentResult = {
  recorded: true;
};

export type JuryJudgmentRow = {
  case_id: string;
  user_id: string;
  judgment: JuryJudgment;
  submitted_at: Date;
};

export type InsertPublicGovernanceEventInput = {
  pollId: string;
  ruleCode: 'community_report_jury';
  actionCode: 'upheld' | 'rejected';
  isEmergency: false;
  occurredAt: Date;
};

export type QualityFeedbackAggregateRow = {
  poll_id: string;
  feedback_tag: QualityFeedbackTag;
  aggregate_count: number;
  updated_at: Date;
};

export type InsertPollReportInput = {
  pollId: string;
  reporterId: string;
  reasonCode: PollReportReasonCode;
  reasonText: string | null;
  createdAt: Date;
};

export type PollResultDisplay = {
  poll_id: string;
  public_lifecycle_state: PublicLifecycleState;
  display_mode:
    | 'collecting'
    | 'unavailable'
    | 'bucketed_percentage'
    | 'rounded_with_bucketed_votes'
    | 'precise';
  total_votes_display: '收集中' | '結果不可用' | '30–99' | '100–499' | '500+';
  collecting: boolean;
  options: Array<{
    option_index: number;
    display_label: string;
    display_percentage: string | null;
    display_count: string | null;
  }>;
  updated_display: '最近更新';
  user_message?: string;
  quality_badge: QualityBadge;
};

export type PublicFeedQuery = {
  limit?: number | string;
  cursor?: string;
  q?: string;
  category?: string;
};

export type ListPublicFeedPollsParams = {
  limit: number;
  cursor?: {
    publishedAt: Date;
    pollId: string;
  };
  query?: string;
  category?: string;
};

export type PublicFeedResult = {
  polls: Array<{
    poll_id: string;
    title: string;
    category: string;
    status: 'active';
    published_display: '最近發布';
    result_page_url: string;
    quality_badge: QualityBadge;
  }>;
  next_cursor: string | null;
};

/**
 * Phase 303 — public home mixed feed (`GET /home/feed`) discriminated union.
 * `collecting` items are question-only; `revealed` items carry a display-safe
 * result summary derived from the same gated results model the public results
 * page uses. No raw counts, no option linkage, no identity fields.
 */
export type HomeFeedCollectingItem = {
  state: 'collecting';
  poll_id: string;
  title: string;
  category: string;
  lifecycle_label: '收集中';
  published_display: '最近發布';
  vote_page_url: string;
};

export type HomeFeedResultSummary = {
  display_mode: 'bucketed_percentage' | 'rounded_with_bucketed_votes' | 'precise';
  total_votes_display: '30–99' | '100–499' | '500+';
  leading_option: { display_label: string; display_percentage: string } | null;
};

export type HomeFeedRevealedItem = {
  state: 'revealed';
  poll_id: string;
  title: string;
  category: string;
  lifecycle_label: '已公開' | '公開鎖定期' | '鎖定期已結束';
  published_display: '最近發布';
  result_page_url: string;
  result_summary: HomeFeedResultSummary;
  quality_badge: QualityBadge;
};

export type HomeFeedItem = HomeFeedCollectingItem | HomeFeedRevealedItem;

export type HomeFeedResult = {
  items: HomeFeedItem[];
  next_cursor: string | null;
};

export type CreatorOwnedPollListResult = {
  polls: Array<{
    poll_id: string;
    title: string;
    category: string;
    public_lifecycle_state: PublicLifecycleState;
    closes_at: string;
    revealed_at: string | null;
    public_lock_ends_at: string | null;
    cancelled_at: string | null;
    unpublished_at: string | null;
  }>;
};
