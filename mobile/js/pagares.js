const PAGARES_WEBHOOK = 'https://lpn8nwebhook.luispintasolutions.com/webhook/carteraquery';
const REGULARIZAR_CREDITO_WEBHOOK = 'https://lpn8nwebhook.luispintasolutions.com/webhook/regularizar_credito';
const pagaresLoaderStartTime = Date.now();
const PAGARES_MIN_LOADER_TIME = 1200;

let pagaresData = [];
let filteredPagares = [];
let currentFilters = { search: '', status: 'all' };
let pendingConfirmAction = null;

function isAdminReadOnly() {
    return TupakAuth.checkAccess(['admin']);
}

function hideLoadingScreen() {
    const loadingScreen = document.getElementById('loading-screen');
    const elapsed = Date.now() - pagaresLoaderStartTime;
    const remainingTime = Math.max(0, PAGARES_MIN_LOADER_TIME - elapsed);

    window.setTimeout(function () {
        loadingScreen.classList.add('fade-out');
        window.setTimeout(function () {
            loadingScreen.style.display = 'none';
        }, 300);
    }, remainingTime);
}

function parseEuropeanNumber(value) {
    if (value === null || value === undefined || value === '') return 0;
    if (typeof value === 'number') return Number.isFinite(value) ? value : 0;
    const str = String(value).trim().replace(/\s+/g, '');
    if (!str) return 0;

    let normalized = str;
    if (str.includes(',') && str.includes('.')) {
        normalized = str.lastIndexOf(',') > str.lastIndexOf('.')
            ? str.replace(/\./g, '').replace(',', '.')
            : str.replace(/,/g, '');
    } else if (str.includes(',')) {
        normalized = str.replace(/\./g, '').replace(',', '.');
    } else if (/^\d{1,3}(\.\d{3})+$/.test(str)) {
        normalized = str.replace(/\./g, '');
    }

    const parsed = Number.parseFloat(normalized);
    return Number.isFinite(parsed) ? parsed : 0;
}

function formatAmount(value) {
    return parseEuropeanNumber(value).toLocaleString('es-ES', {
        minimumFractionDigits: 2,
        maximumFractionDigits: 2
    });
}

function formatDate(value) {
    if (!value) return 'N/A';
    const date = new Date(value);
    if (Number.isNaN(date.getTime())) return 'N/A';
    return date.toLocaleDateString('es-EC', {
        day: '2-digit',
        month: 'short',
        year: 'numeric'
    }).replace('.', '');
}

function getPagareStatus(item) {
    if (typeof item.regularizado === 'boolean') return item.regularizado;
    if (typeof item.regularizado_cred === 'boolean') return item.regularizado_cred;
    return Boolean(item.regularizado || item.regularizado_cred);
}

function setPagareStatus(item, value) {
    item.regularizado = value;
}

function renderSession(session) {
    const name = session.name || 'Usuario';
    document.getElementById('mobile-avatar').textContent = name.charAt(0).toUpperCase();
}

function checkModuleAccess() {
    return TupakAuth.checkAccess(['admin', 'pagares']);
}

async function fetchPagares() {
    const session = TupakAuth.getSession();
    if (!session) return [];

    const response = await fetch(PAGARES_WEBHOOK, {
        method: 'POST',
        headers: {
            'Content-Type': 'application/json',
            'Authorization': session.token || ''
        },
        body: JSON.stringify({
            cedula: session.cedula || '',
            rol: session.rol || '',
            asesor: session.name || '',
            correo: session.email || ''
        })
    });

    if (!response.ok) {
        throw new Error('HTTP error! status: ' + response.status);
    }

    const data = await response.json();
    return Array.isArray(data) ? data : [];
}

function updateStats(data) {
    document.getElementById('stat-records').textContent = data.length + ' registros';
    const total = data.reduce(function (sum, item) {
        return sum + parseEuropeanNumber(item.monto_aprobado);
    }, 0);
    document.getElementById('stat-amount').textContent = '$' + formatAmount(total) + ' en pagarés';
}

