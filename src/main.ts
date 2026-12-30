import esRaw from './i18n/es.json';
import './styles.css';

/* -------------------------------------------------------------------------- */
/*  Language                                                                  */
/* -------------------------------------------------------------------------- */

type Lang = 'en' | 'es';
type Dict = { [key: string]: unknown };

const STORAGE_KEY = 'clavely:lang';
const es = esRaw as unknown as Dict;

const UI = {
  en: {
    copied: 'Copied',
    copyToast: 'Copied to clipboard',
    copyFailed: 'Copy failed. Select the command and copy it manually.',
    menuOpen: 'Open menu',
    menuClose: 'Close menu',
  },
  es: {
    copied: 'Copiado',
    copyToast: 'Copiado al portapapeles',
    copyFailed: 'No se pudo copiar. Selecciona el comando y cópialo manualmente.',
    menuOpen: 'Abrir menú',
    menuClose: 'Cerrar menú',
  },
} as const;

function browserLanguage(): Lang | null {
  // navigator.languages is ordered by preference; fall back to navigator.language.
  const languages: readonly string[] =
    Array.isArray(navigator.languages) && navigator.languages.length > 0
      ? navigator.languages
      : navigator.language
        ? [navigator.language]
        : [];

  for (const language of languages) {
    const primary = language.toLowerCase().split(/[-_]/)[0];
    if (primary === 'es' || primary === 'en') return primary;
  }
  return null;
}

function initialLang(): Lang {
  // Priority: explicit ?lang= > saved manual choice > browser languages > English.
  // Auto-detection is intentionally not persisted; only the toggle writes storage.
  const param = new URLSearchParams(window.location.search).get('lang');
  if (param === 'es' || param === 'en') return param;

  try {
    const stored = window.localStorage.getItem(STORAGE_KEY);
    if (stored === 'es' || stored === 'en') return stored;
  } catch {
    /* storage can be unavailable (private mode, file://); fall through */
  }

  return browserLanguage() ?? 'en';
}

let lang: Lang = initialLang();

function lookup(key: string): string | undefined {
  let current: unknown = es;
  for (const part of key.split('.')) {
    if (typeof current !== 'object' || current === null || !(part in current)) return undefined;
    current = (current as Dict)[part];
  }
  return typeof current === 'string' ? current : undefined;
}

interface AttrSnapshot {
  name: string;
  value: string;
  key: string;
}

interface ElementSnapshot {
  text?: string;
  html?: string;
  attrs?: AttrSnapshot[];
}

const snapshots = new Map<HTMLElement, ElementSnapshot>();
const missingKeys = new Set<string>();

function captureSnapshots(): void {
  const elements = document.querySelectorAll<HTMLElement>('[data-i18n], [data-i18n-html], [data-i18n-attr]');
  for (const el of elements) {
    const snapshot: ElementSnapshot = {};
    if (el.hasAttribute('data-i18n')) snapshot.text = el.textContent ?? '';
    if (el.hasAttribute('data-i18n-html')) snapshot.html = el.innerHTML;

    const attrSpec = el.getAttribute('data-i18n-attr');
    if (attrSpec) {
      snapshot.attrs = attrSpec
        .split(',')
        .map((part) => {
          const separator = part.indexOf(':');
          const name = part.slice(0, separator).trim();
          const key = part.slice(separator + 1).trim();
          return { name, value: el.getAttribute(name) ?? '', key };
        })
        .filter((attr) => attr.name.length > 0 && attr.key.length > 0);
    }
    snapshots.set(el, snapshot);
  }
}

