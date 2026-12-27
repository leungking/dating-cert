# 单身认证 (dating-cert)

Single-status certification workflow for a residents-only dating board.

- Certified residents apply at `/dating-cert` with a short statement.
- Admins approve or reject (with a reason) on the same page; applicants
  get an in-site notification and may re-apply after a rejection.
- Approval adds the user to the single-certified group; only that group
  (plus admins) can view, start and reply in the dating board. Everyone
  else sees only the board name with a lock (via the locked-tags board
  list).
- Admin settings: enable/disable, board slug, resident group name,
  single-certified group name, require certified resident.

MIT license.
