-- 每個服務一個角色與 schema，彼此讀不到對方的資料表。可重複執行，新增服務時加進清單即可。
-- 密碼和角色同名，只供本機 demo 使用。
set client_min_messages = warning;
do $$
declare
  service text;
begin
  foreach service in array array['portal', 'procurement', 'quotation', 'bidding', 'contract'] loop
    if not exists (select from pg_roles where rolname = service) then
      execute format('create role %I login password %L', service, service);
    end if;
    execute format('create schema if not exists %I authorization %I', service, service);
    execute format('alter role %I set search_path = %I', service, service);
  end loop;
end
$$;
