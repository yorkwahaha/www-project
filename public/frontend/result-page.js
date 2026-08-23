import {
  getDemoCollectingResultPayload,
  isDemoPollRouteId,
  renderResultUiStatePreviewLinks,
} from './public-mvp-demo.js';
import { renderPublicUnavailableStatusBlock } from './public-unavailable-state.js';
import { syncResultsDetailStatusMeta } from './public-results-detail-layout.js';
import { syncResultsPageShareLinks } from './public-share-link-layout.js';
import {
  labelGovernanceActionCode,
  labelGovernanceRuleCode,
  loadPublicGovernanceEvents,
} from './governance-page.js';

export { loadPublicGovernanceEvents };
import {
  isPublicMvpPagePollId,
  buildPublicVotePath,
  markRegionBusy,
  parsePollApiError,
  PUBLIC_RESULTS_CANCELLED_MESSAGE,
  PUBLIC_RESULTS_CANCELLED_TITLE,
  PUBLIC_RESULTS_COLLECTING_SUMMARY,
  PUBLIC_RESULTS_COLLECTING_TITLE,
  PUBLIC_RESULTS_EMPTY_AGGREGATE_MESSAGE,
  PUBLIC_RESULTS_POLL_UNAVAILABLE_MESSAGE,
  PUBLIC_RESULTS_UNAVAILABLE_AGGREGATE_SUMMARY,
  PUBLIC_RESULTS_UNPUBLISHED_MESSAGE,
  PUBLIC_RESULTS_UNPUBLISHED_TITLE,
  PUBLIC_RESULTS_COLLECTING_STATUS_ARIA_LABEL,
  PUBLIC_RESULTS_DEMO_READONLY_TITLE,
  PUBLIC_RESULTS_PAGE_DEMO_INTRO_LEAD,
  PUBLIC_RESULTS_PAGE_LIVE_INTRO_LEAD,
  PUBLIC_RESULTS_INTRO_LEAD_HINT,
  PUBLIC_RESULTS_INTRO_SCOPE_HINT,
  PUBLIC_RESULTS_INTRO_VOTE_HINT,
  PUBLIC_RESULTS_POLL_OPTIONS_HEADING,
  PUBLIC_RESULTS_PUBLIC_OPTIONS_HEADING,
  PUBLIC_RESULTS_PUBLIC_NOTICE_LABEL,
  PUBLIC_RESULTS_PUBLIC_READONLY_TITLE,
  PUBLIC_RESULTS_REFRESH_NOTICE_ARIA_LABEL,
  PUBLIC_RESULTS_UNAVAILABLE_STATUS_ARIA_LABEL,
  PUBLIC_RESULTS_PAGE_LOADING_MESSAGE,
  PUBLIC_RESULTS_LOAD_FAILURE_MESSAGE,
  PUBLIC_RESULTS_PAGE_LOAD_ERROR_TITLE,
  PUBLIC_RESULTS_VOTE_NAV_HINT_LEAD,
  PUBLIC_RESULTS_VOTE_NAV_HINT_TAIL,
  PUBLIC_CTA_CREATOR_RESULTS_LABEL,
  PUBLIC_CTA_GO_TO_VOTE_PAGE_LABEL,
  PUBLIC_CTA_MY_POLLS_LABEL,
  renderPublicErrorPanel,
  renderPublicNav,
  resolvePublicErrorUserMessage,
  isPublicDemoChromeAllowed,
} from './public-mvp-ui.js';
import { mountQualityFeedbackBadgeNearTitle } from './quality-feedback-badge.js';
import { mountSiteChrome } from './public-mvp-layout.js';
import {
  parseCreatorManageMode,
  renderCreatorLifecycleActions,
} from './poll-lifecycle-controls.js';
import {
  POLICY_UI_COPY,
  applyResultUiMockState,
  isCollectingUiMockState,
  mountUiMockPreviewChrome,
  parseUiMockState,
  renderCollectingPolicyExtras,
  renderResultPagePolicyExtras,
  renderUiMockStatePanel,
} from './policy-ui-placeholders.js';

function appendText(parent, tagName, text, className) {
  const element = parent.ownerDocument.createElement(tagName);
  element.className = className;
  element.textContent = text;
  parent.append(element);
}

function addRootClass(root, className) {
  if (!root) {
    return;
  }
  if (root.classList) {
    root.classList.add(className);
    return;
  }
  const parts = String(root.className || '')
    .split(/\s+/)
    .filter(Boolean);
  if (!parts.includes(className)) {
    root.className = parts.concat(className).join(' ');
  }
}

