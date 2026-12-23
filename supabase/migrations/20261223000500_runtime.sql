alter table alerts add column claimed timestamptz;
create function claim_push() returns setof alerts language sql security definer set search_path=public as $$
update alerts a set claimed=now() where a.id in (
select b.id from alerts b join items i on i.id=b.item
where not b.sent and b.stamp>now()-interval '1 day' and (b.claimed is null or b.claimed<now()-interval '5 minutes')
and (i.home is null and i.author=b.recipient or exists(select from workspace_members where home=i.home and person=b.recipient))
and i.data->>'removed' is null order by b.id limit 100 for update of b skip locked) returning a.*$$;
revoke execute on function claim_push() from public,anon,authenticated;
grant execute on function claim_push() to service_role;
alter table devices add constraint trusted_origin check(endpoint ~ '^https://(fcm[.]googleapis[.]com|[a-z0-9.-]+[.]push[.]services[.]mozilla[.]com|[a-z0-9.-]+[.]notify[.]windows[.]com|web[.]push[.]apple[.]com)/' and subscription->>'endpoint' is not null);
create function validate_item() returns trigger language plpgsql set search_path=public as $$
declare b jsonb:=new.data;
begin
if not (b ?& array['title','shop','assignment','who','date','time','zone','list','checked','days','step','anchor','category','each','priority','description','quantity','repeat','before'])
or exists(select from unnest(array['title','date','time','zone','list','category','priority','description','quantity','repeat','before']) k where jsonb_typeof(b->k)<>'string')
or length(trim(b->>'title')) not between 1 and 250 or jsonb_typeof(b->'each')<>'boolean' or jsonb_typeof(b->'shop')<>'boolean'
or jsonb_typeof(b->'checked')<>'array' or jsonb_typeof(b->'days')<>'array' or jsonb_typeof(b->'who')<>'array' or jsonb_typeof(b->'marks')<>'array'
or b->>'assignment' not in ('all','none','some') or (b->>'step')::int not between 1 and 999
or b->>'assignment'<>'some' and b->'who'<>'[]'
or exists(select from jsonb_array_elements_text(b->'who') x where not exists(select from workspace_members where home=new.home and person=x::uuid))
then raise exception 'Неверный формат';end if;
perform nullif(b->>'date','')::date,nullif(b->>'time','')::time,(b->>'done')::timestamptz,(b->>'removed')::timestamptz, now() at time zone (b->>'zone'),nullif(b->>'before','')::int;
return new;end$$;
create trigger validate before insert or update on items for each row execute function validate_item();
create function clean_membership() returns trigger language plpgsql security definer set search_path=public as $$
begin
update templates set settings=jsonb_set(settings,'{who}',(settings->'who')-old.person::text) where id in(select id from items where home=old.home) and settings->'who' ? old.person::text;
return old;end$$;
create trigger departed after delete on workspace_members for each row execute function clean_membership();
create function backup(space uuid) returns jsonb language sql security invoker set search_path=public as $$
select jsonb_build_object('format',1,'space',space,'user',auth.uid(),'items',coalesce(jsonb_agg(to_jsonb(i)),'[]')) from items i where home=space or home is null and author=auth.uid()$$;
create function restore_backup(doc jsonb) returns int language plpgsql security definer set search_path=public as $$
declare h uuid:=(doc->>'space')::uuid; r items; n int:=0; u uuid:=auth.uid();
begin
perform 1 from workspaces where id=h for update;
if u is null or doc->>'format' is distinct from '1' or (doc->>'user')::uuid is distinct from u or h is null or h not in(select mine()) or jsonb_typeof(doc->'items') is distinct from 'array' then raise exception 'Нет доступа';end if;
for r in select * from jsonb_populate_recordset(null::items,doc->'items') loop
if r.home is null and r.author is distinct from u or r.home is not null and (r.home<>h or not exists(select from workspace_members where home=h and person=u and role='owner')) then raise exception 'Нет прав';end if;
if exists(select from items where id=r.id and (home is distinct from r.home or author<>r.author)) then raise exception 'Неверная запись';end if;
insert into items(id,home,author,created,rev,data) values(r.id,r.home,r.author,r.created,1,(r.data-'series')||jsonb_build_object('series',r.id))
on conflict(id) do update set data=excluded.data,rev=items.rev+1 where items.data->>'removed' is not null and excluded.data->>'removed' is null;
if found then
n:=n+1;
delete from task_assignees where item=r.id;
insert into task_assignees select r.id,x::uuid from jsonb_array_elements_text(r.data->'who') x;
if r.data->>'repeat'<>'' then insert into templates values(r.id,r.data) on conflict(id) do nothing;end if;
end if;
end loop;return n;end$$;
