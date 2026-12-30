// Visor de impresión: la pieza hasta la capa N es material sólido, la capa en
// curso se deposita cordón a cordón bajo la boquilla y el resto son líneas del
// modelo digital. Dibuja solo cuando algo cambia: en reposo no consume GPU.
import * as THREE from "three";
import type { PiezaId } from "../../shared/modelos";
import { crearCordones, type Cordones } from "./cordones";
import { BRILLO_ENTORNO, LUZ, cargarEntorno, crearAtmosfera, crearCabezal, crearCama } from "./maquina";
import { PIEZAS, type Pieza, type Segmento, type Tono } from "./piezas";

const COLOR: Record<Tono, THREE.Color> = {
  cobre: new THREE.Color("#8c5a38"),
  marfil: new THREE.Color("#ffe6cf"),
  grafito: new THREE.Color("#2b2522"),
};
const CALIENTE = new THREE.Color("#ff9d45");
const ELEVACION = 0.64;
const LIMITE = { elevacion: [0.1, 1.45], zoom: [0.65, 2.4] } as const;
const acotar = (v: number, [a, b]: readonly [number, number]) => Math.min(b, Math.max(a, v));

export interface Toma {
  giro?: number;
  elevacion?: number;
  zoom?: number;
}

export interface Escena {
  ponerPieza(id: PiezaId): number;
  ponerCapa(n: number): void;
  /** Compila los materiales sin bloquear la página; hasta entonces no dibuja. */
  preparar(): Promise<void>;
  imprimir(): void;
  detener(): void;
  activar(visible: boolean): void;
  girar(radianes: number): void;
  inclinar(radianes: number): void;
  acercar(factor: number): void;
  reiniciarVista(): void;
  foto(ancho: number, alto: number, toma?: Toma & { sola?: boolean }): string;
  destruir(): void;
}

interface Opciones {
  alCambiarCapa?: (capa: number) => void;
  alTerminar?: () => void;
  alPerder?: () => void;
  /** El visitante movió la cámara: ya sabe que se puede. */
  alInteractuar?: () => void;
  /** Portada: máquina completa con guías y luz ambiental. */
  completa?: boolean;
  /** Movimiento reducido: la cámara salta a su sitio en vez de deslizarse. */
  quieta?: boolean;
  /** Zona del lienzo donde va la pieza: centro y ancho útil, de 0 a 1. */
  foco?: (ancho: number, alto: number) => { x: number; y?: number; ancho: number };
}

interface Tramo {
  seg: Segmento;
  malla: THREE.InstancedMesh;
  reciente: THREE.Mesh<THREE.BufferGeometry, THREE.MeshStandardMaterial>;
  cordones: Cordones;
}

