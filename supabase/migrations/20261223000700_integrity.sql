-- Keep recurrence assignments consistent after an instance-only edit.
create function index_assignees() returns trigger language plpgsql security definer set search_path=public as $$
begin
delete from task_assignees where item=new.id;
insert into task_assignees select new.id,x::uuid from jsonb_array_elements_text(new.data->'who') x on conflict do nothing;
return new;end$$;
create trigger index_assignments after insert or update of data on items for each row execute function index_assignees();
create function valid_assignee() returns trigger language plpgsql security definer set search_path=public as $$
begin
if exists(select from items where id=new.item and data->'who' ? new.person::text) then return new; end if;
return null;end$$;
create trigger assigned_only before insert on task_assignees for each row execute function valid_assignee();
create function check_fields() returns trigger language plpgsql security definer set search_path=public as $$
declare b jsonb:=new.data;
begin
if jsonb_typeof(b->'step') is distinct from 'number' or jsonb_typeof(b->'anchor') is distinct from 'number' or
(b->>'anchor')::int not between 1 and 31 or b->>'repeat' not in ('','Дни','Месяцы','Недели','Дни недели')
or (nullif(b->>'before','')::int not between 1 and 525600)
or length(b->>'description')>20000 or length(b->>'list')>20000
or exists(select from jsonb_array_elements(b->'days') x where x#>>'{}' not in ('1','2','3','4','5','6','7'))
or exists(select from jsonb_array_elements(b->'who') x where jsonb_typeof(x)<>'string')
or exists(select from jsonb_array_elements(b->'marks') x where jsonb_typeof(x)<>'string')
or exists(select from jsonb_array_elements(b->'checked') x where jsonb_typeof(x)<>'number')
or b->>'removed' is not null and jsonb_typeof(b->'removed')<>'string'
or b->>'done' is not null and jsonb_typeof(b->'done')<>'string'
or coalesce(b->>'date','')<>'' and b->>'date' !~ '^\d{4}-\d\d-\d\d$'
or coalesce(b->>'time','')<>'' and b->>'time' !~ '^\d\d:\d\d$'
then raise exception 'Неверные поля';end if;
return new;end$$;
create trigger check_fields before insert or update on items for each row execute function check_fields();
create function protect_settings() returns trigger language plpgsql set search_path=public as $$
begin
perform now() at time zone new.zone;
if new.zone is null or new.muted is null or new.quiet is null or cardinality(new.quiet)<>2 then raise exception 'Настройки некорректны';end if;
return new;end$$;
create trigger settings before insert or update on prefs for each row execute function protect_settings();
