const CARTERA_WEBHOOK = 'https://lpn8nwebhook.luispintasolutions.com/webhook/carteraquery';
const PAPELETAS_WEBHOOK = 'https://lpn8nwebhook.luispintasolutions.com/webhook/papeletas';
const LICITUD_WEBHOOK = 'https://lpn8nwebhook.luispintasolutions.com/webhook/licitud_fondos';
const loaderStartTime = Date.now();
const MIN_LOADER_TIME = 1200;

const state = {
    section: 'consultas',
    consultas: [],
    papeletas: [],
    licitud: [],
    loaded: { consultas: false, papeletas: false, licitud: false }
};

let detailPrintHandler = null;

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

function renderSession(session) {
    const name = session.name || 'Usuario';
    document.getElementById('mobile-avatar').textContent = name.charAt(0).toUpperCase();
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

function normalizeText(value) {
    return String(value || '').trim();
}

function formatMoney(value) {
    const number = Number(String(value || 0).replace(/\./g, '').replace(',', '.'));
    return Number.isFinite(number)
        ? number.toLocaleString('es-EC', { minimumFractionDigits: 2, maximumFractionDigits: 2 })
        : '0,00';
}

function parsePapeletaNumber(value) {
    const digits = String(value || '').replace(/\D/g, '');
    if (!digits) {
        return NaN;
    }

    return Number.parseInt(digits, 10);
}

function comparePapeletasDesc(a, b) {
    const aNumber = parsePapeletaNumber(a && a.papeleta);
    const bNumber = parsePapeletaNumber(b && b.papeleta);

    if (Number.isFinite(aNumber) && Number.isFinite(bNumber) && aNumber !== bNumber) {
        return bNumber - aNumber;
    }

    return String(b && b.papeleta || '').localeCompare(String(a && a.papeleta || ''), 'es', { numeric: true, sensitivity: 'base' });
}

function formatDate(value) {
    if (!value) return 'N/A';
    const date = new Date(value);
    if (Number.isNaN(date.getTime())) return 'N/A';
    return date.toLocaleDateString('es-EC', { day: '2-digit', month: 'short', year: 'numeric' }).replace('.', '');
}

function extractArray(data) {
    if (Array.isArray(data)) return data;
    if (data && Array.isArray(data.data)) return data.data;
    if (data && Array.isArray(data.records)) return data.records;
    if (data && Array.isArray(data.items)) return data.items;
    return [];
}

async function fetchWebhookCollection(url, options) {
    const settings = Object.assign({
        cacheKey: '',
        forceRefresh: false
    }, options || {});

    if (settings.cacheKey) {
        return await TupakAuth.fetchCachedProtectedQuery(settings.cacheKey, url, {
            forceRefresh: settings.forceRefresh
        });
    }

    return await TupakAuth.fetchProtectedQuery(url);
}

async function loadConsultas() {
    const session = TupakAuth.getSession();
    const response = await fetch(CARTERA_WEBHOOK, {
        method: 'POST',
        headers: {
            'Content-Type': 'application/json',
            'Authorization': session && session.token ? session.token : ''
        },
        body: JSON.stringify(getSessionPayload(session))
    });

    if (!response.ok) {
        throw new Error('HTTP error! status: ' + response.status);
    }

    state.consultas = extractArray(await response.json()).map(function (item) {
        return {
            cedula_socio: item.cedula_socio || '',
            nombre_socio: item.nombre_socio || '',
            monto_aprobado: item.monto_aprobado || 0,
            credito: item.credito || ''
        };
    });
    state.loaded.consultas = true;
}

async function loadPapeletas(options) {
    state.papeletas = extractArray(await fetchWebhookCollection(PAPELETAS_WEBHOOK, {
        cacheKey: TupakAuth.QUERY_CACHE_KEYS.cajaPapeletas,
        forceRefresh: Boolean(options && options.forceRefresh)
    })).map(function (item) {
        return {
            papeleta: item.papeleta || item.numero || item.id || '-',
            fecha: item.fecha || item.created_at || '',
            socio: item.socio || item.nombre || '-',
            cedula: item.cedula || '-',
            tipo_transaccion: item.tipo_transaccion || item.tipo_operacion || '-',
            monto_num: item.monto_num || item.monto || 0,
            numero_cuenta: item.numero_cuenta || item.cuenta || '-',
            responsable: item.responsable || item.usuario || '-',
            monto_letras: item.monto_letras || '-'
        };
    }).sort(comparePapeletasDesc);
    state.loaded.papeletas = true;
}

async function loadLicitud(options) {
    state.licitud = extractArray(await fetchWebhookCollection(LICITUD_WEBHOOK, {
        cacheKey: TupakAuth.QUERY_CACHE_KEYS.cajaLicitud,
        forceRefresh: Boolean(options && options.forceRefresh)
    })).map(function (item) {
        return {
            id: item.id || String(Math.random()),
            agencia: item.agencia || 'MATRIZ',
            transaccion: item.transaccion || '-',
            fecha_ingreso: item.fecha_ingreso || item.fecha || item.created_at || '',
            identificacion: item.identificacion || item.cedula || '-',
            nombres_completos: item.nombres_completos || item.nombre || '-',
            actividad_economica: item.actividad_economica || item.actividad || '-',
            valor_operacion: item.valor_operacion || item.valor || item.monto || 0,
            observacion: item.observacion || item.observaciones || '-'
        };
    });
    state.loaded.licitud = true;
}

function getSectionData() {
    const term = normalizeText(document.getElementById('mobile-search-input').value).toLowerCase();
    if (state.section === 'consultas') {
        return state.consultas.filter(function (item) {
            return !term || String(item.cedula_socio).toLowerCase().includes(term) || String(item.nombre_socio).toLowerCase().includes(term);
        }).slice(0, 20);
    }
    if (state.section === 'papeletas') {
        return state.papeletas.filter(function (item) {
            return !term || [item.papeleta, item.socio, item.cedula].some(function (value) {
                return String(value || '').toLowerCase().includes(term);
            });
        });
    }
    return state.licitud.filter(function (item) {
        return !term || [item.identificacion, item.nombres_completos, item.transaccion].some(function (value) {
            return String(value || '').toLowerCase().includes(term);
        });
    });
}

function updateHeaderStats(data) {
    const titles = {
        consultas: 'Consultar pago',
        papeletas: 'Papeletas',
        licitud: 'Licitud'
    };
    document.getElementById('mobile-stat-title').textContent = titles[state.section];
    document.getElementById('mobile-stat-count').textContent = data.length + ' registros';
}

function renderList() {
    const container = document.getElementById('mobile-caja-list');
    const emptyState = document.getElementById('mobile-empty-state');
    const data = getSectionData();
    container.innerHTML = '';
    updateHeaderStats(data);

    if (!data.length) {
        emptyState.classList.remove('hidden');
        return;
    }

    emptyState.classList.add('hidden');

    data.forEach(function (item) {
        const card = document.createElement('article');
        card.className = 'mobile-module-card credit-card account-card';

        if (state.section === 'consultas') {
            card.innerHTML = [
                '<div class="mobile-module-icon"><i class="fas fa-search-dollar"></i></div>',
                '<div><h3>' + (item.nombre_socio || '-') + '</h3><p>' + (item.cedula_socio || '-') + ' · Crédito ' + (item.credito || '-') + '</p><p>$' + formatMoney(item.monto_aprobado) + '</p></div>',
                '<div class="mobile-action-stack"><a class="detail-button" target="_blank" href="https://cajatupakrantina.webcoopec.com/view/' + item.credito + '"><i class="fas fa-eye"></i></a></div>'
            ].join('');
        } else if (state.section === 'papeletas') {
            card.innerHTML = [
                '<div class="mobile-module-icon"><i class="fas fa-file-invoice"></i></div>',
                '<div><h3>Papeleta ' + item.papeleta + '</h3><p>' + item.socio + ' · ' + item.cedula + '</p><p>' + item.tipo_transaccion + ' · $' + formatMoney(item.monto_num) + '</p></div>',
                '<div class="mobile-action-stack"><button type="button" class="detail-button" data-detail-id="' + item.papeleta + '"><i class="fas fa-eye"></i></button><button type="button" class="detail-button checklist-button" data-print-id="' + item.papeleta + '"><i class="fas fa-print"></i></button></div>'
            ].join('');
        } else {
            card.innerHTML = [
                '<div class="mobile-module-icon"><i class="fas fa-file-contract"></i></div>',
                '<div><h3>' + item.nombres_completos + '</h3><p>' + item.identificacion + ' · ' + item.transaccion + '</p><p>$' + formatMoney(item.valor_operacion) + ' · ' + item.agencia + '</p></div>',
                '<div class="mobile-action-stack"><button type="button" class="detail-button" data-licitud-id="' + item.id + '"><i class="fas fa-eye"></i></button></div>'
            ].join('');
        }

        container.appendChild(card);
    });

    container.querySelectorAll('[data-detail-id]').forEach(function (button) {
        button.addEventListener('click', function () {
            openPapeletaDetail(button.getAttribute('data-detail-id'));
        });
    });
    container.querySelectorAll('[data-print-id]').forEach(function (button) {
        button.addEventListener('click', function () {
            printPapeleta(button.getAttribute('data-print-id'));
        });
    });
    container.querySelectorAll('[data-licitud-id]').forEach(function (button) {
        button.addEventListener('click', function () {
            openLicitudDetail(button.getAttribute('data-licitud-id'));
        });
    });
}

function openDetailModal(title, subtitle, details, linkUrl, printHandler) {
    const linkButton = document.getElementById('detail-link-button');
    const printButton = document.getElementById('detail-print-button');
    document.getElementById('detail-name').textContent = title;
    document.getElementById('detail-subtitle').textContent = subtitle;
    document.getElementById('detail-grid').innerHTML = details.map(function (detail) {
        return '<div class="detail-item"><span>' + detail[0] + '</span><strong>' + detail[1] + '</strong></div>';
    }).join('');
    detailPrintHandler = printHandler || null;
    linkButton.classList.toggle('hidden', !linkUrl);
    if (linkUrl) {
        linkButton.href = linkUrl;
    }
    printButton.classList.toggle('hidden', !detailPrintHandler);
    document.getElementById('detail-modal').classList.remove('hidden');
}

function openPapeletaDetail(id) {
    const item = state.papeletas.find(function (entry) {
        return String(entry.papeleta) === String(id);
    });
    if (!item) return;
    openDetailModal('Papeleta ' + item.papeleta, 'Detalle de papeleta', [
        ['Fecha', formatDate(item.fecha)],
        ['Socio', item.socio],
        ['Cédula', item.cedula],
        ['Cuenta', item.numero_cuenta],
        ['Tipo', item.tipo_transaccion],
        ['Monto', '$' + formatMoney(item.monto_num)],
        ['Responsable', item.responsable],
        ['Monto en letras', item.monto_letras]
    ], '', function () { printPapeleta(item.papeleta); });
}

function openLicitudDetail(id) {
    const item = state.licitud.find(function (entry) {
        return String(entry.id) === String(id);
    });
    if (!item) return;
    openDetailModal(item.nombres_completos, 'Detalle de licitud', [
        ['Agencia', item.agencia],
        ['Transacción', item.transaccion],
        ['Fecha', formatDate(item.fecha_ingreso)],
        ['Identificación', item.identificacion],
        ['Actividad', item.actividad_economica],
        ['Valor', '$' + formatMoney(item.valor_operacion)],
        ['Observación', item.observacion]
    ]);
}

function closeDetail() {
    detailPrintHandler = null;
    document.getElementById('detail-modal').classList.add('hidden');
}

function printPapeleta(id) {
    const item = state.papeletas.find(function (entry) {
        return String(entry.papeleta) === String(id);
    });
    if (!item) return;
    const html = '<!DOCTYPE html><html lang="es"><head><meta charset="UTF-8"><title>Papeleta ' + item.papeleta + '</title><style>body{font-family:Plus Jakarta Sans,sans-serif;padding:24px}h1{color:#001749}table{width:100%;border-collapse:collapse}td{padding:8px;border-bottom:1px solid #e5e7eb}td:first-child{font-weight:700;width:160px}</style></head><body><h1>Papeleta ' + item.papeleta + '</h1><table><tr><td>Fecha</td><td>' + formatDate(item.fecha) + '</td></tr><tr><td>Socio</td><td>' + item.socio + '</td></tr><tr><td>Cédula</td><td>' + item.cedula + '</td></tr><tr><td>Tipo</td><td>' + item.tipo_transaccion + '</td></tr><tr><td>Monto</td><td>$' + formatMoney(item.monto_num) + '</td></tr></table><script>window.onload=function(){window.print();}<\/script></body></html>';
    const win = window.open('', '_blank');
    if (!win) return;
    win.document.write(html);
    win.document.close();
}

async function ensureSectionLoaded(options) {
    if (state.section === 'consultas' && !state.loaded.consultas) {
        await loadConsultas();
    }
    if (state.section === 'papeletas' && !state.loaded.papeletas) {
        await loadPapeletas(options);
    }
    if (state.section === 'licitud') {
        if (!state.loaded.licitud) {
            await loadLicitud(options);
        }
    }
}

async function switchSection(section, options) {
    state.section = section;
    document.querySelectorAll('[data-section]').forEach(function (button) {
        button.classList.toggle('is-active', button.getAttribute('data-section') === section);
    });
    await ensureSectionLoaded(options);
    renderList();
}

function bindEvents() {
    document.querySelectorAll('[data-section]').forEach(function (button) {
        button.addEventListener('click', function () {
            switchSection(button.getAttribute('data-section')).catch(function (error) {
                console.error('Error cambiando sección de Caja móvil:', error);
            });
        });
    });
    document.getElementById('mobile-search-input').addEventListener('input', renderList);
    document.getElementById('mobile-refresh-button').addEventListener('click', function () {
        state.loaded[state.section] = false;
        if (state.section === 'papeletas' || state.section === 'licitud') {
            TupakAuth.prefetchCajaCaches({ forceRefresh: true }).catch(function () {
                // refresh no bloqueante
            });
        }
        switchSection(state.section, { forceRefresh: true }).catch(function (error) {
            console.error('Error actualizando Caja móvil:', error);
        });
    });
    document.getElementById('close-detail-button').addEventListener('click', closeDetail);
    document.getElementById('detail-modal').addEventListener('click', function (event) {
        if (event.target.id === 'detail-modal') {
            closeDetail();
        }
    });
    document.getElementById('detail-print-button').addEventListener('click', function () {
        if (detailPrintHandler) {
            detailPrintHandler();
        }
    });
}

async function initModule() {
    if (!TupakAuth.checkAccess(['caja', 'admin'])) {
        window.location.href = 'index.html';
        return;
    }

    await ensureSectionLoaded();
    renderList();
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
            console.error('Error al iniciar Caja móvil:', error);
            hideLoadingScreen();
        });
    });
});