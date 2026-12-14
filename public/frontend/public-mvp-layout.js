/**
 * Phase 42A — shared public chrome (static visual only; no auth/persistence).
 * Phase 75 — auth state indicator + navigation copy polish.
 */

import { AUTH_STATE_COPY } from './auth-state-copy.js';
import { mountLoginStateRead } from './login-state-ui.js';
import { mountProfileCompletionPrompt } from './profile-completion-prompt.js';

export { AUTH_STATE_COPY };

export const HELP_COPY = {
  collectingHidden:
    '收集中不顯示票數、百分比、總計、排名、趨勢或進度；發起者亦同，避免影響後續投票者。',
  revealTime: 'MVP：截止時間即結果公開時間；公開後才可查看聚合結果。',
  lockPeriod:
    '結果公開後約 5 天為公開鎖定期；期間發起者無法編輯、下架、刪除或隱藏結果。',
  eligibility:
    '正式投票在送出當下由系統處理；頁面不預先顯示條件細節。',
  followNotify:
    '站內通知將在登入與通知系統完成後開放；目前不會儲存追蹤狀態。',
  cancelVsUnpublish:
    '收集中停止請用「取消」，不產生公開結果；鎖定期結束後的「下架」另當別論。',
};

/**
 * @param {Document} documentObject
 * @param {{ label: string, text: string, id?: string }} opts
 */
export function createHelpIcon(documentObject, { label, text, id }) {
  const wrap = documentObject.createElement('span');
  wrap.className = 'mvp-help';
  wrap.tabIndex = 0;
  wrap.setAttribute('role', 'button');
  wrap.setAttribute('aria-label', label);

  const icon = documentObject.createElement('span');
  icon.className = 'mvp-help-icon';
  icon.setAttribute('aria-hidden', 'true');
  icon.textContent = '?';

  const tip = documentObject.createElement('span');
  tip.className = 'mvp-help-tip';
  tip.id = id ?? undefined;
  tip.setAttribute('role', 'tooltip');
  tip.textContent = text;

  wrap.append(icon, tip);
  return wrap;
}

/**
 * @param {Document} documentObject
 * @param {'collecting'|'locked'|'followed'|'cancelled'|'idle'} [variant]
 */
export function createMascot(documentObject, variant = 'idle') {
  const root = documentObject.createElement('div');
  root.className = `mvp-mascot mvp-mascot--${variant}`;
  root.setAttribute('aria-hidden', 'true');
  root.title = '問問';

  const body = documentObject.createElement('span');
  body.className = 'mvp-mascot-body';

  const face = documentObject.createElement('span');
  face.className = 'mvp-mascot-face';

  const prop = documentObject.createElement('span');
  prop.className = 'mvp-mascot-prop';

  body.append(face, prop);
  root.append(body);
  return root;
}

const NAV_LINKS = [
  { href: '/', key: 'home', label: '首頁' },
  { href: '/explore', key: 'explore', label: '探索' },
  { href: '/profile', key: 'profile', label: '個人資料' },
  { href: '/polls/new', key: 'create', label: '發起提問' },
];

/**
 * @param {HTMLElement | null | undefined} headerEl
 */
export function shouldReadLoginState(headerEl) {
  return headerEl?.dataset?.loginStateRead !== 'disabled';
}

/**
 * @param {Document} doc
 * @param {'guest'|'logged-in-mock'} navMode
 */
export function createAuthStateChip(doc, navMode) {
  if (navMode === 'logged-in-mock') {
    const chip = doc.createElement('span');
    chip.className = 'mvp-auth-state-chip mvp-auth-state-chip--demo';
    chip.setAttribute('role', 'status');
    chip.textContent = AUTH_STATE_COPY.demoIdentityChipLabel;
    chip.setAttribute('aria-label', AUTH_STATE_COPY.demoIdentityChipAriaLabel);
    chip.title = AUTH_STATE_COPY.demoIdentityChipTitle;
    return chip;
  }

  const chip = doc.createElement('a');
  chip.className = 'mvp-auth-state-chip mvp-auth-state-chip--guest';
  chip.href = '/login';
  chip.textContent = AUTH_STATE_COPY.guestChipLabel;
  chip.setAttribute('aria-label', AUTH_STATE_COPY.guestChipAriaLabel);
  chip.title = AUTH_STATE_COPY.guestChipTitle;
  return chip;
}

