window.APP_CONFIG = {
    APP_NAME: 'GESTION',
    APP_SUBTITLE: 'Caja de Ahorro y Crédito Tupak Rantina',
    APP_VERSION: '2.0.0-beta',
    COLORS: {
        PRIMARY: '#001749',
        SECONDARY: '#e48410',
        ACCENT: '#3787c6',
        BLUE: '#015cd0',
        GREEN: '#10b981',
        RED: '#ef4444'
    },
    MODULES: {
        CAJA: {
            id: 'caja',
            name: 'Caja',
            description: 'Utilidades de caja y consulta de valores de pago.',
            icon: 'fa-cash-register',
            status: 'live',
            enabled: true,
            allowedRoles: ['caja', 'admin'],
            pcPath: 'caja.html',
            mobilePath: 'caja.html'
        },
        CREDITOS: {
            id: 'creditos',
            name: 'Creditos',
            description: 'Gestión de solicitudes y aprobaciones de créditos.',
            icon: 'fa-hand-holding-dollar',
            status: 'live',
            enabled: true,
            allowedRoles: ['asesor', 'admin'],
            pcPath: 'creditos.html',
            mobilePath: 'creditos.html'
        },
        CUENTAS: {
            id: 'cuentas',
            name: 'Cuentas',
            description: 'Gestión de cuentas de ahorro y observaciones.',
            icon: 'fa-address-book',
            status: 'live',
            enabled: true,
            allowedRoles: ['cuentas', 'admin'],
            pcPath: 'cuentas.html',
            mobilePath: 'cuentas.html'
        },
        PAGARES: {
            id: 'pagares',
            name: 'Pagares',
            description: 'Administración y regularización de pagarés.',
            icon: 'fa-file-signature',
            status: 'live',
            enabled: true,
            allowedRoles: ['pagares', 'admin'],
            pcPath: 'pagares.html',
            mobilePath: 'pagares.html'
        },
        AHORRO_PROGRAMADO: {
            id: 'ahorro-programado',
            name: 'Ahorro Programado',
            description: 'Gestión de ahorros programados y pólizas.',
            icon: 'fa-piggy-bank',
            status: 'mock',
            enabled: true,
            allowedRoles: ['programado'],
            pcPath: '#',
            mobilePath: '#'
        },
        ADMINISTRACION: {
            id: 'administracion',
            name: 'Administración',
            description: 'Configuración general, usuarios y permisos globales.',
            icon: 'fa-gears',
            status: 'mock',
            enabled: true,
            allowedRoles: ['admin'],
            pcPath: '#',
            mobilePath: '#'
        }
    },
    getAllModules: function () {
        return Object.values(this.MODULES);
    },
    getEnabledModules: function () {
        return Object.values(this.MODULES).filter(function (module) {
            return module.enabled;
        });
    }
};