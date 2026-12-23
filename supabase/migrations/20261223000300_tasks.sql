create or replace function apply_item(opid uuid, keyid uuid, version int, space uuid, body jsonb) returns boolean language plpgsql security definer set search_path=public as $$
declare u uuid:=auth.uid(); r items; d date; n int; rule text:=body->>'repeat'; fresh jsonb; k text; marks jsonb; eligible uuid[]; completed boolean;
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
fresh:=body||jsonb_build_object('done',null,'date',d,'marks','[]'::jsonb,'checked','[]'::jsonb);
insert into items(id,home,author,rev,data,parent) values(gen_random_uuid(),space,coalesce(r.author,u),1,fresh,keyid) on conflict(parent) do nothing;
end if;
delete from task_assignees where item=keyid;
insert into task_assignees select i.id,a::uuid from items i cross join jsonb_array_elements_text(body->'who') a where i.id=keyid or (i.parent=keyid and i.data=fresh) on conflict do nothing;
if space is not null and not (body->>'shop')::boolean then
k:=case when body->>'done' is not null and r.data->>'done' is null then 'Выполнено' when version=0 or r.data->'who'<>body->'who' then 'Назначено' else 'Изменено' end;
insert into alerts(recipient,item,kind,tag) select person,keyid,k,opid::text||person::text from workspace_members where home=space and person<>u and (k='Выполнено' or body->>'assignment'='all' or body->'who' ? person::text);
end if;
return true; end$$;
create or replace function schedule_alerts() returns void language sql security definer set search_path=public as $$
insert into alerts(recipient,item,kind,tag)
select p.id,i.id,k,p.id::text||i.id::text||k||extract(epoch from due)::text
from items i join people p on (exists(select from workspace_members where home=i.home and person=p.id) or i.home is null and i.author=p.id)
cross join lateral (select ((nullif(data->>'date','')::date+coalesce(nullif(data->>'time','')::time,'09:00')) at time zone (data->>'zone')) due) a
cross join lateral (values ('Срок',0),('Скоро',nullif(data->>'before','')::int)) b(k,m)
where (i.home is null or data->>'assignment'='all' or data->'who' ? p.id::text) and data->>'done' is null and data->>'removed' is null
and due-m*interval '1 minute' between now()-interval '10 minutes' and now() and i.created<=due-m*interval '1 minute'
on conflict do nothing$$;
revoke execute on function schedule_alerts() from public,anon,authenticated;
grant execute on function schedule_alerts() to service_role;