/**
 * @param {HTMLElement} mount
 * @param {{ nav?: 'guest'|'logged-in-mock', active?: string }} [options]
 */
export function renderSiteHeader(mount, options = {}) {
  const doc = mount.ownerDocument;
  const navMode = options.nav === 'logged-in-mock' ? 'logged-in-mock' : 'guest';
  mount.dataset.nav = navMode;
  const active = options.active ?? mount.dataset.active ?? '';

  mount.replaceChildren();
  mount.className = 'mvp-site-header';

  const inner = doc.createElement('div');
  inner.className = 'mvp-site-header-inner';

  const brand = doc.createElement('a');
  brand.className = 'mvp-logo';
  brand.href = '/';
  brand.innerHTML =
    '<span class="mvp-logo-mark" aria-hidden="true">W</span><span class="mvp-logo-text">大家想知道</span>';

  const nav = doc.createElement('nav');
  nav.className = 'mvp-site-nav';
  nav.setAttribute('aria-label', '主要導覽');

  for (const link of NAV_LINKS) {
    const a = doc.createElement('a');
    a.href = link.href;
    a.textContent = link.label;
    if (link.key === active) {
      a.setAttribute('aria-current', 'page');
    }
    nav.append(a);
  }

  const actions = doc.createElement('div');
  actions.className = 'mvp-site-actions';
  actions.append(createAuthStateChip(doc, navMode));

  if (navMode === 'logged-in-mock') {
    const myPolls = doc.createElement('a');
    myPolls.className = 'mvp-btn mvp-btn-ghost mvp-btn-sm';
    myPolls.href = '/my-polls';
    myPolls.textContent = '我的問卷';

    const jury = doc.createElement('a');
    jury.className = 'mvp-btn mvp-btn-ghost mvp-btn-sm';
    jury.href = '/jury';
    jury.textContent = '陪審';

    const profile = doc.createElement('a');
    profile.className = 'mvp-btn mvp-btn-ghost mvp-btn-sm';
    profile.href = '/profile';
    profile.textContent = '個人資料';

    const create = doc.createElement('a');
    create.className = 'mvp-btn mvp-btn-primary mvp-btn-sm';
    create.href = '/polls/new';
    create.textContent = '發起提問';

    actions.append(myPolls, jury, profile, create);
  } else {
    const login = doc.createElement('a');
    login.className = 'mvp-btn mvp-btn-ghost mvp-btn-sm';
    login.href = '/login';
    login.textContent = AUTH_STATE_COPY.guestSecondaryCta;
    login.setAttribute('aria-label', AUTH_STATE_COPY.guestSecondaryCtaAriaLabel);

    const signup = doc.createElement('a');
    signup.className = 'mvp-btn mvp-btn-primary mvp-btn-sm';
    signup.href = '/registration';
    signup.textContent = AUTH_STATE_COPY.guestPrimaryCta;
    signup.setAttribute('aria-label', AUTH_STATE_COPY.guestPrimaryCtaAriaLabel);

    actions.append(login, signup);
  }

  inner.append(brand, nav, actions);
  mount.append(inner);
}

/**
 * @param {HTMLElement} parent
 * @param {'guest'|'logged-in-mock'} navMode
 */
