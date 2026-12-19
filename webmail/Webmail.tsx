import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Compor, type Rascunho } from './Compor';
import { Leitor, type AcaoLeitor } from './Leitor';
import { Ajustes, type Config } from './Ajustes';
import { Avatar, Icone, api, escapar, limparHtml, nomeDe, quando, textoParaHtml, type Item, type Mensagem } from './util';

const PASTAS: { id: string; nome: string; icone: string; contador?: 'inbox' | 'drafts' | 'spam' | 'starred' }[] = [
  { id: 'inbox', nome: 'Entrada', icone: 'entrada', contador: 'inbox' },
  { id: 'starred', nome: 'Com estrela', icone: 'estrela' },
  { id: 'sent', nome: 'Enviados', icone: 'enviar' },
  { id: 'drafts', nome: 'Rascunhos', icone: 'rascunho', contador: 'drafts' },
  { id: 'archive', nome: 'Arquivo', icone: 'arquivo' },
  { id: 'spam', nome: 'Spam', icone: 'spam', contador: 'spam' },
  { id: 'trash', nome: 'Lixeira', icone: 'lixeira' },
];

type Contagens = { inbox: number; drafts: number; spam: number; starred: number };
type Toast = { id: number; texto: string; acao?: { rotulo: string; fazer: () => void }; duracao?: number };

function citar(m: Mensagem): string {
  const quem = m.from_name ? `${escapar(m.from_name)} &lt;${escapar(m.from_email || '')}&gt;` : escapar(m.from_email || '');
  const corpo = m.html ? limparHtml(m.html).html : textoParaHtml(m.text_body || '');
  return `<p>Em ${escapar(quando(m.sent_at, true))}, ${quem} escreveu:</p><blockquote>${corpo}</blockquote>`;
}

function encaminhamento(m: Mensagem): string {
  const para = (m.to_addrs || []).map((p) => escapar(p.nome ? `${p.nome} <${p.email}>` : p.email)).join(', ');
  const corpo = m.html ? limparHtml(m.html).html : textoParaHtml(m.text_body || '');
  return `<p><b>Mensagem encaminhada</b><br>De: ${escapar(m.from_name ? `${m.from_name} <${m.from_email}>` : m.from_email || '')}<br>Data: ${escapar(
    quando(m.sent_at, true),
  )}<br>Assunto: ${escapar(m.subject)}<br>Para: ${para}</p><blockquote>${corpo}</blockquote>`;
}

function prefixo(assunto: string, p: 'Re' | 'Enc') {
  const limpo = (assunto || '').trim();
  const re = p === 'Re' ? /^(re|res)\s*:/i : /^(enc|fwd?|encaminhado)\s*:/i;
  return re.test(limpo) ? limpo : `${p}: ${limpo}`;
}

