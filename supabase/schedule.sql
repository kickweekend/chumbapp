-- Выполните после настройки Vault и функции notify.
select cron.schedule('together-notify', '* * * * *', $job$
  select net.http_post(
    url := (select decrypted_secret from vault.decrypted_secrets where name='together_url') || '/functions/v1/notify',
    headers := jsonb_build_object('Content-Type','application/json','x-token',
      (select decrypted_secret from vault.decrypted_secrets where name='together_token')),
    body := '{}'::jsonb,
    timeout_milliseconds := 45000
  );
$job$);
