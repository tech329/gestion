const CUENTAS_WEBHOOK = 'https://lpn8nwebhook.luispintasolutions.com/webhook/cuentas_query';
const loaderStartTime = Date.now();
const MIN_LOADER_TIME = 1200;

let cuentasData = [];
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

function getSessionPayload(session) {
    return {
        cedula: session && session.cedula ? session.cedula : '',
        rol: session && session.rol ? session.rol : '',
        nombre: session && session.name ? session.name : '',
        asesor: session && session.name ? session.name : '',
        correo: session && session.email ? session.email : ''
    };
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

function getFullName(item) {
    return [item.apellido_1, item.apellido_2, item.nombre_1, item.nombre_2]
        .filter(Boolean)
        .join(' ')
        .trim() || '-';
}

function getRegularizadoStatus(item) {
    return Boolean(item && item.regularizado);
}

function renderSession(session) {
    const name = session.name || 'Usuario';
    document.getElementById('mobile-avatar').textContent = name.charAt(0).toUpperCase();
}

async function fetchCuentas() {
    const session = TupakAuth.getSession();
    if (!session) return [];

    const response = await fetch(CUENTAS_WEBHOOK, {
        method: 'POST',
        headers: {
            'Content-Type': 'application/json',
            'Authorization': session.token || ''
        },
        body: JSON.stringify(getSessionPayload(session))
    });

    if (!response.ok) {
        throw new Error('HTTP error! status: ' + response.status);
    }

    const data = await response.json();
    if (Array.isArray(data)) return data;
    if (data && Array.isArray(data.data)) return data.data;
    if (data && Array.isArray(data.records)) return data.records;
    return [];
}

function updateStats(data) {
    document.getElementById('stat-records').textContent = data.length + ' registros';
    const pending = data.filter(function (item) {
        return !getRegularizadoStatus(item);
    }).length;
    document.getElementById('stat-pending').textContent = pending + ' pendientes';
}

function applyFilters() {
    const term = currentFilters.search.trim().toLowerCase();

    filteredData = cuentasData.filter(function (item) {
        const matchesSearch = !term || [
            item.cedula,
            item.nombre_1,
            item.nombre_2,
            item.apellido_1,
            item.apellido_2,
            item.cuenta,
            item.asesor
        ].some(function (value) {
            return String(value || '').toLowerCase().includes(term);
        });

        const isRegularizado = getRegularizadoStatus(item);
        const matchesStatus = currentFilters.status === 'all'
            || (currentFilters.status === 'regularizado' && isRegularizado)
            || (currentFilters.status === 'no-regularizado' && !isRegularizado);

        return matchesSearch && matchesStatus;
    }).sort(function (a, b) {
        return (new Date(b.created_at).getTime() || 0) - (new Date(a.created_at).getTime() || 0);
    });

    renderList(filteredData);
    updateStats(filteredData);
}

function renderList(data) {
    const container = document.getElementById('cuentas-list');
    const emptyState = document.getElementById('empty-state');
    container.innerHTML = '';

    if (!data.length) {
        emptyState.classList.remove('hidden');
        return;
    }

    emptyState.classList.add('hidden');

    data.forEach(function (item) {
        const card = document.createElement('article');
        card.className = 'mobile-module-card credit-card account-card';
        card.innerHTML = [
            '<div class="mobile-module-icon"><i class="fas fa-address-book"></i></div>',
            '<div>',
            '<h3>' + getFullName(item) + '</h3>',
            '<p>' + (item.cedula || '-') + ' · ' + (item.cuenta || '-') + '</p>',
            '<p>' + (item.asesor || 'Sin oficial') + ' · ' + formatDate(item.created_at) + '</p>',
            '<span class="status-chip ' + (getRegularizadoStatus(item) ? 'status-ok' : 'status-warn') + '">' + (getRegularizadoStatus(item) ? 'Regularizado' : 'Pendiente') + '</span>',
            '</div>',
            '<div class="mobile-action-stack"><button type="button" class="detail-button" data-id="' + item.id + '"><i class="fas fa-eye"></i></button><button type="button" class="detail-button checklist-button" data-checklist-id="' + item.id + '"><i class="fas fa-print"></i></button></div>'
        ].join('');
        container.appendChild(card);
    });

    container.querySelectorAll('[data-id]').forEach(function (button) {
        button.addEventListener('click', function () {
            openDetail(button.getAttribute('data-id'));
        });
    });

    container.querySelectorAll('[data-checklist-id]').forEach(function (button) {
        button.addEventListener('click', function () {
            generateChecklist(button.getAttribute('data-checklist-id'));
        });
    });
}

function openDetail(id) {
    const item = cuentasData.find(function (entry) {
        return String(entry.id) === String(id);
    });
    if (!item) return;

    document.getElementById('detail-name').textContent = getFullName(item);
    document.getElementById('detail-grid').innerHTML = [
        ['Fecha de emisión', formatDate(item.created_at)],
        ['Cédula', item.cedula || '-'],
        ['Cuenta', item.cuenta || '-'],
        ['Oficial', item.asesor || '-'],
        ['Estado', getRegularizadoStatus(item) ? 'Regularizado' : 'Pendiente'],
        ['Observaciones', item.observaciones || 'Sin observaciones'],
        ['Celular', item.celular || '-'],
        ['Correo', item.correo || item.email || '-']
    ].map(function (detail) {
        return '<div class="detail-item"><span>' + detail[0] + '</span><strong>' + detail[1] + '</strong></div>';
    }).join('');

    document.getElementById('detail-modal').classList.remove('hidden');
}

function closeDetail() {
    document.getElementById('detail-modal').classList.add('hidden');
}

function generateChecklist(id) {
    const item = cuentasData.find(function (entry) {
        return String(entry.id) === String(id);
    });

    if (!item) return;

    const nombreCompleto = getFullName(item);
    const fechaActual = formatDate(new Date());
    const cPrimary = '#001749';
    const cAccent = '#e48410';
    const cBlue = '#3787c6';
    const cLightBlue = '#015cd0';
    const logoUrl = 'https://lh3.googleusercontent.com/d/1idgiPohtekZVIYJ-pmza9PSQqEamUvfH=w2048?name=TUPAK%20RANTINA%20(2).png';
    const checklistItems = [
        'Pasaporte (Si Aplica)',
        'Cédula Titular y Cónyuge (Si Aplica)',
        'Papeleta de Votación Titular y Cónyuge (Si Aplica)',
        'Pago de Servicio Básico (Últimos 3 meses)',
        'Formulario conozca a su Cliente',
        'Términos y condiciones de datos personales',
        'Formulario para persona natural',
        'Solicitud de Apertura de cliente natural',
        'Autocertificación de residencia fiscal',
        'Certificado de validación',
        'Contrato de Apertura de la Cuenta ahorro normal',
        'Contrato de Apertura de la Cuenta Certificados de aportación'
    ];

    const checklistRows = checklistItems.map(function (text) {
        return '\n            <tr>\n                <td style="padding: 4px 8px; border: 1px solid #ccc;">' + text + '</td>\n                <td style="padding: 0; border: 1px solid #ccc; text-align: center; width: 30px;"></td>\n                <td style="padding: 0; border: 1px solid #ccc; text-align: center; width: 30px;"></td>\n                <td style="padding: 0; border: 1px solid #ccc; text-align: center; width: 30px;"></td>\n                <td style="padding: 0; border: 1px solid #ccc; text-align: center; width: 30px;"></td>\n                <td style="padding: 4px 8px; border: 1px solid #ccc; width: 150px;"></td>\n            </tr>\n        ';
    }).join('');

    const htmlContent = '\n        <!DOCTYPE html>\n        <html lang="es">\n        <head>\n            <meta charset="UTF-8">\n            <title>Checklist_cuenta_' + nombreCompleto.replace(/\s+/g, '_') + '</title>\n            <style>\n                @import url(\'https://fonts.googleapis.com/css2?family=Roboto:wght@300;400;500;700&display=swap\');\n                body { font-family: \'Roboto\', sans-serif; margin: 0; padding: 20px; color: #333; font-size: 11px; }\n                .header { display: flex; justify-content: space-between; align-items: center; border-bottom: 3px solid ' + cAccent + '; padding-bottom: 15px; margin-bottom: 10px; }\n                .logo { max-height: 60px; }\n                .title-box { text-align: right; }\n                .title-box h1 { margin: 0; color: ' + cPrimary + '; font-size: 18px; text-transform: uppercase; }\n                .title-box p { margin: 2px 0 0; color: ' + cBlue + '; font-size: 12px; }\n                .info-grid { display: grid; grid-template-columns: 1fr 1fr; gap: 10px; margin-bottom: 15px; background: #f9f9f9; padding: 10px; border-radius: 8px; border-left: 5px solid ' + cPrimary + '; }\n                .info-item { margin-bottom: 5px; }\n                .info-label { font-weight: bold; color: ' + cPrimary + '; display: block; font-size: 10px; text-transform: uppercase; }\n                .info-value { font-size: 13px; color: #000; border-bottom: 1px solid #ddd; padding-bottom: 2px; display: block; width: 100%; min-height: 18px; }\n                .checkbox-group { display: flex; gap: 15px; align-items: center; margin-top: 5px; }\n                .checkbox-item { display: flex; align-items: center; gap: 5px; font-size: 12px; }\n                .box { width: 12px; height: 12px; border: 1px solid #333; display: inline-block; }\n                .section-title { background: ' + cPrimary + '; color: white; padding: 5px 10px; font-weight: bold; margin-top: 15px; margin-bottom: 5px; font-size: 12px; border-radius: 4px; }\n                table { width: 100%; border-collapse: collapse; margin-bottom: 20px; }\n                th { background: ' + cLightBlue + '; color: white; padding: 4px; text-align: center; font-size: 10px; border: 1px solid ' + cPrimary + '; }\n                td { font-size: 11px; }\n                .footer { margin-top: 60px; display: flex; justify-content: space-between; page-break-inside: avoid; }\n                .signature-box { width: 45%; border: 1px solid #333; display: flex; flex-direction: column; }\n                .signature-label { background: ' + cBlue + '; color: white; font-weight: bold; font-size: 9px; text-align: center; padding: 2px; border-bottom: 1px solid #333; }\n                .signature-content { height: 60px; }\n                .signature-footer { border-top: 1px solid #333; padding: 5px; font-size: 9px; }\n                @media print { body { padding: 0; } @page { margin: 0.5cm; size: A4; } }\n            </style>\n        </head>\n        <body>\n            <div class="header">\n                <img src="' + logoUrl + '" alt="Tupak Rantina" class="logo">\n                <div class="title-box">\n                    <h1>Check List Expediente del Socio</h1>\n                    <p>Gestión de Cuentas</p>\n                    <p><strong>Código:</strong> CATR-CA-2025</p>\n                </div>\n            </div>\n            <div class="info-grid">\n                <div class="info-item" style="grid-column: span 2;"><span class="info-label">Socio</span><span class="info-value">' + nombreCompleto + '</span></div>\n                <div class="info-item"><span class="info-label">Proviene de Crédito</span><div class="checkbox-group"><div class="checkbox-item">SI <span class="box"></span></div><div class="checkbox-item">NO <span class="box"></span></div></div></div>\n                <div class="info-item"><span class="info-label">Oficial de Cuentas</span><span class="info-value">' + (item.asesor || '') + '</span></div>\n                <div class="info-item"><span class="info-label">Tipo Persona</span><div class="checkbox-group"><div class="checkbox-item">P. Natural <span class="box"></span></div><div class="checkbox-item">Menor <span class="box"></span></div></div></div>\n                <div class="info-item"><span class="info-label">Tipo Cuenta</span><div class="checkbox-group"><div class="checkbox-item">Ahorro <span class="box"></span></div><div class="checkbox-item">C.A <span class="box"></span></div><div class="checkbox-item">Programado <span class="box"></span></div></div></div>\n                <div class="info-item"><span class="info-label">Fecha de Elaboración</span><span class="info-value">' + fechaActual + '</span></div>\n                <div class="info-item"><span class="info-label">Nº OP (Cuenta)</span><span class="info-value">' + (item.cuenta || '') + '</span></div>\n            </div>\n            <div class="section-title">DOCUMENTACIÓN REQUERIDA</div>\n            <table>\n                <thead><tr><th rowspan="2" style="width: 40%; text-align: left; padding-left: 8px;">DOCUMENTACIÓN</th><th colspan="2" style="width: 15%;">CONSTA</th><th colspan="2" style="width: 15%;">VERIFICA</th><th rowspan="2" style="width: 30%;">OBSERVACIONES</th></tr><tr><th style="width: 7.5%;">SI</th><th style="width: 7.5%;">NO</th><th style="width: 7.5%;">SI</th><th style="width: 7.5%;">NO</th></tr></thead>\n                <tbody>' + checklistRows + '</tbody>\n            </table>\n            <div class="footer"><div class="signature-box"><div class="signature-label">Oficial de Cuentas</div><div class="signature-content"></div><div class="signature-footer">Nombre: ' + (item.asesor || '') + '<br>Fecha:</div></div><div class="signature-box"><div class="signature-label">Aprobado por Administrador de la Caja</div><div class="signature-content"></div><div class="signature-footer">Nombre:<br>Fecha:</div></div></div>\n            <script>window.onload = function() { window.print(); }<\/script>\n        </body>\n        </html>\n    ';

    const win = window.open('', '_blank');
    if (!win) return;
    win.document.write(htmlContent);
    win.document.close();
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
    if (!TupakAuth.checkAccess(['cuentas', 'admin'])) {
        window.location.href = 'index.html';
        return;
    }

    const data = await fetchCuentas();
    cuentasData = data;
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
            console.error('Error al cargar cuentas:', error);
            hideLoadingScreen();
            document.getElementById('empty-state').classList.remove('hidden');
            document.getElementById('empty-state').querySelector('p').textContent = 'No fue posible obtener la información. Intenta nuevamente.';
        });
    });
});