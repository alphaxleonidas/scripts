// ==UserScript==
// @name         Epic Games Store - Skip Age Gate
// @namespace    local.epic.agegate
// @version      1.0.0
// @description  Fills in the date of birth prompt on Epic Games Store pages
// @match        https://store.epicgames.com/*
// @run-at       document-idle
// @grant        none
// ==/UserScript==

(() => {
  "use strict";

  const BIRTH_DATE = { Month: 1, Day: 1, Year: 1990 };
  let busy = false;
  let handled = null;

  const waitFor = (find, timeout = 3000) =>
    new Promise((resolve, reject) => {
      const start = Date.now();
      const poll = () => {
        const result = find();
        if (result) return resolve(result);
        if (Date.now() - start > timeout) return reject(new Error("Timed out"));
        setTimeout(poll, 50);
      };
      poll();
    });

  const press = (element) => {
    for (const type of ["pointerdown", "mousedown", "pointerup", "mouseup"]) {
      const EventType = type.startsWith("pointer") && window.PointerEvent ? PointerEvent : MouseEvent;
      element.dispatchEvent(new EventType(type, { bubbles: true, cancelable: true, button: 0 }));
    }
    element.click();
  };

  const select = async (gate, label, value) => {
    const box = gate.querySelector(`[role="combobox"][aria-label="${label}"]`);
    if (Number(box.textContent) === value) return;
    press(box);
    const option = await waitFor(() =>
      [...document.querySelectorAll('[role="option"]')].find(
        (item) => Number(item.textContent.trim()) === value
      )
    );
    press(option);
    await waitFor(() => Number(box.textContent) === value);
  };

  const run = async () => {
    const gate = document.querySelector('[data-testid="content-gate"]');
    if (busy || !gate || gate === handled) return;
    if (!gate.querySelector('[role="combobox"][aria-label="Year"]')) return;
    busy = true;
    handled = gate;
    try {
      for (const [label, value] of Object.entries(BIRTH_DATE)) {
        await select(gate, label, value);
      }
      const button = await waitFor(() =>
        [...gate.querySelectorAll("button")].find(
          (item) => item.textContent.trim() === "Continue" && !item.disabled
        )
      );
      press(button);
    } catch (error) {
      console.error("[age-gate]", error.message, gate.outerHTML, document.querySelector('[role="listbox"]')?.outerHTML);
    } finally {
      busy = false;
    }
  };

  new MutationObserver(run).observe(document.documentElement, { childList: true, subtree: true });
  run();
})();
