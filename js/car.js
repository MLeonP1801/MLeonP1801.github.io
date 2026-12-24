/*
 * Monoplaza 3D de la portada.
 *
 * Todo el modelo se genera con código (no hay archivos 3D). Medidas en metros:
 *   +x = nariz, +y = arriba, z = ancho.
 * Cada sistema es un grupo con un desplazamiento "explode": al bajar por la
 * página, "e" va de 0 (armado) a 1 (despiece).
 */
const THREE_URL = 'https://cdn.jsdelivr.net/npm/three@0.160.0/build/three.module.min.js';

const root = document.documentElement;
const hero = document.getElementById('inicio');
const stage = document.getElementById('stage');
const canvas = document.getElementById('car');
const labelBox = document.getElementById('labels');
const explodeBtn = document.getElementById('explodeBtn');

init().catch((err) => {
    // Sin WebGL o sin conexión al CDN: la portada queda solo con texto
    console.warn('No se pudo mostrar el modelo 3D:', err);
    root.classList.add('no-car');
});

async function init() {
    const THREE = await import(THREE_URL);
    const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, alpha: true });
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.05;

    const scene = new THREE.Scene();
    scene.environment = studio(THREE, renderer);
    const sun = new THREE.DirectionalLight(0xffffff, 1.6);
    sun.position.set(3, 6, -4);
    scene.add(sun);

    const camera = new THREE.PerspectiveCamera(26, 1, 0.1, 60);
    const parts = buildCar(THREE, scene);
    const shadow = buildShadow(THREE, scene);

    for (const part of parts) {
        if (!part.label) continue;
        part.el = document.createElement('span');
        part.el.textContent = part.label;
        labelBox.appendChild(part.el);
    }

    const motionOn = () => root.dataset.motion === 'on';
    const clamp = (x) => Math.min(1, Math.max(0, x));
    const ease = (x) => x * x * (3 - 2 * x);

    let e = motionOn() ? 1 : 0;       // despiece actual
    let turn = 0, turnGoal = 0;       // giro por el puntero
    let manual = 0;                   // despiece con botón (sin movimiento)
    let frame = 0, last = 0, visible = true;
    let width = 1, height = 1;

    function scrollProgress() {
        const range = hero.offsetHeight - stage.offsetHeight;
        return range > 0 ? clamp((window.scrollY - hero.offsetTop) / range) : 0;
    }

    function goal() {
        return motionOn() ? ease(clamp((scrollProgress() - 0.08) / 0.6)) : manual;
    }

    function resize() {
        width = stage.clientWidth;
        height = stage.clientHeight;
        renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
        renderer.setSize(width, height, false);
        camera.aspect = width / height;
        request();
    }

    const v = new THREE.Vector3();

    function draw() {
        for (const p of parts) p.group.position.copy(p.explode).multiplyScalar(e);
        shadow.material.opacity = 0.55 * (1 - e);

        // Cámara: distancia según el ancho disponible
        const narrow = camera.aspect < 0.9;
        const az = (-58 + (narrow ? 34 : 14) * e) * Math.PI / 180 + turn;
        const el = (13 + (narrow ? 34 : 15) * e) * Math.PI / 180;
        const needW = narrow ? 3.35 - 0.05 * e : 4.5 + 1.5 * e;
        const needH = narrow ? 2.2 + 3.2 * e : 2.5 + 1.75 * e;
        const half = Math.tan(camera.fov * Math.PI / 360);
        const dist = Math.max(needW / (2 * half * camera.aspect), needH / (2 * half));
        camera.position.set(
            dist * Math.cos(el) * Math.cos(az),
            0.45 + dist * Math.sin(el),
            dist * Math.cos(el) * Math.sin(az)
        );
        camera.lookAt(0, 0.45, 0);
        const drop = (narrow ? 0 : 0.12) * (1 - e) + (narrow ? 0.02 : 0.09) * e;
        camera.setViewOffset(width, height, 0, -height * drop, width, height);
        camera.updateProjectionMatrix();
        renderer.render(scene, camera);

        const alpha = clamp((e - 0.55) / 0.35);
        if (alpha > 0) placeLabels();
        labelBox.style.opacity = alpha;
        root.style.setProperty('--explode', e.toFixed(3));
    }

    // Coloca cada etiqueta sobre su pieza; si choca con otra, la sube
    function placeLabels() {
        const placed = [];
        const items = parts.filter((p) => p.el).map((p) => {
            v.copy(p.anchor).add(p.group.position).project(camera);
            return { el: p.el, x: (v.x + 1) / 2 * width, y: (1 - v.y) / 2 * height, w: p.el.offsetWidth, h: p.el.offsetHeight };
        }).sort((a, b) => b.y - a.y);

        for (const it of items) {
            const flip = it.x + it.w > width - 8;
            const left = flip ? it.x - it.w : it.x;
            let stem = 26;
            const hits = () => placed.some((q) => left < q.right + 4 && left + it.w > q.left - 4
                && it.y - stem - it.h < q.bottom + 4 && it.y - stem > q.top - 4);
            while (hits() && stem < 200) stem += 4;
            placed.push({ left, right: left + it.w, top: it.y - stem - it.h, bottom: it.y - stem });
            it.el.classList.toggle('flip', flip);
            it.el.style.setProperty('--stem', `${stem}px`);
            it.el.style.transform = `translate(${left}px, ${it.y - stem - it.h}px)`;
        }
    }

    function tick(now) {
        frame = 0;
        const dt = Math.min((now - last) / 1000, 0.25);
        last = now;
        const k = motionOn() ? 1 - Math.exp(-4.5 * dt) : 1;
        const target = goal();
        e += (target - e) * k;
        turn += (turnGoal - turn) * k;
        const moving = Math.abs(target - e) > 0.0005 || Math.abs(turnGoal - turn) > 0.0005;
        if (!moving) { e = target; turn = turnGoal; }
        draw();
        if (moving && visible) schedule();
    }
    function schedule() { if (!frame) frame = requestAnimationFrame(tick); }
    function request() { if (!frame) { last = performance.now(); schedule(); } }

    window.addEventListener('scroll', () => { if (visible) request(); }, { passive: true });
    hero.addEventListener('pointermove', (ev) => {
        if (!motionOn() || ev.pointerType !== 'mouse') return;
        turnGoal = (ev.clientX / window.innerWidth - 0.5) * 0.5;
        request();
    });
    root.addEventListener('motionchange', () => { manual = 0; turnGoal = 0; labelButton(); resize(); });
    explodeBtn.addEventListener('click', () => { manual = manual ? 0 : 1; labelButton(); request(); });
    function labelButton() { explodeBtn.textContent = manual ? 'Armar el auto' : 'Ver despiece'; }

    new IntersectionObserver(([entry]) => {
        visible = entry.isIntersecting;
        if (visible) request();
    }).observe(stage);
    new ResizeObserver(resize).observe(stage);
    resize();
    root.classList.add('car-ready');
}

