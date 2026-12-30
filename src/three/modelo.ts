// Muestra un archivo STL o GLB subido por el equipo. Es independiente del visor
// de impresión: aquí la pieza ya viene hecha y solo se gira. Dibuja al mover.
import { AmbientLight, Box3, Color, DirectionalLight, Group, LoadingManager, Material, Mesh, MeshStandardMaterial, PerspectiveCamera, Scene, Texture, Vector3, WebGLRenderer } from "three";
import { OrbitControls } from "three/addons/controls/OrbitControls.js";
import type { Formato3D } from "../../shared/catalogo";

export interface EscenaModelo {
  girar(rad: number): void;
  inclinar(rad: number): void;
  acercar(f: number): void;
  centrar(): void;
  destruir(): void;
}

async function leer(datos: ArrayBuffer, formato: Formato3D): Promise<Group> {
  const grupo = new Group();
  if (formato === "stl") {
    const { STLLoader } = await import("three/addons/loaders/STLLoader.js");
    const geo = new STLLoader().parse(datos);
    geo.computeVertexNormals();
    const malla = new Mesh(geo, new MeshStandardMaterial({ color: 0xb87333, roughness: 0.55, metalness: 0.15 }));
    malla.rotation.x = -Math.PI / 2; // los STL de impresión tienen Z hacia arriba
    grupo.add(malla);
  } else {
    const { GLTFLoader } = await import("three/addons/loaders/GLTFLoader.js");
    // el archivo no puede pedir recursos a otros sitios
    const gestor = new LoadingManager().setURLModifier((u) => (/^(blob|data):/.test(u) ? u : "data:,"));
    grupo.add((await new GLTFLoader(gestor).parseAsync(datos, "")).scene);
  }
  return grupo;
}

export async function abrirModelo(canvas: HTMLCanvasElement, datos: ArrayBuffer, formato: Formato3D, alPerder: () => void): Promise<EscenaModelo> {
  const pieza = await leer(datos, formato);
  const caja = new Box3().setFromObject(pieza);
  const radio = caja.getSize(new Vector3()).length() / 2;
  if (!(radio > 0) || !Number.isFinite(radio)) throw new Error("El modelo está vacío");
  pieza.position.sub(caja.getCenter(new Vector3()));
  const centrada = new Group().add(pieza);
  centrada.scale.setScalar(1 / radio);

  const render = new WebGLRenderer({ canvas, antialias: true, alpha: true, powerPreference: "low-power" });
  render.setPixelRatio(Math.min(devicePixelRatio, 1.75));
  const escena = new Scene();
  const clave = new DirectionalLight(new Color("#ffe2c4"), 3.2);
  clave.position.set(2, 3, 2.5);
  const contra = new DirectionalLight(new Color("#ff9d45"), 1.6);
  contra.position.set(-3, 1, -2);
  escena.add(centrada, clave, contra, new AmbientLight(new Color("#fff2e6"), 1.1));
  const camara = new PerspectiveCamera(35, 4 / 3, 0.05, 50);
  const mando = new OrbitControls(camara, canvas);
  mando.enablePan = false;
  mando.minDistance = 1.6;
  mando.maxDistance = 9;
  canvas.style.touchAction = "pan-y"; // en el celular la página se puede seguir bajando

  let pendiente = 0;
  const dibujar = () => {
    pendiente ||= requestAnimationFrame(() => {
      pendiente = 0;
      render.render(escena, camara);
    });
  };
  const ajustar = () => {
    const { clientWidth: w, clientHeight: h } = canvas;
    if (!w || !h) return;
    render.setSize(w, h, false);
    camara.aspect = w / h;
    camara.updateProjectionMatrix();
    dibujar();
  };
  const centrar = () => {
    camara.position.set(2.2, 1.5, 3);
    mando.target.set(0, 0, 0);
    mando.update();
    dibujar();
  };
  mando.addEventListener("change", dibujar);
  const medir = new ResizeObserver(ajustar);
  medir.observe(canvas);
  const perder = (e: Event) => {
    e.preventDefault();
    alPerder();
  };
  canvas.addEventListener("webglcontextlost", perder);
  const mover = (cambio: (d: Vector3) => void) => {
    cambio(camara.position);
    mando.update();
    dibujar();
  };
  ajustar();
  centrar();
  return {
    girar: (rad) => mover((d) => d.applyAxisAngle(new Vector3(0, 1, 0), rad)),
    inclinar: (rad) => mover((d) => {
      const eje = new Vector3(d.z, 0, -d.x).normalize();
      const alto = Math.asin(d.y / d.length());
      d.applyAxisAngle(eje, -(Math.max(-1.4, Math.min(1.4, alto + rad)) - alto));
    }),
    acercar: (f) => mover((d) => d.setLength(Math.max(1.6, Math.min(9, d.length() / f)))),
    centrar,
    destruir() {
      cancelAnimationFrame(pendiente);
      medir.disconnect();
      canvas.removeEventListener("webglcontextlost", perder);
      mando.dispose();
      pieza.traverse((o) => {
        if (!(o instanceof Mesh)) return;
        o.geometry.dispose();
        for (const m of [o.material].flat() as Material[]) {
          for (const v of Object.values(m)) if (v instanceof Texture) v.dispose();
          m.dispose();
        }
      });
      render.dispose();
      render.forceContextLoss();
    },
  };
}
