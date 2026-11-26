import { isPublicDemoChromeAllowed } from './public-mvp-ui.js';
import { POLL_REPORT_REASON_OPTIONS } from './poll-report.js';
import { fetchJuryAssignment, mountPollJury } from './poll-jury.js';

export const JURY_PAGE_LIST_HEADING = '待審理案件';
export const JURY_PAGE_LIST_EMPTY_MESSAGE = '目前沒有待處理的陪審案件。';
export const JURY_PAGE_AUTH_REQUIRED_MESSAGE = '請先登入以查看陪審案件。';
export const JURY_PAGE_HEARING_AUTH_REQUIRED_MESSAGE = '請先登入以進行陪審判定。';
export const JURY_PAGE_UNASSIGNED_TITLE = '目前未被指派為本案陪審員。';
export const JURY_PAGE_UNASSIGNED_NOTE = '你不是本題的陪審成員，無待處理的判定。';
export const JURY_PAGE_INVALID_ID_MESSAGE = '問卷識別碼格式不正確。';
export const JURY_PAGE_LOAD_ERROR_MESSAGE = '目前無法載入陪審案件，請稍後再試。';

function reasonLabel(reasonCode) {
  return (
    POLL_REPORT_REASON_OPTIONS.find((item) => item.code === reasonCode)?.label ??
    reasonCode
  );
}

function demoHeaders(userId, hostname) {
  const headers = {
    'Content-Type': 'application/json',
  };
  if (
    typeof userId === 'string' &&
    userId.trim() !== '' &&
    isPublicDemoChromeAllowed(hostname)
  ) {
    headers['X-User-Id'] = userId;
  }
  return headers;
}

export async function fetchUserJuryAssignments({
  userId,
  fetchImpl = globalThis.fetch,
  hostname = globalThis.location?.hostname,
} = {}) {
  let response;
  try {
    response = await fetchImpl('/jury-assignments', {
      method: 'GET',
      headers: demoHeaders(userId, hostname),
      credentials: 'same-origin',
    });
  } catch {
    const error = new Error(JURY_PAGE_LOAD_ERROR_MESSAGE);
    error.status = 0;
    throw error;
  }
  if (response.status === 401) {
    const error = new Error('AUTH_REQUIRED');
    error.status = 401;
    throw error;
  }
  if (!response.ok) {
    const error = new Error(JURY_PAGE_LOAD_ERROR_MESSAGE);
    error.status = response.status;
    throw error;
  }
  return response.json();
}

export async function fetchPollContext({
  pollId,
  userId,
  fetchImpl = globalThis.fetch,
  hostname = globalThis.location?.hostname,
} = {}) {
  let response;
  try {
    response = await fetchImpl(`/polls/${encodeURIComponent(pollId)}`, {
      method: 'GET',
      headers: demoHeaders(userId, hostname),
      credentials: 'same-origin',
    });
  } catch {
    const error = new Error(JURY_PAGE_LOAD_ERROR_MESSAGE);
    error.status = 0;
    throw error;
  }
  if (response.status === 401) {
    const error = new Error('AUTH_REQUIRED');
    error.status = 401;
    throw error;
  }
  if (!response.ok) {
    const error = new Error(JURY_PAGE_LOAD_ERROR_MESSAGE);
    error.status = response.status;
    throw error;
  }
  return response.json();
}

