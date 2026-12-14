/**
 * Policy copy helpers for vote/result pages.
 * Batch 14D retired the demo-only `ui_state` preview system (mock states,
 * preview payloads, terminal mock states and banners); lifecycle states
 * are now shown only from real API payloads.
 */

import { createHelpIcon, createMascot, HELP_COPY } from './public-mvp-layout.js';

export const POLICY_UI_COPY = {
  collectingBadge: '收集中',
  collectingBlindLead:
    '本問卷仍在統計期間。為避免影響後續參與者，收集中不顯示總票數、選項票數、百分比、排名、趨勢或任何進度訊號；發起者在收集中也看不到這些中間結果。',
  collectingRevealHint:
    '結果將於統計截止與公開時間後顯示（MVP：截止時間即結果公開時間）。公開前，請以頁面顯示的時間為準。',
  collectingBeforeReveal:
    '公開前，票數與百分比一律隱藏，以避免影響後續投票者。',
  votePrivacy:
    '投票不會公開揭露個人資料或個人投票紀錄；個人資料不會對外公開顯示。',
  closeVsLock:
    '「截止／結果公開」代表統計與投票結束並開始顯示彙總結果；不等於公開鎖定期結束。結果公開後進入約 5 天公開鎖定期，鎖定期內問卷不可下架、刪除、修改、重新開放投票或隱藏結果。',
  cancelVsUnpublish:
    '統計期間內若要停止問卷，請使用「取消」而非「下架」。已取消的問卷不會產生公開彙總結果。',
  unpublishAfterLock:
    '此問卷已結束公開鎖定期，並由發起者下架。',
  eligibilitySelfReport:
    '送出投票後，系統會依該投票的規則在當下處理；頁面不預先顯示條件細節。',
  eligibilityIneligible:
    '目前無法完成這次投票。請確認已登入並完成必要的個人資料後再試；若問題持續，請稍後再試。',
  followWhileCollecting:
    '暫不投票或尚未投票時，可關注此問卷；結果公開後可查看彙總統計（站內通知完成後開放，目前不會儲存）。',
  followButton: '關注結果',
  followButtonLong: '結果公開時以站內通知提醒我',
  followMockNote:
    '這項功能會在登入與通知系統完成後開放；目前不會儲存關注或發送通知。',
  profileHelpFields:
    '若需要補充正式投票可能使用的基本個人資料，可前往「個人資料」更新；此提示不代表一定可以完成投票。',
};

function appendParagraph(parent, text, className = 'policy-panel-text') {
  const p = parent.ownerDocument.createElement('p');
  p.className = className;
  p.textContent = text;
  parent.append(p);
  return p;
}

function appendParagraphWithHelp(parent, text, help, className = 'policy-panel-text') {
  const doc = parent.ownerDocument;
  const p = doc.createElement('p');
  p.className = className;
  p.append(doc.createTextNode(text));
  p.append(createHelpIcon(doc, help));
  parent.append(p);
  return p;
}

function appendPanelClass(element, className) {
  const existing = typeof element.className === 'string' ? element.className : '';
  if (!existing.split(/\s+/).includes(className)) {
    element.className = existing ? `${existing} ${className}` : className;
  }
}

function appendBadge(parent, text, badgeClass = 'mvp-status-badge') {
  const span = parent.ownerDocument.createElement('span');
  span.className = badgeClass;
  span.textContent = text;
  parent.append(span);
  return span;
}

/**
 * @param {Document} documentObject
 * @param {{ title: string, badge?: string, badgeClass?: string, mascotVariant?: string, titleHelp?: { label: string, text: string } }} opts
 */
export function createPolicyPanel(documentObject, {
  title,
  badge,
  badgeClass,
  mascotVariant,
  titleHelp,
}) {
  const section = documentObject.createElement('section');
  section.className = 'mvp-policy-panel';

  const header = documentObject.createElement('div');
  header.className = 'mvp-policy-panel-header';

  if (mascotVariant) {
    const mascotWrap = documentObject.createElement('div');
    mascotWrap.className = 'mvp-policy-panel-mascot';
    mascotWrap.append(createMascot(documentObject, mascotVariant));
    header.append(mascotWrap);
  }

  const titleWrap = documentObject.createElement('div');
  titleWrap.className = 'mvp-policy-panel-title-wrap';

  const heading = documentObject.createElement('h2');
  const headingId = `policy-heading-${title.replace(/[^\w\u4e00-\u9fff]+/g, '-').replace(/^-|-$/g, '') || 'panel'}`;
  heading.id = headingId;
  heading.className = 'mvp-policy-panel-title';
  heading.textContent = title;
  titleWrap.append(heading);
  if (titleHelp) {
    titleWrap.append(createHelpIcon(documentObject, titleHelp));
  }
  header.append(titleWrap);
  section.setAttribute('aria-labelledby', headingId);

  if (badge) {
    appendBadge(header, badge, badgeClass ?? 'mvp-status-badge');
  }

  section.append(header);
  return { section, heading, header, body: section };
}

export function renderLifecyclePolicyPanel(parent) {
  const doc = parent.ownerDocument;
  const { section } = createPolicyPanel(doc, {
    title: '統計期間與結果公開',
    badge: POLICY_UI_COPY.collectingBadge,
    badgeClass: 'mvp-badge mvp-badge-collecting',
    mascotVariant: 'collecting',
    titleHelp: {
      label: '收集中為何不顯示票數',
      text: HELP_COPY.collectingHidden,
    },
  });

  appendParagraph(section, POLICY_UI_COPY.collectingBlindLead);
  appendParagraph(section, POLICY_UI_COPY.collectingRevealHint);
  appendParagraphWithHelp(
    section,
    '結果公開後進入約 5 天公開鎖定期。',
    { label: '公開鎖定期說明', text: HELP_COPY.lockPeriod },
    'policy-panel-text policy-panel-emphasis',
  );
  appendParagraphWithHelp(
    section,
    POLICY_UI_COPY.cancelVsUnpublish,
    { label: '取消與下架', text: HELP_COPY.cancelVsUnpublish },
  );
  appendParagraph(
    section,
    `下架範例：${POLICY_UI_COPY.unpublishAfterLock}`,
    'policy-panel-text policy-panel-muted',
  );

  parent.append(section);
  return section;
}

export function renderCollectingPolicyExtras(block) {
  appendParagraph(block, POLICY_UI_COPY.collectingBeforeReveal, 'result-collecting-why');
  appendParagraph(block, POLICY_UI_COPY.votePrivacy, 'result-collecting-privacy');
}

export function renderResultPagePolicyExtras(root, { skipGlossary = false } = {}) {
  if (skipGlossary) {
    return;
  }
  const doc = root.ownerDocument;
  const wrap = doc.createElement('aside');
  wrap.className = 'mvp-policy-aside';
  wrap.setAttribute('aria-label', '政策說明');

  const { section: glossary } = createPolicyPanel(doc, {
    title: '名詞對照',
    mascotVariant: 'locked',
  });
  appendPanelClass(glossary, 'mvp-policy-panel-compact');
  appendParagraph(glossary, POLICY_UI_COPY.closeVsLock);
  appendParagraph(glossary, POLICY_UI_COPY.cancelVsUnpublish);
  wrap.append(glossary);

  root.append(wrap);
}

export function renderVotePagePolicyPanels(parent) {
  parent.replaceChildren();
  renderLifecyclePolicyPanel(parent);
}
