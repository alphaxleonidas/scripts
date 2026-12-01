// ==UserScript==
// @name         Perplexity + ChatGPT Fast Paste
// @namespace    local.ai.fastpaste
// @version      1.0.0
// @description  Insert long pasted plain text directly into Perplexity and ChatGPT editors, bypassing heavy paste interception.
// @match        https://www.perplexity.ai/*
// @match        https://perplexity.ai/*
// @match        https://chatgpt.com/*
// @match        https://www.chatgpt.com/*
// @run-at       document-start
// @grant        none
// ==/UserScript==

(() => {
  "use strict";

  const MIN_LENGTH = 2000;   // Only intercept long pastes
  const CHUNK_SIZE = 4000;   // Characters per insertion
  const CHUNK_DELAY = 25;    // ms between insertions

  const isSupportedHost = () =>
    /(^|\.)perplexity\.ai$/.test(location.hostname) ||
    /(^|\.)chatgpt\.com$/.test(location.hostname);

  if (!isSupportedHost()) return;

  const findEditable = () => {
    const active = document.activeElement;

    // Prefer the currently focused editor.
    if (active?.isContentEditable) return active;
    if (active instanceof HTMLTextAreaElement || active instanceof HTMLInputElement) {
      return active;
    }

    // ChatGPT / Perplexity composer fallbacks.
    return (
      document.querySelector('div[contenteditable="true"][role="textbox"]') ||
      document.querySelector('textarea[placeholder], textarea')
    );
  };

  const dispatchInput = (editable, text) => {
    editable.dispatchEvent(
      new InputEvent("input", {
        bubbles: true,
        cancelable: false,
        inputType: "insertText",
        data: text,
      })
    );
  };

  const insertIntoEditable = (editable, text) => {
    editable.focus();

    if (editable instanceof HTMLTextAreaElement || editable instanceof HTMLInputElement) {
      const start = editable.selectionStart ?? editable.value.length;
      const end = editable.selectionEnd ?? editable.value.length;

      editable.setRangeText(text, start, end, "end");
      editable.selectionStart = editable.selectionEnd = start + text.length;
      dispatchInput(editable, text);
      return;
    }

    // Works for contenteditable editors, including ProseMirror-based composers.
    const inserted = document.execCommand("insertText", false, text);

    if (!inserted) {
      // Fallback: insert at the current selection using DOM APIs.
      const selection = window.getSelection();
      if (selection && selection.rangeCount) {
        const range = selection.getRangeAt(0);
        range.deleteContents();
        range.insertNode(document.createTextNode(text));
        range.collapse(false);
      }
    }

    dispatchInput(editable, text);
  };

  const insertLongText = async (editable, text) => {
    for (let offset = 0; offset < text.length; offset += CHUNK_SIZE) {
      insertIntoEditable(editable, text.slice(offset, offset + CHUNK_SIZE));

      if (offset + CHUNK_SIZE < text.length) {
        await new Promise((resolve) => setTimeout(resolve, CHUNK_DELAY));
      }
    }
  };

  window.addEventListener(
    "paste",
    (event) => {
      const editable = findEditable();
      if (!editable) return;

      // Preserve normal behavior for files, images, and short text.
      const clipboard = event.clipboardData;
      const text = clipboard?.getData("text/plain");

      if (!text || text.length < MIN_LENGTH) return;
      if (clipboard?.files?.length) return;

      // Prevent the site's own paste handler from processing the large payload.
      event.preventDefault();
      event.stopImmediatePropagation();

      insertLongText(editable, text);
    },
    { capture: true }
  );
})();
