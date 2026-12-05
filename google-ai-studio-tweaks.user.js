// ==UserScript==
// @name         AI Studio Tweaks
// @namespace    AiStudioGoogleTweaks
// @version      1.1.0
// @description  Hide the right preview/code panel, center the chat column, scroll with the keyboard, send with Enter (Shift+Enter for newline), and copy responses as Markdown
// @author       Leonidas
// @match        https://aistudio.google.com/*
// @run-at       document-start
// @grant        GM_getValue
// @grant        GM_setValue
// @grant        GM_registerMenuCommand
// ==/UserScript==


// Link: https://aistudio.google.com/apps
//
(() => {
  'use strict';

  const DEFAULTS = {
    hidePanel: true,
    keyScroll: true,
    enterSend: true,
    copyButton: true
  };

  const LABELS = {
    hidePanel: 'Hide right panel',
    keyScroll: 'Keyboard scrolling of chat',
    enterSend: 'Enter sends, Shift+Enter = newline',
    copyButton: 'Copy button on responses'
  };

  const settings = {};
  for (const key of Object.keys(DEFAULTS)) {
    settings[key] = GM_getValue(key, DEFAULTS[key]);
  }

  const style = document.createElement('style');
  style.textContent = [
    'html.ast-hide-panel .console-right-panel{display:none!important}',
    'html.ast-hide-panel .ast-panel-parent{grid-template-columns:minmax(0,1fr)!important}',
    'html.ast-hide-panel .ast-panel-parent>.console-left-panel{flex:1 1 100%!important;width:100%!important;max-width:none!important;min-width:0!important;grid-column:1/-1!important}',
    'html.ast-hide-panel .console-left-panel ms-autoscroll-container,html.ast-hide-panel .console-left-panel .input-container{width:min(100%,56vw)!important;max-width:900px!important;margin-inline:auto!important}'
  ].join('');

  const ensureStyle = () => {
    if (!style.isConnected) {
      (document.head || document.documentElement).appendChild(style);
    }
  };

  const applyPanel = () => {
    const hide = !!settings.hidePanel;
    document.documentElement.classList.toggle('ast-hide-panel', hide);
    for (const panel of document.querySelectorAll('.console-right-panel')) {
      const parent = panel.parentElement;
      if (!parent) continue;
      parent.classList.add('ast-panel-parent');
      for (const sibling of parent.children) {
        if (sibling !== panel && sibling.tagName.toLowerCase().includes('splitter')) {
          sibling.style.setProperty('display', hide ? 'none' : '', 'important');
        }
      }
    }
  };

  const SKIP_TAGS = new Set(['button', 'style', 'script']);
  const THOUGHT_SELECTOR = 'ms-expandable-turn,ms-chat-step,ms-thought-chunk,.expansion-panel,[class*="thought" i]';

  const wrapInlineCode = (text) => {
    const runs = text.match(/`+/g) || [];
    const maxRun = runs.reduce((m, r) => Math.max(m, r.length), 0);
    const fence = '`'.repeat(maxRun + 1);
    const pad = maxRun > 0 || text.startsWith('`') || text.endsWith('`') ? ' ' : '';
    return `${fence}${pad}${text}${pad}${fence}`;
  };

  const wrapCodeBlock = (text, lang = '') => {
    const clean = text.replace(/\n$/, '');
    const runs = clean.match(/`{3,}/g) || [];
    const maxRun = runs.reduce((m, r) => Math.max(m, r.length), 2);
    const fence = '`'.repeat(maxRun + 1);
    return `\n\n${fence}${lang}\n${clean}\n${fence}\n\n`;
  };

  const wrapInlineStyle = (text, marker) => {
    const match = text.match(/^(\s*)([\s\S]*?)(\s*)$/);
    if (!match || !match[2]) return text;
    return `${match[1]}${marker}${match[2]}${marker}${match[3]}`;
  };

  const listToMd = (node, ordered) => {
    const items = [...node.querySelectorAll('li')].filter((li) => li.closest('ul,ol') === node);
    const lines = items.map((li, i) => {
      const body = toMd(li).trim().replace(/\n{2,}/g, '\n').replace(/\n/g, '\n  ');
      return `${ordered ? `${i + 1}. ` : '- '}${body}`;
    });
    return `\n\n${lines.join('\n')}\n\n`;
  };

  const tableToMd = (node) => {
    const rows = [...node.querySelectorAll('tr')].map((tr) =>
      [...tr.children].map((c) => toMd(c).trim().replace(/\n+/g, ' ').replace(/\|/g, '\\|'))
    );
    if (!rows.length) return '';
    const head = rows[0];
    const sep = head.map(() => '---');
    const body = rows.slice(1).map((r) => `| ${r.join(' | ')} |`);
    return `\n\n| ${head.join(' | ')} |\n| ${sep.join(' | ')} |\n${body.join('\n')}\n\n`;
  };

  const toMd = (node) => {
    if (node.nodeType === 3) return node.textContent;
    if (node.nodeType !== 1) return '';
    const tag = node.tagName.toLowerCase();
    if (SKIP_TAGS.has(tag) || node.classList.contains('material-symbols-outlined')) return '';

    const kids = () => [...node.childNodes].map(toMd).join('');
    if (node.classList.contains('inline-code')) return wrapInlineCode(node.textContent);

    if (tag === 'ms-code-block') {
      const pre = node.querySelector('pre');
      const lang = node.getAttribute('data-test-language') || '';
      return wrapCodeBlock(pre ? pre.textContent : '', lang);
    }

    if (/^h[1-6]$/.test(tag)) {
      return `\n\n${'#'.repeat(Number(tag[1]))} ${kids().trim()}\n\n`;
    }

    switch (tag) {
      case 'pre': return wrapCodeBlock(node.textContent);
      case 'code': return wrapInlineCode(node.textContent);
      case 'strong':
      case 'b': return wrapInlineStyle(kids(), '**');
      case 'em':
      case 'i': return wrapInlineStyle(kids(), '*');
      case 'del':
      case 's': return wrapInlineStyle(kids(), '~~');
      case 'a': {
        const href = node.getAttribute('href');
        const label = kids();
        return href ? `[${label}](${href})` : label;
      }
      case 'img': {
        const src = node.getAttribute('src') || '';
        const alt = node.getAttribute('alt') || '';
        return src && !src.startsWith('data:') ? `![${alt}](${src})` : alt;
      }
      case 'br': return '\n';
      case 'hr': return '\n\n---\n\n';
      case 'p': return `\n\n${kids()}\n\n`;
      case 'blockquote':
        return `\n\n${kids().trim().split('\n').map((l) => `> ${l}`).join('\n')}\n\n`;
      case 'ul': return listToMd(node, false);
      case 'ol': return listToMd(node, true);
      case 'table': return tableToMd(node);
      default:
        if (node.style && node.style.fontStyle === 'italic') return wrapInlineStyle(kids(), '*');
        return kids();
    }
  };

  const responseNodes = (container) => {
    for (let node = container.parentElement; node && node !== document.body; node = node.parentElement) {
      if (node.querySelectorAll('.feedback-container').length !== 1) continue;
      const found = [...node.querySelectorAll('ms-cmark-node')].filter(
        (n) => !n.parentElement.closest('ms-cmark-node') && !n.closest(THOUGHT_SELECTOR)
      );
      if (found.length) return found;
    }
    return [];
  };

  const writeClipboard = async (text) => {
    try {
      await navigator.clipboard.writeText(text);
      return true;
    } catch {
      const area = document.createElement('textarea');
      area.value = text;
      area.style.cssText = 'position:fixed;top:0;left:0;opacity:0';
      document.body.appendChild(area);
      area.focus({ preventScroll: true });
      area.select();
      const ok = document.execCommand('copy');
      area.remove();
      return ok;
    }
  };

  const makeCopyButton = (container) => {
    const template = container.querySelector('button');
    if (!template) return null;

    const button = template.cloneNode(true);
    for (const attr of ['jslog', 'aria-describedby', 'cdk-describedby-host', 'mattooltip']) {
      button.removeAttribute(attr);
    }
    button.setAttribute('aria-label', 'Copy response');
    button.setAttribute('title', 'Copy response as Markdown');
    button.setAttribute('data-ast-copy', '1');

    const icon = button.querySelector('.material-symbols-outlined');
    if (!icon) return null;
    icon.textContent = 'content_copy';

    let resetTimer = null;
    const flash = (name) => {
      clearTimeout(resetTimer);
      icon.textContent = name;
      resetTimer = setTimeout(() => {
        icon.textContent = 'content_copy';
      }, 1500);
    };

    button.addEventListener('click', async (e) => {
      e.preventDefault();
      e.stopPropagation();
      const nodes = responseNodes(container);
      const text = nodes
        .map(toMd)
        .join('\n\n')
        .replace(/[ \t]+\n/g, '\n')
        .replace(/\n{3,}/g, '\n\n')
        .trim();
      if (!text) return flash('error');
      flash((await writeClipboard(text)) ? 'check' : 'error');
    });

    return button;
  };

  const syncCopyButtons = () => {
    if (!settings.copyButton) {
      for (const b of document.querySelectorAll('[data-ast-copy]')) b.remove();
      return;
    }
    for (const container of document.querySelectorAll('.feedback-container')) {
      if (container.querySelector('[data-ast-copy]')) continue;
      const button = makeCopyButton(container);
      if (button) container.appendChild(button);
    }
  };

  const sync = () => {
    ensureStyle();
    applyPanel();
    syncCopyButtons();
  };

  let scheduled = false;
  const start = () => {
    ensureStyle();
    new MutationObserver(() => {
      if (scheduled) return;
      scheduled = true;
      requestAnimationFrame(() => {
        scheduled = false;
        sync();
      });
    }).observe(document.documentElement, { childList: true, subtree: true });
    sync();
  };

  if (document.documentElement) {
    start();
  } else {
    const waiter = new MutationObserver(() => {
      if (!document.documentElement) return;
      waiter.disconnect();
      start();
    });
    waiter.observe(document, { childList: true });
  }

  const registerMenu = (key) => {
    GM_registerMenuCommand(
      `${settings[key] ? '✅ ' : '❌ '}${LABELS[key]}`,
      () => {
        settings[key] = !settings[key];
        GM_setValue(key, settings[key]);
        sync();
        registerMenu(key);
      },
      { id: `ast-${key}`, autoClose: false }
    );
  };
  Object.keys(DEFAULTS).forEach(registerMenu);

  let pointerTarget = null;
  const trackPointer = (e) => { pointerTarget = e.target; };
  document.addEventListener('pointermove', trackPointer, { capture: true, passive: true });
  document.addEventListener('pointerdown', trackPointer, { capture: true, passive: true });

  let cachedScroller = null;

  const isScrollable = (el) => {
    if (!(el instanceof Element) || el === document.documentElement || el === document.body) return false;
    if (el.tagName === 'TEXTAREA' || el.closest('.monaco-editor, .console-right-panel')) return false;
    const overflow = getComputedStyle(el).overflowY;
    return /(auto|scroll|overlay)/.test(overflow) && el.scrollHeight > el.clientHeight + 1 && el.clientHeight > 150;
  };

  const scrollableAncestor = (el) => {
    for (let node = el; node && node !== document.documentElement; node = node.parentElement) {
      if (isScrollable(node)) return node;
    }
    return null;
  };

  const findScroller = () => {
    const fromPointer = pointerTarget && pointerTarget.isConnected ? scrollableAncestor(pointerTarget) : null;
    if (fromPointer) {
      cachedScroller = fromPointer;
      return fromPointer;
    }
    if (cachedScroller && cachedScroller.isConnected && isScrollable(cachedScroller)) return cachedScroller;
    const fromChat =
      scrollableAncestor(document.querySelector('ms-autoscroll-container')) ||
      scrollableAncestor(document.querySelector('ms-cmark-node'));
    if (fromChat) cachedScroller = fromChat;
    return fromChat;
  };

  const INTERACTIVE = [
    'input', 'textarea', 'select', '[contenteditable="true"]',
    '[role="textbox"]', '[role="combobox"]', '[role="listbox"]',
    '[role="menu"]', '[role="menuitem"]', '[role="option"]',
    '[role="slider"]', '[role="radiogroup"]', '[role="radio"]',
    '[role="tablist"]', '[role="tab"]'
  ].join(',');

  const isEditable = (el) => el instanceof Element && (el.isContentEditable || !!el.closest(INTERACTIVE));
  const isClickable = (el) =>
    el instanceof Element && !!el.closest('button,a,summary,[role="button"],[role="checkbox"],[role="switch"]');

  document.addEventListener('keydown', (e) => {
    if (!settings.keyScroll || e.defaultPrevented || e.ctrlKey || e.altKey || e.metaKey) return;
    const isSpace = e.key === ' ';
    if (e.shiftKey && !isSpace) return;

    const target = e.composedPath()[0];
    if (isEditable(target)) return;
    if (isSpace && isClickable(target)) return;

    const scroller = findScroller();
    if (!scroller) return;

    const page = Math.max(scroller.clientHeight * 0.9, 100);
    let handled = true;
    switch (e.key) {
      case 'PageDown': scroller.scrollBy({ top: page }); break;
      case 'PageUp': scroller.scrollBy({ top: -page }); break;
      case ' ': scroller.scrollBy({ top: e.shiftKey ? -page : page }); break;
      case 'ArrowDown': scroller.scrollBy({ top: 60 }); break;
      case 'ArrowUp': scroller.scrollBy({ top: -60 }); break;
      case 'Home': scroller.scrollTo({ top: 0 }); break;
      case 'End': scroller.scrollTo({ top: scroller.scrollHeight }); break;
      default: handled = false;
    }
    if (handled) e.preventDefault();
  }, true);

  let passThrough = false;

  const isChatInput = (el) =>
    el instanceof Element &&
    (el.tagName === 'TEXTAREA' || (el.isContentEditable && el.tagName !== 'INPUT')) &&
    !el.closest('.monaco-editor, .console-right-panel, [role="dialog"], .cdk-overlay-pane, ms-system-instructions');

  const insertNewline = (el) => {
    const command = el.tagName === 'TEXTAREA' ? 'insertText' : 'insertLineBreak';
    const ok = document.execCommand(command, false, command === 'insertText' ? '\n' : undefined);
    if (!ok && el.tagName === 'TEXTAREA') {
      el.setRangeText('\n', el.selectionStart, el.selectionEnd, 'end');
      el.dispatchEvent(new Event('input', { bubbles: true }));
    }
  };

  const fireKey = (el, ctrlKey) => {
    const ev = new KeyboardEvent('keydown', {
      key: 'Enter',
      code: 'Enter',
      keyCode: 13,
      which: 13,
      ctrlKey,
      bubbles: true,
      cancelable: true,
      composed: true
    });
    passThrough = true;
    try {
      el.dispatchEvent(ev);
    } finally {
      passThrough = false;
    }
    return ev.defaultPrevented;
  };

  const isSendBtn = (b) =>
    b.classList.contains('send-button') ||
    /^(send|run|submit)\b/i.test((b.getAttribute('aria-label') || '').trim());

  const findSendButton = (el) => {
    const primary = el.closest('.input-container, ms-prompt-input-wrapper, form');
    if (primary) {
      const btn = [...primary.querySelectorAll('button')].find(isSendBtn);
      if (btn) return btn;
    }
    for (let node = el.parentElement, depth = 0; node && node !== document.body && depth < 6; node = node.parentElement, depth++) {
      const btn = [...node.querySelectorAll('button')].find(isSendBtn);
      if (btn) return btn;
    }
    return null;
  };

  const send = (el) => {
    const button = findSendButton(el);
    if (button) {
      if (button.disabled || button.getAttribute('aria-disabled') === 'true') return;
      button.click();
      return;
    }
    if (fireKey(el, false)) return;
    if (fireKey(el, true)) return;
    insertNewline(el);
  };

  document.addEventListener('keydown', (e) => {
    if (!settings.enterSend || passThrough) return;
    if (e.key !== 'Enter' || e.isComposing || e.ctrlKey || e.altKey || e.metaKey) return;
    const target = e.composedPath()[0];
    if (!isChatInput(target)) return;
    e.preventDefault();
    e.stopImmediatePropagation();
    if (e.shiftKey) insertNewline(target);
    else send(target);
  }, true);
})();