export function crearEscena(canvas: HTMLCanvasElement, op: Opciones = {}): Escena {
  const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, alpha: true });
  let densidad = Math.min(window.devicePixelRatio, 2);
  renderer.setPixelRatio(densidad);
  renderer.localClippingEnabled = true;
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.05;
  renderer.shadowMap.enabled = true;
  renderer.debug.checkShaderErrors = import.meta.env.DEV; // esperar el resultado bloquea la página

  const mundo = new THREE.Scene();
  mundo.environmentIntensity = 0.55 * BRILLO_ENTORNO;
  const camara = new THREE.PerspectiveCamera(26, 1, 0.1, 60);
  const mesa = new THREE.Group(); // gira con el arrastre
  mundo.add(mesa);

  mundo.add(new THREE.HemisphereLight("#ffe9d6", "#2a1a10", 0.75));
  const principal = new THREE.DirectionalLight("#fff1e2", 3.1);
  principal.position.set(-3.2, 6, 3.6);
  principal.castShadow = true;
  principal.shadow.mapSize.set(1024, 1024);
  principal.shadow.radius = 5;
  principal.shadow.normalBias = 0.03;
  Object.assign(principal.shadow.camera, { left: -3.4, right: 3.4, top: 3.4, bottom: -3.4, near: 1, far: 14 });
  const contra = new THREE.DirectionalLight("#ff9d45", 2.4);
  contra.position.set(4, 2.2, -4);
  mundo.add(principal, contra);

  const cama = crearCama();
  const cabezal = crearCabezal(!!op.completa);
  const atmosfera = op.completa ? crearAtmosfera() : null;
  mesa.add(cama, cabezal.grupo);
  if (atmosfera) mundo.add(atmosfera);

  const matCapa = new THREE.MeshStandardMaterial({ roughness: 0.4, metalness: 0.22 });
  const matCordon = new THREE.MeshStandardMaterial({ color: CALIENTE, emissive: LUZ, emissiveIntensity: 1.1, roughness: 0.5 });
  const corte = new THREE.Plane(new THREE.Vector3(0, 1, 0), 0);
  const matFantasma = new THREE.LineBasicMaterial({ color: "#c98a55", transparent: true, opacity: 0.3, clippingPlanes: [corte] });
  // Three.js compila los materiales de sombra en el primer dibujo, bloqueando la
  // página. Estas dos mallas de muestra permiten compilarlos antes, en paralelo.
  const sombras = { escena: new THREE.Scene(), destino: new THREE.WebGLRenderTarget(1, 1), material: new THREE.MeshDepthMaterial({ side: THREE.BackSide }) };
  {
    const geo = new THREE.BoxGeometry();
    const varias = new THREE.InstancedMesh(geo, sombras.material, 1);
    varias.setColorAt(0, CALIENTE);
    sombras.escena.add(new THREE.Mesh(geo, sombras.material), varias);
  }
  // se reutilizan entre piezas: así no hay que volver a compilar nada al cambiar
  const matRecientes: THREE.MeshStandardMaterial[] = [];
  let geoCordon: THREE.BufferGeometry | null = null;

  let pieza: Pieza = PIEZAS.tecla();
  let tramos: Tramo[] = [];
  let fantasma: THREE.LineSegments | null = null;
  let guias: { desde: number; hasta: number; pts: THREE.Vector2[]; seg: Segmento }[] = [];
  let capa = 0; // con decimales mientras imprime
  let ultimaCapa = -1;
  let imprimiendo = false;
  let retiro = 0;
  let visible = true;
  let preparando = false;
  let destruida = false;
  let tocada = false;
  let rayo = 0;
  let antes = 0;
  // vista actual y vista a la que se desliza
  const vista = { giro: 0, elevacion: ELEVACION, zoom: 1 };
  const meta = { ...vista };
  const lienzo = { w: 0, h: 0 };
  const boquilla = new THREE.Vector3(0, 0.1, 0);
  const destino = new THREE.Vector3();
  const quat = new THREE.Quaternion();
  const EJE_Y = new THREE.Vector3(0, 1, 0);

  function matriz(seg: Segmento, c: number, m = new THREE.Matrix4()) {
    const { escala = 1, giro: g = 0 } = seg.en?.(c / pieza.capas) ?? {};
    return m.compose(new THREE.Vector3(0, c * pieza.altoCapa, 0), quat.setFromAxisAngle(EJE_Y, g), new THREE.Vector3(escala, 1, escala));
  }

  /** Segundos por capa: lento al empezar y al rematar, para que se vea el trazo. */
  function duracion(n: number) {
    if (n >= pieza.capas - 2) return 0.6;
    return Math.max(0.14, 1.7 * 0.5 ** n);
  }
  const lenta = (n: number) => duracion(n) > 0.35;

  function limpiar() {
    for (const t of tramos) {
      mesa.remove(t.malla, t.reciente, t.cordones.malla);
      t.malla.geometry.dispose();
      t.malla.dispose();
      t.cordones.malla.dispose();
    }
    if (fantasma) {
      mesa.remove(fantasma);
      fantasma.geometry.dispose();
    }
    geoCordon?.dispose();
    tramos = [];
    guias = [];
  }

  function ponerPieza(id: PiezaId) {
    limpiar();
    pieza = PIEZAS[id]();
    const h = pieza.altoCapa;
    geoCordon = new THREE.CylinderGeometry(0.5, 0.5, 1, 6).rotateZ(Math.PI / 2).scale(1, h * 1.1, 0.06).translate(0, h * 0.5, 0);
    const lineas: THREE.Vector3[] = [];
    for (const seg of pieza.segmentos) {
      const n = seg.hasta - seg.desde;
      // bisel pequeño: es lo que hace visible la unión entre una capa y otra
      const geo = new THREE.ExtrudeGeometry(seg.formas, {
        depth: h * 0.5,
        bevelThickness: h * 0.25,
        bevelSize: h * 0.3,
        bevelOffset: -h * 0.3,
        bevelSegments: 1,
        curveSegments: 10,
      })
        .translate(0, 0, h * 0.25)
        .rotateX(-Math.PI / 2);
      const malla = new THREE.InstancedMesh(geo, matCapa, n);
      const base = COLOR[seg.tono ?? "cobre"];
      for (let i = 0; i < n; i++) {
        malla.setMatrixAt(i, matriz(seg, seg.desde + i));
        malla.setColorAt(i, base);
      }
      malla.frustumCulled = false;
      malla.castShadow = malla.receiveShadow = true;
      const reciente = new THREE.Mesh(geo, (matRecientes[tramos.length] ??= new THREE.MeshStandardMaterial({ roughness: 0.4, metalness: 0.22, emissive: LUZ })));
      reciente.matrixAutoUpdate = false;
      reciente.visible = false;
      reciente.castShadow = true;
      const cordones = crearCordones(seg.formas, geoCordon, matCordon);
      mesa.add(malla, reciente, cordones.malla);
      tramos.push({ seg, malla, reciente, cordones });

      if (seg.contorno || seg.tono === "marfil") {
        for (const forma of seg.formas) {
          const pts = forma.getPoints(8);
          const en = (p: THREE.Vector2, c: number) => new THREE.Vector3(p.x, 0, -p.y).applyMatrix4(matriz(seg, c));
          const paso = Math.max(3, Math.round(n / 7));
          for (let c = seg.desde; c <= seg.hasta; c = c === seg.hasta ? c + 1 : Math.min(seg.hasta, c + paso))
            for (let i = 0; i < pts.length; i++) lineas.push(en(pts[i], c), en(pts[(i + 1) % pts.length], c));
          const cada = Math.max(1, Math.round(pts.length / 16));
          for (let i = 0; i < pts.length; i += cada)
            for (let c = seg.desde; c < seg.hasta; c += paso) lineas.push(en(pts[i], c), en(pts[i], Math.min(seg.hasta, c + paso)));
        }
      }
      if (seg.contorno || seg.tono) guias.push({ desde: seg.desde, hasta: seg.hasta, pts: seg.formas.flatMap((f) => f.getSpacedPoints(80)), seg });
    }
    fantasma = new THREE.LineSegments(new THREE.BufferGeometry().setFromPoints(lineas), matFantasma);
    fantasma.geometry.computeBoundingBox();
    mesa.add(fantasma);
    Object.assign(meta, { giro: pieza.vista, elevacion: ELEVACION, zoom: 1 });
    Object.assign(vista, meta);
    capa = 0;
    retiro = 0;
    ultimaCapa = -1;
    aplicarCapa(1);
    encuadrar();
    return pieza.capas;
  }

  /** Coloca material, cordones y cabezal según `capa`. `suave`: cuánto se acerca la boquilla a su destino (0 a 1). */
  function aplicarCapa(suave: number) {
    const n = Math.min(pieza.capas, Math.floor(capa));
    const f = capa - n;
    const completa = n >= pieza.capas;
    const despacio = !completa && lenta(n);
    corte.constant = -(n * pieza.altoCapa + 0.004);
    if (fantasma) fantasma.visible = !completa;

    if (!completa) {
      const activos = tramos.filter(({ seg }) => n >= seg.desde && n < seg.hasta);
      const total = activos.reduce((s, t) => s + t.cordones.total, 0);
      let quedan = despacio ? Math.floor(f * total) : 0;
      let ultimo: Tramo | undefined = activos[0];
      let indice = 0;
      for (const t of tramos) {
        const { malla, total: suyos } = t.cordones;
        const k = activos.includes(t) ? Math.min(suyos, quedan) : 0;
        malla.count = k;
        malla.visible = k > 0;
        if (k > 0) {
          matriz(t.seg, n, malla.matrix);
          malla.matrixWorldNeedsUpdate = true;
          quedan -= k;
          ultimo = t;
          indice = k - 1;
        }
      }
      if (despacio && ultimo) {
        const p = ultimo.cordones.puntos[indice];
        destino.set(p.x, pieza.altoCapa, -p.y).applyMatrix4(matriz(ultimo.seg, n));
      } else {
        // a toda velocidad no se distingue cada trazo: recorre el contorno
        const g = guias.filter((r) => n >= r.desde && n < r.hasta).pop();
        if (g) {
          const p = g.pts[Math.floor(((capa / 9) % 1) * g.pts.length)];
          destino.set(p.x, pieza.altoCapa, -p.y).applyMatrix4(matriz(g.seg, n));
        }
      }
      boquilla.lerp(destino, suave);
      cabezal.mover(boquilla.x, boquilla.y, boquilla.z);
    } else for (const t of tramos) t.cordones.malla.visible = false;
    cabezal.retirar(completa ? retiro : 0);

    // la última capa terminada se enfría mientras se traza la siguiente
    const calor = completa ? 1 - retiro : despacio ? (1 - f) ** 1.6 : 0.8;
    for (const { seg, malla, reciente } of tramos) {
      malla.count = Math.max(0, Math.min(seg.hasta, n) - seg.desde);
      const recien = n > seg.desde && n <= seg.hasta && calor > 0;
      if (recien) {
        malla.count -= 1;
        matriz(seg, n - 1, reciente.matrix);
        reciente.matrixWorldNeedsUpdate = true;
        reciente.material.color.copy(COLOR[seg.tono ?? "cobre"]).lerp(CALIENTE, calor * 0.8);
        reciente.material.emissiveIntensity = calor * 0.6;
      }
      reciente.visible = recien;
      malla.visible = malla.count > 0;
    }
    if (n === ultimaCapa) return;
    ultimaCapa = n;
    op.alCambiarCapa?.(n);
  }

  function colocarCamara() {
    const { w, h } = lienzo;
    if (!w || !h) return;
    const foco = op.foco?.(w, h) ?? { x: 0.5, y: 0.5, ancho: 1 };
    const alto = pieza.capas * pieza.altoCapa;
    const dist = ((op.completa ? 12.2 : 10.6) * Math.max(1, 1.22 / ((w * foco.ancho) / h))) / vista.zoom;
    const y = alto * 0.42 - (op.completa ? 0.02 : 0.2) / vista.zoom;
    camara.position.set(0, y + dist * Math.sin(vista.elevacion), dist * Math.cos(vista.elevacion));
    camara.lookAt(0, y, 0);
    camara.aspect = w / h;
    camara.setViewOffset(w, h, (0.5 - foco.x) * w, (0.5 - (foco.y ?? 0.5)) * h, w, h);
    camara.updateProjectionMatrix();
    mesa.rotation.y = vista.giro;
  }

  function encuadrar() {
    // se mide aquí y no en cada cuadro: consultarlo obliga a recalcular la página
    const { clientWidth: w, clientHeight: h } = canvas;
    if (!w || !h) return;
    Object.assign(lienzo, { w, h });
    renderer.setSize(w, h, false);
    pedir();
  }

  // Si el equipo no llega a un ritmo fluido, baja la calidad en dos escalones.
  let cuadros = 0;
  let suma = 0;
  let escalon = 0;
  let vuelta = 0;
  function medir(ms: number) {
    if (escalon >= 2 || ms > 390) return;
    suma += ms;
    if (++cuadros < 24) return;
    if (suma / cuadros > 34) {
      escalon++;
      densidad = Math.min(densidad, escalon === 1 ? 1.25 : 0.85);
      // apagar las sombras obligaría a recompilar los materiales: se actualizan menos
      renderer.shadowMap.autoUpdate = false;
      renderer.setPixelRatio(densidad);
      encuadrar();
    }
    cuadros = suma = 0;
  }

  function dibujar(ahora: number) {
    rayo = 0;
    const ms = ahora - antes;
    const dt = Math.min(0.25, ms / 1000);
    antes = ahora;
    let sigue = false;
    if (imprimiendo) {
      medir(ms);
      for (let resto = dt; resto > 0 && capa < pieza.capas; ) {
        const n = Math.floor(capa);
        const falta = (n + 1 - capa) * duracion(n);
        capa = falta <= resto ? n + 1 : capa + resto / duracion(n);
        resto -= falta;
      }
      // la mesa gira despacio y termina mostrando la pieza de frente
      if (!tocada && !arrastrando) meta.giro = pieza.vista - 0.55 * (1 - capa / pieza.capas);
      if (capa >= pieza.capas) {
        imprimiendo = false;
        op.alTerminar?.();
      }
      sigue = true;
    }
    if (capa >= pieza.capas && retiro < 1) {
      retiro = op.quieta ? 1 : Math.min(1, retiro + dt * 1.1);
      sigue = true;
    }
    const k = op.quieta || arrastrando ? 1 : 1 - Math.exp(-dt * 11);
    for (const c of ["giro", "elevacion", "zoom"] as const) {
      const d = meta[c] - vista[c];
      if (Math.abs(d) > 0.0008) {
        vista[c] += d * k;
        sigue = true;
      } else vista[c] = meta[c];
    }
    aplicarCapa(imprimiendo ? 1 - Math.exp(-dt * (lenta(Math.floor(capa)) ? 45 : 12)) : 1);
    colocarCamara();
    if (!sigue || ++vuelta % 4 === 0) renderer.shadowMap.needsUpdate = true;
    renderer.render(mundo, camara);
    if (sigue) pedir();
  }
  function pedir() {
    if (rayo || !visible || preparando || destruida) return;
    rayo = requestAnimationFrame((t) => {
      if (t - antes > 400) antes = t - 16;
      dibujar(t);
    });
  }

  // Un dedo o el ratón giran; el ratón también inclina. En pantallas táctiles el
  // arrastre vertical sigue moviendo la página, y dos dedos acercan e inclinan.
  let arrastrando = false;
  const dedos = new Map<number, { x: number; y: number }>();
  const pinza = () => {
    const [a, b] = [...dedos.values()];
    return { sep: Math.hypot(a.x - b.x, a.y - b.y), y: (a.y + b.y) / 2 };
  };
  const tocar = () => {
    if (!tocada) op.alInteractuar?.();
    tocada = true;
  };
  const abajo = (e: PointerEvent) => {
    if (dedos.size === 2) return;
    dedos.set(e.pointerId, { x: e.clientX, y: e.clientY });
    arrastrando = true;
    canvas.setPointerCapture(e.pointerId);
  };
  const mover = (e: PointerEvent) => {
    const d = dedos.get(e.pointerId);
    if (!d) return;
    const [dx, dy] = [e.clientX - d.x, e.clientY - d.y];
    if (dedos.size === 2) {
      const p = pinza();
      Object.assign(d, { x: e.clientX, y: e.clientY });
      const q = pinza();
      if (p.sep > 0) meta.zoom = acotar((meta.zoom * q.sep) / p.sep, LIMITE.zoom);
      meta.elevacion = acotar(meta.elevacion + (q.y - p.y) * 0.006, LIMITE.elevacion);
    } else {
      Object.assign(d, { x: e.clientX, y: e.clientY });
      meta.giro += dx * 0.008;
      if (e.pointerType === "mouse") meta.elevacion = acotar(meta.elevacion + dy * 0.006, LIMITE.elevacion);
    }
    if (dx || dy) tocar();
    pedir();
  };
  const arriba = (e: PointerEvent) => {
    dedos.delete(e.pointerId);
    arrastrando = dedos.size > 0;
    pedir();
  };
  // La rueda sola mueve la página; con Ctrl (o pellizcando el panel táctil) acerca.
  const rueda = (e: WheelEvent) => {
    if (!e.ctrlKey) return;
    e.preventDefault();
    meta.zoom = acotar(meta.zoom * Math.exp(-e.deltaY * 0.004), LIMITE.zoom);
    tocar();
    pedir();
  };
  const perder = (e: Event) => {
    e.preventDefault();
    op.alPerder?.();
  };
  canvas.addEventListener("pointerdown", abajo);
  canvas.addEventListener("pointermove", mover);
  canvas.addEventListener("pointerup", arriba);
  canvas.addEventListener("pointercancel", arriba);
  canvas.addEventListener("wheel", rueda, { passive: false });
  canvas.addEventListener("webglcontextlost", perder);
  const medidor = new ResizeObserver(encuadrar);
  medidor.observe(canvas);

  return {
    ponerPieza,
    async preparar() {
      preparando = true;
      cancelAnimationFrame(rayo);
      rayo = 0;
      // Sin los reflejos la pieza se ve más apagada, pero se puede usar igual.
      mundo.environment = await cargarEntorno().catch((e) => (console.warn("Sin reflejos", e), null));
      if (destruida) return;
      colocarCamara();
      const materiales = renderer.compileAsync(mundo, camara);
      renderer.setRenderTarget(sombras.destino);
      const sombra = renderer.compileAsync(sombras.escena, camara, mundo);
      renderer.setRenderTarget(null);
      // Algunos controladores nunca avisan que terminaron de compilar: pasado el
      // plazo se dibuja igual y, si hace falta, el primer cuadro espera.
      await Promise.race([Promise.all([materiales, sombra]), new Promise((r) => setTimeout(r, 8000))]);
      if (destruida) return;
      preparando = false;
      pedir();
    },
    ponerCapa(n) {
      imprimiendo = false;
      capa = Math.max(0, Math.min(pieza.capas, n));
      retiro = capa >= pieza.capas ? 1 : 0;
      aplicarCapa(1);
      pedir();
    },
    imprimir() {
      if (capa >= pieza.capas) capa = 0;
      retiro = 0;
      if (capa === 0 && !tocada) vista.giro = meta.giro = pieza.vista - 0.55;
      imprimiendo = true;
      pedir();
    },
    detener() {
      imprimiendo = false;
    },
    activar(v) {
      visible = v;
      if (v) pedir();
    },
    girar(r) {
      meta.giro += r;
      tocar();
      pedir();
    },
    inclinar(r) {
      meta.elevacion = acotar(meta.elevacion + r, LIMITE.elevacion);
      tocar();
      pedir();
    },
    acercar(factor) {
      meta.zoom = acotar(meta.zoom * factor, LIMITE.zoom);
      tocar();
      pedir();
    },
    reiniciarVista() {
      const entera = Math.PI * 2;
      vista.giro -= Math.round((vista.giro - pieza.vista) / entera) * entera; // por el camino corto
      Object.assign(meta, { giro: pieza.vista, elevacion: ELEVACION, zoom: 1 });
      tocar();
      pedir();
    },
    foto(ancho, alto, { sola = false, ...toma } = {}) {
      visible = false;
      cancelAnimationFrame(rayo);
      renderer.setPixelRatio(1);
      renderer.setSize(ancho, alto, false);
      Object.assign(vista, { giro: pieza.vista, elevacion: ELEVACION, zoom: 1 }, toma);
      cama.visible = !sola;
      matFantasma.opacity = sola ? 0.8 : 0.3;
      if (sola) corte.constant = -capa * pieza.altoCapa + 0.01;
      cabezal.grupo.visible = !sola && capa < pieza.capas;
      colocarCamara();
      camara.clearViewOffset();
      camara.aspect = ancho / alto;
      if (sola) {
        // sin cama, la pieza llena el cuadro
        const caja = fantasma!.geometry.boundingBox!;
        const radio = caja.getSize(new THREE.Vector3()).length() / 2;
        const y = (caja.min.y + caja.max.y) / 2;
        const dist = radio / Math.sin(THREE.MathUtils.degToRad(13)) / vista.zoom / Math.min(1, camara.aspect);
        camara.position.set(0, y + dist * Math.sin(vista.elevacion), dist * Math.cos(vista.elevacion));
        camara.lookAt(0, y, 0);
      }
      camara.updateProjectionMatrix();
      renderer.render(mundo, camara);
      return canvas.toDataURL("image/webp", 0.86);
    },
    destruir() {
      destruida = true;
      cancelAnimationFrame(rayo);
      medidor.disconnect();
      canvas.removeEventListener("pointerdown", abajo);
      canvas.removeEventListener("pointermove", mover);
      canvas.removeEventListener("pointerup", arriba);
      canvas.removeEventListener("pointercancel", arriba);
      canvas.removeEventListener("wheel", rueda);
      canvas.removeEventListener("webglcontextlost", perder);
      limpiar();
      mundo.traverse((o) => {
        const m = o as THREE.Mesh;
        m.geometry?.dispose();
        (m.material as THREE.Material | undefined)?.dispose();
      });
      for (const m of [matCapa, matCordon, matFantasma, ...matRecientes]) m.dispose();
      mundo.environment?.dispose();
      sombras.material.dispose();
      sombras.destino.dispose();
      renderer.dispose();
    },
  };
}
