\set ON_ERROR_STOP on
begin;
select id as a from people order by id limit 1 \gset
select id as b from people order by id offset 1 limit 1 \gset
select id as c from people order by id offset 2 limit 1 \gset
set local role authenticated;
select set_config('request.jwt.claim.sub',:'a',true);
select account('create','{"name":"Сад"}') as h \gset
select account('invite',jsonb_build_object('home',:'h')) as token \gset
select set_config('request.jwt.claim.sub',:'b',true);
select account('join',jsonb_build_object('code',:'token'));
select set_config('request.jwt.claim.sub',:'a',true);
select gen_random_uuid() as task,gen_random_uuid() as secret,gen_random_uuid() as op \gset
select jsonb_build_object('title','Дом','zone','UTC','shop',false,'each',true,'assignment','all','who','[]'::jsonb,'date',current_date,'time','','before','','list','','days','[]'::jsonb,'checked','[]'::jsonb,'priority','','quantity','','category','','description','','repeat','Месяцы','step',1,'anchor',31) as body \gset
create function pg_temp.ok(x boolean) returns void language plpgsql as $$begin if x is not true then raise exception 'Ошибка проверки';end if;end$$;
select pg_temp.ok(apply_item(:'op',:'task',0,:'h',:'body'));
select pg_temp.ok(apply_item(:'op',:'task',0,:'h',:'body'));
select pg_temp.ok(apply_item(gen_random_uuid(),:'secret',0,null,:'body'));
select pg_temp.ok(apply_item(gen_random_uuid(),:'task',1,:'h',:'body'::jsonb||'{"toggle":true}'));
select pg_temp.ok(data->>'done' is null and rev=2) from items where id=:'task';
select set_config('request.jwt.claim.sub',:'b',true);
select pg_temp.ok(not exists(select from items where id=:'secret'));
select pg_temp.ok(not apply_item(gen_random_uuid(),:'task',1,:'h',:'body'));
select pg_temp.ok(apply_item(gen_random_uuid(),:'task',2,:'h',:'body'::jsonb||'{"toggle":true}'));
select pg_temp.ok((select count(*) from items where parent=:'task')=1);
select pg_temp.ok((select data->>'done' from items where id=:'task') is not null);
select set_config('request.jwt.claim.sub',:'c',true);
select pg_temp.ok(not exists(select from items where home=:'h'));
select pg_temp.ok(not apply_item(gen_random_uuid(),:'task',3,:'h',:'body'));
select set_config('request.jwt.claim.sub',:'a',true);
select pg_temp.ok(restore_backup(backup(:'h'))=0);
select account('transfer',jsonb_build_object('home',:'h','target',:'b'));
select set_config('request.jwt.claim.sub',:'b',true);
select account('remove',jsonb_build_object('home',:'h','target',:'a'));
select set_config('request.jwt.claim.sub',:'a',true);
select pg_temp.ok(not exists(select from items where home=:'h'));
select gen_random_uuid() as alarm \gset
select pg_temp.ok(apply_item(gen_random_uuid(),:'alarm',0,null,:'body'::jsonb||jsonb_build_object('date',(now() at time zone 'UTC')::date,'time',to_char(now() at time zone 'UTC','HH24:MI'))));
reset role;
update items set created=now()-interval '2 hours' where id=:'alarm';
select schedule_alerts();
select schedule_alerts();
select pg_temp.ok((select count(*) from alerts where item=:'alarm' and kind='Срок')=1);
set local role authenticated;
select backup(:'h') as doc \gset
select set_config('request.jwt.claim.sub',:'b',true);
select backup(:'h') as copy \gset
select pg_temp.ok(apply_item(gen_random_uuid(),:'task',3,:'h',:'body'::jsonb||jsonb_build_object('removed',now())));
select pg_temp.ok(restore_backup(:'copy')=1);
select pg_temp.ok(restore_backup(:'copy')=0);
select pg_temp.ok((select data->>'removed' from items where id=:'task') is null);
select account('invite',jsonb_build_object('home',:'h')) as cancelled \gset
select account('revoke',jsonb_build_object('home',:'h','target',:'cancelled'));
select pg_temp.ok(not exists(select from invites where token=:'cancelled'));
rollback;
