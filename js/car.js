/*
 * Monoplaza 3D: el hilo de la portada.
 *
 * Todo el modelo se genera con código (no hay archivos 3D). Medidas en metros:
 *   +x = nariz, +y = arriba, z = ancho.
 *
 * El recorrido se define en VIEWS. Cada bloque .beat del HTML indica con
 * data-view qué vista le corresponde; al bajar, la cámara pasa de una a otra:
 *   az, el  ángulos de la cámara (grados)      e       despiece, de 0 a 1
 *   w, h    metros que deben caber en pantalla  sx, sy  desplazamiento en pantalla
 *   ty      altura a la que mira la cámara     focus   sistema que se resalta
 */
const THREE_URL = 'https://cdn.jsdelivr.net/npm/three@0.160.0/build/three.module.min.js';

const VIEWS = {
    home: { az: -58, el: 13, w: 4.5, h: 2.5, ty: 0.45, sx: 0, sy: 0.12, e: 0, home: 1, ground: 1 },
    open: { az: -44, el: 28, w: 6, h: 4.3, ty: 0.45, sx: 0, sy: 0.1, e: 1, labels: 1 },
    mech: { az: -58, el: 20, w: 7, h: 3.5, ty: 0.4, sx: 0.18, sy: 0.03, e: 0.85, focus: 'mech' },
    elec: { az: -118, el: 30, w: 5, h: 2.5, ty: 0.62, sx: -0.18, sy: 0.03, e: 1, focus: 'elec' },
    ctrl: { az: -28, el: 16, w: 6.4, h: 3, ty: 0.45, sx: 0.19, sy: 0.03, e: 0.8, focus: 'ctrl' },
    grid: { az: -30, el: 7, w: 4.6, h: 2.5, ty: 0.5, sx: 0, sy: 0.13, e: 0, ground: 1 }
};
// Ajustes para pantallas verticales: el auto va arriba y el texto, abajo
const NARROW = {
    home: { w: 3.35, h: 2.2, sy: 0 },
    open: { az: -24, el: 47, w: 3.5, h: 6, sy: 0.12 },
    mech: { az: -30, el: 34, w: 3.7, h: 5.6, sx: 0, sy: -0.2 },
    elec: { w: 2.9, h: 4.4, sx: 0, sy: -0.2 },
    ctrl: { az: -24, el: 30, w: 3.6, h: 5.6, sx: 0, sy: -0.2 },
    grid: { w: 3, h: 2.4, sy: 0.02 }
};
const ZERO = { home: 0, ground: 0, labels: 0, mech: 0, elec: 0, ctrl: 0 };

const root = document.documentElement;
const hero = document.getElementById('inicio');
const stage = document.getElementById('stage');
const canvas = document.getElementById('car');
const labelBox = document.getElementById('labels');
const explodeBtn = document.getElementById('explodeBtn');
const intro = document.getElementById('intro');
const beats = [...document.querySelectorAll('.beat[data-view]')];
const lights = document.getElementById('lights');

init().catch((err) => {
    // Sin WebGL o sin conexión al CDN: queda el texto, sin recorrido
    console.warn('No se pudo mostrar el modelo 3D:', err);
    root.classList.add('no-car');
    root.classList.remove('touring');
});

