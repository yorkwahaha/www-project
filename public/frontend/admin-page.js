// Admin correction console (read + blind decision + apply).
// The admin bearer token lives only in this module's memory for the
// current page view. It is never written to storage, cookies, or URLs,
// and is cleared on pagehide. All API output is rendered via textContent.
// Blindness is enforced by the API: review context never exposes another
// admin's decision before finalization, and this page only renders the
// decision summary once the server reports a finalized state.

let adminToken = '';

export function setAdminToken(token) {
  adminToken = String(token ?? '');
}

export function clearAdminToken() {
  adminToken = '';
}

function authHeaders(extra = {}) {
  return { Authorization: `Bearer ${adminToken}`, ...extra };
}

export async function loadCorrectionAudit({ fetchImpl = globalThis.fetch } = {}) {
  const response = await fetchImpl('/admin/correction-audit', {
    method: 'GET',
    credentials: 'omit',
    cache: 'no-store',
    headers: authHeaders(),
  });
  if (!response.ok) {
    throw new Error('Unable to load correction audit');
  }
  return response.json();
}

export async function loadReviewContext(requestId, { fetchImpl = globalThis.fetch } = {}) {
  const response = await fetchImpl(
    `/admin/correction-requests/${encodeURIComponent(requestId)}/review-context`,
    {
      method: 'GET',
      credentials: 'omit',
      cache: 'no-store',
      headers: authHeaders(),
    },
  );
  if (!response.ok) {
    throw new Error('Unable to load review context');
  }
  return response.json();
}

export async function submitCorrectionDecision(
  requestId,
  { decision, reasonCode, reasonText } = {},
  { fetchImpl = globalThis.fetch } = {},
) {
  const body = { decision, reason_code: reasonCode };
  if (reasonText) {
    body.reason_text = reasonText;
  }
  const response = await fetchImpl(
    `/admin/correction-requests/${encodeURIComponent(requestId)}/decisions`,
    {
      method: 'POST',
      credentials: 'omit',
      cache: 'no-store',
      headers: authHeaders({ 'Content-Type': 'application/json' }),
      body: JSON.stringify(body),
    },
  );
  if (!response.ok) {
    throw new Error('Unable to submit decision');
  }
  return response.json();
}

export async function applyCorrection(
  requestId,
  { suspended = false } = {},
  { fetchImpl = globalThis.fetch } = {},
) {
  const path = suspended
    ? `/admin/suspended-correction-requests/${encodeURIComponent(requestId)}/apply`
    : `/admin/correction-requests/${encodeURIComponent(requestId)}/apply`;
  const response = await fetchImpl(path, {
    method: 'POST',
    credentials: 'omit',
    cache: 'no-store',
    headers: authHeaders(),
  });
  if (!response.ok) {
    throw new Error('Unable to apply correction');
  }
  return response.json();
}

export async function createCorrectionRequest(
  {
    pollId,
    correctionTargetField,
    correctionTargetId,
    proposedText,
    reason,
    suspended = false,
  } = {},
  { fetchImpl = globalThis.fetch } = {},
) {
  const path = suspended
    ? '/admin/suspended-correction-requests'
    : '/admin/correction-requests';
  const body = {
    poll_id: pollId,
    correction_target_field: correctionTargetField,
    proposed_text: proposedText,
    reason,
  };
  if (correctionTargetId) {
    body.correction_target_id = correctionTargetId;
  }
  const response = await fetchImpl(path, {
    method: 'POST',
    credentials: 'omit',
    cache: 'no-store',
    headers: authHeaders({ 'Content-Type': 'application/json' }),
    body: JSON.stringify(body),
  });
  if (!response.ok) {
    throw new Error('Unable to create correction request');
  }
  return response.json();
}

