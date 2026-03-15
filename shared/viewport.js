(function () {
    function setViewportMetrics() {
        var viewport = window.visualViewport;
        var height = viewport ? viewport.height : window.innerHeight;
        var width = viewport ? viewport.width : window.innerWidth;
        var docStyle = document.documentElement.style;
        var mobileHeader = document.querySelector('.mobile-header');
        var bottomNav = document.querySelector('.bottom-nav');

        docStyle.setProperty('--app-height', Math.round(height) + 'px');
        docStyle.setProperty('--app-width', Math.round(width) + 'px');
        docStyle.setProperty('--mobile-header-height', (mobileHeader ? mobileHeader.offsetHeight : 0) + 'px');
        docStyle.setProperty('--mobile-bottom-nav-height', (bottomNav ? bottomNav.offsetHeight : 0) + 'px');
    }

    window.TupakViewport = {
        update: setViewportMetrics
    };

    document.addEventListener('DOMContentLoaded', setViewportMetrics);
    window.addEventListener('resize', setViewportMetrics);
    window.addEventListener('orientationchange', setViewportMetrics);

    if (window.visualViewport) {
        window.visualViewport.addEventListener('resize', setViewportMetrics);
        window.visualViewport.addEventListener('scroll', setViewportMetrics);
    }
})();