function removeRootClass(root, className) {
  if (!root) {
    return;
  }
  if (root.classList) {
    root.classList.remove(className);
    return;
  }
  root.className = String(root.className || '')
    .split(/\s+/)
    .filter((part) => part && part !== className)
    .join(' ');
}

export const RESULTS_AGGREGATE_REVEAL_CLASS = 'results-aggregate-reveal';
export const RESULTS_AGGREGATE_REVEAL_READY_ATTR = 'data-results-reveal-ready';

export function shouldApplyResultsAggregateReveal(mode) {
  return mode === 'aggregate';
}

export function clearResultsAggregateRevealPresentation(root) {
  if (!root) {
    return;
  }
  removeRootClass(root, RESULTS_AGGREGATE_REVEAL_CLASS);
  if (typeof root.removeAttribute === 'function') {
    root.removeAttribute(RESULTS_AGGREGATE_REVEAL_READY_ATTR);
  }
}

/** Presentation-only reveal for display-safe aggregate results (FU-304-02). */
export function syncResultsAggregateRevealPresentation(root, mode) {
  clearResultsAggregateRevealPresentation(root);
  if (!shouldApplyResultsAggregateReveal(mode)) {
    return;
  }

  addRootClass(root, RESULTS_AGGREGATE_REVEAL_CLASS);
  root.setAttribute(RESULTS_AGGREGATE_REVEAL_READY_ATTR, 'true');
}

const PUBLIC_NOTICE_TYPE = 'suspended_typo_correction_applied';
export const RESULTS_COLLECTING_TITLE = PUBLIC_RESULTS_COLLECTING_TITLE;
export const RESULTS_COLLECTING_SUMMARY = PUBLIC_RESULTS_COLLECTING_SUMMARY;
export const RESULTS_INTRO_LEAD_HINT = PUBLIC_RESULTS_INTRO_LEAD_HINT;
export const RESULTS_INTRO_SCOPE_HINT = PUBLIC_RESULTS_INTRO_SCOPE_HINT;
export const RESULTS_INTRO_VOTE_HINT = PUBLIC_RESULTS_INTRO_VOTE_HINT;
export const RESULTS_CANCELLED_TITLE = PUBLIC_RESULTS_CANCELLED_TITLE;
export const RESULTS_CANCELLED_MESSAGE = PUBLIC_RESULTS_CANCELLED_MESSAGE;
export const RESULTS_UNPUBLISHED_TITLE = PUBLIC_RESULTS_UNPUBLISHED_TITLE;
export const RESULTS_UNPUBLISHED_MESSAGE = PUBLIC_RESULTS_UNPUBLISHED_MESSAGE;
export const RESULTS_PUBLIC_OPTIONS_HEADING = PUBLIC_RESULTS_PUBLIC_OPTIONS_HEADING;
export const RESULTS_POLL_OPTIONS_HEADING = PUBLIC_RESULTS_POLL_OPTIONS_HEADING;
export const RESULTS_PAGE_READONLY_TITLE = PUBLIC_RESULTS_PUBLIC_READONLY_TITLE;
export const RESULTS_PAGE_DEMO_INTRO_LEAD = PUBLIC_RESULTS_PAGE_DEMO_INTRO_LEAD;
export const RESULTS_PAGE_LIVE_INTRO_LEAD = PUBLIC_RESULTS_PAGE_LIVE_INTRO_LEAD;
export const RESULTS_POLL_UNAVAILABLE_MESSAGE = PUBLIC_RESULTS_POLL_UNAVAILABLE_MESSAGE;
export const RESULTS_EMPTY_AGGREGATE_MESSAGE = PUBLIC_RESULTS_EMPTY_AGGREGATE_MESSAGE;
export const RESULTS_LOAD_FAILURE_MESSAGE = PUBLIC_RESULTS_LOAD_FAILURE_MESSAGE;
export const RESULTS_VOTE_CTA_LABEL = PUBLIC_CTA_GO_TO_VOTE_PAGE_LABEL;
export const RESULTS_MY_POLLS_CTA_LABEL = PUBLIC_CTA_MY_POLLS_LABEL;
export const RESULT_PAGE_LOADING_MESSAGE = PUBLIC_RESULTS_PAGE_LOADING_MESSAGE;
const SAFE_LOAD_FAILURE_MESSAGE = RESULTS_LOAD_FAILURE_MESSAGE;

export const RESULT_PAGE_LOAD_USER_MESSAGES = [
  RESULTS_LOAD_FAILURE_MESSAGE,
  RESULTS_POLL_UNAVAILABLE_MESSAGE,
];
/** Shown when lifecycle POST succeeded but GET /results refresh failed (Phase 58D). */
export const RESULT_DISPLAY_REFRESH_FAILURE_MESSAGE =
  '問卷狀態已更新，但結果顯示暫時無法重新載入。請重新整理頁面查看最新內容。';
