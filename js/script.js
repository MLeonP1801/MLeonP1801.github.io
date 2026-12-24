// Tema, movimiento, menú del celular y aparición de contenidos
(function () {
    const root = document.documentElement;
    const themeBtn = document.getElementById('themeBtn');
    const motionBtn = document.getElementById('motionBtn');
    const menuBtn = document.getElementById('menuBtn');
    const menu = document.getElementById('menu');

    root.classList.add('js');

    function save(key, value) {
        try { localStorage.setItem(key, value); } catch (e) { /* sin almacenamiento */ }
    }

    function labels() {
        themeBtn.setAttribute('aria-label', 'Cambiar a tema ' + (root.dataset.theme === 'dark' ? 'claro' : 'oscuro'));
        motionBtn.textContent = root.dataset.motion === 'on' ? 'Quitar movimiento' : 'Activar movimiento';
    }

    themeBtn.addEventListener('click', () => {
        root.dataset.theme = root.dataset.theme === 'dark' ? 'light' : 'dark';
        save('theme', root.dataset.theme);
        labels();
    });

    motionBtn.addEventListener('click', () => {
        root.dataset.motion = root.dataset.motion === 'on' ? 'off' : 'on';
        save('motion', root.dataset.motion);
        labels();
        root.dispatchEvent(new Event('motionchange'));
    });
    labels();

    function setMenu(open) {
        menu.classList.toggle('open', open);
        menuBtn.setAttribute('aria-expanded', String(open));
        menuBtn.textContent = open ? 'Cerrar' : 'Menú';
    }

    menuBtn.addEventListener('click', () => setMenu(!menu.classList.contains('open')));
    menu.addEventListener('click', (e) => { if (e.target.closest('a')) setMenu(false); });
    document.addEventListener('keydown', (e) => {
        if (e.key === 'Escape' && menu.classList.contains('open')) {
            setMenu(false);
            menuBtn.focus();
        }
    });

    // Títulos y filas entran una sola vez al llegar a la pantalla
    const observer = new IntersectionObserver((entries) => {
        for (const entry of entries) {
            if (!entry.isIntersecting) continue;
            entry.target.classList.add('in');
            observer.unobserve(entry.target);
        }
    }, { rootMargin: '0px 0px -12% 0px' });
    document.querySelectorAll('h2, .timeline li, .skills > div').forEach((el) => {
        el.classList.add('reveal');
        observer.observe(el);
    });
})();
