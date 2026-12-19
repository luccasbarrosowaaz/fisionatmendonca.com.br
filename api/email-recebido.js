import { Resend } from "resend";
import PostalMime from "postal-mime";
import { importar, daqui, chaveWebhook } from "../lib/webmail.js";

// Recebe o aviso do Resend (evento email.received), guarda no webmail (/email) e encaminha para o Gmail.
// Variáveis na Vercel:
//   RESEND_API_KEY        chave com acesso total (ler os recebidos exige isso)
//   RESEND_WEBHOOK_SECRET segredo do webhook, começa com whsec_
//   EMAIL_REMETENTE       endereço do domínio que aparece como remetente
//   EMAIL_DESTINO         Gmail que recebe as mensagens
const texto = (mensagem, status) => new Response(mensagem, { status, headers: { "Cache-Control": "no-store" } });

export async function POST(request) {
  const { RESEND_API_KEY, RESEND_WEBHOOK_SECRET, EMAIL_REMETENTE, EMAIL_DESTINO } = process.env;
  if (!RESEND_API_KEY || !RESEND_WEBHOOK_SECRET || !EMAIL_REMETENTE || !EMAIL_DESTINO) return texto("Não configurado", 503);
  // Destino no mesmo domínio criaria um ciclo infinito de encaminhamento.
  const dominio = endereco => endereco.split("@").pop().trim().toLowerCase();
  if (dominio(EMAIL_DESTINO) === dominio(EMAIL_REMETENTE)) return texto("Destino inválido", 503);

  const resend = new Resend(RESEND_API_KEY);
  let evento;
  try {
    evento = resend.webhooks.verify({
      payload: await request.text(),
      headers: {
        id: request.headers.get("svix-id") || "",
        timestamp: request.headers.get("svix-timestamp") || "",
        signature: request.headers.get("svix-signature") || ""
      },
      webhookSecret: RESEND_WEBHOOK_SECRET
    });
  } catch {
    return texto("Assinatura inválida", 401);
  }
  if (evento.type !== "email.received") return texto("Ignorado", 200);

  try {
    const id = evento.data.email_id;
    const { data: recebido, error } = await resend.emails.receiving.get(id);
    if (error) throw Error(error.message);
    // A conta do Resend pode ter outros domínios: ignora o que não foi enviado a este.
    if (!daqui(evento.data) && !daqui(recebido)) return texto("Outro domínio", 200);
    // O webmail não pode travar o Gmail: se falhar aqui, a mensagem entra na próxima sincronização.
    await importar(id, { chave: chaveWebhook() }).catch(erro => console.error("Webmail:", erro.message));
    if (!recebido.raw?.download_url) throw Error("Conteúdo original indisponível");
    const original = await fetch(recebido.raw.download_url, { signal: AbortSignal.timeout(20000) });
    if (!original.ok) throw Error("Falha ao baixar o original: " + original.status);
    const email = await PostalMime.parse(await original.arrayBuffer(), { attachmentEncoding: "base64" });

    const autor = email.from?.address || "";
    const nome = (email.from?.name || autor || "Remetente desconhecido").replace(/["<>\\\r\n]/g, "").trim();
    const responder = (email.replyTo || []).map(item => item.address).filter(Boolean);
    const envio = await resend.emails.send({
      from: `"${nome}" <${EMAIL_REMETENTE}>`,
      to: EMAIL_DESTINO,
      // Responder no Gmail vai para quem escreveu, e não para o próprio domínio.
      replyTo: responder.length ? responder : autor || undefined,
      subject: email.subject || "(sem assunto)",
      html: email.html || undefined,
      text: email.text || (email.html ? undefined : "(mensagem sem texto)"),
      attachments: email.attachments.map((anexo, indice) => ({
        filename: anexo.filename || `anexo-${indice + 1}`,
        content: anexo.content,
        contentType: anexo.mimeType,
        contentId: anexo.contentId?.replace(/^<|>$/g, "") || undefined
      }))
    }, { idempotencyKey: "encaminhar-" + id });
    if (envio.error) throw Error(envio.error.message);
    return texto("Encaminhado", 200);
  } catch (erro) {
    // O erro 500 faz o Resend tentar de novo; a chave acima evita mensagem duplicada.
    console.error("Falha ao encaminhar e-mail:", erro.message);
    return texto("Falha ao encaminhar", 500);
  }
}
