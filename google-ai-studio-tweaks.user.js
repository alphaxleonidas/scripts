// ==UserScript==
// @name         AI Studio Workspace Enhancements
// @namespace    https://aistudio.google.com/
// @version      1.2.0
// @author       Leonidas
// @description  Centers the chat area like Claude/ChatGPT, adjusts right panel width, unlocks ms-console-splitter, enables .code-editor word wrap, and sends chat prompts on Enter
// @match        https://aistudio.google.com/*
// @grant        none
// @run-at       document-idle
// ==/UserScript==

// Link: https://aistudio.google.com/apps

(() => {
  "use strict";

  const INITIAL_LEFT_PERCENT = 62;
  const MIN_LEFT_PX = 180;
  const MIN_RIGHT_PX = 160;
  const CHAT_MAX_WIDTH_PX = 760;

  let activeDrag = null;
  let disabledIframes = [];

  // 1. Center chat messages and composer like Claude / ChatGPT / Perplexity
  function ensureCenteredChatStyles() {
    if (document.getElementById("userscript-centered-chat-css")) return;
    const style = document.createElement("style");
    style.id = "userscript-centered-chat-css";
    style.textContent = `
      ms-code-assistant-chat .turn-container {
        width: 100% !important;
        max-width: ${CHAT_MAX_WIDTH_PX}px !important;
        margin-left: auto !important;
        margin-right: auto !important;
        box-sizing: border-box !important;
      }
      ms-code-assistant-chat .bottom-container .input-container,
      ms-code-assistant-chat .bottom-container .input-curtain-container,
      ms-code-assistant-chat .bottom-container ms-secret-in-prompt-warning {
        width: 100% !important;
        max-width: ${CHAT_MAX_WIDTH_PX}px !important;
        margin-left: auto !important;
        margin-right: auto !important;
        box-sizing: border-box !important;
      }
    `;
    document.head.appendChild(style);
  }

  // 2. Unlock ms-console-splitter & set wider central chat proportion
  function setLeftPanelWidth(container, leftPanel, splitter, targetWidthPx) {
    const rect = container.getBoundingClientRect();
    if (rect.width <= 0) return;
    const splitterWidth = splitter.getBoundingClientRect().width || 8;
    const maxLeft = Math.max(MIN_LEFT_PX, rect.width - MIN_RIGHT_PX - splitterWidth);
    const nextWidth = Math.min(Math.max(targetWidthPx, MIN_LEFT_PX), maxLeft);

    leftPanel.style.setProperty("flex", `0 0 ${nextWidth}px`, "important");
    leftPanel.style.setProperty("width", `${nextWidth}px`, "important");
  }

  function applyWidth(dragState, clientX) {
    const { container, leftPanel, splitter } = dragState;
    const rect = container.getBoundingClientRect();
    setLeftPanelWidth(container, leftPanel, splitter, clientX - rect.left);
  }

  function onMove(event) {
    if (!activeDrag) return;
    event.stopImmediatePropagation();
    applyWidth(activeDrag, event.clientX);
  }

  function onEnd() {
    if (!activeDrag) return;
    activeDrag = null;
    document.body.style.userSelect = "";
    document.body.style.cursor = "";

    disabledIframes.forEach((frame) => {
      frame.style.pointerEvents = frame.dataset.prevPointerEvents || "";
      delete frame.dataset.prevPointerEvents;
    });
    disabledIframes = [];
  }

  window.addEventListener("pointermove", onMove, true);
  window.addEventListener("mousemove", onMove, true);
  window.addEventListener("pointerup", onEnd, true);
  window.addEventListener("mouseup", onEnd, true);
  window.addEventListener("blur", onEnd);

  function attachSplitter() {
    const leftPanel = document.querySelector(".console-left-panel");
    const splitter = leftPanel?.nextElementSibling;
    const rightPanel = splitter?.nextElementSibling;
    const container = leftPanel?.parentElement;

    if (!leftPanel || !splitter || !rightPanel || !container) return;
    if (splitter.tagName.toLowerCase() !== "ms-console-splitter") return;
    if (splitter.dataset.splitterUnlocked === "1") return;

    splitter.dataset.splitterUnlocked = "1";
    leftPanel.style.setProperty("max-width", "none", "important");
    rightPanel.style.setProperty("flex", "1 1 0%", "important");
    rightPanel.style.setProperty("min-width", MIN_RIGHT_PX + "px", "important");
    splitter.style.cursor = "col-resize";

    const containerWidth = container.getBoundingClientRect().width;
    if (containerWidth > 0) {
      setLeftPanelWidth(
        container,
        leftPanel,
        splitter,
        Math.round((INITIAL_LEFT_PERCENT / 100) * containerWidth)
      );
    }

    const onStart = (event) => {
      if (event.button !== undefined && event.button !== 0) return;
      event.preventDefault();
      event.stopImmediatePropagation();

      activeDrag = { container, leftPanel, splitter };
      document.body.style.userSelect = "none";
      document.body.style.cursor = "col-resize";

      disabledIframes = Array.from(document.querySelectorAll("iframe"));
      disabledIframes.forEach((frame) => {
        frame.dataset.prevPointerEvents = frame.style.pointerEvents || "";
        frame.style.pointerEvents = "none";
      });
    };

    splitter.addEventListener("pointerdown", onStart, true);
    splitter.addEventListener("mousedown", onStart, true);
  }

  // 2. Enable word wrap inside .code-editor (Monaco native API with CSS fallback)
  function ensureFallbackWrapStyles() {
    if (document.getElementById("userscript-code-wrap-css")) return;
    const style = document.createElement("style");
    style.id = "userscript-code-wrap-css";
    style.textContent = `
      .code-editor.userscript-css-wrap .editor-scrollable {
        overflow-y: auto !important;
        overflow-x: hidden !important;
      }
      .code-editor.userscript-css-wrap .lines-content,
      .code-editor.userscript-css-wrap .view-lines,
      .code-editor.userscript-css-wrap .view-overlays {
        width: 100% !important;
        max-width: 100% !important;
        height: auto !important;
      }
      .code-editor.userscript-css-wrap .view-line {
        position: relative !important;
        top: auto !important;
        height: auto !important;
        min-height: 16px !important;
        white-space: pre-wrap !important;
        overflow-wrap: anywhere !important;
        word-break: break-word !important;
      }
    `;
    document.head.appendChild(style);
  }

  function findMonacoEditorInstance(root) {
    const candidates = [
      root,
      root.querySelector("ms-console-editor"),
      root.querySelector(".editor"),
      root.querySelector(".monaco-editor"),
    ].filter(Boolean);

    const seen = new Set();

    function inspect(obj, depth) {
      if (!obj || typeof obj !== "object" || seen.has(obj) || depth > 4) return null;
      if (obj instanceof Node && depth > 0) return null;
      seen.add(obj);

      if (typeof obj.updateOptions === "function" && typeof obj.getModel === "function") {
        return obj;
      }

      if (Array.isArray(obj)) {
        for (const item of obj) {
          const found = inspect(item, depth + 1);
          if (found) return found;
        }
        return null;
      }

      for (const key of Object.keys(obj)) {
        if (
          key.startsWith("__ng") ||
          key.toLowerCase().includes("editor") ||
          key.toLowerCase().includes("monaco")
        ) {
          const found = inspect(obj[key], depth + 1);
          if (found) return found;
        }
      }
      return null;
    }

    for (const el of candidates) {
      const ngComp = window.ng?.getComponent?.(el);
      if (ngComp) {
        const fromNg = inspect(ngComp, 1);
        if (fromNg) return fromNg;
      }
      const direct = inspect(el, 0);
      if (direct) return direct;
      if (Array.isArray(el.__ngContext__)) {
        const fromCtx = inspect(el.__ngContext__, 1);
        if (fromCtx) return fromCtx;
      }
    }
    return null;
  }

  function applyWordWrap(editor) {
    if (editor.getRawOptions?.()?.wordWrap !== "on") {
      editor.updateOptions({ wordWrap: "on" });
    }
  }

  function enableCodeEditorWordWrap() {
    let appliedNative = false;

    const globalEditors = window.monaco?.editor?.getEditors?.();
    if (Array.isArray(globalEditors) && globalEditors.length > 0) {
      globalEditors.forEach((editor) => {
        if (typeof editor.updateOptions === "function") {
          applyWordWrap(editor);
          appliedNative = true;
        }
      });
    }

    document.querySelectorAll(".code-editor").forEach((codeEditor) => {
      if (appliedNative) {
        codeEditor.classList.remove("userscript-css-wrap");
        return;
      }

      const editorInstance = findMonacoEditorInstance(codeEditor);
      if (editorInstance) {
        applyWordWrap(editorInstance);
        codeEditor.classList.remove("userscript-css-wrap");
        return;
      }

      ensureFallbackWrapStyles();
      codeEditor.classList.add("userscript-css-wrap");
    });
  }

  // 3. Send prompt on Enter in chat (Shift+Enter inserts a newline)
  window.addEventListener(
    "keydown",
    (event) => {
      if (event.key !== "Enter") return;
      if (event.shiftKey || event.ctrlKey || event.altKey || event.metaKey || event.isComposing) {
        return;
      }

      const target = event.target;
      if (!(target instanceof HTMLTextAreaElement)) return;

      const chatRoot = target.closest("ms-code-assistant-chat");
      if (!chatRoot) return;

      event.preventDefault();
      event.stopImmediatePropagation();

      const sendButton = chatRoot.querySelector(
        'button.send-button[aria-label="Send"], button[aria-label="Send"]'
      );
      if (!sendButton) return;

      const isDisabled =
        sendButton.disabled || sendButton.getAttribute("aria-disabled") === "true";

      if (!isDisabled) {
        sendButton.click();
      }
    },
    true
  );

  function initEnhancements() {
    ensureCenteredChatStyles();
    attachSplitter();
    enableCodeEditorWordWrap();
  }

  initEnhancements();

  const observer = new MutationObserver(() => {
    initEnhancements();
  });

  observer.observe(document.body, {
    childList: true,
    subtree: true,
  });
})();
