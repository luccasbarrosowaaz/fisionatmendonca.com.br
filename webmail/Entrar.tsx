import { useState } from 'react';

export function Entrar() {
  const [email, setEmail] = useState('');
  const [senha, setSenha] = useState('');
  const [criando, setCriando] = useState(false);
  const [erro, setErro] = useState('');
  const [aviso, setAviso] = useState('');
  const [enviando, setEnviando] = useState(false);

  async function enviar(e: React.FormEvent) {
    e.preventDefault();
    setEnviando(true);
    setErro('');
    setAviso('');
    try {
      const r = await fetch(criando ? '/api/mail/acesso' : '/api/mail/login', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ email, senha }) });
      const j = await r.json().catch(() => ({}));
      if (!r.ok) throw new Error(j.erro || 'Não foi possível entrar.');
      if (!criando) {
        window.location.href = '/email';
        return;
      }
      setCriando(false);
      setAviso('Quase lá: confirme pelo link que enviamos ao seu e-mail e depois volte aqui para entrar.');
    } catch (err) {
      setErro(err instanceof Error ? err.message : 'Não foi possível entrar.');
    }
    setEnviando(false);
  }

  return (
    <main className="entrar">
      <form className="entrar__caixa" onSubmit={enviar}>
        <img src="/email/marca-branca.png" alt="Natalia Mendonça" width={240} height={69} />
        <p>contato@fisionatmendonca.com.br</p>
        {aviso && <p className="entrar__aviso" role="status">{aviso}</p>}
        <label className="entrar__campo">
          <span>Seu e-mail de acesso</span>
          <input type="email" value={email} onChange={(e) => setEmail(e.target.value)} autoComplete="username" autoCapitalize="off" autoFocus required />
        </label>
        <label className="entrar__campo">
          <span>{criando ? 'Crie uma senha (mínimo 10 caracteres)' : 'Senha'}</span>
          <input type="password" value={senha} onChange={(e) => setSenha(e.target.value)} autoComplete={criando ? 'new-password' : 'current-password'} minLength={criando ? 10 : undefined} required />
        </label>
        {erro && <p className="entrar__erro" role="alert">{erro}</p>}
        <button className="btn-ouro btn-ouro--cheio" disabled={enviando || !senha || !email}>
          {enviando ? 'Aguarde...' : criando ? 'Criar meu acesso' : 'Entrar'}
        </button>
        <button type="button" className="entrar__troca" onClick={() => (setCriando(!criando), setErro(''), setAviso(''))}>
          {criando ? 'Já tenho acesso' : 'Primeiro acesso? Criar senha'}
        </button>
      </form>
    </main>
  );
}
