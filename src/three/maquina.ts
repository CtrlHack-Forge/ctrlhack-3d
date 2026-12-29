// La impresora: cama, cabezal, guías y luz de taller. Todo con geometría simple.
import * as THREE from "three";
import entornoUrl from "./entorno.png?url";

export const LUZ = new THREE.Color("#ff9d45");
export const MEDIA_CAMA = 2.05;
const ESQUINA = 0.35;

/** Brillo máximo del entorno: la imagen guarda valores de 0 a 1. */
export const BRILLO_ENTORNO = 7;

/** Lado de cada nivel de reflejos guardado en la imagen, del más nítido al más difuso. */
export const NIVELES_ENTORNO = [64, 32, 16, 8];

/**
 * Reflejos del cobre y el latón. Calcularlos en el navegador lo congela varios
 * segundos en equipos modestos, así que vienen hechos (tools/entorno.ts): una
 * columna por nivel y una fila por cara del cubo.
 */
export async function cargarEntorno() {
  const img = await new THREE.ImageLoader().loadAsync(entornoUrl);
  const caras = (lado: number, nivel: number) =>
    Array.from({ length: 6 }, (_, cara) => {
      const c = Object.assign(document.createElement("canvas"), { width: lado, height: lado });
      const [de, x] = [NIVELES_ENTORNO[nivel], NIVELES_ENTORNO.slice(0, nivel).reduce((s, n) => s + n, 0)];
      c.getContext("2d")!.drawImage(img, x, cara * NIVELES_ENTORNO[0], de, de, 0, 0, lado, lado);
      return c;
    });
  const t = new THREE.CubeTexture(caras(256, 0));
  // Los dos primeros niveles (casi espejo) no los usa ningún material: salen del
  // tercero ampliado. El último es relleno, Three.js cuenta uno menos.
  const niveles = [caras(128, 0), ...NIVELES_ENTORNO.map((lado, i) => caras(lado, i)), caras(4, 3)];
  Object.assign(t, { isPMREMTexture: true, mipmaps: niveles.map((image) => ({ image })) });
  t.colorSpace = THREE.SRGBColorSpace;
  t.generateMipmaps = false;
  t.needsUpdate = true;
  return t;
}

/** Cama con la esquina cortada, como los botones de la marca. */
export function crearCama() {
  const L = MEDIA_CAMA;
  const cama = new THREE.Group();
  const v = (x: number, y: number) => new THREE.Vector2(x, y);
  const plano = new THREE.Shape([v(-L + ESQUINA, L), v(L, L), v(L, -L + ESQUINA), v(L - ESQUINA, -L), v(-L, -L), v(-L, L - ESQUINA)]);
  const placa = new THREE.Mesh(
    new THREE.ExtrudeGeometry(plano, { depth: 0.08, bevelThickness: 0.02, bevelSize: 0.02, bevelSegments: 1 }).rotateX(-Math.PI / 2).translate(0, -0.105, 0),
    new THREE.MeshStandardMaterial({ color: "#1b1410", roughness: 0.62, metalness: 0.35 }),
  );
  placa.receiveShadow = true;
  const borde = new THREE.LineLoop(
    new THREE.BufferGeometry().setFromPoints(plano.getPoints().map((p) => new THREE.Vector3(p.x, 0.002, -p.y))),
    new THREE.LineBasicMaterial({ color: "#b87333" }),
  );
  const pts: THREE.Vector3[] = [];
  for (let i = -5; i <= 5; i++) {
    const t = (i / 6) * L;
    const c = Math.max(0, Math.abs(t) - (L - ESQUINA)); // se acorta donde cruza una esquina cortada
    pts.push(new THREE.Vector3(t, 0.002, -L + (t < 0 ? c : 0)), new THREE.Vector3(t, 0.002, L - (t > 0 ? c : 0)));
    pts.push(new THREE.Vector3(-L + (t < 0 ? c : 0), 0.002, t), new THREE.Vector3(L - (t > 0 ? c : 0), 0.002, t));
  }
  const rejilla = new THREE.LineSegments(
    new THREE.BufferGeometry().setFromPoints(pts),
    new THREE.LineBasicMaterial({ color: "#b87333", transparent: true, opacity: 0.17 }),
  );
  cama.add(placa, borde, rejilla);
  return cama;
}

export interface Cabezal {
  grupo: THREE.Group;
  mover(x: number, y: number, z: number): void;
  /** 0 = trabajando, 1 = retirado (sube y se desvanece). */
  retirar(t: number): void;
}

