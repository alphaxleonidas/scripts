
// ==UserScript==
// @name         Gemini Auto Dismiss Sign-in Prompt
// @namespace    https://gemini.google.com/
// @version      1.0
// @author       Leonidas
// @description  Automatically clicks "Not now" on Gemini sign-in dialogs.
// @match        https://gemini.google.com/*
// @run-at       document-idle
// @grant        none
// ==/UserScript==

(function () {
    'use strict';

    function dismissSignInDialog() {
        const dialogs = document.querySelectorAll(
            'mat-dialog-container[role="dialog"]'
        );

        for (const dialog of dialogs) {
            // Make sure this is the Gemini sign-in prompt.
            const title = dialog.querySelector(
                '[data-test-id="gem-dialog-title"]'
            );

            if (!title ||
                title.textContent.trim() !==
                'Log in to access more features') {
                continue;
            }

            // Find the specific Not now button.
            const cancelButton = dialog.querySelector(
                '[data-test-id="cancel-button"] button'
            );

            if (
                cancelButton &&
                cancelButton.textContent.trim().toLowerCase() === 'not now' &&
                !cancelButton.disabled &&
                cancelButton.getAttribute('aria-disabled') !== 'true'
            ) {
                cancelButton.click();
            }
        }
    }

    // Detect dynamically added dialogs.
    const observer = new MutationObserver(() => {
        dismissSignInDialog();
    });

    observer.observe(document.documentElement, {
        childList: true,
        subtree: true
    });

    // Initial check.
    dismissSignInDialog();

})();
