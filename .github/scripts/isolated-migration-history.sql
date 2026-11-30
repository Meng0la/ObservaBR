create schema supabase_migrations;
create table supabase_migrations.schema_migrations(
 version text primary key,
 statements text[],
 name text
);
insert into supabase_migrations.schema_migrations(version,name) values
 ('20261125000100','core'),
 ('20261125000200','observacoes'),
 ('20261126114431','enrichment'),
 ('20261126115334','cloud_service_roles'),
 ('20261126115831','cloud_security'),
 ('20261126160503','data_engineering'),
 ('20261126171500','backfill_coverage'),
 ('20261127110000','persistent_cycle_mode'),
 ('20261127155134','fix_keep_cycle_identity_encoding');
