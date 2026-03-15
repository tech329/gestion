const CUENTAS_WEBHOOK = 'https://lpn8nwebhook.luispintasolutions.com/webhook/cuentas_query';
const CEDULA_LOOKUP_WEBHOOK = 'https://lpn8nwebhook.luispintasolutions.com/webhook/c460611e-8d0c-4a7b-bfcc-50b1e5858048';
const ACTUALIZAR_CUENTA_WEBHOOK = 'https://lpn8nwebhook.luispintasolutions.com/webhook/regularizar_cuenta_observaciones';
const REGISTRAR_CUENTA_WEBHOOK = 'https://lpn8nwebhook.luispintasolutions.com/webhook/registrar_cuenta';
const loaderStartTime = Date.now();
const MIN_LOADER_TIME = 1200;

let cuentasData = [];
let filteredData = [];
let currentSort = { field: 'created_at', order: 'desc' };
let currentFilters = { search: '', status: 'all', asesor: 'all', month: 'all' };
let cedulaLookupRequestId = 0;
let cedulaLookupInFlight = false;
let lastLookupCedula = '';
let pendingConfirmAction = null;
let operationPending = false;
const CREATE_LOOKUP_FIELD_IDS = [
    'create-apellido-1',
    'create-apellido-2',
    'create-nombre-1',
    'create-nombre-2'
];

function isAdminReadOnly() {
    return TupakAuth.checkAccess(['admin']);
}

