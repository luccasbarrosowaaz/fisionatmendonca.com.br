export type Endereco = { nome?: string; email: string };
export type Anexo = { id: string; message_uuid: string; filename: string; content_type: string; size: number; content_id?: string | null; disposition?: string | null };
export type Item = {
  id: string;
  folder: string;
  direction: 'in' | 'out';
  from_name: string | null;
  from_email: string | null;
  to_addrs: Endereco[];
  received_for: string[];
  subject: string;
  snippet: string;
  is_read: boolean;
  is_starred: boolean;
  has_attachments: boolean;
  sent_at: string;
  thread_key: string | null;
  status: string;
};
export type Mensagem = Item & {
  html: string | null;
  text_body: string | null;
  cc_addrs: Endereco[];
  bcc_addrs: Endereco[];
  reply_to: Endereco[];
  message_id: string | null;
  in_reply_to: string | null;
  anexos: Anexo[];
};

const P: Record<string, string> = {
  menu: 'M4 6h16M4 12h16M4 18h16',
  lapis: 'M12 20h9M16.5 3.5a2.12 2.12 0 0 1 3 3L7 19l-4 1 1-4Z',
  entrada: 'M22 12h-6l-2 3h-4l-2-3H2M5.45 5.11 2 12v6a2 2 0 0 0 2 2h16a2 2 0 0 0 2-2v-6l-3.45-6.89A2 2 0 0 0 16.76 4H7.24a2 2 0 0 0-1.79 1.11z',
  estrela: 'M12 2l3.09 6.26L22 9.27l-5 4.87 1.18 6.88L12 17.77l-6.18 3.25L7 14.14 2 9.27l6.91-1.01L12 2z',
  enviar: 'M22 2 11 13M22 2l-7 20-4-9-9-4 20-7z',
  rascunho: 'M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8zM14 2v6h6M8 13h8M8 17h5',
  arquivo: 'M21 8v13H3V8M1 3h22v5H1zM10 12h4',
  lixeira: 'M3 6h18M8 6V4a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2M19 6l-1 14a2 2 0 0 1-2 2H8a2 2 0 0 1-2-2L5 6M10 11v6M14 11v6',
  spam: 'M7.86 2h8.28L22 7.86v8.28L16.14 22H7.86L2 16.14V7.86zM12 8v4M12 16h.01',
  busca: 'M11 19a8 8 0 1 0 0-16 8 8 0 0 0 0 16zM21 21l-4.35-4.35',
  atualizar: 'M23 4v6h-6M1 20v-6h6M3.51 9a9 9 0 0 1 14.85-3.36L23 10M1 14l4.64 4.36A9 9 0 0 0 20.49 15',
  voltar: 'M19 12H5M12 19l-7-7 7-7',
  responder: 'M9 17l-5-5 5-5M20 18v-2a4 4 0 0 0-4-4H4',
  responderTodos: 'M7 17l-5-5 5-5M12 17l-5-5 5-5M22 18v-2a4 4 0 0 0-4-4H7',
  encaminhar: 'M15 17l5-5-5-5M4 18v-2a4 4 0 0 1 4-4h12',
  clipe: 'M21.44 11.05l-9.19 9.19a6 6 0 0 1-8.49-8.49l9.19-9.19a4 4 0 0 1 5.66 5.66l-9.2 9.19a2 2 0 0 1-2.83-2.83l8.49-8.48',
  fechar: 'M18 6 6 18M6 6l12 12',
  check: 'M20 6 9 17l-5-5',
  ajustes: 'M4 21v-7M4 10V3M12 21v-9M12 8V3M20 21v-5M20 12V3M1 14h6M9 8h6M17 16h6',
  envelope: 'M4 4h16a2 2 0 0 1 2 2v12a2 2 0 0 1-2 2H4a2 2 0 0 1-2-2V6a2 2 0 0 1 2-2zM22 6l-10 7L2 6',
  restaurar: 'M3 7v6h6M21 17a9 9 0 0 0-15-6.7L3 13',
  sair: 'M9 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h4M16 17l5-5-5-5M21 12H9',
  imprimir: 'M6 9V2h12v7M6 18H4a2 2 0 0 1-2-2v-5a2 2 0 0 1 2-2h16a2 2 0 0 1 2 2v5a2 2 0 0 1-2 2h-2M6 14h12v8H6z',
  baixar: 'M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4M7 10l5 5 5-5M12 15V3',
  sino: 'M18 8A6 6 0 0 0 6 8c0 7-3 9-3 9h18s-3-2-3-9M13.73 21a2 2 0 0 1-3.46 0',
  negrito: 'M6 4h8a4 4 0 0 1 0 8H6zM6 12h9a4 4 0 0 1 0 8H6z',
  italico: 'M19 4h-9M14 20H5M15 4 9 20',
  sublinhado: 'M6 3v7a6 6 0 0 0 12 0V3M4 21h16',
  lista: 'M8 6h13M8 12h13M8 18h13M3 6h.01M3 12h.01M3 18h.01',
  listaNum: 'M10 6h11M10 12h11M10 18h11M4 6h1v4M4 10h2M6 18H4c0-1 2-2 2-3s-1-1.5-2-1',
  link: 'M10 13a5 5 0 0 0 7.54.54l3-3a5 5 0 0 0-7.07-7.07l-1.72 1.71M14 11a5 5 0 0 0-7.54-.54l-3 3a5 5 0 0 0 7.07 7.07l1.71-1.71',
  citacao: 'M6 17h3l2-4V7H5v6h3zM14 17h3l2-4V7h-6v6h3z',
  limpar: 'M4 7V4h16v3M9 20h6M12 4v16',
  olho: 'M1 12s4-8 11-8 11 8 11 8-4 8-11 8-11-8-11-8zM12 15a3 3 0 1 0 0-6 3 3 0 0 0 0 6z',
  mais: 'M12 5h.01M12 12h.01M12 19h.01',
  caixa: 'M3 3h18v18H3zM3 9h18M9 21V9',
};

