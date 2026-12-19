// Base do webmail: acesso ao banco, arquivos, recebimento e envio pelo Resend.
import { createHmac, randomUUID } from "node:crypto";
import { Resend } from "resend";
import webpush from "web-push";
import { origin as ORIGEM, apiKey as CHAVE_PUBLICA } from "../public/config.js";

export const DOMINIO = "fisionatmendonca.com.br";
export const REMETENTE = "contato@" + DOMINIO;
const PASTA = "nat-mail";

export class Falha extends Error { constructor(mensagem, status = 400) { super(mensagem); this.status = status; } }

let cliente;
export function resend() {
  if (!process.env.RESEND_API_KEY) throw new Falha("O e-mail ainda não foi configurado na Vercel.", 503);
  return cliente ??= new Resend(process.env.RESEND_API_KEY);
}

export async function supabase(caminho, { token, metodo = "POST", corpo, cabecalhos, bruto } = {}) {
  const r = await fetch(ORIGEM + caminho, {
    method: metodo,
    headers: { apikey: CHAVE_PUBLICA, ...(token ? { Authorization: "Bearer " + token } : {}), ...(corpo !== undefined && !bruto ? { "Content-Type": "application/json" } : {}), ...cabecalhos },
    body: corpo === undefined ? undefined : bruto ? corpo : JSON.stringify(corpo),
    signal: AbortSignal.timeout(30000)
  });
  return r;
}
export async function rpc(nome, args = {}, token) {
  const r = await supabase("/rest/v1/rpc/nat_mail_" + nome, { token, corpo: args });
  const texto = await r.text();
  const dados = texto ? JSON.parse(texto) : null;
  if (!r.ok) throw new Falha(r.status === 401 ? "Sessão expirada. Entre novamente." : dados?.message || "Falha no banco.", r.status === 401 || r.status === 403 ? r.status : 400);
  return dados;
}

// Derivada do segredo do webhook: permite gravar o que chega sem ninguém logado.
export const chaveWebhook = () => process.env.RESEND_WEBHOOK_SECRET
  ? createHmac("sha256", process.env.RESEND_WEBHOOK_SECRET).update("nat-webmail").digest("hex") : "";

