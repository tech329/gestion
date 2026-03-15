const CREDITOS_WEBHOOK = 'https://lpn8nwebhook.luispintasolutions.com/webhook/carteraquery';
const loaderStartTime = Date.now();
const MIN_LOADER_TIME = 1200;

let creditosData = [];
let filteredData = [];
let currentFilters = { search: '', status: 'all' };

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

function renderSession(session) {
    const name = session.name || 'Usuario';
    document.getElementById('mobile-avatar').textContent = name.charAt(0).toUpperCase();
}

function getVisibleDataByRole(data) {
    const session = TupakAuth.getSession();
    const isAdmin = TupakAuth.checkAccess(['admin']);
    const isAsesor = TupakAuth.checkAccess(['asesor']);
    const isCreditos = TupakAuth.checkAccess(['creditos']);

    if (isAsesor && !isAdmin && !isCreditos && session && session.email) {
        return data.filter(function (item) {
            return String(item.correo_asesor || '').toLowerCase() === String(session.email || '').toLowerCase();
        });
    }

    return data;
}

async function fetchCreditos() {
    const session = TupakAuth.getSession();
    if (!session) return [];

    const response = await fetch(CREDITOS_WEBHOOK, {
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
    document.getElementById('stat-amount').textContent = '$' + formatAmount(total) + ' colocados';
}

function applyFilters() {
    const term = currentFilters.search.trim().toLowerCase();

    filteredData = creditosData.filter(function (item) {
        const matchesSearch = !term || [
            item.cedula_socio,
            item.nombre_socio,
            item.credito,
            item.asesor_credito,
            item.correo_asesor
        ].some(function (value) {
            return String(value || '').toLowerCase().includes(term);
        });

        const isRegularizado = Boolean(item.regularizado_cred);
        const matchesStatus = currentFilters.status === 'all'
            || (currentFilters.status === 'regularizado' && isRegularizado)
            || (currentFilters.status === 'no-regularizado' && !isRegularizado);

        return matchesSearch && matchesStatus;
    }).sort(function (a, b) {
        return (new Date(b.fecha_hora).getTime() || 0) - (new Date(a.fecha_hora).getTime() || 0);
    });

    renderList(filteredData);
    updateStats(filteredData);
}

function renderList(data) {
    const container = document.getElementById('creditos-list');
    const emptyState = document.getElementById('empty-state');
    container.innerHTML = '';

    if (!data.length) {
        emptyState.classList.remove('hidden');
        return;
    }

    emptyState.classList.add('hidden');

    data.forEach(function (item) {
        const card = document.createElement('article');
        card.className = 'mobile-module-card credit-card';
        card.innerHTML = [
            '<div class="mobile-module-icon"><i class="fas fa-hand-holding-dollar"></i></div>',
            '<div>',
            '<h3>' + (item.nombre_socio || '-') + '</h3>',
            '<p>' + (item.cedula_socio || '-') + ' · ' + (item.credito || '-') + '</p>',
            '<p>$' + formatAmount(item.monto_aprobado) + ' · ' + formatDate(item.fecha_hora) + '</p>',
            '</div>',
            '<button type="button" class="detail-button" data-id="' + item.id + '"><i class="fas fa-eye"></i></button>'
        ].join('');
        container.appendChild(card);
    });

    container.querySelectorAll('.detail-button').forEach(function (button) {
        button.addEventListener('click', function () {
            openDetail(button.getAttribute('data-id'));
        });
    });
}

function openDetail(id) {
    const item = creditosData.find(function (entry) {
        return String(entry.id) === String(id);
    });
    if (!item) return;

    document.getElementById('detail-name').textContent = item.nombre_socio || 'Detalle';
    document.getElementById('detail-grid').innerHTML = [
        ['Cédula', item.cedula_socio || '-'],
        ['Crédito', item.credito || '-'],
        ['Monto', '$' + formatAmount(item.monto_aprobado)],
        ['Capital restante', '$' + formatAmount(item.capital_restante)],
        ['Plazo', item.plazo || '-'],
        ['Cuotas pagadas', item.cuota_pagada || '-'],
        ['Asesor', item.asesor_credito || item.correo_asesor || '-'],
        ['Agencia', 'Matriz'],
        ['Estado', item.regularizado_cred ? 'Regularizado' : 'No regularizado'],
        ['Fecha', formatDate(item.fecha_hora)]
    ].map(function (detail) {
        return '<div class="detail-item"><span>' + detail[0] + '</span><strong>' + detail[1] + '</strong></div>';
    }).join('');

    const actaLink = document.getElementById('acta-link');
    if (item.acta) {
        actaLink.href = 'https://cajatupakrantina.webcoopec.com/view/' + item.acta;
        actaLink.classList.remove('hidden');
    } else {
        actaLink.classList.add('hidden');
    }

    document.getElementById('detail-modal').classList.remove('hidden');
}

function closeDetail() {
    document.getElementById('detail-modal').classList.add('hidden');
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
}

async function initModule() {
    if (!TupakAuth.checkAccess(['admin', 'asesor'])) {
        window.location.href = 'index.html';
        return;
    }

    const data = await fetchCreditos();
    creditosData = getVisibleDataByRole(data);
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
        if (!isValid) {
            return;
        }

        initModule().catch(function (error) {
            console.error('Error al cargar créditos:', error);
            hideLoadingScreen();
            document.getElementById('empty-state').classList.remove('hidden');
            document.getElementById('empty-state').querySelector('p').textContent = 'No fue posible obtener la información. Intenta nuevamente.';
        });
    });
});