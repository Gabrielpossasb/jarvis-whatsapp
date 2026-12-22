// Grava o vídeo da demonstração do README: manda um comprovante FICTÍCIO
// (docs/demo/comprovante-exemplo.png) no chat e mostra o gasto aparecendo.
//
// Uso (dentro de jarvis-web/):
//   npm run demo:login     1ª vez: abre o Chrome para você entrar no app.
//                          A sessão fica salva em .demo-perfil/ (fora do git).
//   npm run demo:gravar    grava docs/demo/demo.webm  (celular, 390x844)
//   npm run demo:gravar -- --desktop   grava em tela de computador
//
// ATENÇÃO: o app fala com o Supabase de produção. O comprovante vira um gasto
// de verdade; apague-o na aba Gastos depois da gravação.

import { chromium } from "@playwright/test";
import { spawn } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const aqui = path.dirname(fileURLToPath(import.meta.url));
const web = path.resolve(aqui, "..");
const saida = path.resolve(web, "..", "docs", "demo");
const perfil = path.join(web, ".demo-perfil");
const comprovante = path.join(saida, "comprovante-exemplo.png");
const URL = "http://localhost:5173";

const soLogin = process.argv.includes("--login");
const desktop = process.argv.includes("--desktop");
const viewport = desktop ? { width: 1100, height: 700 } : { width: 390, height: 844 };

const pausa = (ms) => new Promise((r) => setTimeout(r, ms));

async function servidorNoAr() {
  try { return (await fetch(URL)).ok; } catch { return false; }
}

async function garantirServidor() {
  if (await servidorNoAr()) return null;
  console.log("Subindo o servidor de desenvolvimento...");
  const proc = spawn("npm", ["run", "dev"], { cwd: web, shell: true, stdio: "ignore" });
  for (let i = 0; i < 60; i++) {
    if (await servidorNoAr()) return proc;
    await pausa(1000);
  }
  proc.kill();
  throw new Error("O servidor não respondeu em 60s. Rode `npm run dev` e tente de novo.");
}

function encerrar(proc) {
  if (!proc) return;
  // No Windows o npm cria processos filhos; taskkill derruba a árvore.
  if (process.platform === "win32") spawn("taskkill", ["/pid", String(proc.pid), "/T", "/F"]);
  else proc.kill();
}

async function aguardarResposta(page) {
  const digitando = page.locator(".animate-bounce").first();
  await digitando.waitFor({ state: "attached", timeout: 10_000 }).catch(() => {});
  await digitando.waitFor({ state: "detached", timeout: 90_000 });
}

async function main() {
  if (!fs.existsSync(comprovante)) throw new Error(`Falta ${comprovante}`);
  fs.mkdirSync(saida, { recursive: true });
  const servidor = await garantirServidor();

  try {
    if (soLogin) {
      const ctx = await chromium.launchPersistentContext(perfil, { channel: "chrome", headless: false, viewport });
      const page = ctx.pages()[0] ?? (await ctx.newPage());
      await page.goto(URL);
      console.log("Entre no app na janela que abriu. Eu fecho sozinho quando o chat aparecer.");
      await page.locator("textarea").waitFor({ timeout: 5 * 60_000 });
      await ctx.close();
      console.log("Sessão salva. Agora rode: npm run demo:gravar");
      return;
    }

    const tmp = path.join(saida, "tmp");
    fs.rmSync(tmp, { recursive: true, force: true });
    const ctx = await chromium.launchPersistentContext(perfil, {
      channel: "chrome",
      headless: false,
      viewport,
      recordVideo: { dir: tmp, size: viewport },
    });
    const page = ctx.pages()[0] ?? (await ctx.newPage());
    await page.goto(URL);

    const caixa = page.locator("textarea");
    try {
      await caixa.waitFor({ timeout: 10_000 });
    } catch {
      await ctx.close();
      throw new Error("Não estou logado. Rode primeiro: npm run demo:login");
    }

    // 1. Chat vazio, com a saudação
    await pausa(1800);

    // 2. Anexa o comprovante e escreve uma legenda curta
    await page.locator('input[type="file"]').setInputFiles(comprovante);
    await pausa(900);
    await caixa.click();
    await caixa.pressSequentially("compras do mercado, no débito", { delay: 55 });
    await pausa(1200);

    // 3. Envia e espera a resposta
    await page.getByRole("button", { name: "Enviar", exact: true }).click();
    await aguardarResposta(page);
    await pausa(3500);

    // 4. Se o JARVIS pediu confirmação, confirma
    const confirmar = page.getByRole("button", { name: /^(sim|confirmar|ok|salvar)/i }).first();
    if (await confirmar.isVisible().catch(() => false)) {
      await pausa(800);
      await confirmar.click();
      await aguardarResposta(page);
      await pausa(3000);
    }

    const respostas = await page.locator(".bg-cinza-850").allInnerTexts();
    console.log("Última resposta do JARVIS:\n", respostas.at(-1));

    // 5. Mostra o gasto na lista e no financeiro
    await page.evaluate(() => { location.hash = "#/gastos"; });
    await pausa(3500);
    await page.evaluate(() => { location.hash = "#/financeiro"; });
    await pausa(3500);

    const video = page.video();
    await ctx.close();
    const destino = path.join(saida, "demo.webm");
    await video.saveAs(destino);
    fs.rmSync(tmp, { recursive: true, force: true });
    console.log(`\nVídeo salvo em ${destino}`);
    console.log("Lembrete: apague o gasto de teste na aba Gastos.");
  } finally {
    encerrar(servidor);
  }
}

main().catch((e) => { console.error("\n" + e.message); process.exit(1); });
