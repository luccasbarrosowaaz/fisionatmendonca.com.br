// Rotas do webmail (/api/mail/...). O login é o mesmo do painel /admin, mas só entra quem está em nat.mail_usuario.
import { createHash } from "node:crypto";
import webpush from "web-push";
import * as M from "../lib/webmail.js";

const PERMITIDOS = ["natalia.m.fisioterapia@gmail.com", "fisionatmendonca@gmail.com", "luccas@waaz.com.br"];
const json = (dados, status = 200) => new Response(JSON.stringify(dados), { status, headers: { "Content-Type": "application/json; charset=utf-8", "Cache-Control": "no-store" } });
const cookie = (nome, valor, idade) => `${nome}=${valor}; Path=/api/mail; HttpOnly; Secure; SameSite=Lax; Max-Age=${idade}`;
const MES = 60 * 60 * 24 * 30;
const guardarSessao = s => [cookie("nat_mail_a", s.access_token, MES), cookie("nat_mail_r", s.refresh_token, MES)];
const SAIR = [cookie("nat_mail_a", "", 0), cookie("nat_mail_r", "", 0)];
const PASTAS = ["inbox", "starred", "sent", "drafts", "archive", "spam", "trash"];
const MOSTRAVEIS = /^(image\/(png|jpe?g|gif|webp|avif|bmp)|application\/pdf|text\/plain|audio\/|video\/)/i;

const auth = (caminho, corpo, opcoes = {}) => M.supabase("/auth/v1/" + caminho, { corpo, ...opcoes });
const validade = token => { try { return JSON.parse(Buffer.from(token.split(".")[1], "base64url")).exp * 1000; } catch { return 0; } };
async function sessao(req) {
  const c = Object.fromEntries((req.headers.get("cookie") || "").split(/;\s*/).map(p => [p.slice(0, p.indexOf("=")), p.slice(p.indexOf("=") + 1)]));
  if (c.nat_mail_a && validade(c.nat_mail_a) > Date.now() + 60000) return { token: c.nat_mail_a, cookies: [] };
  if (!c.nat_mail_r) return null;
  const r = await auth("token?grant_type=refresh_token", { refresh_token: c.nat_mail_r });
  if (!r.ok) return null;
  const s = await r.json();
  return { token: s.access_token, cookies: guardarSessao(s) };
}
// Registra o hash da chave do webhook e cria as chaves de notificação no primeiro acesso.
async function preparar(token) {
  const conf = await M.rpc("config_ler", {}, token), chave = M.chaveWebhook();
  const hash = chave && createHash("sha256").update(chave).digest("hex");
  if (hash && conf.webhook_hash !== hash) await M.rpc("config_salvar", { p_chave: "webhook_hash", p_valor: hash }, token);
  if (!conf.vapid) await M.rpc("config_salvar", { p_chave: "vapid", p_valor: conf.vapid = webpush.generateVAPIDKeys() }, token);
  return conf;
}
const credenciais = async req => {
  const { email, senha } = await req.json();
  return { email: String(email || "").trim().toLowerCase(), password: String(senha || "") };
};

const livres = {
  async "POST login"(req) {
    const dados = await credenciais(req);
    const r = await auth("token?grant_type=password", dados);
    const s = await r.json().catch(() => ({}));
    if (!r.ok) return json({ erro: s.error_code === "email_not_confirmed" ? "Confirme o cadastro pelo link que enviamos ao seu e-mail." : r.status === 429 ? "Muitas tentativas. Aguarde um pouco." : "E-mail ou senha incorretos." }, 401);
    if (!await M.rpc("acesso", {}, s.access_token)) return json({ erro: "Este e-mail não tem acesso ao webmail." }, 403);
    await preparar(s.access_token).catch(e => console.error("preparar", e.message));
    return [json({ ok: true }), guardarSessao(s)];
  },
  async "DELETE login"() { return [json({ ok: true }), SAIR]; },
  async "POST acesso"(req) {
    const dados = await credenciais(req);
    if (!PERMITIDOS.includes(dados.email)) return json({ erro: "Este e-mail não tem acesso ao webmail." }, 403);
    if (dados.password.length < 10) return json({ erro: "Use uma senha com pelo menos 10 caracteres." }, 400);
    const r = await auth("signup", dados), s = await r.json().catch(() => ({}));
    if (!r.ok) return json({ erro: r.status === 429 ? "Muitos cadastros agora. Tente de novo em alguns minutos." : /already/i.test(s.msg || s.error_code || "") ? "Este e-mail já tem acesso. Use Entrar." : "Não foi possível criar o acesso." }, 400);
    return json({ ok: true });
  }
};