/* Estudio virtual: cajas de luz que se reflejan en la carrocería */
function studio(THREE, renderer) {
    const env = new THREE.Scene();
    env.background = new THREE.Color(0x59636a);
    const box = (power, sx, sy, sz, x, y, z) => {
        const mesh = new THREE.Mesh(
            new THREE.BoxGeometry(sx, sy, sz),
            new THREE.MeshBasicMaterial({ color: new THREE.Color(power, power, power) })
        );
        mesh.position.set(x, y, z);
        env.add(mesh);
    };
    box(7, 9, 0.2, 3, 0, 6, 0);
    box(4, 8, 1.2, 0.2, 0, 2.6, -7);
    box(3, 0.2, 4, 4, 8, 2, 0);
    box(0.05, 20, 0.2, 20, 0, -3, 0);
    const pmrem = new THREE.PMREMGenerator(renderer);
    const texture = pmrem.fromScene(env, 0.03).texture;
    pmrem.dispose();
    return texture;
}

function buildShadow(THREE, scene) {
    const c = document.createElement('canvas');
    c.width = c.height = 256;
    const g = c.getContext('2d');
    const grad = g.createRadialGradient(128, 128, 20, 128, 128, 128);
    grad.addColorStop(0, 'rgba(8,14,15,1)');
    grad.addColorStop(0.55, 'rgba(8,14,15,.6)');
    grad.addColorStop(1, 'rgba(8,14,15,0)');
    g.fillStyle = grad;
    g.fillRect(0, 0, 256, 256);
    const mesh = new THREE.Mesh(
        new THREE.PlaneGeometry(3.9, 2.1),
        new THREE.MeshBasicMaterial({ map: new THREE.CanvasTexture(c), transparent: true, depthWrite: false })
    );
    mesh.rotation.x = -Math.PI / 2;
    scene.add(mesh);
    return mesh;
}

