const CARTERA_WEBHOOK = 'https://lpn8nwebhook.luispintasolutions.com/webhook/carteraquery';
const PAPELETAS_WEBHOOK = 'https://lpn8nwebhook.luispintasolutions.com/webhook/papeletas';
const LICITUD_WEBHOOK = 'https://lpn8nwebhook.luispintasolutions.com/webhook/licitud_fondos';
const REGISTRAR_LICITUD_WEBHOOK = 'https://lpn8nwebhook.luispintasolutions.com/webhook/registrar_licitud';
const CIIU_WEBHOOK = 'https://lpn8nwebhook.luispintasolutions.com/webhook/ciiu_actividades';
const CEDULA_LOOKUP_WEBHOOK = 'https://lpn8nwebhook.luispintasolutions.com/webhook/c460611e-8d0c-4a7b-bfcc-50b1e5858048';
const loaderStartTime = Date.now();
const MIN_LOADER_TIME = 1200;

const state = {
    currentSection: 'consultas',
    consultas: [],
    papeletas: [],
    licitud: [],
    ciiu: [],
    filteredConsultas: [],
    filteredPapeletas: [],
    filteredLicitud: [],
    loaded: {
        consultas: false,
        papeletas: false,
        licitud: false,
        ciiu: false
    },
    loading: {
        ciiu: false
    }
};

let detailPrintHandler = null;
let ciiuLoadPromise = null;

function isAdminReadOnly() {
    return TupakAuth.checkAccess(['admin']);
}

function applyAdminReadOnlyMode() {
    if (!isAdminReadOnly()) {
        return;
    }

    const newLicitudButton = document.getElementById('licitud-new-button');
    if (newLicitudButton) {
        newLicitudButton.classList.add('hidden');
    }
}

function parseStandardDecimal(value) {
    if (value === null || value === undefined || value === '') return 0;
    if (typeof value === 'number') return Number.isFinite(value) ? value : 0;

    const normalized = String(value || '').trim().replace(/,/g, '');
    const parsed = Number.parseFloat(normalized);
    return Number.isFinite(parsed) ? parsed : 0;
}

function isStandardDecimalString(value) {
    return /^\d+(\.\d+)?$/.test(String(value || '').trim());
}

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

function showToast(message, type) {
    let container = document.getElementById('caja-toast-container');

    if (!container) {
        container = document.createElement('div');
        container.id = 'caja-toast-container';
        container.className = 'creditos-toast-container';
        document.body.appendChild(container);
    }

    const toast = document.createElement('div');
    toast.className = 'creditos-toast ' + (type || 'info');
    toast.textContent = message;
    container.appendChild(toast);

    window.setTimeout(function () {
        toast.classList.add('fade-out');
        window.setTimeout(function () {
            toast.remove();
        }, 250);
    }, 3200);
}