export function Webmail({ inicial }: { inicial: { m?: string | null; escrever?: boolean } }) {
  const [pasta, setPasta] = useState('inbox');
  const [itens, setItens] = useState<Item[]>([]);
  const [cursor, setCursor] = useState<string | null>(null);
  const [carregando, setCarregando] = useState(true);
  const [busca, setBusca] = useState('');
  const [buscaAtiva, setBuscaAtiva] = useState('');
  const [selecionados, setSelecionados] = useState<Set<string>>(new Set());
  const [aberta, setAberta] = useState<string | null>(inicial.m || null);
  const [compor, setCompor] = useState<Rascunho | null>(null);
  const [contagens, setContagens] = useState<Contagens>({ inbox: 0, drafts: 0, spam: 0, starred: 0 });
  const [config, setConfig] = useState<Config | null>(null);
  const [ajustes, setAjustes] = useState(false);
  const [menu, setMenu] = useState(false);
  const [toasts, setToasts] = useState<Toast[]>([]);
  const [atualizando, setAtualizando] = useState(false);
  const listaRef = useRef<HTMLDivElement>(null);
  const buscaRef = useRef<HTMLInputElement>(null);
  const pastaRef = useRef(pasta);
  pastaRef.current = pasta;

  const avisar = useCallback((t: Omit<Toast, 'id'>) => {
    const id = Date.now() + Math.random();
    setToasts((x) => [...x.slice(-2), { ...t, id }]);
    setTimeout(() => setToasts((x) => x.filter((y) => y.id !== id)), t.duracao || 4500);
    return id;
  }, []);

  const carregarContagens = useCallback(async () => {
    try {
      const c = await api<Contagens>('/api/mail/contagens');
      setContagens(c);
      const nav = navigator as Navigator & { setAppBadge?: (n: number) => Promise<void>; clearAppBadge?: () => Promise<void> };
      if (c.inbox > 0) nav.setAppBadge?.(c.inbox).catch(() => {});
      else nav.clearAppBadge?.().catch(() => {});
      document.title = c.inbox ? `(${c.inbox}) Nat Mail` : 'Nat Mail';
    } catch {
      /* silencioso */
    }
  }, []);

  const carregar = useCallback(
    async (opcoes: { mais?: boolean; silencioso?: boolean } = {}) => {
      if (!opcoes.silencioso) setCarregando(true);
      try {
        const p = new URLSearchParams({ pasta: pastaRef.current });
        if (buscaAtiva) p.set('q', buscaAtiva);
        if (opcoes.mais && cursor) p.set('antes', cursor);
        const r = await api<{ itens: Item[]; cursor: string | null }>(`/api/mail/mensagens?${p}`);
        setItens((x) => (opcoes.mais ? [...x, ...r.itens] : r.itens));
        setCursor(r.cursor);
      } catch (e) {
        avisar({ texto: e instanceof Error ? e.message : 'Erro ao carregar.' });
      }
      setCarregando(false);
    },
    [buscaAtiva, cursor, avisar],
  );

  // primeira carga
  useEffect(() => {
    api<Config>('/api/mail/config')
      .then((c) => {
        setConfig(c);
        if (inicial.escrever) {
          const ass = c.assinatura ? `<p><br></p><div class="assinatura">${c.assinatura}</div>` : '';
          setCompor({ de: c.padrao, para: [], cc: [], cco: [], assunto: '', html: `<p><br></p>${ass}`, anexos: [], encaminhados: [] });
        }
      })
      .catch(() => {});
    carregarContagens();
    api('/api/mail/sincronizar', { method: 'POST' })
      .then((r) => {
        if ((r as { importados: number }).importados > 0) {
          carregar({ silencioso: true });
          carregarContagens();
        }
      })
      .catch(() => {});
    if ('serviceWorker' in navigator) navigator.serviceWorker.register('/email/sw.js', { scope: '/email' }).catch(() => {});
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    setSelecionados(new Set());
    carregar();
    listaRef.current?.scrollTo({ top: 0 });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [pasta, buscaAtiva]);

  // atualização periódica e ao voltar para o app
  useEffect(() => {
    const atualizar = () => {
      if (document.visibilityState !== 'visible') return;
      carregarContagens();
      carregar({ silencioso: true });
    };
    const t = setInterval(atualizar, 30000);
    const sync = setInterval(() => api('/api/mail/sincronizar', { method: 'POST' }).catch(() => {}), 120000);
    document.addEventListener('visibilitychange', atualizar);
    const msgSw = (e: MessageEvent) => {
      if (e.data?.tipo === 'abrir' && e.data.url) {
        const m = new URL(e.data.url, location.origin).searchParams.get('m');
        if (m) setAberta(m);
      }
      if (e.data?.tipo === 'novo') atualizar();
    };
    navigator.serviceWorker?.addEventListener('message', msgSw);
    return () => {
      clearInterval(t);
      clearInterval(sync);
      document.removeEventListener('visibilitychange', atualizar);
      navigator.serviceWorker?.removeEventListener('message', msgSw);
    };
  }, [carregar, carregarContagens]);

  // mantém a URL em sincronia (para voltar do celular e abrir pela notificação)
  useEffect(() => {
    const url = new URL(location.href);
    if (aberta) url.searchParams.set('m', aberta);
    else url.searchParams.delete('m');
    history.replaceState(null, '', url);
  }, [aberta]);

  async function atualizarAgora() {
    setAtualizando(true);
    try {
      const r = await api<{ importados: number }>('/api/mail/sincronizar?forcar=1', { method: 'POST' });
      if (r.importados) avisar({ texto: `${r.importados} mensagem(ns) nova(s).` });
    } catch {
      /* segue */
    }
    await Promise.all([carregar({ silencioso: true }), carregarContagens()]);
    setAtualizando(false);
  }

  // ações em mensagens
  async function marcar(ids: string[], acao: 'lida' | 'nao_lida' | 'estrela' | 'sem_estrela') {
    setItens((x) =>
      x.map((i) =>
        ids.includes(i.id)
          ? { ...i, is_read: acao === 'lida' ? true : acao === 'nao_lida' ? false : i.is_read, is_starred: acao === 'estrela' ? true : acao === 'sem_estrela' ? false : i.is_starred }
          : i,
      ),
    );
    if (acao === 'nao_lida' && aberta && ids.includes(aberta)) setAberta(null);
    await api('/api/mail/mensagens', { method: 'PATCH', json: { ids, acao } }).catch((e) => avisar({ texto: e.message }));
    carregarContagens();
    if (pasta === 'starred' && acao === 'sem_estrela') setItens((x) => x.filter((i) => !ids.includes(i.id)));
  }

  async function mover(ids: string[], destino: string) {
    const removidos = itens.filter((i) => ids.includes(i.id));
    const origem = removidos[0]?.folder || pasta;
    setItens((x) => x.filter((i) => !ids.includes(i.id)));
    setSelecionados(new Set());
    if (aberta && ids.includes(aberta)) setAberta(null);
    try {
      await api('/api/mail/mensagens', { method: 'PATCH', json: { ids, acao: 'mover', pasta: destino } });
      const nomes: Record<string, string> = { archive: 'arquivada', trash: 'movida para a lixeira', spam: 'marcada como spam', inbox: 'movida para a entrada' };
      avisar({
        texto: `${ids.length > 1 ? `${ids.length} mensagens` : 'Mensagem'} ${nomes[destino] || 'movida'}${ids.length > 1 ? 's' : ''}.`,
        acao: {
          rotulo: 'Desfazer',
          fazer: async () => {
            await api('/api/mail/mensagens', { method: 'PATCH', json: { ids, acao: 'mover', pasta: origem } });
            carregar({ silencioso: true });
            carregarContagens();
          },
        },
      });
    } catch (e) {
      avisar({ texto: e instanceof Error ? e.message : 'Erro ao mover.' });
      carregar({ silencioso: true });
    }
    carregarContagens();
  }

  async function excluir(ids: string[]) {
    if (!window.confirm(ids.length > 1 ? `Excluir ${ids.length} mensagens para sempre?` : 'Excluir esta mensagem para sempre?')) return;
    setItens((x) => x.filter((i) => !ids.includes(i.id)));
    setSelecionados(new Set());
    if (aberta && ids.includes(aberta)) setAberta(null);
    await api('/api/mail/mensagens', { method: 'DELETE', json: { ids } }).catch((e) => avisar({ texto: e.message }));
    avisar({ texto: 'Excluída para sempre.' });
    carregarContagens();
  }

  async function restaurar(ids: string[]) {
    setItens((x) => x.filter((i) => !ids.includes(i.id)));
    if (aberta && ids.includes(aberta)) setAberta(null);
    await api('/api/mail/mensagens', { method: 'PATCH', json: { ids, acao: 'restaurar' } }).catch((e) => avisar({ texto: e.message }));
    avisar({ texto: 'Mensagem restaurada.' });
    carregarContagens();
  }

  async function esvaziar(qual: 'trash' | 'spam') {
    if (!window.confirm(`Esvaziar ${qual === 'trash' ? 'a lixeira' : 'o spam'}? As mensagens serão excluídas para sempre.`)) return;
    await api('/api/mail/mensagens', { method: 'DELETE', json: { esvaziar: qual } }).catch((e) => avisar({ texto: e.message }));
    setItens([]);
    carregarContagens();
  }

  // escrever
  const assinatura = config?.assinatura ? `<p><br></p><div class="assinatura">${config.assinatura}</div>` : '';
  const padrao = config?.padrao || 'contato@fisionatmendonca.com.br';

  function novaMensagem(para: string[] = []) {
    setCompor({ de: padrao, para, cc: [], cco: [], assunto: '', html: `<p><br></p>${assinatura}`, anexos: [], encaminhados: [] });
  }

  function acaoLeitor(acao: AcaoLeitor, m: Mensagem) {
    const meu = (e: string) => e.toLowerCase().endsWith('@' + (config?.dominio || 'fisionatmendonca.com.br'));
    const meuEndereco =
      (m.received_for || []).find((e) => config?.enderecos.includes(e.toLowerCase())) ||
      (m.to_addrs || []).map((p) => p.email).find((e) => config?.enderecos.includes(e)) ||
      padrao;
    if (acao === 'editarRascunho') {
      setCompor({
        de: m.from_email || padrao,
        para: (m.to_addrs || []).map((p) => (p.nome ? `${p.nome} <${p.email}>` : p.email)),
        cc: (m.cc_addrs || []).map((p) => p.email),
        cco: (m.bcc_addrs || []).map((p) => p.email),
        assunto: m.subject,
        html: m.html || '',
        respondendoA: m.in_reply_to,
        rascunhoId: m.id,
        // anexos do rascunho já estão guardados: seguem como encaminhados
        anexos: [],
        encaminhados: m.anexos,
        titulo: 'Rascunho',
      });
      return;
    }
    if (acao === 'encaminhar') {
      setCompor({
        de: meuEndereco,
        para: [],
        cc: [],
        cco: [],
        assunto: prefixo(m.subject, 'Enc'),
        html: `<p><br></p>${assinatura}<br>${encaminhamento(m)}`,
        anexos: [],
        encaminhados: m.anexos.filter((a) => a.disposition !== 'inline' || !a.content_id),
        titulo: 'Encaminhar',
      });
      return;
    }
    const destino = m.direction === 'out' ? (m.to_addrs || []).map((p) => (p.nome ? `${p.nome} <${p.email}>` : p.email)) : [];
    const resp = (m.reply_to || []).length ? m.reply_to : [{ nome: m.from_name || undefined, email: m.from_email || '' }];
    const para = m.direction === 'out' ? destino : resp.map((p) => (p.nome ? `${p.nome} <${p.email}>` : p.email));
    let cc: string[] = [];
    if (acao === 'responderTodos') {
      const ja = new Set(para.map((p) => (p.match(/<([^>]+)>/)?.[1] || p).toLowerCase()));
      cc = [...(m.to_addrs || []), ...(m.cc_addrs || [])]
        .filter((p) => !meu(p.email) && !ja.has(p.email.toLowerCase()))
        .map((p) => (p.nome ? `${p.nome} <${p.email}>` : p.email));
    }
    setCompor({
      de: meuEndereco,
      para,
      cc,
      cco: [],
      assunto: prefixo(m.subject, 'Re'),
      html: `<p><br></p>${assinatura}<br>${citar(m)}`,
      respondendoA: m.id,
      anexos: [],
      encaminhados: [],
      titulo: acao === 'responderTodos' ? 'Responder a todos' : 'Responder',
    });
  }

  function enviar(r: Rascunho) {
    setCompor(null);
    let cancelado = false;
    const idToast = avisar({
      texto: 'Enviando mensagem...',
      duracao: 5200,
      acao: {
        rotulo: 'Desfazer',
        fazer: () => {
          cancelado = true;
          setCompor(r);
        },
      },
    });
    setTimeout(async () => {
      if (cancelado) return;
      try {
        await api('/api/mail/enviar', {
          method: 'POST',
          json: {
            de: r.de,
            para: r.para,
            cc: r.cc,
            cco: r.cco,
            assunto: r.assunto,
            html: r.html,
            respondendoA: r.respondendoA && /^[0-9a-f-]{36}$/i.test(r.respondendoA) ? r.respondendoA : null,
            rascunhoId: r.rascunhoId,
            anexos: r.anexos.map((a) => ({ url: a.url, pathname: a.pathname, filename: a.filename, contentType: a.contentType, size: a.size })),
            anexosEncaminhados: r.encaminhados.map((a) => a.id),
          },
        });
        setToasts((x) => x.filter((t) => t.id !== idToast));
        avisar({ texto: 'Mensagem enviada.' });
        if (pastaRef.current === 'sent' || pastaRef.current === 'drafts') carregar({ silencioso: true });
        carregarContagens();
      } catch (e) {
        avisar({ texto: `Não foi enviada: ${e instanceof Error ? e.message : 'erro'}`, duracao: 8000 });
        setCompor(r);
      }
    }, 5000);
  }

  async function sair() {
    await api('/api/mail/login', { method: 'DELETE' }).catch(() => {});
    window.location.href = '/email/entrar';
  }

  // atalhos de teclado (computador)
  useEffect(() => {
    const f = (e: KeyboardEvent) => {
      const alvo = e.target as HTMLElement;
      if (compor || ajustes || alvo.closest('input,textarea,select,[contenteditable="true"]')) return;
      if (e.metaKey || e.ctrlKey || e.altKey) return;
      const idx = itens.findIndex((i) => i.id === aberta);
      if (e.key === 'c') (e.preventDefault(), novaMensagem());
      else if (e.key === '/') (e.preventDefault(), buscaRef.current?.focus());
      else if (e.key === 'j' && itens.length) setAberta(itens[Math.min(itens.length - 1, idx + 1)].id);
      else if (e.key === 'k' && itens.length) setAberta(itens[Math.max(0, idx - 1)].id);
      else if (e.key === 'Escape') setAberta(null);
      else if (aberta && e.key === 'e') mover([aberta], 'archive');
      else if (aberta && e.key === '#') mover([aberta], 'trash');
      else if (aberta && (e.key === 'r' || e.key === 'a' || e.key === 'f')) {
        api<{ conversa: Mensagem[] }>(`/api/mail/mensagens/${aberta}`).then((r) => {
          const m = r.conversa.find((x) => x.id === aberta) || r.conversa[r.conversa.length - 1];
          acaoLeitor(e.key === 'r' ? 'responder' : e.key === 'a' ? 'responderTodos' : 'encaminhar', m);
        });
      }
    };
    window.addEventListener('keydown', f);
    return () => window.removeEventListener('keydown', f);
  });

  function abrirItem(i: Item) {
    if (i.folder === 'drafts') {
      api<{ conversa: Mensagem[] }>(`/api/mail/mensagens/${i.id}`).then((r) => acaoLeitor('editarRascunho', r.conversa[0]));
      return;
    }
    setAberta(i.id);
    if (!i.is_read) {
      setItens((x) => x.map((y) => (y.id === i.id ? { ...y, is_read: true } : y)));
      setTimeout(carregarContagens, 800);
    }
  }

  const todosSel = itens.length > 0 && selecionados.size === itens.length;
  const nomePasta = buscaAtiva ? `Resultados para "${buscaAtiva}"` : PASTAS.find((p) => p.id === pasta)?.nome || 'Entrada';
  const enderecosDe = useMemo(() => Array.from(new Set([...(config?.enderecos || [padrao]), ...(compor?.de ? [compor.de] : [])])), [config, padrao, compor?.de]);

  return (
    <div className={`webmail ${aberta ? 'webmail--lendo' : ''} ${menu ? 'webmail--menu' : ''}`}>
      {/* barra lateral */}
      <aside className="lateral" aria-label="Pastas">
        <div className="lateral__marca">
          <img src="/email/marca-branca.png" alt="Natalia Mendonça" width={168} height={48} />
        </div>
        <button type="button" className="btn-escrever" onClick={() => (novaMensagem(), setMenu(false))}>
          <Icone nome="lapis" tam={18} />
          Escrever
        </button>
        <nav>
          {PASTAS.map((p) => {
            const n = p.contador ? contagens[p.contador] : 0;
            return (
              <button
                key={p.id}
                type="button"
                className={`pasta ${pasta === p.id && !buscaAtiva ? 'pasta--on' : ''}`}
                onClick={() => {
                  setPasta(p.id);
                  setBusca('');
                  setBuscaAtiva('');
                  setAberta(null);
                  setMenu(false);
                }}
              >
                <Icone nome={p.icone} tam={18} />
                <span>{p.nome}</span>
                {n > 0 && <b className={p.id === 'inbox' ? 'contador contador--forte' : 'contador'}>{n}</b>}
              </button>
            );
          })}
        </nav>
        <div className="lateral__base">
          <button type="button" className="pasta" onClick={() => (setAjustes(true), setMenu(false))}>
            <Icone nome="ajustes" tam={18} />
            <span>Ajustes</span>
          </button>
          <p className="lateral__conta">{padrao}</p>
        </div>
      </aside>
      <div className="lateral__fundo" onClick={() => setMenu(false)} />

      {/* lista */}
      <section className="lista" aria-label="Mensagens">
        <header className="lista__topo">
          <button type="button" className="icone-btn so-celular" onClick={() => setMenu(true)} aria-label="Pastas">
            <Icone nome="menu" />
          </button>
          <form
            className="busca"
            role="search"
            onSubmit={(e) => {
              e.preventDefault();
              setBuscaAtiva(busca.trim());
              setAberta(null);
            }}
          >
            <Icone nome="busca" tam={17} />
            <input ref={buscaRef} type="search" placeholder="Buscar e-mails" value={busca} onChange={(e) => (setBusca(e.target.value), !e.target.value && setBuscaAtiva(''))} enterKeyHint="search" />
          </form>
          <button type="button" className={`icone-btn ${atualizando ? 'girando' : ''}`} onClick={atualizarAgora} aria-label="Atualizar" title="Atualizar">
            <Icone nome="atualizar" tam={19} />
          </button>
        </header>

        <div className="lista__titulo">
          <label className="caixa-sel" title="Selecionar todas">
            <input
              type="checkbox"
              checked={todosSel}
              onChange={() => setSelecionados(todosSel ? new Set() : new Set(itens.map((i) => i.id)))}
              aria-label="Selecionar todas"
            />
          </label>
          {selecionados.size > 0 ? (
            <div className="acoes-lote">
              <span>{selecionados.size}</span>
              {pasta === 'trash' ? (
                <>
                  <button type="button" className="icone-btn" title="Restaurar" aria-label="Restaurar" onClick={() => restaurar([...selecionados])}>
                    <Icone nome="restaurar" tam={18} />
                  </button>
                  <button type="button" className="icone-btn icone-btn--perigo" title="Excluir para sempre" aria-label="Excluir para sempre" onClick={() => excluir([...selecionados])}>
                    <Icone nome="lixeira" tam={18} />
                  </button>
                </>
              ) : (
                <>
                  {pasta !== 'archive' && pasta !== 'drafts' && (
                    <button type="button" className="icone-btn" title="Arquivar" aria-label="Arquivar" onClick={() => mover([...selecionados], 'archive')}>
                      <Icone nome="arquivo" tam={18} />
                    </button>
                  )}
                  <button
                    type="button"
                    className="icone-btn"
                    title={pasta === 'drafts' ? 'Excluir rascunhos' : 'Lixeira'}
                    aria-label="Lixeira"
                    onClick={() => (pasta === 'drafts' ? excluir([...selecionados]) : mover([...selecionados], 'trash'))}
                  >
                    <Icone nome="lixeira" tam={18} />
                  </button>
                  <button type="button" className="icone-btn" title="Marcar como lidas" aria-label="Marcar como lidas" onClick={() => (marcar([...selecionados], 'lida'), setSelecionados(new Set()))}>
                    <Icone nome="check" tam={18} />
                  </button>
                  <button type="button" className="icone-btn" title="Marcar como não lidas" aria-label="Marcar como não lidas" onClick={() => (marcar([...selecionados], 'nao_lida'), setSelecionados(new Set()))}>
                    <Icone nome="envelope" tam={18} />
                  </button>
                </>
              )}
            </div>
          ) : (
            <h1>{nomePasta}</h1>
          )}
          {(pasta === 'trash' || pasta === 'spam') && itens.length > 0 && selecionados.size === 0 && (
            <button type="button" className="link-btn" onClick={() => esvaziar(pasta as 'trash' | 'spam')}>
              Esvaziar
            </button>
          )}
        </div>

        <div className="lista__rolagem" ref={listaRef}>
          {carregando && !itens.length ? (
            <div className="carregando-lista">
              {Array.from({ length: 7 }).map((_, i) => (
                <div key={i} className="esqueleto" />
              ))}
            </div>
          ) : itens.length === 0 ? (
            <div className="vazio">
              <img src="/img/simbolo.png" alt="" width={54} height={42} />
              <p>{buscaAtiva ? 'Nada encontrado.' : pasta === 'inbox' ? 'Caixa de entrada em dia.' : 'Nenhuma mensagem aqui.'}</p>
            </div>
          ) : (
            <ul>
              {itens.map((i) => (
                <LinhaMensagem
                  key={i.id}
                  item={i}
                  ativa={aberta === i.id}
                  selecionada={selecionados.has(i.id)}
                  pasta={pasta}
                  onAbrir={() => abrirItem(i)}
                  onSelecionar={() =>
                    setSelecionados((s) => {
                      const n = new Set(s);
                      if (n.has(i.id)) n.delete(i.id);
                      else n.add(i.id);
                      return n;
                    })
                  }
                  onEstrela={() => marcar([i.id], i.is_starred ? 'sem_estrela' : 'estrela')}
                  onDeslizeEsq={() => (pasta === 'trash' ? excluir([i.id]) : pasta === 'drafts' ? excluir([i.id]) : mover([i.id], pasta === 'archive' ? 'trash' : 'archive'))}
                  onDeslizeDir={() => marcar([i.id], i.is_read ? 'nao_lida' : 'lida')}
                />
              ))}
            </ul>
          )}
          {cursor && (
            <button type="button" className="carregar-mais" onClick={() => carregar({ mais: true, silencioso: true })}>
              Carregar mais
            </button>
          )}
        </div>
        <button type="button" className="fab so-celular" onClick={() => novaMensagem()} aria-label="Escrever">
          <Icone nome="lapis" tam={22} />
        </button>
      </section>

      {/* leitura */}
      <section className="painel" aria-label="Leitura">
        {aberta ? (
          <Leitor
            key={aberta}
            id={aberta}
            meuDominio={config?.dominio || 'fisionatmendonca.com.br'}
            onVoltar={() => setAberta(null)}
            onAcao={acaoLeitor}
            onMover={mover}
            onMarcar={marcar}
            onExcluir={excluir}
            onRestaurar={restaurar}
          />
        ) : (
          <div className="painel__vazio">
            <img src="/img/simbolo.png" alt="" width={64} height={50} />
            <p>Selecione uma mensagem para ler.</p>
            <small>Atalhos: C escrever, / buscar, J e K navegar, R responder, E arquivar</small>
          </div>
        )}
      </section>

      {compor && (
        <Compor
          key={compor.rascunhoId || compor.titulo || 'novo'}
          inicial={compor}
          enderecosDe={enderecosDe}
          onFechar={(descartado) => {
            setCompor(null);
            carregarContagens();
            if (pastaRef.current === 'drafts') carregar({ silencioso: true });
            if (descartado) avisar({ texto: 'Rascunho descartado.' });
          }}
          onEnviar={enviar}
        />
      )}

      {ajustes && config && <Ajustes config={config} onFechar={() => setAjustes(false)} onSalvo={setConfig} onSair={sair} />}

      <div className="toasts" aria-live="polite">
        {toasts.map((t) => (
          <div key={t.id} className="toast">
            <span>{t.texto}</span>
            {t.acao && (
              <button
                type="button"
                onClick={() => {
                  t.acao?.fazer();
                  setToasts((x) => x.filter((y) => y.id !== t.id));
                }}
              >
                {t.acao.rotulo}
              </button>
            )}
          </div>
        ))}
      </div>
    </div>
  );
}

function LinhaMensagem({
  item: i,
  ativa,
  selecionada,
  pasta,
  onAbrir,
  onSelecionar,
  onEstrela,
  onDeslizeEsq,
  onDeslizeDir,
}: {
  item: Item;
  ativa: boolean;
  selecionada: boolean;
  pasta: string;
  onAbrir: () => void;
  onSelecionar: () => void;
  onEstrela: () => void;
  onDeslizeEsq: () => void;
  onDeslizeDir: () => void;
}) {
  const [dx, setDx] = useState(0);
  const toque = useRef<{ x: number; y: number; ativo: boolean } | null>(null);
  const saida = i.direction === 'out' || pasta === 'sent' || pasta === 'drafts';
  const quem = saida
    ? (i.to_addrs || []).map((p) => nomeDe(p)).join(', ') || (pasta === 'drafts' ? '(sem destinatário)' : '')
    : i.from_name || i.from_email || '';
  const destinoAlias = !saida ? (i.received_for || [])[0] : null;
  const rotuloEsq = pasta === 'trash' || pasta === 'drafts' ? 'Excluir' : pasta === 'archive' ? 'Lixeira' : 'Arquivar';

  return (
    <li
      className={`linha ${i.is_read ? '' : 'linha--nova'} ${ativa ? 'linha--ativa' : ''} ${selecionada ? 'linha--sel' : ''}`}
      onTouchStart={(e) => (toque.current = { x: e.touches[0].clientX, y: e.touches[0].clientY, ativo: false })}
      onTouchMove={(e) => {
        const t = toque.current;
        if (!t) return;
        const mx = e.touches[0].clientX - t.x;
        const my = e.touches[0].clientY - t.y;
        if (!t.ativo && Math.abs(mx) > 12 && Math.abs(mx) > Math.abs(my) * 1.4) t.ativo = true;
        if (t.ativo) setDx(Math.max(-140, Math.min(140, mx)));
      }}
      onTouchEnd={() => {
        if (dx < -90) onDeslizeEsq();
        else if (dx > 90) onDeslizeDir();
        setDx(0);
        toque.current = null;
      }}
    >
      <div className="linha__fundo">
        <span className="linha__fundo-dir">{i.is_read ? 'Não lida' : 'Lida'}</span>
        <span className="linha__fundo-esq">{rotuloEsq}</span>
      </div>
      <div className="linha__conteudo" style={{ transform: dx ? `translateX(${dx}px)` : undefined, transition: dx ? 'none' : undefined }}>
        <label className="caixa-sel" onClick={(e) => e.stopPropagation()}>
          <input type="checkbox" checked={selecionada} onChange={onSelecionar} aria-label="Selecionar" />
          <span className="caixa-sel__avatar">
            <Avatar nome={saida ? (i.to_addrs || [])[0]?.nome : i.from_name} email={saida ? (i.to_addrs || [])[0]?.email : i.from_email} tam={40} />
          </span>
        </label>
        <button type="button" className="linha__abrir" onClick={onAbrir}>
          <span className="linha__l1">
            <b className="linha__quem">
              {saida && pasta !== 'drafts' && <small>Para: </small>}
              {pasta === 'drafts' && <small className="rascunho-tag">Rascunho </small>}
              {quem}
            </b>
            <time dateTime={i.sent_at}>{quando(i.sent_at)}</time>
          </span>
          <span className="linha__l2">
            <span className="linha__assunto">{i.subject || '(sem assunto)'}</span>
            {i.has_attachments && <Icone nome="clipe" tam={14} className="linha__clipe" />}
          </span>
          <span className="linha__l3">
            {destinoAlias && destinoAlias.split('@')[0] !== 'contato' && <span className="etiqueta">{destinoAlias.split('@')[0]}@</span>}
            {i.snippet}
          </span>
        </button>
        <button type="button" className={`linha__estrela ${i.is_starred ? 'on' : ''}`} onClick={onEstrela} aria-label={i.is_starred ? 'Remover estrela' : 'Marcar com estrela'}>
          <Icone nome="estrela" tam={17} cheio={i.is_starred} />
        </button>
      </div>
    </li>
  );
}
