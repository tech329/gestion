const CREDITOS_WEBHOOK = 'https://lpn8nwebhook.luispintasolutions.com/webhook/carteraquery';
const REGULARIZAR_CREDITO_WEBHOOK = 'https://lpn8nwebhook.luispintasolutions.com/webhook/regularizar_credito';
const loaderStartTime = Date.now();
const MIN_LOADER_TIME = 1200;

let creditosData = [];
let filteredData = [];
let currentSort = { field: 'fecha_hora', order: 'desc' };
let currentFilters = { search: '', status: 'all' };
let pendingConfirmAction = null;

function isAdminReadOnly() {
    return TupakAuth.checkAccess(['admin']);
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
    const parts = String(value || '')
        .trim()
        .split(/\s+/)
        .filter(Boolean);

    if (!parts.length) return '-';
    if (parts.length >= 3) return parts[0] + ' ' + parts[2];
    if (parts.length === 2) return parts[0] + ' ' + parts[1];
    return parts[0];
}

function getCreditoPagareStatus(item) {
    return Boolean(item && item.regularizado);
}

function getCreditoCreditoStatus(item) {
    return Boolean(item && item.regularizado_cred);
}

function renderSession(session) {
    const name = session.name || 'Usuario';
    document.getElementById('user-avatar').textContent = name.charAt(0).toUpperCase();
    document.getElementById('user-name').textContent = name;
    document.getElementById('user-email').textContent = session.email || 'sin-correo';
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
    document.getElementById('stat-records').textContent = String(data.length);
    const total = data.reduce(function (sum, item) {
        return sum + parseEuropeanNumber(item.monto_aprobado);
    }, 0);
    document.getElementById('stat-amount').textContent = '$' + formatAmount(total);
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

        const isRegularizado = getCreditoCreditoStatus(item);
        const matchesStatus = currentFilters.status === 'all'
            || (currentFilters.status === 'regularizado' && isRegularizado)
            || (currentFilters.status === 'no-regularizado' && !isRegularizado);

        return matchesSearch && matchesStatus;
    });

    filteredData.sort(function (a, b) {
        let valueA = a[currentSort.field] || '';
        let valueB = b[currentSort.field] || '';

        if (currentSort.field === 'fecha_hora') {
            valueA = new Date(valueA).getTime() || 0;
            valueB = new Date(valueB).getTime() || 0;
        } else if (currentSort.field === 'monto_aprobado') {
            valueA = parseEuropeanNumber(valueA);
            valueB = parseEuropeanNumber(valueB);
        } else if (currentSort.field === 'regularizado_cred') {
            valueA = Boolean(valueA) ? 1 : 0;
            valueB = Boolean(valueB) ? 1 : 0;
        } else {
            valueA = String(valueA).toLowerCase();
            valueB = String(valueB).toLowerCase();
        }

        if (valueA < valueB) return currentSort.order === 'asc' ? -1 : 1;
        if (valueA > valueB) return currentSort.order === 'asc' ? 1 : -1;
        return 0;
    });

    renderTable(filteredData);
    updateStats(filteredData);
    updateSortIcons();
}

