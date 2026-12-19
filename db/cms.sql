create table nat.editor (email text primary key);
insert into nat.editor values ('luccas@waaz.com.br'), ('felipe.barbosa@waaz.com.br'), ('fisionatmendonca@gmail.com');
create table nat.page (
  singleton boolean primary key default true check (singleton),
  draft jsonb, live jsonb, revision integer not null default 0
);
insert into nat.page(singleton) values (true);
alter table nat.editor enable row level security;
alter table nat.page enable row level security;
create function public.nat_is_editor() returns boolean language sql stable
security definer set search_path='' as $$
  select exists(select 1 from nat.editor e join auth.users u on lower(u.email)=e.email
    where u.id=auth.uid() and u.email_confirmed_at is not null)
$$;
create function public.nat_public_page() returns jsonb language sql stable
security definer set search_path='' as $$ select live from nat.page $$;
create function public.nat_edit_page() returns jsonb language plpgsql stable
security definer set search_path='' as $$ begin
  if not public.nat_is_editor() then raise exception 'Acesso restrito'; end if;
  return (select jsonb_build_object('draft',draft,'live',live,'revision',revision) from nat.page);
end $$;
create function public.nat_save_page(payload jsonb, previous integer, publish boolean)
returns integer language plpgsql security definer set search_path='' as $$
declare next_revision integer;
begin
  if not public.nat_is_editor() then raise exception 'Acesso restrito'; end if;
  if payload is null or jsonb_typeof(payload) <> 'object' or octet_length(payload::text)>500000 then raise exception 'Conteúdo inválido'; end if;
  update nat.page set draft=payload, live=case when publish then payload else live end,
    revision=revision+1 where revision=previous returning revision into next_revision;
  if not found then raise exception 'Versão alterada em outra janela. Recarregue antes de salvar.'; end if;
  return next_revision;
end $$;
revoke all on function public.nat_is_editor(), public.nat_public_page(), public.nat_edit_page(), public.nat_save_page(jsonb,integer,boolean) from public, anon, authenticated;
grant execute on function public.nat_public_page() to anon,authenticated;
grant execute on function public.nat_is_editor(), public.nat_edit_page(), public.nat_save_page(jsonb,integer,boolean) to authenticated;
insert into storage.buckets(id,name,public,file_size_limit,allowed_mime_types)
values ('nat-media','nat-media',true,52428800,array['image/jpeg','image/png','image/webp','video/mp4','video/webm']);
create policy nat_media_upload on storage.objects for insert to authenticated
with check(bucket_id='nat-media' and public.nat_is_editor());
