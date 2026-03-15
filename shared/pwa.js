(function () {
    'use strict';

    const VERSION_FALLBACK = (window.APP_CONFIG && window.APP_CONFIG.APP_VERSION) || '2.0.1';
    let controllerRefreshTriggered = false;

    function getCurrentSection() {
        const path = window.location.pathname.replace(/\\/g, '/');
        if (path.includes('/pc/')) {
            return 'pc';
        }
        if (path.includes('/mobile/')) {
            return 'mobile';
        }
        return '';
    }

    function getRelativeRoot() {
        const path = window.location.pathname.replace(/\\/g, '/');
        const segments = path.split('/').filter(Boolean);
        const sectionIndex = segments.findIndex(function (segment) {
            return segment === 'pc' || segment === 'mobile';
        });

        if (sectionIndex === -1) {
            return './';
        }

        const currentDirectoryDepth = Math.max(segments.length - 1, 0);
        const levelsUp = Math.max(currentDirectoryDepth - sectionIndex, 0);
        return levelsUp === 0 ? './' : '../'.repeat(levelsUp);
    }

    function getManifestHref() {
        const root = getRelativeRoot();
        const section = getCurrentSection();
        if (section === 'pc') {
            return root + 'manifest-pc.webmanifest';
        }
        if (section === 'mobile') {
            return root + 'manifest-mobile.webmanifest';
        }
        return root + 'manifest.webmanifest';
    }

    function ensureManifestLink() {
        let link = document.querySelector('link[rel="manifest"]');
        if (!link) {
            link = document.createElement('link');
            link.rel = 'manifest';
            document.head.appendChild(link);
        }
        link.href = getManifestHref();
    }

    function ensureMeta(name, content) {
        let meta = document.querySelector('meta[name="' + name + '"]');
        if (!meta) {
            meta = document.createElement('meta');
            meta.name = name;
            document.head.appendChild(meta);
        }
        meta.content = content;
    }

    function activateWaitingWorker(worker) {
        if (!worker) {
            return;
        }
        worker.postMessage({ type: 'SKIP_WAITING' });
    }

    function watchInstallingWorker(worker) {
        if (!worker) {
            return;
        }

        worker.addEventListener('statechange', function () {
            if (worker.state === 'installed' && navigator.serviceWorker.controller) {
                activateWaitingWorker(worker);
            }
        });
    }

    async function registerServiceWorker() {
        if (!('serviceWorker' in navigator)) {
            return;
        }

        ensureManifestLink();
        ensureMeta('theme-color', '#001749');
        ensureMeta('apple-mobile-web-app-capable', 'yes');
        ensureMeta('apple-mobile-web-app-status-bar-style', 'default');

        try {
            const registration = await navigator.serviceWorker.register(getRelativeRoot() + 'sw.js', {
                scope: getRelativeRoot(),
                updateViaCache: 'none'
            });

            if (registration.waiting) {
                activateWaitingWorker(registration.waiting);
            }

            if (registration.installing) {
                watchInstallingWorker(registration.installing);
            }

            registration.addEventListener('updatefound', function () {
                watchInstallingWorker(registration.installing);
            });

            navigator.serviceWorker.addEventListener('controllerchange', function () {
                if (controllerRefreshTriggered) {
                    return;
                }
                controllerRefreshTriggered = true;
                window.location.reload();
            });

            window.addEventListener('load', function () {
                registration.update().catch(function () {
                    // silencioso
                });
            });

            navigator.serviceWorker.addEventListener('message', function (event) {
                if (event.data && event.data.type === 'SW_VERSION') {
                    document.querySelectorAll('[data-app-version]').forEach(function (node) {
                        node.textContent = event.data.version || VERSION_FALLBACK;
                    });
                }
            });

            if (navigator.serviceWorker.controller) {
                navigator.serviceWorker.controller.postMessage({ type: 'GET_VERSION' });
            }
        } catch (error) {
            console.error('No se pudo registrar el service worker:', error);
        }
    }

    document.addEventListener('DOMContentLoaded', registerServiceWorker);
})();