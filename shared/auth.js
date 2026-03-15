(function () {
    'use strict';

    const SESSION_KEY = 'gestion_v2_session';
    const AUTH_WEBHOOKS = {
        LOGIN: 'https://lpn8nwebhook.luispintasolutions.com/webhook/fe0874fe-7554-4f7e-8744-9865bd673a1e',
        VERIFY: 'https://lpn8nwebhook.luispintasolutions.com/webhook/c672670b-5db3-4af5-bd91-bf594a1b915c',
        USER: 'https://lpn8nwebhook.luispintasolutions.com/webhook/user7441558qwqqwqqssa'
    };
    const SESSION_MAX_AGE_MS = 24 * 60 * 60 * 1000;
    const SESSION_GUARD_INTERVAL_MS = 60 * 1000;
    const QUERY_CACHE_PREFIX = 'gestion_v2_cache_';
    const QUERY_CACHE_KEYS = {
        cajaPapeletas: 'caja_papeletas',
        cajaLicitud: 'caja_licitud'
    };
    const QUERY_CACHE_WEBHOOKS = {
        cajaPapeletas: 'https://lpn8nwebhook.luispintasolutions.com/webhook/papeletas',
        cajaLicitud: 'https://lpn8nwebhook.luispintasolutions.com/webhook/licitud_fondos'
    };
    const RESPONSIVE_BREAKPOINTS = {
        mobileMaxWidth: 960,
        desktopMinWidth: 1180,
        debounceMs: 220
    };

    let responsiveRedirectTimer = null;
    let responsiveRedirectInProgress = false;
    let sessionGuardIntervalId = null;
    let sessionValidationInFlight = null;
    let modalScrollLockObserver = null;
    let sessionPrefetchPromise = null;

    function getDeviceProfile() {
        const userAgent = navigator.userAgent || navigator.vendor || window.opera || '';
        const dimensions = [window.innerWidth, window.innerHeight, window.screen && window.screen.width, window.screen && window.screen.height]
            .filter(function (value) {
                return Number.isFinite(value) && value > 0;
            });
        const shortSide = dimensions.length ? Math.min.apply(null, dimensions) : 0;
        const longSide = dimensions.length ? Math.max.apply(null, dimensions) : 0;
        const hasTouch = navigator.maxTouchPoints > 0 || 'ontouchstart' in window;
        const coarsePointer = window.matchMedia ? window.matchMedia('(pointer: coarse)').matches : false;
        const touchDevice = hasTouch || coarsePointer;
        const androidPhone = /Android.+Mobile/i.test(userAgent);
        const phoneUserAgent = /iPhone|iPod|Windows Phone|BlackBerry|Opera Mini|IEMobile|Mobile/i.test(userAgent) || androidPhone;
        const tabletUserAgent = /iPad|Tablet|PlayBook|Silk/i.test(userAgent) || (/Android/i.test(userAgent) && !/Mobile/i.test(userAgent));
        const isPhone = phoneUserAgent || (!tabletUserAgent && touchDevice && shortSide <= 915 && longSide <= 1600);
        const isTablet = tabletUserAgent || (!isPhone && touchDevice && shortSide > 915 && shortSide <= 1280 && longSide <= 1800);

        return {
            shortSide: shortSide,
            longSide: longSide,
            isPhone: isPhone,
            isTablet: isTablet,
            isMobile: isPhone || isTablet || (touchDevice && shortSide <= 1280)
        };
    }

    function isMobileDevice() {
        return getDeviceProfile().isMobile;
    }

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

    function getAppRootRelativePath() {
        const path = window.location.pathname.replace(/\\/g, '/');
        const segments = path.split('/').filter(Boolean);
        const sectionIndex = segments.findIndex(function (segment) {
            return segment === 'pc' || segment === 'mobile';
        });

        if (sectionIndex === -1) {
            return './';
        }

        const currentDirectoryDepth = Math.max(segments.length - 1, 0);
        const appRootDepth = sectionIndex;
        const levelsUp = Math.max(currentDirectoryDepth - appRootDepth, 0);

        return levelsUp === 0 ? './' : '../'.repeat(levelsUp);
    }

    function getRelativePathWithinSection() {
        const path = window.location.pathname.replace(/\\/g, '/');
        const segments = path.split('/').filter(Boolean);
        const sectionIndex = segments.findIndex(function (segment) {
            return segment === 'pc' || segment === 'mobile';
        });

        if (sectionIndex === -1) {
            return '';
        }

        return segments.slice(sectionIndex + 1).join('/');
    }

    function buildSectionUrl(section, relativePath) {
        return getAppRootRelativePath() + section + '/' + (relativePath || 'index.html');
    }

    function isLoginRoute() {
        const path = window.location.pathname.replace(/\\/g, '/');
        return path.endsWith('/login.html') || path === 'login.html';
    }

    function ensureAppIcons() {
        const iconHref = getAppRootRelativePath() + 'img/logo.webp';
        let iconLink = document.querySelector('link[rel="icon"]');

        if (!iconLink) {
            iconLink = document.createElement('link');
            iconLink.rel = 'icon';
            document.head.appendChild(iconLink);
        }

        iconLink.href = iconHref;
        iconLink.type = 'image/webp';
    }

    function syncModalScrollLock() {
        const hasVisibleModal = Boolean(document.querySelector('.detail-modal:not(.hidden), .terms-modal:not(.hidden)'));
        document.body.classList.toggle('modal-scroll-lock', hasVisibleModal);
    }

    function initModalScrollLock() {
        if (!document.body || modalScrollLockObserver) {
            syncModalScrollLock();
            return;
        }

        modalScrollLockObserver = new MutationObserver(function () {
            syncModalScrollLock();
        });

        modalScrollLockObserver.observe(document.body, {
            childList: true,
            subtree: true,
            attributes: true,
            attributeFilter: ['class']
        });

        syncModalScrollLock();
    }

    function getSessionPayload(session) {
        return {
            cedula: session && session.cedula ? session.cedula : '',
            rol: session && session.rol ? session.rol : '',
            nombre: session && session.name ? session.name : '',
            asesor: session && session.name ? session.name : '',
            correo: session && session.email ? session.email : ''
        };
    }

    function getQueryCacheStorageKey(cacheKey) {
        return QUERY_CACHE_PREFIX + String(cacheKey || '');
    }

    function clearQueryCaches() {
        Object.keys(QUERY_CACHE_KEYS).forEach(function (keyName) {
            localStorage.removeItem(getQueryCacheStorageKey(QUERY_CACHE_KEYS[keyName]));
        });
    }

    function clearSession() {
        clearQueryCaches();
        localStorage.removeItem(SESSION_KEY);
    }

    function getCachedQuery(cacheKey) {
        if (!cacheKey) {
            return null;
        }

        const rawValue = localStorage.getItem(getQueryCacheStorageKey(cacheKey));
        if (!rawValue) {
            return null;
        }

        try {
            const parsed = JSON.parse(rawValue);
            if (!parsed || typeof parsed !== 'object' || !Array.isArray(parsed.data)) {
                localStorage.removeItem(getQueryCacheStorageKey(cacheKey));
                return null;
            }

            const session = getSession();
            if (session && parsed.cedula && parsed.cedula !== session.cedula) {
                localStorage.removeItem(getQueryCacheStorageKey(cacheKey));
                return null;
            }

            return parsed;
        } catch (error) {
            localStorage.removeItem(getQueryCacheStorageKey(cacheKey));
            return null;
        }
    }

    function setCachedQuery(cacheKey, data, session) {
        if (!cacheKey || !Array.isArray(data)) {
            return null;
        }

        const ownerSession = session || getSession();
        const payload = {
            cacheKey: cacheKey,
            cedula: ownerSession && ownerSession.cedula ? ownerSession.cedula : '',
            ts: Date.now(),
            data: data
        };

        localStorage.setItem(getQueryCacheStorageKey(cacheKey), JSON.stringify(payload));
        return payload;
    }

    async function fetchProtectedQuery(url, session) {
        const activeSession = session || getSession();

        if (!activeSession || !activeSession.token) {
            throw new Error('No existe una sesión activa para consultar el servicio.');
        }

        const response = await fetch(url, {
            method: 'POST',
            headers: {
                'Content-Type': 'application/json',
                'Accept': 'application/json',
                'Authorization': activeSession.token
            },
            body: JSON.stringify(getSessionPayload(activeSession))
        });

        if (!response.ok) {
            throw new Error('HTTP error! status: ' + response.status);
        }

        const data = await response.json();
        if (Array.isArray(data)) return data;
        if (data && Array.isArray(data.data)) return data.data;
        if (data && Array.isArray(data.records)) return data.records;
        if (data && Array.isArray(data.items)) return data.items;
        return [];
    }

    async function fetchCachedProtectedQuery(cacheKey, url, options) {
        const settings = Object.assign({
            forceRefresh: false,
            session: null
        }, options || {});

        if (!settings.forceRefresh) {
            const cached = getCachedQuery(cacheKey);
            if (cached) {
                return cached.data;
            }
        }

        const data = await fetchProtectedQuery(url, settings.session || getSession());
        setCachedQuery(cacheKey, data, settings.session || getSession());
        return data;
    }

    function shouldPrefetchCajaCaches(session) {
        if (!session) {
            return false;
        }

        const roles = String(session.rol || '')
            .split(',')
            .map(function (role) {
                return role.trim().toLowerCase();
            })
            .filter(Boolean);

        return roles.includes('admin') || roles.includes('caja');
    }

    async function prefetchCajaCaches(options) {
        const settings = Object.assign({
            forceRefresh: false,
            session: null
        }, options || {});
        const session = settings.session || getSession();

        if (!shouldPrefetchCajaCaches(session)) {
            return [];
        }

        if (sessionPrefetchPromise && !settings.forceRefresh) {
            return sessionPrefetchPromise;
        }

        sessionPrefetchPromise = Promise.allSettled([
            fetchCachedProtectedQuery(QUERY_CACHE_KEYS.cajaPapeletas, QUERY_CACHE_WEBHOOKS.cajaPapeletas, {
                forceRefresh: settings.forceRefresh,
                session: session
            }),
            fetchCachedProtectedQuery(QUERY_CACHE_KEYS.cajaLicitud, QUERY_CACHE_WEBHOOKS.cajaLicitud, {
                forceRefresh: settings.forceRefresh,
                session: session
            })
        ]).finally(function () {
            sessionPrefetchPromise = null;
        });

        return sessionPrefetchPromise;
    }

    function dispatchSessionEvent(eventName, session) {
        window.dispatchEvent(new CustomEvent(eventName, {
            detail: {
                session: session || null
            }
        }));
    }

    function normalizeAllowedRole(rawRole) {
        return String(rawRole || '')
            .split(',')
            .map(function (role) {
                return role.trim().toLowerCase();
            })
            .filter(Boolean)
            .filter(function (role, index, items) {
                return items.indexOf(role) === index;
            })
            .join(',');
    }

    function isAllowedRole(rawRole) {
        return Boolean(normalizeAllowedRole(rawRole));
    }

    function normalizeUserResponse(rawData) {
        const data = Array.isArray(rawData) ? (rawData[0] || {}) : (rawData || {});

        return {
            cedula: data.cedula || data.ced || '',
            nombre: data.nombre || data.name || 'Usuario',
            correo: data.correo || data.email || '',
            whatsapp: data.whatsapp || data.numero || '',
            rol: normalizeAllowedRole(data.rol || data.roles || ''),
            activo: data.activo,
            token: data.token || ''
        };
    }

    function getSession() {
        const sessionData = localStorage.getItem(SESSION_KEY);

        if (!sessionData) {
            return null;
        }

        try {
            const parsed = JSON.parse(sessionData);

            if (!parsed || typeof parsed !== 'object') {
                clearSession();
                return null;
            }

            const session = {
                cedula: parsed.cedula || '',
                name: parsed.name || 'Usuario',
                email: parsed.email || '',
                whatsapp: parsed.whatsapp || '',
                rol: normalizeAllowedRole(parsed.rol || ''),
                token: parsed.token || '',
                ts: Number(parsed.ts)
            };

            if (!session.cedula || !session.token || !Number.isFinite(session.ts)) {
                clearSession();
                return null;
            }

            if (Date.now() - session.ts > SESSION_MAX_AGE_MS) {
                clearSession();
                return null;
            }

            return session;
        } catch (error) {
            clearSession();
            return null;
        }
    }

    function saveSession(data) {
        const session = {
            cedula: data.cedula,
            name: data.nombre || data.name || 'Usuario',
            email: data.correo || data.email || '',
            whatsapp: data.whatsapp || '',
            rol: normalizeAllowedRole(data.rol || data.roles || ''),
            token: data.token || '',
            ts: Date.now()
        };

        localStorage.setItem(SESSION_KEY, JSON.stringify(session));
        dispatchSessionEvent('gestion:session-updated', session);
        return session;
    }

    function getCurrentUser() {
        return getSession();
    }

    function getUserDisplayName() {
        const session = getSession();
        return session ? session.name : 'Usuario';
    }

    function getUserEmail() {
        const session = getSession();
        return session ? session.email : '';
    }

    function getUserRole() {
        const session = getSession();
        return session ? session.rol : '';
    }

    function getUserRoles() {
        const roleString = getUserRole();
        if (!roleString) {
            return [];
        }

        return roleString
            .split(',')
            .map(function (role) {
                return role.trim().toLowerCase();
            })
            .filter(Boolean);
    }

    function getUserCedula() {
        const session = getSession();
        return session ? session.cedula : null;
    }

    function checkAuth() {
        const session = getSession();
        return Boolean(session && session.token);
    }

    function checkAccess(allowedRoles) {
        if (!allowedRoles || !allowedRoles.length) {
            return true;
        }

        const userRoles = getUserRoles();
        if (!userRoles.length) {
            return false;
        }

        if (userRoles.includes('admin')) {
            return true;
        }

        return allowedRoles.some(function (role) {
            return userRoles.includes(String(role || '').trim().toLowerCase());
        });
    }

    function redirectToLogin() {
        const section = getCurrentSection() || (isMobileDevice() ? 'mobile' : 'pc');
        window.location.href = buildSectionUrl(section, 'login.html');
    }

    function invalidateSession(options) {
        const settings = Object.assign({
            redirect: !isLoginRoute()
        }, options || {});

        clearSession();
        dispatchSessionEvent('gestion:session-invalidated', null);

        if (settings.redirect) {
            redirectToLogin();
        }
    }

    async function checkTokenValidity(options) {
        const settings = Object.assign({
            redirectOnFailure: !isLoginRoute()
        }, options || {});
        const session = getSession();

        if (!session || !session.token) {
            if (settings.redirectOnFailure) {
                invalidateSession({ redirect: true });
            }
            return false;
        }

        if (sessionValidationInFlight) {
            return sessionValidationInFlight;
        }

        sessionValidationInFlight = (async function () {
            try {
                const response = await fetch(AUTH_WEBHOOKS.USER, {
                    method: 'POST',
                    headers: {
                        'Content-Type': 'application/json',
                        'Authorization': session.token
                    },
                    body: JSON.stringify({
                        cedula: session.cedula,
                        token: session.token
                    })
                });

                if (response.status === 401 || response.status === 403) {
                    invalidateSession({ redirect: settings.redirectOnFailure });
                    return false;
                }

                const responseText = await response.text();
                let rawData = {};

                try {
                    rawData = JSON.parse(responseText);
                } catch (error) {
                    rawData = {};
                }

                const data = normalizeUserResponse(rawData);
                const errorMessage = String(rawData && rawData.message ? rawData.message : '').toLowerCase();

                if (errorMessage.includes('token') || errorMessage.includes('sesion') || errorMessage.includes('no autorizado')) {
                    invalidateSession({ redirect: settings.redirectOnFailure });
                    return false;
                }

                saveSession({
                    cedula: data.cedula || session.cedula,
                    nombre: data.nombre || session.name,
                    correo: data.correo || session.email,
                    whatsapp: data.whatsapp || session.whatsapp,
                    rol: data.rol || session.rol,
                    token: session.token
                });

                return true;
            } catch (error) {
                return checkAuth();
            }
        })();

        try {
            return await sessionValidationInFlight;
        } finally {
            sessionValidationInFlight = null;
        }
    }

    async function requireAuth() {
        if (!checkAuth()) {
            invalidateSession();
            return false;
        }

        return checkTokenValidity();
    }

    async function loginWithCedula(cedula) {
        try {
            const response = await fetch(AUTH_WEBHOOKS.LOGIN, {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ cedula: cedula })
            });
            const data = await response.json();
            const normalizedRole = normalizeAllowedRole(data.rol || data.roles || '');

            if (data.nombre && (!(data.rol || data.roles) || normalizedRole)) {
                return {
                    success: true,
                    nombre: data.nombre,
                    numero: data.numero || '0000',
                    rol: normalizedRole
                };
            }

            return {
                success: false,
                error: (data.rol || data.roles) ? 'Usuario sin rol autorizado para ingresar' : 'Cedula no autorizada para el acceso'
            };
        } catch (error) {
            return {
                success: false,
                error: 'Error de conexion. Intente mas tarde.'
            };
        }
    }

    async function verifyOTP(cedula, otp) {
        try {
            const response = await fetch(AUTH_WEBHOOKS.VERIFY, {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ cedula: cedula, otp: String(otp || '').toUpperCase() })
            });
            const data = await response.json();

            if (!(data.token || data.success || response.ok)) {
                return {
                    success: false,
                    error: 'Codigo incorrecto o expirado'
                };
            }

            try {
                const userResponse = await fetch(AUTH_WEBHOOKS.USER, {
                    method: 'POST',
                    headers: {
                        'Content-Type': 'application/json',
                        'Authorization': data.token || ''
                    },
                    body: JSON.stringify({
                        cedula: cedula,
                        token: data.token || ''
                    })
                });

                const userText = await userResponse.text();
                let userRaw = {};

                try {
                    userRaw = JSON.parse(userText);
                } catch (error) {
                    userRaw = {};
                }

                const user = normalizeUserResponse(userRaw);
                const finalRole = user.rol || normalizeAllowedRole(data.rol || data.roles || '');

                if (!finalRole) {
                    return {
                        success: false,
                        error: 'Acceso denegado: usuario sin rol asignado'
                    };
                }

                return {
                    success: true,
                    session: saveSession({
                        cedula: user.cedula || cedula,
                        nombre: user.nombre || data.nombre || 'Usuario',
                        correo: user.correo || '',
                        whatsapp: user.whatsapp || data.numero || '',
                        rol: finalRole,
                        token: data.token || ''
                    })
                };
            } catch (error) {
                const fallbackRole = normalizeAllowedRole(data.rol || data.roles || '');

                if (!fallbackRole) {
                    return {
                        success: false,
                        error: 'Acceso denegado: no fue posible validar el rol'
                    };
                }

                return {
                    success: true,
                    session: saveSession({
                        cedula: cedula,
                        nombre: data.nombre || 'Usuario',
                        whatsapp: data.numero || '',
                        rol: fallbackRole,
                        token: data.token || ''
                    })
                };
            }
        } catch (error) {
            return {
                success: false,
                error: 'Error de conexion. Intente mas tarde.'
            };
        }
    }

    function logout() {
        invalidateSession({ redirect: true });
    }

    function initializeProtectedPage(options) {
        const settings = Object.assign({
            verifyOnStart: true,
            redirectOnFailure: true,
            onSession: null,
            onInvalid: null
        }, options || {});

        let disposed = false;

        function emitSession() {
            if (disposed) {
                return null;
            }

            const session = getSession();
            if (session && typeof settings.onSession === 'function') {
                settings.onSession(session);
            }
            return session;
        }

        function handleInvalid() {
            if (disposed) {
                return;
            }

            if (typeof settings.onInvalid === 'function') {
                settings.onInvalid();
                return;
            }

            if (settings.redirectOnFailure) {
                invalidateSession({ redirect: true });
            }
        }

        function updatedListener(event) {
            const session = event.detail && event.detail.session ? event.detail.session : getSession();
            if (session && typeof settings.onSession === 'function') {
                settings.onSession(session);
            }
        }

        function invalidatedListener() {
            handleInvalid();
        }

        window.addEventListener('gestion:session-updated', updatedListener);
        window.addEventListener('gestion:session-invalidated', invalidatedListener);

        return {
            start: async function () {
                const session = emitSession();

                if (!session) {
                    handleInvalid();
                    return false;
                }

                if (!settings.verifyOnStart) {
                    return true;
                }

                const isValid = await checkTokenValidity({ redirectOnFailure: settings.redirectOnFailure });
                if (!isValid) {
                    handleInvalid();
                    return false;
                }

                emitSession();
                return true;
            },
            stop: function () {
                if (disposed) {
                    return;
                }

                disposed = true;
                window.removeEventListener('gestion:session-updated', updatedListener);
                window.removeEventListener('gestion:session-invalidated', invalidatedListener);
            }
        };
    }

    function getResponsiveTargetSection() {
        const currentSection = getCurrentSection();
        const relativePath = getRelativePathWithinSection();
        const width = window.innerWidth || getDeviceProfile().shortSide || 0;
        const isIndexOrLogin = relativePath === 'index.html' || relativePath === 'login.html';

        if (!currentSection || !isIndexOrLogin) {
            return '';
        }

        if (currentSection === 'pc' && width <= RESPONSIVE_BREAKPOINTS.mobileMaxWidth) {
            return 'mobile';
        }

        if (currentSection === 'mobile' && !getDeviceProfile().isPhone && width >= RESPONSIVE_BREAKPOINTS.desktopMinWidth) {
            return 'pc';
        }

        return '';
    }

    function syncResponsiveExperience() {
        if (responsiveRedirectInProgress) {
            return;
        }

        const targetSection = getResponsiveTargetSection();
        if (!targetSection) {
            return;
        }

        responsiveRedirectInProgress = true;
        window.location.replace(buildSectionUrl(targetSection, getRelativePathWithinSection()));
    }

    function queueResponsiveExperienceSync() {
        if (responsiveRedirectTimer) {
            window.clearTimeout(responsiveRedirectTimer);
        }

        responsiveRedirectTimer = window.setTimeout(function () {
            responsiveRedirectTimer = null;
            syncResponsiveExperience();
        }, RESPONSIVE_BREAKPOINTS.debounceMs);
    }

    function initResponsiveSectionSync() {
        if (!getCurrentSection()) {
            return;
        }

        syncResponsiveExperience();
        window.addEventListener('resize', queueResponsiveExperienceSync, { passive: true });
        window.addEventListener('orientationchange', queueResponsiveExperienceSync, { passive: true });
    }

    function initSessionGuard() {
        if (!getCurrentSection()) {
            return;
        }

        if (!isLoginRoute() && !checkAuth()) {
            invalidateSession({ redirect: true });
            return;
        }

        if (sessionGuardIntervalId) {
            return;
        }

        sessionGuardIntervalId = window.setInterval(function () {
            if (document.hidden) {
                return;
            }

            if (!checkAuth()) {
                invalidateSession({ redirect: !isLoginRoute() });
                return;
            }

            checkTokenValidity({ redirectOnFailure: !isLoginRoute() });
        }, SESSION_GUARD_INTERVAL_MS);

        window.addEventListener('focus', function () {
            if (checkAuth()) {
                checkTokenValidity({ redirectOnFailure: !isLoginRoute() });
            }
        });
    }

    async function logUserAction(action, detail) {
        const session = getSession();

        if (!session || !session.token) {
            return;
        }

        try {
            await fetch(AUTH_WEBHOOKS.USER, {
                method: 'POST',
                keepalive: true,
                headers: {
                    'Content-Type': 'application/json',
                    'Authorization': session.token
                },
                body: JSON.stringify({
                    cedula: session.cedula,
                    token: session.token,
                    accion: action,
                    detalle: detail,
                    ts: new Date().toISOString()
                })
            });
        } catch (error) {
            // silencioso
        }
    }

    window.TupakAuth = {
        getSession: getSession,
        saveSession: saveSession,
        getCurrentUser: getCurrentUser,
        getUserDisplayName: getUserDisplayName,
        getUserEmail: getUserEmail,
        getUserRole: getUserRole,
        getUserRoles: getUserRoles,
        getUserCedula: getUserCedula,
        getSessionPayload: getSessionPayload,
        getDeviceProfile: getDeviceProfile,
        isMobileDevice: isMobileDevice,
        checkAuth: checkAuth,
        checkAccess: checkAccess,
        requireAuth: requireAuth,
        checkTokenValidity: checkTokenValidity,
        validateRoles: isAllowedRole,
        normalizeAllowedRole: normalizeAllowedRole,
        isAllowedRole: isAllowedRole,
        loginWithCedula: loginWithCedula,
        verifyOTP: verifyOTP,
        logout: logout,
        clearSession: clearSession,
        getCachedQuery: getCachedQuery,
        setCachedQuery: setCachedQuery,
        fetchProtectedQuery: fetchProtectedQuery,
        fetchCachedProtectedQuery: fetchCachedProtectedQuery,
        prefetchCajaCaches: prefetchCajaCaches,
        QUERY_CACHE_KEYS: QUERY_CACHE_KEYS,
        initializeProtectedPage: initializeProtectedPage,
        logUserAction: logUserAction,
        AUTH_WEBHOOKS: AUTH_WEBHOOKS
    };

    if (document.readyState === 'loading') {
        document.addEventListener('DOMContentLoaded', function () {
            ensureAppIcons();
            initModalScrollLock();
            initResponsiveSectionSync();
            initSessionGuard();
        }, { once: true });
    } else {
        ensureAppIcons();
        initModalScrollLock();
        initResponsiveSectionSync();
        initSessionGuard();
    }
})();