const PUBLIC_LIFECYCLE_STATES = [
  'draft',
  'collecting',
  'cancelled',
  'revealed',
  'locked',
  'post_lock',
  'unpublished',
];
const LIFECYCLE_AGGREGATE_STATES = new Set(['revealed', 'locked', 'post_lock']);
const LIFECYCLE_UNAVAILABLE_STATES = new Set(['draft', 'cancelled', 'unpublished']);
export function messageForResultLoadFailure({ status, errorCode } = {}) {
  if (
    status === 404 ||
    errorCode === 'POLL_NOT_FOUND' ||
    errorCode === 'INVALID_POLL_ID' ||
    errorCode === 'POLL_VALIDATION'
  ) {
    return RESULTS_POLL_UNAVAILABLE_MESSAGE;
  }
  return RESULTS_LOAD_FAILURE_MESSAGE;
}

export function getPollIdFromResultPath(pathname) {
  const match = pathname.match(/^\/results\/([^/]+)$/);
  return match?.[1] ?? null;
}

export async function loadResultDisplay({ pollId, fetchImpl = globalThis.fetch }) {
  let response;
  try {
    response = await fetchImpl(`/polls/${encodeURIComponent(pollId)}/results`, {
      method: 'GET',
      credentials: 'omit',
      cache: 'no-store',
    });
  } catch {
    throw new Error(RESULTS_LOAD_FAILURE_MESSAGE);
  }
  if (!response.ok) {
    const apiError = await parsePollApiError(response);
    throw new Error(messageForResultLoadFailure(apiError));
  }
  try {
    return await response.json();
  } catch {
    throw new Error(RESULTS_LOAD_FAILURE_MESSAGE);
  }
}

export async function loadPublicNotices({ pollId, fetchImpl = globalThis.fetch }) {
  const response = await fetchImpl(
    `/polls/${encodeURIComponent(pollId)}/public-notices`,
    {
      method: 'GET',
      credentials: 'omit',
      cache: 'no-store',
    },
  );
  if (!response.ok) {
    throw new Error('Unable to load public notices');
  }
  return response.json();
}

export function renderPublicGovernanceEvents(root, eventList) {
  root.replaceChildren();
  const events = Array.isArray(eventList?.events) ? eventList.events : [];
  root.hidden = events.length === 0;
  for (const event of events) {
    const eventElement = root.ownerDocument.createElement('article');
    eventElement.className = 'governance-event';
    appendText(
      eventElement,
      'p',
      labelGovernanceRuleCode(event.rule_code),
      'governance-event-rule',
    );
    appendText(
      eventElement,
      'p',
      labelGovernanceActionCode(event.action_code),
      'governance-event-action',
    );
    appendText(
      eventElement,
      'p',
      String(event.occurred_at ?? ''),
      'governance-event-occurred-at',
    );
    if (event.is_emergency) {
      appendText(eventElement, 'p', '緊急權', 'governance-event-emergency');
    }
    root.append(eventElement);
  }
}

export function getPublicLifecycleState(result) {
  if (!result || typeof result !== 'object') {
    return null;
  }
  const state = result.public_lifecycle_state;
  if (typeof state === 'string' && PUBLIC_LIFECYCLE_STATES.includes(state)) {
    return state;
  }
  return null;
}

function isLegacyCollectingResult(result) {
  if (!result || typeof result !== 'object') {
    return false;
  }
  if (result.collecting === true || result.display_mode === 'collecting') {
    return true;
  }
  const options = Array.isArray(result.options) ? result.options : [];
  if (options.length === 0) {
    return false;
  }
  return options.every(
    (option) =>
      option &&
      typeof option === 'object' &&
      option.display_count == null &&
      option.display_percentage == null,
  );
}

/** Lifecycle collecting only; ignores display-tier sub-30 signals after reveal. */
export function isCollectingResult(result) {
  const lifecycle = getPublicLifecycleState(result);
  if (lifecycle !== null) {
    return lifecycle === 'collecting';
  }
  return isLegacyCollectingResult(result);
}

export function resolveUnavailableUserMessage(result) {
  const lifecycle = getPublicLifecycleState(result);
  if (lifecycle === 'cancelled') {
    return RESULTS_CANCELLED_MESSAGE;
  }
  if (lifecycle === 'unpublished') {
    return RESULTS_UNPUBLISHED_MESSAGE;
  }
  return RESULTS_POLL_UNAVAILABLE_MESSAGE;
}