function applyFilters() {
    const term = currentFilters.search.trim().toLowerCase();

    filteredPagares = pagaresData.filter(function (item) {
        const matchesSearch = !term || [
            item.cedula_socio,
            item.nombre_socio,
            item.credito,
            item.asesor_credito,
            item.correo_asesor
        ].some(function (value) {
            return String(value || '').toLowerCase().includes(term);
        });

        const isRegularizado = getPagareStatus(item);
        const matchesStatus = currentFilters.status === 'all'
            || (currentFilters.status === 'regularizado' && isRegularizado)
            || (currentFilters.status === 'no-regularizado' && !isRegularizado);

        return matchesSearch && matchesStatus;
    }).sort(function (a, b) {
        return (new Date(b.fecha_hora).getTime() || 0) - (new Date(a.fecha_hora).getTime() || 0);
    });

    renderList(filteredPagares);
    updateStats(filteredPagares);
}

function renderList(data) {
    const container = document.getElementById('pagares-list');
    const emptyState = document.getElementById('empty-state');
    container.innerHTML = '';

    if (!data.length) {
        emptyState.classList.remove('hidden');
        return;
    }

    emptyState.classList.add('hidden');

    data.forEach(function (item) {
        const isRegularizado = getPagareStatus(item);
        const actionClass = isRegularizado ? 'detail-button mobile-regularize-button undo' : 'detail-button mobile-regularize-button';
        const actionIcon = isRegularizado ? 'fa-xmark' : 'fa-check';
        const actionTitle = isRegularizado ? 'Marcar como no regularizado' : 'Marcar como regularizado';
        const actions = [
            '<button type="button" class="detail-button" data-id="' + item.id + '"><i class="fas fa-eye"></i></button>'
        ];

        if (!isAdminReadOnly()) {
            actions.unshift('<button type="button" class="' + actionClass + '" data-regularize-id="' + item.id + '" title="' + actionTitle + '"><i class="fas ' + actionIcon + '"></i></button>');
        }

        const card = document.createElement('article');
        card.className = 'mobile-module-card credit-card';
        card.innerHTML = [
            '<div class="mobile-module-icon"><i class="fas fa-file-signature"></i></div>',
            '<div>',
            '<h3>' + (item.nombre_socio || '-') + '</h3>',
            '<p>' + (item.cedula_socio || '-') + ' · ' + (item.credito || '-') + '</p>',
            '<p>$' + formatAmount(item.monto_aprobado) + ' · ' + formatDate(item.fecha_hora) + '</p>',
            '<p><span class="status-badge ' + (isRegularizado ? 'ok' : 'warn') + '">' + (isRegularizado ? 'Regularizado' : 'Pendiente') + '</span></p>',
            '</div>',
            '<div class="mobile-action-stack">' + actions.join('') + '</div>'
        ].join('');
        container.appendChild(card);
    });

    container.querySelectorAll('[data-id]').forEach(function (button) {
        button.addEventListener('click', function () {
            openDetail(button.getAttribute('data-id'));
        });
    });

    container.querySelectorAll('[data-regularize-id]').forEach(function (button) {
        button.addEventListener('click', function () {
            toggleRegularizado(button.getAttribute('data-regularize-id'));
        });
    });
}

function openDetail(id) {
    const item = pagaresData.find(function (entry) {
        return String(entry.id) === String(id);
    });
    if (!item) return;

    document.getElementById('detail-name').textContent = item.nombre_socio || 'Detalle';
    document.getElementById('detail-grid').innerHTML = [
        ['Cédula', item.cedula_socio || '-'],
        ['Pagaré', item.credito || '-'],
        ['Monto', '$' + formatAmount(item.monto_aprobado)],
        ['Asesor', item.asesor_credito || item.correo_asesor || '-'],
        ['Estado', getPagareStatus(item) ? 'Regularizado' : 'No regularizado'],
        ['Fecha', formatDate(item.fecha_hora)]
    ].map(function (detail) {
        return '<div class="detail-item"><span>' + detail[0] + '</span><strong>' + detail[1] + '</strong></div>';
    }).join('');

    document.getElementById('detail-modal').classList.remove('hidden');
}