function renderTable(data) {
    const tbody = document.getElementById('creditos-table-body');
    const emptyState = document.getElementById('empty-state');
    tbody.innerHTML = '';

    if (!data.length) {
        emptyState.classList.remove('hidden');
        return;
    }

    emptyState.classList.add('hidden');

    data.forEach(function (item) {
        const tr = document.createElement('tr');
        const isRegularizado = Boolean(item.regularizado_cred);
        const regularizeClass = isRegularizado ? 'detail-button regularize-button undo' : 'detail-button regularize-button';
        const regularizeTitle = isRegularizado ? 'Marcar como no regularizado' : 'Marcar como regularizado';
        const regularizeIcon = isRegularizado ? 'fa-xmark' : 'fa-check';
        const actions = [
            '<button type="button" class="detail-button" data-id="' + item.id + '"><i class="fas fa-eye"></i></button>',
            '<button type="button" class="detail-button checklist-button" data-checklist-id="' + item.id + '" title="Imprimir checklist"><i class="fas fa-print"></i></button>'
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
            '<td><span class="status-badge ' + (item.regularizado_cred ? 'ok' : 'warn') + '">' + (item.regularizado_cred ? 'Regularizado' : 'Pendiente') + '</span></td>',
            '<td><div class="table-actions">' + actions.join('') + '</div></td>'
        ].join('');

        tbody.appendChild(tr);
    });

    tbody.querySelectorAll('.detail-button').forEach(function (button) {
        if (button.hasAttribute('data-checklist-id') || button.hasAttribute('data-regularize-id')) {
            return;
        }

        button.addEventListener('click', function () {
            openDetail(button.getAttribute('data-id'));
        });
    });

    tbody.querySelectorAll('[data-checklist-id]').forEach(function (button) {
        button.addEventListener('click', function () {
            generateChecklist(button.getAttribute('data-checklist-id'));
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
    const item = creditosData.find(function (entry) {
        return String(entry.id) === String(id);
    });

    if (!item) return;

    document.getElementById('detail-name').textContent = item.nombre_socio || 'Detalle';
    document.getElementById('detail-grid').innerHTML = [
        ['Cédula', item.cedula_socio || '-'],
        ['Crédito', item.credito || '-'],
        ['Monto aprobado', '$' + formatAmount(item.monto_aprobado)],
        ['Capital restante', '$' + formatAmount(item.capital_restante)],
        ['Plazo', item.plazo || '-'],
        ['Cuotas pagadas', item.cuota_pagada || '-'],
        ['Asesor', item.asesor_credito || item.correo_asesor || '-'],
        ['Agencia', 'Matriz'],
        ['Estado', getCreditoCreditoStatus(item) ? 'Regularizado' : 'No regularizado'],
        ['Fecha de aprobación', formatDate(item.fecha_hora)],
        ['Score', item.tupak_score || '-']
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

function openConfirmModal(message, onAccept) {
    pendingConfirmAction = onAccept;
    document.getElementById('confirm-message').textContent = message;
    document.getElementById('confirm-modal').classList.remove('hidden');
}

function closeConfirmModal() {
    pendingConfirmAction = null;
    document.getElementById('confirm-modal').classList.add('hidden');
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

async function toggleRegularizado(id) {
    if (isAdminReadOnly()) {
        showToast('El perfil admin solo puede consultar y generar reportes.', 'info');
        return;
    }

    const item = creditosData.find(function (entry) {
        return String(entry.id) === String(id);
    });

    if (!item) return;

    const currentStatus = getCreditoCreditoStatus(item);
    const newStatus = !currentStatus;
    const question = '¿Confirmas marcar el crédito de ' + (item.nombre_socio || 'este socio') + ' como ' + (newStatus ? 'regularizado' : 'no regularizado') + '?';

    openConfirmModal(question, async function () {
        const session = TupakAuth.getSession();
        const payload = {
            id_credito: item.id,
            credito: item.credito || '',
            cedula_socio: item.cedula_socio || '',
            nombre_socio: item.nombre_socio || '',
            regularizado: getCreditoPagareStatus(item),
            regularizado_cred: newStatus,
            cedula: session && session.cedula ? session.cedula : '',
            rol: session && session.rol ? session.rol : '',
            asesor: session && session.name ? session.name : '',
            correo: session && session.email ? session.email : '',
            accion: newStatus ? 'REGULARIZAR_CREDITO' : 'DESREGULARIZAR_CREDITO',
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

            item.regularizado_cred = newStatus;
            applyFilters();
            showToast('Estado actualizado correctamente.', 'success');
            console.log('📤 JSON GENERADO PARA REGULARIZAR:', payload);
        } catch (error) {
            console.error('Error al regularizar crédito:', error);
            showToast('No se pudo actualizar el estado del crédito.', 'error');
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

    const rows = filteredData.map(function (item, index) {
        const estado = getCreditoCreditoStatus(item) ? 'Regularizado' : 'Pendiente';
        const estadoColor = getCreditoCreditoStatus(item) ? '#10b981' : '#ef4444';
        return '\n            <tr style="background-color: ' + (index % 2 === 0 ? '#fff' : '#f9fafb') + ';">\n                <td style="padding: 8px; border-bottom: 1px solid #e5e7eb;">' + (index + 1) + '</td>\n                <td style="padding: 8px; border-bottom: 1px solid #e5e7eb;">' + formatDate(item.fecha_hora) + '</td>\n                <td style="padding: 8px; border-bottom: 1px solid #e5e7eb;">' + (item.cedula_socio || '-') + '</td>\n                <td style="padding: 8px; border-bottom: 1px solid #e5e7eb;">' + (item.nombre_socio || '-') + '</td>\n                <td style="padding: 8px; border-bottom: 1px solid #e5e7eb;">$' + formatAmount(item.monto_aprobado) + '</td>\n                <td style="padding: 8px; border-bottom: 1px solid #e5e7eb;">' + (item.credito || '-') + '</td>\n                <td style="padding: 8px; border-bottom: 1px solid #e5e7eb;">' + (item.asesor_credito || '-') + '</td>\n                <td style="padding: 8px; border-bottom: 1px solid #e5e7eb; color: ' + estadoColor + '; font-weight: bold;">' + estado + '</td>\n            </tr>\n        ';
    }).join('');

    const htmlContent = '\n        <!DOCTYPE html>\n        <html lang="es">\n        <head>\n            <meta charset="UTF-8">\n            <title>Reporte de Créditos - ' + fechaActual + '</title>\n            <style>\n                @import url(\'https://fonts.googleapis.com/css2?family=Inter:wght@300;400;500;600;700&display=swap\');\n                body { font-family: \'Inter\', sans-serif; margin: 0; padding: 40px; color: #1f2937; font-size: 12px; }\n                .header { display: flex; justify-content: space-between; align-items: center; margin-bottom: 30px; border-bottom: 2px solid ' + cPrimary + '; padding-bottom: 20px; }\n                .logo { height: 60px; }\n                .title-section { text-align: right; }\n                .title { font-size: 24px; font-weight: 700; color: ' + cPrimary + '; margin: 0; text-transform: uppercase; }\n                .subtitle { font-size: 14px; color: #6b7280; margin: 5px 0 0; }\n                .meta-info { display: flex; justify-content: space-between; background: ' + cLightBlue + '; padding: 15px; border-radius: 8px; margin-bottom: 30px; }\n                .meta-item { display: flex; flex-direction: column; }\n                .meta-label { font-size: 10px; text-transform: uppercase; color: #6b7280; font-weight: 600; margin-bottom: 4px; }\n                .meta-value { font-size: 14px; font-weight: 500; color: ' + cPrimary + '; }\n                table { width: 100%; border-collapse: collapse; margin-bottom: 20px; }\n                th { background: ' + cPrimary + '; color: white; padding: 10px 8px; text-align: left; font-size: 11px; font-weight: 600; text-transform: uppercase; }\n                td { font-size: 11px; }\n                .footer { margin-top: 50px; text-align: center; font-size: 10px; color: #9ca3af; border-top: 1px solid #e5e7eb; padding-top: 20px; }\n                @media print { body { padding: 20px; } @page { margin: 1cm; size: landscape; } .no-print { display: none; } }\n            </style>\n        </head>\n        <body>\n            <div class="header">\n                <img src="' + logoUrl + '" alt="Logo" class="logo">\n                <div class="title-section">\n                    <h1 class="title">Reporte General de Créditos</h1>\n                    <p class="subtitle">Sistema de Gestión Financiera</p>\n                </div>\n            </div>\n            <div class="meta-info">\n                <div class="meta-item"><span class="meta-label">Generado Por</span><span class="meta-value">' + generatedBy + '</span></div>\n                <div class="meta-item"><span class="meta-label">Fecha de Emisión</span><span class="meta-value">' + fechaActual + '</span></div>\n                <div class="meta-item"><span class="meta-label">Total Registros</span><span class="meta-value">' + filteredData.length + '</span></div>\n            </div>\n            <table>\n                <thead><tr><th style="width: 5%;">#</th><th style="width: 10%;">Fecha</th><th style="width: 10%;">Cédula</th><th style="width: 25%;">Socio</th><th style="width: 10%;">Monto</th><th style="width: 10%;">Crédito</th><th style="width: 20%;">Asesor</th><th style="width: 10%;">Estado</th></tr></thead>\n                <tbody>' + rows + '</tbody>\n            </table>\n            <div class="footer"><p>Este documento es un reporte generado automáticamente por el sistema. La información contenida es confidencial.</p><p>Tupak Rantina - ' + new Date().getFullYear() + '</p></div>\n            <script>window.onload = function() { window.print(); }<\/script>\n        </body>\n        </html>\n    ';

    const win = window.open('', '_blank');
    if (!win) return;
    win.document.write(htmlContent);
    win.document.close();
}

function numberToWords(number) {
    const unidades = ['', 'UN', 'DOS', 'TRES', 'CUATRO', 'CINCO', 'SEIS', 'SIETE', 'OCHO', 'NUEVE'];
    const decenas = ['', 'DIEZ', 'VEINTE', 'TREINTA', 'CUARENTA', 'CINCUENTA', 'SESENTA', 'SETENTA', 'OCHENTA', 'NOVENTA'];
    const diezVeinte = ['DIEZ', 'ONCE', 'DOCE', 'TRECE', 'CATORCE', 'QUINCE', 'DIECISEIS', 'DIECISIETE', 'DIECIOCHO', 'DIECINUEVE'];
    const centenas = ['', 'CIENTO', 'DOSCIENTOS', 'TRESCIENTOS', 'CUATROCIENTOS', 'QUINIENTOS', 'SEISCIENTOS', 'SETECIENTOS', 'OCHOCIENTOS', 'NOVECIENTOS'];

    function convertGroup(value) {
        let output = '';
        let remainder = value;

        if (remainder === 100) return 'CIEN';

        if (remainder >= 100) {
            output += centenas[Math.floor(remainder / 100)] + ' ';
            remainder %= 100;
        }

        if (remainder >= 10 && remainder <= 19) {
            output += diezVeinte[remainder - 10] + ' ';
            return output;
        }

        if (remainder >= 20) {
            output += decenas[Math.floor(remainder / 10)] + ' ';
            remainder %= 10;
            if (remainder > 0) output = output.trim() + ' Y ';
        }

        if (remainder > 0) {
            output += unidades[remainder] + ' ';
        }

        return output;
    }

    if (number === 0) return 'CERO';

    let str = '';
    let remainder = number;
    const millions = Math.floor(remainder / 1000000);
    remainder %= 1000000;
    const thousands = Math.floor(remainder / 1000);
    const units = Math.floor(remainder % 1000);

    if (millions > 0) {
        str += (millions === 1 ? 'UN MILLON' : convertGroup(millions).trim() + ' MILLONES') + ' ';
    }
    if (thousands > 0) {
        str += (thousands === 1 ? 'MIL' : convertGroup(thousands).trim() + ' MIL') + ' ';
    }
    if (units > 0) {
        str += convertGroup(units);
    }

    return str.trim();
}

function formatCurrency(amount) {
    const num = parseEuropeanNumber(amount);
    const formattedUSD = new Intl.NumberFormat('en-US', { style: 'currency', currency: 'USD' }).format(num);
    const integerPart = Math.floor(num);
    const decimalPart = Math.round((num - integerPart) * 100);
    const decimalStr = decimalPart.toString().padStart(2, '0');
    const words = numberToWords(integerPart);

    return formattedUSD + ' (' + words + ' DOLARES ' + decimalStr + '/100)';
}

function generateChecklist(id) {
    const item = creditosData.find(function (entry) {
        return String(entry.id) === String(id);
    });

    if (!item) return;

    const nombreSocio = item.nombre_socio || '';
    const asesor = item.asesor_credito || '';
    const montoRaw = item.monto_aprobado || '0';
    const montoFormatted = formatCurrency(montoRaw);
    const numCredito = item.credito || '';

    const cPrimary = '#001749';
    const cAccent = '#e48410';
    const cBlue = '#3787c6';
    const cLightBlue = '#015cd0';
    const logoUrl = 'https://lh3.googleusercontent.com/d/1idgiPohtekZVIYJ-pmza9PSQqEamUvfH=w2048?name=TUPAK%20RANTINA%20(2).png';

    const expedienteItems = [
        'Acta de aprobación y Correos de aprobación',
        'Solicitud de Crédito',
        'Formulario del deudor',
        'Contrato de adhesión',
        'Tabla de amortización',
        'Copia de pagaré a la orden',
        'Licitud de fondos',
        'Autorización de la transferencia',
        'Autorización de Buró de Crédito',
        'Consulta de Buró de Crédito',
        'Consulta de Función Judicial',
        'Consulta de SUPA',
        'Copia de la cédula y la papeleta de votación deudor y cónyuge',
        'Planilla de luz, agua, teléfono del último mes',
        'Certificado de trabajo o Rol de pagos <b>si lo posee</b>',
        'Certificados de consumo agrícola',
        'RUC, Facturas de compra',
        'Copia de la escritura',
        'Pago predial actual',
        'Copia de la matrícula vehicular <b>si lo posee</b>',
        'Croquis de domicilio o trabajo',
        'Otros:'
    ];

    const garantesItems = [
        'Solicitud de Crédito',
        'Formulario del Garante',
        'Autorización de Buró de Crédito',
        'Consulta de Buró de Crédito',
        'Consulta de Función Judicial',
        'Consulta de SUPA',
        'Copia de la cédula y la papeleta de votación garante y cónyuge',
        'Planilla de luz, agua, teléfono del último mes',
        'Certificado de trabajo o Rol de pagos <b>si lo posee</b>',
        'Certificados de consumo agrícola',
        'RUC o Facturas de compra',
        'Copia de la escritura',
        'Pago predial actual año',
        'Copia de la matrícula vehicular <b>si lo posee</b>',
        'Croquis de domicilio o trabajo',
        'Otros:'
    ];

    const createRows = function (items) {
        return items.map(function (text) {
            return '\n            <tr>\n                <td style="padding: 2px 4px; border: 1px solid #ccc;">' + text + '</td>\n                <td style="padding: 0; border: 1px solid #ccc; text-align: center; width: 25px; font-size: 9px;"></td>\n                <td style="padding: 0; border: 1px solid #ccc; text-align: center; width: 25px; font-size: 9px;"></td>\n                <td style="padding: 0; border: 1px solid #ccc; text-align: center; width: 25px; font-size: 9px;"></td>\n                <td style="padding: 0; border: 1px solid #ccc; text-align: center; width: 25px; font-size: 9px;"></td>\n                <td style="padding: 2px 4px; border: 1px solid #ccc; width: 120px;"></td>\n            </tr>\n        ';
        }).join('');
    };

    const htmlContent = '\n        <!DOCTYPE html>\n        <html lang="es">\n        <head>\n            <meta charset="UTF-8">\n            <title>Checklist_credito_' + nombreSocio.replace(/\s+/g, '_') + '</title>\n            <style>\n                @import url(\'https://fonts.googleapis.com/css2?family=Roboto:wght@300;400;500;700&display=swap\');\n                body { font-family: \'Roboto\', sans-serif; margin: 0; padding: 15px; color: #333; font-size: 10px; }\n                .header { display: flex; justify-content: space-between; align-items: center; border-bottom: 2px solid ' + cAccent + '; padding-bottom: 10px; margin-bottom: 8px; }\n                .logo { max-height: 50px; }\n                .title-box { text-align: right; }\n                .title-box h1 { margin: 0; color: ' + cPrimary + '; font-size: 16px; text-transform: uppercase; }\n                .title-box p { margin: 1px 0 0; color: ' + cBlue + '; font-size: 11px; }\n                .meta-codes { font-size: 9px; color: #666; margin-top: 3px; }\n                .info-grid { display: grid; grid-template-columns: 1fr 1fr; gap: 8px; margin-bottom: 10px; background: #f9f9f9; padding: 8px; border-radius: 6px; border-left: 4px solid ' + cPrimary + '; }\n                .info-item { margin-bottom: 3px; }\n                .info-label { font-weight: bold; color: ' + cPrimary + '; display: block; font-size: 9px; text-transform: uppercase; }\n                .info-value { font-size: 11px; color: #000; border-bottom: 1px solid #ddd; padding-bottom: 1px; display: block; width: 100%; min-height: 15px; }\n                .section-title { background: ' + cPrimary + '; color: white; padding: 3px 8px; font-weight: bold; margin-top: 10px; margin-bottom: 3px; font-size: 10px; border-radius: 3px; }\n                table { width: 100%; border-collapse: collapse; margin-bottom: 10px; }\n                th { background: ' + cLightBlue + '; color: white; padding: 2px; text-align: center; font-size: 9px; border: 1px solid ' + cPrimary + '; }\n                td { font-size: 9px; }\n                tr:nth-child(even) { background-color: #f2f2f2; }\n                .footer { margin-top: 20px; display: flex; justify-content: space-between; page-break-inside: avoid; }\n                .signature-box { width: 45%; border: 1px solid #333; display: flex; flex-direction: column; }\n                .signature-label { background: #e0e0e0; color: #000; font-weight: bold; font-size: 9px; text-align: center; padding: 2px; border-bottom: 1px solid #333; }\n                .signature-content { height: 60px; }\n                .signature-footer { border-top: 1px solid #333; padding: 5px; font-size: 9px; }\n                @media print {\n                    body { padding: 0; }\n                    .no-print { display: none; }\n                    @page { margin: 0.5cm; size: A4; }\n                    tr:nth-child(even) { -webkit-print-color-adjust: exact; print-color-adjust: exact; background-color: #f2f2f2; }\n                    .signature-label { -webkit-print-color-adjust: exact; print-color-adjust: exact; background-color: #e0e0e0; }\n                }\n            </style>\n        </head>\n        <body>\n            <div class="header">\n                <img src="' + logoUrl + '" alt="Tupak Rantina" class="logo">\n                <div class="title-box">\n                    <h1>Check List Expediente del Socio</h1>\n                    <p>Gestión de Créditos</p>\n                    <div class="meta-codes">\n                        <div>Código: CATR-CRE-2025</div>\n                        <div>Fecha: 27/11/2025 | Rev: 01</div>\n                    </div>\n                </div>\n            </div>\n            <div class="info-grid">\n                <div class="info-item" style="grid-column: span 2;">\n                    <span class="info-label">Socio</span>\n                    <span class="info-value">' + nombreSocio + '</span>\n                </div>\n                <div class="info-item">\n                    <span class="info-label">Asesor de Crédito</span>\n                    <span class="info-value">' + asesor + '</span>\n                </div>\n                <div class="info-item">\n                    <span class="info-label">Monto Aprobado</span>\n                    <span class="info-value">' + montoFormatted + '</span>\n                </div>\n                <div class="info-item">\n                    <span class="info-label">Nº Operación</span>\n                    <span class="info-value">' + numCredito + '</span>\n                </div>\n                <div class="info-item">\n                    <span class="info-label">Número de Crédito</span>\n                    <span class="info-value">&nbsp;</span>\n                </div>\n            </div>\n            <div class="section-title">EXPEDIENTE DEL CRÉDITO</div>\n            <table>\n                <thead>\n                    <tr>\n                        <th rowspan="2" style="width: 40%; text-align: left; padding-left: 8px;">DOCUMENTACIÓN</th>\n                        <th colspan="2" style="width: 15%;">CONSTA</th>\n                        <th colspan="2" style="width: 15%;">VERIFICA</th>\n                        <th rowspan="2" style="width: 30%;">OBSERVACIONES</th>\n                    </tr>\n                    <tr>\n                        <th style="width: 7.5%;">SI</th>\n                        <th style="width: 7.5%;">NO</th>\n                        <th style="width: 7.5%;">SI</th>\n                        <th style="width: 7.5%;">NO</th>\n                    </tr>\n                </thead>\n                <tbody>' + createRows(expedienteItems) + '</tbody>\n            </table>\n            <div class="section-title">DOCUMENTACIÓN GARANTES</div>\n            <table>\n                <thead>\n                    <tr>\n                        <th rowspan="2" style="width: 40%; text-align: left; padding-left: 8px;">DOCUMENTACIÓN</th>\n                        <th colspan="2" style="width: 15%;">CONSTA</th>\n                        <th colspan="2" style="width: 15%;">VERIFICA</th>\n                        <th rowspan="2" style="width: 30%;">OBSERVACIONES</th>\n                    </tr>\n                    <tr>\n                        <th style="width: 7.5%;">SI</th>\n                        <th style="width: 7.5%;">NO</th>\n                        <th style="width: 7.5%;">SI</th>\n                        <th style="width: 7.5%;">NO</th>\n                    </tr>\n                </thead>\n                <tbody>' + createRows(garantesItems) + '</tbody>\n            </table>\n            <div class="footer">\n                <div class="signature-box">\n                    <div class="signature-label">Entrega</div>\n                    <div class="signature-content"></div>\n                    <div class="signature-footer">\n                        Nombre:<br>\n                        Fecha:\n                    </div>\n                </div>\n                <div class="signature-box">\n                    <div class="signature-label">Verificado por Administrador de la Caja</div>\n                    <div class="signature-content"></div>\n                    <div class="signature-footer">\n                        Nombre:<br>\n                        Fecha:\n                    </div>\n                </div>\n            </div>\n            <script>window.onload = function() { window.print(); }<\/script>\n        </body>\n        </html>\n    ';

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
        if (pendingConfirmAction) {
            pendingConfirmAction();
        }
    });
    document.getElementById('confirm-modal').addEventListener('click', function (event) {
        if (event.target.id === 'confirm-modal') {
            closeConfirmModal();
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