/* Pintura de la carrocería. En el lienzo, x va de la nariz a la cola. */
function livery(THREE) {
    const W = 2048, H = 1024;
    const c = document.createElement('canvas');
    c.width = W; c.height = H;
    const g = c.getContext('2d');
    g.fillStyle = '#cdd4d6';
    g.fillRect(0, 0, W, H);

    // y = 0 y H son la panza; H/2 es el lomo; H/4 y 3H/4 son los costados
    const side = (paint) => {
        g.save(); paint(); g.restore();
        g.save(); g.translate(0, H); g.scale(1, -1); paint(); g.restore();
    };
    const poly = (color, pts) => {
        g.fillStyle = color;
        g.beginPath();
        pts.forEach(([x, y], i) => (i ? g.lineTo(x, y) : g.moveTo(x, y)));
        g.fill();
    };
    side(() => {
        poly('#14191b', [[0, 0], [W, 0], [W, 330], [1500, 300], [900, 190], [0, 130]]);
        poly('#00b39a', [[0, 130], [900, 190], [1500, 300], [W, 330], [W, 372], [1480, 336], [900, 216], [0, 148]]);
    });
    poly('#00b39a', [[0, H / 2 - 60], [250, H / 2 - 14], [250, H / 2 + 14], [0, H / 2 + 60]]);

    // Apellido en ambos costados, orientado para leerse desde fuera
    g.fillStyle = '#14191b';
    g.font = '800 116px Saira, "Segoe UI", sans-serif';
    g.textAlign = 'center';
    g.textBaseline = 'middle';
    for (const [y, sx, sy] of [[H * 0.3, 1, -1], [H * 0.7, -1, 1]]) {
        g.save();
        g.translate(935, y);
        g.scale(sx, sy);
        g.fillText('LEÓN', 0, 0);
        g.restore();
    }
    const t = new THREE.CanvasTexture(c);
    t.colorSpace = THREE.SRGBColorSpace;
    t.anisotropy = 8;
    return t;
}

