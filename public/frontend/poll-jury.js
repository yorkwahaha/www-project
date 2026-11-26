import { isPublicDemoChromeAllowed } from './public-mvp-ui.js';
import { POLL_REPORT_REASON_OPTIONS } from './poll-report.js';

export const POLL_JURY_HEADING = '陪審判定';
export const POLL_JURY_NOTE =
  '請依公開規則判斷此檢舉是否成立。送出前看不到其他人的判定，也不能用來改變哪個選項該贏。';
export const POLL_JURY_REASON_LABEL = '檢舉理由';
export const POLL_JURY_ROUND_LABEL = '審議輪次';
export const POLL_JURY_JUDGMENT_LABEL = '你的判定';
export const POLL_JURY_SUBMIT_LABEL = '送出判定';
export const POLL_JURY_SUCCESS_MESSAGE = '已收到你的陪審判定。';
export const POLL_JURY_FAILURE_MESSAGE =
  '目前無法送出判定，稍後可再試一次。';
export const POLL_JURY_PANEL_ARIA_LABEL = '問卷陪審';

export const POLL_JURY_JUDGMENT_OPTIONS = [
  { code: 'uphold', label: '成立' },
  { code: 'reject', label: '不成立' },
  { code: 'insufficient', label: '資料不足' },
];

const FORBIDDEN_PAYLOAD_KEYS = [
  'option_id',
  'option_index',
  'option_text',
  'selected_option',
];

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

function assertNoOptionLinkage(body) {
  for (const key of Object.keys(body)) {
    if (FORBIDDEN_PAYLOAD_KEYS.includes(key)) {
      throw new Error(POLL_JURY_FAILURE_MESSAGE);
    }
  }
}

export async function fetchJuryAssignment({
  pollId,
  userId,
  fetchImpl = globalThis.fetch,
  hostname = globalThis.location?.hostname,
}) {
  let response;
  try {
    response = await fetchImpl(
      `/polls/${encodeURIComponent(pollId)}/jury-assignment`,
      {
        method: 'GET',
        headers: demoHeaders(userId, hostname),
        credentials: 'same-origin',
      },
    );
  } catch {
    const error = new Error(POLL_JURY_FAILURE_MESSAGE);
    error.status = 0;
    throw error;
  }
  if (response.status === 401) {
    const error = new Error('AUTH_REQUIRED');
    error.status = 401;
    throw error;
  }
  if (!response.ok) {
    const error = new Error(POLL_JURY_FAILURE_MESSAGE);
    error.status = response.status;
    throw error;
  }
  return response.json();
}

export async function submitJuryJudgment({
  pollId,
  judgment,
  userId,
  fetchImpl = globalThis.fetch,
  hostname = globalThis.location?.hostname,
}) {
  const body = { judgment };
  assertNoOptionLinkage(body);
  let response;
  try {
    response = await fetchImpl(
      `/polls/${encodeURIComponent(pollId)}/jury-judgments`,
      {
        method: 'POST',
        headers: demoHeaders(userId, hostname),
        body: JSON.stringify(body),
        credentials: 'same-origin',
      },
    );
  } catch {
    throw new Error(POLL_JURY_FAILURE_MESSAGE);
  }
  if (!response.ok) {
    throw new Error(POLL_JURY_FAILURE_MESSAGE);
  }
  if (typeof response.json === 'function') {
    return response.json();
  }
  return response;
}

function reasonLabel(reasonCode) {
  return (
    POLL_REPORT_REASON_OPTIONS.find((item) => item.code === reasonCode)?.label ??
    reasonCode
  );
}

export function mountPollJury(
  parent,
  {
    pollId,
    userId = '',
    fetchImpl = globalThis.fetch,
    hostname = globalThis.location?.hostname,
  } = {},
) {
  if (!parent || !pollId) {
    return null;
  }

  const doc = parent.ownerDocument;
  const wrap = doc.createElement('aside');
  wrap.className = 'mvp-poll-jury';
  wrap.setAttribute('aria-label', POLL_JURY_PANEL_ARIA_LABEL);
  wrap.setAttribute('data-poll-jury', 'assignment');
  wrap.hidden = true;
  parent.append(wrap);

  void loadAssignment();

  return wrap;

  async function loadAssignment() {
    let assignment;
    try {
      assignment = await fetchJuryAssignment({
        pollId,
        userId,
        fetchImpl,
        hostname,
      });
    } catch {
      wrap.hidden = true;
      return;
    }

    if (!assignment || assignment.assigned !== true) {
      wrap.hidden = true;
      return;
    }

    renderForm(assignment);
  }

  function renderForm(assignment) {
    wrap.hidden = false;
    wrap.replaceChildren();

    const heading = doc.createElement('h3');
    heading.className = 'mvp-jury-heading';
    heading.textContent = POLL_JURY_HEADING;

    const note = doc.createElement('p');
    note.className = 'mvp-meta mvp-jury-note';
    note.textContent = POLL_JURY_NOTE;

    const meta = doc.createElement('p');
    meta.className = 'mvp-meta mvp-jury-reason';
    meta.textContent = `${POLL_JURY_REASON_LABEL}：${reasonLabel(assignment.reason_code)}`;

    const form = doc.createElement('form');
    form.className = 'mvp-form mvp-jury-form';

    const fieldset = doc.createElement('fieldset');
    fieldset.className = 'mvp-fieldset';

    const legend = doc.createElement('legend');
    legend.className = 'mvp-label';
    legend.textContent = POLL_JURY_JUDGMENT_LABEL;
    fieldset.append(legend);

    const select = doc.createElement('select');
    select.name = 'judgment';
    select.className = 'mvp-select';
    select.required = true;

    const placeholder = doc.createElement('option');
    placeholder.value = '';
    placeholder.textContent = '請選擇判定';
    select.append(placeholder);

    for (const opt of POLL_JURY_JUDGMENT_OPTIONS) {
      const optionEl = doc.createElement('option');
      optionEl.value = opt.code;
      optionEl.textContent = opt.label;
      select.append(optionEl);
    }

    fieldset.append(select);

    const submitBtn = doc.createElement('button');
    submitBtn.type = 'submit';
    submitBtn.className = 'mvp-btn mvp-btn-primary';
    submitBtn.textContent = POLL_JURY_SUBMIT_LABEL;

    const feedback = doc.createElement('p');
    feedback.className = 'mvp-feedback';
    feedback.hidden = true;

    form.append(fieldset, submitBtn, feedback);
    wrap.append(heading, note, meta, form);

    form.addEventListener('submit', async (event) => {
      event?.preventDefault?.();
      feedback.hidden = true;
      feedback.textContent = '';
      feedback.className = 'mvp-feedback';

      const judgment = select.value;
      if (!judgment) {
        feedback.textContent = '請選擇判定。';
        feedback.className = 'mvp-feedback mvp-feedback-error';
        feedback.hidden = false;
        return;
      }

      submitBtn.disabled = true;
      select.disabled = true;

      try {
        await submitJuryJudgment({
          pollId,
          judgment,
          userId,
          fetchImpl,
          hostname,
        });
        form.remove();
        feedback.textContent = POLL_JURY_SUCCESS_MESSAGE;
        feedback.className = 'mvp-feedback mvp-feedback-success';
        feedback.hidden = false;
        wrap.append(feedback);
      } catch {
        submitBtn.disabled = false;
        select.disabled = false;
        feedback.textContent = POLL_JURY_FAILURE_MESSAGE;
        feedback.className = 'mvp-feedback mvp-feedback-error';
        feedback.hidden = false;
      }
    });
  }
}
