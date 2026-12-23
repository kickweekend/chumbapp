create table workspaces(id uuid primary key default gen_random_uuid(), name text not null check(length(trim(name)) between 1 and 60));
create table people(id uuid primary key references auth.users on delete cascade, name text default 'Друг', avatar text default '🌱', color text default '#bf6346');
create table workspace_members(id uuid primary key default gen_random_uuid(),home uuid references workspaces not null,person uuid references people not null,role text default 'member' check(role in ('owner','member')),unique(home,person));
create unique index one_owner on workspace_members(home) where role='owner';
create index on workspace_members(person);
create table invites(home uuid references workspaces, token uuid primary key default gen_random_uuid(), expires timestamptz default now()+interval '1 day');
create table items(id uuid primary key, home uuid references workspaces, author uuid references people not null, rev int not null, created timestamptz default now(), data jsonb not null, parent uuid unique references items);
create index on items(home);
create index on items(author);
create table actions(op uuid primary key, actor uuid references people, item uuid references items, body jsonb, stamp timestamptz default now());
create table prefs(id uuid primary key references people, muted text[], quiet int[], zone text);
create table devices(endpoint text primary key, owner uuid references people default auth.uid(), subscription jsonb not null);
create table alerts(id bigint generated always as identity primary key, recipient uuid references people, item uuid references items, kind text, stamp timestamptz default now(), tag text unique, sent boolean default false);
create table task_assignees(item uuid references items,person uuid references people,primary key(item,person));
create function mine() returns setof uuid language sql stable security definer set search_path=public as $$select home from workspace_members where person=auth.uid()$$;
do $$declare t text; begin foreach t in array array['workspaces','workspace_members','task_assignees','people','invites','items','actions','prefs','devices','alerts'] loop
execute format('alter table %I enable row level security',t);
execute format('revoke all on %I from anon, authenticated',t);
execute format('grant select on %I to authenticated',t);
end loop; end$$;
create policy spaces on workspaces for select using(id in(select mine()));
create policy members on workspace_members for select using(home in(select mine()));
create policy profile on people for select using(id=auth.uid() or id in(select person from workspace_members));
create policy visible on items for select using(home in(select mine()) or home is null and author=auth.uid());
create policy assigned on task_assignees for select using(item in(select id from items));
create policy personal on prefs for all using(id=auth.uid());
create policy push on devices for all using(owner=auth.uid()) with check(owner=auth.uid() and endpoint=subscription->>'endpoint' and endpoint ~ '^https://(fcm.googleapis.com|[a-z0-9.-]+.push.services.mozilla.com|[a-z0-9.-]+.notify.windows.com|web.push.apple.com)/');
create policy inbox on alerts for select using(recipient=auth.uid() and exists(select from items where items.id=item));
grant insert,update,delete on devices,prefs to authenticated;
alter publication supabase_realtime add table workspaces,workspace_members,people,items,alerts,prefs;
create function account(mode text, args jsonb default '{}') returns text language plpgsql security definer set search_path=public as $$
declare u uuid:=auth.uid(); h uuid:=(args->>'home')::uuid; code uuid; own boolean;
begin
insert into people(id) values(u) on conflict do nothing;
perform 1 from workspaces where id=h for update;
select role='owner' into own from workspace_members where home=h and person=u;
if mode='save' then update people set name=left(args->>'name',40),avatar=left(args->>'avatar',12),color=args->>'color' where id=u;
elsif mode='create' then insert into workspaces(name) values(args->>'name') returning id into h; insert into workspace_members(home,person,role) values(h,u,'owner'); return h::text;
elsif mode='join' then
select home into h from invites where token=(args->>'code')::uuid;
perform 1 from workspaces where id=h for update;
delete from invites where token=(args->>'code')::uuid and expires>now() returning home into strict h;
insert into workspace_members(home,person) values(h,u);return h::text;
elsif mode='invite' and own then
insert into invites(home) values(h) returning token into code; return code;
elsif mode='leave' and own is not null then
delete from workspace_members where home=h and person=u;
delete from task_assignees where person=u and item in(select id from items where home=h);
if own then delete from invites where home=h;
update workspace_members set role='owner' where id=(select id from workspace_members where home=h order by id limit 1); end if;
elsif mode<>'init' then raise exception 'Недоступно'; end if;
return 'ok'; end$$;
create function apply_item(opid uuid, keyid uuid, version int, space uuid, body jsonb) returns boolean language plpgsql security definer set search_path=public as $$
declare u uuid:=auth.uid(); r items; d date; n int; rule text:=body->>'repeat'; fresh jsonb; k text;
begin
perform pg_advisory_xact_lock(hashtext(keyid::text));
if exists(select from actions where op=opid and actor=u) then return true; end if;
select * into r from items where id=keyid;
if u is null or space is not null and space not in(select mine()) or
coalesce(r.rev,0)<>version or r.id is not null and (r.home is distinct from space or space is null and r.author<>u)
or coalesce(length(trim(body->>'title')),0)=0 then return false; end if;
if jsonb_typeof(body->'who') is distinct from 'array' or exists(select from jsonb_array_elements_text(body->'who') a where not exists(select from workspace_members where home=space and person=a::uuid)) then return false; end if;
if version=0 then insert into items(id,home,author,rev,data) values(keyid,space,u,1,body);
else update items set data=body,rev=rev+1 where id=keyid; end if;
insert into actions values(opid,u,keyid,body,now());
if body->>'done' is not null and r.data->>'done' is null and rule<>'' and body->>'date'<>'' then
d:=(body->>'date')::date; n:=greatest(1,(body->>'step')::int);
if rule='Месяцы' then
d:=(date_trunc('month',d)+make_interval(months=>n))::date;
d:=d+least(coalesce((body->>'anchor')::int,1),extract(day from d+interval '1 month -1 day')::int)-1;
elsif rule='Дни недели' then
for i in 1..7 loop d:=d+1; exit when body->'days' ? extract(isodow from d)::int::text; end loop;
else d:=d+n*(case when rule='Недели' then 7 else 1 end); end if;
fresh:=body||jsonb_build_object('done',null,'date',d,'checked','[]'::jsonb);
insert into items(id,home,author,rev,data,parent) values(gen_random_uuid(),space,coalesce(r.author,u),1,fresh,keyid) on conflict(parent) do nothing;
end if;
delete from task_assignees where item=keyid;
insert into task_assignees select i.id,a::uuid from items i cross join jsonb_array_elements_text(body->'who') a where i.id=keyid or (i.parent=keyid and i.data=fresh) on conflict do nothing;
if space is not null and not (body->>'shop')::boolean then
k:=case when body->>'done' is not null and r.data->>'done' is null then 'Выполнено' when version=0 or r.data->'who'<>body->'who' then 'Назначено' else 'Изменено' end;
insert into alerts(recipient,item,kind,tag) select person,keyid,k,opid::text||person::text from workspace_members where home=space and person<>u and (k='Выполнено' or body->'who'='[]' or body->'who' ? person::text);
end if;
return true; end$$;
create function schedule_alerts() returns void language sql security definer set search_path=public as $$
insert into alerts(recipient,item,kind,tag)
select p.id,i.id,k,p.id::text||i.id::text||k||extract(epoch from due)::text
from items i join people p on (exists(select from workspace_members where home=i.home and person=p.id) or i.home is null and i.author=p.id)
cross join lateral (select ((nullif(data->>'date','')::date+coalesce(nullif(data->>'time','')::time,'09:00')) at time zone (data->>'zone')) due) a
cross join lateral (values ('Срок',0),('Скоро',nullif(data->>'before','')::int)) b(k,m)
where (data->'who'='[]' or data->'who' ? p.id::text) and data->>'done' is null and data->>'removed' is null
and due-m*interval '1 minute' between now()-interval '10 minutes' and now() and i.created<=due-m*interval '1 minute'
on conflict do nothing$$;
revoke execute on function schedule_alerts() from public,anon,authenticated;
grant execute on function schedule_alerts() to service_role;
