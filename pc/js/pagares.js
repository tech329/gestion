const PAGARES_WEBHOOK = 'https://lpn8nwebhook.luispintasolutions.com/webhook/carteraquery';
const REGULARIZAR_CREDITO_WEBHOOK = 'https://lpn8nwebhook.luispintasolutions.com/webhook/regularizar_credito';
const pagaresLoaderStartTime = Date.now();
const PAGARES_MIN_LOADER_TIME = 1200;

let pagaresData = [];
let filteredPagares = [];
let currentSort = { field: 'fecha_hora', order: 'desc' };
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

function formatAdvisorShortName(value) {
    const parts = String(value || '').trim().split(/\s+/).filter(Boolean);
    if (!parts.length) return '-';
    if (parts.length >= 3) return parts[0] + ' ' + parts[2];
    if (parts.length === 2) return parts[0] + ' ' + parts[1];
    return parts[0];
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
    document.getElementById('user-avatar').textContent = name.charAt(0).toUpperCase();
    document.getElementById('user-name').textContent = name;
    document.getElementById('user-email').textContent = session.email || 'sin-correo';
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
    document.getElementById('stat-records').textContent = String(data.length);
    const total = data.reduce(function (sum, item) {
        return sum + parseEuropeanNumber(item.monto_aprobado);
    }, 0);
    document.getElementById('stat-amount').textContent = '$' + formatAmount(total);
}

function showToast(message, type) {
    let container = document.getElementById('creditos-toast-container');

    if (!container) {
        container = document.createElement('div');
        container.id = 'creditos-toast-container';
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
    });

    filteredPagares.sort(function (a, b) {
        let valueA = a[currentSort.field] || '';
        let valueB = b[currentSort.field] || '';

        if (currentSort.field === 'fecha_hora') {
            valueA = new Date(valueA).getTime() || 0;
            valueB = new Date(valueB).getTime() || 0;
        } else if (currentSort.field === 'monto_aprobado' || currentSort.field === 'credito') {
            valueA = parseEuropeanNumber(valueA);
            valueB = parseEuropeanNumber(valueB);
        } else if (currentSort.field === 'regularizado') {
            valueA = getPagareStatus(a) ? 1 : 0;
            valueB = getPagareStatus(b) ? 1 : 0;
        } else {
            valueA = String(valueA).toLowerCase();
            valueB = String(valueB).toLowerCase();
        }

        if (valueA < valueB) return currentSort.order === 'asc' ? -1 : 1;
        if (valueA > valueB) return currentSort.order === 'asc' ? 1 : -1;
        return 0;
    });

    renderTable(filteredPagares);
    updateStats(filteredPagares);
    updateSortIcons();
}

function renderTable(data) {
    const tbody = document.getElementById('pagares-table-body');
    const emptyState = document.getElementById('empty-state');
    tbody.innerHTML = '';

    if (!data.length) {
        emptyState.classList.remove('hidden');
        return;
    }

    emptyState.classList.add('hidden');

    data.forEach(function (item) {
        const tr = document.createElement('tr');
        const isRegularizado = getPagareStatus(item);
        const regularizeClass = isRegularizado ? 'detail-button regularize-button undo' : 'detail-button regularize-button';
        const regularizeTitle = isRegularizado ? 'Marcar como no regularizado' : 'Marcar como regularizado';
        const regularizeIcon = isRegularizado ? 'fa-xmark' : 'fa-check';
        const actions = [
            '<button type="button" class="detail-button" data-id="' + item.id + '"><i class="fas fa-eye"></i></button>'
        ];

        if (!isAdminReadOnly()) {
            actions.unshift('<button type="button" class="' + regularizeClass + '" data-regularize-id="' + item.id + '" title="' + regularizeTitle + '"><i class="fas ' + regularizeIcon + '"></i></button>');
        }

        tr.innerHTML = [
            '<td>' + formatDate(item.fecha_hora) + '</td>',
            '<td>' + (item.cedula_socio || '-') + '</td>',
            '<td><strong>' + (item.nombre_socio || '-') + '</strong></td>',
            '<td>$' + formatAmount(item.monto_aprobado) + '</td>',
            '<td>' + (item.credito || '-') + '</td>',
            '<td>' + formatAdvisorShortName(item.asesor_credito || item.correo_asesor || '-') + '</td>',
            '<td><span class="status-badge ' + (isRegularizado ? 'ok' : 'warn') + '">' + (isRegularizado ? 'Regularizado' : 'Pendiente') + '</span></td>',
            '<td><div class="table-actions">' + actions.join('') + '</div></td>'
        ].join('');

        tbody.appendChild(tr);
    });

    tbody.querySelectorAll('[data-id]').forEach(function (button) {
        button.addEventListener('click', function () {
            openDetail(button.getAttribute('data-id'));
        });
    });

    tbody.querySelectorAll('[data-regularize-id]').forEach(function (button) {
        button.addEventListener('click', function () {
            toggleRegularizado(button.getAttribute('data-regularize-id'));
        });
    });
}

