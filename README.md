# 单身认证 (dating-cert)

Single-status certification and dating-board privacy for a
residents-only dating board.

- Certified residents apply at `/dating-cert`: below the material
  upload they pick their current status, single (default) or
  partnered (已脱单). Single applications require a marriage-proof
  image (the page asks applicants to mask ID/certificate numbers
  first, keeping only name, marital status and date); partnered
  reports (approved members only) may omit material. Material is
  stored outside the public web root, visible to admins only through
  an authenticated endpoint, and the file is deleted on
  approve/reject/revoke — only review metadata is kept.
- Applying notifies every admin in-site (the applicant gets a
  receipt too); admins approve or reject (with a reason) on the same
  page, the applicant is notified of the result, and may re-apply
  after a rejection or revocation.
- Approval of a single application adds the user to the
  single-certified group; only that group (plus admins) can view
  other people's posts, start and reply in the dating board.
  Everyone else sees only the board name with a lock (via the
  locked-tags board list).
- Single status is dynamic: an approved member who partners
  applies as partnered; on approval they leave the group, their
  dating discussions and replies auto-hide from everyone else
  (admins excepted), they still view their own discussions
  including replies, but cannot view other people's, start or
  reply in this board only — other boards are unaffected.
  Rejecting a partnered report restores the approved single
  state; a partnered member may re-apply as single, and approval
  restores group membership and post visibility.
- Dating posts are single-certified only: no visibility choice,
  no in-post privacy card and no separate contact setting. The
  new-topic composer on the dating board offers a one-tap post
  template (current situation + more introduction, contact line
  included in the text). The template is mandatory: 年龄 / 身高 /
  工作 / 住房 / 婚姻状况 must be filled (validated in the
  composer and again server-side on create and first-post edit;
  admins exempt), while 更多介绍 may be left empty.
- Admin page tabs: certified users, application/review records
  (status filter, applicant, time, reviewer, reason, material
  state; every apply/approve/reject/revoke is appended to a
  history table) and settings (enable/disable, board slug,
  resident group name, single-certified group name, require
  certified resident and material size limit).

MIT license.