async function init() {
    const THREE = await import(THREE_URL);
    await document.fonts.load('italic 800 100px Archivo').catch(() => {});

    const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, alpha: true });
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.05;

    const scene = new THREE.Scene();
    scene.environment = studio(THREE, renderer);
    const sun = new THREE.DirectionalLight(0xffffff, 1.6);
    sun.position.set(3, 6, -4);
    scene.add(sun);

    const camera = new THREE.PerspectiveCamera(26, 1, 0.1, 80);
    const carRoot = new THREE.Group();
    scene.add(carRoot);
    const { parts, rotors } = buildCar(THREE, carRoot);
    const shadow = buildShadow(THREE, carRoot);
    const slot = buildGridSlot(THREE, scene);

    for (const part of parts) {
        // Cada sistema necesita sus propios materiales para poder atenuarse
        const copies = new Map();
        part.group.traverse((o) => {
            if (!o.material) return;
            if (!copies.has(o.material)) {
                const m = o.material.clone();
                m.userData.opacity = m.opacity;
                m.transparent = true;
                m.forceSinglePass = true;
                copies.set(o.material, m);
            }
            o.material = copies.get(o.material);
        });
        part.materials = [...copies.values()];
        if (!part.label) continue;
        part.el = document.createElement('span');
        part.el.textContent = part.label;
        labelBox.appendChild(part.el);
    }

    const touring = () => root.classList.contains('touring');
    const clamp = (x) => Math.min(1, Math.max(0, x));
    const ease = (x) => x * x * (3 - 2 * x);

    let width = 1, height = 1, narrow = false;
    let stops = [];                    // [{ y, view }] posiciones de scroll de cada vista
    let turn = 0, turnGoal = 0;        // giro por el puntero
    let manual = false;                // despiece con botón, sin recorrido
    let launch = 0, go = false;        // salida: de 0 a 1
    let frame = 0, last = 0, visible = true;

    function view(name) {
        const { focus, ...v } = { ...ZERO, ...VIEWS[name], ...(narrow ? NARROW[name] : {}) };
        if (focus) v[focus] = 1;
        return v;
    }
    let cur = { ...view('home'), e: touring() ? 1 : 0 };

    function resize() {
        width = stage.clientWidth;
        height = stage.clientHeight;
        narrow = width / height < 0.9;
        renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
        renderer.setSize(width, height, false);
        camera.aspect = width / height;
        stops = [{ y: 0, view: view('home') }];
        for (const beat of beats) {
            const box = beat.getBoundingClientRect();
            stops.push({ y: box.top + window.scrollY + box.height / 2 - window.innerHeight / 2, view: view(beat.dataset.view) });
        }
        request();
    }

    // Vista que toca según el scroll. Cada una se sostiene un tramo antes de pasar a la siguiente
    function goal() {
        if (!touring()) return manual ? { ...view('open') } : view('home');
        const y = window.scrollY;
        let i = 0;
        while (i < stops.length - 2 && y > stops[i + 1].y) i++;
        const a = stops[i], b = stops[i + 1];
        const t = ease(clamp(((y - a.y) / (b.y - a.y) - 0.2) / 0.55));
        const out = {};
        for (const key in a.view) out[key] = a.view[key] + (b.view[key] - a.view[key]) * t;
        return out;
    }

    // Cinco luces que se encienden al llegar a la parrilla; al apagarse, el auto sale
    function updateLights() {
        if (!touring()) { go = false; return; }
        const end = stops[stops.length - 1].y;
        const t = (window.scrollY - (end - height * 0.42)) / (height * 0.5);
        go = t > 1;
        const lit = go ? 0 : Math.max(0, Math.min(5, Math.floor(t * 6)));
        lights.dataset.lit = lit;
        lights.classList.toggle('go', go);
    }

    const v3 = new THREE.Vector3();

    function draw() {
        const c = cur;
        for (const p of parts) {
            p.group.position.copy(p.explode).multiplyScalar(c.e);
            const focus = c.mech + c.elec + c.ctrl;
            const own = p.systems.reduce((sum, s) => sum + c[s], 0);
            const alpha = 1 - 0.9 * clamp(focus - own);
            for (const m of p.materials) {
                m.opacity = m.userData.opacity * alpha;
                m.depthWrite = alpha > 0.6;
            }
        }
        const distance = 15 * launch * launch;
        carRoot.position.x = distance;
        for (const r of rotors) r.rotation.z = -distance / 0.235;
        carRoot.visible = launch < 1;
        shadow.material.opacity = 0.55 * clamp(1 - c.e * 1.4);
        slot.material.opacity = 0.9 * c.ground;

        const rad = Math.PI / 180;
        const az = c.az * rad + turn * (narrow ? 0 : 1), el = c.el * rad;
        const half = Math.tan(camera.fov * rad / 2);
        const dist = Math.max(c.w / (2 * half * camera.aspect), c.h / (2 * half));
        camera.position.set(
            dist * Math.cos(el) * Math.cos(az),
            c.ty + dist * Math.sin(el),
            dist * Math.cos(el) * Math.sin(az)
        );
        camera.lookAt(0, c.ty, 0);
        camera.setViewOffset(width, height, -width * c.sx, -height * c.sy, width, height);
        camera.updateProjectionMatrix();
        renderer.render(scene, camera);

        const labels = clamp((c.labels - 0.6) / 0.35);
        if (labels > 0) placeLabels();
        labelBox.style.opacity = labels;
        const home = clamp((c.home - 0.55) / 0.4) * (c.e > 0.6 && !touring() ? 0 : 1);
        root.style.setProperty('--home', home.toFixed(3));
        intro.inert = touring() && c.home < 0.5;
    }

    // Coloca cada etiqueta sobre su pieza; si choca con otra, la sube
    function placeLabels() {
        const placed = [];
        const items = parts.filter((p) => p.el).map((p) => {
            v3.copy(p.anchor).add(p.group.position).project(camera);
            return { el: p.el, x: (v3.x + 1) / 2 * width, y: (1 - v3.y) / 2 * height, w: p.el.offsetWidth, h: p.el.offsetHeight };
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
        updateLights();
        const k = touring() ? 1 - Math.exp(-6 * dt) : 1;
        const target = goal();
        let moving = false;
        for (const key in target) {
            const gap = target[key] - cur[key];
            if (Math.abs(gap) > 0.001) { cur[key] += gap * k; moving = true; } else cur[key] = target[key];
        }
        const turnGap = turnGoal * target.home - turn;
        if (Math.abs(turnGap) > 0.0005) { turn += turnGap * k; moving = true; }
        const wanted = go ? 1 : 0;
        if (launch !== wanted) {
            launch = clamp(launch + Math.sign(wanted - launch) * dt / 1.5);
            moving = true;
        }
        draw();
        if (moving && visible) schedule();
    }
    function schedule() { if (!frame) frame = requestAnimationFrame(tick); }
    function request() { if (!frame) { last = performance.now(); schedule(); } }

    window.addEventListener('scroll', () => { if (visible) request(); }, { passive: true });
    hero.addEventListener('pointermove', (ev) => {
        if (!touring() || ev.pointerType !== 'mouse') return;
        turnGoal = (ev.clientX / window.innerWidth - 0.5) * 0.5;
        request();
    });
    root.addEventListener('motionchange', () => {
        manual = false; turnGoal = turn = 0; go = false; launch = 0;
        labelButton(); resize();
    });
    explodeBtn.addEventListener('click', () => { manual = !manual; labelButton(); request(); });
    function labelButton() { explodeBtn.textContent = manual ? 'Armar el auto' : 'Ver despiece'; }

    new IntersectionObserver(([entry]) => {
        visible = entry.isIntersecting;
        if (visible) request();
    }).observe(stage);
    new ResizeObserver(resize).observe(hero);
    window.addEventListener('resize', resize);
    resize();
    root.classList.add('car-ready');
}

/* Cajón de la parrilla de salida, pintado en el suelo */
function buildGridSlot(THREE, scene) {
    const material = new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, depthWrite: false });
    const line = (sx, sz, x, z) => {
        const m = new THREE.Mesh(new THREE.PlaneGeometry(sx, sz), material);
        m.rotation.x = -Math.PI / 2;
        m.position.set(x, 0.002, z);
        m.renderOrder = -1;
        scene.add(m);
    };
    line(0.09, 2.3, 1.95, 0);
    line(1.1, 0.09, 1.44, 1.11);
    line(1.1, 0.09, 1.44, -1.11);
    return { material };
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
    mesh.position.y = 0.004;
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

    // Uniones entre paneles y remaches
    g.strokeStyle = 'rgba(20,25,27,.45)';
    g.lineWidth = 3;
    for (const x of [330, 1130]) {
        g.beginPath(); g.moveTo(x, 200); g.lineTo(x, H - 200); g.stroke();
        g.fillStyle = 'rgba(20,25,27,.6)';
        for (let y = 230; y <= H - 230; y += 47) g.fillRect(x + 12, y, 6, 6);
    }

    // Apellido en ambos costados, orientado para leerse desde fuera
    g.fillStyle = '#14191b';
    g.font = 'italic 800 118px Archivo, "Segoe UI", sans-serif';
    g.textAlign = 'center';
    g.textBaseline = 'middle';
    for (const [y, sx, sy] of [[H * 0.3, 1, -1], [H * 0.7, -1, 1]]) {
        g.save();
        g.translate(975, y);
        g.scale(sx, sy);
        g.fillText('LEÓN', 0, 0);
        g.restore();
    }
    const t = new THREE.CanvasTexture(c);
    t.colorSpace = THREE.SRGBColorSpace;
    t.anisotropy = 8;
    return t;
}

