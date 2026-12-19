// Envia à Natalia uma cópia por e-mail do pedido de avaliação feito no site.
// A chave fica só na variável RESEND_API_KEY da Vercel, nunca no código.
const PARA = "natalia.m.fisioterapia@gmail.com";
const DE = "Site Natalia Mendonça <contato@fisionatmendonca.com.br>";
const linha = (valor, limite) => String(valor ?? "").replace(/[\r\n\t]+/g, " ").trim().slice(0, limite);

export default async function handler(req, res) {
  res.setHeader("Cache-Control", "no-store");
  if (req.method !== "POST") return res.status(405).json({ erro: "Método não permitido." });
  let origem = "";
  try { origem = new URL(req.headers.origin).host; } catch {}
  if (!origem || origem !== req.headers.host) return res.status(403).json({ erro: "Origem não permitida." });
  const d = req.body && typeof req.body === "object" ? req.body : {};
  if (d.site) return res.status(200).json({ ok: true }); // campo invisível preenchido: robô
  const nome = linha(d.nome, 80), telefone = linha(d.telefone, 16), email = linha(d.email, 80), interesse = linha(d.interesse, 80);
  if (nome.length < 3 || telefone.replace(/\D/g, "").length < 10 || !interesse || (email && !/^[^\s@<>,;"]+@[^\s@<>,;"]+\.[^\s@<>,;"]+$/.test(email)))
    return res.status(400).json({ erro: "Confira os dados." });
  const chave = process.env.RESEND_API_KEY;
  if (!chave) return res.status(503).json({ erro: "E-mail ainda não configurado." });
  const texto = [
    "Novo pedido de avaliação pelo site.", "",
    `Nome: ${nome}`, `WhatsApp: ${telefone}`, email && `E-mail: ${email}`, `Procura: ${interesse}`,
    `Avaliação: ${linha(d.modalidade, 40)}`, `Melhor período: ${linha(d.periodo, 20)}`,
    d.mensagem && `\nSobre o caso:\n${String(d.mensagem).trim().slice(0, 600)}`
  ].filter(v => v || v === "").join("\n");
  try {
    const r = await fetch("https://api.resend.com/emails", {
      method: "POST",
      headers: { Authorization: `Bearer ${chave}`, "Content-Type": "application/json" },
      body: JSON.stringify({ from: DE, to: [PARA], subject: `Pedido de avaliação: ${nome}`, text: texto, ...(email ? { reply_to: email } : {}) }),
      signal: AbortSignal.timeout(8000)
    });
    if (!r.ok) { console.error("Resend recusou o envio:", r.status); return res.status(502).json({ erro: "Falha no envio." }); }
    return res.status(200).json({ ok: true });
  } catch {
    console.error("Resend não respondeu.");
    return res.status(502).json({ erro: "Falha no envio." });
  }
}