export function resolveResultRenderMode(result) {
  const lifecycle = getPublicLifecycleState(result);
  if (lifecycle === 'collecting') {
    return 'collecting';
  }
  if (LIFECYCLE_UNAVAILABLE_STATES.has(lifecycle)) {
    return 'unavailable';
  }
  if (LIFECYCLE_AGGREGATE_STATES.has(lifecycle)) {
    return 'aggregate';
  }
  if (isLegacyCollectingResult(result)) {
    return 'collecting';
  }
  return 'aggregate';
}

export function normalizeDisplaySafeResult(result) {
  if (!result || typeof result !== 'object') {
    return null;
  }
  const options = Array.isArray(result.options)
    ? result.options.filter(
        (option) =>
          option &&
          typeof option === 'object' &&
          typeof option.display_label === 'string',
      )
    : [];
  const mode = resolveResultRenderMode(result);
  return {
    mode,
    public_lifecycle_state: getPublicLifecycleState(result),
    collecting: mode === 'collecting',
    user_message: mode === 'unavailable' ? resolveUnavailableUserMessage(result) : '',
    total_votes_display:
      typeof result.total_votes_display === 'string'
        ? result.total_votes_display
        : '',
    updated_display:
      typeof result.updated_display === 'string' ? result.updated_display : '',
    options,
  };
}

export function renderCollectingStatusBlock(root) {
  const block = root.ownerDocument.createElement('section');
  block.className = 'result-collecting-status';
  block.setAttribute('role', 'status');
  block.setAttribute('aria-label', PUBLIC_RESULTS_COLLECTING_STATUS_ARIA_LABEL);

  appendText(block, 'h2', RESULTS_COLLECTING_TITLE, 'result-collecting-title');
  appendText(
    block,
    'p',
    RESULTS_COLLECTING_SUMMARY,
    'result-collecting-summary',
  );
  appendText(
    block,
    'p',
    POLICY_UI_COPY.collectingRevealHint,
    'result-collecting-reveal',
  );
  renderCollectingPolicyExtras(block);

  root.append(block);
}

function unavailableStatusTitle(lifecycleState) {
  if (lifecycleState === 'cancelled') {
    return RESULTS_CANCELLED_TITLE;
  }
  if (lifecycleState === 'unpublished') {
    return RESULTS_UNPUBLISHED_TITLE;
  }
  return RESULTS_POLL_UNAVAILABLE_MESSAGE;
}

export function renderUnavailableStatusBlock(
  root,
  { userMessage, lifecycleState = null } = {},
) {
  renderPublicUnavailableStatusBlock(root.ownerDocument, root, {
    title: unavailableStatusTitle(lifecycleState),
    message: userMessage || RESULTS_POLL_UNAVAILABLE_MESSAGE,
    summary: PUBLIC_RESULTS_UNAVAILABLE_AGGREGATE_SUMMARY,
    ariaLabel: PUBLIC_RESULTS_UNAVAILABLE_STATUS_ARIA_LABEL,
  });
}

export function renderResultsReadOnlyIntro(root, pollId) {
  root.replaceChildren();
  root.hidden = false;

  const lead = root.ownerDocument.createElement('p');
  lead.className = 'results-intro-lead';
  lead.textContent = RESULTS_INTRO_LEAD_HINT;
  root.append(lead);

  const scope = root.ownerDocument.createElement('p');
  scope.className = 'mvp-meta results-intro-scope';
  scope.textContent = RESULTS_INTRO_SCOPE_HINT;
  const privacy = root.ownerDocument.createElement('p');
  privacy.className = 'mvp-meta results-intro-privacy';
  privacy.textContent = POLICY_UI_COPY.votePrivacy;
  root.append(privacy);
  root.append(scope);

  if (pollId) {
    const voteHint = root.ownerDocument.createElement('p');
    voteHint.className = 'results-intro-vote-hint';
    voteHint.textContent = RESULTS_INTRO_VOTE_HINT;
    root.append(voteHint);

    const voteLink = root.ownerDocument.createElement('a');
    voteLink.className = 'mvp-action-link vote-cta-link';
    voteLink.href = buildPublicVotePath(pollId);
    voteLink.textContent = PUBLIC_CTA_GO_TO_VOTE_PAGE_LABEL;
    root.append(voteLink);
  }
}

function renderOptionLabelsList(root, options, { headingText }) {
  if (headingText) {
    appendText(root, 'h2', headingText, 'result-options-heading');
  }
  for (const option of options) {
    const optionElement = root.ownerDocument.createElement('section');
    optionElement.className = 'result-option result-option-label-only';
    appendText(optionElement, 'h3', option.display_label, 'result-label');
    root.append(optionElement);
  }
}

