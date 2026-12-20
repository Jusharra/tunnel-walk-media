revoke insert, update, delete, truncate, references, trigger on all tables in schema public from anon, authenticated;
revoke usage, select on all sequences in schema public from anon;
alter default privileges in schema public revoke insert, update, delete, truncate, references, trigger on tables from anon, authenticated;
