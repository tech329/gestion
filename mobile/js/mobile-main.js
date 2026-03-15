const loaderStartTime = Date.now();
const MIN_LOADER_TIME = 1200;

function hideLoadingScreen() {
    const loadingScreen = document.getElementById('loading-screen');
    const elapsed = Date.now() - loaderStartTime;
    const remainingTime = Math.max(0, MIN_LOADER_TIME - elapsed);

    window.setTimeout(function () {
        loadingScreen.classList.add('fade-out');
        window.setTimeout(function () {
            loadingScreen.style.display = 'none';
        }, 300);
    }, remainingTime);
}

function showToast(message) {
    const toast = document.getElementById('mobile-toast');
    toast.textContent = message;
    toast.classList.remove('hidden');
    window.setTimeout(function () {
        toast.classList.add('hidden');
    }, 2800);
}

function renderSession(session) {
    const name = session.name || 'Usuario';
    const email = session.email || 'sin-correo';
    const role = (session.rol || 'usuario').replace(/,/g, ' / ');

    document.getElementById('mobile-avatar').textContent = name.charAt(0).toUpperCase();
    document.getElementById('welcome-name').textContent = name;
    document.getElementById('welcome-role').textContent = role;
    document.getElementById('welcome-email').textContent = email;
}

function getVisibleModules() {
    return APP_CONFIG.getAllModules().filter(function (module) {
        return module.enabled && TupakAuth.checkAccess(module.allowedRoles || []);
    });
}

function canOpenModule(module) {
    return Boolean(module && module.mobilePath && module.mobilePath !== '#');
}

function getModuleStatusLabel(module) {
    return module && module.status === 'live' ? 'Activo' : 'Mock';
}

function renderModules() {
    const grid = document.getElementById('modules-grid');
    const emptyState = document.getElementById('no-modules-state');
    const modules = getVisibleModules();
    grid.innerHTML = '';

    if (!modules.length) {
        emptyState.classList.remove('hidden');
        return;
    }

    emptyState.classList.add('hidden');

    modules.forEach(function (module) {
        const card = document.createElement('article');
        const moduleStatus = module && module.status === 'live' ? 'live' : 'mock';
        card.className = 'mobile-module-card';
        card.innerHTML = [
            '<div class="mobile-module-icon"><i class="fas ' + module.icon + '"></i></div>',
            '<div><h3>' + module.name + '</h3><p>' + module.description + '</p></div>',
            '<span class="status-chip ' + (moduleStatus === 'live' ? 'is-live' : 'is-mock') + '">' + getModuleStatusLabel(module) + '</span>'
        ].join('');

        card.addEventListener('click', function () {
            if (canOpenModule(module)) {
                window.location.href = module.mobilePath;
                return;
            }

            const payload = {
                mode: 'mock',
                module: module.id,
                action: 'open-module',
                resource: module.id,
                payload: {
                    section: 'mobile',
                    reason: 'modulo aun no migrado'
                },
                timestamp: new Date().toISOString()
            };

            console.log(payload);
            showToast(module.name + ' estará disponible próximamente.');
            TupakAuth.logUserAction('mock-open-module', payload);
        });

        grid.appendChild(card);
    });
}

document.addEventListener('DOMContentLoaded', function () {
    if (window.TupakViewport && typeof window.TupakViewport.update === 'function') {
        window.TupakViewport.update();
    }

    const protectedPage = TupakAuth.initializeProtectedPage({
        onSession: renderSession,
        onInvalid: function () {
            window.location.href = 'login.html';
        }
    });

    protectedPage.start().then(function (isValid) {
        if (!isValid) {
            return;
        }

        renderModules();
        if (window.TupakViewport && typeof window.TupakViewport.update === 'function') {
            window.TupakViewport.update();
        }
        TupakAuth.prefetchCajaCaches().catch(function () {
            // cache no bloqueante
        });
        hideLoadingScreen();
    });

    document.getElementById('logout-button').addEventListener('click', function () {
        TupakAuth.logout();
    });
});