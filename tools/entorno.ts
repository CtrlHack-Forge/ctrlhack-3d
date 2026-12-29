// Genera los reflejos de la escena como imagen (src/three/entorno.png).
import * as THREE from "three";
import { BRILLO_ENTORNO, NIVELES_ENTORNO } from "../src/three/maquina";

/** Sala con tres paneles de luz, ya difuminada para cada nivel de rugosidad. */
function crearEntorno(renderer: THREE.WebGLRenderer) {
  const sala = new THREE.Scene();
  sala.background = new THREE.Color("#0d0907");
  const panel = (color: string, fuerza: number, w: number, h: number, x: number, y: number, z: number) => {
    const m = new THREE.Mesh(
      new THREE.PlaneGeometry(w, h),
      new THREE.MeshBasicMaterial({ color: new THREE.Color(color).multiplyScalar(fuerza), side: THREE.DoubleSide }),
    );
    m.position.set(x, y, z);
    m.lookAt(0, 0, 0);
    sala.add(m);
  };
  panel("#fff0e0", 7, 5, 3, -4, 5, 3);
  panel("#ff9d45", 5, 2, 6, 6, 2, -3);
  panel("#ffdab9", 2, 8, 1, 0, 1.5, 7);
  const pmrem = new THREE.PMREMGenerator(renderer);
  const destino = pmrem.fromScene(sala, 0.05);
  pmrem.dispose();
  sala.traverse((o) => {
    if (o instanceof THREE.Mesh) {
      o.geometry.dispose();
      (o.material as THREE.Material).dispose();
    }
  });
  return destino;
}

export function hornearEntorno() {
  const renderer = new THREE.WebGLRenderer();
  const gl = renderer.getContext() as WebGL2RenderingContext;
  const destino = crearEntorno(renderer);
  const textura = (renderer.properties.get(destino.texture) as { __webglTexture: WebGLTexture }).__webglTexture;
  const alto = NIVELES_ENTORNO[0];
  const lienzo = Object.assign(document.createElement("canvas"), { width: NIVELES_ENTORNO.reduce((s, n) => s + n, 0), height: alto * 6 });
  const ctx = lienzo.getContext("2d")!;
  const color = new THREE.Color();
  gl.bindFramebuffer(gl.FRAMEBUFFER, gl.createFramebuffer());
  let x = 0;
  NIVELES_ENTORNO.forEach((lado, i) => {
    const nivel = Math.log2(destino.width / NIVELES_ENTORNO[0]) + i;
    for (let cara = 0; cara < 6; cara++) {
      gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_CUBE_MAP_POSITIVE_X + cara, textura, nivel);
      const crudo = new Float32Array(lado * lado * 4);
      gl.readPixels(0, 0, lado, lado, gl.RGBA, gl.FLOAT, crudo);
      const img = ctx.createImageData(lado, lado);
      for (let p = 0; p < lado * lado; p++) {
        const [r, g, b] = [0, 1, 2].map((k) => Math.min(1, crudo[p * 4 + k] / BRILLO_ENTORNO));
        color.setRGB(r, g, b).convertLinearToSRGB();
        // Three.js lee en espejo los cubos hechos con imágenes: se guarda ya reflejado
        const q = Math.floor(p / lado) * lado + (lado - 1 - (p % lado));
        img.data.set([color.r * 255 + 0.5, color.g * 255 + 0.5, color.b * 255 + 0.5, 255], q * 4);
      }
      ctx.putImageData(img, x, (cara < 2 ? 1 - cara : cara) * alto);
    }
    x += lado;
  });
  const error = gl.getError();
  if (error) throw new Error(`WebGL ${error}`);
  return lienzo.toDataURL("image/png");
}