const rotas = {
  async "GET sessao"() { return json({ ok: true }); },
  async "GET config"(_, t) { return json({ ...await M.preferencias(t), dominio: M.DOMINIO, padrao: M.REMETENTE }); },
  async "PUT config"(req, t) {
    const b = await req.json();
    if (b.novaSenha !== undefined) {
      if (String(b.novaSenha).length < 10) return json({ erro: "A nova senha precisa ter pelo menos 10 caracteres." }, 400);
      const { email } = JSON.parse(Buffer.from(t.split(".")[1], "base64url"));
      const r = await auth("token?grant_type=password", { email, password: String(b.senhaAtual || "") });
      if (!r.ok) return json({ erro: "A senha atual não confere." }, 400);
      const s = await r.json(), troca = await auth("user", { password: String(b.novaSenha) }, { token: s.access_token, metodo: "PUT" });
      return troca.ok ? [json({ ok: true }), guardarSessao(s)] : json({ erro: "Não foi possível trocar a senha. Escolha outra." }, 400);
    }
    const atual = await M.preferencias(t);
    const enderecos = [M.REMETENTE, ...(b.enderecos || atual.enderecos).map(e => String(e).trim().toLowerCase())].filter(e => M.emailValido(e) && e.endsWith("@" + M.DOMINIO));
    const novo = { nome: String(b.nome ?? atual.nome).slice(0, 80) || M.PADRAO.nome, assinatura: String(b.assinatura ?? atual.assinatura).slice(0, 20000), enderecos: [...new Set(enderecos)].slice(0, 20) };
    await M.rpc("config_salvar", { p_chave: "preferencias", p_valor: novo }, t);
    return json({ ok: true, ...novo });
  },
  async "GET situacao"(_, t) {
    await M.rpc("contagens", {}, t);
    const { data: avisos, error } = await M.resend().webhooks.list();
    const { data: dominios } = await M.resend().domains.list();
    const aviso = avisos?.data?.find(h => h.endpoint?.endsWith("/api/email-recebido") && /fisionatmendonca/.test(h.endpoint));
    return json({ recebendo: aviso?.status === "enabled", dominio: dominios?.data?.find(d => d.name === M.DOMINIO)?.status || null, erro: error ? "A chave do Resend não permite ler os recebidos. Ela precisa ser de acesso total." : null });
  },
  async "GET contagens"(_, t) { return json(await M.rpc("contagens", {}, t)); },
  async "GET contatos"(_, t, __, url) { return json({ contatos: await M.rpc("contatos", { p_busca: (url.searchParams.get("q") || "").trim().slice(0, 80) }, t) }); },
  async "POST enviar"(req, t) { return json({ ok: true, ...await M.enviar(await req.json(), t) }); },
  async "POST rascunhos"(req, t) { return json({ ok: true, id: await M.salvarRascunho(await req.json(), t) }); },
  async "POST sincronizar"(_, t, __, url) { return json({ ok: true, importados: await M.sincronizar(t, url.searchParams.has("forcar")) }); },
  async "POST upload"(req, t) { return json(await M.assinarUpload(String((await req.json()).nome || ""), t)); },
  async "GET mensagens"(_, t, id, url) {
    if (id) {
      const conversa = M.uuid(id) && await M.rpc("ler", { p_id: id }, t);
      return conversa ? json({ id, conversa }) : json({ erro: "Mensagem não encontrada." }, 404);
    }
    const pasta = url.searchParams.get("pasta"), limite = 50;
    const itens = await M.rpc("lista", { p_pasta: PASTAS.includes(pasta) ? pasta : "inbox", p_busca: (url.searchParams.get("q") || "").trim().slice(0, 120), p_antes: url.searchParams.get("antes") || null, p_limite: limite + 1 }, t);
    const mais = itens.length > limite; itens.length = Math.min(itens.length, limite);
    return json({ itens, cursor: mais ? itens.at(-1).sent_at : null });
  },
  async "PATCH mensagens"(req, t) {
    const { ids, acao, pasta } = await req.json(), lista = (ids || []).filter(M.uuid);
    if (!lista.length) return json({ erro: "Nenhuma mensagem selecionada." }, 400);
    await M.rpc("acao", { p_ids: lista, p_acao: String(acao), p_pasta: pasta || null }, t);
    return json({ ok: true });
  },
  async "DELETE mensagens"(req, t) {
    const { ids, esvaziar } = await req.json();
    const r = await M.rpc("excluir", { p_ids: (ids || []).filter(M.uuid), p_esvaziar: esvaziar || null }, t);
    await M.apagarArquivos(r.arquivos, t);
    return json({ ok: true, excluidas: r.excluidas });
  },
  async "GET anexos"(_, t, id, url) {
    const a = M.uuid(id) && await M.garantirAnexo(id, t);
    if (!a) return json({ erro: "Arquivo indisponível." }, 404);
    const baixar = url.searchParams.has("baixar") || !MOSTRAVEIS.test(a.content_type);
    return new Response(null, { status: 302, headers: { Location: await M.linkArquivo(a.caminho, t, baixar && a.filename), "Cache-Control": "private, max-age=240" } });
  },
  async "GET push"(_, t) { return json({ chave: (await preparar(t)).vapid.publicKey }); },
  async "POST push"(req, t) {
    const { assinatura, teste } = await req.json();
    await M.rpc("push_salvar", { p_assinatura: assinatura || {} }, t);
    if (teste && assinatura) await M.avisarAparelhos([assinatura], (await preparar(t)).vapid, { titulo: "Nat Mail", corpo: "Notificações ativadas neste aparelho.", url: "/email" }, { token: t });
    return json({ ok: true });
  },
  async "DELETE push"(req, t) { await M.rpc("push_remover", { p_chave: null, p_endpoint: String((await req.json()).endpoint || "") }, t); return json({ ok: true }); }
};