export function renderResultDisplay(
  root,
  result,
  { attachPolicyExtras = true } = {},
) {
  root.replaceChildren();
  const normalized = normalizeDisplaySafeResult(result);
  if (!normalized) {
    appendText(root, 'p', RESULTS_LOAD_FAILURE_MESSAGE, 'result-empty');
    syncResultsAggregateRevealPresentation(root, null);
    return;
  }

  if (normalized.mode === 'collecting') {
    renderCollectingStatusBlock(root);
    if (normalized.options.length === 0) {
      if (attachPolicyExtras) {
        renderResultPagePolicyExtras(root, { collecting: true });
      }
      syncResultsAggregateRevealPresentation(root, normalized.mode);
      return;
    }
    renderOptionLabelsList(root, normalized.options, {
      headingText: PUBLIC_RESULTS_PUBLIC_OPTIONS_HEADING,
    });
    if (attachPolicyExtras) {
      renderResultPagePolicyExtras(root, { collecting: true });
    }
    syncResultsAggregateRevealPresentation(root, normalized.mode);
    return;
  }

  if (normalized.mode === 'unavailable') {
    renderUnavailableStatusBlock(root, {
      userMessage: normalized.user_message,
      lifecycleState: normalized.public_lifecycle_state,
    });
    if (normalized.options.length === 0) {
      if (attachPolicyExtras) {
        renderResultPagePolicyExtras(root, { collecting: false });
      }
      syncResultsAggregateRevealPresentation(root, normalized.mode);
      return;
    }
    renderOptionLabelsList(root, normalized.options, {
      headingText: PUBLIC_RESULTS_POLL_OPTIONS_HEADING,
    });
    if (attachPolicyExtras) {
      renderResultPagePolicyExtras(root, { collecting: false });
    }
    syncResultsAggregateRevealPresentation(root, normalized.mode);
    return;
  }

  if (normalized.total_votes_display) {
    appendText(root, 'p', normalized.total_votes_display, 'result-total');
  }
  if (normalized.updated_display) {
    appendText(root, 'p', normalized.updated_display, 'result-updated');
  }

  if (normalized.options.length === 0) {
    appendText(root, 'p', RESULTS_EMPTY_AGGREGATE_MESSAGE, 'result-empty');
    if (attachPolicyExtras) {
      renderResultPagePolicyExtras(root, { collecting: false });
    }
    syncResultsAggregateRevealPresentation(root, normalized.mode);
    return;
  }

  for (const option of normalized.options) {
    const optionElement = root.ownerDocument.createElement('section');
    optionElement.className = 'result-option';
    appendText(optionElement, 'h2', option.display_label, 'result-label');
    if (option.display_percentage != null && option.display_percentage !== '') {
      appendText(optionElement, 'p', option.display_percentage, 'result-percentage');
    }
    if (option.display_count != null && option.display_count !== '') {
      appendText(optionElement, 'p', option.display_count, 'result-count');
    }
    root.append(optionElement);
  }

  if (attachPolicyExtras) {
    renderResultPagePolicyExtras(root, { collecting: false });
  }
  syncResultsAggregateRevealPresentation(root, normalized.mode);
}

export function renderPublicNotices(root, noticeList) {
  root.replaceChildren();
  const notices = Array.isArray(noticeList?.notices)
    ? noticeList.notices.filter((notice) => notice.notice_type === PUBLIC_NOTICE_TYPE)
    : [];
  root.hidden = notices.length === 0;

  for (const notice of notices) {
    const noticeElement = root.ownerDocument.createElement('article');
    noticeElement.className = 'public-notice';
    appendText(noticeElement, 'p', PUBLIC_RESULTS_PUBLIC_NOTICE_LABEL, 'public-notice-label');
    appendText(noticeElement, 'h2', notice.title, 'public-notice-title');
    appendText(noticeElement, 'p', notice.body, 'public-notice-body');
    appendText(noticeElement, 'p', notice.created_at, 'public-notice-created-at');
    root.append(noticeElement);
  }
}

function mountCreatorLifecyclePanel(
  host,
  {
    pollId,
    demoOnly,
    apiLifecycle,
    search,
    fetchImpl,
    onRefreshResultDisplay,
  },
) {
  if (demoOnly || !apiLifecycle) {
    host.hidden = true;
    host.replaceChildren();
    return;
  }
  if (!parseCreatorManageMode(search)) {
    host.hidden = true;
    host.replaceChildren();
    return;
  }
  const lifecycleState = apiLifecycle;
  renderCreatorLifecycleActions(host, {
    pollId,
    lifecycleState,
    title: undefined,
    fetchImpl,
    flowContext: 'results',
    onTransitionSuccess: onRefreshResultDisplay,
  });
}

