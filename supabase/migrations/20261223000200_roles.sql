create policy codes on invites for select using(exists(select from workspace_members m where m.home=invites.home and person=auth.uid() and role='owner'));
create or replace function account(mode text, args jsonb default '{}') returns text language plpgsql security definer set search_path=public as $$
declare u uuid:=auth.uid(); h uuid:=(args->>'home')::uuid; code uuid; own boolean; target uuid:=(args->>'target')::uuid;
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
elsif mode='revoke' and own then delete from invites where home=h and token=target;
elsif mode='transfer' and own and target<>u and exists(select from workspace_members where home=h and person=target) then
update workspace_members set role='member' where home=h and person=u;
update workspace_members set role='owner' where home=h and person=target;
delete from invites where home=h;
elsif mode='leave' and own is not null or mode='remove' and own and target<>u then
if mode='leave' then target:=u;
if own and exists(select from workspace_members where home=h and person<>u) then raise exception 'Передайте владение'; end if;
delete from invites where home=h and own;
end if;
delete from workspace_members where home=h and person=target;
delete from task_assignees where person=target and item in(select id from items where home=h);
update items set data=jsonb_set(data,'{who}',(data->'who')-target::text),rev=rev+1 where home=h and data->'who' ? target::text;
elsif mode<>'init' then raise exception 'Недоступно'; end if;
return 'ok'; end$$;