async function atender(req) {
  const url = new URL(req.url);
  const [nome, id] = (url.searchParams.get("rota") || url.pathname.replace(/^\/api\/mail\/?/, "")).split("/");
  const chave = req.method + " " + nome;
  let cookies = [];
  const responder = r => {
    const [resposta, extras = []] = Array.isArray(r) ? r : [r];
    for (const c of extras.length ? extras : cookies) resposta.headers.append("Set-Cookie", c);
    return resposta;
  };
  try {
    if (req.method !== "GET") {
      let origem = ""; try { origem = new URL(req.headers.get("origin")).host; } catch {}
      if (!origem || origem !== (req.headers.get("x-forwarded-host") || req.headers.get("host"))) return json({ erro: "Origem não permitida." }, 403);
    }
    if (Object.hasOwn(livres, chave)) return responder(await livres[chave](req));
    if (!Object.hasOwn(rotas, chave)) return json({ erro: "Não encontrado." }, 404);
    const s = await sessao(req);
    if (!s) return chave === "GET sessao" ? json({ ok: false }) : json({ erro: "Sessão expirada. Entre novamente." }, 401);
    cookies = s.cookies;
    return responder(await rotas[chave](req, s.token, id, url));
  } catch (e) {
    if (!(e instanceof M.Falha)) console.error("webmail", chave, e.message);
    return responder(json({ erro: e instanceof M.Falha ? e.message : "Algo deu errado. Tente de novo." }, e.status === 403 ? 401 : e.status || 500));
  }
}
export { atender as GET, atender as POST, atender as PUT, atender as PATCH, atender as DELETE };
