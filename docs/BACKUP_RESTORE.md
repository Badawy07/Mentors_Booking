# Backup and restore

Run `npm run backup` against the local Compose database. It writes a private PostgreSQL custom-format archive and verifies that its table of contents is readable. Database archives may contain personal data when used with real accounts. Store production backups encrypted with restricted access and an appropriate retention policy.

Use `bash infrastructure/maintenance/restore-check.sh backups/<archive>.dump` to restore a copy to an isolated temporary database. The script checks the restored listing count and exclusion constraint, then removes the temporary database it created. Restore to an empty target only. Before a real recovery, confirm the intended target, backup freshness, role ownership, extensions and acceptable downtime.