function translateElement(el: HTMLElement): void {
  const snapshot = snapshots.get(el);
  if (!snapshot) return;

  const htmlKey = el.dataset.i18nHtml;
  if (htmlKey !== undefined) {
    const original = snapshot.html ?? '';
    if (lang === 'en') {
      el.innerHTML = original;
    } else {
      const value = lookup(htmlKey);
      if (value === undefined) {
        missingKeys.add(htmlKey);
        el.innerHTML = original;
      } else {
        el.innerHTML = value;
      }
    }
  }

  const textKey = el.dataset.i18n;
  if (textKey !== undefined) {
    const original = snapshot.text ?? '';
    if (lang === 'en') {
      el.textContent = original;
    } else {
      const value = lookup(textKey);
      if (value === undefined) {
        missingKeys.add(textKey);
        el.textContent = original;
      } else {
        el.textContent = value;
      }
    }
  }

  if (snapshot.attrs) {
    for (const attr of snapshot.attrs) {
      if (lang === 'en') {
        el.setAttribute(attr.name, attr.value);
      } else {
        const value = lookup(attr.key);
        if (value === undefined) {
          missingKeys.add(attr.key);
          el.setAttribute(attr.name, attr.value);
        } else {
          el.setAttribute(attr.name, value);
        }
      }
    }
  }
}

/* Meta tags ---------------------------------------------------------------- */

interface MetaField {
  selector: string;
  key: string;
  el: HTMLMetaElement | null;
  original: string;
}

const metaFields: MetaField[] = [
  { selector: 'meta[name="description"]', key: 'meta.description' },
  { selector: 'meta[property="og:title"]', key: 'meta.ogTitle' },
  { selector: 'meta[property="og:description"]', key: 'meta.ogDescription' },
  { selector: 'meta[property="og:locale"]', key: 'meta.ogLocale' },
  { selector: 'meta[property="og:locale:alternate"]', key: 'meta.ogLocaleAlternate' },
  { selector: 'meta[property="og:image:alt"]', key: 'meta.imageAlt' },
  { selector: 'meta[name="twitter:title"]', key: 'meta.ogTitle' },
  { selector: 'meta[name="twitter:description"]', key: 'meta.ogDescription' },
  { selector: 'meta[name="twitter:image:alt"]', key: 'meta.imageAlt' },
].map((field) => {
  const el = document.querySelector<HTMLMetaElement>(field.selector);
  return { ...field, el, original: el?.getAttribute('content') ?? '' };
});

const originalTitle = document.title;

function applyMeta(): void {
  let title = originalTitle;
  if (lang === 'es') {
    const value = lookup('meta.title');
    if (value === undefined) missingKeys.add('meta.title');
    else title = value;
  }
  document.title = title;

  for (const field of metaFields) {
    if (!field.el) continue;
    let content = field.original;
    if (lang === 'es') {
      const value = lookup(field.key);
      if (value === undefined) missingKeys.add(field.key);
      else content = value;
    }
    field.el.setAttribute('content', content);
  }
}

/* -------------------------------------------------------------------------- */
/*  Copy to clipboard                                                         */
/* -------------------------------------------------------------------------- */

const copyButtons = Array.from(document.querySelectorAll<HTMLButtonElement>('[data-copy-target]'));
const copyTimers = new WeakMap<HTMLButtonElement, number>();
const toast = document.getElementById('toast');
let toastTimer: number | undefined;

function showToast(message: string): void {
  if (!toast) return;
  toast.textContent = message;
  toast.classList.add('is-visible');
  if (toastTimer !== undefined) window.clearTimeout(toastTimer);
  toastTimer = window.setTimeout(() => {
    toast?.classList.remove('is-visible');
  }, 2400);
}

async function copyText(text: string): Promise<boolean> {
  try {
    if (navigator.clipboard && window.isSecureContext) {
      await navigator.clipboard.writeText(text);
      return true;
    }
  } catch {
    /* fall back to the selection-based copy below */
  }
  try {
    const helper = document.createElement('textarea');
    helper.value = text;
    helper.setAttribute('readonly', '');
    helper.style.position = 'fixed';
    helper.style.top = '0';
    helper.style.left = '-9999px';
    helper.style.opacity = '0';
    document.body.appendChild(helper);
    helper.select();
    helper.setSelectionRange(0, text.length);
    const ok = document.execCommand('copy');
    helper.remove();
    return ok;
  } catch {
    return false;
  }
}

function clearCopyState(button: HTMLButtonElement): void {
  delete button.dataset.state;
  button.querySelectorAll<HTMLElement>('[data-i18n]').forEach(translateElement);
  translateElement(button);
}

