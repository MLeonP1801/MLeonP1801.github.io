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
        const motion = root.dataset.motion === 'on' ? 'Quitar movimiento' : 'Activar movimiento';
        motionBtn.setAttribute('aria-label', motion);
        motionBtn.title = motion;
    }

    themeBtn.addEventListener('click', () => {
        root.dataset.theme = root.dataset.theme === 'dark' ? 'light' : 'dark';
        save('theme', root.dataset.theme);
        labels();
    });

    motionBtn.addEventListener('click', () => {
        root.dataset.motion = root.dataset.motion === 'on' ? 'off' : 'on';
        root.classList.toggle('touring', root.dataset.motion === 'on' && !root.classList.contains('no-car'));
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
    document.querySelectorAll('.projects h2, .sim h2, .career h2, .contact h2, .strip, .course li').forEach((el) => {
        el.classList.add('reveal');
        observer.observe(el);
    });

    // Pista de la trayectoria: una curva por cada etapa y un auto que la recorre al bajar
    const course = document.getElementById('course');
    const svg = document.getElementById('courseTrack');
    const items = [...course.querySelectorAll('li')];
    let line, car, h0 = 1;

    function drawCourse() {
        const w = svg.clientWidth, h = course.offsetHeight;
        const mid = w / 2, swing = w * 0.26;
        const stops = items.map((li, i) => [mid + (i % 2 ? swing : -swing), li.offsetTop + 28]);
        const points = [[stops[0][0], 0], ...stops, [mid, h + 220]];
        let d = `M${points[0]}`;
        for (let i = 1; i < points.length; i++) {
            const [ax, ay] = points[i - 1], [bx, by] = points[i], my = (ay + by) / 2;
            d += `C${ax},${my} ${bx},${my} ${bx},${by}`;
        }
        svg.setAttribute('viewBox', `0 0 ${w} ${h}`);
        svg.innerHTML = `<path class="kerb-a" d="${d}"/><path class="kerb-b" d="${d}"/><path class="asphalt" d="${d}"/>`
            + `<path class="ideal" d="${d}"/>`
            + stops.map(([x, y]) => `<path class="mark" d="M${x - 13},${y}h26"/>`).join('')
            + '<g class="mini"><path d="M-7-17h14v4h-14zM-8 14h16v5h-16zM-3-15h6l2 12v16h-10v-16z"/>'
            + '<path class="tyres" d="M-11-11h5v8h-5zM6-11h5v8h-5zM-12 5h6v9h-6zM6 5h6v9h-6z"/></g>';
        line = svg.querySelector('.ideal');
        car = svg.querySelector('.mini');
        h0 = line.getTotalLength() * h / (h + 220);
        moveCourse();
    }

    function moveCourse() {
        if (!line) return;
        const box = course.getBoundingClientRect();
        const t = root.dataset.motion === 'on' ? (window.innerHeight * 0.55 - box.top) / box.height : 0.12;
        const at = Math.min(1.05, Math.max(0.03, t)) * h0;
        const p = line.getPointAtLength(at), q = line.getPointAtLength(at + 2);
        const angle = Math.atan2(q.y - p.y, q.x - p.x) * 180 / Math.PI + 90;
        car.setAttribute('transform', `translate(${p.x} ${p.y}) rotate(${angle})`);
    }

    new ResizeObserver(drawCourse).observe(course);
    window.addEventListener('scroll', () => requestAnimationFrame(moveCourse), { passive: true });
    root.addEventListener('motionchange', moveCourse);
})();