function paintResultPageFromPayload(pageContext, result) {
  const {
    pollId,
    root,
    introRoot,
    pageTitle,
    creatorLifecycleHost,
    uiMockState,
    demoOnly,
    search,
    fetchImpl,
    onRefreshResultDisplay,
  } = pageContext;
  const apiLifecycle = getPublicLifecycleState(result);
  if (pageTitle) {
    if (uiMockState === 'cancelled' || apiLifecycle === 'cancelled') {
      pageTitle.textContent = RESULTS_CANCELLED_TITLE;
    } else if (uiMockState === 'unpublished' || apiLifecycle === 'unpublished') {
      pageTitle.textContent = RESULTS_UNPUBLISHED_TITLE;
    } else if (demoOnly) {
      pageTitle.textContent = PUBLIC_RESULTS_DEMO_READONLY_TITLE;
      syncResultsPageBrand(pageTitle.ownerDocument ?? root?.ownerDocument, PUBLIC_RESULTS_DEMO_READONLY_TITLE);
    } else {
      pageTitle.textContent = PUBLIC_RESULTS_PUBLIC_READONLY_TITLE;
      syncResultsPageBrand(
        pageTitle.ownerDocument ?? root?.ownerDocument,
        PUBLIC_RESULTS_PUBLIC_READONLY_TITLE,
      );
    }
    pageTitle.removeAttribute('aria-busy');
    mountQualityFeedbackBadgeNearTitle(
      pageTitle.ownerDocument ?? root?.ownerDocument,
      pageTitle,
      result,
    );
  }
  syncResultsDetailStatusMeta(pageTitle?.ownerDocument ?? root?.ownerDocument, result);
  syncResultsPageShareLinks(pageTitle?.ownerDocument ?? root?.ownerDocument, { pollId });
  if (introRoot) {
    introRoot.hidden =
      uiMockState === 'cancelled' ||
      uiMockState === 'unpublished' ||
      apiLifecycle === 'cancelled' ||
      apiLifecycle === 'unpublished';
    if (!introRoot.hidden) {
      renderResultsReadOnlyIntro(introRoot, pollId);
    } else {
      introRoot.replaceChildren();
    }
  }
  if (creatorLifecycleHost) {
    mountCreatorLifecyclePanel(creatorLifecycleHost, {
      pollId,
      demoOnly,
      apiLifecycle,
      search,
      fetchImpl,
      onRefreshResultDisplay,
    });
  }
  markRegionBusy(root, false);
  const mockApply = applyResultUiMockState(root, result, uiMockState);
  if (!mockApply.terminal) {
    renderResultDisplay(root, mockApply.payload ?? result, {
      attachPolicyExtras: false,
    });
    const displayPayload = mockApply.payload ?? result;
    const collecting =
      uiMockState != null
        ? isCollectingUiMockState(uiMockState)
        : isCollectingResult(displayPayload);
    if (uiMockState && uiMockState !== 'collecting') {
      renderUiMockStatePanel(root, uiMockState);
    }
    renderResultPagePolicyExtras(root, {
      collecting,
      skipFollowPanel:
        uiMockState === 'followed' || uiMockState === 'ineligible',
      skipGlossary: Boolean(uiMockState) || demoOnly,
    });
  } else {
    syncResultsAggregateRevealPresentation(root, null);
  }
}

export function renderResultRefreshFailureNotice(root) {
  const documentObject = root.ownerDocument;
  if (typeof root.querySelector === 'function') {
    root.querySelector('.result-refresh-failure-notice')?.remove();
  }
  const notice = documentObject.createElement('section');
  notice.className = 'result-refresh-failure-notice';
  notice.setAttribute('role', 'status');
  notice.setAttribute('aria-live', 'polite');
  notice.setAttribute('aria-label', PUBLIC_RESULTS_REFRESH_NOTICE_ARIA_LABEL);
  appendText(
    notice,
    'p',
    RESULT_DISPLAY_REFRESH_FAILURE_MESSAGE,
    'result-refresh-failure-message',
  );
  if (typeof root.prepend === 'function') {
    root.prepend(notice);
  } else {
    root.children.unshift(notice);
  }
}

/**
 * Re-fetch result API payload and repaint main display (Phase 58C).
 * @returns {Promise<{ refreshed: boolean }>}
 */