function updateSortIcons() {
    document.querySelectorAll('[data-sort]').forEach(function (button) {
        const icon = button.querySelector('.sort-icon');
        icon.className = 'fas fa-sort sort-icon';
        if (button.getAttribute('data-sort') === currentSort.field) {
            icon.className = 'fas fa-sort-' + (currentSort.order === 'asc' ? 'up' : 'down') + ' sort-icon';
        }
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
        ['Monto aprobado', '$' + formatAmount(item.monto_aprobado)],
        ['Asesor', item.asesor_credito || item.correo_asesor || '-'],
        ['Estado', getPagareStatus(item) ? 'Regularizado' : 'No regularizado'],
        ['Fecha de aprobación', formatDate(item.fecha_hora)],
        ['Capital restante', '$' + formatAmount(item.capital_restante)]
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
        showToast('El perfil admin solo puede consultar y generar reportes.', 'info');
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
            showToast('Estado del pagaré actualizado correctamente.', 'success');
            console.log('📤 JSON GENERADO PARA PAGARÉ:', payload);
        } catch (error) {
            console.error('Error al actualizar pagaré:', error);
            showToast('No se pudo actualizar el estado del pagaré.', 'error');
        } finally {
            closeConfirmModal();
        }
    });
}

function generateReport() {
    const session = TupakAuth.getSession();
    const generatedBy = session && session.email ? session.email : 'Usuario del Sistema';
    const fechaActual = new Date().toLocaleDateString('es-EC', {
        year: 'numeric',
        month: 'long',
        day: 'numeric',
        hour: '2-digit',
        minute: '2-digit'
    });
    const cPrimary = '#001749';
    const cLightBlue = '#f0f4f8';
    const logoUrl = 'https://lh3.googleusercontent.com/d/1idgiPohtekZVIYJ-pmza9PSQqEamUvfH=w2048?name=TUPAK%20RANTINA%20(2).png';

    const rows = filteredPagares.map(function (item, index) {
        const estado = getPagareStatus(item) ? 'Regularizado' : 'Pendiente';
        const estadoColor = getPagareStatus(item) ? '#10b981' : '#ef4444';
        return '\n            <tr style="background-color: ' + (index % 2 === 0 ? '#fff' : '#f9fafb') + ';">\n                <td style="padding: 8px; border-bottom: 1px solid #e5e7eb;">' + (index + 1) + '</td>\n                <td style="padding: 8px; border-bottom: 1px solid #e5e7eb;">' + formatDate(item.fecha_hora) + '</td>\n                <td style="padding: 8px; border-bottom: 1px solid #e5e7eb;">' + (item.cedula_socio || '-') + '</td>\n                <td style="padding: 8px; border-bottom: 1px solid #e5e7eb;">' + (item.nombre_socio || '-') + '</td>\n                <td style="padding: 8px; border-bottom: 1px solid #e5e7eb;">$' + formatAmount(item.monto_aprobado) + '</td>\n                <td style="padding: 8px; border-bottom: 1px solid #e5e7eb;">' + (item.credito || '-') + '</td>\n                <td style="padding: 8px; border-bottom: 1px solid #e5e7eb;">' + (item.asesor_credito || '-') + '</td>\n                <td style="padding: 8px; border-bottom: 1px solid #e5e7eb; color: ' + estadoColor + '; font-weight: bold;">' + estado + '</td>\n            </tr>\n        ';
    }).join('');

    const htmlContent = '\n        <!DOCTYPE html>\n        <html lang="es">\n        <head>\n            <meta charset="UTF-8">\n            <title>Reporte de Pagarés - ' + fechaActual + '</title>\n            <style>\n                @import url(\'https://fonts.googleapis.com/css2?family=Inter:wght@300;400;500;600;700&display=swap\');\n                body { font-family: \'Inter\', sans-serif; margin: 0; padding: 40px; color: #1f2937; font-size: 12px; }\n                .header { display: flex; justify-content: space-between; align-items: center; margin-bottom: 30px; border-bottom: 2px solid ' + cPrimary + '; padding-bottom: 20px; }\n                .logo { height: 60px; }\n                .title-section { text-align: right; }\n                .title { font-size: 24px; font-weight: 700; color: ' + cPrimary + '; margin: 0; text-transform: uppercase; }\n                .subtitle { font-size: 14px; color: #6b7280; margin: 5px 0 0; }\n                .meta-info { display: flex; justify-content: space-between; background: ' + cLightBlue + '; padding: 15px; border-radius: 8px; margin-bottom: 30px; }\n                .meta-item { display: flex; flex-direction: column; }\n                .meta-label { font-size: 10px; text-transform: uppercase; color: #6b7280; font-weight: 600; margin-bottom: 4px; }\n                .meta-value { font-size: 14px; font-weight: 500; color: ' + cPrimary + '; }\n                table { width: 100%; border-collapse: collapse; margin-bottom: 20px; }\n                th { background: ' + cPrimary + '; color: white; padding: 10px 8px; text-align: left; font-size: 11px; font-weight: 600; text-transform: uppercase; }\n                td { font-size: 11px; }\n                .footer { margin-top: 50px; text-align: center; font-size: 10px; color: #9ca3af; border-top: 1px solid #e5e7eb; padding-top: 20px; }\n                @media print { body { padding: 20px; } @page { margin: 1cm; size: landscape; } .no-print { display: none; } }\n            </style>\n        </head>\n        <body>\n            <div class="header">\n                <img src="' + logoUrl + '" alt="Logo" class="logo">\n                <div class="title-section">\n                    <h1 class="title">Reporte General de Pagarés</h1>\n                    <p class="subtitle">Sistema de Gestión Financiera</p>\n                </div>\n            </div>\n            <div class="meta-info">\n                <div class="meta-item"><span class="meta-label">Generado Por</span><span class="meta-value">' + generatedBy + '</span></div>\n                <div class="meta-item"><span class="meta-label">Fecha de Emisión</span><span class="meta-value">' + fechaActual + '</span></div>\n                <div class="meta-item"><span class="meta-label">Total Registros</span><span class="meta-value">' + filteredPagares.length + '</span></div>\n            </div>\n            <table>\n                <thead><tr><th style="width: 5%;">#</th><th style="width: 10%;">Fecha</th><th style="width: 10%;">Cédula</th><th style="width: 25%;">Socio</th><th style="width: 10%;">Monto</th><th style="width: 10%;">Pagaré</th><th style="width: 20%;">Asesor</th><th style="width: 10%;">Estado</th></tr></thead>\n                <tbody>' + rows + '</tbody>\n            </table>\n            <div class="footer"><p>Este documento es un reporte generado automáticamente por el sistema. La información contenida es confidencial.</p><p>Tupak Rantina - ' + new Date().getFullYear() + '</p></div>\n            <script>window.onload = function() { window.print(); }<\/script>\n        </body>\n        </html>\n    ';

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

    document.querySelectorAll('[data-sort]').forEach(function (button) {
        button.addEventListener('click', function () {
            const field = button.getAttribute('data-sort');
            if (currentSort.field === field) {
                currentSort.order = currentSort.order === 'asc' ? 'desc' : 'asc';
            } else {
                currentSort.field = field;
                currentSort.order = field === 'fecha_hora' ? 'desc' : 'asc';
            }
            applyFilters();
        });
    });

    document.getElementById('refresh-button').addEventListener('click', initModule);
    document.getElementById('report-button').addEventListener('click', generateReport);
    document.getElementById('close-detail-button').addEventListener('click', closeDetail);
    document.getElementById('close-detail-footer-button').addEventListener('click', closeDetail);
    document.getElementById('detail-modal').addEventListener('click', function (event) {
        if (event.target.id === 'detail-modal') {
            closeDetail();
        }
    });
    document.getElementById('close-confirm-button').addEventListener('click', closeConfirmModal);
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