function buildCar(THREE, scene) {
    const V = (x, y, z) => new THREE.Vector3(x, y, z);
    const std = (color, metalness, roughness, extra) =>
        new THREE.MeshStandardMaterial({ color, metalness, roughness, ...extra });

    const silver = std(0xcdd4d6, 0.7, 0.3);
    const carbon = std(0x1b2124, 0.35, 0.48, { side: THREE.DoubleSide });
    const teal = std(0x00b39a, 0.3, 0.35);
    const steel = std(0x8b9699, 0.85, 0.35);
    const rubber = std(0x15181a, 0, 0.85);
    const paint = std(0xffffff, 0.55, 0.3, { map: livery(THREE), side: THREE.DoubleSide });
    const lineMat = new THREE.LineBasicMaterial({ color: 0x0b0f10, transparent: true, opacity: 0.45 });

    const parts = [];
    function part(label, explode, anchor) {
        const group = new THREE.Group();
        scene.add(group);
        parts.push({ group, label, explode: V(...explode), anchor: V(...anchor) });
        return group;
    }

    // --- Ayudas de modelado ---
    function mesh(group, geometry, material, x = 0, y = 0, z = 0, edges = false) {
        const m = new THREE.Mesh(geometry, material);
        m.position.set(x, y, z);
        if (edges) m.add(new THREE.LineSegments(new THREE.EdgesGeometry(geometry, 28), lineMat));
        group.add(m);
        return m;
    }
    const box = (g, mat, sx, sy, sz, x, y, z) => mesh(g, new THREE.BoxGeometry(sx, sy, sz), mat, x, y, z, true);

    function rod(group, a, b, r, material) {
        const dir = b.clone().sub(a);
        const m = mesh(group, new THREE.CylinderGeometry(r, r, dir.length(), 10), material);
        m.position.copy(a).addScaledVector(dir, 0.5);
        m.quaternion.setFromUnitVectors(V(0, 1, 0), dir.normalize());
        return m;
    }
    function tube(group, points, r, material) {
        const curve = new THREE.CatmullRomCurve3(points.map((p) => V(...p)), false, 'catmullrom', 0.35);
        return mesh(group, new THREE.TubeGeometry(curve, 60, r, 10), material);
    }
    function plate(group, points, depth, material, z) {
        const shape = new THREE.Shape(points.map(([x, y]) => new THREE.Vector2(x, y)));
        const geo = new THREE.ExtrudeGeometry(shape, { depth, bevelEnabled: false });
        geo.translate(0, 0, -depth / 2);
        return mesh(group, geo, material, 0, 0, z, true);
    }
    // Perfil alar invertido, con borde de ataque hacia +x
    function wing(group, chord, span, x, y, angle, material) {
        const top = [], bottom = [];
        for (let i = 0; i <= 18; i++) {
            const t = i / 18;
            const thick = 0.6 * (0.2969 * Math.sqrt(t) - 0.126 * t - 0.3516 * t * t + 0.2843 * t ** 3 - 0.1036 * t ** 4);
            const camber = -0.3 * t * (1 - t);
            top.push(new THREE.Vector2(-t * chord, (camber + thick) * chord));
            bottom.unshift(new THREE.Vector2(-t * chord, (camber - thick) * chord));
        }
        const geo = new THREE.ExtrudeGeometry(new THREE.Shape([...top, ...bottom]), { depth: span, bevelEnabled: false });
        geo.translate(0, 0, -span / 2);
        const m = mesh(group, geo, material, x, y, 0, true);
        m.rotation.z = -angle * Math.PI / 180;
        return m;
    }
    // Superficie que pasa por secciones [x, centroY, medioAncho, medioAlto, exponente]
    function loft(group, sections, material, carve) {
        const M = 150, K = 112, n = sections.length;
        const pos = [], uv = [], idx = [], cut = [];
        const cr = (a, b, c, d, t) =>
            0.5 * (2 * b + (c - a) * t + (2 * a - 5 * b + 4 * c - d) * t * t + (3 * b - a - 3 * c + d) * t ** 3);
        for (let i = 0; i <= M; i++) {
            const f = i / M * (n - 1), s = Math.min(n - 2, Math.floor(f)), t = f - s;
            const at = (k) => sections[Math.min(n - 1, Math.max(0, k))];
            const [x, yc, w, h, p] = [0, 1, 2, 3, 4].map((j) => cr(at(s - 1)[j], at(s)[j], at(s + 1)[j], at(s + 2)[j], t));
            for (let k = 0; k <= K; k++) {
                const a = 2 * Math.PI * k / K - Math.PI / 2;
                const pow = (q) => Math.sign(q) * Math.abs(q) ** (2 / p);
                const point = { x, y: yc + h * pow(Math.sin(a)), z: w * pow(Math.cos(a)) };
                cut.push(Boolean(carve && carve(point)));
                pos.push(point.x, point.y, point.z);
                uv.push(i / M, k / K);
            }
        }
        for (let i = 0; i < M; i++) {
            for (let k = 0; k < K; k++) {
                const q = i * (K + 1) + k;
                const quad = [q, q + 1, q + K + 1, q + K + 2];
                if (quad.some((j) => cut[j])) continue;
                idx.push(q, q + 1, q + K + 1, q + 1, q + K + 2, q + K + 1);
            }
        }
        const geo = new THREE.BufferGeometry();
        geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
        geo.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
        geo.setIndex(idx);
        geo.computeVertexNormals();
        return mesh(group, geo, material);
    }

    // --- Chasis ---
    const chassis = part('Chasis', [0, 0.1, 0], [0.55, 0.52, 0]);
    loft(chassis, [
        [1.42, 0.22, 0.012, 0.01, 2],
        [1.38, 0.225, 0.075, 0.045, 2.2],
        [1.15, 0.26, 0.135, 0.09, 2.5],
        [0.8, 0.31, 0.185, 0.145, 2.8],
        [0.4, 0.345, 0.225, 0.19, 3],
        [0.05, 0.35, 0.265, 0.2, 3],
        [-0.3, 0.355, 0.28, 0.21, 3],
        [-0.56, 0.37, 0.27, 0.235, 3],
        [-0.58, 0.37, 0.02, 0.02, 2]
    ], paint, (p) => {
        // Abertura del habitáculo, entre x = -0.45 y 0.27
        const u = (p.x + 0.09) / 0.36;
        return p.y > 0.42 && Math.abs(u) < 1 && Math.abs(p.z) < 0.18 * Math.sqrt(1 - u * u);
    });
    // Interior y reborde de la abertura, apoyado sobre la superficie
    const dark = std(0x0a0d0e, 0, 1, { side: THREE.DoubleSide });
    const top = [[-0.56, 0.37, 0.27, 0.235], [-0.3, 0.355, 0.28, 0.21], [0.05, 0.35, 0.265, 0.2], [0.4, 0.345, 0.225, 0.19]];
    const rimPoints = [];
    for (let i = 0; i < 72; i++) {
        const a = 2 * Math.PI * i / 72;
        const x = -0.09 + 0.368 * Math.cos(a), z = 0.188 * Math.sin(a);
        const n = Math.max(0, top.findIndex((t, j) => j < 3 && x <= top[j + 1][0]));
        const f = (x - top[n][0]) / (top[n + 1][0] - top[n][0]);
        const [yc, w, h] = [1, 2, 3].map((j) => top[n][j] + (top[n + 1][j] - top[n][j]) * f);
        rimPoints.push(V(x, yc + h * Math.cbrt(1 - (Math.abs(z) / w) ** 3), z));
    }
    const rimCurve = new THREE.CatmullRomCurve3(rimPoints, true);
    mesh(chassis, new THREE.TubeGeometry(rimCurve, 180, 0.016, 10, true), carbon);
    const wall = [], wallIdx = [];
    rimPoints.forEach((q, i) => {
        wall.push(q.x, q.y, q.z, q.x, 0.24, q.z);
        const j = (i + 1) % rimPoints.length;
        wallIdx.push(2 * i, 2 * i + 1, 2 * j, 2 * j, 2 * i + 1, 2 * j + 1);
    });
    const wallGeo = new THREE.BufferGeometry();
    wallGeo.setAttribute('position', new THREE.Float32BufferAttribute(wall, 3));
    wallGeo.setIndex(wallIdx);
    wallGeo.computeVertexNormals();
    mesh(chassis, wallGeo, dark);
    const base = mesh(chassis, new THREE.CircleGeometry(1, 48), dark, -0.09, 0.241, 0);
    base.rotation.x = -Math.PI / 2;
    base.scale.set(0.368, 0.188, 1);
    tube(chassis, [[-0.47, 0.42, -0.25], [-0.47, 0.8, -0.22], [-0.47, 1.0, -0.12], [-0.47, 1.03, 0], [-0.47, 1.0, 0.12], [-0.47, 0.8, 0.22], [-0.47, 0.42, 0.25]], 0.016, carbon);
    tube(chassis, [[0.27, 0.5, -0.17], [0.25, 0.62, -0.13], [0.24, 0.655, 0], [0.25, 0.62, 0.13], [0.27, 0.5, 0.17]], 0.013, carbon);
    box(chassis, carbon, 0.07, 0.17, 0.2, -0.42, 0.68, 0);

    // --- Aerodinámica delantera ---
    const front = part('Aerodinámica', [0.62, -0.05, 0], [1.5, 0.3, -0.62]);
    wing(front, 0.3, 1.3, 1.62, 0.12, 4, carbon);
    wing(front, 0.17, 1.28, 1.36, 0.165, 22, silver);
    wing(front, 0.12, 1.26, 1.22, 0.24, 36, teal);
    for (const z of [-0.65, 0.65]) {
        plate(front, [[1.66, 0.06], [1.66, 0.14], [1.48, 0.25], [1.1, 0.34], [1.08, 0.06]], 0.012, carbon, z);
    }
    for (const z of [-0.07, 0.07]) plate(front, [[1.36, 0.2], [1.52, 0.11], [1.36, 0.11], [1.2, 0.2]], 0.012, carbon, z);

    // --- Alerón trasero ---
    const rear = part('', [-0.55, 0.32, 0], [0, 0, 0]);
    wing(rear, 0.34, 0.96, -0.86, 0.95, 8, carbon);
    wing(rear, 0.19, 0.96, -1.15, 1.02, 30, silver);
    wing(rear, 0.14, 0.96, -1.29, 1.13, 46, teal);
    for (const z of [-0.485, 0.485]) {
        plate(rear, [[-0.82, 0.84], [-0.82, 1.02], [-1.02, 1.27], [-1.4, 1.27], [-1.4, 0.84], [-1.2, 0.76]], 0.012, carbon, z);
    }
    for (const z of [-0.13, 0.13]) plate(rear, [[-0.86, 0.5], [-0.93, 0.5], [-1.07, 0.93], [-0.97, 0.93]], 0.012, carbon, z);

    // --- Cubierta del motor ---
    const cover = part('', [-0.12, 0.62, 0], [0, 0, 0]);
    loft(cover, [
        [-0.5, 0.56, 0.001, 0.001, 2.2],
        [-0.51, 0.56, 0.2, 0.2, 2.4],
        [-0.7, 0.53, 0.19, 0.18, 2.4],
        [-0.92, 0.47, 0.14, 0.13, 2.4],
        [-1.12, 0.42, 0.08, 0.08, 2.4],
        [-1.13, 0.42, 0.01, 0.01, 2.2]
    ], std(0xcdd4d6, 0.6, 0.3, { side: THREE.DoubleSide }));

    // --- Fondo plano y pontones ---
    const floor = part('', [0, -0.42, 0], [0, 0, 0]);
    const outline = [[0.42, -0.28], [0.3, -0.56], [-0.42, -0.56], [-0.55, -0.4], [-1.2, -0.4]];
    const floorShape = new THREE.Shape([...outline, ...outline.slice().reverse().map(([x, z]) => [x, -z])].map(([x, z]) => new THREE.Vector2(x, z)));
    const floorGeo = new THREE.ExtrudeGeometry(floorShape, { depth: 0.018, bevelEnabled: false });
    floorGeo.rotateX(-Math.PI / 2);
    mesh(floor, floorGeo, carbon, 0, 0.075, 0, true);
    for (const s of [-1, 1]) {
        const pod = part('', [0, 0.02, s * 0.3], [0, 0, 0]);
        const m = loft(pod, [
            [0.24, 0.27, 0.09, 0.12, 4],
            [0.1, 0.27, 0.115, 0.14, 4],
            [-0.2, 0.26, 0.115, 0.14, 3.6],
            [-0.45, 0.22, 0.08, 0.1, 3],
            [-0.6, 0.19, 0.02, 0.05, 2.4]
        ], cover.children[0].material);
        m.position.z = s * 0.39;
        box(pod, carbon, 0.02, 0.2, 0.17, 0.235, 0.27, s * 0.39);
        box(pod, teal, 0.024, 0.014, 0.17, 0.237, 0.375, s * 0.39);
    }

    // --- Motor eléctrico y batería ---
    const power = part('Motor y batería', [-0.32, 0.08, 0], [-0.75, 0.42, 0]);
    box(power, carbon, 0.27, 0.22, 0.34, -0.72, 0.29, 0);
    for (let i = 0; i < 6; i++) box(power, steel, 0.012, 0.03, 0.3, -0.83 + i * 0.044, 0.415, 0);
    box(power, teal, 0.274, 0.022, 0.344, -0.72, 0.33, 0);
    const motor = mesh(power, new THREE.CylinderGeometry(0.1, 0.1, 0.2, 40), steel, -0.98, 0.27, 0, true);
    motor.rotation.x = Math.PI / 2;
    for (let i = -2; i <= 2; i++) {
        const fin = mesh(power, new THREE.CylinderGeometry(0.113, 0.113, 0.01, 40), steel, -0.98, 0.27, i * 0.035, true);
        fin.rotation.x = Math.PI / 2;
    }

    // --- Electrónica ---
    const ecu = part('Electrónica', [0.1, 0.62, 0], [0.02, 0.45, 0]);
    box(ecu, carbon, 0.2, 0.045, 0.15, 0.02, 0.33, 0);
    box(ecu, teal, 0.12, 0.012, 0.09, 0.02, 0.358, 0);
    for (const z of [-0.05, -0.017, 0.017, 0.05]) box(ecu, steel, 0.02, 0.025, 0.022, 0.13, 0.33, z);
    tube(ecu, [[0.14, 0.33, 0.03], [0.24, 0.31, 0.06], [0.34, 0.33, 0.02], [0.46, 0.32, 0.04]], 0.007, teal);
    tube(ecu, [[-0.08, 0.33, 0], [-0.17, 0.31, -0.04], [-0.27, 0.33, 0.02], [-0.36, 0.31, 0]], 0.007, teal);
    const wheel = mesh(ecu, new THREE.TorusGeometry(0.085, 0.012, 12, 40), carbon, 0.17, 0.58, 0);
    wheel.rotation.y = Math.PI / 2;
    box(ecu, carbon, 0.015, 0.07, 0.1, 0.17, 0.58, 0);

    // --- Suspensión, frenos y ruedas ---
    const R = 0.235, TW = 0.19;
    const tyre = new THREE.LatheGeometry([
        [0.135, -TW * 0.46], [0.19, -TW * 0.52], [0.222, -TW * 0.49], [R, -TW * 0.36], [R, TW * 0.36],
        [0.222, TW * 0.49], [0.19, TW * 0.52], [0.135, TW * 0.46]
    ].map(([r, y]) => new THREE.Vector2(r, y)), 72);
    const rim = new THREE.LatheGeometry([
        [0.138, -TW * 0.46], [0.128, -TW * 0.4], [0.12, 0], [0.128, TW * 0.4], [0.138, TW * 0.46]
    ].map(([r, y]) => new THREE.Vector2(r, y)), 60);
    const rimMat = std(0xaeb8ba, 0.85, 0.28, { side: THREE.DoubleSide });

    for (const [x, inner, isFront] of [[0.8, 0.17, true], [-0.76, 0.2, false]]) {
        for (const s of [-1, 1]) {
            const near = s < 0;
            const z = s * 0.6;
            const arms = part(near && isFront ? 'Suspensión' : '', [isFront ? 0.12 : -0.12, 0, s * 0.27], [x, 0.3, s * 0.4]);
            const out = s * 0.49;
            for (const [yIn, yOut, spread] of [[0.2, 0.15, 0.17], [0.36, 0.33, 0.14]]) {
                rod(arms, V(x + spread, yIn, s * inner), V(x, yOut, out), 0.0105, carbon);
                rod(arms, V(x - spread, yIn, s * inner), V(x, yOut, out), 0.0105, carbon);
            }
            rod(arms, V(x, 0.17, out), V(x - 0.02, 0.46, s * inner), 0.0095, steel);
            rod(arms, V(x + 0.09, 0.23, out), V(x + 0.1, 0.27, s * inner), 0.008, teal);
            box(arms, steel, 0.06, 0.23, 0.035, x, 0.24, s * 0.505);

            const corner = part(near && !isFront ? 'Ruedas y frenos' : '', [isFront ? 0.16 : -0.16, 0, s * 0.62], [x, 0.47, z]);
            const disc = mesh(corner, new THREE.CylinderGeometry(0.1, 0.1, 0.008, 48), steel, x, R, s * 0.55, true);
            disc.rotation.x = Math.PI / 2;
            box(corner, teal, 0.045, 0.085, 0.04, x - 0.085, R + 0.02, s * 0.55);
            for (const [geo, mat] of [[tyre, rubber], [rim, rimMat]]) {
                mesh(corner, geo, mat, x, R, z).rotation.x = Math.PI / 2;
            }
            const band = mesh(corner, new THREE.TorusGeometry(0.178, 0.0035, 8, 72), teal, x, R, z + s * TW * 0.515);
            band.scale.z = 0.6;
            for (let i = 0; i < 10; i++) {
                const spoke = mesh(corner, new THREE.BoxGeometry(0.014, 0.115, 0.018), rimMat, x, R, z + s * TW * 0.3);
                spoke.rotation.z = i * Math.PI / 5;
                spoke.translateY(0.07);
            }
            const hub = mesh(corner, new THREE.CylinderGeometry(0.026, 0.032, 0.05, 6), teal, x, R, z + s * TW * 0.33);
            hub.rotation.x = Math.PI / 2;
        }
    }
    return parts;
}
