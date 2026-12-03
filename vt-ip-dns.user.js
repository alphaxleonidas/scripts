
// ==UserScript==
// @name         VirusTotal IP DNS Enricher
// @namespace    vt-dns-enricher
// @version      2.0
// @description  Add reverse DNS hostnames beside VirusTotal IP links
// @match        https://www.virustotal.com/gui/*
// @grant        none
// @run-at       document-idle
// ==/UserScript==

(() => {
    'use strict';

    const cache = new Map();
    const processed = new WeakSet();
    const observedRoots = new WeakSet();

    const SELECTOR = 'a[href*="/gui/ip-address/"]';

    // Extract IP from VirusTotal IP address link
    function getIP(anchor) {
        try {
            const url = new URL(anchor.href);
            const match = url.pathname.match(
                /\/gui\/ip-address\/([^/]+)/
            );

            if (!match) return null;

            const ip = decodeURIComponent(match[1]);

            const parts = ip.split('.');
            if (
                parts.length !== 4 ||
                !parts.every(p =>
                    /^\d{1,3}$/.test(p) &&
                    Number(p) <= 255
                )
            ) return null;

            return ip;
        } catch {
            return null;
        }
    }

    // Perform DNS PTR lookup
    async function lookupDNS(ip) {
        if (cache.has(ip)) return cache.get(ip);

        const promise = (async () => {
            try {
                const reverse = ip.split('.').reverse().join('.');
                const domain = reverse + '.in-addr.arpa';

                const response = await fetch(
                    'https://dns.google/resolve?name=' +
                    encodeURIComponent(domain) +
                    '&type=PTR'
                );

                if (!response.ok) {
                    throw new Error('DNS HTTP ' + response.status);
                }

                const data = await response.json();

                return [...new Set(
                    (data.Answer || [])
                        .filter(a => a.type === 12)
                        .map(a => a.data.replace(/\.$/, ''))
                )];

            } catch (error) {
                console.error('[VT DNS] Error:', ip, error);
                return null;
            }
        })();

        cache.set(ip, promise);

        const result = await promise;
        cache.set(ip, result);

        return result;
    }

    // Add hostname beside IP address
    async function enrich(anchor) {
        if (processed.has(anchor)) return;

        const ip = getIP(anchor);
        if (!ip) return;

        processed.add(anchor);

        const label = document.createElement('span');

        label.className = 'vt-dns-result';
        label.textContent = ' [DNS: loading...]';

        label.style.cssText = `
            display: inline-block;
            color: #16a34a;
            font-size: 12px;
            font-weight: 600;
            margin-left: 7px;
            white-space: normal;
        `;

        anchor.insertAdjacentElement('afterend', label);

        const names = await lookupDNS(ip);

        if (!label.isConnected) return;

        if (names === null) {
            label.textContent = ' [DNS: lookup failed]';
            label.style.color = '#dc8b30';
        } else if (names.length > 0) {
            label.textContent = ' [DNS: ' + names.join(', ') + ']';
            label.title = 'Reverse DNS / PTR records';
        } else {
            label.textContent = ' [DNS: No PTR record]';
            label.style.color = '#999';
        }
    }

    // Scan elements, including open shadow roots
    function scan(root) {
        if (!root) return;

        if (root.nodeType === Node.ELEMENT_NODE) {
            if (root.matches?.(SELECTOR)) {
                enrich(root);
            }

            if (root.shadowRoot) {
                observeRoot(root.shadowRoot);
            }
        }

        if (root.querySelectorAll) {
            root.querySelectorAll(SELECTOR).forEach(enrich);

            root.querySelectorAll('*').forEach(element => {
                if (element.shadowRoot) {
                    observeRoot(element.shadowRoot);
                }
            });
        }
    }

    // Observe DOM changes
    function observeRoot(root) {
        if (observedRoots.has(root)) return;

        observedRoots.add(root);

        scan(root);

        const observer = new MutationObserver(records => {
            records.forEach(record => {
                record.addedNodes.forEach(node => {
                    if (
                        node.nodeType === Node.ELEMENT_NODE ||
                        node.nodeType === Node.DOCUMENT_FRAGMENT_NODE
                    ) {
                        scan(node);
                    }
                });
            });
        });

        observer.observe(root, {
            childList: true,
            subtree: true
        });
    }

    // Initialize
    observeRoot(document);

    console.log(
        '[VT DNS] IP DNS Enricher v2.0 successfully initialized'
    );

})();