export async function revokeUserSessions(
  { userId, reasonCode } = {},
  { fetchImpl = globalThis.fetch } = {},
) {
  const response = await fetchImpl(
    `/admin/users/${encodeURIComponent(userId ?? '')}/revoke-sessions`,
    {
      method: 'POST',
      credentials: 'omit',
      cache: 'no-store',
      headers: authHeaders({ 'Content-Type': 'application/json' }),
      body: JSON.stringify({ reason_code: reasonCode }),
    },
  );
  if (!response.ok) {
    throw new Error('Unable to revoke user sessions');
  }
  return response.json();
}

export async function listAbuseCases(
  { status } = {},
  { fetchImpl = globalThis.fetch } = {},
) {
  const query = status ? `?status=${encodeURIComponent(status)}` : '';
  const response = await fetchImpl(`/admin/abuse-cases${query}`, {
    credentials: 'omit',
    cache: 'no-store',
    headers: authHeaders(),
  });
  if (!response.ok) {
    throw new Error('Unable to load abuse cases');
  }
  return response.json();
}

export async function createAbuseCase(payload, { fetchImpl = globalThis.fetch } = {}) {
  const response = await fetchImpl('/admin/abuse-cases', {
    method: 'POST',
    credentials: 'omit',
    cache: 'no-store',
    headers: authHeaders({ 'Content-Type': 'application/json' }),
    body: JSON.stringify(payload),
  });
  if (!response.ok) {
    throw new Error('Unable to create abuse case');
  }
  return response.json();
}

export async function getAbuseCase(caseId, { fetchImpl = globalThis.fetch } = {}) {
  const response = await fetchImpl(
    `/admin/abuse-cases/${encodeURIComponent(caseId)}`,
    {
      credentials: 'omit',
      cache: 'no-store',
      headers: authHeaders(),
    },
  );
  if (!response.ok) {
    throw new Error('Unable to load abuse case');
  }
  return response.json();
}

export async function recordAbuseCaseAction(
  caseId,
  payload,
  { fetchImpl = globalThis.fetch } = {},
) {
  const response = await fetchImpl(
    `/admin/abuse-cases/${encodeURIComponent(caseId)}/actions`,
    {
      method: 'POST',
      credentials: 'omit',
      cache: 'no-store',
      headers: authHeaders({ 'Content-Type': 'application/json' }),
      body: JSON.stringify(payload),
    },
  );
  if (!response.ok) {
    throw new Error('Unable to record abuse case action');
  }
  return response.json();
}

export function renderCorrectionAudit(root, auditList, { onReview } = {}) {
  root.replaceChildren();
  const items = Array.isArray(auditList?.items) ? auditList.items : [];
  if (items.length === 0) {
    const empty = root.ownerDocument.createElement('p');
    empty.className = 'mvp-meta';
    empty.textContent = '目前沒有更正稽核項目。';
    root.append(empty);
    root.hidden = false;
    return;
  }

  root.hidden = false;
  for (const item of items) {
    const article = root.ownerDocument.createElement('article');
    article.className = 'governance-event';
    appendText(article, 'p', String(item.request_status ?? ''), 'governance-event-action');
    appendText(article, 'p', String(item.poll_id ?? ''), 'governance-event-poll');
    appendText(article, 'p', String(item.request_id ?? ''), 'governance-event-rule');
    appendText(
      article,
      'p',
      String(item.correction_target_field ?? ''),
      'governance-event-rule',
    );
    appendText(article, 'p', String(item.submitted_at ?? ''), 'governance-event-occurred-at');
    appendText(article, 'p', String(item.valid_until ?? ''), 'governance-event-occurred-at');
    if (item.has_public_notice) {
      appendText(article, 'p', '已有公開通知', 'governance-event-emergency');
    }
    if (onReview && (item.request_status === 'pending' || item.request_status === 'approved')) {
      const button = root.ownerDocument.createElement('button');
      button.type = 'button';
      button.textContent = '檢視 / 審查';
      button.addEventListener('click', () => onReview(item.request_id));
      article.append(button);
    }
    root.append(article);
  }
}

