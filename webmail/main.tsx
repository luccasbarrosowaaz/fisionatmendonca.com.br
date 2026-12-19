import { createRoot } from 'react-dom/client';
import { Entrar } from './Entrar';
import { Webmail } from './Webmail';
import './email.css';

async function iniciar() {
  const raiz = createRoot(document.getElementById('app')!);
  const s = await fetch('/api/mail/sessao', { cache: 'no-store' }).then((r) => r.json()).catch(() => ({ ok: false }));
  const p = new URLSearchParams(location.search), m = p.get('m');
  const entrada = location.pathname.replace(/\/$/, '') === '/email/entrar';
  if (s.ok && entrada) return location.replace('/email');
  if (!s.ok && !entrada) history.replaceState(null, '', '/email/entrar');
  raiz.render(<div className="app-email">{s.ok ? <Webmail inicial={{ m: m && /^[0-9a-f-]{36}$/i.test(m) ? m : null, escrever: p.has('escrever') }} /> : <Entrar />}</div>);
}
iniciar();
