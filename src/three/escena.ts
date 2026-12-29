// Visor de impresión: muestra la pieza hasta la capa N (material sólido) y el
// resto como líneas del modelo digital. Dibuja solo cuando algo cambia: en
// reposo no consume GPU ni batería.
import * as THREE from "three";
import { PIEZAS, type Pieza, type PiezaId, type Segmento, type Tono } from "./piezas";

const COLOR: Record<Tono, THREE.Color> = {
  cobre: new THREE.Color("#a4541d"),
  marfil: new THREE.Color("#ffe6cf"),
  grafito: new THREE.Color("#2b2522"),
};
const LUZ = new THREE.Color("#ff9d45");
const CAPAS_POR_SEGUNDO = 9;

export interface Escena {
  ponerPieza(id: PiezaId): number;
  ponerCapa(n: number): void;
  imprimir(): void;
  detener(): void;
  activar(visible: boolean): void;
  foto(ancho: number, alto: number): string;
  destruir(): void;
}

interface Opciones {
  alCambiarCapa?: (capa: number) => void;
  alTerminar?: () => void;
  alPerder?: () => void;
}

interface Tramo {
  seg: Segmento;
  malla: THREE.InstancedMesh;
  caliente: THREE.Mesh;
}

export function crearEscena(canvas: HTMLCanvasElement, op: Opciones = {}): Escena {
  const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, alpha: true, preserveDrawingBuffer: false });
  renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
  renderer.localClippingEnabled = true;
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.08;

  const mundo = new THREE.Scene();
  const camara = new THREE.PerspectiveCamera(26, 1, 0.1, 60);
  const mesa = new THREE.Group(); // gira con el arrastre
  mundo.add(mesa);

  mundo.add(new THREE.HemisphereLight("#ffe9d6", "#2a1a10", 1.5));
  const principal = new THREE.DirectionalLight("#fff1e2", 3.4);
  principal.position.set(-3, 5, 4);
  const contra = new THREE.DirectionalLight("#ff9d45", 2.6);
  contra.position.set(4, 2.2, -4);
  mundo.add(principal, contra);

  // Cama de impresión con la esquina cortada, como los botones de la marca.
  const L = 2.05;
  const plano = new THREE.Shape([
    new THREE.Vector2(-L + 0.35, L),
    new THREE.Vector2(L, L),
    new THREE.Vector2(L, -L + 0.35),
    new THREE.Vector2(L - 0.35, -L),
    new THREE.Vector2(-L, -L),
    new THREE.Vector2(-L, L - 0.35),
  ]);
  const camaGeo = new THREE.ExtrudeGeometry(plano, { depth: 0.08, bevelEnabled: false }).rotateX(-Math.PI / 2).translate(0, -0.085, 0);
  const cama = new THREE.Mesh(camaGeo, new THREE.MeshStandardMaterial({ color: "#15100d", roughness: 0.8, metalness: 0.2 }));
  const borde = new THREE.LineLoop(
    new THREE.BufferGeometry().setFromPoints(plano.getPoints().map((p) => new THREE.Vector3(p.x, 0, -p.y))),
    new THREE.LineBasicMaterial({ color: "#b87333" }),
  );
  const rejillaPts: THREE.Vector3[] = [];
  for (let i = -5; i <= 5; i++) {
    const v = (i / 6) * L;
    const c = Math.max(0, Math.abs(v) - (L - 0.35));
    // cada línea se acorta donde cruza una esquina cortada
    rejillaPts.push(new THREE.Vector3(v, 0, -L + (v < 0 ? c : 0)), new THREE.Vector3(v, 0, L - (v > 0 ? c : 0)));
    rejillaPts.push(new THREE.Vector3(-L + (v < 0 ? c : 0), 0, v), new THREE.Vector3(L - (v > 0 ? c : 0), 0, v));
  }
  const rejilla = new THREE.LineSegments(
    new THREE.BufferGeometry().setFromPoints(rejillaPts),
    new THREE.LineBasicMaterial({ color: "#b87333", transparent: true, opacity: 0.2 }),
  );
  mesa.add(cama, borde, rejilla);

  // Boquilla
  const boquilla = new THREE.Group();
  const laton = new THREE.MeshStandardMaterial({ color: "#e0b27c", roughness: 0.35, metalness: 0.5 });
  const acero = new THREE.MeshStandardMaterial({ color: "#6b615a", roughness: 0.5, metalness: 0.4 });
  const punta = new THREE.Mesh(new THREE.CylinderGeometry(0.12, 0.025, 0.17, 24).translate(0, 0.085, 0), laton);
  const tuerca = new THREE.Mesh(new THREE.CylinderGeometry(0.15, 0.15, 0.09, 6).translate(0, 0.215, 0), laton);
  const bloque = new THREE.Mesh(new THREE.BoxGeometry(0.46, 0.2, 0.34).translate(0.05, 0.36, 0), acero);
  const barrel = new THREE.Mesh(new THREE.CylinderGeometry(0.07, 0.07, 0.45, 16).translate(0, 0.68, 0), acero);
  const brillo = new THREE.PointLight(LUZ, 1.6, 2.2, 1.6);
  boquilla.add(punta, tuerca, bloque, barrel, brillo);
  mesa.add(boquilla);

  const matCapa = new THREE.MeshStandardMaterial({ roughness: 0.42, metalness: 0.18 });
  const matCaliente = new THREE.MeshStandardMaterial({ color: "#ff9d45", emissive: LUZ, emissiveIntensity: 0.9, roughness: 0.6 });
  const corte = new THREE.Plane(new THREE.Vector3(0, 1, 0), 0);
  const matFantasma = new THREE.LineBasicMaterial({ color: "#c98a55", transparent: true, opacity: 0.34, clippingPlanes: [corte] });

  let pieza: Pieza = PIEZAS.tecla();
  let tramos: Tramo[] = [];
  let fantasma: THREE.LineSegments | null = null;
  let recorrido: { desde: number; hasta: number; pts: THREE.Vector2[]; seg: Segmento }[] = [];
  let capa = 0; // con decimales mientras imprime
  let ultimaCapa = -1;
  let imprimiendo = false;
  let visible = true;
  let giro = 0;
  let giroVel = 0;
  let arrastrando = false;
  let rayo = 0;
  let antes = 0;
  const m4 = new THREE.Matrix4();
  const quat = new THREE.Quaternion();
  const EJE_Y = new THREE.Vector3(0, 1, 0);

  function matriz(seg: Segmento, c: number) {
    const { escala = 1, giro: g = 0 } = seg.en?.(c / pieza.capas) ?? {};
    return m4.compose(new THREE.Vector3(0, c * pieza.altoCapa, 0), quat.setFromAxisAngle(EJE_Y, g), new THREE.Vector3(escala, 1, escala));
  }

  function limpiar() {
    for (const t of tramos) {
      mesa.remove(t.malla, t.caliente);
      t.malla.geometry.dispose();
      t.malla.dispose();
    }
    if (fantasma) {
      mesa.remove(fantasma);
      fantasma.geometry.dispose();
    }
    tramos = [];
    recorrido = [];
  }

  function ponerPieza(id: PiezaId) {
    limpiar();
    pieza = PIEZAS[id]();
    const h = pieza.altoCapa;
    const guias: THREE.Vector3[] = [];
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
      const caliente = new THREE.Mesh(geo, matCaliente);
      caliente.matrixAutoUpdate = false;
      caliente.visible = false;
      mesa.add(malla, caliente);
      tramos.push({ seg, malla, caliente });

      if (seg.contorno || seg.tono === "marfil") {
        for (const forma of seg.formas) {
          const pts = forma.getPoints(8);
          const en = (p: THREE.Vector2, c: number) => new THREE.Vector3(p.x, 0, -p.y).applyMatrix4(matriz(seg, c));
          const paso = Math.max(3, Math.round(n / 7));
          for (let c = seg.desde; c <= seg.hasta; c = c === seg.hasta ? c + 1 : Math.min(seg.hasta, c + paso))
            for (let i = 0; i < pts.length; i++) guias.push(en(pts[i], c), en(pts[(i + 1) % pts.length], c));
          const cada = Math.max(1, Math.round(pts.length / 16));
          for (let i = 0; i < pts.length; i += cada)
            for (let c = seg.desde; c < seg.hasta; c += paso) guias.push(en(pts[i], c), en(pts[i], Math.min(seg.hasta, c + paso)));
        }
      }
      const guia = seg.formas.flatMap((f) => f.getSpacedPoints(60));
      if (seg.contorno || seg.tono) recorrido.push({ desde: seg.desde, hasta: seg.hasta, pts: guia, seg });
    }
    fantasma = new THREE.LineSegments(new THREE.BufferGeometry().setFromPoints(guias), matFantasma);
    mesa.add(fantasma);
    giro = pieza.vista;
    ultimaCapa = -1;
    aplicarCapa();
    encuadrar();
    return pieza.capas;
  }

  function aplicarCapa() {
    const n = Math.floor(capa);
    const completa = n >= pieza.capas;
    corte.constant = -(n * pieza.altoCapa + 0.004);
    if (fantasma) fantasma.visible = !completa;

    const guia = recorrido.filter((r) => n >= r.desde && n < r.hasta).pop();
    boquilla.visible = !completa && !!guia;
    if (guia) {
      const p = guia.pts[Math.floor((capa % 1) * guia.pts.length) % guia.pts.length];
      boquilla.position.set(p.x, 0, -p.y).applyMatrix4(matriz(guia.seg, n));
      boquilla.position.y += pieza.altoCapa * 1.2;
    }

    if (n === ultimaCapa) return;
    ultimaCapa = n;
    for (const { seg, malla, caliente } of tramos) {
      malla.count = Math.max(0, Math.min(seg.hasta, n) - seg.desde);
      malla.visible = malla.count > 0;
      const recien = !completa && n > seg.desde && n <= seg.hasta;
      caliente.visible = recien;
      if (recien) {
        malla.count -= 1;
        caliente.matrix.copy(matriz(seg, n - 1));
        caliente.matrixWorldNeedsUpdate = true;
      }
    }
    op.alCambiarCapa?.(Math.min(n, pieza.capas));
  }

  function encuadrar() {
    const { clientWidth: w, clientHeight: h } = canvas;
    if (!w || !h) return;
    renderer.setSize(w, h, false);
    camara.aspect = w / h;
    const alto = pieza.capas * pieza.altoCapa;
    const dist = 10.4 * Math.max(1, 1.22 / camara.aspect);
    camara.position.set(0, dist * 0.6 + alto * 0.3, dist * 0.8);
    camara.lookAt(0, alto * 0.42 - 0.28, 0);
    camara.updateProjectionMatrix();
    pedir();
  }

  function dibujar(ahora: number) {
    rayo = 0;
    const dt = Math.min(0.25, (ahora - antes) / 1000);
    antes = ahora;
    let sigue = false;
    if (imprimiendo) {
      capa = Math.min(pieza.capas, capa + dt * CAPAS_POR_SEGUNDO);
      if (!arrastrando) giro += dt * 0.09;
      if (capa >= pieza.capas) {
        imprimiendo = false;
        op.alTerminar?.();
      }
      sigue = true;
    }
    if (!arrastrando && Math.abs(giroVel) > 0.0005) {
      giro += giroVel;
      giroVel *= 0.93;
      sigue = true;
    }
    aplicarCapa();
    mesa.rotation.y = giro;
    renderer.render(mundo, camara);
    if (sigue) pedir();
  }
  function pedir() {
    if (rayo || !visible) return;
    rayo = requestAnimationFrame((t) => {
      if (t - antes > 400) antes = t - 16;
      dibujar(t);
    });
  }

  let x0 = 0;
  const abajo = (e: PointerEvent) => {
    arrastrando = true;
    giroVel = 0;
    x0 = e.clientX;
    canvas.setPointerCapture(e.pointerId);
  };
  const mover = (e: PointerEvent) => {
    if (!arrastrando) return;
    giroVel = (e.clientX - x0) * 0.008;
    giro += giroVel;
    x0 = e.clientX;
    pedir();
  };
  const arriba = () => {
    arrastrando = false;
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
  canvas.addEventListener("webglcontextlost", perder);
  const medidor = new ResizeObserver(encuadrar);
  medidor.observe(canvas);

  return {
    ponerPieza,
    ponerCapa(n) {
      imprimiendo = false;
      capa = Math.max(0, Math.min(pieza.capas, n));
      aplicarCapa();
      pedir();
    },
    imprimir() {
      if (capa >= pieza.capas) capa = 0;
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
    foto(ancho, alto) {
      renderer.setPixelRatio(1);
      renderer.setSize(ancho, alto, false);
      camara.aspect = ancho / alto;
      camara.updateProjectionMatrix();
      mesa.rotation.y = giro;
      renderer.render(mundo, camara);
      return canvas.toDataURL("image/webp", 0.86);
    },
    destruir() {
      cancelAnimationFrame(rayo);
      medidor.disconnect();
      canvas.removeEventListener("pointerdown", abajo);
      canvas.removeEventListener("pointermove", mover);
      canvas.removeEventListener("pointerup", arriba);
      canvas.removeEventListener("pointercancel", arriba);
      canvas.removeEventListener("webglcontextlost", perder);
      limpiar();
      mundo.traverse((o) => {
        const m = o as THREE.Mesh;
        m.geometry?.dispose();
        (m.material as THREE.Material | undefined)?.dispose();
      });
      matCapa.dispose();
      matCaliente.dispose();
      matFantasma.dispose();
      renderer.dispose();
    },
  };
}
