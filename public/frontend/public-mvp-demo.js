/**
 * Retained after batch 14C demo retirement: the legacy ?live=1 parser
 * (accepted for old links; pages no longer gate on it) and the result-page
 * ui_state preview links (demo-only, bannered; retirement tracked as 14D).
 * Demo slug/fake-payload helpers were removed in 14C.
 */

import {
  PUBLIC_DEMO_UI_STATE_PREVIEW_ARIA_LABEL,
  PUBLIC_DEMO_UI_STATE_PREVIEW_LEAD,
  PUBLIC_POLL_LIFECYCLE_CANCELLED_STATUS_LABEL,
  PUBLIC_POLL_LIFECYCLE_COLLECTING_STATUS_LABEL,
  PUBLIC_POLL_LIFECYCLE_LOCKED_STATUS_LABEL,
  PUBLIC_POLL_LIFECYCLE_POST_LOCK_STATUS_LABEL,
  PUBLIC_POLL_LIFECYCLE_REVEALED_STATUS_LABEL,
  PUBLIC_POLL_LIFECYCLE_UNPUBLISHED_STATUS_LABEL,
  buildPublicResultPath,
  buildPublicVotePath,
} from './public-mvp-ui.js';


export function parseLiveApiMode(search = '') {
  const rawSearch =
    typeof search === 'string' && search.length > 0
      ? search.startsWith('?')
        ? search
        : `?${search}`
      : '';
  return new URLSearchParams(rawSearch).get('live') === '1';
}





export { buildPublicResultPath, buildPublicVotePath };






export const RESULT_UI_STATE_PREVIEW_LINKS = [
  { uiState: 'collecting', label: PUBLIC_POLL_LIFECYCLE_COLLECTING_STATUS_LABEL },
  { uiState: 'revealed', label: PUBLIC_POLL_LIFECYCLE_REVEALED_STATUS_LABEL },
  { uiState: 'locked', label: PUBLIC_POLL_LIFECYCLE_LOCKED_STATUS_LABEL },
  { uiState: 'post_lock', label: PUBLIC_POLL_LIFECYCLE_POST_LOCK_STATUS_LABEL },
  { uiState: 'cancelled', label: PUBLIC_POLL_LIFECYCLE_CANCELLED_STATUS_LABEL },
  {
    uiState: 'unpublished',
    label: PUBLIC_POLL_LIFECYCLE_UNPUBLISHED_STATUS_LABEL,
  },
];

export function renderResultUiStatePreviewLinks(root, pollId) {
  root.replaceChildren();
  const doc = root.ownerDocument;
  const wrap = doc.createElement('div');
  wrap.className = 'mvp-preview-links-block';
  wrap.setAttribute('role', 'navigation');
  wrap.setAttribute('aria-label', PUBLIC_DEMO_UI_STATE_PREVIEW_ARIA_LABEL);

  const lead = doc.createElement('p');
  lead.className = 'mvp-meta';
  lead.textContent = PUBLIC_DEMO_UI_STATE_PREVIEW_LEAD;
  wrap.append(lead);

  const list = doc.createElement('ul');
  list.className = 'mvp-preview-links';

  for (const item of RESULT_UI_STATE_PREVIEW_LINKS) {
    const li = doc.createElement('li');
    const a = doc.createElement('a');
    const href = item.uiState
      ? `${buildPublicResultPath(pollId)}?ui_state=${encodeURIComponent(item.uiState)}`
      : buildPublicResultPath(pollId);
    a.href = href;
    a.textContent = item.label;
    li.append(a);
    list.append(li);
  }
  wrap.append(list);
  root.append(wrap);
  return wrap;
}
