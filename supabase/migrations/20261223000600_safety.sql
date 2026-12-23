alter table prefs add constraint valid_hours check(array_length(quiet,1)=2 and 0<=all(quiet) and 24>all(quiet));
alter table people add constraint valid_profile check(name is not null and length(trim(name))>0 and color ~ '^#[0-9a-fA-F]{6}$');
alter table items add constraint valid_author check(created is not null);
alter table devices add constraint secure_url check(endpoint !~ '[[:cntrl:]]');
create index on alerts(recipient,id);
create index on devices(owner);
create index on invites(home);
create index on task_assignees(person);
revoke execute on function account(text,jsonb),apply_item(uuid,uuid,int,uuid,jsonb),backup(uuid),restore_backup(jsonb) from public,anon;
grant execute on function account(text,jsonb),apply_item(uuid,uuid,int,uuid,jsonb),backup(uuid),restore_backup(jsonb) to authenticated;
create function guard_notifications() returns trigger language plpgsql security definer set search_path=public as $$
begin
if exists(select from prefs where id=new.recipient and new.kind=any(muted)) then return null; end if;
return new;
end$$;
create trigger preferences before insert on alerts for each row execute function guard_notifications();
create function guard_recurrence() returns trigger language plpgsql security definer set search_path=public as $$
begin
if new.parent is not null then
new.data:=jsonb_set(new.data,'{who}',coalesce((select jsonb_agg(person) from workspace_members where home=new.home and new.data->'who' ? person::text),'[]'));
end if;
return new;
end$$;
create trigger series_members before insert on items for each row execute function guard_recurrence();
