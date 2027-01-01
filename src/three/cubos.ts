// Fondo de cubos de la web principal (components/effects/cubefield), sin
// react-three-fiber: un campo de prismas que ondula solo y con el scroll, y que
// se levanta y se enciende en cobre alrededor del cursor. Todo es una sola malla
// repetida (una llamada de dibujo). Si la marca cambia allá, se actualiza aquí.
import * as THREE from "three";
import { RoomEnvironment } from "three/addons/environments/RoomEnvironment.js";

const PASO = 0.7;
const LADO = 0.62;
/** Giro fijo: las filas corren en diagonal. */
const GIRO = -0.55;
const CAMARA = new THREE.Vector3(0, 14, 12);
const MIRA = new THREE.Vector3(0, 0, -2);

/** Misma «ciudad» en cada visita. */
function azar(i: number) {
  const s = Math.sin(i * 127.1 + 311.7) * 43758.5453;
  return s - Math.floor(s);
}

/** Dibuja el fondo en el lienzo y devuelve cómo apagarlo. */
export function crearCubos(lienzo: HTMLCanvasElement, alFallar: () => void): () => void {
  const renderer = new THREE.WebGLRenderer({ canvas: lienzo, antialias: false, alpha: true, powerPreference: "high-performance" });
  renderer.toneMapping = THREE.ACESFilmicToneMapping;

  const css = getComputedStyle(document.documentElement);
  const color = (nombre: string) => css.getPropertyValue(nombre).trim();
  const luzCobre = color("--luz");

  const escena = new THREE.Scene();
  escena.fog = new THREE.Fog(color("--obsidiana"), 14, 34);
  const pmrem = new THREE.PMREMGenerator(renderer);
  const entorno = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;
  pmrem.dispose();
  escena.environment = entorno;

  const principal = new THREE.DirectionalLight("#ffe9d6", 1.4);
  principal.position.set(-6, 10, 4);
  const contra = new THREE.DirectionalLight(color("--cobre"), 0.7);
  contra.position.set(8, 4, -6);
  const cursor = new THREE.PointLight(luzCobre, 0, 7, 2);
  escena.add(new THREE.AmbientLight("#ffffff", 0.25), principal, contra, cursor);

  const camara = new THREE.PerspectiveCamera(40, 1, 0.1, 80);
  camara.position.copy(CAMARA);
  camara.lookAt(MIRA);

  const material = new THREE.MeshStandardMaterial({ color: "#2b2420", metalness: 0.8, roughness: 0.34, envMapIntensity: 0.45 });
  const brillo = { value: new THREE.Color(luzCobre) };
  // aGlow suma emisión cobre a cada cubo; la cara de arriba brilla más que los lados.
  material.onBeforeCompile = (s) => {
    s.uniforms.uGlowColor = brillo;
    s.vertexShader = s.vertexShader
      .replace("#include <common>", "#include <common>\nattribute float aGlow;\nvarying float vGlow;")
      .replace("#include <begin_vertex>", "#include <begin_vertex>\nvGlow = aGlow;");
    s.fragmentShader = s.fragmentShader
      .replace("#include <common>", "#include <common>\nuniform vec3 uGlowColor;\nvarying float vGlow;")
      .replace(
        "#include <emissivemap_fragment>",
        "#include <emissivemap_fragment>\n" +
          "float topFace = max(dot(normal, normalize((viewMatrix * vec4(0.0, 1.0, 0.0, 0.0)).xyz)), 0.0);\n" +
          "totalEmissiveRadiance += uGlowColor * vGlow * (0.3 + 0.7 * topFace);",
      );
  };

  let malla: THREE.InstancedMesh | null = null;
  let x = new Float32Array(0);
  let z = new Float32Array(0);
  let base = new Float32Array(0);
  let encendido = new Float32Array(0);
  let alto = new Float32Array(0);
  let glow = new Float32Array(0);
  let campo = "";

  const soltarMalla = () => {
    if (!malla) return;
    escena.remove(malla);
    malla.geometry.dispose();
    malla.dispose();
    malla = null;
  };

  // Solo se crean los cubos que pueden verse desde la cámara.
  const armar = () => {
    const ancho = window.innerWidth;
    const altura = window.innerHeight;
    const compacto = ancho <= 760;
    // menos píxeles: es un fondo detrás de un velo y comparte la tarjeta con la impresora
    renderer.setPixelRatio(Math.min(window.devicePixelRatio, 0.75));
    renderer.setSize(ancho, altura, false);
    camara.fov = compacto ? 52 : 40;
    camara.aspect = ancho / Math.max(1, altura);
    camara.updateProjectionMatrix();
    camara.updateMatrixWorld();

    // un cambio pequeño de tamaño (la barra del navegador en el celular) no rehace el campo
    const clave = `${compacto}:${Math.round(camara.aspect * 4)}`;
    if (clave === campo) return;
    campo = clave;

    const n = compacto ? 38 : 60;
    const v = new THREE.Vector3();
    const cos = Math.cos(GIRO);
    const sin = Math.sin(GIRO);
    const celdas: [number, number, number][] = [];
    for (let i = 0; i < n * n; i++) {
      const cx = ((i % n) - (n - 1) / 2) * PASO;
      const cz = (Math.floor(i / n) - (n - 1) / 2) * PASO;
      const visible = [0, 3].some((h) => {
        v.set(cx * cos + cz * sin, h, -cx * sin + cz * cos);
        if (v.distanceTo(CAMARA) > 36) return false;
        v.project(camara);
        return v.z < 1 && Math.abs(v.x) < 1.45 && Math.abs(v.y) < 1.35;
      });
      if (visible) celdas.push([i, cx, cz]);
    }

    x = Float32Array.from(celdas, (c) => c[1]);
    z = Float32Array.from(celdas, (c) => c[2]);
    base = Float32Array.from(celdas, (c) => azar(c[0]) * 0.3);
    encendido = Float32Array.from(celdas, (c) => (azar(c[0] + 991) > 0.965 ? 1 : 0));
    alto = new Float32Array(celdas.length).fill(0.4);
    glow = new Float32Array(celdas.length);

    soltarMalla();
    const geometria = new THREE.BoxGeometry(LADO, 1, LADO);
    geometria.translate(0, 0.5, 0); // la base queda en y=0: escalar en Y lo «levanta»
    const atributo = new THREE.InstancedBufferAttribute(new Float32Array(celdas.length), 1);
    atributo.setUsage(THREE.DynamicDrawUsage);
    geometria.setAttribute("aGlow", atributo);
    malla = new THREE.InstancedMesh(geometria, material, celdas.length);
    malla.frustumCulled = false;
    escena.add(malla);
  };

  // El lienzo está detrás del contenido: el puntero se escucha en la ventana.
  const ndc = new THREE.Vector2(0, -0.2);
  let activo = false;
  let ultimaEntrada = 0;
  const alMover = (e: PointerEvent) => {
    if (e.pointerType === "touch") return;
    ndc.set((e.clientX / window.innerWidth) * 2 - 1, -(e.clientY / window.innerHeight) * 2 + 1);
    activo = true;
    ultimaEntrada = performance.now();
  };
  const alSalir = (e: MouseEvent) => {
    if (!e.relatedTarget) activo = false;
  };
  const alDesplazar = () => (ultimaEntrada = performance.now());

  const rayo = new THREE.Raycaster();
  const suelo = new THREE.Plane(new THREE.Vector3(0, 1, 0), 0);
  const punto = new THREE.Vector3();
  const raton = new THREE.Vector3(0, 0, 3);
  let scroll = window.scrollY;
  let energia = 0;
  let presencia = 0;

  const dibujar = (t: number, dt: number) => {
    if (!malla) return;
    // scroll suavizado y «energía» según lo rápido que se desliza
    const antes = scroll;
    scroll += (window.scrollY - scroll) * (1 - Math.exp(-dt * 6));
    energia += (Math.min(Math.abs(scroll - antes) / Math.max(dt, 1e-3) / 1800, 1) - energia) * (1 - Math.exp(-dt * 3));
    const fase = scroll * 0.0032;

    rayo.setFromCamera(ndc, camara);
    if (rayo.ray.intersectPlane(suelo, punto)) raton.lerp(punto, 1 - Math.exp(-dt * 10));
    presencia += ((activo ? 1 : 0) - presencia) * (1 - Math.exp(-dt * 4));
    cursor.position.set(raton.x, 2.2, raton.z);
    cursor.intensity = 12 * presencia;

    malla.rotation.y = GIRO + Math.sin(scroll * 0.00035) * 0.12;
    const amplitud = 0.45 + energia * 0.9;
    const k = 1 - Math.exp(-dt * 7);
    const m = malla.instanceMatrix.array as Float32Array;
    const atributo = malla.geometry.getAttribute("aGlow") as THREE.InstancedBufferAttribute;
    const g = atributo.array as Float32Array;
    const sigma2 = 2 * 1.8 * 1.8;
    // el cursor se compara en el espacio del campo, que está girado
    const cos = Math.cos(-malla.rotation.y);
    const sin = Math.sin(-malla.rotation.y);
    const mx = raton.x * cos - raton.z * sin;
    const mz = raton.x * sin + raton.z * cos;

    for (let i = 0; i < x.length; i++) {
      const xi = x[i];
      const zi = z[i];
      const o1 = Math.sin(xi * 0.6 + t * 0.5 + fase);
      const o2 = Math.cos(zi * 0.5 - t * 0.35 + fase * 1.6);
      const o3 = Math.sin((xi + zi) * 0.28 - fase * 0.8);
      const d2 = (xi - mx) ** 2 + (zi - mz) ** 2;
      const cerca = presencia > 0.001 && d2 < sigma2 * 5 ? Math.exp(-d2 / sigma2) * presencia : 0;
      const pulso = encendido[i] * (0.22 + 0.18 * Math.sin(t * 1.4 + i));

      const h = 0.18 + base[i] + (o1 * o2 * 0.5 + 0.5) * amplitud + (o3 * 0.5 + 0.5) * 0.22 + cerca * 1.3 + encendido[i] * 0.35;
      const b = cerca * 0.75 + pulso + energia * 0.2 * (o1 * 0.5 + 0.5) * (encendido[i] + 0.15);
      alto[i] += (h - alto[i]) * k;
      glow[i] += (b - glow[i]) * k;

      // matriz por columnas: solo escala en Y y traslación
      const o = i * 16;
      m[o] = m[o + 10] = m[o + 15] = 1;
      m[o + 5] = alto[i];
      m[o + 12] = xi;
      m[o + 14] = zi;
      g[i] = glow[i];
    }
    malla.instanceMatrix.needsUpdate = true;
    atributo.needsUpdate = true;
    renderer.render(escena, camara);
  };

  // 30 fps con ratón o scroll y 20 en reposo, donde el oleaje es tan lento que
  // no se nota. Si tras arrancar la página no llega a ~24 fps, se apaga.
  let cuadro = 0;
  let inicio = 0;
  let previo = 0;
  let dibujado = 0;
  let muestras: number[] | null = [];
  const bucle = (ahora: number) => {
    cuadro = requestAnimationFrame(bucle);
    inicio ||= ahora;
    const t = (ahora - inicio) / 1000;
    const paso = (ahora - (previo || ahora)) / 1000;
    previo = ahora;
    if (muestras && t > 1.5 && t < 5.5) muestras.push(paso);
    else if (muestras && t >= 5.5) {
      muestras.sort((a, b) => a - b);
      // la mediana: unas trabas sueltas no deben apagar el fondo
      if (muestras.length > 10 && muestras[Math.floor(muestras.length / 2)] > 1 / 24) return alFallar();
      muestras = null;
    }
    const ocupado = t < 6 || ahora - ultimaEntrada < 1500;
    if (ahora - dibujado < (ocupado ? 31 : 47)) return;
    dibujar(t, Math.min((ahora - (dibujado || ahora)) / 1000, 0.05));
    dibujado = ahora;
  };

  const perdido = (e: Event) => {
    e.preventDefault();
    alFallar();
  };
  lienzo.addEventListener("webglcontextlost", perdido);
  window.addEventListener("pointermove", alMover, { passive: true });
  document.addEventListener("mouseout", alSalir);
  window.addEventListener("scroll", alDesplazar, { passive: true });
  window.addEventListener("resize", armar);
  armar();
  cuadro = requestAnimationFrame(bucle);

  return () => {
    cancelAnimationFrame(cuadro);
    lienzo.removeEventListener("webglcontextlost", perdido);
    window.removeEventListener("pointermove", alMover);
    document.removeEventListener("mouseout", alSalir);
    window.removeEventListener("scroll", alDesplazar);
    window.removeEventListener("resize", armar);
    soltarMalla();
    material.dispose();
    entorno.dispose();
    renderer.dispose();
  };
}
