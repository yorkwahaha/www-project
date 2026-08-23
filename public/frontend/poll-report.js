import { isPublicDemoChromeAllowed } from './public-mvp-ui.js';

export const POLL_REPORT_REASON_OPTIONS = [
  { code: 'personal_data', label: '個資、人肉搜尋或可識別第三人' },
  { code: 'hate_or_harassment', label: '仇恨、騷擾或針對特定對象攻擊' },
  { code: 'category_mismatch', label: '分類與題意明顯不符' },
  { code: 'duplicate', label: '與既有題目重複' },
  { code: 'misleading_typo', label: '錯字造成明顯誤導' },
  { code: 'spam_or_ads', label: '廣告、洗版或無關內容' },
];

export const POLL_REPORT_HEADING = '檢舉此題';
export const POLL_REPORT_NOTE =
  '檢舉只處理題目是否違規，不能用來改變哪個選項該贏。';
export const POLL_REPORT_REASON_LABEL = '檢舉理由';
export const POLL_REPORT_TEXT_LABEL = '補充說明（選填，最多 500 字）';
export const POLL_REPORT_SUBMIT_LABEL = '送出檢舉';
export const POLL_REPORT_SUCCESS_MESSAGE = '已收到檢舉。';
export const POLL_REPORT_FAILURE_MESSAGE =
  '目前無法送出檢舉，稍後可再試一次。';
export const POLL_REPORT_PANEL_ARIA_LABEL = '檢舉問卷';

const FORBIDDEN_PAYLOAD_KEYS = [
  'option_id',
  'option_index',
  'option_text',
  'selected_option',
];

export async function submitPollReport({
  pollId,
  reasonCode,
  reasonText,
  userId,
  fetchImpl = globalThis.fetch,
  hostname = globalThis.location?.hostname,
}) {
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

  const body = { reason_code: reasonCode };
  if (typeof reasonText === 'string' && reasonText.trim() !== '') {
    body.reason_text = reasonText.trim();
  }
  assertNoOptionLinkage(body);

  let response;
  try {
    response = await fetchImpl(`/polls/${encodeURIComponent(pollId)}/reports`, {
      method: 'POST',
      headers,
      body: JSON.stringify(body),
      credentials: 'same-origin',
    });
  } catch {
    throw new Error(POLL_REPORT_FAILURE_MESSAGE);
  }
  if (!response.ok) {
    throw new Error(POLL_REPORT_FAILURE_MESSAGE);
  }
  return response;
}

export function mountPollReport(
  parent,
  {
    pollId,
    userId = '',
    fetchImpl = globalThis.fetch,
    hostname = globalThis.location?.hostname,
  } = {},
) {
  const doc = parent.ownerDocument;
  const wrap = doc.createElement('aside');
  wrap.className = 'mvp-poll-report';
  wrap.setAttribute('aria-label', POLL_REPORT_PANEL_ARIA_LABEL);
  wrap.setAttribute('data-poll-report', 'question');

  const heading = doc.createElement('h2');
  heading.className = 'mvp-poll-report-heading';
  heading.textContent = POLL_REPORT_HEADING;
  wrap.append(heading);

  const note = doc.createElement('p');
  note.className = 'mvp-meta mvp-poll-report-note';
  note.textContent = POLL_REPORT_NOTE;
  wrap.append(note);

  const form = doc.createElement('form');
  form.className = 'mvp-form mvp-poll-report-form';

  const reasonLabel = doc.createElement('label');
  reasonLabel.className = 'mvp-poll-report-label';
  reasonLabel.setAttribute('for', 'poll-report-reason');
  reasonLabel.textContent = POLL_REPORT_REASON_LABEL;

  const select = doc.createElement('select');
  select.id = 'poll-report-reason';
  select.name = 'reason_code';
  select.required = true;
  const placeholder = doc.createElement('option');
  placeholder.value = '';
  placeholder.textContent = '請選擇理由';
  select.append(placeholder);
  for (const option of POLL_REPORT_REASON_OPTIONS) {
    const item = doc.createElement('option');
    item.value = option.code;
    item.textContent = option.label;
    select.append(item);
  }

  const textLabel = doc.createElement('label');
  textLabel.className = 'mvp-poll-report-label';
  textLabel.setAttribute('for', 'poll-report-text');
  textLabel.textContent = POLL_REPORT_TEXT_LABEL;

  const textarea = doc.createElement('textarea');
  textarea.id = 'poll-report-text';
  textarea.name = 'reason_text';
  textarea.maxLength = 500;
  textarea.rows = 3;

  const submit = doc.createElement('button');
  submit.type = 'submit';
  submit.className = 'mvp-btn-secondary';
  submit.textContent = POLL_REPORT_SUBMIT_LABEL;

  const status = doc.createElement('p');
  status.className = 'mvp-poll-report-status';
  status.hidden = true;
  status.setAttribute('role', 'status');
  status.setAttribute('aria-live', 'polite');

  let submitSucceeded = false;

  form.addEventListener('submit', async (event) => {
    event.preventDefault();
    if (submitSucceeded || submit.disabled) {
      return;
    }
    const reasonCode = select.value;
    if (!reasonCode) {
      return;
    }
    submit.disabled = true;
    status.hidden = true;
    try {
      await submitPollReport({
        pollId,
        reasonCode,
        reasonText: textarea.value,
        userId,
        fetchImpl,
        hostname,
      });
      submitSucceeded = true;
      status.textContent = POLL_REPORT_SUCCESS_MESSAGE;
      status.className = 'mvp-poll-report-status mvp-poll-report-status--success';
      status.hidden = false;
    } catch {
      submit.disabled = false;
      status.textContent = POLL_REPORT_FAILURE_MESSAGE;
      status.className = 'mvp-poll-report-status mvp-poll-report-status--error';
      status.hidden = false;
    }
  });

  form.append(reasonLabel, select, textLabel, textarea, submit);
  wrap.append(form, status);
  parent.append(wrap);
  return wrap;
}

function assertNoOptionLinkage(body) {
  for (const key of Object.keys(body)) {
    if (FORBIDDEN_PAYLOAD_KEYS.includes(key)) {
      throw new Error(POLL_REPORT_FAILURE_MESSAGE);
    }
  }
}