function closeDetail() {
    document.getElementById('detail-modal').classList.add('hidden');
}

function openConfirmModal(message, onAccept) {
    pendingConfirmAction = onAccept;
    document.getElementById('confirm-message').textContent = message;
    document.getElementById('confirm-modal').classList.remove('hidden');
}

function closeConfirmModal() {
    pendingConfirmAction = null;
    document.getElementById('confirm-modal').classList.add('hidden');
}

async function toggleRegularizado(id) {
    if (isAdminReadOnly()) {
        return;
    }

    const item = pagaresData.find(function (entry) {
        return String(entry.id) === String(id);
    });
    if (!item) return;

    const currentStatus = getPagareStatus(item);
    const newStatus = !currentStatus;
    const question = '¿Confirmas marcar el pagaré de ' + (item.nombre_socio || 'este socio') + ' como ' + (newStatus ? 'regularizado' : 'no regularizado') + '?';

    openConfirmModal(question, async function () {
        const session = TupakAuth.getSession();
        const payload = {
            id_credito: item.id,
            credito: item.credito || '',
            cedula_socio: item.cedula_socio || '',
            nombre_socio: item.nombre_socio || '',
            regularizado: newStatus,
            regularizado_cred: Boolean(item.regularizado_cred),
            cedula: session && session.cedula ? session.cedula : '',
            rol: session && session.rol ? session.rol : '',
            asesor: session && session.name ? session.name : '',
            correo: session && session.email ? session.email : '',
            accion: newStatus ? 'REGULARIZAR_PAGARE' : 'DESREGULARIZAR_PAGARE',
            timestamp: new Date().toISOString()
        };

        try {
            const response = await fetch(REGULARIZAR_CREDITO_WEBHOOK, {
                method: 'POST',
                headers: {
                    'Content-Type': 'application/json',
                    'Authorization': session && session.token ? session.token : ''
                },
                body: JSON.stringify(payload)
            });

            if (!response.ok) {
                throw new Error('HTTP error! status: ' + response.status);
            }

            setPagareStatus(item, newStatus);
            applyFilters();
        } catch (error) {
            console.error('Error al actualizar pagaré:', error);
        } finally {
            closeConfirmModal();
        }
    });
}

function bindEvents() {
    document.getElementById('search-input').addEventListener('input', function (event) {
        currentFilters.search = event.target.value;
        applyFilters();
    });

    document.getElementById('status-filter').addEventListener('change', function (event) {
        currentFilters.status = event.target.value;
        applyFilters();
    });

    document.getElementById('refresh-button').addEventListener('click', initModule);
    document.getElementById('close-detail-button').addEventListener('click', closeDetail);
    document.getElementById('detail-modal').addEventListener('click', function (event) {
        if (event.target.id === 'detail-modal') {
            closeDetail();
        }
    });
    document.getElementById('cancel-confirm-button').addEventListener('click', closeConfirmModal);
    document.getElementById('accept-confirm-button').addEventListener('click', function () {
        if (pendingConfirmAction) pendingConfirmAction();
    });
    document.getElementById('confirm-modal').addEventListener('click', function (event) {
        if (event.target.id === 'confirm-modal') {
            closeConfirmModal();
        }
    });
}

async function initModule() {
    if (!checkModuleAccess()) {
        window.location.href = 'index.html';
        return;
    }

    const data = await fetchPagares();
    pagaresData = data;
    applyFilters();
    hideLoadingScreen();
}

document.addEventListener('DOMContentLoaded', function () {
    const protectedPage = TupakAuth.initializeProtectedPage({
        onSession: renderSession,
        onInvalid: function () {
            window.location.href = 'login.html';
        }
    });

    bindEvents();

    protectedPage.start().then(function (isValid) {
        if (!isValid) return;
        initModule().catch(function (error) {
            console.error('Error al cargar pagarés:', error);
            hideLoadingScreen();
            document.getElementById('empty-state').classList.remove('hidden');
            document.getElementById('empty-state').querySelector('p').textContent = 'No fue posible obtener la información. Intenta nuevamente.';
        });
    });
});