export function renderAuthStateBanner(parent, navMode) {
  if (!parent || (navMode !== 'guest' && navMode !== 'logged-in-mock')) {
    return null;
  }
  const doc = parent.ownerDocument;
  if (parent.querySelector('.mvp-auth-state-banner')) {
    return null;
  }

  const banner = doc.createElement('aside');
  banner.className = 'mvp-auth-state-banner';
  banner.setAttribute('role', 'note');
  banner.setAttribute('aria-label', AUTH_STATE_COPY.bannerAriaLabel);

  const lead = doc.createElement('p');
  lead.className = 'mvp-auth-state-banner-lead';
  const leadStrong = doc.createElement('strong');
  leadStrong.textContent = AUTH_STATE_COPY.bannerGuestLead;
  lead.append(leadStrong, '：', AUTH_STATE_COPY.bannerGuestBody);

  const account = doc.createElement('p');
  account.className = 'mvp-auth-state-banner-account';
  const registrationLink = doc.createElement('a');
  registrationLink.href = '/registration';
  registrationLink.textContent = AUTH_STATE_COPY.bannerRegistrationLinkLabel;
  const loginLink = doc.createElement('a');
  loginLink.href = '/login';
  loginLink.textContent = AUTH_STATE_COPY.bannerLoginLinkLabel;
  account.append(
    '正式帳號：',
    registrationLink,
    ' · ',
    loginLink,
    '。',
  );

  const local = doc.createElement('p');
  local.className = 'mvp-auth-state-banner-local';
  const localStrong = doc.createElement('strong');
  localStrong.textContent = AUTH_STATE_COPY.bannerLocalDemoTitle;
  local.append(localStrong, '：', AUTH_STATE_COPY.bannerLocalDemoBody);

  banner.append(lead, account, local);

  parent.prepend(banner);
  return banner;
}

/** @deprecated Use renderAuthStateBanner */
export function renderDemoNavBanner(parent, navMode) {
  return renderAuthStateBanner(parent, navMode);
}

const FOOTER_LINKS = [
  { href: '/faq', label: '常見問題' },
  { href: '/trust-levels', label: '權限與信任等級' },
  { href: '/governance', label: '治理日誌' },
];

/**
 * @param {HTMLElement} mount
 */
export function renderSiteFooter(mount) {
  const doc = mount.ownerDocument;
  const path = doc.defaultView?.location?.pathname ?? '';
  mount.replaceChildren();
  mount.className = 'mvp-site-footer';

  const inner = doc.createElement('div');
  inner.className = 'mvp-site-footer-inner';

  const nav = doc.createElement('nav');
  nav.className = 'mvp-site-footer-nav';
  nav.setAttribute('aria-label', '說明與政策');

  for (const link of FOOTER_LINKS) {
    const a = doc.createElement('a');
    a.href = link.href;
    a.textContent = link.label;
    if (path === link.href || path === `${link.href}/`) {
      a.setAttribute('aria-current', 'page');
    }
    nav.append(a);
  }

  const note = doc.createElement('p');
  note.className = 'mvp-site-footer-note';
  note.textContent =
    '公開展示版政策說明；帳號、通知與計分等功能將陸續開放。';

  inner.append(nav, note);
  mount.append(inner);
}

function elementHasClass(element, className) {
  if (!element) {
    return false;
  }
  if (typeof element.classList?.contains === 'function') {
    return element.classList.contains(className);
  }
  return (
    typeof element.className === 'string' &&
    element.className.split(/\s+/).includes(className)
  );
}

function mountSiteFooter(documentObject) {
  if (typeof documentObject?.getElementById !== 'function') {
    return;
  }
  let footer = documentObject.getElementById('site-footer');
  if (!footer) {
    if (
      typeof documentObject.createElement !== 'function' ||
      !documentObject.body ||
      typeof documentObject.body.append !== 'function'
    ) {
      return;
    }
    footer = documentObject.createElement('footer');
    footer.id = 'site-footer';
    documentObject.body.append(footer);
  }
  renderSiteFooter(footer);
}

const TAB_BAR_SVG_NS = 'http://www.w3.org/2000/svg';

function createTabIcon(doc, shapes) {
  if (typeof doc.createElementNS !== 'function') {
    return null;
  }
  const svg = doc.createElementNS(TAB_BAR_SVG_NS, 'svg');
  svg.setAttribute('viewBox', '0 0 24 24');
  svg.setAttribute('width', '22');
  svg.setAttribute('height', '22');
  svg.setAttribute('fill', 'none');
  svg.setAttribute('stroke', 'currentColor');
  svg.setAttribute('stroke-width', '2');
  svg.setAttribute('stroke-linecap', 'round');
  svg.setAttribute('stroke-linejoin', 'round');
  svg.setAttribute('aria-hidden', 'true');
  for (const [tag, attrs] of shapes) {
    const shape = doc.createElementNS(TAB_BAR_SVG_NS, tag);
    for (const [name, value] of Object.entries(attrs)) {
      shape.setAttribute(name, value);
    }
    svg.append(shape);
  }
  return svg;
}