export async function refreshResultPageDisplay(pageContext) {
  const { pollId, demoOnly, root, fetchImpl = globalThis.fetch } = pageContext;
  if (demoOnly) {
    return { refreshed: true };
  }
  try {
    const result = await loadResultDisplay({ pollId, fetchImpl });
    paintResultPageFromPayload(pageContext, result);
    return { refreshed: true };
  } catch {
    if (root) {
      renderResultRefreshFailureNotice(root);
    }
    return { refreshed: false };
  }
}

export function renderResultPageNav(root, pollId) {
  root.replaceChildren();
  renderPublicNav(root);

  if (pollId) {
    const voteLink = root.ownerDocument.createElement('a');
    voteLink.className = 'vote-cta-link';
    voteLink.href = buildPublicVotePath(pollId);
    voteLink.textContent = PUBLIC_CTA_GO_TO_VOTE_PAGE_LABEL;
    root.append(voteLink);
  }
}

function resolveResultsReadonlyTitle(pathname) {
  const pollId = getPollIdFromResultPath(pathname);
  if (pollId && isDemoPollRouteId(pollId)) {
    return PUBLIC_RESULTS_DEMO_READONLY_TITLE;
  }
  return PUBLIC_RESULTS_PUBLIC_READONLY_TITLE;
}

function syncResultsPageBrand(documentObject, title) {
  if (!documentObject || typeof documentObject.querySelector !== 'function') {
    return;
  }
  const brand = documentObject.querySelector('#main-content > p.mvp-brand');
  if (brand) {
    brand.textContent = title;
  }
}

export function syncResultsPageSectionHeadings(
  documentObject,
  windowObject = globalThis.window,
) {
  if (typeof documentObject.getElementById !== 'function') {
    return;
  }
  const readonlyTitle = resolveResultsReadonlyTitle(windowObject?.location?.pathname ?? '');
  const pageTitle = documentObject.getElementById('page-title');
  if (pageTitle && !pageTitle.getAttribute('aria-busy')) {
    pageTitle.textContent = readonlyTitle;
  }
  syncResultsPageBrand(documentObject, readonlyTitle);
}

export function syncResultsPageLeadParagraphs(
  documentObject,
  { demoOnly = false } = {},
) {
  if (typeof documentObject.getElementById !== 'function') {
    return;
  }
  const demoIntro = documentObject.getElementById('results-page-demo-intro');
  if (demoIntro) {
    demoIntro.textContent = demoOnly
      ? PUBLIC_RESULTS_PAGE_DEMO_INTRO_LEAD
      : PUBLIC_RESULTS_PAGE_LIVE_INTRO_LEAD;
  }
}

export function syncResultsOnboardingNavigationHints(documentObject, { pollId } = {}) {
  if (typeof documentObject.getElementById !== 'function' || !pollId) {
    return;
  }
  const navHint = documentObject.getElementById('results-vote-nav-hint');
  if (!navHint || typeof navHint.replaceChildren !== 'function') {
    return;
  }
  navHint.replaceChildren();
  navHint.hidden = false;
  navHint.append(documentObject.createTextNode(PUBLIC_RESULTS_VOTE_NAV_HINT_LEAD));
  const voteLink = documentObject.createElement('a');
  voteLink.href = buildPublicVotePath(pollId);
  voteLink.textContent = PUBLIC_CTA_GO_TO_VOTE_PAGE_LABEL;
  navHint.append(voteLink);
  navHint.append(documentObject.createTextNode(PUBLIC_RESULTS_VOTE_NAV_HINT_TAIL));
}

export function syncResultsPageOnboardingCopy(
  documentObject,
  { demoOnly = false, pollId = null, windowObject = globalThis.window } = {},
) {
  syncResultsPageSectionHeadings(documentObject, windowObject);
  syncResultsPageLeadParagraphs(documentObject, { demoOnly });
  syncResultsOnboardingNavigationHints(documentObject, { pollId });
}

