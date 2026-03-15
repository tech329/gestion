const loaderStartTime = Date.now();
const MIN_LOADER_TIME = 1200;

function hideLoadingScreen() {
    const loadingScreen = document.getElementById('loading-screen');
    if (!loadingScreen) {
        return;
    }

    const elapsed = Date.now() - loaderStartTime;
    const remainingTime = Math.max(0, MIN_LOADER_TIME - elapsed);

    window.setTimeout(function () {
        loadingScreen.classList.add('fade-out');
        window.setTimeout(function () {
            loadingScreen.style.display = 'none';
        }, 300);
    }, remainingTime);
}

function showToast(message, type) {
    const container = document.getElementById('toast-container');
    const toast = document.createElement('div');
    toast.className = 'toast ' + (type || 'info');
    toast.innerHTML = '<i class="fas fa-circle-info"></i><span>' + message + '</span>';
    container.appendChild(toast);

    window.setTimeout(function () {
        toast.remove();
    }, 3200);
}

function renderSession(session) {
    const name = session.name || 'Usuario';
    const email = session.email || 'sin-correo';
    const role = (session.rol || 'usuario').replace(/,/g, ' / ');
    const initial = name.charAt(0).toUpperCase();

    document.getElementById('sidebar-avatar').textContent = initial;
    document.getElementById('sidebar-name').textContent = name;
    document.getElementById('sidebar-email').textContent = email;
    document.getElementById('sidebar-role').textContent = role;
    document.getElementById('header-name').textContent = name;
    document.getElementById('header-role').textContent = role;

    if (document.getElementById('headline-name')) {
        document.getElementById('headline-name').textContent = name;
    }

    if (document.getElementById('hero-role')) {
        document.getElementById('hero-role').textContent = role;
    }
}

function buildMockPayload(module) {
    return {
        mode: 'mock',
        module: module.id,
        action: 'open-module',
        resource: module.id,
        payload: {
            section: 'pc',
            reason: 'modulo aun no migrado'
        },
        timestamp: new Date().toISOString()
    };
}

function getModuleStatusLabel(module) {
    return module && module.status === 'live' ? 'Activo' : 'Mock';
}

function canOpenModule(module) {
    return Boolean(module && module.pcPath && module.pcPath !== '#');
}

function getVisibleModules() {
    return APP_CONFIG.getAllModules().filter(function (module) {
        return module.enabled && TupakAuth.checkAccess(module.allowedRoles || []);
    });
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
        card.className = 'module-card ' + moduleStatus;
        card.innerHTML = [
            '<div class="module-icon"><i class="fas ' + module.icon + '"></i></div>',
            '<h3>' + module.name + '</h3>',
            '<p>' + module.description + '</p>',
            '<div class="module-meta">',
            '<span class="status-chip ' + (moduleStatus === 'live' ? 'is-live' : 'is-mock') + '">' + getModuleStatusLabel(module) + '</span>',
            '<i class="fas fa-arrow-up-right-from-square"></i>',
            '</div>'
        ].join('');

        card.addEventListener('click', function () {
            if (canOpenModule(module)) {
                window.location.href = module.pcPath;
                return;
            }

            const payload = buildMockPayload(module);
            console.log(payload);
            showToast(module.name + ' estará disponible próximamente.', 'info');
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
        TupakAuth.prefetchCajaCaches().catch(function () {
            // cache no bloqueante
        });
        hideLoadingScreen();
    });

    document.getElementById('logout-button').addEventListener('click', function () {
        TupakAuth.logout();
    });
});