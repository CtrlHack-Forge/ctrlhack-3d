// Renderiza las piezas de ejemplo a WebP con el Chrome instalado.
import { writeFile } from "node:fs/promises";
import { chromium } from "playwright-core";
import { createServer } from "vite";

const server = await createServer({ configFile: false, server: { port: 3099 }, logLevel: "warn" });
await server.listen();
const navegador = await chromium.launch({ channel: "chrome", args: ["--use-angle=swiftshader", "--enable-unsafe-swiftshader"] });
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
  for (const id of ["tecla", "engranaje", "soporte", "maceta", "organizador"]) await guardar(`public/piezas/${id}.webp`, id, 1, 960, 720);
  if (process.argv[2]) await guardar(process.argv[2], "tecla", 0.6, 960, 720);
} finally {
  await navegador.close();
  await server.close();
}