function renderSession(session) {
    const name = session.name || 'Usuario';
    document.getElementById('user-avatar').textContent = name.charAt(0).toUpperCase();
    document.getElementById('user-name').textContent = name;
    document.getElementById('user-email').textContent = session.email || 'sin-correo';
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

function formatLicitudMoney(value) {
    return parseStandardDecimal(value).toLocaleString('es-EC', {
        minimumFractionDigits: 2,
        maximumFractionDigits: 2
    });
}

function formatPapeletaMoney(value) {
    return parseStandardDecimal(value).toLocaleString('es-EC', {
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

function formatDateTime(value) {
    if (!value) return 'N/A';
    const date = new Date(value);
    if (Number.isNaN(date.getTime())) return 'N/A';
    return date.toLocaleString('es-EC', {
        day: '2-digit',
        month: 'short',
        year: 'numeric',
        hour: '2-digit',
        minute: '2-digit'
    }).replace('.', '');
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

    const data = extractArray(await response.json());
    state.consultas = data.map(function (item) {
        return {
            id: item.id,
            cedula_socio: item.cedula_socio || '',
            nombre_socio: item.nombre_socio || '',
            monto_aprobado: item.monto_aprobado || 0,
            credito: item.credito || '',
            created_at: item.created_at || item.fecha_hora || ''
        };
    });
    state.loaded.consultas = true;
    applyConsultasFilter();
}

async function loadPapeletas(options) {
    const data = extractArray(await fetchWebhookCollection(PAPELETAS_WEBHOOK, {
        cacheKey: TupakAuth.QUERY_CACHE_KEYS.cajaPapeletas,
        forceRefresh: Boolean(options && options.forceRefresh)
    }));
    state.papeletas = data.map(function (item) {
        return {
            papeleta: item.papeleta || item.numero || item.id || '-',
            fecha: item.fecha || item.created_at || '',
            socio: item.socio || item.nombre || item.nombres_completos || '-',
            cedula: item.cedula || item.identificacion || '-',
            tipo_transaccion: item.tipo_transaccion || item.tipo_operacion || item.transaccion || '-',
            monto_num: item.monto_num || item.monto || item.valor || 0,
            monto_letras: item.monto_letras || '-',
            responsable: item.responsable || item.usuario || '-',
            numero_cuenta: item.numero_cuenta || item.cuenta || '-'
        };
    }).sort(function (a, b) {
        return (new Date(b.fecha).getTime() || 0) - (new Date(a.fecha).getTime() || 0);
    });
    state.loaded.papeletas = true;
    applyPapeletasFilter();
}

async function loadLicitud(options) {
    const data = extractArray(await fetchWebhookCollection(LICITUD_WEBHOOK, {
        cacheKey: TupakAuth.QUERY_CACHE_KEYS.cajaLicitud,
        forceRefresh: Boolean(options && options.forceRefresh)
    }));
    state.licitud = data.map(function (item) {
        return {
            id: item.id || String(Math.random()),
            agencia: item.agencia || 'MATRIZ',
            transaccion: item.transaccion || '-',
            fecha_ingreso: item.fecha_ingreso || item.fecha || item.created_at || '',
            identificacion: item.identificacion || item.cedula || '-',
            nombres_completos: item.nombres_completos || item.nombre || '-',
            actividad_economica: item.actividad_economica || item.actividad || '-',
            documento: item.documento || '-',
            valor_operacion: item.valor_operacion || item.valor || item.monto || 0,
            observacion: item.observacion || item.observaciones || '-',
            usuario_transaccion: item.usuario_transaccion || item.usuario || '-'
        };
    }).sort(function (a, b) {
        return (new Date(b.fecha_ingreso).getTime() || 0) - (new Date(a.fecha_ingreso).getTime() || 0);
    });
    state.loaded.licitud = true;
    applyLicitudFilter();
}

async function loadCiiu() {
    if (state.loaded.ciiu) {
        return state.ciiu;
    }

    if (ciiuLoadPromise) {
        return ciiuLoadPromise;
    }

    state.loading.ciiu = true;
    updateCiiuLoadingState();

    ciiuLoadPromise = (async function () {
        const data = extractArray(await fetchWebhookCollection(CIIU_WEBHOOK));
        state.ciiu = data.map(function (item) {
            const codigo = normalizeText(item.codigo || item.code || '');
            const actividad = normalizeText(item.actividad || item.descripcion || item.nombre || '');
            return {
                codigo: codigo,
                actividad: actividad
            };
        }).filter(function (item) {
            return item.codigo || item.actividad;
        });
        state.loaded.ciiu = true;
        return state.ciiu;
    })();

    try {
        return await ciiuLoadPromise;
    } finally {
        state.loading.ciiu = false;
        ciiuLoadPromise = null;
        updateCiiuLoadingState();

        const currentValue = normalizeText(document.getElementById('licitud-actividad-input').value);
        if (currentValue) {
            renderCiiuResults(currentValue);
        }
    }
}

function updateCiiuLoadingState() {
    const status = document.getElementById('licitud-ciiu-status');
    if (!status) return;

    status.classList.toggle('hidden', !state.loading.ciiu);
    status.textContent = state.loading.ciiu ? 'Cargando catálogo CIIU...' : '';
}

function updateStats() {
    document.getElementById('stat-consultas').textContent = String(state.consultas.length);
    document.getElementById('stat-papeletas').textContent = String(state.papeletas.length);
    document.getElementById('stat-licitud').textContent = String(state.licitud.length);
}

function applyConsultasFilter() {
    const term = normalizeText(document.getElementById('consult-search-input').value).toLowerCase();
    state.filteredConsultas = state.consultas.filter(function (item) {
        return !term || String(item.cedula_socio).toLowerCase().includes(term) || String(item.nombre_socio).toLowerCase().includes(term);
    }).slice(0, 20);
    renderConsultas();
}

function applyPapeletasFilter() {
    const term = normalizeText(document.getElementById('papeletas-search-input').value).toLowerCase();
    state.filteredPapeletas = state.papeletas.filter(function (item) {
        return !term || [item.papeleta, item.socio, item.cedula].some(function (value) {
            return String(value || '').toLowerCase().includes(term);
        });
    });
    renderPapeletas();
}

function applyLicitudFilter() {
    const term = normalizeText(document.getElementById('licitud-search-input').value).toLowerCase();
    state.filteredLicitud = state.licitud.filter(function (item) {
        return !term || [item.identificacion, item.nombres_completos, item.transaccion].some(function (value) {
            return String(value || '').toLowerCase().includes(term);
        });
    });
    renderLicitud();
}

function renderConsultas() {
    const tbody = document.getElementById('consult-results-body');
    const emptyState = document.getElementById('consult-empty-state');
    tbody.innerHTML = '';

    if (!state.filteredConsultas.length) {
        emptyState.classList.remove('hidden');
        return;
    }

    emptyState.classList.add('hidden');
    state.filteredConsultas.forEach(function (item) {
        const tr = document.createElement('tr');
        tr.innerHTML = [
            '<td>' + (item.cedula_socio || '-') + '</td>',
            '<td>' + (item.nombre_socio || '-') + '</td>',
            '<td class="money-cell">$' + formatMoney(item.monto_aprobado) + '</td>',
            '<td>' + (item.credito || '-') + '</td>',
            '<td><a class="action-link-button" target="_blank" href="https://cajatupakrantina.webcoopec.com/view/' + item.credito + '"><i class="fas fa-eye"></i><span>Ver</span></a></td>'
        ].join('');
        tbody.appendChild(tr);
    });
}

function renderPapeletas() {
    const tbody = document.getElementById('papeletas-body');
    const emptyState = document.getElementById('papeletas-empty-state');
    tbody.innerHTML = '';

    if (!state.filteredPapeletas.length) {
        emptyState.classList.remove('hidden');
        return;
    }

    emptyState.classList.add('hidden');
    state.filteredPapeletas.forEach(function (item) {
        const tr = document.createElement('tr');
        tr.innerHTML = [
            '<td>' + item.papeleta + '</td>',
            '<td>' + formatDate(item.fecha) + '</td>',
            '<td>' + item.socio + '</td>',
            '<td>' + item.cedula + '</td>',
            '<td>' + item.tipo_transaccion + '</td>',
            '<td class="money-cell">$' + formatPapeletaMoney(item.monto_num) + '</td>',
            '<td><div class="table-actions"><button type="button" class="detail-button" data-papeleta-detail="' + item.papeleta + '" title="Ver detalle"><i class="fas fa-eye"></i></button><button type="button" class="detail-button checklist-button" data-papeleta-print="' + item.papeleta + '" title="Imprimir"><i class="fas fa-print"></i></button></div></td>'
        ].join('');
        tbody.appendChild(tr);
    });

    tbody.querySelectorAll('[data-papeleta-detail]').forEach(function (button) {
        button.addEventListener('click', function () {
            openPapeletaDetail(button.getAttribute('data-papeleta-detail'));
        });
    });

    tbody.querySelectorAll('[data-papeleta-print]').forEach(function (button) {
        button.addEventListener('click', function () {
            printPapeleta(button.getAttribute('data-papeleta-print'));
        });
    });
}

function renderLicitud() {
    const tbody = document.getElementById('licitud-body');
    const emptyState = document.getElementById('licitud-empty-state');
    tbody.innerHTML = '';

    if (!state.filteredLicitud.length) {
        emptyState.classList.remove('hidden');
        return;
    }

    emptyState.classList.add('hidden');
    state.filteredLicitud.forEach(function (item) {
        const tr = document.createElement('tr');
        tr.innerHTML = [
            '<td>' + formatDate(item.fecha_ingreso) + '</td>',
            '<td>' + item.transaccion + '</td>',
            '<td>' + item.identificacion + '</td>',
            '<td>' + item.nombres_completos + '</td>',
            '<td class="money-cell">$' + formatLicitudMoney(item.valor_operacion) + '</td>',
            '<td>' + item.agencia + '</td>',
            '<td><div class="table-actions"><button type="button" class="detail-button" data-licitud-detail="' + item.id + '" title="Ver detalle"><i class="fas fa-eye"></i></button></div></td>'
        ].join('');
        tbody.appendChild(tr);
    });

    tbody.querySelectorAll('[data-licitud-detail]').forEach(function (button) {
        button.addEventListener('click', function () {
            openLicitudDetail(button.getAttribute('data-licitud-detail'));
        });
    });
}

function renderCiiuResults(term) {
    const container = document.getElementById('licitud-actividad-list');
    const normalizedTerm = normalizeText(term).toLowerCase();

    if (state.loading.ciiu && !state.loaded.ciiu) {
        container.innerHTML = '<div class="ciiu-result-item"><strong>Cargando</strong><span>Estamos preparando el catálogo CIIU.</span></div>';
        container.classList.remove('hidden');
        return;
    }

    const data = state.ciiu.filter(function (item) {
        return !normalizedTerm || item.codigo.toLowerCase().includes(normalizedTerm) || item.actividad.toLowerCase().includes(normalizedTerm);
    }).slice(0, normalizedTerm ? 8 : 12);

    if (!data.length) {
        container.innerHTML = '<div class="ciiu-result-item"><strong>Sin resultados</strong><span>No se encontraron actividades para la búsqueda actual.</span></div>';
        container.classList.remove('hidden');
        return;
    }

    container.innerHTML = data.map(function (item) {
        return '<article class="ciiu-result-item" data-ciiu-code="' + (item.codigo || '') + '" data-ciiu-name="' + (item.actividad || '') + '"><strong>' + (item.codigo || 'Sin código') + '</strong><span>' + (item.actividad || 'Sin descripción') + '</span></article>';
    }).join('');

    container.classList.remove('hidden');
    container.querySelectorAll('[data-ciiu-code]').forEach(function (item) {
        item.addEventListener('click', function () {
            selectCiiuActivity(item.getAttribute('data-ciiu-code'), item.getAttribute('data-ciiu-name'));
        });
    });
}

function openDetailModal(config) {
    const linkButton = document.getElementById('detail-link-button');
    const printButton = document.getElementById('detail-print-button');

    document.getElementById('detail-kicker').textContent = config.kicker || 'Detalle';
    document.getElementById('detail-title').textContent = config.title || 'Registro';
    document.getElementById('detail-grid').innerHTML = (config.details || []).map(function (detail) {
        return '<div class="detail-item"><span>' + detail[0] + '</span><strong>' + detail[1] + '</strong></div>';
    }).join('');

    if (config.linkUrl) {
        linkButton.href = config.linkUrl;
        linkButton.querySelector('span').textContent = config.linkLabel || 'Abrir';
        linkButton.classList.remove('hidden');
    } else {
        linkButton.classList.add('hidden');
    }

    detailPrintHandler = config.printHandler || null;
    printButton.classList.toggle('hidden', !detailPrintHandler);
    document.getElementById('detail-modal').classList.remove('hidden');
}

function closeDetailModal() {
    detailPrintHandler = null;
    document.getElementById('detail-modal').classList.add('hidden');
}

function openPapeletaDetail(papeleta) {
    const item = state.papeletas.find(function (entry) {
        return String(entry.papeleta) === String(papeleta);
    });

    if (!item) return;

    openDetailModal({
        kicker: 'Detalle de papeleta',
        title: 'Papeleta ' + item.papeleta,
        details: [
            ['Fecha', formatDateTime(item.fecha)],
            ['Socio', item.socio],
            ['Cédula', item.cedula],
            ['Cuenta', item.numero_cuenta],
            ['Tipo', item.tipo_transaccion],
            ['Monto', '$' + formatPapeletaMoney(item.monto_num)],
            ['Responsable', item.responsable],
            ['Monto en letras', item.monto_letras]
        ],
        printHandler: function () {
            printPapeleta(item.papeleta);
        }
    });
}

function openLicitudDetail(id) {
    const item = state.licitud.find(function (entry) {
        return String(entry.id) === String(id);
    });

    if (!item) return;

    openDetailModal({
        kicker: 'Detalle de licitud',
        title: item.nombres_completos || 'Registro de licitud',
        details: [
            ['Agencia', item.agencia],
            ['Transacción', item.transaccion],
            ['Fecha', formatDate(item.fecha_ingreso)],
            ['Identificación', item.identificacion],
            ['Nombres', item.nombres_completos],
            ['Actividad económica', item.actividad_economica],
            ['Documento', item.documento],
            ['Valor', '$' + formatLicitudMoney(item.valor_operacion)],
            ['Observación', item.observacion],
            ['Usuario', item.usuario_transaccion]
        ]
    });
}

function fillLicitudForm(record) {
    document.getElementById('licitud-id').value = record && record.id ? record.id : '';
    document.getElementById('licitud-agencia').value = record && record.agencia ? record.agencia : 'MATRIZ';
    document.getElementById('licitud-transaccion').value = record && record.transaccion ? record.transaccion : '';
    document.getElementById('licitud-fecha').value = record && record.fecha_ingreso ? String(record.fecha_ingreso).slice(0, 10) : new Date().toISOString().slice(0, 10);
    document.getElementById('licitud-identificacion').value = record && record.identificacion ? record.identificacion : '';
    document.getElementById('licitud-nombres').value = record && record.nombres_completos ? record.nombres_completos : '';
    document.getElementById('licitud-actividad-input').value = record && record.actividad_economica ? record.actividad_economica : '';
    document.getElementById('licitud-actividad-codigo').value = record && record.actividad_codigo ? record.actividad_codigo : '';
    document.getElementById('licitud-documento').value = record && record.documento ? record.documento : '';
    document.getElementById('licitud-valor').value = record && record.valor_operacion ? String(record.valor_operacion) : '';
    document.getElementById('licitud-observacion').value = record && record.observacion ? record.observacion : '';
    document.getElementById('licitud-lookup-status').textContent = 'Al completar 10 dígitos se consultará el nombre.';
}

async function openLicitudFormModal() {
    if (isAdminReadOnly()) {
        showToast('El perfil admin solo puede consultar y generar reportes.', 'info');
        return;
    }

    fillLicitudForm(null);
    document.getElementById('licitud-actividad-list').classList.add('hidden');
    document.getElementById('licitud-form-modal').classList.remove('hidden');

    if (!state.loaded.ciiu && !state.loading.ciiu) {
        loadCiiu().catch(function (error) {
            console.error('Error cargando actividades CIIU:', error);
            updateCiiuLoadingState();
            showToast('No se pudo cargar el catálogo CIIU.', 'error');
        });
    }
}

function closeLicitudFormModal() {
    document.getElementById('licitud-form-modal').classList.add('hidden');
    document.getElementById('licitud-actividad-list').classList.add('hidden');
}

function selectCiiuActivity(code, name) {
    document.getElementById('licitud-actividad-codigo').value = code || '';
    document.getElementById('licitud-actividad-input').value = [code, name].filter(Boolean).join(' - ');
    document.getElementById('licitud-actividad-list').classList.add('hidden');
}

async function lookupLicitudNameByCedula(cedula) {
    const namesInput = document.getElementById('licitud-nombres');
    const status = document.getElementById('licitud-lookup-status');

    status.textContent = 'Consultando nombre desde la cédula...';
    try {
        const response = await fetch(CEDULA_LOOKUP_WEBHOOK, {
            method: 'POST',
            headers: {
                'Content-Type': 'application/json',
                'Accept': 'application/json'
            },
            body: JSON.stringify({ cedula: cedula })
        });

        if (!response.ok) {
            throw new Error('HTTP error! status: ' + response.status);
        }

        const rawData = await response.json();
        const result = Array.isArray(rawData) ? (rawData[0] || {}) : (rawData || {});
        if (result.encontrado && result.nombre) {
            namesInput.value = String(result.nombre || '').toUpperCase();
            status.textContent = 'Nombre encontrado automáticamente.';
            return;
        }

        status.textContent = 'No se encontró la cédula. Puede llenar el nombre manualmente.';
    } catch (error) {
        console.error('Error consultando cédula para licitud:', error);
        status.textContent = 'La consulta de cédula falló. Puede llenar el nombre manualmente.';
    }
}

function buildLicitudPayload() {
    const session = TupakAuth.getSession();
    const actividadInput = document.getElementById('licitud-actividad-input').value;
    const value = normalizeText(document.getElementById('licitud-valor').value);
    const parsedValue = parseStandardDecimal(value);

    if (!isStandardDecimalString(value)) {
        throw new Error('Ingrese un valor numérico válido usando punto para decimales.');
    }

    const payload = {
        agencia: normalizeText(document.getElementById('licitud-agencia').value) || 'MATRIZ',
        transaccion: normalizeText(document.getElementById('licitud-transaccion').value),
        fecha_ingreso: normalizeText(document.getElementById('licitud-fecha').value),
        identificacion: normalizeText(document.getElementById('licitud-identificacion').value).replace(/\D/g, ''),
        nombres_completos: normalizeText(document.getElementById('licitud-nombres').value).toUpperCase(),
        actividad_economica: normalizeText(actividadInput),
        documento: normalizeText(document.getElementById('licitud-documento').value),
        valor_operacion: parsedValue.toFixed(2),
        usuario_transaccion: session && session.name ? session.name : '',
        user_email: session && session.email ? session.email : '',
        observacion: normalizeText(document.getElementById('licitud-observacion').value),
        token: session && session.token ? session.token : '',
        cedula: session && session.cedula ? session.cedula : '',
        nombre: session && session.name ? session.name : '',
        rol: session && session.rol ? session.rol : '',
        asesor: session && session.name ? session.name : '',
        correo: session && session.email ? session.email : '',
        accion: 'REGISTRAR_LICITUD',
        timestamp: new Date().toISOString()
    };

    if (!payload.agencia || !payload.transaccion || !payload.fecha_ingreso || payload.identificacion.length < 10 || !payload.nombres_completos || !payload.actividad_economica || !payload.documento || !value || !payload.user_email) {
        throw new Error('Complete todos los campos obligatorios de la licitud.');
    }

    return payload;
}

async function saveLicitud(event) {
    event.preventDefault();

    if (isAdminReadOnly()) {
        showToast('El perfil admin solo puede consultar y generar reportes.', 'info');
        return;
    }

    let payload;
    try {
        payload = buildLicitudPayload();
    } catch (error) {
        showToast(error.message || 'No se pudo preparar la licitud.', 'error');
        return;
    }

    try {
        const submitButton = document.getElementById('submit-licitud-form-button');
        submitButton.disabled = true;

        const response = await fetch(REGISTRAR_LICITUD_WEBHOOK, {
            method: 'POST',
            headers: {
                'Content-Type': 'application/json',
                'Authorization': payload.token || ''
            },
            body: JSON.stringify(payload)
        });

        if (!response.ok) {
            throw new Error('HTTP error! status: ' + response.status);
        }

        let responseData = null;
        try {
            responseData = await response.json();
        } catch (parseError) {
            responseData = null;
        }

        const serverRecord = Array.isArray(responseData)
            ? (responseData[0] || null)
            : (responseData && (responseData.data || responseData.record || responseData.created || responseData));

        const createdRecord = {
            id: serverRecord && serverRecord.id ? serverRecord.id : ('temp-' + Date.now()),
            agencia: serverRecord && serverRecord.agencia ? serverRecord.agencia : payload.agencia,
            transaccion: serverRecord && serverRecord.transaccion ? serverRecord.transaccion : payload.transaccion,
            fecha_ingreso: serverRecord && serverRecord.fecha_ingreso ? serverRecord.fecha_ingreso : payload.fecha_ingreso,
            identificacion: serverRecord && serverRecord.identificacion ? serverRecord.identificacion : payload.identificacion,
            nombres_completos: serverRecord && serverRecord.nombres_completos ? serverRecord.nombres_completos : payload.nombres_completos,
            actividad_economica: serverRecord && serverRecord.actividad_economica ? serverRecord.actividad_economica : payload.actividad_economica,
            documento: serverRecord && Object.prototype.hasOwnProperty.call(serverRecord, 'documento') ? serverRecord.documento : (payload.documento || '-'),
            valor_operacion: serverRecord && Object.prototype.hasOwnProperty.call(serverRecord, 'valor_operacion') ? serverRecord.valor_operacion : payload.valor_operacion,
            observacion: serverRecord && Object.prototype.hasOwnProperty.call(serverRecord, 'observacion') ? serverRecord.observacion : (payload.observacion || '-'),
            usuario_transaccion: serverRecord && serverRecord.usuario_transaccion ? serverRecord.usuario_transaccion : (payload.usuario_transaccion || '-'),
            user_email: serverRecord && serverRecord.user_email ? serverRecord.user_email : payload.user_email,
            created_at: serverRecord && serverRecord.created_at ? serverRecord.created_at : new Date().toISOString(),
            updated_at: serverRecord && serverRecord.updated_at ? serverRecord.updated_at : new Date().toISOString()
        };

        console.log('📤 JSON ENVIADO LICITUD:', payload);
        state.licitud.unshift(createdRecord);
        TupakAuth.setCachedQuery(TupakAuth.QUERY_CACHE_KEYS.cajaLicitud, state.licitud);
        updateStats();
        applyLicitudFilter();
        closeLicitudFormModal();
        showToast('Licitud registrada correctamente.', 'success');
    } catch (error) {
        console.error('Error al registrar licitud:', error);
        showToast('No se pudo registrar la licitud.', 'error');
    } finally {
        document.getElementById('submit-licitud-form-button').disabled = false;
    }
}

function printPapeleta(papeleta) {
    const item = state.papeletas.find(function (entry) {
        return String(entry.papeleta) === String(papeleta);
    });

    if (!item) return;

    const html = [
        '<!DOCTYPE html><html lang="es"><head><meta charset="UTF-8"><title>Papeleta ' + item.papeleta + '</title>',
        '<style>body{font-family:Manrope,sans-serif;padding:28px;color:#122033}h1{margin:0 0 20px;color:#001749}table{width:100%;border-collapse:collapse}td{padding:10px;border-bottom:1px solid #e5e7eb}td:first-child{font-weight:700;width:220px;color:#607087}</style>',
        '</head><body><h1>Papeleta #' + item.papeleta + '</h1><table>',
        '<tr><td>Fecha</td><td>' + formatDateTime(item.fecha) + '</td></tr>',
        '<tr><td>Socio</td><td>' + item.socio + '</td></tr>',
        '<tr><td>Cédula</td><td>' + item.cedula + '</td></tr>',
        '<tr><td>Cuenta</td><td>' + item.numero_cuenta + '</td></tr>',
        '<tr><td>Tipo</td><td>' + item.tipo_transaccion + '</td></tr>',
        '<tr><td>Monto</td><td>$' + formatPapeletaMoney(item.monto_num) + '</td></tr>',
        '<tr><td>Monto en letras</td><td>' + item.monto_letras + '</td></tr>',
        '<tr><td>Responsable</td><td>' + item.responsable + '</td></tr>',
        '</table><script>window.onload=function(){window.print();}<\/script></body></html>'
    ].join('');

    const win = window.open('', '_blank');
    if (!win) return;
    win.document.write(html);
    win.document.close();
}

function escapeHtml(value) {
    return String(value == null ? '' : value)
        .replace(/&/g, '&amp;')
        .replace(/</g, '&lt;')
        .replace(/>/g, '&gt;')
        .replace(/"/g, '&quot;')
        .replace(/'/g, '&#39;');
}

function getCajaReportLogoUrl() {
    try {
        return new URL('../img/logo.webp', window.location.href).href;
    } catch (error) {
        return '';
    }
}

function buildCajaReportDocument(config) {
    const logoUrl = getCajaReportLogoUrl();
    const issuedAt = new Date().toLocaleString('es-EC', {
        day: '2-digit',
        month: 'long',
        year: 'numeric',
        hour: '2-digit',
        minute: '2-digit'
    });

    return [
        '<!DOCTYPE html>',
        '<html lang="es">',
        '<head>',
        '<meta charset="UTF-8">',
        '<meta name="viewport" content="width=device-width, initial-scale=1.0">',
        '<title>' + escapeHtml(config.title) + '</title>',
        '<style>',
        '@import url("https://fonts.googleapis.com/css2?family=Manrope:wght@400;500;600;700;800&display=swap");',
        ':root{--primary:#001749;--secondary:#e48410;--accent:#015cd0;--ink:#122033;--muted:#607087;--line:#dbe5f0;--surface:#f7f9fc;}',
        '*{box-sizing:border-box;}body{margin:0;font-family:"Manrope",sans-serif;background:#eef3f9;color:var(--ink);}',
        '.report-page{padding:24px;} .report-shell{max-width:1200px;margin:0 auto;background:#fff;border:1px solid var(--line);box-shadow:0 24px 60px rgba(0,23,73,.12);}',
        '.report-header{display:flex;justify-content:space-between;gap:24px;align-items:flex-start;padding:28px 32px;background:linear-gradient(135deg,var(--primary),var(--accent));color:#fff;}',
        '.brand{display:flex;gap:16px;align-items:center;} .brand img{width:72px;height:72px;object-fit:contain;background:rgba(255,255,255,.12);border-radius:18px;padding:10px;} .brand-copy h1{margin:0;font-size:28px;letter-spacing:.02em;} .brand-copy p{margin:8px 0 0;color:rgba(255,255,255,.82);max-width:620px;line-height:1.5;}',
        '.report-meta{min-width:240px;padding:16px 18px;border-radius:20px;background:rgba(255,255,255,.10);border:1px solid rgba(255,255,255,.16);} .report-meta span{display:block;font-size:11px;letter-spacing:.12em;text-transform:uppercase;color:rgba(255,255,255,.68);} .report-meta strong{display:block;margin-top:6px;font-size:15px;font-weight:700;} .report-meta strong+span{margin-top:14px;}',
        '.report-body{padding:28px 32px 32px;} .summary-grid{display:grid;grid-template-columns:repeat(4,minmax(0,1fr));gap:14px;margin-bottom:24px;} .summary-card{padding:18px 18px 16px;border:1px solid var(--line);border-radius:20px;background:linear-gradient(180deg,#fff,var(--surface));} .summary-card span{display:block;font-size:11px;text-transform:uppercase;letter-spacing:.12em;color:var(--muted);} .summary-card strong{display:block;margin-top:10px;font-size:24px;color:var(--primary);} .summary-card small{display:block;margin-top:6px;color:var(--muted);line-height:1.45;}',
        '.table-card{border:1px solid var(--line);border-radius:24px;overflow:hidden;background:#fff;} .table-card-header{display:flex;justify-content:space-between;gap:18px;align-items:flex-start;padding:20px 22px;background:var(--surface);border-bottom:1px solid var(--line);} .table-card-header h2{margin:0;font-size:18px;color:var(--primary);} .table-card-header p{margin:8px 0 0;color:var(--muted);line-height:1.5;} .table-card-header strong{color:var(--primary);font-size:13px;}',
        'table{width:100%;border-collapse:collapse;} thead th{padding:14px 16px;background:#f1f5fb;color:var(--primary);font-size:12px;text-transform:uppercase;letter-spacing:.08em;text-align:left;border-bottom:1px solid var(--line);} tbody td{padding:14px 16px;border-bottom:1px solid var(--line);vertical-align:top;font-size:13px;} tbody tr:nth-child(even){background:#fbfdff;} tbody tr:last-child td{border-bottom:none;} .mono{font-variant-numeric:tabular-nums;font-weight:700;} .muted{color:var(--muted);} .chip{display:inline-flex;align-items:center;padding:6px 10px;border-radius:999px;background:#eef5ff;color:var(--accent);font-size:11px;font-weight:800;letter-spacing:.04em;text-transform:uppercase;} .align-right{text-align:right;}',
        '.report-footer{display:flex;justify-content:space-between;gap:18px;padding:18px 32px 28px;color:var(--muted);font-size:12px;} .report-footer strong{color:var(--primary);} ',
        '@media print{body{background:#fff;} .report-page{padding:0;} .report-shell{max-width:none;border:none;box-shadow:none;} @page{size:A4 landscape;margin:10mm;}}',
        '</style>',
        '</head>',
        '<body>',
        '<div class="report-page">',
        '<section class="report-shell">',
        '<header class="report-header">',
        '<div class="brand">',
        logoUrl ? '<img src="' + escapeHtml(logoUrl) + '" alt="Tupak Rantina">' : '',
        '<div class="brand-copy">',
        '<h1>' + escapeHtml(config.title) + '</h1>',
        '<p>' + escapeHtml(config.subtitle) + '</p>',
        '</div>',
        '</div>',
        '<aside class="report-meta">',
        '<span>Emitido</span><strong>' + escapeHtml(issuedAt) + '</strong>',
        '<span>Generado por</span><strong>' + escapeHtml((TupakAuth.getSession() && TupakAuth.getSession().name) || 'GESTION') + '</strong>',
        '</aside>',
        '</header>',
        '<div class="report-body">',
        '<section class="summary-grid">' + config.summaryCards.join('') + '</section>',
        '<section class="table-card">',
        '<div class="table-card-header">',
        '<div><h2>' + escapeHtml(config.tableTitle) + '</h2><p>' + escapeHtml(config.tableCopy) + '</p></div>',
        '<strong>' + escapeHtml(config.recordLabel) + '</strong>',
        '</div>',
        '<table>',
        '<thead><tr>' + config.headers.map(function (header) { return '<th>' + escapeHtml(header) + '</th>'; }).join('') + '</tr></thead>',
        '<tbody>' + config.rows + '</tbody>',
        '</table>',
        '</section>',
        '</div>',
        '<footer class="report-footer">',
        '<span>GESTION 2.0 · Módulo Caja</span>',
        '<span><strong>Resumen:</strong> ' + escapeHtml(config.footerSummary) + '</span>',
        '</footer>',
        '</section>',
        '</div>',
        '<script>window.onload=function(){window.print();}<\/script>',
        '</body>',
        '</html>'
    ].join('');
}

function buildCajaSummaryCard(label, value, helper) {
    return '<article class="summary-card"><span>' + escapeHtml(label) + '</span><strong>' + escapeHtml(value) + '</strong><small>' + escapeHtml(helper) + '</small></article>';
}

function generatePapeletasReport() {
    if (!state.filteredPapeletas.length) {
        showToast('No hay papeletas para generar el reporte.', 'error');
        return;
    }

    const total = state.filteredPapeletas.reduce(function (sum, item) {
        return sum + parseStandardDecimal(item.monto_num);
    }, 0);
    const latest = state.filteredPapeletas[0];
    const rows = state.filteredPapeletas.map(function (item, index) {
        return [
            '<tr>',
            '<td class="mono">' + (index + 1) + '</td>',
            '<td><span class="chip">' + escapeHtml(item.papeleta) + '</span></td>',
            '<td>' + escapeHtml(formatDate(item.fecha)) + '</td>',
            '<td><strong>' + escapeHtml(item.socio) + '</strong><div class="muted">Cuenta: ' + escapeHtml(item.numero_cuenta || '-') + '</div></td>',
            '<td class="mono">' + escapeHtml(item.cedula) + '</td>',
            '<td>' + escapeHtml(item.tipo_transaccion) + '</td>',
            '<td class="mono align-right">$' + escapeHtml(formatPapeletaMoney(item.monto_num)) + '</td>',
            '</tr>'
        ].join('');
    }).join('');

    const html = buildCajaReportDocument({
        title: 'Reporte de Papeletas',
        subtitle: 'Consolidado operativo de transacciones de caja filtradas en la sesión actual.',
        summaryCards: [
            buildCajaSummaryCard('Registros', String(state.filteredPapeletas.length), 'Papeletas visibles en el listado actual.'),
            buildCajaSummaryCard('Monto total', '$' + formatPapeletaMoney(total), 'Suma de montos de las papeletas filtradas.'),
            buildCajaSummaryCard('Último movimiento', latest ? formatDate(latest.fecha) : 'N/A', 'Fecha más reciente dentro del reporte.'),
            buildCajaSummaryCard('Tipos operativos', String(new Set(state.filteredPapeletas.map(function (item) { return item.tipo_transaccion; }).filter(Boolean)).size), 'Cantidad de tipos de transacción presentes.')
        ],
        tableTitle: 'Detalle de papeletas',
        tableCopy: 'El reporte conserva exactamente los filtros aplicados en pantalla y prioriza lectura rápida para revisión o impresión.',
        recordLabel: state.filteredPapeletas.length + ' registros listados',
        headers: ['#', 'Papeleta', 'Fecha', 'Socio', 'Cédula', 'Tipo', 'Monto'],
        rows: rows,
        footerSummary: 'Módulo en solo lectura. Monto acumulado $' + formatPapeletaMoney(total) + ' en ' + state.filteredPapeletas.length + ' papeletas.'
    });

    const win = window.open('', '_blank');
    if (!win) return;
    win.document.write(html);
    win.document.close();
}

function generateLicitudReport() {
    if (!state.filteredLicitud.length) {
        showToast('No hay registros de licitud para generar el reporte.', 'error');
        return;
    }

    const total = state.filteredLicitud.reduce(function (sum, item) {
        return sum + parseStandardDecimal(item.valor_operacion);
    }, 0);
    const latest = state.filteredLicitud[0];
    const rows = state.filteredLicitud.map(function (item, index) {
        return [
            '<tr>',
            '<td class="mono">' + (index + 1) + '</td>',
            '<td>' + escapeHtml(formatDate(item.fecha_ingreso)) + '</td>',
            '<td><span class="chip">' + escapeHtml(item.transaccion) + '</span></td>',
            '<td class="mono">' + escapeHtml(item.identificacion) + '</td>',
            '<td><strong>' + escapeHtml(item.nombres_completos) + '</strong><div class="muted">Actividad: ' + escapeHtml(item.actividad_economica || '-') + '</div></td>',
            '<td class="mono align-right">$' + escapeHtml(formatLicitudMoney(item.valor_operacion)) + '</td>',
            '<td>' + escapeHtml(item.agencia) + '<div class="muted">Doc: ' + escapeHtml(item.documento || '-') + '</div></td>',
            '</tr>'
        ].join('');
    }).join('');

    const html = buildCajaReportDocument({
        title: 'Reporte de Licitud de Fondos',
        subtitle: 'Consolidado de formularios de licitud visibles en la consulta actual del módulo Caja.',
        summaryCards: [
            buildCajaSummaryCard('Registros', String(state.filteredLicitud.length), 'Formularios incluidos en el reporte actual.'),
            buildCajaSummaryCard('Valor total', '$' + formatLicitudMoney(total), 'Suma de valores operativos reportados.'),
            buildCajaSummaryCard('Último ingreso', latest ? formatDate(latest.fecha_ingreso) : 'N/A', 'Fecha más reciente dentro del conjunto filtrado.'),
            buildCajaSummaryCard('Agencias', String(new Set(state.filteredLicitud.map(function (item) { return item.agencia; }).filter(Boolean)).size), 'Cantidad de agencias presentes en el reporte.')
        ],
        tableTitle: 'Detalle de licitud',
        tableCopy: 'Este reporte consolida los registros filtrados y resalta actividad económica, documento de respaldo y valor declarado.',
        recordLabel: state.filteredLicitud.length + ' registros listados',
        headers: ['#', 'Fecha', 'Transacción', 'Identificación', 'Nombres', 'Valor', 'Agencia / Documento'],
        rows: rows,
        footerSummary: 'Valor acumulado $' + formatLicitudMoney(total) + ' en ' + state.filteredLicitud.length + ' registros de licitud.'
    });

    const win = window.open('', '_blank');
    if (!win) return;
    win.document.write(html);
    win.document.close();
}

async function ensureSectionLoaded(section, options) {
    if (section === 'consultas' && !state.loaded.consultas) {
        await loadConsultas();
    }
    if (section === 'papeletas' && !state.loaded.papeletas) {
        await loadPapeletas(options);
    }
    if (section === 'licitud') {
        if (!state.loaded.licitud) {
            await loadLicitud(options);
        }
    }
    updateStats();
}

async function switchSection(section, options) {
    state.currentSection = section;
    document.querySelectorAll('.section-switch-button').forEach(function (button) {
        button.classList.toggle('is-active', button.getAttribute('data-section') === section);
    });
    document.querySelectorAll('[data-panel]').forEach(function (panel) {
        panel.classList.toggle('hidden', panel.getAttribute('data-panel') !== section);
    });

    try {
        await ensureSectionLoaded(section, options);
    } catch (error) {
        console.error('Error cargando sección de caja:', error);
        showToast('No se pudo cargar la sección seleccionada.', 'error');
    }
}

function bindEvents() {
    document.querySelectorAll('[data-section]').forEach(function (button) {
        button.addEventListener('click', function () {
            switchSection(button.getAttribute('data-section'));
        });
    });

    document.getElementById('consult-search-input').addEventListener('input', applyConsultasFilter);
    document.getElementById('papeletas-search-input').addEventListener('input', applyPapeletasFilter);
    document.getElementById('licitud-search-input').addEventListener('input', applyLicitudFilter);
    document.getElementById('licitud-actividad-input').addEventListener('input', function (event) {
        const value = event.target.value;
        document.getElementById('licitud-actividad-codigo').value = '';
        if (!normalizeText(value)) {
            document.getElementById('licitud-actividad-list').classList.add('hidden');
            return;
        }

        if (!state.loaded.ciiu && !state.loading.ciiu) {
            loadCiiu().catch(function (error) {
                console.error('Error cargando actividades CIIU:', error);
                showToast('No se pudo cargar el catálogo CIIU.', 'error');
            });
        }

        renderCiiuResults(value);
    });
    document.getElementById('licitud-identificacion').addEventListener('input', function (event) {
        const value = String(event.target.value || '').replace(/\D/g, '');
        event.target.value = value;
        if (value.length === 10) {
            lookupLicitudNameByCedula(value);
        }
    });
    document.getElementById('licitud-new-button').addEventListener('click', function () {
        openLicitudFormModal().catch(function (error) {
            console.error('Error abriendo formulario de licitud:', error);
        });
    });
    document.getElementById('licitud-form').addEventListener('submit', saveLicitud);
    document.getElementById('close-licitud-form-button').addEventListener('click', closeLicitudFormModal);
    document.getElementById('cancel-licitud-form-button').addEventListener('click', closeLicitudFormModal);
    document.getElementById('licitud-form-modal').addEventListener('click', function (event) {
        if (event.target.id === 'licitud-form-modal') {
            closeLicitudFormModal();
        }
    });
    document.addEventListener('click', function (event) {
        const input = document.getElementById('licitud-actividad-input');
        const list = document.getElementById('licitud-actividad-list');
        if (!input.contains(event.target) && !list.contains(event.target)) {
            list.classList.add('hidden');
        }
    });

    document.getElementById('consult-refresh-button').addEventListener('click', function () {
        state.loaded.consultas = false;
        switchSection('consultas');
    });
    document.getElementById('papeletas-refresh-button').addEventListener('click', function () {
        state.loaded.papeletas = false;
        TupakAuth.prefetchCajaCaches({ forceRefresh: true }).catch(function () {
            // refresh no bloqueante
        });
        switchSection('papeletas', { forceRefresh: true });
    });
    document.getElementById('licitud-refresh-button').addEventListener('click', function () {
        state.loaded.licitud = false;
        state.loaded.ciiu = false;
        TupakAuth.prefetchCajaCaches({ forceRefresh: true }).catch(function () {
            // refresh no bloqueante
        });
        switchSection('licitud', { forceRefresh: true });
    });
    document.getElementById('papeletas-report-button').addEventListener('click', generatePapeletasReport);
    document.getElementById('licitud-report-button').addEventListener('click', generateLicitudReport);

    document.getElementById('close-detail-button').addEventListener('click', closeDetailModal);
    document.getElementById('close-detail-footer-button').addEventListener('click', closeDetailModal);
    document.getElementById('detail-modal').addEventListener('click', function (event) {
        if (event.target.id === 'detail-modal') {
            closeDetailModal();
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

    applyAdminReadOnlyMode();
    await ensureSectionLoaded('consultas');
    loadCiiu().catch(function (error) {
        console.error('Error precargando CIIU:', error);
    });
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
            console.error('Error al iniciar Caja:', error);
            hideLoadingScreen();
            showToast('No fue posible cargar Caja.', 'error');
        });
    });
});