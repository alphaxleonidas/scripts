
// ==UserScript==
// @name         Remove AI Tracking Parameters
// @namespace    https://tampermonkey.net/
// @version      1.0
// @description  Remove ChatGPT and Perplexity UTM parameters from links
// @match        *://*/*
// @run-at       document-start
// @grant        none
// ==/UserScript==

(function () {
    'use strict';

    const trackingSources = [
        'chatgpt.com',
        'perplexity.ai',
        'perplexity'
    ];

    function cleanLink(link) {
        try {
            const url = new URL(link.href);

            const source = url.searchParams.get('utm_source');

            if (source && trackingSources.includes(source.toLowerCase())) {
                url.searchParams.delete('utm_source');
                link.href = url.href;
            }
        } catch (e) {
            // Ignore invalid URLs
        }
    }

    function cleanAllLinks(root = document) {
        if (root.matches?.('a[href]')) {
            cleanLink(root);
        }

        root.querySelectorAll?.('a[href]').forEach(cleanLink);
    }

    // Clean existing links
    cleanAllLinks();

    // Clean dynamically added links
    const observer = new MutationObserver(mutations => {
        for (const mutation of mutations) {
            mutation.addedNodes.forEach(node => {
                if (node.nodeType === Node.ELEMENT_NODE) {
                    cleanAllLinks(node);
                }
            });

            if (mutation.type === 'attributes') {
                cleanLink(mutation.target);
            }
        }
    });

    observer.observe(document, {
        childList: true,
        subtree: true,
        attributes: true,
        attributeFilter: ['href']
    });
})();
