import { useCallback, useEffect, useRef, useState } from 'react';
import { Icone, api, tamanho, type Anexo } from './util';

export type AnexoLocal = { chave: string; filename: string; size: number; contentType: string; url?: string; pathname?: string; progresso: number; erro?: string };

export type Rascunho = {
  de: string;
  para: string[];
  cc: string[];
  cco: string[];
  assunto: string;
  html: string;
  respondendoA?: string | null;
  rascunhoId?: string | null;
  anexos: AnexoLocal[];
  encaminhados: Anexo[];
  titulo?: string;
};

type Contato = { email: string; nome: string | null };

function validoEmail(s: string) {
  return /^[^\s@<>(),;:"]+@[^\s@<>(),;:"]+\.[^\s@<>(),;:"]{2,}$/.test(s);
}

function extrairEmail(s: string): string {
  const m = s.match(/<([^>]+)>/);
  return (m ? m[1] : s).trim();
}

function CampoEnderecos({ rotulo, valores, onChange, autoFocus }: { rotulo: string; valores: string[]; onChange: (v: string[]) => void; autoFocus?: boolean }) {
  const [texto, setTexto] = useState('');
  const [sugestoes, setSugestoes] = useState<Contato[]>([]);
  const [sel, setSel] = useState(0);
  const ref = useRef<HTMLInputElement>(null);

  useEffect(() => {
    const q = texto.trim();
    if (q.length < 2) {
      setSugestoes([]);
      return;
    }
    const t = setTimeout(async () => {
      try {
        const r = await api<{ contatos: Contato[] }>(`/api/mail/contatos?q=${encodeURIComponent(q)}`);
        setSugestoes(r.contatos.filter((c) => !valores.some((v) => extrairEmail(v).toLowerCase() === c.email)));
        setSel(0);
      } catch {
        /* sem sugestões */
      }
    }, 180);
    return () => clearTimeout(t);
  }, [texto, valores]);

  function adicionar(bruto: string) {
    const partes = bruto.split(/[,;\s]+(?=[^>]*(?:<|$))/).map((p) => p.trim()).filter(Boolean);
    const novos = partes.filter((p) => !valores.includes(p));
    if (novos.length) onChange([...valores, ...novos]);
    setTexto('');
    setSugestoes([]);
  }

  function escolher(c: Contato) {
    adicionar(c.nome ? `${c.nome} <${c.email}>` : c.email);
    ref.current?.focus();
  }

  return (
    <div className="campo-end" onClick={() => ref.current?.focus()}>
      <span className="campo-end__rotulo">{rotulo}</span>
      <div className="campo-end__chips">
        {valores.map((v) => (
          <span key={v} className={`chip ${validoEmail(extrairEmail(v)) ? '' : 'chip--erro'}`} title={v}>
            {v.replace(/\s*<.*>/, '') || v}
            <button type="button" aria-label={`Remover ${v}`} onClick={() => onChange(valores.filter((x) => x !== v))}>
              <Icone nome="fechar" tam={12} />
            </button>
          </span>
        ))}
        <input
          ref={ref}
          value={texto}
          autoFocus={autoFocus}
          type="email"
          inputMode="email"
          autoCapitalize="off"
          autoCorrect="off"
          spellCheck={false}
          onChange={(e) => {
            const v = e.target.value;
            if (/[,;]$/.test(v)) adicionar(v.slice(0, -1));
            else setTexto(v);
          }}
          onKeyDown={(e) => {
            if (sugestoes.length && (e.key === 'ArrowDown' || e.key === 'ArrowUp')) {
              e.preventDefault();
              setSel((s) => (s + (e.key === 'ArrowDown' ? 1 : -1) + sugestoes.length) % sugestoes.length);
            } else if (e.key === 'Enter' || e.key === 'Tab') {
              if (sugestoes.length && texto) {
                e.preventDefault();
                escolher(sugestoes[sel]);
              } else if (texto.trim()) {
                e.preventDefault();
                adicionar(texto);
              }
            } else if (e.key === 'Backspace' && !texto && valores.length) {
              onChange(valores.slice(0, -1));
            }
          }}
          onBlur={() => setTimeout(() => texto.trim() && adicionar(texto), 150)}
          onPaste={(e) => {
            const t = e.clipboardData.getData('text');
            if (/[,;\n]/.test(t)) {
              e.preventDefault();
              adicionar(t.replace(/\n/g, ','));
            }
          }}
        />
      </div>
      {sugestoes.length > 0 && (
        <ul className="sugestoes" role="listbox">
          {sugestoes.map((c, i) => (
            <li key={c.email} role="option" aria-selected={i === sel} className={i === sel ? 'on' : ''} onMouseDown={(e) => (e.preventDefault(), escolher(c))}>
              <b>{c.nome || c.email}</b>
              {c.nome && <span>{c.email}</span>}
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

/** Envia o arquivo direto ao armazenamento, com progresso. */
function subir(destino: string, arquivo: File, tipo: string, aoAvancar: (p: number) => void): Promise<void> {
  return new Promise((ok, falhar) => {
    const x = new XMLHttpRequest();
    x.open('PUT', destino);
    x.setRequestHeader('Content-Type', tipo);
    x.upload.onprogress = (e) => e.lengthComputable && aoAvancar(Math.round((e.loaded / e.total) * 100));
    x.onload = () => (x.status < 300 ? ok() : falhar(new Error('Falha no envio do arquivo.')));
    x.onerror = () => falhar(new Error('Falha no envio do arquivo.'));
    x.send(arquivo);
  });
}

export function EditorRico({ htmlInicial, onChange, onArquivos }: { htmlInicial: string; onChange: (h: string) => void; onArquivos: (f: File[]) => void }) {
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (ref.current) ref.current.innerHTML = htmlInicial;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  const cmd = (c: string, v?: string) => {
    ref.current?.focus();
    document.execCommand(c, false, v);
    onChange(ref.current?.innerHTML || '');
  };
  const link = () => {
    const url = window.prompt('Endereço do link (https://...)');
    if (url) cmd('createLink', /^https?:|^mailto:/i.test(url) ? url : `https://${url}`);
  };
  const botoes: [string, string, () => void][] = [
    ['negrito', 'Negrito', () => cmd('bold')],
    ['italico', 'Itálico', () => cmd('italic')],
    ['sublinhado', 'Sublinhado', () => cmd('underline')],
    ['lista', 'Lista', () => cmd('insertUnorderedList')],
    ['listaNum', 'Lista numerada', () => cmd('insertOrderedList')],
    ['citacao', 'Citação', () => cmd('formatBlock', 'blockquote')],
    ['link', 'Inserir link', link],
    ['limpar', 'Limpar formatação', () => cmd('removeFormat')],
  ];
  return (
    <div className="editor">
      <div className="editor__barra" role="toolbar" aria-label="Formatação">
        {botoes.map(([ic, t, f]) => (
          <button key={ic} type="button" title={t} aria-label={t} onMouseDown={(e) => e.preventDefault()} onClick={f}>
            <Icone nome={ic} tam={17} />
          </button>
        ))}
      </div>
      <div
        ref={ref}
        className="editor__area"
        contentEditable
        suppressContentEditableWarning
        role="textbox"
        aria-multiline
        aria-label="Mensagem"
        onInput={() => onChange(ref.current?.innerHTML || '')}
        onPaste={(e) => {
          const arquivos = Array.from(e.clipboardData.files || []);
          if (arquivos.length) {
            e.preventDefault();
            onArquivos(arquivos);
          }
        }}
        onDrop={(e) => {
          const arquivos = Array.from(e.dataTransfer.files || []);
          if (arquivos.length) {
            e.preventDefault();
            onArquivos(arquivos);
          }
        }}
      />
    </div>
  );
}

export function Compor({
  inicial,
  enderecosDe,
  onFechar,
  onEnviar,
  onRascunhoSalvo,
}: {
  inicial: Rascunho;
  enderecosDe: string[];
  onFechar: (descartado: boolean) => void;
  onEnviar: (r: Rascunho) => void;
  onRascunhoSalvo?: () => void;
}) {
  const [r, setR] = useState<Rascunho>(inicial);
  const [mostrarCc, setMostrarCc] = useState(inicial.cc.length + inicial.cco.length > 0);
  const [salvo, setSalvo] = useState<'sim' | 'salvando' | 'nao'>('sim');
  const [arrastando, setArrastando] = useState(false);
  const [aviso, setAviso] = useState('');
  const sujo = useRef(false);
  const rRef = useRef(r);
  rRef.current = r;
  const inputArq = useRef<HTMLInputElement>(null);

  const atualizar = useCallback((p: Partial<Rascunho>) => {
    sujo.current = true;
    setSalvo('nao');
    setR((x) => ({ ...x, ...p }));
  }, []);

  const salvar = useCallback(async () => {
    if (!sujo.current) return;
    const atual = rRef.current;
    if (atual.anexos.some((a) => a.progresso < 100 && !a.erro)) return;
    sujo.current = false;
    setSalvo('salvando');
    try {
      const res = await api<{ id: string }>('/api/mail/rascunhos', {
        method: 'POST',
        json: {
          de: atual.de,
          para: atual.para,
          cc: atual.cc,
          cco: atual.cco,
          assunto: atual.assunto,
          html: atual.html,
          respondendoA: atual.respondendoA,
          rascunhoId: atual.rascunhoId,
          anexos: atual.anexos.filter((a) => a.url).map((a) => ({ url: a.url, pathname: a.pathname, filename: a.filename, contentType: a.contentType, size: a.size })),
          anexosEncaminhados: atual.encaminhados.map((a) => a.id),
        },
      });
      setR((x) => ({ ...x, rascunhoId: res.id }));
      setSalvo('sim');
      onRascunhoSalvo?.();
    } catch {
      sujo.current = true;
      setSalvo('nao');
    }
  }, [onRascunhoSalvo]);

  useEffect(() => {
    const t = setInterval(salvar, 5000);
    return () => clearInterval(t);
  }, [salvar]);

  async function anexar(arquivos: File[]) {
    for (const f of arquivos) {
      if (f.size > 28 * 1024 * 1024) {
        setAviso(`${f.name} passa de 28 MB e não pode ser anexado.`);
        continue;
      }
      const chave = `${Date.now()}-${Math.random().toString(36).slice(2)}`;
      const item: AnexoLocal = { chave, filename: f.name, size: f.size, contentType: f.type || 'application/octet-stream', progresso: 0 };
      setR((x) => ({ ...x, anexos: [...x.anexos, item] }));
      sujo.current = true;
      setSalvo('nao');
      try {
        const { caminho, destino } = await api<{ caminho: string; destino: string }>('/api/mail/upload', { method: 'POST', json: { nome: f.name } });
        await subir(destino, f, item.contentType, (p) => setR((x) => ({ ...x, anexos: x.anexos.map((a) => (a.chave === chave ? { ...a, progresso: Math.min(99, p) } : a)) })));
        setR((x) => ({ ...x, anexos: x.anexos.map((a) => (a.chave === chave ? { ...a, url: caminho, progresso: 100 } : a)) }));
      } catch (e) {
        setR((x) => ({ ...x, anexos: x.anexos.map((a) => (a.chave === chave ? { ...a, erro: e instanceof Error ? e.message : 'Falhou', progresso: 0 } : a)) }));
      }
    }
  }

  const enviando = r.anexos.some((a) => a.progresso < 100 && !a.erro);
  const totalDest = r.para.length + r.cc.length + r.cco.length;

  function tentarEnviar() {
    if (!totalDest) return setAviso('Adicione pelo menos um destinatário.');
    const invalidos = [...r.para, ...r.cc, ...r.cco].filter((v) => !validoEmail(extrairEmail(v)));
    if (invalidos.length) return setAviso(`Confira o endereço: ${invalidos[0]}`);
    if (enviando) return setAviso('Aguarde os anexos terminarem de carregar.');
    if (!r.assunto.trim() && !window.confirm('Enviar sem assunto?')) return;
    const texto = r.html.replace(/<[^>]+>/g, ' ').toLowerCase();
    if (/(anexo|anexei|segue em anexo|em anexo|attached)/.test(texto.split('escreveu:')[0]) && !r.anexos.length && !r.encaminhados.length) {
      if (!window.confirm('A mensagem fala em anexo, mas nenhum arquivo foi anexado. Enviar assim mesmo?')) return;
    }
    onEnviar({ ...r, anexos: r.anexos.filter((a) => a.url) });
  }

  async function descartar() {
    if (r.rascunhoId) {
      await api('/api/mail/mensagens', { method: 'DELETE', json: { ids: [r.rascunhoId] } }).catch(() => {});
    }
    onFechar(true);
  }

  async function fechar() {
    await salvar();
    onFechar(false);
  }

  return (
    <div className="compor-fundo" onMouseDown={(e) => e.target === e.currentTarget && fechar()}>
      <section
        className={`compor ${arrastando ? 'compor--arrastando' : ''}`}
        role="dialog"
        aria-label={r.titulo || 'Nova mensagem'}
        onDragOver={(e) => {
          if (e.dataTransfer.types.includes('Files')) {
            e.preventDefault();
            setArrastando(true);
          }
        }}
        onDragLeave={() => setArrastando(false)}
        onDrop={(e) => {
          setArrastando(false);
          const f = Array.from(e.dataTransfer.files || []);
          if (f.length) {
            e.preventDefault();
            anexar(f);
          }
        }}
        onKeyDown={(e) => {
          if ((e.metaKey || e.ctrlKey) && e.key === 'Enter') tentarEnviar();
          if (e.key === 'Escape') fechar();
        }}
      >
        <header className="compor__topo">
          <button type="button" className="icone-btn" onClick={fechar} aria-label="Fechar e salvar rascunho">
            <Icone nome="fechar" />
          </button>
          <h2>{r.titulo || 'Nova mensagem'}</h2>
          <span className="compor__salvo">{salvo === 'salvando' ? 'Salvando...' : salvo === 'sim' && r.rascunhoId ? 'Rascunho salvo' : ''}</span>
          <button type="button" className="btn-enviar" onClick={tentarEnviar} disabled={enviando}>
            <Icone nome="enviar" tam={17} />
            <span>Enviar</span>
          </button>
        </header>

        <div className="compor__campos">
          <label className="campo-end campo-de">
            <span className="campo-end__rotulo">De</span>
            <select value={r.de} onChange={(e) => atualizar({ de: e.target.value })}>
              {enderecosDe.map((e) => (
                <option key={e}>{e}</option>
              ))}
            </select>
          </label>
          <div className="campo-linha">
            <CampoEnderecos rotulo="Para" valores={r.para} onChange={(para) => atualizar({ para })} autoFocus={!r.para.length} />
            {!mostrarCc && (
              <button type="button" className="link-btn" onClick={() => setMostrarCc(true)}>
                Cc/Cco
              </button>
            )}
          </div>
          {mostrarCc && (
            <>
              <CampoEnderecos rotulo="Cc" valores={r.cc} onChange={(cc) => atualizar({ cc })} />
              <CampoEnderecos rotulo="Cco" valores={r.cco} onChange={(cco) => atualizar({ cco })} />
            </>
          )}
          <label className="campo-end">
            <span className="campo-end__rotulo">Assunto</span>
            <input className="campo-assunto" value={r.assunto} onChange={(e) => atualizar({ assunto: e.target.value })} autoFocus={r.para.length > 0 && !r.assunto} />
          </label>
        </div>

        <EditorRico htmlInicial={r.html} onChange={(html) => atualizar({ html })} onArquivos={anexar} />

        {(r.anexos.length > 0 || r.encaminhados.length > 0) && (
          <ul className="compor__anexos">
            {r.encaminhados.map((a) => (
              <li key={a.id} className="anexo-chip">
                <Icone nome="clipe" tam={15} />
                <span className="anexo-chip__nome">{a.filename}</span>
                <small>{tamanho(a.size)}</small>
                <button type="button" aria-label="Remover anexo" onClick={() => atualizar({ encaminhados: r.encaminhados.filter((x) => x.id !== a.id) })}>
                  <Icone nome="fechar" tam={13} />
                </button>
              </li>
            ))}
            {r.anexos.map((a) => (
              <li key={a.chave} className={`anexo-chip ${a.erro ? 'anexo-chip--erro' : ''}`}>
                <Icone nome="clipe" tam={15} />
                <span className="anexo-chip__nome">{a.filename}</span>
                <small>{a.erro ? 'falhou' : a.progresso < 100 ? `${a.progresso}%` : tamanho(a.size)}</small>
                {a.progresso < 100 && !a.erro && <i className="anexo-chip__barra" style={{ width: `${a.progresso}%` }} />}
                <button type="button" aria-label="Remover anexo" onClick={() => atualizar({ anexos: r.anexos.filter((x) => x.chave !== a.chave) })}>
                  <Icone nome="fechar" tam={13} />
                </button>
              </li>
            ))}
          </ul>
        )}

        {aviso && (
          <p className="compor__aviso" role="alert" onClick={() => setAviso('')}>
            {aviso}
          </p>
        )}

        <footer className="compor__base">
          <input ref={inputArq} type="file" multiple hidden onChange={(e) => (anexar(Array.from(e.target.files || [])), (e.target.value = ''))} />
          <button type="button" className="icone-btn" onClick={() => inputArq.current?.click()} aria-label="Anexar arquivos" title="Anexar arquivos">
            <Icone nome="clipe" />
          </button>
          <span className="compor__dica">Arraste ou cole arquivos aqui</span>
          <button type="button" className="icone-btn icone-btn--perigo" onClick={descartar} aria-label="Descartar" title="Descartar">
            <Icone nome="lixeira" />
          </button>
        </footer>
      </section>
    </div>
  );
}
