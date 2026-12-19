-- Webmail (/email): mensagens, anexos e configurações. Tudo fica no esquema nat, sem acesso direto pela API.
create table nat.mail_usuario (email text primary key);
insert into nat.mail_usuario values ('natalia.m.fisioterapia@gmail.com'), ('fisionatmendonca@gmail.com'), ('luccas@waaz.com.br');

create table nat.mail_config (chave text primary key, valor jsonb not null, atualizado timestamptz not null default now());

create table nat.mail_mensagem (
  id uuid primary key default gen_random_uuid(),
  folder text not null default 'inbox' check (folder in ('inbox','sent','drafts','archive','trash','spam')),
  previous_folder text,
  direction text not null check (direction in ('in','out')),
  resend_id text unique,
  message_id text, in_reply_to text, references_header text, thread_key text,
  from_name text, from_email text,
  to_addrs jsonb not null default '[]', cc_addrs jsonb not null default '[]', bcc_addrs jsonb not null default '[]',
  reply_to jsonb not null default '[]', received_for jsonb not null default '[]',
  subject text not null default '', snippet text not null default '', html text, text_body text,
  is_read boolean not null default false, is_starred boolean not null default false,
  has_attachments boolean not null default false, status text not null default 'received',
  sent_at timestamptz not null default now(), updated_at timestamptz not null default now()
);
create index mail_mensagem_pasta on nat.mail_mensagem (folder, sent_at desc);
create index mail_mensagem_conversa on nat.mail_mensagem (thread_key);
create index mail_mensagem_message_id on nat.mail_mensagem (message_id);

create table nat.mail_anexo (
  id uuid primary key default gen_random_uuid(),
  message_uuid uuid not null references nat.mail_mensagem(id) on delete cascade,
  filename text not null, content_type text not null default 'application/octet-stream', size bigint not null default 0,
  caminho text, resend_anexo_id text, content_id text, disposition text, created_at timestamptz not null default now()
);
create index mail_anexo_mensagem on nat.mail_anexo (message_uuid);

create table nat.mail_push (endpoint text primary key, assinatura jsonb not null, criado timestamptz not null default now());

alter table nat.mail_usuario enable row level security;
alter table nat.mail_config enable row level security;
alter table nat.mail_mensagem enable row level security;
alter table nat.mail_anexo enable row level security;
alter table nat.mail_push enable row level security;

create function public.nat_mail_acesso() returns boolean language sql stable security definer set search_path='' as $$
  select exists(select 1 from nat.mail_usuario m join auth.users u on lower(u.email)=m.email
    where u.id=auth.uid() and u.email_confirmed_at is not null)
$$;
create function nat.mail_exigir() returns void language plpgsql stable security definer set search_path='' as $$
begin if not public.nat_mail_acesso() then raise exception 'Acesso restrito' using errcode='42501'; end if; end $$;