/** Cabezal con disipador y boquilla; con `guias`, también los rieles por donde corre. */
export function crearCabezal(guias: boolean): Cabezal {
  const grupo = new THREE.Group();
  const carro = new THREE.Group();
  const material = (color: string, roughness: number, metalness: number) => new THREE.MeshStandardMaterial({ color, roughness, metalness, transparent: true });
  const laton = material("#e2ab6b", 0.28, 0.85);
  const acero = material("#8d837b", 0.38, 0.8);
  const negro = material("#221b17", 0.55, 0.4);
  const punta = new THREE.MeshStandardMaterial({ color: "#ffb46b", emissive: LUZ, emissiveIntensity: 1.4, transparent: true });
  const mats = [laton, acero, negro, punta];
  const pieza = (g: THREE.BufferGeometry, m: THREE.Material, x: number, y: number, z = 0) => {
    const malla = new THREE.Mesh(g, m);
    malla.position.set(x, y, z);
    malla.castShadow = true;
    return malla;
  };
  carro.add(
    pieza(new THREE.CylinderGeometry(0.05, 0.022, 0.06, 20), punta, 0, 0.03),
    pieza(new THREE.CylinderGeometry(0.12, 0.05, 0.11, 20), laton, 0, 0.115),
    pieza(new THREE.CylinderGeometry(0.14, 0.14, 0.07, 6), laton, 0, 0.205),
    pieza(new THREE.BoxGeometry(0.42, 0.17, 0.3), acero, 0.05, 0.325),
    pieza(new THREE.CylinderGeometry(0.055, 0.055, 0.6, 14), acero, 0, 0.68),
  );
  const aleta = new THREE.CylinderGeometry(0.2, 0.2, 0.028, 24);
  for (let i = 0; i < 6; i++) carro.add(pieza(aleta, i % 2 ? acero : negro, 0, 0.5 + i * 0.062));
  const brillo = new THREE.PointLight(LUZ, 2.2, 2.6, 1.5);
  grupo.add(carro, brillo);

  let viga: THREE.Group | null = null;
  let rieles: THREE.Group | null = null;
  if (guias) {
    const X = MEDIA_CAMA + 0.34;
    viga = new THREE.Group();
    viga.add(pieza(new THREE.BoxGeometry(X * 2, 0.075, 0.075), negro, 0, 0.72, -0.27), pieza(new THREE.BoxGeometry(X * 2, 0.012, 0.012), laton, 0, 0.72, -0.226));
    for (const s of [-1, 1]) viga.add(pieza(new THREE.BoxGeometry(0.2, 0.17, 0.3), acero, s * X, 0.72, -0.27));
    carro.add(pieza(new THREE.BoxGeometry(0.44, 0.34, 0.09), negro, 0, 0.72, -0.2));
    rieles = new THREE.Group();
    for (const s of [-1, 1]) rieles.add(pieza(new THREE.BoxGeometry(0.06, 0.06, MEDIA_CAMA * 2 + 0.5), negro, s * X, 0.72));
    grupo.add(viga, rieles);
  }
  return {
    grupo,
    mover(x, y, z) {
      carro.position.set(x, y, z);
      brillo.position.set(x, y + 0.06, z);
      viga?.position.set(0, y, z);
      rieles?.position.set(0, y, 0);
    },
    retirar(t) {
      grupo.position.y = t * t * 1.1;
      // la luz se apaga pero sigue en la escena: si cambia el número de luces,
      // Three.js recompila todos los materiales y la página se congela
      for (const g of [carro, viga, rieles]) if (g) g.visible = t < 1;
      for (const m of mats) m.opacity = 1 - t;
      brillo.intensity = 2.2 * (1 - t);
    },
  };
}

/** Charco de luz bajo la cama y haz tenue desde arriba: unen la escena al fondo. */
export function crearAtmosfera() {
  const grupo = new THREE.Group();
  const charco = new THREE.Mesh(
    new THREE.CircleGeometry(6.5, 48).rotateX(-Math.PI / 2),
    new THREE.ShaderMaterial({
      transparent: true,
      depthWrite: false,
      uniforms: { c: { value: new THREE.Color("#a8561f") } },
      vertexShader: "varying vec2 v; void main(){ v = position.xz / 6.5; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.); }",
      fragmentShader: "varying vec2 v; uniform vec3 c; void main(){ float r = length(v); float a = pow(max(0., 1. - r), 2.2); gl_FragColor = vec4(c, a * .5); }",
    }),
  );
  charco.position.y = -0.42;
  const haz = new THREE.Mesh(
    new THREE.CylinderGeometry(0.5, 3, 6, 40, 1, true).translate(0, 2.9, 0),
    new THREE.ShaderMaterial({
      transparent: true,
      depthWrite: false,
      side: THREE.DoubleSide,
      blending: THREE.AdditiveBlending,
      uniforms: { c: { value: new THREE.Color("#ffb77a") } },
      vertexShader:
        "varying float h; varying float f; void main(){ h = uv.y; vec3 n = normalize(normalMatrix * normal); vec4 p = modelViewMatrix * vec4(position, 1.); f = abs(dot(n, normalize(-p.xyz))); gl_Position = projectionMatrix * p; }",
      fragmentShader: "varying float h; varying float f; uniform vec3 c; void main(){ float a = pow(f, 2.5) * smoothstep(0., .55, h) * (1. - smoothstep(.7, 1., h)); gl_FragColor = vec4(c, a * .075); }",
    }),
  );
  grupo.add(charco, haz);
  return grupo;
}
