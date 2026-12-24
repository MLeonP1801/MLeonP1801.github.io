/*
 * Simulación de vuelta.
 *
 * Modelo de masa puntual cuasi-estático:
 *   1. En cada punto, la velocidad máxima en curva es v = sqrt(mu * g / curvatura).
 *   2. Una pasada hacia adelante limita la aceleración (potencia y adherencia disponible).
 *   3. Una pasada hacia atrás limita la frenada.
 * La adherencia se reparte entre lateral y longitudinal con el círculo de fricción.
 * No incluye aerodinámica ni transferencia de carga. Los valores son ilustrativos.
 */
(function () {
    const G = 9.81;
    const LAP_LENGTH = 800;       // m
    const POWER_TO_MASS = 200;    // W/kg
    const V_MAX = 33;             // m/s
    const N = 600;                // puntos de cálculo

    // Puntos de paso del circuito, en unidades del viewBox (600 x 350)
    const POINTS = [
        [90, 300], [230, 312], [370, 306], [500, 312], [568, 265], [530, 205],
        [440, 215], [385, 165], [440, 105], [530, 95], [545, 40], [450, 25],
        [320, 45], [265, 110], [285, 190], [225, 235], [165, 185], [180, 95],
        [115, 45], [45, 90], [35, 200], [38, 270]
    ];

    const $ = (id) => document.getElementById(id);
    const track = $('track');
    const trace = $('trace');
    const play = $('play');
    const grip = $('grip');

    function add(svg, name, attrs) {
        const el = document.createElementNS('http://www.w3.org/2000/svg', name);
        for (const key in attrs) el.setAttribute(key, attrs[key]);
        svg.appendChild(el);
        return el;
    }

    // Curva Catmull-Rom cerrada, convertida a Bézier
    function closedPath(p) {
        const n = p.length;
        let d = `M${p[0]}`;
        for (let i = 0; i < n; i++) {
            const a = p[(i - 1 + n) % n], b = p[i], c = p[(i + 1) % n], e = p[(i + 2) % n];
            d += `C${b[0] + (c[0] - a[0]) / 6},${b[1] + (c[1] - a[1]) / 6}`
               + ` ${c[0] - (e[0] - b[0]) / 6},${c[1] - (e[1] - b[1]) / 6} ${c}`;
        }
        return d + 'Z';
    }

    const d = closedPath(POINTS);
    const road = add(track, 'path', { d, class: 'road' });
    add(track, 'path', { d, class: 'line' });
    const brakeOnTrack = add(track, 'path', { class: 'brake' });
    const car = add(track, 'circle', { r: 10, class: 'car' });

    add(trace, 'line', { x1: 0, x2: 600, y1: 95, y2: 95, class: 'base' });
    const speedLine = add(trace, 'path', { class: 'speed' });
    const brakeOnTrace = add(trace, 'path', { class: 'brake' });
    const cursor = add(trace, 'line', { y1: 0, y2: 96, class: 'cursor' });

    // Geometría: puntos equidistantes y curvatura suavizada
    const total = road.getTotalLength();
    const ds = LAP_LENGTH / N;
    const at = (i) => (i + N) % N;
    const pts = Array.from({ length: N }, (_, i) => road.getPointAtLength(total * i / N));
    const rawCurvature = pts.map((p, i) => {
        const a = pts[at(i - 3)], b = pts[at(i + 3)];
        let turn = Math.atan2(b.y - p.y, b.x - p.x) - Math.atan2(p.y - a.y, p.x - a.x);
        turn = Math.atan2(Math.sin(turn), Math.cos(turn));
        return Math.abs(turn) / (3 * ds);
    });
    const curvature = rawCurvature.map((_, i) => {
        let sum = 0;
        for (let k = -5; k <= 5; k++) sum += rawCurvature[at(i + k)];
        return sum / 11;
    });

    let speed = [], time = [], lapTime = 0;

    function simulate(mu) {
        const limit = mu * G;
        const v = curvature.map((k) => Math.min(V_MAX, Math.sqrt(limit / Math.max(k, 1e-6))));
        const spare = (i) => {
            const used = v[i] * v[i] * curvature[i] / limit;
            return limit * Math.sqrt(Math.max(0, 1 - used * used));
        };

        // Dos vueltas por pasada para que el inicio y el final coincidan
        for (let n = 0; n < 2 * N; n++) {
            const i = n % N, next = at(i + 1);
            const a = Math.min(POWER_TO_MASS / v[i], spare(i));
            v[next] = Math.min(v[next], Math.sqrt(v[i] * v[i] + 2 * a * ds));
        }
        for (let n = 2 * N; n > 0; n--) {
            const i = n % N, prev = at(i - 1);
            v[prev] = Math.min(v[prev], Math.sqrt(v[i] * v[i] + 2 * spare(i) * ds));
        }

        speed = v;
        time = [0];
        for (let i = 0; i < N; i++) time.push(time[i] + 2 * ds / (v[i] + v[at(i + 1)]));
        lapTime = time[N];
    }

    const decimal = (x, digits) => x.toFixed(digits).replace('.', ',');
    const traceY = (v) => 92 - 86 * v / V_MAX;

    function drawProfile() {
        let line = '', onTrack = '', onTrace = '';
        for (let i = 0; i < N; i++) {
            const x = 600 * i / N;
            line += `${i ? 'L' : 'M'}${x.toFixed(1)},${traceY(speed[i]).toFixed(1)}`;

            const next = at(i + 1);
            if ((speed[i] ** 2 - speed[next] ** 2) / (2 * ds) > 1.5) {
                onTrack += `M${pts[i].x},${pts[i].y}L${pts[next].x},${pts[next].y}`;
                if (next) onTrace += `M${x},${traceY(speed[i])}L${x + 600 / N},${traceY(speed[next])}`;
            }
        }
        speedLine.setAttribute('d', line);
        brakeOnTrack.setAttribute('d', onTrack);
        brakeOnTrace.setAttribute('d', onTrace);
        $('outT').textContent = decimal(lapTime, 2);
    }

    // Estado de la animación: posición en la vuelta, de 0 a N
    let pos = 0;

    function drawCar() {
        const i = Math.floor(pos) % N, next = at(i + 1), f = pos - Math.floor(pos);
        const v = speed[i] + (speed[next] - speed[i]) * f;
        car.setAttribute('cx', pts[i].x + (pts[next].x - pts[i].x) * f);
        car.setAttribute('cy', pts[i].y + (pts[next].y - pts[i].y) * f);
        cursor.setAttribute('x1', 600 * pos / N);
        cursor.setAttribute('x2', 600 * pos / N);
        $('outV').textContent = Math.round(v * 3.6);
        $('outG').textContent = decimal(v * v * curvature[i] / G, 1);
    }

    function advance(seconds) {
        let left = seconds % lapTime;
        while (left > 0) {
            const i = Math.floor(pos) % N;
            const step = time[i + 1] - time[i];
            const toNext = (1 - (pos - Math.floor(pos))) * step;
            if (left < toNext) { pos += left / step; break; }
            left -= toNext;
            pos = (i + 1) % N;
        }
    }

    const root = document.documentElement;
    let playing = root.dataset.motion === 'on';
    let visible = true, scrubbing = false, frame = 0, last = 0;

    function tick(now) {
        advance(Math.min((now - last) / 1000, 0.1));
        last = now;
        drawCar();
        frame = requestAnimationFrame(tick);
    }

    function update() {
        cancelAnimationFrame(frame);
        play.textContent = playing ? 'Pausar' : 'Reproducir';
        if (playing && visible && !scrubbing) {
            last = performance.now();
            frame = requestAnimationFrame(tick);
        }
    }

    play.addEventListener('click', () => { playing = !playing; update(); });

    root.addEventListener('motionchange', () => { playing = root.dataset.motion === 'on'; update(); });

    grip.addEventListener('input', () => {
        $('outMu').textContent = decimal(Number(grip.value), 1);
        simulate(Number(grip.value));
        drawProfile();
        drawCar();
    });

    // Pasar el puntero por la gráfica mueve el auto por la pista
    trace.addEventListener('pointermove', (e) => {
        const box = trace.getBoundingClientRect();
        pos = Math.min(0.999, Math.max(0, (e.clientX - box.left) / box.width)) * N;
        drawCar();
        if (!scrubbing) { scrubbing = true; update(); }
    });
    for (const type of ['pointerleave', 'pointercancel']) {
        trace.addEventListener(type, () => { scrubbing = false; update(); });
    }

    new IntersectionObserver(([entry]) => {
        visible = entry.isIntersecting;
        update();
    }).observe($('lap'));

    grip.dispatchEvent(new Event('input'));
    update();
})();