function markCopied(button: HTMLButtonElement): void {
  const timer = copyTimers.get(button);
  if (timer !== undefined) window.clearTimeout(timer);

  button.dataset.state = 'copied';
  button.setAttribute('aria-label', UI[lang].copied);
  const label = button.querySelector<HTMLElement>('.copy__label');
  if (label) label.textContent = UI[lang].copied;
  showToast(UI[lang].copyToast);

  copyTimers.set(
    button,
    window.setTimeout(() => {
      clearCopyState(button);
      copyTimers.delete(button);
    }, 1800),
  );
}

for (const button of copyButtons) {
  button.addEventListener('click', () => {
    const targetId = button.dataset.copyTarget;
    const target = targetId ? document.getElementById(targetId) : null;
    if (!target) return;
    const text = target.textContent ?? '';
    void copyText(text).then((ok) => {
      if (ok) markCopied(button);
      else showToast(UI[lang].copyFailed);
    });
  });
}

/* -------------------------------------------------------------------------- */
/*  Language application                                                      */
/* -------------------------------------------------------------------------- */

const langButtons = Array.from(document.querySelectorAll<HTMLButtonElement>('[data-set-lang]'));

function applyLanguage(next: Lang, options: { persist: boolean; updateUrl: boolean }): void {
  lang = next;
  document.documentElement.lang = next;
  document.documentElement.dataset.lang = next;
  applyMeta();

  snapshots.forEach((_snapshot, el) => translateElement(el));

  for (const button of copyButtons) {
    const timer = copyTimers.get(button);
    if (timer !== undefined) window.clearTimeout(timer);
    copyTimers.delete(button);
    if (button.dataset.state === 'copied') clearCopyState(button);
  }

  for (const button of langButtons) {
    button.setAttribute('aria-pressed', String(button.dataset.setLang === next));
  }

  syncNavLabel();

  if (options.persist) {
    try {
      window.localStorage.setItem(STORAGE_KEY, next);
    } catch {
      /* ignore unavailable storage */
    }
  }

  if (options.updateUrl) {
    try {
      const url = new URL(window.location.href);
      if (next === 'es') url.searchParams.set('lang', 'es');
      else url.searchParams.delete('lang');
      window.history.replaceState(null, '', url.toString());
    } catch {
      /* history API unavailable; language still applies */
    }
  }

  // The inline head script hides the page while waiting for Spanish strings.
  document.documentElement.classList.remove('i18n-pending');

  if (missingKeys.size > 0) {
    console.warn('[clavely] Missing Spanish strings:', [...missingKeys].join(', '));
    missingKeys.clear();
  }
}

for (const button of langButtons) {
  button.addEventListener('click', () => {
    const next = button.dataset.setLang;
    if ((next === 'es' || next === 'en') && next !== lang) {
      applyLanguage(next, { persist: true, updateUrl: true });
    }
  });
}

/* -------------------------------------------------------------------------- */
/*  Mobile navigation                                                         */
/* -------------------------------------------------------------------------- */

const header = document.getElementById('site-header');
const navToggle = header?.querySelector<HTMLButtonElement>('.nav-toggle') ?? null;
const primaryNav = document.getElementById('primary-nav');
const mobileQuery = window.matchMedia('(max-width: 1023px)');

function navIsOpen(): boolean {
  return header?.classList.contains('nav-open') ?? false;
}

function syncNavLabel(): void {
  if (!navToggle) return;
  navToggle.setAttribute('aria-label', navIsOpen() ? UI[lang].menuClose : UI[lang].menuOpen);
}

function setNav(open: boolean, options: { focusToggle?: boolean } = {}): void {
  if (!header || !navToggle) return;
  header.classList.toggle('nav-open', open);
  navToggle.setAttribute('aria-expanded', String(open));
  syncNavLabel();
  if (!open && options.focusToggle) navToggle.focus();
}

if (header && navToggle && primaryNav) {
  navToggle.addEventListener('click', () => setNav(!navIsOpen()));

  primaryNav.addEventListener('click', (event) => {
    if (event.target instanceof Element && event.target.closest('a')) setNav(false);
  });

  document.addEventListener('keydown', (event) => {
    if (event.key === 'Escape' && navIsOpen()) setNav(false, { focusToggle: true });
  });

  document.addEventListener('pointerdown', (event) => {
    if (!navIsOpen() || !(event.target instanceof Node)) return;
    if (!header.contains(event.target)) setNav(false);
  });

  const closeOnDesktop = (): void => {
    if (!mobileQuery.matches && navIsOpen()) setNav(false);
  };
  if (typeof mobileQuery.addEventListener === 'function') mobileQuery.addEventListener('change', closeOnDesktop);
  else mobileQuery.addListener(closeOnDesktop);
}

