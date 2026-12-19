import { useEffect, useRef, useState } from 'react';
import { Avatar, Icone, api, limparHtml, nomeDe, quando, tamanho, textoParaHtml, type Anexo, type Mensagem } from './util';

const ESTILO_CORPO = `
<style>
  html,body{margin:0;padding:0;background:transparent}
  body{font:15px/1.6 -apple-system,BlinkMacSystemFont,"Segoe UI",Roboto,Arial,sans-serif;color:#22333a;word-wrap:break-word;overflow-wrap:anywhere}
  img{max-width:100%;height:auto}
  table{max-width:100%}
  pre{white-space:pre-wrap}
  a{color:#287c8f}
  blockquote{margin:12px 0;padding:0 0 0 14px;border-left:3px solid #cfe0e3;color:#55717a}
  img[data-bloqueada]{display:inline-block;min-width:24px;min-height:24px;background:#eef5f6;border:1px dashed #c5d8dc}
</style>`;

function CorpoEmail({ html, texto, entrada }: { html: string | null; texto: string | null; entrada: boolean }) {
  const ref = useRef<HTMLIFrameElement>(null);
  const [mostrarImagens, setMostrarImagens] = useState(false);
  const fonte = html && html.trim() ? html : `<div>${textoParaHtml(texto || '')}</div>`;
  const { html: limpo, bloqueadas } = limparHtml(fonte, { bloquearExternas: entrada && !mostrarImagens });
  const doc = `<!doctype html><html><head><meta charset="utf-8"><base target="_blank">${ESTILO_CORPO}</head><body>${limpo}</body></html>`;

  useEffect(() => {
    const f = ref.current;
    if (!f) return;
    let ro: ResizeObserver | null = null;
    const ajustar = () => {
      const d = f.contentDocument;
      if (!d?.body) return;
      f.style.height = Math.max(60, d.documentElement.scrollHeight) + 'px';
    };
    const aoCarregar = () => {
      ajustar();
      const d = f.contentDocument;
      if (d?.body && 'ResizeObserver' in window) {
        ro = new ResizeObserver(ajustar);
        ro.observe(d.body);
      }
      d?.querySelectorAll('img').forEach((img) => img.addEventListener('load', ajustar));
    };
    f.addEventListener('load', aoCarregar);
    return () => {
      f.removeEventListener('load', aoCarregar);
      ro?.disconnect();
    };
  }, [doc]);

  return (
    <>
      {bloqueadas > 0 && (
        <div className="aviso-imagens">
          <Icone nome="olho" tam={16} />
          <span>Imagens externas ocultas para proteger sua privacidade.</span>
          <button type="button" onClick={() => setMostrarImagens(true)}>
            Mostrar imagens
          </button>
        </div>
      )}
      <iframe
        ref={ref}
        className="corpo-email"
        title="Conteúdo da mensagem"
        sandbox="allow-same-origin allow-popups allow-popups-to-escape-sandbox"
        srcDoc={doc}
      />
    </>
  );
}

function ehImagem(t: string) {
  return /^image\/(png|jpe?g|gif|webp|avif|bmp)/i.test(t);
}

function Anexos({ anexos, html, onVer }: { anexos: Anexo[]; html: string | null; onVer: (a: Anexo) => void }) {
  const visiveis = anexos.filter((a) => !(a.disposition === 'inline' && a.content_id && html?.includes(`/api/mail/anexos/${a.id}`)));
  if (!visiveis.length) return null;
  return (
    <div className="anexos">
      <span className="anexos__titulo">
        {visiveis.length} anexo{visiveis.length > 1 ? 's' : ''}
      </span>
      <ul>
        {visiveis.map((a) => (
          <li key={a.id} className="anexo">
            <button type="button" className="anexo__ver" onClick={() => onVer(a)} title={`Abrir ${a.filename}`}>
              {ehImagem(a.content_type) ? (
                <img src={`/api/mail/anexos/${a.id}`} alt="" loading="lazy" />
              ) : (
                <span className="anexo__ext">{(a.filename.split('.').pop() || 'arq').slice(0, 4).toUpperCase()}</span>
              )}
              <span className="anexo__info">
                <b>{a.filename}</b>
                <small>{tamanho(Number(a.size))}</small>
              </span>
            </button>
            <a className="anexo__baixar" href={`/api/mail/anexos/${a.id}?baixar=1`} download={a.filename} aria-label={`Baixar ${a.filename}`} title="Baixar">
              <Icone nome="baixar" tam={17} />
            </a>
          </li>
        ))}
      </ul>
    </div>
  );
}