const TAB_BAR_ITEMS = [
  {
    key: 'home',
    href: '/',
    label: '首頁',
    icon: [['path', { d: 'M3 10.5 12 3l9 7.5M5 9.5V21h14V9.5' }]],
  },
  {
    key: 'explore',
    href: '/explore',
    label: '探索',
    icon: [
      ['circle', { cx: '11', cy: '11', r: '7' }],
      ['path', { d: 'm20 20-3.8-3.8' }],
    ],
  },
  {
    key: 'create',
    href: '/polls/new',
    label: '建立',
    fab: true,
    icon: [['path', { d: 'M12 5v14M5 12h14' }]],
  },
  {
    key: 'my-polls',
    href: '/my-polls',
    label: '我的',
    icon: [
      ['circle', { cx: '12', cy: '8', r: '4' }],
      ['path', { d: 'M4 21c1.5-4 5-6 8-6s6.5 2 8 6' }],
    ],
  },
];

export function renderBottomTabBar(documentObject, activeKey) {
  if (!documentObject?.body || typeof documentObject.body.append !== 'function') {
    return null;
  }
  if (documentObject.querySelector?.('.mvp-tabbar')) {
    return null;
  }
  if (typeof documentObject.createElement !== 'function') {
    return null;
  }
  const nav = documentObject.createElement('nav');
  nav.className = 'mvp-tabbar';
  nav.setAttribute('aria-label', '主要導覽');
  for (const item of TAB_BAR_ITEMS) {
    const link = documentObject.createElement('a');
    link.className = item.fab ? 'mvp-tabbar-item mvp-tabbar-fab' : 'mvp-tabbar-item';
    link.href = item.href;
    if (item.key === activeKey) {
      link.setAttribute('aria-current', 'page');
    }
    const icon = createTabIcon(documentObject, item.icon);
    if (icon) {
      link.append(icon);
    }
    const label = documentObject.createElement('span');
    label.textContent = item.label;
    link.append(label);
    nav.append(link);
  }
  documentObject.body.append(nav);
  return nav;
}

export function mountSiteChrome(documentObject, options = {}) {
  const header = documentObject.getElementById('site-header');
  if (header) {
    renderSiteHeader(header, {
      nav: 'guest',
      active: header.dataset.active,
    });
    header.removeAttribute('data-nav-demo');
    if (shouldReadLoginState(header)) {
      const pathname =
        typeof documentObject.defaultView?.location?.pathname === 'string'
          ? documentObject.defaultView.location.pathname
          : '';
      void (async () => {
        const loginState = await mountLoginStateRead(documentObject, options);
        if (loginState?.status === 'authenticated') {
          const actions = header.querySelector('.mvp-site-actions');
          if (actions && !actions.querySelector('a[href="/jury"]')) {
            const jury = documentObject.createElement('a');
            jury.className = 'mvp-btn mvp-btn-ghost mvp-btn-sm';
            jury.href = '/jury';
            jury.textContent = '陪審';
            const profile = actions.querySelector('a[href="/profile"]');
            if (profile) {
              actions.insertBefore(jury, profile);
            } else {
              actions.append(jury);
            }
          }
        }
        if (pathname === '/' || pathname === '') {
          await mountProfileCompletionPrompt(documentObject, {
            ...options,
            loginState,
          });
        }
      })();
    }
  }
  // Auth guidance lives on the login page and FAQ; public pages stay clean.
  mountSiteFooter(documentObject);
  const pathname =
    typeof documentObject.defaultView?.location?.pathname === 'string'
      ? documentObject.defaultView.location.pathname
      : '';
  const tabActiveByPath = {
    '/': 'home',
    '/explore': 'explore',
    '/polls/new': 'create',
    '/my-polls': 'my-polls',
    '/profile': 'my-polls',
  };
  const tabActive =
    tabActiveByPath[pathname] ??
    ({ home: 'home', explore: 'explore', create: 'create' }[header?.dataset?.active ?? ''] ??
      '');
  renderBottomTabBar(documentObject, tabActive);
}

if (typeof document !== 'undefined') {
  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', () => mountSiteChrome(document));
  } else {
    mountSiteChrome(document);
  }
}