/* -------------------------------------------------------------------------- */
/*  Demo tabs                                                                 */
/* -------------------------------------------------------------------------- */

const tabs = Array.from(document.querySelectorAll<HTMLButtonElement>('.tab[role="tab"]'));

function selectTab(tab: HTMLButtonElement, focus: boolean): void {
  for (const candidate of tabs) {
    const selected = candidate === tab;
    candidate.setAttribute('aria-selected', String(selected));
    candidate.tabIndex = selected ? 0 : -1;
    const panelId = candidate.getAttribute('aria-controls');
    const panel = panelId ? document.getElementById(panelId) : null;
    if (panel) panel.hidden = !selected;
  }
  if (focus) tab.focus();
}

tabs.forEach((tab, index) => {
  tab.addEventListener('click', () => selectTab(tab, false));
  tab.addEventListener('keydown', (event) => {
    let targetIndex: number | null = null;
    if (event.key === 'ArrowRight' || event.key === 'ArrowDown') targetIndex = (index + 1) % tabs.length;
    else if (event.key === 'ArrowLeft' || event.key === 'ArrowUp') targetIndex = (index - 1 + tabs.length) % tabs.length;
    else if (event.key === 'Home') targetIndex = 0;
    else if (event.key === 'End') targetIndex = tabs.length - 1;

    if (targetIndex === null) return;
    event.preventDefault();
    const nextTab = tabs[targetIndex];
    if (nextTab) selectTab(nextTab, true);
  });
});

/* -------------------------------------------------------------------------- */
/*  Scroll reveal, header state, nav scroll-spy                               */
/* -------------------------------------------------------------------------- */

const reduceMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
const revealElements = Array.from(document.querySelectorAll<HTMLElement>('[data-reveal]'));

if (reduceMotion || !('IntersectionObserver' in window)) {
  revealElements.forEach((el) => el.classList.add('is-visible'));
} else {
  document.documentElement.classList.add('reveal-ready');
  const revealObserver = new IntersectionObserver(
    (entries, observer) => {
      for (const entry of entries) {
        if (!entry.isIntersecting) continue;
        entry.target.classList.add('is-visible');
        observer.unobserve(entry.target);
      }
    },
    { rootMargin: '0px 0px -8% 0px', threshold: 0.08 },
  );
  revealElements.forEach((el) => revealObserver.observe(el));
}

function updateHeaderState(): void {
  header?.classList.toggle('is-scrolled', window.scrollY > 8);
}
updateHeaderState();
window.addEventListener('scroll', updateHeaderState, { passive: true });

const navLinks = new Map<string, HTMLAnchorElement>();
document.querySelectorAll<HTMLAnchorElement>('.nav__link').forEach((link) => {
  const id = link.hash.replace('#', '');
  if (id) navLinks.set(id, link);
});

if ('IntersectionObserver' in window && navLinks.size > 0) {
  const spy = new IntersectionObserver(
    (entries) => {
      for (const entry of entries) {
        if (!entry.isIntersecting) continue;
        const activeLink = navLinks.get(entry.target.id);
        if (!activeLink) continue;
        for (const link of navLinks.values()) {
          link.classList.remove('is-active');
          link.removeAttribute('aria-current');
        }
        activeLink.classList.add('is-active');
        activeLink.setAttribute('aria-current', 'location');
      }
    },
    { rootMargin: '-42% 0px -52% 0px', threshold: 0 },
  );
  document.querySelectorAll<HTMLElement>('main section[id]').forEach((section) => {
    if (navLinks.has(section.id)) spy.observe(section);
  });
}

/* -------------------------------------------------------------------------- */
/*  Boot                                                                      */
/* -------------------------------------------------------------------------- */

captureSnapshots();
applyLanguage(lang, { persist: false, updateUrl: false });