function Visualizador({ anexo, onFechar }: { anexo: Anexo; onFechar: () => void }) {
  const url = `/api/mail/anexos/${anexo.id}`;
  const img = ehImagem(anexo.content_type);
  const pdf = /pdf/i.test(anexo.content_type);
  const midia = /^(audio|video)\//i.test(anexo.content_type);
  const texto = /^text\/plain/i.test(anexo.content_type);
  useEffect(() => {
    const f = (e: KeyboardEvent) => e.key === 'Escape' && onFechar();
    window.addEventListener('keydown', f);
    return () => window.removeEventListener('keydown', f);
  }, [onFechar]);
  return (
    <div className="visualizador" role="dialog" aria-label={anexo.filename} onClick={(e) => e.target === e.currentTarget && onFechar()}>
      <header>
        <button type="button" className="icone-btn" onClick={onFechar} aria-label="Fechar">
          <Icone nome="fechar" />
        </button>
        <span>{anexo.filename}</span>
        <a className="icone-btn" href={`${url}?baixar=1`} download={anexo.filename} aria-label="Baixar">
          <Icone nome="baixar" />
        </a>
      </header>
      <div className="visualizador__conteudo" onClick={(e) => e.target === e.currentTarget && onFechar()}>
        {img && <img src={url} alt={anexo.filename} />}
        {(pdf || texto) && <iframe src={url} title={anexo.filename} />}
        {midia && (anexo.content_type.startsWith('video') ? <video src={url} controls playsInline /> : <audio src={url} controls />)}
        {!img && !pdf && !midia && !texto && (
          <div className="visualizador__sem">
            <p>Este tipo de arquivo não tem pré-visualização.</p>
            <a className="btn-ouro" href={`${url}?baixar=1`} download={anexo.filename}>
              Baixar {anexo.filename}
            </a>
          </div>
        )}
      </div>
    </div>
  );
}

export type AcaoLeitor = 'responder' | 'responderTodos' | 'encaminhar' | 'editarRascunho';

