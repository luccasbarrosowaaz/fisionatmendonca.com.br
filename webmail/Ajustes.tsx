import { useEffect, useState } from 'react';
import { EditorRico } from './Compor';
import { Icone, api } from './util';

export type Config = { nome: string; assinatura: string; enderecos: string[]; dominio: string; padrao: string };

type Situacao = { recebendo: boolean; dominio: string | null; erro: string | null };

function base64ParaUint8(b64: string) {
  const pad = '='.repeat((4 - (b64.length % 4)) % 4);
  const s = atob((b64 + pad).replace(/-/g, '+').replace(/_/g, '/'));
  return Uint8Array.from(s, (c) => c.charCodeAt(0));
}

export async function ativarNotificacoes(teste = true): Promise<string> {
  if (!('serviceWorker' in navigator) || !('PushManager' in window)) {
    const ios = /iphone|ipad|ipod/i.test(navigator.userAgent);
    return ios
      ? 'No iPhone, as notificações funcionam com o app instalado: toque em Compartilhar e depois em "Adicionar à Tela de Início". Abra pelo ícone e ative aqui.'
      : 'Este navegador não suporta notificações.';
  }
  const perm = await Notification.requestPermission();
  if (perm !== 'granted') return 'Permissão de notificações negada. Ative nas configurações do navegador.';
  const reg = await navigator.serviceWorker.ready;
  const { chave } = await api<{ chave: string }>('/api/mail/push');
  let sub = await reg.pushManager.getSubscription();
  if (!sub) sub = await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: base64ParaUint8(chave) as BufferSource });
  await api('/api/mail/push', { method: 'POST', json: { assinatura: sub.toJSON(), teste } });
  return 'Notificações ativadas neste aparelho.';
}