-- A chave do webhook é derivada de um segredo que só existe na Vercel. Aqui fica apenas o hash.
create function nat.mail_chave_ok(chave text) returns boolean language sql stable security definer set search_path='' as $$
  select coalesce(length(mail_chave_ok.chave) >= 32 and exists(select 1 from nat.mail_config c where c.chave='webhook_hash'
    and c.valor #>> '{}' = encode(sha256(convert_to(mail_chave_ok.chave,'UTF8')),'hex')), false)
$$;

create function public.nat_mail_config_ler() returns jsonb language plpgsql stable security definer set search_path='' as $$
begin perform nat.mail_exigir();
  return (select coalesce(jsonb_object_agg(chave, valor), '{}') from nat.mail_config); end $$;
create function public.nat_mail_config_salvar(p_chave text, p_valor jsonb) returns void language plpgsql security definer set search_path='' as $$
begin perform nat.mail_exigir();
  if p_chave not in ('preferencias','vapid','webhook_hash','ultimo_sync') then raise exception 'Configuração inválida'; end if;
  insert into nat.mail_config(chave,valor) values (p_chave,p_valor)
  on conflict (chave) do update set valor=excluded.valor, atualizado=now(); end $$;

create function public.nat_mail_contagens() returns jsonb language plpgsql stable security definer set search_path='' as $$
begin perform nat.mail_exigir();
  return (select jsonb_build_object(
    'inbox', count(*) filter (where folder='inbox' and not is_read),
    'spam', count(*) filter (where folder='spam' and not is_read),
    'drafts', count(*) filter (where folder='drafts'),
    'starred', count(*) filter (where is_starred and folder not in ('trash','spam'))) from nat.mail_mensagem); end $$;

create function public.nat_mail_lista(p_pasta text, p_busca text, p_antes timestamptz, p_limite integer) returns jsonb language plpgsql stable security definer set search_path='' as $$
declare b text := '%'||replace(replace(replace(coalesce(p_busca,''),'\','\\'),'%','\%'),'_','\_')||'%';
begin perform nat.mail_exigir();
  return (select coalesce(jsonb_agg(to_jsonb(x) order by x.sent_at desc),'[]') from (
    select id, folder, direction, from_name, from_email, to_addrs, received_for, subject, snippet, is_read, is_starred, has_attachments, sent_at, thread_key, status
    from nat.mail_mensagem
    where (case when p_pasta='starred' then is_starred and folder not in ('trash','spam') else folder=p_pasta end)
      and (coalesce(p_busca,'')='' or subject ilike b or from_email ilike b or coalesce(from_name,'') ilike b or to_addrs::text ilike b or coalesce(text_body,'') ilike b)
      and (p_antes is null or sent_at < p_antes)
    order by sent_at desc limit least(greatest(p_limite,1),101)) x); end $$;

create function public.nat_mail_ler(p_id uuid) returns jsonb language plpgsql security definer set search_path='' as $$
declare m nat.mail_mensagem; ids uuid[];
begin perform nat.mail_exigir();
  select * into m from nat.mail_mensagem where id=p_id;
  if not found then return null; end if;
  if m.thread_key is not null and m.folder <> 'drafts' then
    select array_agg(id) into ids from (select id from nat.mail_mensagem
      where id=p_id or (thread_key=m.thread_key and folder not in ('drafts','trash')) order by sent_at desc limit 60) t;
  else ids := array[p_id]; end if;
  update nat.mail_mensagem set is_read=true where id=any(ids) and not is_read;
  return (select jsonb_agg(to_jsonb(x) || jsonb_build_object('anexos',
      (select coalesce(jsonb_agg(jsonb_build_object('id',a.id,'message_uuid',a.message_uuid,'filename',a.filename,'content_type',a.content_type,'size',a.size,'content_id',a.content_id,'disposition',a.disposition) order by a.created_at, a.id),'[]')
       from nat.mail_anexo a where a.message_uuid=x.id)) order by x.sent_at)
    from nat.mail_mensagem x where x.id=any(ids)); end $$;

create function public.nat_mail_acao(p_ids uuid[], p_acao text, p_pasta text) returns void language plpgsql security definer set search_path='' as $$
begin perform nat.mail_exigir();
  if p_acao in ('lida','nao_lida') then update nat.mail_mensagem set is_read=(p_acao='lida'), updated_at=now() where id=any(p_ids);
  elsif p_acao in ('estrela','sem_estrela') then update nat.mail_mensagem set is_starred=(p_acao='estrela'), updated_at=now() where id=any(p_ids);
  elsif p_acao='mover' then
    if p_pasta is null or p_pasta not in ('inbox','sent','drafts','archive','trash','spam') then raise exception 'Pasta inválida'; end if;
    update nat.mail_mensagem set previous_folder=case when p_pasta='trash' and folder<>'trash' then folder else previous_folder end, folder=p_pasta, updated_at=now() where id=any(p_ids);
  elsif p_acao='restaurar' then
    update nat.mail_mensagem set folder=coalesce(previous_folder, case when direction='out' then 'sent' else 'inbox' end), updated_at=now() where id=any(p_ids);
  else raise exception 'Ação inválida'; end if; end $$;

-- Exclui de vez (só lixeira, spam e rascunhos) e devolve os arquivos que ninguém mais usa.
create function public.nat_mail_excluir(p_ids uuid[], p_esvaziar text) returns jsonb language plpgsql security definer set search_path='' as $$
declare alvo uuid[]; arquivos text[];
begin perform nat.mail_exigir();
  if p_esvaziar in ('trash','spam') then select array_agg(id) into alvo from nat.mail_mensagem where folder=p_esvaziar;
  else select array_agg(id) into alvo from nat.mail_mensagem where id=any(p_ids) and folder in ('trash','spam','drafts'); end if;
  if alvo is null then return jsonb_build_object('excluidas',0,'arquivos','[]'::jsonb); end if;
  select array_agg(distinct caminho) into arquivos from nat.mail_anexo where message_uuid=any(alvo) and caminho is not null;
  delete from nat.mail_mensagem where id=any(alvo);
  return jsonb_build_object('excluidas',cardinality(alvo),'arquivos',
    (select coalesce(jsonb_agg(c),'[]') from unnest(arquivos) c where not exists(select 1 from nat.mail_anexo a where a.caminho=c))); end $$;

create function public.nat_mail_contatos(p_busca text) returns jsonb language plpgsql stable security definer set search_path='' as $$
declare b text := '%'||replace(replace(replace(coalesce(p_busca,''),'\','\\'),'%','\%'),'_','\_')||'%';
begin perform nat.mail_exigir();
  return (select coalesce(jsonb_agg(jsonb_build_object('email',email,'nome',nome)),'[]') from (
    select email, max(nome) nome from (
      select from_email email, from_name nome, sent_at from nat.mail_mensagem where direction='in' and folder<>'spam'
      union all select lower(e->>'email'), e->>'nome', m.sent_at from nat.mail_mensagem m, jsonb_array_elements(m.to_addrs||m.cc_addrs) e where m.direction='out'
    ) t where email is not null and (email ilike b or coalesce(nome,'') ilike b)
    group by email order by count(*) desc, max(sent_at) desc limit 8) x); end $$;

create function public.nat_mail_conhecidos(p_ids text[]) returns jsonb language plpgsql stable security definer set search_path='' as $$
begin perform nat.mail_exigir();
  return (select coalesce(jsonb_agg(resend_id),'[]') from nat.mail_mensagem where resend_id=any(p_ids)); end $$;

create function public.nat_mail_anexo(p_id uuid) returns jsonb language plpgsql stable security definer set search_path='' as $$
begin perform nat.mail_exigir();
  return (select to_jsonb(a)||jsonb_build_object('resend_id',m.resend_id) from nat.mail_anexo a join nat.mail_mensagem m on m.id=a.message_uuid where a.id=p_id); end $$;
create function public.nat_mail_anexo_guardado(p_id uuid, p_caminho text) returns void language plpgsql security definer set search_path='' as $$
begin perform nat.mail_exigir(); update nat.mail_anexo set caminho=p_caminho where id=p_id; end $$;
create function public.nat_mail_pendentes() returns jsonb language plpgsql stable security definer set search_path='' as $$
begin perform nat.mail_exigir();
  return (select coalesce(jsonb_agg(id),'[]') from (select id from nat.mail_anexo where caminho is null and resend_anexo_id is not null and created_at > now()-interval '30 days' order by created_at limit 20) x); end $$;

-- Grava rascunho ou mensagem enviada e a lista completa de anexos dela.
create function public.nat_mail_gravar(p_id uuid, p_msg jsonb, p_anexos jsonb, p_manter uuid[]) returns uuid language plpgsql security definer set search_path='' as $$
declare novo uuid := coalesce(p_id, gen_random_uuid()); r nat.mail_mensagem;
begin perform nat.mail_exigir();
  if p_msg->>'folder' not in ('sent','drafts') then raise exception 'Pasta inválida'; end if;
  if p_id is not null and exists(select 1 from nat.mail_mensagem where id=p_id and folder<>'drafts') then novo := gen_random_uuid(); end if;
  r := jsonb_populate_record(null::nat.mail_mensagem, p_msg);
  -- anexos que vieram de outra mensagem ganham cópia do registro
  create temp table if not exists nat_mail_tmp (filename text, content_type text, size bigint, caminho text, resend_anexo_id text) on commit drop;
  truncate pg_temp.nat_mail_tmp;
  insert into pg_temp.nat_mail_tmp select filename, content_type, size, caminho, resend_anexo_id from nat.mail_anexo where id=any(coalesce(p_manter,'{}')) and message_uuid<>novo;
  insert into nat.mail_mensagem (id,folder,direction,resend_id,message_id,in_reply_to,references_header,thread_key,from_name,from_email,to_addrs,cc_addrs,bcc_addrs,subject,snippet,html,text_body,is_read,status)
  values (novo,r.folder,'out',r.resend_id,r.message_id,r.in_reply_to,r.references_header,r.thread_key,r.from_name,r.from_email,coalesce(r.to_addrs,'[]'),coalesce(r.cc_addrs,'[]'),coalesce(r.bcc_addrs,'[]'),coalesce(r.subject,''),coalesce(r.snippet,''),r.html,r.text_body,true,coalesce(r.status,'draft'))
  on conflict (id) do update set folder=excluded.folder,resend_id=excluded.resend_id,message_id=excluded.message_id,in_reply_to=excluded.in_reply_to,references_header=excluded.references_header,thread_key=excluded.thread_key,
    from_name=excluded.from_name,from_email=excluded.from_email,to_addrs=excluded.to_addrs,cc_addrs=excluded.cc_addrs,bcc_addrs=excluded.bcc_addrs,subject=excluded.subject,snippet=excluded.snippet,html=excluded.html,text_body=excluded.text_body,
    status=excluded.status,sent_at=now(),updated_at=now();
  delete from nat.mail_anexo a where a.message_uuid=novo and not (a.id=any(coalesce(p_manter,'{}')))
    and not exists(select 1 from jsonb_array_elements(coalesce(p_anexos,'[]')) n where n->>'caminho'=a.caminho);
  insert into nat.mail_anexo (message_uuid,filename,content_type,size,caminho,resend_anexo_id) select novo, t.* from pg_temp.nat_mail_tmp t
    where not exists(select 1 from nat.mail_anexo a where a.message_uuid=novo and a.filename=t.filename and a.caminho is not distinct from t.caminho and a.resend_anexo_id is not distinct from t.resend_anexo_id);
  insert into nat.mail_anexo (message_uuid,filename,content_type,size,caminho)
    select novo, n->>'filename', coalesce(n->>'contentType','application/octet-stream'), coalesce((n->>'size')::bigint,0), n->>'caminho'
    from jsonb_array_elements(coalesce(p_anexos,'[]')) n where not exists(select 1 from nat.mail_anexo a where a.message_uuid=novo and a.caminho=n->>'caminho');
  update nat.mail_mensagem set has_attachments=exists(select 1 from nat.mail_anexo a where a.message_uuid=novo) where id=novo;
  return novo; end $$;

-- Guarda um e-mail recebido. Vale para quem está logado (sincronização) ou para o webhook, com a chave.
create function public.nat_mail_importar(p_chave text, p_msg jsonb, p_anexos jsonb) returns jsonb language plpgsql security definer set search_path='' as $$
declare r nat.mail_mensagem; conversa text; base text;
begin
  if not (public.nat_mail_acesso() or nat.mail_chave_ok(p_chave)) then raise exception 'Acesso restrito' using errcode='42501'; end if;
  r := jsonb_populate_record(null::nat.mail_mensagem, p_msg);
  if r.resend_id is null or r.id is null or r.folder not in ('inbox','spam') then raise exception 'Mensagem inválida'; end if;
  if exists(select 1 from nat.mail_mensagem where resend_id=r.resend_id) then return jsonb_build_object('novo',false); end if;
  select m.thread_key into conversa from nat.mail_mensagem m where m.thread_key is not null
    and m.message_id = any(array_remove(string_to_array(coalesce(r.in_reply_to,'')||' '||coalesce(r.references_header,''),' '),'')) limit 1;
  if conversa is null and r.subject ~* '^\s*(re|res|fw|fwd|enc)\s*:' then
    base := lower(trim(regexp_replace(r.subject,'^\s*((re|res|fw|fwd|enc|encaminhado)\s*:\s*)+','','i')));
    if base<>'' then select m.thread_key into conversa from nat.mail_mensagem m where m.thread_key is not null and m.sent_at > now()-interval '90 days'
      and lower(trim(regexp_replace(m.subject,'^\s*((re|res|fw|fwd|enc|encaminhado)\s*:\s*)+','','i')))=base
      and (m.from_email=r.from_email or m.to_addrs::text ilike '%'||replace(replace(r.from_email,'%','\%'),'_','\_')||'%') order by m.sent_at desc limit 1; end if;
  end if;
  conversa := coalesce(conversa, nullif(split_part(coalesce(r.references_header,''),' ',1),''), r.message_id, r.id::text);
  insert into nat.mail_mensagem (id,folder,direction,resend_id,message_id,in_reply_to,references_header,thread_key,from_name,from_email,to_addrs,cc_addrs,bcc_addrs,reply_to,received_for,subject,snippet,html,text_body,has_attachments,sent_at)
  values (r.id,r.folder,'in',r.resend_id,r.message_id,r.in_reply_to,r.references_header,conversa,r.from_name,r.from_email,coalesce(r.to_addrs,'[]'),coalesce(r.cc_addrs,'[]'),coalesce(r.bcc_addrs,'[]'),coalesce(r.reply_to,'[]'),coalesce(r.received_for,'[]'),
    coalesce(r.subject,''),coalesce(r.snippet,''),r.html,r.text_body,jsonb_array_length(coalesce(p_anexos,'[]'))>0,coalesce(r.sent_at,now()))
  on conflict (resend_id) do nothing;
  if not found then return jsonb_build_object('novo',false); end if;
  insert into nat.mail_anexo (id,message_uuid,filename,content_type,size,resend_anexo_id,content_id,disposition)
    select (n->>'id')::uuid, r.id, coalesce(n->>'filename','anexo'), coalesce(n->>'content_type','application/octet-stream'), coalesce((n->>'size')::bigint,0), n->>'resend_anexo_id', n->>'content_id', n->>'disposition'
    from jsonb_array_elements(coalesce(p_anexos,'[]')) n;
  return jsonb_build_object('novo',true,'id',r.id,'naoLidas',(select count(*) from nat.mail_mensagem where folder='inbox' and not is_read),
    'vapid',(select valor from nat.mail_config where chave='vapid'),'aparelhos',(select coalesce(jsonb_agg(assinatura),'[]') from nat.mail_push)); end $$;

create function public.nat_mail_push_salvar(p_assinatura jsonb) returns jsonb language plpgsql security definer set search_path='' as $$
begin perform nat.mail_exigir();
  if p_assinatura->>'endpoint' like 'https://%' then insert into nat.mail_push(endpoint,assinatura) values (p_assinatura->>'endpoint',p_assinatura) on conflict (endpoint) do update set assinatura=excluded.assinatura; end if;
  return (select coalesce(jsonb_agg(assinatura),'[]') from nat.mail_push); end $$;
create function public.nat_mail_push_remover(p_chave text, p_endpoint text) returns void language plpgsql security definer set search_path='' as $$
begin if not (public.nat_mail_acesso() or nat.mail_chave_ok(p_chave)) then raise exception 'Acesso restrito' using errcode='42501'; end if;
  delete from nat.mail_push where endpoint=p_endpoint; end $$;

-- Permissões: só as duas funções do webhook aceitam chamada sem login, e elas exigem a chave.
do $$ declare f record; begin
  for f in select p.oid::regprocedure as nome, p.proname, n.nspname from pg_proc p join pg_namespace n on n.oid=p.pronamespace
    where (n.nspname='public' and p.proname like 'nat\_mail\_%') or (n.nspname='nat' and p.proname like 'mail\_%') loop
    execute format('revoke all on function %s from public, anon, authenticated', f.nome);
    if f.nspname='public' then execute format('grant execute on function %s to authenticated', f.nome); end if;
    if f.proname in ('nat_mail_importar','nat_mail_push_remover') then execute format('grant execute on function %s to anon', f.nome); end if;
  end loop; end $$;

insert into storage.buckets(id,name,public,file_size_limit) values ('nat-mail','nat-mail',false,37748736);
create policy nat_mail_arquivos on storage.objects for all to authenticated
  using (bucket_id='nat-mail' and public.nat_mail_acesso()) with check (bucket_id='nat-mail' and public.nat_mail_acesso());