export function renderReviewContext(panel, context, { onApply } = {}) {
  panel.replaceChildren();
  const doc = panel.ownerDocument;
  panel.hidden = false;

  appendText(panel, 'p', `狀態：${context.request_status ?? ''}`, 'governance-event-action');
  appendText(panel, 'p', `問卷狀態：${context.poll_status ?? ''}`, 'governance-event-poll');
  appendText(
    panel,
    'p',
    `更正欄位：${context.correction_target_field ?? ''}`,
    'governance-event-rule',
  );
  appendText(panel, 'p', `原文：${context.original_text ?? ''}`, 'governance-event-rule');
  appendText(panel, 'p', `提議：${context.proposed_text ?? ''}`, 'governance-event-rule');
  appendText(panel, 'p', `有效至：${context.valid_until ?? ''}`, 'governance-event-occurred-at');

  const summary = context.decision_summary;
  if (summary && summary.is_finalized === true) {
    appendText(
      panel,
      'p',
      `決定彙總：同意 ${summary.approve_count ?? 0}、不同意 ${summary.reject_count ?? 0}`,
      'governance-event-action',
    );
  } else {
    appendText(panel, 'p', '決定彙總：尚未定案（盲審中）', 'governance-event-action');
  }

  if (onApply && context.request_status === 'approved') {
    const applyButton = doc.createElement('button');
    applyButton.type = 'button';
    applyButton.textContent = '套用更正';
    applyButton.addEventListener('click', () => onApply(context));
    panel.append(applyButton);
  }
}

function appendText(parent, tagName, text, className) {
  const element = parent.ownerDocument.createElement(tagName);
  element.className = className;
  element.textContent = text;
  parent.append(element);
}