export function Ajustes({ config, onFechar, onSalvo, onSair }: { config: Config; onFechar: () => void; onSalvo: (c: Config) => void; onSair: () => void }) {
  const [nome, setNome] = useState(config.nome);
  const [assinatura, setAssinatura] = useState(config.assinatura);
  const [enderecos, setEnderecos] = useState(config.enderecos);
  const [novoEnd, setNovoEnd] = useState('');
  const [msg, setMsg] = useState('');
  const [senhaAtual, setSenhaAtual] = useState('');
  const [novaSenha, setNovaSenha] = useState('');
  const [situacao, setSituacao] = useState<Situacao | null>(null);
  const [ocupado, setOcupado] = useState('');
  const [push, setPush] = useState('');

  async function carregarSituacao() {
    try {
      setSituacao(await api<Situacao>('/api/mail/situacao'));
    } catch (e) {
      setSituacao({ recebendo: false, dominio: null, erro: e instanceof Error ? e.message : 'erro' });
    }
  }
  useEffect(() => {
    carregarSituacao();
  }, []);

  async function salvar() {
    setOcupado('salvar');
    try {
      const r = await api<Config>('/api/mail/config', { method: 'PUT', json: { nome, assinatura, enderecos } });
      onSalvo({ ...config, ...r });
      setMsg('Preferências salvas.');
    } catch (e) {
      setMsg(e instanceof Error ? e.message : 'Erro ao salvar.');
    }
    setOcupado('');
  }

  async function mudarSenha() {
    setOcupado('senha');
    try {
      await api('/api/mail/config', { method: 'PUT', json: { senhaAtual, novaSenha } });
      setSenhaAtual('');
      setNovaSenha('');
      setMsg('Senha alterada. Ela vale também para o painel do site.');
    } catch (e) {
      setMsg(e instanceof Error ? e.message : 'Erro ao trocar a senha.');
    }
    setOcupado('');
  }

  async function sincronizar() {
    setOcupado('sync');
    try {
      const r = await api<{ importados: number }>('/api/mail/sincronizar?forcar=1', { method: 'POST' });
      setMsg(r.importados ? `${r.importados} mensagem(ns) importada(s).` : 'Tudo em dia. Nenhuma mensagem nova.');
    } catch (e) {
      setMsg(e instanceof Error ? e.message : 'Falha ao sincronizar.');
    }
    setOcupado('');
  }

  const ios = typeof navigator !== 'undefined' && /iphone|ipad|ipod/i.test(navigator.userAgent);
  const instalado = typeof window !== 'undefined' && (window.matchMedia('(display-mode: standalone)').matches || (navigator as unknown as { standalone?: boolean }).standalone);
  const recebendo = Boolean(situacao?.recebendo);

  return (
    <div className="modal-fundo" onMouseDown={(e) => e.target === e.currentTarget && onFechar()}>
      <section className="modal" role="dialog" aria-label="Ajustes">
        <header className="modal__topo">
          <h2>Ajustes</h2>
          <button type="button" className="icone-btn" onClick={onFechar} aria-label="Fechar">
            <Icone nome="fechar" />
          </button>
        </header>
        <div className="modal__corpo">
          {msg && (
            <p className="modal__msg" role="status" onClick={() => setMsg('')}>
              {msg}
            </p>
          )}

          <h3>Recebimento</h3>
          <div className="situacao">
            <span className={`ponto ${recebendo ? 'ponto--ok' : 'ponto--alerta'}`} />
            <div>
              <b>{situacao ? (recebendo ? 'Recebimento automático ativo' : 'Recebimento automático não encontrado') : 'Verificando...'}</b>
              <p>
                {recebendo
                  ? `Tudo o que chega em qualquer endereço @${config.dominio} aparece na Entrada na hora.`
                  : 'Confira o webhook no Resend. Enquanto isso, as mensagens entram quando o webmail está aberto.'}
              </p>
              {situacao?.dominio && situacao.dominio !== 'verified' && <p className="erro-txt">O domínio ainda não foi verificado no Resend, então o envio pode falhar.</p>}
              {situacao?.erro && <p className="erro-txt">{situacao.erro}</p>}
            </div>
          </div>
          <div className="linha-botoes">
            <button type="button" className="btn-linha" onClick={sincronizar} disabled={ocupado === 'sync'}>
              {ocupado === 'sync' ? 'Sincronizando...' : 'Buscar mensagens agora'}
            </button>
          </div>

          <h3>Identidade</h3>
          <label className="campo-form">
            <span>Nome exibido ao enviar</span>
            <input value={nome} onChange={(e) => setNome(e.target.value)} maxLength={80} />
          </label>
          <div className="campo-form">
            <span>Enviar como</span>
            <ul className="lista-end">
              {enderecos.map((e) => (
                <li key={e}>
                  {e}
                  {e !== config.padrao ? (
                    <button type="button" aria-label={`Remover ${e}`} onClick={() => setEnderecos(enderecos.filter((x) => x !== e))}>
                      <Icone nome="fechar" tam={14} />
                    </button>
                  ) : (
                    <small>principal</small>
                  )}
                </li>
              ))}
            </ul>
            <div className="add-end">
              <input
                value={novoEnd}
                onChange={(e) => setNovoEnd(e.target.value.replace(/\s/g, '').toLowerCase())}
                placeholder="sac"
                autoCapitalize="off"
                onKeyDown={(e) => e.key === 'Enter' && (e.preventDefault(), (e.currentTarget.nextElementSibling?.nextElementSibling as HTMLButtonElement)?.click())}
              />
              <span>@{config.dominio}</span>
              <button
                type="button"
                className="btn-linha"
                onClick={() => {
                  const local = novoEnd.replace(/@.*/, '');
                  if (!/^[a-z0-9._-]+$/.test(local)) return setMsg('Use só letras, números, ponto, hífen ou sublinhado.');
                  const end = `${local}@${config.dominio}`;
                  if (!enderecos.includes(end)) setEnderecos([...enderecos, end]);
                  setNovoEnd('');
                }}
              >
                Adicionar
              </button>
            </div>
            <small className="ajuda">Qualquer mensagem enviada para um endereço @{config.dominio} já chega nesta caixa. Aqui você escolhe de quais endereços pode responder.</small>
          </div>
          <div className="campo-form">
            <span>Assinatura</span>
            <EditorRico htmlInicial={assinatura} onChange={setAssinatura} onArquivos={() => {}} />
          </div>
          <button type="button" className="btn-ouro" onClick={salvar} disabled={ocupado === 'salvar'}>
            {ocupado === 'salvar' ? 'Salvando...' : 'Salvar preferências'}
          </button>

          <h3>Notificações</h3>
          <p className="ajuda">Receba um aviso no celular a cada e-mail novo.</p>
          {ios && !instalado && (
            <p className="dica-ios">
              No iPhone: toque em <b>Compartilhar</b> e em <b>Adicionar à Tela de Início</b>. Depois abra o Nat Mail pelo ícone e ative as notificações aqui.
            </p>
          )}
          <button
            type="button"
            className="btn-linha"
            onClick={async () => {
              setPush('Ativando...');
              try {
                setPush(await ativarNotificacoes());
              } catch (e) {
                setPush(e instanceof Error ? e.message : 'Não foi possível ativar.');
              }
            }}
          >
            <Icone nome="sino" tam={16} /> Ativar notificações neste aparelho
          </button>
          {push && <p className="ajuda">{push}</p>}

          <h3>Segurança</h3>
          <label className="campo-form">
            <span>Senha atual</span>
            <input type="password" value={senhaAtual} onChange={(e) => setSenhaAtual(e.target.value)} autoComplete="current-password" />
          </label>
          <label className="campo-form">
            <span>Nova senha (mínimo 10 caracteres)</span>
            <input type="password" value={novaSenha} onChange={(e) => setNovaSenha(e.target.value)} autoComplete="new-password" />
          </label>
          <div className="linha-botoes">
            <button type="button" className="btn-linha" onClick={mudarSenha} disabled={!senhaAtual || novaSenha.length < 10 || ocupado === 'senha'}>
              Trocar senha
            </button>
            <button type="button" className="btn-linha btn-linha--perigo" onClick={onSair}>
              <Icone nome="sair" tam={16} /> Sair deste aparelho
            </button>
          </div>
        </div>
      </section>
    </div>
  );
}