export async function bootstrapResultPage({
  windowObject = globalThis.window,
  documentObject = globalThis.document,
  fetchImpl = globalThis.fetch,
} = {}) {
  const pollId = getPollIdFromResultPath(windowObject.location.pathname);
  const root = documentObject.getElementById('result-display');
  const introRoot = documentObject.getElementById('results-intro');
  const publicNoticesRoot = documentObject.getElementById('public-notices');
  const publicGovernanceEventsRoot = documentObject.getElementById(
    'public-governance-events',
  );
  const pageTitle = documentObject.getElementById('page-title');
  const errorPanel = documentObject.getElementById('error-panel');
  const bottomNav = documentObject.getElementById('bottom-nav');
  const statePreviewLinks = documentObject.getElementById('result-state-preview-links');
  const creatorLifecycleHost = documentObject.getElementById('creator-lifecycle-host');
  if (!root) {
    return;
  }

  mountSiteChrome(documentObject);

  const demoChromeAllowed = isPublicDemoChromeAllowed(
    windowObject.location?.hostname,
  );
  const uiMockState = demoChromeAllowed
    ? parseUiMockState(windowObject.location.search)
    : null;
  mountUiMockPreviewChrome(documentObject, uiMockState);

  const showRouteError = (heading, body) => {
    if (pageTitle) {
      pageTitle.textContent = heading;
      mountQualityFeedbackBadgeNearTitle(documentObject, pageTitle, {});
    }
    syncResultsDetailStatusMeta(documentObject, null);
    syncResultsPageShareLinks(documentObject);
    if (introRoot) {
      introRoot.hidden = true;
      introRoot.replaceChildren();
    }
    if (errorPanel) {
      renderPublicErrorPanel(errorPanel, {
        title: heading,
        message: body,
        showNav: true,
      });
      errorPanel.hidden = false;
    }
    root.replaceChildren();
    const fallback = root.ownerDocument.createElement('p');
    fallback.textContent = body;
    root.append(fallback);
    if (bottomNav) {
      renderResultPageNav(bottomNav, null);
    }
  };

  if (!pollId) {
    showRouteError(
      '無法開啟結果頁',
      '網址缺少問卷識別碼，請從建立問卷頁或投票頁取得正確連結。',
    );
    return;
  }

  if (!isPublicMvpPagePollId(pollId)) {
    showRouteError(
      '無法開啟結果頁',
      '網址中的問卷識別碼格式不正確，請確認連結是否完整。',
    );
    return;
  }

  const demoOnly = isDemoPollRouteId(pollId);
  syncResultsPageOnboardingCopy(documentObject, { demoOnly, pollId, windowObject });
  if (statePreviewLinks) {
    renderResultUiStatePreviewLinks(statePreviewLinks, pollId);
    statePreviewLinks.hidden = false;
  }

  if (pageTitle) {
    pageTitle.textContent = RESULT_PAGE_LOADING_MESSAGE;
    pageTitle.setAttribute('aria-busy', 'true');
  }
  root.replaceChildren();
  const loading = root.ownerDocument.createElement('p');
  loading.textContent = RESULT_PAGE_LOADING_MESSAGE;
  root.append(loading);
  markRegionBusy(root, true);

  try {
    const result = demoOnly
      ? getDemoCollectingResultPayload()
      : await loadResultDisplay({ pollId, fetchImpl });
    if (errorPanel) {
      errorPanel.hidden = true;
      errorPanel.replaceChildren();
    }
    const pageContext = {
      pollId,
      root,
      introRoot,
      pageTitle,
      creatorLifecycleHost,
      uiMockState,
      demoOnly,
      search: windowObject.location.search,
      fetchImpl,
      onRefreshResultDisplay: null,
    };
    pageContext.onRefreshResultDisplay = () => refreshResultPageDisplay(pageContext);
    paintResultPageFromPayload(pageContext, result);
  } catch (error) {
    const body = resolvePublicErrorUserMessage(
      error,
      SAFE_LOAD_FAILURE_MESSAGE,
      RESULT_PAGE_LOAD_USER_MESSAGES,
    );
    showRouteError(PUBLIC_RESULTS_PAGE_LOAD_ERROR_TITLE, body);
    return;
  }

  if (publicNoticesRoot) {
    if (demoOnly) {
      renderPublicNotices(publicNoticesRoot, { notices: [] });
    } else {
      try {
        const notices = await loadPublicNotices({ pollId, fetchImpl });
        renderPublicNotices(publicNoticesRoot, notices);
      } catch {
        renderPublicNotices(publicNoticesRoot, { notices: [] });
      }
    }
  }

  if (publicGovernanceEventsRoot) {
    if (demoOnly) {
      renderPublicGovernanceEvents(publicGovernanceEventsRoot, { events: [] });
    } else {
      try {
        const events = await loadPublicGovernanceEvents({ pollId, fetchImpl });
        renderPublicGovernanceEvents(publicGovernanceEventsRoot, events);
      } catch {
        renderPublicGovernanceEvents(publicGovernanceEventsRoot, { events: [] });
      }
    }
  }

  if (bottomNav) {
    renderResultPageNav(bottomNav, pollId);
    const myPolls = bottomNav.ownerDocument.createElement('a');
    myPolls.className = 'mvp-action-link';
    myPolls.href = '/my-polls?nav=logged-in-mock';
    myPolls.textContent = PUBLIC_CTA_MY_POLLS_LABEL;
    bottomNav.append(myPolls);
  }
}

if (typeof window !== 'undefined' && typeof document !== 'undefined') {
  void bootstrapResultPage();
}