export function Icone({ nome, tam = 20, cheio = false, className }: { nome: keyof typeof P | string; tam?: number; cheio?: boolean; className?: string }) {
  return (
    <svg
      className={className}
      width={tam}
      height={tam}
      viewBox="0 0 24 24"
      fill={cheio ? 'currentColor' : 'none'}
      stroke="currentColor"
      strokeWidth={nome === 'mais' ? 3 : 1.7}
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden
    >
      <path d={P[nome] || ''} />
    </svg>
  );
}

export function quando(iso: string, completo = false): string {
  const d = new Date(iso);
  const hoje = new Date();
  const hh = d.toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' });
  if (completo) {
    return d.toLocaleDateString('pt-BR', { weekday: 'short', day: '2-digit', month: 'short', year: 'numeric' }) + ', ' + hh;
  }
  if (d.toDateString() === hoje.toDateString()) return hh;
  const ontem = new Date(hoje);
  ontem.setDate(hoje.getDate() - 1);
  if (d.toDateString() === ontem.toDateString()) return 'ontem';
  if (d.getFullYear() === hoje.getFullYear()) return d.toLocaleDateString('pt-BR', { day: '2-digit', month: 'short' }).replace('.', '');
  return d.toLocaleDateString('pt-BR', { day: '2-digit', month: '2-digit', year: '2-digit' });
}

export function tamanho(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${Math.round(bytes / 1024)} KB`;
  return `${(bytes / 1024 / 1024).toFixed(1).replace('.', ',')} MB`;
}

const CORES = ['#287c8f', '#073542', '#c96f2e', '#3d8f7c', '#4a6b8a', '#8a5a44', '#1f5f6e', '#a5622b'];
export function Avatar({ nome, email, tam = 38 }: { nome?: string | null; email?: string | null; tam?: number }) {
  const base = (nome || email || '?').trim();
  const partes = base.replace(/[<>"@].*$/, '').split(/[\s._-]+/).filter(Boolean);
  const ini = ((partes[0]?.[0] || '?') + (partes[1]?.[0] || '')).toUpperCase();
  let h = 0;
  for (const c of email || base) h = (h * 31 + c.charCodeAt(0)) >>> 0;
  return (
    <span className="avatar" style={{ width: tam, height: tam, background: CORES[h % CORES.length], fontSize: tam * 0.38 }} aria-hidden>
      {ini}
    </span>
  );
}

export function nomeDe(e?: Endereco | null): string {
  if (!e) return '';
  return e.nome || e.email;
}

/** Limpa HTML de e-mail para exibir ou citar com segurança. */
export function limparHtml(html: string, opcoes: { bloquearExternas?: boolean } = {}): { html: string; bloqueadas: number } {
  if (typeof window === 'undefined') return { html: '', bloqueadas: 0 };
  const doc = new DOMParser().parseFromString(html || '', 'text/html');
  doc.querySelectorAll('script,iframe,object,embed,link[rel="import"],meta[http-equiv],form,input,button,textarea,select,frame,frameset,base').forEach((n) => n.remove());
  let bloqueadas = 0;
  doc.querySelectorAll('*').forEach((el) => {
    for (const at of Array.from(el.attributes)) {
      const n = at.name.toLowerCase();
      const v = at.value.trim().toLowerCase();
      if (n.startsWith('on') || n === 'srcdoc' || n === 'formaction') el.removeAttribute(at.name);
      else if ((n === 'href' || n === 'src' || n === 'xlink:href' || n === 'action') && (v.startsWith('javascript:') || v.startsWith('vbscript:') || v.startsWith('data:text/html')))
        el.removeAttribute(at.name);
    }
    if (el.tagName === 'A') {
      el.setAttribute('target', '_blank');
      el.setAttribute('rel', 'noopener noreferrer');
    }
    if (opcoes.bloquearExternas && el.tagName === 'IMG') {
      const src = el.getAttribute('src') || '';
      if (/^https?:/i.test(src)) {
        el.setAttribute('data-bloqueada', src);
        el.removeAttribute('src');
        el.removeAttribute('srcset');
        bloqueadas++;
      }
    }
  });
  return { html: doc.body.innerHTML, bloqueadas };
}

export function escapar(s: string): string {
  return (s || '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
}

export function textoParaHtml(t: string): string {
  return escapar(t || '')
    .replace(/(https?:\/\/[^\s<]+)/g, '<a href="$1" target="_blank" rel="noopener noreferrer">$1</a>')
    .replace(/\n/g, '<br>');
}

export async function api<T = unknown>(url: string, init?: RequestInit & { json?: unknown }): Promise<T> {
  const r = await fetch(url, {
    ...init,
    headers: { ...(init?.json !== undefined ? { 'Content-Type': 'application/json' } : {}), ...(init?.headers || {}) },
    body: init?.json !== undefined ? JSON.stringify(init.json) : init?.body,
    cache: 'no-store',
  });
  if (r.status === 401) {
    window.location.href = '/email/entrar';
    throw new Error('Sessão expirada.');
  }
  const j = await r.json().catch(() => ({}));
  if (!r.ok) throw new Error((j as { erro?: string }).erro || 'Algo deu errado.');
  return j as T;
}
