const GOVERNANCE_RULE_LABELS = {
  admin_typo_correction: '管理員錯字更正',
  emergency_safety: '緊急安全權',
  community_report_jury: '社群檢舉陪審',
};

const GOVERNANCE_ACTION_LABELS = {
  applied: '已套用',
  poll_hidden: '問卷已隱藏',
  poll_restored: '問卷已恢復',
  upheld: '檢舉成立',
  rejected: '檢舉不成立',
};

export function labelGovernanceRuleCode(ruleCode) {
  return GOVERNANCE_RULE_LABELS[ruleCode] ?? ruleCode;
}

export function labelGovernanceActionCode(actionCode) {
  return GOVERNANCE_ACTION_LABELS[actionCode] ?? actionCode;
}

export async function loadPublicGovernanceEvents({
  pollId,
  fetchImpl = globalThis.fetch,
} = {}) {
  const path = pollId
    ? `/polls/${encodeURIComponent(pollId)}/governance-events`
    : '/governance-events';
  const response = await fetchImpl(path, {
    method: 'GET',
    credentials: 'omit',
    cache: 'no-store',
  });
  if (!response.ok) {
    throw new Error('Unable to load governance events');
  }
  return response.json();
}

export function renderPublicGovernanceEvents(root, eventList) {
  root.replaceChildren();
  const events = Array.isArray(eventList?.events) ? eventList.events : [];
  if (events.length === 0) {
    const empty = root.ownerDocument.createElement('p');
    empty.className = 'mvp-meta';
    empty.textContent = '目前沒有可公開的治理事件。';
    root.append(empty);
    root.hidden = false;
    return;
  }

  root.hidden = false;
  for (const event of events) {
    const article = root.ownerDocument.createElement('article');
    article.className = 'governance-event';
    appendText(
      article,
      'p',
      labelGovernanceRuleCode(event.rule_code),
      'governance-event-rule',
    );
    appendText(
      article,
      'p',
      labelGovernanceActionCode(event.action_code),
      'governance-event-action',
    );
    appendText(article, 'p', String(event.poll_id ?? ''), 'governance-event-poll');
    appendText(
      article,
      'p',
      String(event.occurred_at ?? ''),
      'governance-event-occurred-at',
    );
    if (event.is_emergency) {
      appendText(article, 'p', '緊急權', 'governance-event-emergency');
    }
    root.append(article);
  }
}

function appendText(parent, tagName, text, className) {
  const element = parent.ownerDocument.createElement(tagName);
  element.className = className;
  element.textContent = text;
  parent.append(element);
}

export async function bootstrapGovernancePage({
  documentObject = globalThis.document,
  fetchImpl = globalThis.fetch,
} = {}) {
  const root = documentObject.getElementById('governance-event-list');
  if (!root) {
    return;
  }
  try {
    const eventList = await loadPublicGovernanceEvents({ fetchImpl });
    renderPublicGovernanceEvents(root, eventList);
  } catch {
    renderPublicGovernanceEvents(root, { events: [] });
    const empty = root.querySelector('.mvp-meta');
    if (empty) {
      empty.textContent = '治理日誌暫時無法載入。';
    }
  }
}

if (typeof document !== 'undefined') {
  void bootstrapGovernancePage();
}
