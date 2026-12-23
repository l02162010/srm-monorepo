-- 每個服務一個角色與 schema，彼此讀不到對方的資料表。密碼只供本機 demo 使用。
create role portal login password 'portal';
create role procurement login password 'procurement';
create role bidding login password 'bidding';

create schema portal authorization portal;
create schema procurement authorization procurement;
create schema bidding authorization bidding;

alter role portal set search_path = portal;
alter role procurement set search_path = procurement;
alter role bidding set search_path = bidding;