export function mountJuryPage(
  root,
  {
    pathname = globalThis.location?.pathname ?? '/jury',
    userId = '',
    fetchImpl = globalThis.fetch,
    hostname = globalThis.location?.hostname,
  } = {},
) {
  if (!root) return null;
  const doc = root.ownerDocument;
  root.replaceChildren();

  const hearingMatch = pathname.match(/^\/jury\/([^/]+)$/);
  if (hearingMatch) {
    const pollId = hearingMatch[1];
    void renderHearingView(pollId);
  } else {
    void renderListView();
  }

  return root;

  async function renderListView() {
    root.replaceChildren();
    const loading = doc.createElement('p');
    loading.className = 'mvp-meta';
    loading.textContent = '載入待審理案件中…';
    root.append(loading);

    try {
      const data = await fetchUserJuryAssignments({ userId, fetchImpl, hostname });
      root.replaceChildren();

      const heading = doc.createElement('h2');
      heading.className = 'mvp-jury-list-heading';
      heading.textContent = JURY_PAGE_LIST_HEADING;
      root.append(heading);

      const assignments = Array.isArray(data) ? data : data?.assignments ?? [];
      if (assignments.length === 0) {
        const empty = doc.createElement('p');
        empty.className = 'mvp-empty-state';
        empty.textContent = JURY_PAGE_LIST_EMPTY_MESSAGE;
        root.append(empty);
        return;
      }

      const list = doc.createElement('div');
      list.className = 'mvp-jury-cards-list';
      for (const item of assignments) {
        const card = doc.createElement('article');
        card.className = 'mvp-card mvp-jury-card';

        const title = doc.createElement('h3');
        const link = doc.createElement('a');
        link.href = `/jury/${encodeURIComponent(item.poll_id)}`;
        link.textContent = item.title;
        title.append(link);

        const reason = doc.createElement('p');
        reason.className = 'mvp-meta';
        reason.textContent = `檢舉理由：${reasonLabel(item.reason_code)}`;

        const action = doc.createElement('div');
        action.className = 'mvp-card-action';
        const enterBtn = doc.createElement('a');
        enterBtn.href = `/jury/${encodeURIComponent(item.poll_id)}`;
        enterBtn.className = 'mvp-btn mvp-btn-secondary mvp-btn-sm';
        enterBtn.textContent = '進入審理';
        action.append(enterBtn);

        card.append(title, reason, action);
        list.append(card);
      }
      root.append(list);
    } catch (err) {
      root.replaceChildren();
      if (err?.status === 401 || err?.message === 'AUTH_REQUIRED') {
        const authNotice = doc.createElement('div');
        authNotice.className = 'mvp-jury-auth-required';
        authNotice.setAttribute('role', 'alert');
        const p = doc.createElement('p');
        p.textContent = JURY_PAGE_AUTH_REQUIRED_MESSAGE;
        const loginBtn = doc.createElement('a');
        loginBtn.href = '/login';
        loginBtn.className = 'mvp-btn mvp-btn-secondary mvp-btn-sm';
        loginBtn.textContent = '前往登入';
        authNotice.append(p, loginBtn);
        root.append(authNotice);
        return;
      }
      const errEl = doc.createElement('p');
      errEl.className = 'mvp-error-message';
      errEl.setAttribute('role', 'alert');
      errEl.textContent = JURY_PAGE_LOAD_ERROR_MESSAGE;
      root.append(errEl);
    }
  }

  async function renderHearingView(pollId) {
    root.replaceChildren();
    const loading = doc.createElement('p');
    loading.className = 'mvp-meta';
    loading.textContent = '載入案件資訊中…';
    root.append(loading);

    let assignment;
    try {
      assignment = await fetchJuryAssignment({
        pollId,
        userId,
        fetchImpl,
        hostname,
      });
    } catch (err) {
      root.replaceChildren();
      if (err?.status === 401 || err?.message === 'AUTH_REQUIRED') {
        const authNotice = doc.createElement('div');
        authNotice.className = 'mvp-jury-auth-required';
        authNotice.setAttribute('role', 'alert');
        const p = doc.createElement('p');
        p.textContent = JURY_PAGE_HEARING_AUTH_REQUIRED_MESSAGE;
        const loginBtn = doc.createElement('a');
        loginBtn.href = '/login';
        loginBtn.className = 'mvp-btn mvp-btn-secondary mvp-btn-sm';
        loginBtn.textContent = '前往登入';
        authNotice.append(p, loginBtn);
        root.append(authNotice);
        return;
      }
      const errEl = doc.createElement('p');
      errEl.className = 'mvp-error-message';
      errEl.setAttribute('role', 'alert');
      errEl.textContent = JURY_PAGE_LOAD_ERROR_MESSAGE;
      const backLink = doc.createElement('p');
      const a = doc.createElement('a');
      a.href = '/jury';
      a.textContent = '返回陪審清單';
      backLink.append(a);
      root.append(errEl, backLink);
      return;
    }

    if (!assignment || assignment.assigned !== true) {
      root.replaceChildren();
      const unassigned = doc.createElement('div');
      unassigned.className = 'mvp-jury-unassigned';
      unassigned.setAttribute('role', 'note');

      const title = doc.createElement('h2');
      title.className = 'mvp-jury-unassigned-title';
      title.textContent = JURY_PAGE_UNASSIGNED_TITLE;

      const note = doc.createElement('p');
      note.className = 'mvp-meta';
      note.textContent = JURY_PAGE_UNASSIGNED_NOTE;

      const backLink = doc.createElement('p');
      const a = doc.createElement('a');
      a.href = '/jury';
      a.textContent = '返回陪審清單';
      backLink.append(a);

      unassigned.append(title, note, backLink);
      root.append(unassigned);
      return;
    }

    // Assigned! Fetch poll context (title, description, category).
    let pollContext;
    try {
      pollContext = await fetchPollContext({ pollId, userId, fetchImpl, hostname });
    } catch {
      pollContext = null;
    }

    const isValidPollContext =
      pollContext &&
      typeof pollContext.title === 'string' &&
      pollContext.title.trim() !== '' &&
      typeof pollContext.category === 'string' &&
      pollContext.category.trim() !== '';

    if (!isValidPollContext) {
      root.replaceChildren();
      const errEl = doc.createElement('p');
      errEl.className = 'mvp-error-message';
      errEl.setAttribute('role', 'alert');
      errEl.textContent = JURY_PAGE_LOAD_ERROR_MESSAGE;
      const retryLink = doc.createElement('p');
      const a = doc.createElement('a');
      a.href = `/jury/${encodeURIComponent(pollId)}`;
      a.textContent = '重新載入問卷';
      retryLink.append(a);
      root.append(errEl, retryLink);
      return;
    }

    root.replaceChildren();

    const article = doc.createElement('article');
    article.className = 'mvp-jury-hearing';

    const category = doc.createElement('p');
    category.className = 'mvp-meta mvp-jury-poll-category';
    category.textContent = `分類：${pollContext.category}`;
    article.append(category);

    const titleEl = doc.createElement('h2');
    titleEl.className = 'mvp-jury-poll-title';
    titleEl.textContent = pollContext.title;
    article.append(titleEl);

    if (typeof pollContext.description === 'string' && pollContext.description.trim() !== '') {
      const descEl = doc.createElement('p');
      descEl.className = 'mvp-description mvp-jury-poll-description';
      descEl.textContent = pollContext.description;
      article.append(descEl);
    }

    const juryPanelMount = doc.createElement('div');
    juryPanelMount.className = 'mvp-jury-panel-container';
    article.append(juryPanelMount);

    root.append(article);

    mountPollJury(juryPanelMount, {
      pollId,
      userId,
      fetchImpl,
      hostname,
    });
  }
}

if (typeof document !== 'undefined') {
  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', () => {
      const root = document.getElementById('jury-content-root');
      if (root) {
        mountJuryPage(root);
      }
    });
  } else {
    const root = document.getElementById('jury-content-root');
    if (root) {
      mountJuryPage(root);
    }
  }
}
