// Renderiza las piezas de ejemplo a WebP con el Chrome instalado.
import { writeFile } from "node:fs/promises";
import { chromium } from "playwright-core";
import { createServer } from "vite";

const server = await createServer({ configFile: false, server: { port: 3099 }, logLevel: "warn" });
await server.listen();
const navegador = await chromium.launch({
  channel: "chrome",
  // en Windows usa la tarjeta gráfica; en otros sistemas dibuja por software
  args: process.platform === "win32" ? ["--use-angle=d3d11", "--ignore-gpu-blocklist"] : ["--use-angle=swiftshader", "--enable-unsafe-swiftshader"],
});
try {
  const pagina = await navegador.newPage({ viewport: { width: 960, height: 720 } });
  pagina.on("pageerror", (e) => console.error(e.message));
  await pagina.goto("http://localhost:3099/tools/render.html");
  await pagina.waitForFunction(() => "render" in window, null, { timeout: 30_000 });
  const guardar = async (archivo, ...args) => {
    const url = await pagina.evaluate((a) => window.render(...a), args);
    await writeFile(archivo, Buffer.from(url.split(",")[1], "base64"));
    console.log(archivo);
  };
  // Los reflejos solo cambian si se edita tools/entorno.ts: npm run piezas -- --entorno
  if (process.argv.includes("--entorno")) {
    const url = await pagina.evaluate(() => window.hornearEntorno());
    await writeFile("src/three/entorno.png", Buffer.from(url.split(",")[1], "base64"));
    console.log("src/three/entorno.png");
    await pagina.reload();
    await pagina.waitForFunction(() => "render" in window);
  }
  await pagina.evaluate(() => window.lista());
  const dir = "public/piezas/";
  for (const id of ["tecla", "engranaje", "soporte", "maceta", "organizador", "gato"]) await guardar(`${dir}${id}.webp`, id, 1, 960, 720);
  // Fichas del catálogo: otros ángulos de cada producto.
  for (const id of ["tecla", "maceta", "organizador", "engranaje", "soporte", "gato"]) {
    await guardar(`${dir}${id}-arriba.webp`, id, 1, 960, 720, { elevacion: 1.4, zoom: 1.15 });
    await guardar(`${dir}${id}-detalle.webp`, id, 1, 960, 720, { elevacion: 0.3, giro: 1.1, zoom: 1.7 });
  }
  // Recortes sin fondo para Servicios y Proceso. «-malla» es el modelo digital desde la misma cámara.
  const sola = { sola: true };
  for (const [id, toma] of [["tecla", {}], ["organizador", {}], ["maceta", { elevacion: 0.42 }], ["soporte", { elevacion: 0.5 }], ["gato", { elevacion: 1 }]])
    await guardar(`${dir}recorte-${id}.webp`, id, 1, 640, 560, { ...sola, ...toma });
  for (const [id, toma] of [["maceta", { elevacion: 0.42 }], ["soporte", { elevacion: 0.5 }]])
    await guardar(`${dir}recorte-${id}-malla.webp`, id, 0, 640, 560, { ...sola, ...toma });
  await guardar(`${dir}recorte-engranaje.webp`, "engranaje", 1, 480, 480, { ...sola, elevacion: 1.5707, giro: 0, zoom: 1.04 });
} catch (e) {
  console.error(e);
  process.exitCode = 1;
} finally {
  // Chrome a veces no termina de cerrar cuando usó la tarjeta gráfica
  await Promise.race([navegador.close(), new Promise((ok) => setTimeout(ok, 4000))]);
  await server.close();
}
process.exit(process.exitCode ?? 0);