export function Leitor({
  id,
  meuDominio,
  onVoltar,
  onAcao,
  onMover,
  onMarcar,
  onExcluir,
  onRestaurar,
}: {
  id: string;
  meuDominio: string;
  onVoltar: () => void;
  onAcao: (acao: AcaoLeitor, m: Mensagem) => void;
  onMover: (ids: string[], pasta: string) => void;
  onMarcar: (ids: string[], acao: 'lida' | 'nao_lida' | 'estrela' | 'sem_estrela') => void;
  onExcluir: (ids: string[]) => void;
  onRestaurar: (ids: string[]) => void;
}) {
  const [conversa, setConversa] = useState<Mensagem[] | null>(null);
  const [erro, setErro] = useState('');
  const [abertas, setAbertas] = useState<Set<string>>(new Set());
  const [detalhes, setDetalhes] = useState<string | null>(null);
  const [ver, setVer] = useState<Anexo | null>(null);

  useEffect(() => {
    let vivo = true;
    setConversa(null);
    setErro('');
    api<{ conversa: Mensagem[] }>(`/api/mail/mensagens/${id}`)
      .then((r) => {
        if (!vivo) return;
        setConversa(r.conversa);
        setAbertas(new Set([id, r.conversa[r.conversa.length - 1]?.id]));
        const alvo = document.getElementById(`msg-${id}`);
        setTimeout(() => alvo?.scrollIntoView({ block: 'start' }), 50);
      })
      .catch((e) => vivo && setErro(e.message));
    return () => {
      vivo = false;
    };
  }, [id]);

  if (erro)
    return (
      <div className="leitor leitor--vazio">
        <p>{erro}</p>
        <button type="button" className="btn-linha" onClick={onVoltar}>
          Voltar
        </button>
      </div>
    );
  if (!conversa)
    return (
      <div className="leitor">
        <div className="leitor__barra" />
        <div className="carregando-bloco">
          <span />
          <span />
          <span />
        </div>
      </div>
    );

  const principal = conversa.find((m) => m.id === id) || conversa[conversa.length - 1];
  const pasta = principal.folder;
  const estrela = principal.is_starred;

  return (
    <div className="leitor">
      <div className="leitor__barra">
        <button type="button" className="icone-btn so-celular" onClick={onVoltar} aria-label="Voltar">
          <Icone nome="voltar" />
        </button>
        <div className="leitor__acoes">
          {pasta === 'trash' ? (
            <>
              <button type="button" className="icone-btn" onClick={() => onRestaurar([id])} title="Restaurar" aria-label="Restaurar">
                <Icone nome="restaurar" />
              </button>
              <button type="button" className="icone-btn icone-btn--perigo" onClick={() => onExcluir([id])} title="Excluir para sempre" aria-label="Excluir para sempre">
                <Icone nome="lixeira" />
              </button>
            </>
          ) : (
            <>
              {pasta !== 'archive' && pasta !== 'drafts' && (
                <button type="button" className="icone-btn" onClick={() => onMover([id], 'archive')} title="Arquivar (E)" aria-label="Arquivar">
                  <Icone nome="arquivo" />
                </button>
              )}
              {pasta === 'archive' && (
                <button type="button" className="icone-btn" onClick={() => onMover([id], 'inbox')} title="Mover para a entrada" aria-label="Mover para a entrada">
                  <Icone nome="entrada" />
                </button>
              )}
              <button type="button" className="icone-btn" onClick={() => onMover([id], 'trash')} title="Lixeira (#)" aria-label="Mover para a lixeira">
                <Icone nome="lixeira" />
              </button>
              {principal.direction === 'in' && (
                <button
                  type="button"
                  className="icone-btn"
                  onClick={() => onMover([id], pasta === 'spam' ? 'inbox' : 'spam')}
                  title={pasta === 'spam' ? 'Não é spam' : 'Marcar como spam'}
                  aria-label={pasta === 'spam' ? 'Não é spam' : 'Marcar como spam'}
                >
                  <Icone nome={pasta === 'spam' ? 'entrada' : 'spam'} />
                </button>
              )}
            </>
          )}
          <button type="button" className="icone-btn" onClick={() => onMarcar([id], 'nao_lida')} title="Marcar como não lida" aria-label="Marcar como não lida">
            <Icone nome="envelope" />
          </button>
          <button
            type="button"
            className={`icone-btn ${estrela ? 'icone-btn--ouro' : ''}`}
            onClick={() => {
              onMarcar([id], estrela ? 'sem_estrela' : 'estrela');
              setConversa((c) => c && c.map((m) => (m.id === id ? { ...m, is_starred: !estrela } : m)));
            }}
            title={estrela ? 'Remover estrela' : 'Marcar com estrela'}
            aria-label={estrela ? 'Remover estrela' : 'Marcar com estrela'}
          >
            <Icone nome="estrela" cheio={estrela} />
          </button>
          <button type="button" className="icone-btn so-desktop" onClick={() => window.print()} title="Imprimir" aria-label="Imprimir">
            <Icone nome="imprimir" />
          </button>
        </div>
      </div>

      <div className="leitor__rolagem">
        <h1 className="leitor__assunto">{principal.subject || '(sem assunto)'}</h1>
        {conversa.length > 1 && <p className="leitor__contagem">{conversa.length} mensagens nesta conversa</p>}

        {conversa.map((m) => {
          const aberta = abertas.has(m.id);
          const remetente = { nome: m.from_name || undefined, email: m.from_email || '' };
          const para = m.to_addrs || [];
          const recebidoEm = (m.received_for || []).filter((r) => !para.some((p) => p.email === r.toLowerCase()) && r.endsWith('@' + meuDominio));
          const destino = (m.received_for || []).find((r) => r.endsWith('@' + meuDominio)) || para.find((p) => p.email.endsWith('@' + meuDominio))?.email;
          return (
            <article key={m.id} id={`msg-${m.id}`} className={`msg ${aberta ? 'msg--aberta' : ''}`}>
              <header
                className="msg__cab"
                onClick={() =>
                  setAbertas((s) => {
                    const n = new Set(s);
                    if (n.has(m.id) && conversa.length > 1) n.delete(m.id);
                    else n.add(m.id);
                    return n;
                  })
                }
              >
                <Avatar nome={m.from_name} email={m.from_email} />
                <div className="msg__quem">
                  <div className="msg__linha1">
                    <b>{m.direction === 'out' ? `${m.from_name || 'Você'}` : nomeDe(remetente)}</b>
                    {m.direction === 'in' && m.from_name && <span className="msg__email">&lt;{m.from_email}&gt;</span>}
                    {m.folder === 'drafts' && <span className="etiqueta etiqueta--rascunho">Rascunho</span>}
                  </div>
                  {aberta ? (
                    <button
                      type="button"
                      className="msg__para"
                      onClick={(e) => {
                        e.stopPropagation();
                        setDetalhes(detalhes === m.id ? null : m.id);
                      }}
                    >
                      para {para.map((p) => nomeDe(p)).join(', ') || 'destinatários ocultos'}
                      {destino && m.direction === 'in' && recebidoEm.length > 0 && <span className="etiqueta">via {recebidoEm[0]}</span>}
                      <span aria-hidden> ▾</span>
                    </button>
                  ) : (
                    <span className="msg__trecho">{m.snippet}</span>
                  )}
                </div>
                <time className="msg__data" dateTime={m.sent_at} title={quando(m.sent_at, true)}>
                  {quando(m.sent_at)}
                </time>
              </header>

              {aberta && detalhes === m.id && (
                <dl className="msg__detalhes">
                  <dt>De</dt>
                  <dd>{m.from_name ? `${m.from_name} <${m.from_email}>` : m.from_email}</dd>
                  {para.length > 0 && (
                    <>
                      <dt>Para</dt>
                      <dd>{para.map((p) => (p.nome ? `${p.nome} <${p.email}>` : p.email)).join(', ')}</dd>
                    </>
                  )}
                  {(m.cc_addrs || []).length > 0 && (
                    <>
                      <dt>Cc</dt>
                      <dd>{m.cc_addrs.map((p) => p.email).join(', ')}</dd>
                    </>
                  )}
                  {(m.bcc_addrs || []).length > 0 && (
                    <>
                      <dt>Cco</dt>
                      <dd>{m.bcc_addrs.map((p) => p.email).join(', ')}</dd>
                    </>
                  )}
                  {(m.received_for || []).length > 0 && (
                    <>
                      <dt>Entregue em</dt>
                      <dd>{m.received_for.join(', ')}</dd>
                    </>
                  )}
                  <dt>Data</dt>
                  <dd>{quando(m.sent_at, true)}</dd>
                </dl>
              )}

              {aberta && (
                <div className="msg__corpo">
                  <CorpoEmail html={m.html} texto={m.text_body} entrada={m.direction === 'in'} />
                  <Anexos anexos={m.anexos} html={m.html} onVer={setVer} />
                  <div className="msg__responder">
                    {m.folder === 'drafts' ? (
                      <button type="button" className="btn-linha" onClick={() => onAcao('editarRascunho', m)}>
                        <Icone nome="lapis" tam={16} /> Continuar editando
                      </button>
                    ) : (
                      <>
                        <button type="button" className="btn-linha" onClick={() => onAcao('responder', m)}>
                          <Icone nome="responder" tam={16} /> Responder
                        </button>
                        <button type="button" className="btn-linha" onClick={() => onAcao('responderTodos', m)}>
                          <Icone nome="responderTodos" tam={16} /> Responder a todos
                        </button>
                        <button type="button" className="btn-linha" onClick={() => onAcao('encaminhar', m)}>
                          <Icone nome="encaminhar" tam={16} /> Encaminhar
                        </button>
                      </>
                    )}
                  </div>
                </div>
              )}
            </article>
          );
        })}
      </div>
      {ver && <Visualizador anexo={ver} onFechar={() => setVer(null)} />}
    </div>
  );
}
