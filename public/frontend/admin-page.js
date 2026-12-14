// Minimal read-only admin correction-audit page.
// The admin bearer token lives only in this module's memory for the
// current page view. It is never written to storage, cookies, or URLs,
// and is cleared on pagehide. All API output is rendered via textContent.

let adminToken = '';

export function setAdminToken(token) {
  adminToken = String(token ?? '');
}

export function clearAdminToken() {
  adminToken = '';
}

export async function loadCorrectionAudit({ token, fetchImpl = globalThis.fetch } = {}) {
  const effectiveToken = token ?? adminToken;
  const response = await fetchImpl('/admin/correction-audit', {
    method: 'GET',
    credentials: 'omit',
    cache: 'no-store',
    headers: { Authorization: `Bearer ${effectiveToken}` },
  });
  if (!response.ok) {
    throw new Error('Unable to load correction audit');
  }
  return response.json();
}

export function renderCorrectionAudit(root, auditList) {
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
    root.append(article);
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
  if (!form || !input || !status || !list) {
    return;
  }

  const view = documentObject.defaultView;
  view?.addEventListener('pagehide', () => {
    clearAdminToken();
    input.value = '';
  });

  form.addEventListener('submit', async (event) => {
    event.preventDefault();
    setAdminToken(input.value);
    status.textContent = '載入中…';
    try {
      const auditList = await loadCorrectionAudit({ fetchImpl });
      renderCorrectionAudit(list, auditList);
      status.textContent = '';
    } catch {
      list.replaceChildren();
      list.hidden = true;
      status.textContent = '無法載入稽核佇列，請確認憑證後再試。';
    }
  });
}

if (typeof document !== 'undefined') {
  void bootstrapAdminPage();
}
