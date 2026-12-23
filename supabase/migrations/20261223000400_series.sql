create table templates(id uuid primary key references items, settings jsonb not null);
alter table templates enable row level security;
revoke all on templates from anon,authenticated;
grant select on templates to authenticated;
create policy series on templates for select using(id in(select items.id from items));
create or replace function apply_item(opid uuid, keyid uuid, version int, space uuid, body jsonb) returns boolean language plpgsql security definer set search_path=public as $$
declare u uuid:=auth.uid(); r items; d date; n int; rule text:=body->>'repeat'; fresh jsonb; k text; marks jsonb; eligible uuid[]; completed boolean; root uuid; spec jsonb;
begin
perform pg_advisory_xact_lock(hashtext(keyid::text));
if exists(select from actions where op=opid and actor=u) then return true; end if;
perform 1 from workspaces where id=space for update;
select * into r from items where id=keyid;
if u is null or space is not null and space not in(select mine()) or
coalesce(r.rev,0)<>version or r.id is not null and (r.home is distinct from space or space is null and r.author<>u)
or coalesce(length(trim(body->>'title')),0)=0 then return false; end if;
if jsonb_typeof(body->'who') is distinct from 'array' or exists(select from jsonb_array_elements_text(body->'who') a where not exists(select from workspace_members where home=space and person=a::uuid)) then return false; end if;
if body->>'assignment' not in ('none','all','some') or body->>'assignment' is null or jsonb_typeof(body->'shop') is distinct from 'boolean' or length(body->>'title')>250 then return false; end if;
perform nullif(body->>'date','')::date, nullif(body->>'time','')::time, now() at time zone (body->>'zone'),nullif(body->>'before','')::int;
select array_agg(person) into eligible from workspace_members where home=space and (body->>'assignment'='all' or body->>'assignment'='some' and body->'who' ? person::text);
if space is null then eligible:=array[u]; end if;
marks:=coalesce(r.data->'marks','[]');
if body->>'toggle'='true' then
if not (body->>'shop')::boolean and not coalesce(u=any(eligible),false) then return false; end if;
if body->>'each'='true' then
marks:=case when marks ? u::text then marks-u::text else marks||to_jsonb(u::text) end;
completed:=marks ?& eligible::text[];
else completed:=r.data->>'done' is null; end if;
else completed:=r.data->>'done' is not null; end if;
body:=(body-'toggle')||jsonb_build_object('marks',marks,'done',case when completed then coalesce((r.data->>'done')::timestamptz,now()) end);
root:=coalesce((r.data->>'series')::uuid,keyid);
if version=0 and rule<>'' or body->>'future'='true' and r.data->>'done' is null then
spec:=body;
else select settings into spec from templates where id=root; end if;
body:=(body-'future'-'series')||jsonb_build_object('series',root);
if version=0 then insert into items(id,home,author,rev,data) values(keyid,space,u,1,body);
else update items set data=body,rev=rev+1 where id=keyid; end if;
if spec is not null then insert into templates values(root,spec) on conflict(id) do update set settings=excluded.settings; end if;
rule:=spec->>'repeat';
insert into actions values(opid,u,keyid,body,now());
if body->>'done' is not null and r.data->>'done' is null and rule<>'' and body->>'date'<>'' then
d:=(body->>'date')::date; n:=greatest(1,(spec->>'step')::int);
if rule='Месяцы' then
d:=(date_trunc('month',d)+make_interval(months=>n))::date;
d:=d+least(coalesce((spec->>'anchor')::int,1),extract(day from d+interval '1 month -1 day')::int)-1;
elsif rule='Дни недели' then
for i in 1..7 loop d:=d+1; exit when spec->'days' ? extract(isodow from d)::int::text; end loop;
else d:=d+n*(case when rule='Недели' then 7 else 1 end); end if;
fresh:=(spec-'future')||jsonb_build_object('series',root,'removed',null)||jsonb_build_object('done',null,'date',d,'marks','[]'::jsonb,'checked','[]'::jsonb);
insert into items(id,home,author,rev,data,parent) values(gen_random_uuid(),space,coalesce(r.author,u),1,fresh,keyid) on conflict(parent) do nothing;
end if;
delete from task_assignees where item=keyid;
insert into task_assignees select i.id,a::uuid from items i cross join jsonb_array_elements_text(body->'who') a where i.id=keyid or (i.parent=keyid and i.data=fresh) on conflict do nothing;
if space is not null and not (body->>'shop')::boolean then
k:=case when body->>'done' is not null and r.data->>'done' is null then 'Выполнено' when version=0 or r.data->'who'<>body->'who' then 'Назначено' else 'Изменено' end;
insert into alerts(recipient,item,kind,tag) select person,keyid,k,opid::text||person::text from workspace_members where home=space and person<>u and (k='Выполнено' or body->>'assignment'='all' or body->'who' ? person::text);
end if;
return true; end$$;
