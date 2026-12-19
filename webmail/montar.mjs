// Monta a tela do webmail em public/email. Roda sozinho a cada publicação na Vercel.
import { build } from "esbuild";
import { createHash } from "node:crypto";
import { readFile, writeFile } from "node:fs/promises";
const r = await build({ entryPoints: { app: "webmail/main.tsx" }, outdir: "public/email", bundle: true, minify: true, format: "esm", target: "es2020", jsx: "automatic",
  external: ["/font/*"], define: { "process.env.NODE_ENV": '"production"' }, write: false });
const versao = createHash("sha256");
for (const f of r.outputFiles) { versao.update(f.contents); await writeFile(f.path, f.contents); }
await writeFile("public/email/index.html", (await readFile("webmail/index.html", "utf8")).replaceAll("VERSAO", versao.digest("hex").slice(0, 12)));