function buildCar(THREE, carRoot) {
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

    const parts = [], rotors = [];
    function part(label, explode, anchor, ...systems) {
        const group = new THREE.Group();
        carRoot.add(group);
        parts.push({ group, label, systems, explode: V(...explode), anchor: V(...anchor) });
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

    function decal(group, text, w, h, x, y, z, color) {
        const c = document.createElement('canvas');
        c.width = 512; c.height = Math.round(512 * h / w);
        const g = c.getContext('2d');
        g.fillStyle = color;
        g.font = `italic 800 ${c.height * 0.95}px Archivo, sans-serif`;
        g.textAlign = 'center';
        g.textBaseline = 'middle';
        g.fillText(text, 256, c.height * 0.55);
        const map = new THREE.CanvasTexture(c);
        map.colorSpace = THREE.SRGBColorSpace;
        const m = mesh(group, new THREE.PlaneGeometry(w, h), std(0xffffff, 0, 0.6, { map, alphaTest: 0.4 }), x, y, z);
        if (z < 0) m.rotation.y = Math.PI;
    }

    // --- Chasis ---
    const chassis = part('Chasis', [0, 0.1, 0], [0.55, 0.52, 0], 'mech');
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

    for (const s of [-1, 1]) {
        rod(chassis, V(0.2, 0.52, s * 0.2), V(0.19, 0.6, s * 0.3), 0.007, carbon);
        box(chassis, carbon, 0.035, 0.055, 0.11, 0.19, 0.615, s * 0.33);
        box(chassis, steel, 0.004, 0.042, 0.095, 0.171, 0.615, s * 0.33);
    }
    rod(chassis, V(0.86, 0.45, 0), V(0.83, 0.6, 0), 0.004, carbon);

    // --- Piloto ---
    const driver = part('', [-0.02, 0.36, 0], [0, 0, 0]);
    const suit = std(0x2a3337, 0, 0.8);
    const torso = mesh(driver, new THREE.SphereGeometry(1, 36, 24), suit, -0.25, 0.45, 0);
    torso.scale.set(0.12, 0.19, 0.165);
    for (const s of [-1, 1]) {
        tube(driver, [[-0.3, 0.63, s * 0.07], [-0.19, 0.59, s * 0.065], [-0.135, 0.5, s * 0.05], [-0.13, 0.42, s * 0.02]], 0.013, teal);
        tube(driver, [[-0.24, 0.55, s * 0.14], [-0.1, 0.47, s * 0.165], [0.05, 0.5, s * 0.14], [0.14, 0.57, s * 0.085]], 0.032, suit);
        mesh(driver, new THREE.SphereGeometry(0.036, 16, 12), carbon, 0.15, 0.575, s * 0.085);
    }
    const helmet = new THREE.Group();
    helmet.position.set(-0.235, 0.735, 0);
    helmet.scale.set(1.12, 1.05, 0.95);
    driver.add(helmet);
    mesh(helmet, new THREE.SphereGeometry(0.13, 48, 32), silver);
    mesh(helmet, new THREE.SphereGeometry(0.1325, 40, 12, Math.PI - 1.15, 2.3, 1.22, 0.55), std(0x05080a, 0.6, 0.08));
    mesh(helmet, new THREE.SphereGeometry(0.1315, 40, 6, 0, Math.PI * 2, 0.72, 0.16), teal);
    mesh(helmet, new THREE.SphereGeometry(0.1315, 40, 10, 0, Math.PI * 2, 2.05, 0.7), carbon);

    // --- Aerodinámica delantera ---
    const front = part('Aerodinámica', [0.62, -0.05, 0], [1.5, 0.3, -0.62], 'mech');
    wing(front, 0.3, 1.3, 1.62, 0.12, 4, carbon);
    wing(front, 0.17, 1.28, 1.36, 0.165, 22, silver);
    wing(front, 0.12, 1.26, 1.22, 0.24, 36, teal);
    for (const z of [-0.65, 0.65]) {
        plate(front, [[1.66, 0.06], [1.66, 0.14], [1.48, 0.25], [1.1, 0.34], [1.08, 0.06]], 0.012, carbon, z);
    }
    for (const z of [-0.07, 0.07]) plate(front, [[1.36, 0.2], [1.52, 0.11], [1.36, 0.11], [1.2, 0.2]], 0.012, carbon, z);

    for (const s of [-1, 1]) {
        // Aletas en cascada y guías bajo el ala
        const cascade = wing(front, 0.12, 0.24, 1.5, 0.27, 24, silver);
        cascade.position.z = s * 0.5;
        plate(front, [[1.52, 0.14], [1.52, 0.31], [1.38, 0.36], [1.36, 0.16]], 0.008, carbon, s * 0.38);
        for (const z of [0.24, 0.46]) plate(front, [[1.55, 0.06], [1.5, 0.1], [1.34, 0.1], [1.34, 0.055]], 0.008, teal, s * z);
    }

    // --- Alerón trasero ---
    const rear = part('', [-0.55, 0.32, 0], [0, 0, 0], 'mech');
    wing(rear, 0.34, 0.96, -0.86, 0.95, 8, carbon);
    wing(rear, 0.19, 0.96, -1.15, 1.02, 30, silver);
    wing(rear, 0.14, 0.96, -1.29, 1.13, 46, teal);
    for (const z of [-0.485, 0.485]) {
        plate(rear, [[-0.82, 0.84], [-0.82, 1.02], [-1.02, 1.27], [-1.4, 1.27], [-1.4, 0.84], [-1.2, 0.76]], 0.012, carbon, z);
    }
    for (const z of [-0.13, 0.13]) plate(rear, [[-0.86, 0.5], [-0.93, 0.5], [-1.07, 0.93], [-0.97, 0.93]], 0.012, carbon, z);

    for (const s of [-1, 1]) {
        decal(rear, 'LEÓN', 0.34, 0.11, -1.17, 1.13, s * 0.494, '#c6cecf');
        for (const y of [0.88, 0.92, 0.96]) box(rear, teal, 0.13, 0.008, 0.004, -1.3, y, s * 0.492);
    }
    // Luz de lluvia
    box(rear, std(0xff2a1f, 0, 0.4, { emissive: 0xff1a10, emissiveIntensity: 1.3 }), 0.02, 0.05, 0.12, -1.09, 0.6, 0);
    rod(rear, V(-1.02, 0.6, 0), V(-1.09, 0.6, 0), 0.012, carbon);

    // --- Cubierta del motor ---
    const cover = part('', [-0.12, 0.62, 0], [0, 0, 0], 'mech');
    loft(cover, [
        [-0.5, 0.56, 0.001, 0.001, 2.2],
        [-0.51, 0.56, 0.2, 0.2, 2.4],
        [-0.7, 0.53, 0.19, 0.18, 2.4],
        [-0.92, 0.47, 0.14, 0.13, 2.4],
        [-1.12, 0.42, 0.08, 0.08, 2.4],
        [-1.13, 0.42, 0.01, 0.01, 2.2]
    ], std(0xcdd4d6, 0.6, 0.3, { side: THREE.DoubleSide }));

    plate(cover, [[-0.6, 0.7], [-0.72, 0.8], [-1.06, 0.62], [-1.1, 0.48], [-0.9, 0.55]], 0.01, carbon, 0);

    // --- Fondo plano y pontones ---
    const floor = part('', [0, -0.42, 0], [0, 0, 0], 'mech');
    const outline = [[0.42, -0.28], [0.3, -0.56], [-0.42, -0.56], [-0.55, -0.4], [-1.2, -0.4]];
    const floorShape = new THREE.Shape([...outline, ...outline.slice().reverse().map(([x, z]) => [x, -z])].map(([x, z]) => new THREE.Vector2(x, z)));
    const floorGeo = new THREE.ExtrudeGeometry(floorShape, { depth: 0.018, bevelEnabled: false });
    floorGeo.rotateX(-Math.PI / 2);
    mesh(floor, floorGeo, carbon, 0, 0.075, 0, true);
    for (const z of [-0.33, -0.16, 0, 0.16, 0.33]) plate(floor, [[-0.95, 0.07], [-1.32, 0.17], [-1.32, 0.04], [-0.95, 0.03]], 0.008, carbon, z);
    for (const s of [-1, 1]) {
        const pod = part('', [0, 0.02, s * 0.3], [0, 0, 0], 'mech');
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
        for (let i = 0; i < 5; i++) {
            box(pod, steel, 0.026, 0.004, 0.15, 0.237, 0.21 + i * 0.03, s * 0.39);
            const gill = box(pod, carbon, 0.012, 0.03, 0.12, 0.02 - i * 0.07, 0.4 - i * 0.004, s * 0.39);
            gill.rotation.z = 0.9;
        }
    }

    // --- Motor eléctrico y batería ---
    const power = part('Motor y batería', [-0.32, 0.08, 0], [-0.75, 0.42, 0], 'elec', 'ctrl');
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
    const ecu = part('Electrónica', [0.1, 0.62, 0], [0.02, 0.45, 0], 'elec', 'ctrl');
    box(ecu, carbon, 0.2, 0.045, 0.15, 0.02, 0.33, 0);
    box(ecu, teal, 0.12, 0.012, 0.09, 0.02, 0.358, 0);
    for (const z of [-0.05, -0.017, 0.017, 0.05]) box(ecu, steel, 0.02, 0.025, 0.022, 0.13, 0.33, z);
    tube(ecu, [[0.14, 0.33, 0.03], [0.24, 0.31, 0.06], [0.34, 0.33, 0.02], [0.46, 0.32, 0.04]], 0.007, teal);
    tube(ecu, [[-0.08, 0.33, 0], [-0.17, 0.31, -0.04], [-0.27, 0.33, 0.02], [-0.36, 0.31, 0]], 0.007, teal);
    // Volante con pantalla y botones, mirando al piloto
    box(ecu, carbon, 0.02, 0.095, 0.15, 0.17, 0.58, 0);
    for (const s of [-1, 1]) {
        tube(ecu, [[0.17, 0.62, s * 0.07], [0.17, 0.615, s * 0.105], [0.17, 0.56, s * 0.11], [0.17, 0.53, s * 0.075]], 0.012, rubber);
        for (const [y, color] of [[0.605, 0x00c9ad], [0.575, 0xff3b30], [0.55, 0xf3f6f6]]) {
            box(ecu, std(color, 0, 0.5), 0.008, 0.012, 0.012, 0.157, y, s * 0.055);
        }
    }
    box(ecu, std(0x0a1a18, 0, 0.3, { emissive: 0x00c9ad, emissiveIntensity: 0.7 }), 0.004, 0.04, 0.07, 0.158, 0.59, 0);

    // Sensores en la nariz y su cableado
    box(ecu, teal, 0.05, 0.03, 0.05, 0.95, 0.31, 0);
    tube(ecu, [[0.46, 0.32, 0.04], [0.62, 0.3, 0], [0.8, 0.32, 0.03], [0.94, 0.31, 0]], 0.007, teal);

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
            const arms = part(near && isFront ? 'Suspensión' : '', [isFront ? 0.12 : -0.12, 0, s * 0.27], [x, 0.3, s * 0.4], 'mech');
            const out = s * 0.49;
            for (const [yIn, yOut, spread] of [[0.2, 0.15, 0.17], [0.36, 0.33, 0.14]]) {
                rod(arms, V(x + spread, yIn, s * inner), V(x, yOut, out), 0.0105, carbon);
                rod(arms, V(x - spread, yIn, s * inner), V(x, yOut, out), 0.0105, carbon);
            }
            rod(arms, V(x, 0.17, out), V(x - 0.02, 0.46, s * inner), 0.0095, steel);
            rod(arms, V(x + 0.09, 0.23, out), V(x + 0.1, 0.27, s * inner), 0.008, teal);
            // Amortiguador con resorte
            const a = V(x - 0.02, 0.45, s * inner), b = V(x - 0.2, 0.4, s * (inner - 0.09));
            rod(arms, a, b, 0.014, steel);
            const axis = b.clone().sub(a), length = axis.length();
            const coil = [];
            for (let i = 0; i <= 90; i++) {
                const t = i / 90, w = t * Math.PI * 2 * 7;
                coil.push(V(0.027 * Math.cos(w), (t - 0.5) * length * 0.8, 0.027 * Math.sin(w)));
            }
            const spring = mesh(arms, new THREE.TubeGeometry(new THREE.CatmullRomCurve3(coil), 180, 0.0045, 6), teal);
            spring.position.copy(a).addScaledVector(axis, 0.5);
            spring.quaternion.setFromUnitVectors(V(0, 1, 0), axis.normalize());

            box(arms, steel, 0.06, 0.23, 0.035, x, 0.24, s * 0.505);

            const corner = part(near && !isFront ? 'Ruedas y frenos' : '', [isFront ? 0.16 : -0.16, 0, s * 0.62], [x, 0.47, z], 'ctrl');
            const disc = mesh(corner, new THREE.CylinderGeometry(0.1, 0.1, 0.008, 48), steel, x, R, s * 0.55, true);
            disc.rotation.x = Math.PI / 2;
            box(corner, teal, 0.045, 0.085, 0.04, x - 0.085, R + 0.02, s * 0.55);
            const rotor = new THREE.Group();
            rotor.position.set(x, R, 0);
            corner.add(rotor);
            rotors.push(rotor);
            for (const [geo, mat] of [[tyre, rubber], [rim, rimMat]]) {
                mesh(rotor, geo, mat, 0, 0, z).rotation.x = Math.PI / 2;
            }
            const band = mesh(rotor, new THREE.TorusGeometry(0.178, 0.0035, 8, 72), teal, 0, 0, z + s * TW * 0.515);
            band.scale.z = 0.6;
            for (let i = 0; i < 10; i++) {
                const spoke = mesh(rotor, new THREE.BoxGeometry(0.014, 0.115, 0.018), rimMat, 0, 0, z + s * TW * 0.3);
                spoke.rotation.z = i * Math.PI / 5;
                spoke.translateY(0.07);
            }
            const hub = mesh(rotor, new THREE.CylinderGeometry(0.026, 0.032, 0.05, 6), teal, 0, 0, z + s * TW * 0.33);
            hub.rotation.x = Math.PI / 2;
        }
    }
    return { parts, rotors };
}