function applyAdminReadOnlyMode() {
    if (!isAdminReadOnly()) {
        return;
    }

    const createButton = document.getElementById('create-button');
    if (createButton) {
        createButton.classList.add('hidden');
    }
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

function normalizeSpaces(value) {
    return String(value || '').replace(/\s+/g, ' ').trim();
}

function formatNameValue(value) {
    return normalizeSpaces(value)
        .split(' ')
        .filter(Boolean)
        .map(function (word) {
            return word.charAt(0).toUpperCase() + word.slice(1).toLowerCase();
        })
        .join(' ');
}

function getSurnameWordCount(parts, minAfterConsume) {
    if (!Array.isArray(parts) || parts.length <= minAfterConsume) {
        return 0;
    }

    const first = String(parts[0] || '');
    const second = String(parts[1] || '');
    const available = parts.length - minAfterConsume;

    if (available >= 3 && first.length <= 2 && second.length <= 2) {
        return 3;
    }

    if (available >= 2 && first.length <= 2) {
        return 2;
    }

    return 1;
}

function splitFullName(fullName) {
    const parts = normalizeSpaces(fullName)
        .split(' ')
        .filter(Boolean);

    if (!parts.length) {
        return {
            apellido_1: '',
            apellido_2: '',
            nombre_1: '',
            nombre_2: ''
        };
    }

    const working = parts.slice();
    const firstSurnameCount = getSurnameWordCount(working, 2);
    const apellido1 = firstSurnameCount ? working.splice(0, firstSurnameCount).join(' ') : '';
    const secondSurnameCount = getSurnameWordCount(working, 1);
    const apellido2 = secondSurnameCount ? working.splice(0, secondSurnameCount).join(' ') : '';
    const nombre1 = working.shift() || '';
    const nombre2 = working.join(' ');

    return {
        apellido_1: formatNameValue(apellido1),
        apellido_2: formatNameValue(apellido2),
        nombre_1: formatNameValue(nombre1),
        nombre_2: formatNameValue(nombre2)
    };
}

function getFullName(item) {
    return [item.apellido_1, item.apellido_2, item.nombre_1, item.nombre_2]
        .filter(Boolean)
        .join(' ')
        .trim() || '-';
}

function getShortName(item) {
    const apellidos = [item.apellido_1, item.apellido_2].filter(Boolean).join(' ').trim();
    const nombres = [item.nombre_1, item.nombre_2].filter(Boolean).join(' ').trim();
    return {
        apellidos: apellidos || '-',
        nombres: nombres || '-'
    };
}

function getRegularizadoStatus(item) {
    return Boolean(item && item.regularizado);
}

function getObservationValue(item) {
    return normalizeSpaces(item && item.observaciones ? item.observaciones : '');
}

function createCuentaUpdatePayload(item, overrides) {
    const session = TupakAuth.getSession();
    const nextRegularizado = Object.prototype.hasOwnProperty.call(overrides || {}, 'regularizado')
        ? Boolean(overrides.regularizado)
        : getRegularizadoStatus(item);
    const nextObservaciones = Object.prototype.hasOwnProperty.call(overrides || {}, 'observaciones')
        ? normalizeSpaces(overrides.observaciones)
        : getObservationValue(item);

    return {
        id: item && item.id ? item.id : '',
        id_cuenta: item && item.id ? item.id : '',
        cuenta: item && item.cuenta ? item.cuenta : '',
        cedula_socio: item && item.cedula ? item.cedula : '',
        cedula_cuenta: item && item.cedula ? item.cedula : '',
        apellido_1: item && item.apellido_1 ? item.apellido_1 : '',
        apellido_2: item && item.apellido_2 ? item.apellido_2 : '',
        nombre_1: item && item.nombre_1 ? item.nombre_1 : '',
        nombre_2: item && item.nombre_2 ? item.nombre_2 : '',
        nombre_socio: getFullName(item),
        asesor_cuenta: item && item.asesor ? item.asesor : '',
        correo_cuenta: item && (item.correo || item.email) ? (item.correo || item.email) : '',
        celular: item && item.celular ? item.celular : '',
        agencia: item && item.agencia ? item.agencia : '',
        created_at: item && item.created_at ? item.created_at : '',
        regularizado: nextRegularizado,
        observaciones: nextObservaciones,
        token: session && session.token ? session.token : '',
        cedula: session && session.cedula ? session.cedula : '',
        nombre: session && session.name ? session.name : '',
        rol: session && session.rol ? session.rol : '',
        asesor: session && session.name ? session.name : '',
        usuario: session && session.email ? session.email : '',
        correo: session && session.email ? session.email : '',
        accion: overrides && overrides.accion ? overrides.accion : 'ACTUALIZAR_CUENTA',
        timestamp: new Date().toISOString()
    };
}

async function sendCuentaUpdate(item, overrides) {
    const session = TupakAuth.getSession();
    const payload = createCuentaUpdatePayload(item, overrides);
    const response = await fetch(ACTUALIZAR_CUENTA_WEBHOOK, {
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

    return payload;
}

function showToast(message, type) {
    let container = document.getElementById('cuentas-toast-container');

    if (!container) {
        container = document.createElement('div');
        container.id = 'cuentas-toast-container';
        container.className = 'cuentas-toast-container';
        document.body.appendChild(container);
    }

    const toast = document.createElement('div');
    toast.className = 'cuentas-toast ' + (type || 'info');
    toast.textContent = message;
    container.appendChild(toast);

    window.setTimeout(function () {
        toast.classList.add('fade-out');
        window.setTimeout(function () {
            toast.remove();
        }, 250);
    }, 3200);
}

function setLookupStatus(message, type) {
    const status = document.getElementById('cedula-lookup-status');
    if (!status) return;

    status.textContent = message;
    status.className = type ? type : '';
}

function fillCreateFormNames(parts) {
    document.getElementById('create-apellido-1').value = parts.apellido_1 || '';
    document.getElementById('create-apellido-2').value = parts.apellido_2 || '';
    document.getElementById('create-nombre-1').value = parts.nombre_1 || '';
    document.getElementById('create-nombre-2').value = parts.nombre_2 || '';
}

function setCreateLookupFieldsLoading(active) {
    CREATE_LOOKUP_FIELD_IDS.forEach(function (fieldId) {
        const input = document.getElementById(fieldId);
        if (!input) return;

        const field = input.closest('.create-field');
        if (!field) return;

        field.classList.toggle('is-loading', active);
    });
}

function focusCreateManualFallback() {
    const firstSurnameField = document.getElementById('create-apellido-1');
    if (!firstSurnameField) return;

    firstSurnameField.readOnly = false;
    window.setTimeout(function () {
        firstSurnameField.focus();
        firstSurnameField.select();
    }, 40);
}

function resetCreateForm() {
    document.getElementById('create-account-form').reset();
    document.getElementById('create-emisioncuenta').value = new Date().toISOString().slice(0, 10);
    cedulaLookupInFlight = false;
    lastLookupCedula = '';
    setCreateLookupFieldsLoading(false);
    document.querySelectorAll('[data-unlock-on-focus="true"]').forEach(function (field) {
        field.readOnly = true;
    });
    setLookupStatus('Ingrese la cédula para consultar los datos.', '');
}

function unlockFieldOnFocus(event) {
    const field = event.target;
    if (!field || field.dataset.unlockOnFocus !== 'true') {
        return;
    }

    field.readOnly = false;
}

function openCreateModal() {
    if (isAdminReadOnly()) {
        showToast('El perfil admin solo puede consultar y generar reportes.', 'info');
        return;
    }

    if (!document.getElementById('create-emisioncuenta').value) {
        document.getElementById('create-emisioncuenta').value = new Date().toISOString().slice(0, 10);
    }
    document.getElementById('create-modal').classList.remove('hidden');
    window.setTimeout(function () {
        document.getElementById('create-cedula').focus();
    }, 40);
}

function closeCreateModal() {
    if (operationPending) return;
    document.getElementById('create-modal').classList.add('hidden');
    resetCreateForm();
}

function openObservationModal(id) {
    if (isAdminReadOnly()) {
        showToast('El perfil admin solo puede consultar y generar reportes.', 'info');
        return;
    }

    const item = cuentasData.find(function (entry) {
        return String(entry.id) === String(id);
    });

    if (!item) return;

    document.getElementById('observation-id').value = String(item.id || '');
    document.getElementById('observation-text').value = getObservationValue(item);
    document.getElementById('observation-modal').classList.remove('hidden');

    window.setTimeout(function () {
        document.getElementById('observation-text').focus();
    }, 40);
}

function closeObservationModal() {
    if (operationPending) return;
    document.getElementById('observation-modal').classList.add('hidden');
    document.getElementById('observation-form').reset();
}

function openConfirmModal(message, onAccept) {
    pendingConfirmAction = onAccept;
    document.getElementById('confirm-message').textContent = message;
    document.getElementById('confirm-modal').classList.remove('hidden');
}

function closeConfirmModal() {
    if (operationPending) return;
    pendingConfirmAction = null;
    document.getElementById('confirm-modal').classList.add('hidden');
}

function setButtonBusy(buttonId, active, busyLabel) {
    const button = document.getElementById(buttonId);
    if (!button) return;

    if (!button.dataset.defaultLabel) {
        const label = button.querySelector('span');
        button.dataset.defaultLabel = label ? label.textContent : '';
    }

    button.disabled = active;
    button.classList.toggle('is-busy', active);

    const label = button.querySelector('span');
    if (label) {
        label.textContent = active ? busyLabel : button.dataset.defaultLabel;
    }
}

function setOperationPending(active, title, message) {
    operationPending = active;

    const modal = document.getElementById('operation-feedback-modal');
    const titleElement = document.getElementById('operation-feedback-title');
    const messageElement = document.getElementById('operation-feedback-message');

    titleElement.textContent = title || 'Procesando solicitud';
    messageElement.textContent = message || 'Espera un momento mientras confirmamos la operación.';
    modal.classList.toggle('hidden', !active);

    setButtonBusy('save-observation-button', active, 'Guardando...');
    setButtonBusy('cancel-observation-button', active, 'Cancelar');
    setButtonBusy('close-observation-button', active, '');
    setButtonBusy('accept-confirm-button', active, 'Confirmando...');
    setButtonBusy('cancel-confirm-button', active, 'Cancelar');
    setButtonBusy('close-confirm-button', active, '');
    setButtonBusy('submit-create-button', active, 'Registrando...');
    setButtonBusy('cancel-create-button', active, 'Cancelar');
    setButtonBusy('close-create-button', active, '');
}

function isValidEmail(value) {
    return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(String(value || '').trim());
}

function validateCreatePayload(payload) {
    if (!/^\d{10}$/.test(payload.cedula)) {
        return 'La cédula debe tener 10 dígitos.';
    }

    if (!payload.apellido_1) {
        return 'El primer apellido es obligatorio.';
    }

    if (!payload.nombre_1) {
        return 'El primer nombre es obligatorio.';
    }

    if (!payload.correo || !isValidEmail(payload.correo)) {
        return 'Ingrese un correo válido.';
    }

    if (!/^\d{10}$/.test(payload.celular)) {
        return 'El celular debe tener 10 dígitos.';
    }

    if (!payload.cuenta) {
        return 'El número de cuenta es obligatorio.';
    }

    if (!payload.emisioncuenta) {
        return 'La fecha de emisión es obligatoria.';
    }

    return '';
}

async function lookupCedulaData(options) {
    const settings = options || {};
    const cedulaInput = document.getElementById('create-cedula');
    const lookupButton = document.getElementById('lookup-cedula-button');
    const cedula = String(cedulaInput.value || '').replace(/\D/g, '');
    cedulaInput.value = cedula;

    if (!/^\d{10}$/.test(cedula)) {
        setLookupStatus('La cédula debe tener 10 dígitos para consultar.', 'error');
        showToast('La cédula debe tener 10 dígitos.', 'error');
        return;
    }

    if (document.activeElement === cedulaInput) {
        cedulaInput.blur();
    }

    if (cedulaLookupInFlight) {
        return;
    }

    if (!settings.force && lastLookupCedula === cedula) {
        return;
    }

    const requestId = ++cedulaLookupRequestId;
    cedulaLookupInFlight = true;
    lookupButton.disabled = true;
    setCreateLookupFieldsLoading(true);
    setLookupStatus('Consultando nombre desde la cédula...', '');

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
        if (requestId !== cedulaLookupRequestId) {
            return;
        }

        const result = Array.isArray(rawData) ? (rawData[0] || {}) : (rawData || {});

        if (result.encontrado && result.nombre) {
            const parts = splitFullName(result.nombre);
            fillCreateFormNames(parts);
            lastLookupCedula = cedula;
            setCreateLookupFieldsLoading(false);
            setLookupStatus('Datos cargados desde la cédula. Revise y ajuste si hace falta.', 'success');
            showToast('Nombre encontrado automáticamente.', 'success');
            return;
        }

        lastLookupCedula = cedula;
        setCreateLookupFieldsLoading(false);
        setLookupStatus('La cédula no existe en la consulta. Rellene manualmente.', 'error');
        focusCreateManualFallback();
        showToast('La cédula no existe en la consulta. Rellene manualmente.', 'error');
    } catch (error) {
        console.error('Error consultando cédula:', error);
        setCreateLookupFieldsLoading(false);
        setLookupStatus('Rellene manualmente. La consulta ha fallado.', 'error');
        focusCreateManualFallback();
        showToast('La consulta de cédula ha fallado. Rellene manualmente.', 'error');
    } finally {
        cedulaLookupInFlight = false;
        lookupButton.disabled = false;
        setCreateLookupFieldsLoading(false);
    }
}

function buildCreatePayload(formData) {
    const session = TupakAuth.getSession();
    const payload = {
        asesor: session && session.name ? session.name : '',
        cuenta: normalizeSpaces(formData.get('cuenta')),
        cedula: normalizeSpaces(formData.get('cedula')).replace(/\D/g, ''),
        correo: normalizeSpaces(formData.get('correo')).toLowerCase(),
        nombre_1: formatNameValue(formData.get('nombre_1')),
        nombre_2: formatNameValue(formData.get('nombre_2')),
        apellido_1: formatNameValue(formData.get('apellido_1')),
        apellido_2: formatNameValue(formData.get('apellido_2')),
        emisioncuenta: normalizeSpaces(formData.get('emisioncuenta')),
        regularizado: false,
        observaciones: normalizeSpaces(formData.get('observaciones')),
        celular: normalizeSpaces(formData.get('celular')).replace(/\D/g, ''),
        token: session && session.token ? session.token : '',
        cedula_usuario: session && session.cedula ? session.cedula : '',
        nombre_usuario: session && session.name ? session.name : '',
        rol: session && session.rol ? session.rol : '',
        usuario: session && session.email ? session.email : '',
        correo_usuario: session && session.email ? session.email : '',
        accion: 'REGISTRAR_CUENTA',
        timestamp: new Date().toISOString()
    };

    const validationMessage = validateCreatePayload(payload);
    if (validationMessage) {
        throw new Error(validationMessage);
    }

    return payload;
}

async function handleCreateSubmit(event) {
    event.preventDefault();

    if (isAdminReadOnly()) {
        showToast('El perfil admin solo puede consultar y generar reportes.', 'info');
        return;
    }

    if (operationPending) {
        return;
    }

    const form = document.getElementById('create-account-form');
    let payload;

    try {
        payload = buildCreatePayload(new FormData(form));
    } catch (error) {
        showToast(error.message || 'Revise los datos obligatorios.', 'error');
        return;
    }

    try {
        setOperationPending(true, 'Registrando cuenta', 'Estamos enviando el nuevo registro y esperando confirmación del servicio.');

        const response = await fetch(REGISTRAR_CUENTA_WEBHOOK, {
            method: 'POST',
            headers: {
                'Content-Type': 'application/json',
                'Authorization': payload.token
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

        const createdItem = {
            id: serverRecord && serverRecord.id ? serverRecord.id : ('temp-' + Date.now()),
            asesor: serverRecord && serverRecord.asesor ? serverRecord.asesor : payload.asesor,
            cuenta: serverRecord && serverRecord.cuenta ? serverRecord.cuenta : payload.cuenta,
            cedula: serverRecord && serverRecord.cedula ? serverRecord.cedula : payload.cedula,
            correo: serverRecord && serverRecord.correo ? serverRecord.correo : payload.correo,
            nombre_1: serverRecord && serverRecord.nombre_1 ? serverRecord.nombre_1 : payload.nombre_1,
            nombre_2: serverRecord && serverRecord.nombre_2 ? serverRecord.nombre_2 : payload.nombre_2,
            apellido_1: serverRecord && serverRecord.apellido_1 ? serverRecord.apellido_1 : payload.apellido_1,
            apellido_2: serverRecord && serverRecord.apellido_2 ? serverRecord.apellido_2 : payload.apellido_2,
            emisioncuenta: serverRecord && serverRecord.emisioncuenta ? serverRecord.emisioncuenta : payload.emisioncuenta,
            regularizado: serverRecord && Object.prototype.hasOwnProperty.call(serverRecord, 'regularizado') ? Boolean(serverRecord.regularizado) : payload.regularizado,
            observaciones: serverRecord && Object.prototype.hasOwnProperty.call(serverRecord, 'observaciones') ? serverRecord.observaciones : payload.observaciones,
            celular: serverRecord && serverRecord.celular ? serverRecord.celular : payload.celular,
            created_at: serverRecord && serverRecord.created_at ? serverRecord.created_at : new Date().toISOString()
        };

        cuentasData.unshift(createdItem);
        populateAsesorFilter(cuentasData);
        applyFilters();
        setOperationPending(false);
        closeCreateModal();
        showToast('Cuenta registrada correctamente.', 'success');
        console.log('📤 JSON ENVIADO PARA NUEVA CUENTA:', payload);
    } catch (error) {
        console.error('Error al registrar cuenta:', error);
        showToast('No se pudo registrar la cuenta.', 'error');
    } finally {
        if (operationPending) {
            setOperationPending(false);
        }
    }
}

async function handleObservationSubmit(event) {
    event.preventDefault();

    if (isAdminReadOnly()) {
        showToast('El perfil admin solo puede consultar y generar reportes.', 'info');
        return;
    }

    if (operationPending) {
        return;
    }

    const id = document.getElementById('observation-id').value;
    const item = cuentasData.find(function (entry) {
        return String(entry.id) === String(id);
    });

    if (!item) {
        showToast('No se encontró el registro para actualizar.', 'error');
        return;
    }

    const observationText = normalizeSpaces(document.getElementById('observation-text').value);

    try {
        setOperationPending(true, 'Guardando observaciones', 'Estamos enviando la actualización y esperando confirmación del servicio.');
            const payload = await sendCuentaUpdate(item, { observaciones: observationText, regularizado: getRegularizadoStatus(item), accion: 'ACTUALIZAR_OBSERVACIONES_CUENTA' });

        item.observaciones = observationText;
        applyFilters();
            setOperationPending(false);
        closeObservationModal();
        showToast('Observaciones actualizadas correctamente.', 'success');
        console.log('📤 JSON ENVIADO PARA OBSERVACIONES:', payload);
    } catch (error) {
        console.error('Error al actualizar observaciones:', error);
        showToast('No se pudieron actualizar las observaciones.', 'error');
    } finally {
            if (operationPending) {
                setOperationPending(false);
            }
    }
}

function renderSession(session) {
    const name = session.name || 'Usuario';
    document.getElementById('user-avatar').textContent = name.charAt(0).toUpperCase();
    document.getElementById('user-name').textContent = name;
    document.getElementById('user-email').textContent = session.email || 'sin-correo';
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
    document.getElementById('stat-records').textContent = String(data.length);
    const pending = data.filter(function (item) {
        return !getRegularizadoStatus(item);
    }).length;
    document.getElementById('stat-pending').textContent = String(pending);
}

function populateAsesorFilter(data) {
    const select = document.getElementById('asesor-filter');
    const currentValue = select.value;
    const asesores = Array.from(new Set(data.map(function (item) {
        return String(item.asesor || '').trim();
    }).filter(Boolean))).sort(function (a, b) {
        return a.localeCompare(b, 'es', { sensitivity: 'base' });
    });

    select.innerHTML = '<option value="all">Oficial: todos</option>';

    asesores.forEach(function (asesor) {
        const option = document.createElement('option');
        option.value = asesor;
        option.textContent = asesor;
        select.appendChild(option);
    });

    if (currentValue && (currentValue === 'all' || asesores.includes(currentValue))) {
        select.value = currentValue;
    }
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

        const matchesAsesor = currentFilters.asesor === 'all'
            || String(item.asesor || '') === currentFilters.asesor;

        const matchesMonth = currentFilters.month === 'all' || (function () {
            const date = new Date(item.created_at);
            return !Number.isNaN(date.getTime()) && date.getMonth() === Number(currentFilters.month);
        }());

        return matchesSearch && matchesStatus && matchesAsesor && matchesMonth;
    });

    filteredData.sort(function (a, b) {
        let valueA = a[currentSort.field] || '';
        let valueB = b[currentSort.field] || '';

        if (currentSort.field === 'created_at') {
            valueA = new Date(valueA).getTime() || 0;
            valueB = new Date(valueB).getTime() || 0;
        } else if (currentSort.field === 'regularizado') {
            valueA = getRegularizadoStatus(a) ? 1 : 0;
            valueB = getRegularizadoStatus(b) ? 1 : 0;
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

function updateSortIcons() {
    document.querySelectorAll('[data-sort]').forEach(function (button) {
        const icon = button.querySelector('.sort-icon');
        icon.className = 'fas fa-sort sort-icon';
        if (button.getAttribute('data-sort') === currentSort.field) {
            icon.className = 'fas fa-sort-' + (currentSort.order === 'asc' ? 'up' : 'down') + ' sort-icon';
        }
    });
}

function renderTable(data) {
    const tbody = document.getElementById('cuentas-table-body');
    const emptyState = document.getElementById('empty-state');
    tbody.innerHTML = '';

    if (!data.length) {
        emptyState.classList.remove('hidden');
        return;
    }

    emptyState.classList.add('hidden');

    data.forEach(function (item) {
        const tr = document.createElement('tr');
        const socio = getShortName(item);
        const observacion = getObservationValue(item);
        const isRegularizado = getRegularizadoStatus(item);
        const regularizarTitle = isRegularizado ? 'Marcar como pendiente' : 'Marcar como regularizado';
        const regularizarIcon = isRegularizado ? 'fa-rotate-left' : 'fa-check';
        const observationCell = isAdminReadOnly()
            ? '<span class="observation-pill ' + (observacion ? '' : 'is-empty') + '">' + (observacion || 'Sin observaciones') + '</span>'
            : '<button type="button" class="observation-button" data-edit-id="' + item.id + '" title="Editar observaciones"><span class="observation-pill ' + (observacion ? '' : 'is-empty') + '">' + (observacion || 'Sin observaciones') + '</span></button>';
        const actions = [
            '<button type="button" class="detail-button" data-id="' + item.id + '" title="Ver detalle"><i class="fas fa-eye"></i></button>',
            '<button type="button" class="detail-button checklist-button" data-checklist-id="' + item.id + '" title="Imprimir checklist"><i class="fas fa-print"></i></button>'
        ];

        if (!isAdminReadOnly()) {
            actions.splice(1, 0, '<button type="button" class="detail-button" data-edit-id="' + item.id + '" title="Editar observaciones"><i class="fas fa-pen-to-square"></i></button>');
            actions.splice(2, 0, '<button type="button" class="detail-button status-toggle-button ' + (isRegularizado ? 'is-active' : 'is-inactive') + '" data-regularize-id="' + item.id + '" title="' + regularizarTitle + '"><i class="fas ' + regularizarIcon + '"></i></button>');
        }

        tr.innerHTML = [
            '<td>' + formatDate(item.created_at) + '</td>',
            '<td>' + (item.cedula || '-') + '</td>',
            '<td><div class="socio-block"><strong>' + socio.apellidos + '</strong><span>' + socio.nombres + '</span></div></td>',
            '<td>' + (item.cuenta || '-') + '</td>',
            '<td>' + (item.asesor || '-') + '</td>',
            '<td><span class="status-badge ' + (isRegularizado ? 'ok' : 'warn') + '">' + (isRegularizado ? 'Regularizado' : 'Pendiente') + '</span></td>',
            '<td>' + observationCell + '</td>',
            '<td><div class="table-actions">' + actions.join('') + '</div></td>'
        ].join('');

        tbody.appendChild(tr);
    });

    tbody.querySelectorAll('[data-id]').forEach(function (button) {
        button.addEventListener('click', function () {
            openDetail(button.getAttribute('data-id'));
        });
    });

    tbody.querySelectorAll('[data-checklist-id]').forEach(function (button) {
        button.addEventListener('click', function () {
            generateChecklist(button.getAttribute('data-checklist-id'));
        });
    });

    tbody.querySelectorAll('[data-edit-id]').forEach(function (button) {
        button.addEventListener('click', function () {
            openObservationModal(button.getAttribute('data-edit-id'));
        });
    });

    tbody.querySelectorAll('[data-regularize-id]').forEach(function (button) {
        button.addEventListener('click', function () {
            toggleRegularizado(button.getAttribute('data-regularize-id'));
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
        ['Socio', getFullName(item)],
        ['Cuenta', item.cuenta || '-'],
        ['Oficial de cuenta', item.asesor || '-'],
        ['Estado', getRegularizadoStatus(item) ? 'Regularizado' : 'Pendiente'],
        ['Observaciones', item.observaciones || 'Sin observaciones'],
        ['Celular', item.celular || '-'],
        ['Correo', item.correo || item.email || '-'],
        ['Agencia', 'Matriz']
    ].map(function (detail) {
        return '<div class="detail-item"><span>' + detail[0] + '</span><strong>' + detail[1] + '</strong></div>';
    }).join('');

    document.getElementById('detail-modal').classList.remove('hidden');
}

function closeDetail() {
    document.getElementById('detail-modal').classList.add('hidden');
}

function toggleRegularizado(id) {
    if (isAdminReadOnly()) {
        showToast('El perfil admin solo puede consultar y generar reportes.', 'info');
        return;
    }

    if (operationPending) {
        return;
    }

    const item = cuentasData.find(function (entry) {
        return String(entry.id) === String(id);
    });

    if (!item) return;

    const currentStatus = getRegularizadoStatus(item);
    const newStatus = !currentStatus;
    const question = '¿Confirmas marcar la cuenta de ' + getFullName(item) + ' como ' + (newStatus ? 'regularizada' : 'pendiente') + '?';

    openConfirmModal(question, async function () {
        if (operationPending) {
            return;
        }

        try {
            setOperationPending(true, newStatus ? 'Regularizando cuenta' : 'Actualizando estado', 'Esperamos la confirmación del servicio antes de reflejar el cambio.');
            const payload = await sendCuentaUpdate(item, {
                regularizado: newStatus,
                observaciones: getObservationValue(item),
                accion: newStatus ? 'REGULARIZAR_CUENTA' : 'DESREGULARIZAR_CUENTA'
            });

            item.regularizado = newStatus;
            applyFilters();
            showToast('Estado de la cuenta actualizado correctamente.', 'success');
            console.log('📤 JSON ENVIADO PARA REGULARIZAR CUENTA:', payload);
        } catch (error) {
            console.error('Error al actualizar regularización de cuenta:', error);
            showToast('No se pudo actualizar la regularización.', 'error');
        } finally {
            setOperationPending(false);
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
        const estado = getRegularizadoStatus(item) ? 'Regularizado' : 'Pendiente';
        const estadoColor = getRegularizadoStatus(item) ? '#10b981' : '#ef4444';
        return '\n            <tr style="background-color: ' + (index % 2 === 0 ? '#fff' : '#f9fafb') + ';">\n                <td style="padding: 8px; border-bottom: 1px solid #e5e7eb;">' + (index + 1) + '</td>\n                <td style="padding: 8px; border-bottom: 1px solid #e5e7eb;">' + formatDate(item.created_at) + '</td>\n                <td style="padding: 8px; border-bottom: 1px solid #e5e7eb;">' + (item.cedula || '-') + '</td>\n                <td style="padding: 8px; border-bottom: 1px solid #e5e7eb;">' + getFullName(item) + '</td>\n                <td style="padding: 8px; border-bottom: 1px solid #e5e7eb;">' + (item.cuenta || '-') + '</td>\n                <td style="padding: 8px; border-bottom: 1px solid #e5e7eb;">' + (item.asesor || '-') + '</td>\n                <td style="padding: 8px; border-bottom: 1px solid #e5e7eb; color: ' + estadoColor + '; font-weight: bold;">' + estado + '</td>\n            </tr>\n        ';
    }).join('');

    const htmlContent = '\n        <!DOCTYPE html>\n        <html lang="es">\n        <head>\n            <meta charset="UTF-8">\n            <title>Reporte de Cuentas - ' + fechaActual + '</title>\n            <style>\n                @import url(\'https://fonts.googleapis.com/css2?family=Inter:wght@300;400;500;600;700&display=swap\');\n                body { font-family: \'Inter\', sans-serif; margin: 0; padding: 40px; color: #1f2937; font-size: 12px; }\n                .header { display: flex; justify-content: space-between; align-items: center; margin-bottom: 30px; border-bottom: 2px solid ' + cPrimary + '; padding-bottom: 20px; }\n                .logo { height: 60px; }\n                .title-section { text-align: right; }\n                .title { font-size: 24px; font-weight: 700; color: ' + cPrimary + '; margin: 0; text-transform: uppercase; }\n                .subtitle { font-size: 14px; color: #6b7280; margin: 5px 0 0; }\n                .meta-info { display: flex; justify-content: space-between; background: ' + cLightBlue + '; padding: 15px; border-radius: 8px; margin-bottom: 30px; }\n                .meta-item { display: flex; flex-direction: column; }\n                .meta-label { font-size: 10px; text-transform: uppercase; color: #6b7280; font-weight: 600; margin-bottom: 4px; }\n                .meta-value { font-size: 14px; font-weight: 500; color: ' + cPrimary + '; }\n                table { width: 100%; border-collapse: collapse; margin-bottom: 20px; }\n                th { background: ' + cPrimary + '; color: white; padding: 10px 8px; text-align: left; font-size: 11px; font-weight: 600; text-transform: uppercase; }\n                td { font-size: 11px; }\n                .footer { margin-top: 50px; text-align: center; font-size: 10px; color: #9ca3af; border-top: 1px solid #e5e7eb; padding-top: 20px; }\n                @media print { body { padding: 20px; } @page { margin: 1cm; size: landscape; } }\n            </style>\n        </head>\n        <body>\n            <div class="header">\n                <img src="' + logoUrl + '" alt="Logo" class="logo">\n                <div class="title-section">\n                    <h1 class="title">Reporte General de Cuentas</h1>\n                    <p class="subtitle">Sistema de Gestión Financiera</p>\n                </div>\n            </div>\n            <div class="meta-info">\n                <div class="meta-item"><span class="meta-label">Generado Por</span><span class="meta-value">' + generatedBy + '</span></div>\n                <div class="meta-item"><span class="meta-label">Fecha de Emisión</span><span class="meta-value">' + fechaActual + '</span></div>\n                <div class="meta-item"><span class="meta-label">Total Registros</span><span class="meta-value">' + filteredData.length + '</span></div>\n            </div>\n            <table>\n                <thead><tr><th style="width: 5%;">#</th><th style="width: 12%;">Fecha</th><th style="width: 12%;">Cédula</th><th style="width: 26%;">Socio</th><th style="width: 15%;">Cuenta</th><th style="width: 18%;">Oficial</th><th style="width: 12%;">Estado</th></tr></thead>\n                <tbody>' + rows + '</tbody>\n            </table>\n            <div class="footer"><p>Este documento es un reporte generado automáticamente por el sistema. La información contenida es confidencial.</p><p>Tupak Rantina - ' + new Date().getFullYear() + '</p></div>\n            <script>window.onload = function() { window.print(); }<\/script>\n        </body>\n        </html>\n    ';

    const win = window.open('', '_blank');
    if (!win) return;
    win.document.write(htmlContent);
    win.document.close();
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

    const htmlContent = '\n        <!DOCTYPE html>\n        <html lang="es">\n        <head>\n            <meta charset="UTF-8">\n            <title>Checklist_cuenta_' + nombreCompleto.replace(/\s+/g, '_') + '</title>\n            <style>\n                @import url(\'https://fonts.googleapis.com/css2?family=Roboto:wght@300;400;500;700&display=swap\');\n                body { font-family: \'Roboto\', sans-serif; margin: 0; padding: 20px; color: #333; font-size: 11px; }\n                .header { display: flex; justify-content: space-between; align-items: center; border-bottom: 3px solid ' + cAccent + '; padding-bottom: 15px; margin-bottom: 10px; }\n                .logo { max-height: 60px; }\n                .title-box { text-align: right; }\n                .title-box h1 { margin: 0; color: ' + cPrimary + '; font-size: 18px; text-transform: uppercase; }\n                .title-box p { margin: 2px 0 0; color: ' + cBlue + '; font-size: 12px; }\n                .info-grid { display: grid; grid-template-columns: 1fr 1fr; gap: 10px; margin-bottom: 15px; background: #f9f9f9; padding: 10px; border-radius: 8px; border-left: 5px solid ' + cPrimary + '; }\n                .info-item { margin-bottom: 5px; }\n                .info-label { font-weight: bold; color: ' + cPrimary + '; display: block; font-size: 10px; text-transform: uppercase; }\n                .info-value { font-size: 13px; color: #000; border-bottom: 1px solid #ddd; padding-bottom: 2px; display: block; width: 100%; min-height: 18px; }\n                .checkbox-group { display: flex; gap: 15px; align-items: center; margin-top: 5px; }\n                .checkbox-item { display: flex; align-items: center; gap: 5px; font-size: 12px; }\n                .box { width: 12px; height: 12px; border: 1px solid #333; display: inline-block; }\n                .section-title { background: ' + cPrimary + '; color: white; padding: 5px 10px; font-weight: bold; margin-top: 15px; margin-bottom: 5px; font-size: 12px; border-radius: 4px; }\n                table { width: 100%; border-collapse: collapse; margin-bottom: 20px; }\n                th { background: ' + cLightBlue + '; color: white; padding: 4px; text-align: center; font-size: 10px; border: 1px solid ' + cPrimary + '; }\n                td { font-size: 11px; }\n                .footer { margin-top: 60px; display: flex; justify-content: space-between; page-break-inside: avoid; }\n                .signature-box { width: 45%; border: 1px solid #333; display: flex; flex-direction: column; }\n                .signature-label { background: ' + cBlue + '; color: white; font-weight: bold; font-size: 9px; text-align: center; padding: 2px; border-bottom: 1px solid #333; }\n                .signature-content { height: 60px; }\n                .signature-footer { border-top: 1px solid #333; padding: 5px; font-size: 9px; }\n                @media print { body { padding: 0; } @page { margin: 0.5cm; size: A4; } }\n            </style>\n        </head>\n        <body>\n            <div class="header">\n                <img src="' + logoUrl + '" alt="Tupak Rantina" class="logo">\n                <div class="title-box">\n                    <h1>Check List Expediente del Socio</h1>\n                    <p>Gestión de Cuentas</p>\n                    <p><strong>Código:</strong> CATR-CA-2025</p>\n                </div>\n            </div>\n            <div class="info-grid">\n                <div class="info-item" style="grid-column: span 2;">\n                    <span class="info-label">Socio</span>\n                    <span class="info-value">' + nombreCompleto + '</span>\n                </div>\n                <div class="info-item">\n                    <span class="info-label">Proviene de Crédito</span>\n                    <div class="checkbox-group"><div class="checkbox-item">SI <span class="box"></span></div><div class="checkbox-item">NO <span class="box"></span></div></div>\n                </div>\n                <div class="info-item">\n                    <span class="info-label">Oficial de Cuentas</span>\n                    <span class="info-value">' + (item.asesor || '') + '</span>\n                </div>\n                <div class="info-item">\n                    <span class="info-label">Tipo Persona</span>\n                    <div class="checkbox-group"><div class="checkbox-item">P. Natural <span class="box"></span></div><div class="checkbox-item">Menor <span class="box"></span></div></div>\n                </div>\n                <div class="info-item">\n                    <span class="info-label">Tipo Cuenta</span>\n                    <div class="checkbox-group"><div class="checkbox-item">Ahorro <span class="box"></span></div><div class="checkbox-item">C.A <span class="box"></span></div><div class="checkbox-item">Programado <span class="box"></span></div></div>\n                </div>\n                <div class="info-item">\n                    <span class="info-label">Fecha de Elaboración</span>\n                    <span class="info-value">' + fechaActual + '</span>\n                </div>\n                <div class="info-item">\n                    <span class="info-label">Nº OP (Cuenta)</span>\n                    <span class="info-value">' + (item.cuenta || '') + '</span>\n                </div>\n            </div>\n            <div class="section-title">DOCUMENTACIÓN REQUERIDA</div>\n            <table>\n                <thead>\n                    <tr><th rowspan="2" style="width: 40%; text-align: left; padding-left: 8px;">DOCUMENTACIÓN</th><th colspan="2" style="width: 15%;">CONSTA</th><th colspan="2" style="width: 15%;">VERIFICA</th><th rowspan="2" style="width: 30%;">OBSERVACIONES</th></tr>\n                    <tr><th style="width: 7.5%;">SI</th><th style="width: 7.5%;">NO</th><th style="width: 7.5%;">SI</th><th style="width: 7.5%;">NO</th></tr>\n                </thead>\n                <tbody>' + checklistRows + '</tbody>\n            </table>\n            <div class="footer">\n                <div class="signature-box"><div class="signature-label">Oficial de Cuentas</div><div class="signature-content"></div><div class="signature-footer">Nombre: ' + (item.asesor || '') + '<br>Fecha:</div></div>\n                <div class="signature-box"><div class="signature-label">Aprobado por Administrador de la Caja</div><div class="signature-content"></div><div class="signature-footer">Nombre:<br>Fecha:</div></div>\n            </div>\n            <script>window.onload = function() { window.print(); }<\/script>\n        </body>\n        </html>\n    ';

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

    document.getElementById('asesor-filter').addEventListener('change', function (event) {
        currentFilters.asesor = event.target.value;
        applyFilters();
    });

    document.getElementById('month-filter').addEventListener('change', function (event) {
        currentFilters.month = event.target.value;
        applyFilters();
    });

    document.getElementById('refresh-button').addEventListener('click', initModule);
    document.getElementById('report-button').addEventListener('click', generateReport);
    document.getElementById('create-button').addEventListener('click', openCreateModal);
    document.getElementById('close-detail-button').addEventListener('click', closeDetail);
    document.getElementById('close-detail-footer-button').addEventListener('click', closeDetail);
    document.getElementById('detail-modal').addEventListener('click', function (event) {
        if (event.target.id === 'detail-modal') {
            closeDetail();
        }
    });
    document.getElementById('close-create-button').addEventListener('click', closeCreateModal);
    document.getElementById('cancel-create-button').addEventListener('click', closeCreateModal);
    document.getElementById('create-modal').addEventListener('click', function (event) {
        if (event.target.id === 'create-modal') {
            closeCreateModal();
        }
    });
    document.getElementById('lookup-cedula-button').addEventListener('click', function () {
        lookupCedulaData({ force: true });
    });
    document.getElementById('create-account-form').addEventListener('submit', handleCreateSubmit);
    document.getElementById('observation-form').addEventListener('submit', handleObservationSubmit);
    document.querySelectorAll('[data-unlock-on-focus="true"]').forEach(function (field) {
        field.addEventListener('focus', unlockFieldOnFocus);
        field.addEventListener('pointerdown', function () {
            field.readOnly = false;
        });
    });
    document.getElementById('create-cedula').addEventListener('input', function (event) {
        const normalizedValue = String(event.target.value || '').replace(/\D/g, '').slice(0, 10);
        event.target.value = normalizedValue;
        if (normalizedValue !== lastLookupCedula) {
            lastLookupCedula = '';
        }
    });
    document.getElementById('create-celular').addEventListener('input', function (event) {
        event.target.value = String(event.target.value || '').replace(/\D/g, '').slice(0, 10);
    });
    document.getElementById('create-cedula').addEventListener('blur', function () {
        if (String(this.value || '').length === 10) {
            lookupCedulaData();
        }
    });
    document.getElementById('create-cedula').addEventListener('keydown', function (event) {
        if (event.key === 'Enter') {
            event.preventDefault();
            lookupCedulaData();
        }
    });
    document.getElementById('close-observation-button').addEventListener('click', closeObservationModal);
    document.getElementById('cancel-observation-button').addEventListener('click', closeObservationModal);
    document.getElementById('observation-modal').addEventListener('click', function (event) {
        if (event.target.id === 'observation-modal') {
            closeObservationModal();
        }
    });
    document.getElementById('close-confirm-button').addEventListener('click', closeConfirmModal);
    document.getElementById('cancel-confirm-button').addEventListener('click', closeConfirmModal);
    document.getElementById('accept-confirm-button').addEventListener('click', function () {
        if (operationPending) {
            return;
        }

        if (pendingConfirmAction) {
            pendingConfirmAction();
        }
    });
    document.getElementById('confirm-modal').addEventListener('click', function (event) {
        if (event.target.id === 'confirm-modal') {
            closeConfirmModal();
        }
    });

    document.querySelectorAll('[data-sort]').forEach(function (button) {
        button.addEventListener('click', function () {
            const field = button.getAttribute('data-sort');
            if (currentSort.field === field) {
                currentSort.order = currentSort.order === 'asc' ? 'desc' : 'asc';
            } else {
                currentSort.field = field;
                currentSort.order = 'asc';
            }
            applyFilters();
        });
    });
}

async function initModule() {
    if (!TupakAuth.checkAccess(['cuentas', 'admin'])) {
        window.location.href = 'index.html';
        return;
    }

    applyAdminReadOnlyMode();
    const data = await fetchCuentas();
    cuentasData = data;
    populateAsesorFilter(cuentasData);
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
            console.error('Error al cargar cuentas:', error);
            hideLoadingScreen();
            document.getElementById('empty-state').classList.remove('hidden');
            document.getElementById('empty-state').querySelector('p').textContent = 'No fue posible obtener la información. Intenta nuevamente.';
        });
    });
});