/**
 * Session center + account export/deletion for the signed-in profile page.
 *
 * All API output is rendered with textContent. Session tokens are HttpOnly
 * cookies and are never readable here; only server-provided metadata
 * (created/expires/last-used) is displayed.
 */

const SESSIONS_LOAD_FAILED = '無法載入登入裝置清單，請稍後再試。';
const REVOKE_FAILED = '撤銷失敗，請稍後再試。';
const EXPORT_FAILED = '匯出失敗，請稍後再試。';
const DELETE_FAILED = '刪除失敗，請稍後再試。';
const DELETE_CONFIRM_LABEL = '再次點擊以確認刪除帳號';
const DELETE_DONE_MESSAGE = '帳號已刪除，正在前往登入頁…';

async function readJson(response) {
  try {
    return await response.json();
  } catch {
    return {};
  }
}

function defaultFetch(fetchImpl) {
  return fetchImpl ?? globalThis.fetch;
}

export async function fetchMySessions({ fetchImpl } = {}) {
  const response = await defaultFetch(fetchImpl)('/users/me/sessions', {
    credentials: 'same-origin',
  });
  const body = await readJson(response);
  if (!response.ok || !Array.isArray(body?.sessions)) {
    throw new Error('SESSIONS_LOAD_FAILED');
  }
  return body.sessions;
}

export async function revokeMySession(sessionId, { fetchImpl } = {}) {
  const response = await defaultFetch(fetchImpl)(
    `/users/me/sessions/${encodeURIComponent(sessionId)}`,
    { method: 'DELETE', credentials: 'same-origin' },
  );
  if (!response.ok) {
    throw new Error('REVOKE_FAILED');
  }
  return readJson(response);
}

export async function revokeOtherSessions({ fetchImpl } = {}) {
  const response = await defaultFetch(fetchImpl)('/users/me/sessions/revoke-others', {
    method: 'POST',
    credentials: 'same-origin',
  });
  if (!response.ok) {
    throw new Error('REVOKE_FAILED');
  }
  return readJson(response);
}

export async function exportMyData({ fetchImpl } = {}) {
  const response = await defaultFetch(fetchImpl)('/users/me/export', {
    credentials: 'same-origin',
  });
  const body = await readJson(response);
  if (!response.ok || typeof body !== 'object' || body === null) {
    throw new Error('EXPORT_FAILED');
  }
  return body;
}

export async function deleteMyAccount({ fetchImpl } = {}) {
  const response = await defaultFetch(fetchImpl)('/users/me', {
    method: 'DELETE',
    credentials: 'same-origin',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ confirm: true }),
  });
  if (!response.ok) {
    throw new Error('DELETE_FAILED');
  }
  return readJson(response);
}

function formatMinute(isoString) {
  if (typeof isoString !== 'string') {
    return '—';
  }
  return isoString.slice(0, 16).replace('T', ' ');
}

export function clearAccountCenter(documentObject = document) {
  try {
    const list = documentObject.getElementById?.('session-list');
    if (list && typeof list.replaceChildren === 'function') {
      list.replaceChildren();
    }
    const message = documentObject.getElementById?.('account-center-message');
    if (message) {
      message.textContent = '';
    }
  } catch {
    // Clearing must never break private-view teardown.
  }
}

/**
 * Wire the static account-center shell in profile.html. Returns a status
 * object and never throws: a missing/broken shell must not break the
 * profile form itself.
 */
export function mountAccountCenter(documentObject = document, options = {}) {
  try {
    const container = documentObject.getElementById?.('account-center');
    if (!container) {
      return { status: 'missing-shell' };
    }
    const fetchImpl = options.fetchImpl;
    const signal = options.signal;
    const list = documentObject.getElementById('session-list');
    const emptyNote = documentObject.getElementById('session-empty');
    const message = documentObject.getElementById('account-center-message');
    const revokeOthersButton = documentObject.getElementById('revoke-other-sessions');
    const exportButton = documentObject.getElementById('export-account-data');
    const deleteButton = documentObject.getElementById('delete-account');
    const announce = (text) => {
      if (message) {
        message.textContent = text;
      }
    };

    async function refreshSessions() {
      const sessions = await fetchMySessions({ fetchImpl });
      if (signal?.aborted) return;
      if (list && typeof list.replaceChildren === 'function') {
        list.replaceChildren();
        for (const session of sessions) {
          const item = documentObject.createElement('li');
          const label = documentObject.createElement('span');
          label.textContent =
            `建立於 ${formatMinute(session.created_at)} · ` +
            `到期 ${formatMinute(session.expires_at)} · ` +
            `最後使用 ${formatMinute(session.last_used_at)}` +
            (session.current ? '（目前裝置）' : '');
          item.appendChild(label);
          if (!session.current) {
            const button = documentObject.createElement('button');
            button.type = 'button';
            button.className = 'mvp-btn-secondary';
            button.textContent = '撤銷此登入';
            button.addEventListener('click', async () => {
              try {
                await revokeMySession(session.session_id, { fetchImpl });
                announce('已撤銷該登入。');
                await refreshSessions();
              } catch {
                announce(REVOKE_FAILED);
              }
            });
            item.appendChild(button);
          }
          list.appendChild(item);
        }
      }
      if (emptyNote) {
        emptyNote.hidden = sessions.length > 0;
      }
    }

    revokeOthersButton?.addEventListener('click', async () => {
      try {
        const result = await revokeOtherSessions({ fetchImpl });
        announce(`已撤銷其他 ${result?.revoked_count ?? 0} 個登入。`);
        await refreshSessions();
      } catch {
        announce(REVOKE_FAILED);
      }
    });

    exportButton?.addEventListener('click', async () => {
      try {
        const data = await exportMyData({ fetchImpl });
        const view = documentObject.defaultView ?? globalThis;
        if (typeof view.URL?.createObjectURL !== 'function' || typeof documentObject.createElement !== 'function') {
          announce(EXPORT_FAILED);
          return;
        }
        const blob = new view.Blob([JSON.stringify(data, null, 2)], {
          type: 'application/json',
        });
        const url = view.URL.createObjectURL(blob);
        const link = documentObject.createElement('a');
        link.href = url;
        link.download = 'my-account-data.json';
        link.click();
        view.URL.revokeObjectURL?.(url);
        announce('已匯出你的帳號資料。');
      } catch {
        announce(EXPORT_FAILED);
      }
    });

    let deleteArmed = false;
    let deleteTimer = null;
    deleteButton?.addEventListener('click', async () => {
      if (!deleteArmed) {
        deleteArmed = true;
        deleteButton.textContent = DELETE_CONFIRM_LABEL;
        deleteTimer = setTimeout(() => {
          deleteArmed = false;
          deleteButton.textContent = '刪除帳號';
        }, 5000);
        return;
      }
      if (deleteTimer) {
        clearTimeout(deleteTimer);
        deleteTimer = null;
      }
      try {
        await deleteMyAccount({ fetchImpl });
        announce(DELETE_DONE_MESSAGE);
        const view = documentObject.defaultView;
        if (view?.location) {
          view.location.href = '/login';
        }
      } catch {
        deleteArmed = false;
        deleteButton.textContent = '刪除帳號';
        announce(DELETE_FAILED);
      }
    });

    void refreshSessions().catch(() => {
      if (!signal?.aborted) {
        announce(SESSIONS_LOAD_FAILED);
      }
    });

    return { status: 'mounted' };
  } catch {
    return { status: 'unavailable' };
  }
}
