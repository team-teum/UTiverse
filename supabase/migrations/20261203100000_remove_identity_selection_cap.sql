-- The existing allowlist and save RPC still restrict choices to distinct, known IDs.
alter table private.profile_identities drop constraint identity_ids_count;