/* ---------- endereços e textos ---------- */
export function endereco(bruto) {
  const s = String(bruto || "").trim();
  const m = s.match(/^\s*"?([^"<]*?)"?\s*<\s*([^>\s]+@[^>\s]+)\s*>\s*$/);
  if (m) return { nome: m[1].trim() || undefined, email: m[2].toLowerCase() };
  const e = s.match(/([^\s<>,;"]+@[^\s<>,;"]+)/);
  return e ? { email: e[1].toLowerCase() } : null;
}
export const enderecos = lista => (Array.isArray(lista) ? lista : lista ? [lista] : []).map(endereco).filter(Boolean);
export const emailValido = e => /^[^\s@<>(),;:"]+@[^\s@<>(),;:"]+\.[^\s@<>(),;:"]{2,}$/.test(e);
export const formatar = e => e.nome ? `"${e.nome.replace(/["<>\\\r\n]/g, "")}" <${e.email}>` : e.email;
export const trecho = (t, max = 160) => { const s = String(t || "").replace(/\s+/g, " ").trim(); return s.length > max ? s.slice(0, max - 1) + "…" : s; };
export function textoDe(html) {
  return String(html || "").replace(/<(style|script|head)[^>]*>[\s\S]*?<\/\1>/gi, "").replace(/<br\s*\/?>/gi, "\n").replace(/<\/(p|div|li|h[1-6]|tr|blockquote)>/gi, "\n")
    .replace(/<li[^>]*>/gi, "• ").replace(/<[^>]+>/g, "").replace(/&nbsp;/g, " ").replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&quot;/g, '"').replace(/&#39;/g, "'").replace(/&amp;/g, "&")
    .replace(/\n{3,}/g, "\n\n").trim();
}
const cabecalho = (headers, nome) => {
  for (const [k, v] of Object.entries(headers || {})) if (k.toLowerCase() === nome) return Array.isArray(v) ? v.join(" ") : String(v);
  return null;
};

/* ---------- preferências e notificações ---------- */
export const PADRAO = {
  nome: "Natalia Mendonça",
  assinatura: '<p style="margin:0">Natalia Mendonça<br><span style="color:#287c8f">Fisioterapeuta</span><br>WhatsApp <a href="https://wa.me/5511967609999">(11) 96760-9999</a><br><a href="https://fisionatmendonca.com.br">fisionatmendonca.com.br</a></p>',
  enderecos: [REMETENTE]
};
export async function preferencias(token) { return { ...PADRAO, ...(await rpc("config_ler", {}, token)).preferencias }; }

export async function avisarAparelhos(aparelhos, vapid, aviso, { token, chave } = {}) {
  if (!vapid || !aparelhos?.length) return;
  webpush.setVapidDetails("mailto:" + REMETENTE, vapid.publicKey, vapid.privateKey);
  await Promise.all(aparelhos.map(async a => {
    try { await webpush.sendNotification(a, JSON.stringify(aviso), { TTL: 86400, timeout: 8000 }); }
    catch (e) { if (e.statusCode === 404 || e.statusCode === 410) await rpc("push_remover", { p_chave: chave || null, p_endpoint: a.endpoint }, token).catch(() => {}); }
  }));
}

/* ---------- arquivos ---------- */
const rota = caminho => caminho.split("/").map(encodeURIComponent).join("/");
export const nomeSeguro = nome => (nome || "anexo").normalize("NFKD").replace(/[^\w.\-]+/g, "_").replace(/_+/g, "_").slice(-100) || "anexo";
export async function assinarUpload(nome, token) {
  const caminho = `envio/${randomUUID()}/${nomeSeguro(nome)}`;
  const r = await supabase(`/storage/v1/object/upload/sign/${PASTA}/${rota(caminho)}`, { token, corpo: {} });
  if (!r.ok) throw new Falha("Não foi possível preparar o anexo.", 502);
  return { caminho, destino: ORIGEM + "/storage/v1" + (await r.json()).url };
}
async function guardar(caminho, dados, tipo, token) {
  const r = await supabase(`/storage/v1/object/${PASTA}/${rota(caminho)}`, { token, corpo: dados, bruto: true, cabecalhos: { "Content-Type": tipo || "application/octet-stream", "x-upsert": "true" } });
  if (!r.ok) throw new Falha("Não foi possível guardar o anexo.", 502);
}
async function baixar(caminho, token) {
  const r = await supabase(`/storage/v1/object/authenticated/${PASTA}/${rota(caminho)}`, { token, metodo: "GET" });
  return r.ok ? Buffer.from(await r.arrayBuffer()) : null;
}
export async function linkArquivo(caminho, token, baixarComo) {
  const r = await supabase(`/storage/v1/object/sign/${PASTA}/${rota(caminho)}`, { token, corpo: { expiresIn: 300 } });
  if (!r.ok) throw new Falha("Arquivo indisponível.", 404);
  const url = ORIGEM + "/storage/v1" + (await r.json()).signedURL;
  return baixarComo ? url + "&download=" + encodeURIComponent(baixarComo) : url;
}
export async function apagarArquivos(caminhos, token) {
  if (caminhos?.length) await supabase(`/storage/v1/object/${PASTA}`, { token, metodo: "DELETE", corpo: { prefixes: caminhos } }).catch(() => {});
}
/** Busca no Resend o anexo de um e-mail recebido e guarda. Devolve o registro com o caminho. */
export async function garantirAnexo(id, token) {
  const a = await rpc("anexo", { p_id: id }, token);
  if (!a || a.caminho) return a;
  if (!a.resend_anexo_id || !a.resend_id) return null;
  const { data, error } = await resend().emails.receiving.attachments.get({ emailId: a.resend_id, id: a.resend_anexo_id });
  if (error || !data?.download_url) return null;
  const r = await fetch(data.download_url, { signal: AbortSignal.timeout(30000) });
  if (!r.ok) return null;
  a.caminho = `recebido/${a.id}/${nomeSeguro(a.filename)}`;
  await guardar(a.caminho, Buffer.from(await r.arrayBuffer()), a.content_type, token);
  await rpc("anexo_guardado", { p_id: a.id, p_caminho: a.caminho }, token);
  return a;
}

/* ---------- recebimento ---------- */
/** Guarda um e-mail recebido. Usa o login de quem está na tela ou a chave do webhook. */
export async function importar(emailId, { token, chave } = {}) {
  const { data: email, error } = await resend().emails.receiving.get(emailId, { html_format: "cid" });
  if (error || !email) throw new Error("Não foi possível ler o e-mail recebido: " + (error?.message || "sem dados"));
  const de = endereco(email.from) || { email: String(email.from || "") };
  const anexos = (email.attachments || []).map(a => ({
    id: randomUUID(), resend_anexo_id: a.id, filename: a.filename || "anexo", content_type: a.content_type || "application/octet-stream",
    size: a.size || 0, content_id: a.content_id?.replace(/[<>]/g, "") || null, disposition: a.content_disposition || null
  }));
  let html = email.html || null;
  for (const a of anexos) if (html && a.content_id) html = html.split("cid:" + a.content_id).join("/api/mail/anexos/" + a.id);
  const texto = email.text || textoDe(email.html);
  const spam = /^(yes|true)/i.test(cabecalho(email.headers, "x-spam-flag") || "");
  const id = randomUUID(), assunto = email.subject || "(sem assunto)";
  const r = await rpc("importar", {
    p_chave: chave || null,
    p_msg: {
      id, folder: spam ? "spam" : "inbox", resend_id: emailId, message_id: email.message_id || null,
      in_reply_to: cabecalho(email.headers, "in-reply-to"), references_header: cabecalho(email.headers, "references"),
      from_name: de.nome || null, from_email: de.email, to_addrs: enderecos(email.to), cc_addrs: enderecos(email.cc), bcc_addrs: enderecos(email.bcc), reply_to: enderecos(email.reply_to),
      received_for: email.received_for || [], subject: assunto, snippet: trecho(texto), html, text_body: texto, sent_at: email.created_at || new Date().toISOString()
    },
    p_anexos: anexos
  }, token);
  if (r.novo && !spam) await avisarAparelhos(r.aparelhos, r.vapid, { titulo: de.nome || de.email, corpo: `${assunto}\n${trecho(texto, 90)}`, url: "/email?m=" + id, tag: id, badge: r.naoLidas }, { token, chave }).catch(() => {});
  return r.novo;
}
/** Confere no Resend se algo ainda não está na caixa e completa os anexos. */
export async function sincronizar(token, forcar) {
  const conf = await rpc("config_ler", {}, token);
  if (!forcar && Date.now() - (conf.ultimo_sync || 0) < 45000) return 0;
  await rpc("config_salvar", { p_chave: "ultimo_sync", p_valor: Date.now() }, token);
  let novos = 0, after;
  for (let pagina = 0; pagina < 4; pagina++) {
    const { data, error } = await resend().emails.receiving.list(after ? { limit: 50, after } : { limit: 50 });
    if (error) throw new Falha("O Resend não liberou a leitura dos recebidos: " + error.message, 502);
    // A conta do Resend pode ter outros domínios: só entra o que foi enviado a este.
    const todos = data?.data || [];
    const ids = todos.filter(e => daqui(e)).map(e => e.id);
    const conhecidos = new Set(ids.length ? await rpc("conhecidos", { p_ids: ids }, token) : []);
    const faltam = ids.filter(i => !conhecidos.has(i));
    for (const i of faltam) { try { if (await importar(i, { token })) novos++; } catch (e) { console.error("sincronizar", e.message); } }
    if (!data?.has_more || (ids.length && faltam.length < ids.length)) break;
    after = todos.at(-1).id;
  }
  for (const id of await rpc("pendentes", {}, token)) await garantirAnexo(id, token).catch(() => {});
  return novos;
}
export const daqui = e => [...(e.to || []), ...(e.cc || []), ...(e.bcc || []), ...(e.received_for || [])].some(x => endereco(x)?.email.endsWith("@" + DOMINIO));

/* ---------- envio ---------- */
const UUID = /^[0-9a-f-]{36}$/i;
export const uuid = v => typeof v === "string" && UUID.test(v) ? v : null;
const novosAnexos = d => (d.anexos || []).filter(a => /^envio\/[0-9a-f-]{36}\/[\w.\-]+$/i.test(a.url || ""))
  .map(a => ({ filename: String(a.filename || "anexo").slice(0, 200), contentType: a.contentType, size: Number(a.size) || 0, caminho: a.url }));
const remetente = d => (endereco(d.de)?.email || REMETENTE).toLowerCase();

export async function salvarRascunho(d, token) {
  const prefs = await preferencias(token), texto = textoDe(d.html), manter = (d.anexosEncaminhados || []).filter(uuid);
  // Traz o arquivo antes de copiar o registro, para o rascunho não depender da mensagem original.
  for (const id of manter) await garantirAnexo(id, token).catch(() => {});
  return rpc("gravar", {
    p_id: uuid(d.rascunhoId),
    p_msg: { folder: "drafts", status: "draft", from_name: prefs.nome, from_email: remetente(d), subject: d.assunto || "", snippet: trecho(texto), html: d.html || "", text_body: texto,
      in_reply_to: uuid(d.respondendoA), to_addrs: enderecos(d.para), cc_addrs: enderecos(d.cc), bcc_addrs: enderecos(d.cco) },
    p_anexos: novosAnexos(d), p_manter: manter
  }, token);
}
export async function enviar(d, token) {
  const prefs = await preferencias(token);
  const lista = (l, campo) => (l || []).map(b => { const e = endereco(b); if (!e || !emailValido(e.email)) throw new Falha(`Endereço inválido em ${campo}: ${b}`); return e; });
  const para = lista(d.para, "Para"), cc = lista(d.cc, "Cc"), cco = lista(d.cco, "Cco");
  if (!para.length && !cc.length && !cco.length) throw new Falha("Informe pelo menos um destinatário.");
  const de = remetente(d);
  if (!de.endsWith("@" + DOMINIO)) throw new Falha(`O remetente precisa ser um endereço @${DOMINIO}.`);

  const original = uuid(d.respondendoA) ? (await rpc("ler", { p_id: d.respondendoA }, token))?.find(m => m.id === d.respondendoA) : null;
  const anexos = novosAnexos(d), manter = (d.anexosEncaminhados || []).filter(uuid), partes = [];
  const juntar = async (nome, tipo, caminho) => {
    const conteudo = caminho && await baixar(caminho, token);
    if (!conteudo) throw new Falha(`Não encontrei o anexo ${nome}. Anexe novamente.`);
    partes.push({ filename: nome, content: conteudo, contentType: tipo || undefined });
  };
  for (const a of anexos) await juntar(a.filename, a.contentType, a.caminho);
  for (const id of manter) { const a = await garantirAnexo(id, token); await juntar(a?.filename || "anterior", a?.content_type, a?.caminho); }
  if (partes.reduce((n, p) => n + p.content.length, 0) > 28 * 1024 * 1024) throw new Falha("Os anexos passam de 28 MB, o limite de envio. Remova algum arquivo.");

  const messageId = `<${randomUUID()}@${DOMINIO}>`, headers = { "Message-ID": messageId };
  if (original?.message_id) {
    headers["In-Reply-To"] = original.message_id;
    headers.References = [original.references_header, original.message_id].filter(Boolean).join(" ");
  }
  const texto = textoDe(d.html), assunto = d.assunto || "(sem assunto)";
  // Imagens internas citadas só abrem aqui dentro: fora chegariam quebradas.
  const corpo = String(d.html || "").replace(/<img\b[^>]*\/api\/mail\/anexos\/[^>]*>/gi, "");
  const carta = {
    from: formatar({ nome: prefs.nome, email: de }), to: para.length ? para.map(formatar) : [de], cc: cc.length ? cc.map(formatar) : undefined, bcc: cco.length ? cco.map(formatar) : undefined,
    subject: assunto, text: texto, attachments: partes.length ? partes : undefined, headers,
    html: `<!doctype html><html><body style="font-family:Arial,Helvetica,sans-serif;font-size:15px;line-height:1.55;color:#22333a">${corpo}</body></html>`
  };
  let { data, error } = await resend().emails.send(carta), comId = true;
  if (error && /message-id|header/i.test(error.message || "")) {
    const { "Message-ID": _, ...resto } = headers;
    ({ data, error } = await resend().emails.send({ ...carta, headers: resto }));
    comId = false;
  }
  if (error || !data) throw new Falha(/verif/i.test(error?.message || "") ? "O domínio ainda não foi verificado no Resend. Tente mais tarde." : error?.message || "O Resend recusou o envio.");
  const msg = { folder: "sent", status: "sent", resend_id: data.id, message_id: comId ? messageId : null, in_reply_to: headers["In-Reply-To"] || null, references_header: headers.References || null,
    thread_key: original?.thread_key || messageId, from_name: prefs.nome, from_email: de, subject: assunto, snippet: trecho(texto), html: d.html || "", text_body: texto, to_addrs: para, cc_addrs: cc, bcc_addrs: cco };
  try { return { id: await rpc("gravar", { p_id: uuid(d.rascunhoId), p_msg: msg, p_anexos: anexos, p_manter: manter }, token) }; }
  catch (e) { console.error("enviado, mas não gravado:", e.message); return { id: null }; } // já saiu: não pode aparecer como falha e ser reenviado
}
