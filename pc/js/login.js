function showError(message) {
    const errorBox = document.getElementById('error-box');
    errorBox.textContent = message;
    errorBox.classList.remove('hidden');
}

function clearError() {
    document.getElementById('error-box').classList.add('hidden');
}

function setButtonLoading(buttonId, loading) {
    const button = document.getElementById(buttonId);
    const icon = button.querySelector('[data-icon]');
    const loader = button.querySelector('[data-loader]');

    button.disabled = loading;
    icon.classList.toggle('hidden', loading);
    loader.classList.toggle('hidden', !loading);
}

function showSessionLoader(message) {
    document.getElementById('session-loader-text').textContent = message;
    document.getElementById('session-loader').classList.remove('hidden');
}

function hideSessionLoader() {
    document.getElementById('session-loader').classList.add('hidden');
}

function openTerms() {
    document.getElementById('terms-modal').classList.remove('hidden');
}

function closeTerms() {
    document.getElementById('terms-modal').classList.add('hidden');
}

function switchToOtpStep(name, phoneLastDigits) {
    document.getElementById('step-title').textContent = 'Verifica tu acceso';
    document.getElementById('step-copy').textContent = 'Ingresa el codigo enviado a tu WhatsApp registrado.';
    document.getElementById('last-digits').textContent = phoneLastDigits || '0000';
    document.getElementById('login-step').classList.add('hidden');
    document.getElementById('otp-step').classList.remove('hidden');
    document.getElementById('otp-input').focus();
    if (name) {
        document.getElementById('step-title').textContent = 'Hola, ' + name;
    }
}

document.addEventListener('DOMContentLoaded', function () {
    if (window.TupakViewport && typeof window.TupakViewport.update === 'function') {
        window.TupakViewport.update();
    }

    const termsCheckbox = document.getElementById('terms-checkbox');
    const acceptTermsButton = document.getElementById('accept-terms-button');
    let pendingOtpStep = null;

    if (TupakAuth.checkAuth()) {
        showSessionLoader('Restaurando sesión...');
        TupakAuth.checkTokenValidity({ redirectOnFailure: false }).then(function (isValid) {
            if (isValid) {
                window.location.href = 'index.html';
                return;
            }

            hideSessionLoader();
        });
    }

    document.getElementById('open-terms').addEventListener('click', openTerms);
    termsCheckbox.addEventListener('change', function () {
        acceptTermsButton.disabled = !termsCheckbox.checked;
    });

    acceptTermsButton.addEventListener('click', function () {
        closeTerms();
        if (pendingOtpStep) {
            switchToOtpStep(pendingOtpStep.name, pendingOtpStep.phoneLastDigits);
            pendingOtpStep = null;
        }
    });

    document.getElementById('cedula-form').addEventListener('submit', function (event) {
        event.preventDefault();
        clearError();
        const cedula = document.getElementById('cedula-input').value.trim();

        if (cedula.length < 10) {
            showError('La cédula debe tener 10 digitos.');
            return;
        }

        setButtonLoading('cedula-button', true);
        TupakAuth.loginWithCedula(cedula).then(function (result) {
            if (!result.success) {
                showError(result.error || 'No se pudo validar el acceso.');
                return;
            }

            pendingOtpStep = {
                name: result.nombre,
                phoneLastDigits: result.numero
            };
            termsCheckbox.checked = false;
            acceptTermsButton.disabled = true;
            openTerms();
        }).catch(function () {
            showError('Error de conexión al validar el acceso.');
        }).finally(function () {
            setButtonLoading('cedula-button', false);
        });
    });

    document.getElementById('otp-input').addEventListener('input', function (event) {
        event.target.value = event.target.value.toUpperCase();
    });

    document.getElementById('otp-form').addEventListener('submit', function (event) {
        event.preventDefault();
        clearError();

        const cedula = document.getElementById('cedula-input').value.trim();
        const otp = document.getElementById('otp-input').value.trim().toUpperCase();

        if (otp.length < 6) {
            showError('Ingresa el codigo completo de verificación.');
            return;
        }

        setButtonLoading('otp-button', true);
        TupakAuth.verifyOTP(cedula, otp).then(function (result) {
            if (!result.success) {
                showError(result.error || 'No se pudo verificar el codigo.');
                return;
            }

            const loginPayload = {
                mode: 'live',
                module: 'auth',
                action: 'login-success',
                resource: 'session',
                payload: {
                    section: 'pc',
                    cedula: cedula
                },
                timestamp: new Date().toISOString()
            };

            console.log(loginPayload);
            showSessionLoader('Acceso confirmado. Preparando panel...');
            TupakAuth.logUserAction('login-success', loginPayload).finally(function () {
                window.setTimeout(function () {
                    window.location.href = 'index.html';
                }, 1200);
            });
        }).catch(function () {
            showError('Error de conexión al verificar el codigo.');
        }).finally(function () {
            setButtonLoading('otp-button', false);
        });
    });

    document.getElementById('restart-button').addEventListener('click', function () {
        window.location.reload();
    });
});