export async function bootstrapAdminPage({
  documentObject = globalThis.document,
  fetchImpl = globalThis.fetch,
} = {}) {
  const form = documentObject.getElementById('admin-token-form');
  const input = documentObject.getElementById('admin-token-input');
  const status = documentObject.getElementById('admin-status');
  const list = documentObject.getElementById('admin-audit-list');
  const panel = documentObject.getElementById('admin-review-panel');
  const decisionForm = documentObject.getElementById('admin-decision-form');
  if (!form || !input || !status || !list) {
    return;
  }

  const view = documentObject.defaultView;
  view?.addEventListener('pagehide', () => {
    clearAdminToken();
    input.value = '';
  });

  let currentRequestId = '';
  let currentContext = null;

  async function refreshList() {
    const auditList = await loadCorrectionAudit({ fetchImpl });
    renderCorrectionAudit(list, auditList, { onReview: (id) => void openReview(id) });
  }

  async function openReview(requestId) {
    currentRequestId = requestId;
    status.textContent = '載入審查內容…';
    try {
      currentContext = await loadReviewContext(requestId, { fetchImpl });
      if (panel) {
        renderReviewContext(panel, currentContext, {
          onApply: (context) => void handleApply(context),
        });
      }
      if (decisionForm) {
        decisionForm.hidden = !(
          currentContext.request_status === 'pending' && !currentContext.viewer_has_submitted
        );
      }
      status.textContent = '';
    } catch {
      status.textContent = '無法載入審查內容。';
    }
  }

  async function handleApply(context) {
    status.textContent = '套用中…';
    try {
      await applyCorrection(context.request_id, {
        suspended: context.poll_status === 'correction_pending',
      }, { fetchImpl });
      status.textContent = '已套用。';
      await refreshList();
    } catch {
      status.textContent = '套用失敗，問卷未變更。';
    }
  }

  form.addEventListener('submit', async (event) => {
    event.preventDefault();
    setAdminToken(input.value);
    status.textContent = '載入中…';
    try {
      await refreshList();
      status.textContent = '';
    } catch {
      list.replaceChildren();
      list.hidden = true;
      status.textContent = '無法載入稽核佇列，請確認憑證後再試。';
    }
  });

  const createForm = documentObject.getElementById('admin-create-form');
  createForm?.addEventListener('submit', async (event) => {
    event.preventDefault();
    const read = (id) => documentObject.getElementById(id)?.value?.trim() ?? '';
    status.textContent = '建立中…';
    try {
      const created = await createCorrectionRequest(
        {
          pollId: read('admin-create-poll-id'),
          correctionTargetField: read('admin-create-target-field') || 'title',
          correctionTargetId: read('admin-create-target-id'),
          proposedText: read('admin-create-proposed-text'),
          reason: read('admin-create-reason'),
          suspended: Boolean(documentObject.getElementById('admin-create-suspended')?.checked),
        },
        { fetchImpl },
      );
      status.textContent = `已建立申請：${created.request_id ?? ''}`;
      await refreshList();
    } catch {
      status.textContent = '建立失敗，請確認問卷 ID 與更正內容後再試。';
    }
  });

  const revokeForm = documentObject.getElementById('admin-revoke-form');
  revokeForm?.addEventListener('submit', async (event) => {
    event.preventDefault();
    const read = (id) => documentObject.getElementById(id)?.value?.trim() ?? '';
    const userId = read('admin-revoke-user-id');
    const reasonCode = read('admin-revoke-reason-code');
    if (!userId || !reasonCode) {
      status.textContent = '請填寫使用者 ID 與理由代碼。';
      return;
    }
    status.textContent = '撤銷中…';
    try {
      const result = await revokeUserSessions(
        { userId, reasonCode },
        { fetchImpl },
      );
      status.textContent = `已撤銷該使用者 ${result?.revoked_count ?? 0} 個登入工作階段（需要 user:write 權限）。`;
    } catch {
      status.textContent = '撤銷失敗，請確認憑證權限（user:write）與使用者 ID 後再試。';
    }
  });

  const abuseList = documentObject.getElementById('admin-abuse-cases');
  const abuseDetail = documentObject.getElementById('admin-abuse-detail');
  async function refreshAbuseList() {
    if (!abuseList) {
      return;
    }
    try {
      const result = await listAbuseCases({}, { fetchImpl });
      abuseList.replaceChildren();
      const cases = Array.isArray(result?.cases) ? result.cases : [];
      if (cases.length === 0) {
        const empty = documentObject.createElement('li');
        empty.textContent = '目前沒有審查案件。';
        abuseList.appendChild(empty);
        return;
      }
      for (const abuseCase of cases) {
        const item = documentObject.createElement('li');
        const label = documentObject.createElement('span');
        label.textContent =
          `${abuseCase.case_type} · ${abuseCase.status} · ` +
          `${String(abuseCase.created_at ?? '').slice(0, 16).replace('T', ' ')} · ` +
          `${abuseCase.summary ?? ''}`;
        item.appendChild(label);
        const viewButton = documentObject.createElement('button');
        viewButton.type = 'button';
        viewButton.textContent = '檢視';
        viewButton.addEventListener('click', async () => {
          try {
            const detail = await getAbuseCase(abuseCase.case_id, { fetchImpl });
            if (abuseDetail) {
              abuseDetail.textContent =
                `案件 ${String(detail.case?.case_id ?? abuseCase.case_id).slice(0, 8)}… ` +
                `狀態 ${detail.case?.status ?? ''}，處置紀錄 ${detail.actions?.length ?? 0} 筆，` +
                `稽核事件 ${detail.event_ids?.length ?? 0} 筆。`;
            }
            const caseIdInput = documentObject.getElementById('admin-abuse-action-case-id');
            if (caseIdInput) {
              caseIdInput.value = abuseCase.case_id;
            }
            const actionForm = documentObject.getElementById('admin-abuse-action-form');
            if (actionForm) {
              actionForm.hidden = false;
            }
          } catch {
            if (abuseDetail) {
              abuseDetail.textContent = '無法載入案件明細，請確認憑證（abuse:read）後再試。';
            }
          }
        });
        item.appendChild(viewButton);
        abuseList.appendChild(item);
      }
    } catch {
      if (abuseDetail) {
        abuseDetail.textContent = '無法載入案件佇列，請確認憑證（abuse:read）後再試。';
      }
    }
  }
  documentObject.getElementById('admin-abuse-refresh')?.addEventListener('click', () => {
    void refreshAbuseList();
  });

  const abuseCreateForm = documentObject.getElementById('admin-abuse-create-form');
  abuseCreateForm?.addEventListener('submit', async (event) => {
    event.preventDefault();
    const read = (id) => documentObject.getElementById(id)?.value?.trim() ?? '';
    status.textContent = '建立案件中…';
    try {
      const eventIds = read('admin-abuse-create-event-ids')
        .split(',')
        .map((value) => value.trim())
        .filter(Boolean);
      const payload = {
        case_type: read('admin-abuse-create-type'),
        target_type: read('admin-abuse-create-target-type'),
        summary: read('admin-abuse-create-summary'),
      };
      const targetId = read('admin-abuse-create-target-id');
      if (targetId) payload.target_id = targetId;
      const pollId = read('admin-abuse-create-poll-id');
      if (pollId) payload.poll_id = pollId;
      if (eventIds.length > 0) payload.event_ids = eventIds;
      const created = await createAbuseCase(payload, { fetchImpl });
      status.textContent = `已建立案件：${created.case_id ?? ''}`;
      await refreshAbuseList();
    } catch {
      status.textContent = '建立案件失敗，請確認欄位與憑證（abuse:write）後再試。';
    }
  });

  const abuseActionForm = documentObject.getElementById('admin-abuse-action-form');
  abuseActionForm?.addEventListener('submit', async (event) => {
    event.preventDefault();
    const read = (id) => documentObject.getElementById(id)?.value?.trim() ?? '';
    const caseId = read('admin-abuse-action-case-id');
    if (!caseId) {
      status.textContent = '請先檢視一個案件再記錄處置。';
      return;
    }
    status.textContent = '記錄處置中…';
    try {
      const payload = {
        action_type: read('admin-abuse-action-type'),
        reason_code: read('admin-abuse-action-reason-code'),
        reason_text: read('admin-abuse-action-reason-text'),
      };
      const assigned = read('admin-abuse-action-assigned');
      if (assigned) payload.assigned_admin_id = assigned;
      const result = await recordAbuseCaseAction(caseId, payload, { fetchImpl });
      status.textContent = `已記錄處置，案件狀態：${result.status ?? ''}`;
      await refreshAbuseList();
    } catch {
      status.textContent = '記錄處置失敗，請確認案件狀態與憑證（abuse:write）後再試。';
    }
  });

  decisionForm?.addEventListener('submit', async (event) => {
    event.preventDefault();
    if (!currentRequestId) {
      return;
    }
    const decision = documentObject.querySelector('input[name="admin-decision"]:checked')?.value;
    const reasonCode = documentObject.getElementById('admin-reason-code')?.value?.trim();
    const reasonText = documentObject.getElementById('admin-reason-text')?.value?.trim();
    if (!decision || !reasonCode) {
      status.textContent = '請選擇決定並填寫理由代碼。';
      return;
    }
    status.textContent = '提交中…';
    try {
      await submitCorrectionDecision(
        currentRequestId,
        { decision, reasonCode, reasonText },
        { fetchImpl },
      );
      status.textContent = '決定已提交。';
      await openReview(currentRequestId);
      await refreshList();
    } catch {
      status.textContent = '提交失敗，請再試一次。';
    }
  });
}

if (typeof document !== 'undefined') {
  void bootstrapAdminPage();
}
