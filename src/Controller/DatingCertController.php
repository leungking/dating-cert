<?php

namespace Hooey\DatingCert\Controller;

use Carbon\Carbon;
use Flarum\Foundation\Paths;
use Flarum\Http\RequestUtil;
use Flarum\Notification\NotificationSyncer;
use Flarum\Settings\SettingsRepositoryInterface;
use Flarum\User\User;
use Hooey\DatingCert\Notification\DatingCertBlueprint;
use Illuminate\Database\Capsule\Manager as DB;
use Illuminate\Support\Arr;
use Laminas\Diactoros\Response;
use Laminas\Diactoros\Response\JsonResponse;
use Laminas\Diactoros\Stream;
use Psr\Http\Message\ResponseInterface;
use Psr\Http\Message\ServerRequestInterface;
use Psr\Http\Server\RequestHandlerInterface;

/**
 * Single-status certification workflow.
 *
 * GET  /api/hooey/dating-cert/me                 my status + eligibility
 * POST /api/hooey/dating-cert/apply              {material, apply_type}
 *                                                (multipart) certified
 *                                                residents only;
 *                                                apply_type single
 *                                                (default, marriage-proof
 *                                                image required) or
 *                                                partnered (已脱单, only
 *                                                for approved members,
 *                                                material optional)
 * GET  /api/hooey/dating-cert/admin/list         admin: all applications
 * GET  /api/hooey/dating-cert/admin/records      admin: certified users +
 *                                                review history (?status=)
 * GET  /api/hooey/dating-cert/admin/{id}/material admin: view material
 * POST /api/hooey/dating-cert/admin/{id}/approve admin: approve -> single group
 * POST /api/hooey/dating-cert/admin/{id}/reject  admin: {note} reject with reason
 * POST /api/hooey/dating-cert/admin/{id}/revoke  admin: {note} revoke approval
 *
 * Approval of a single application adds the user to the
 * single-certified group, which is the only group (besides admins)
 * with view/start/reply on the dating board. Approval of a
 * partnered application marks the row partnered and removes the
 * group: their dating discussions/replies auto-hide from everyone
 * else, they still view their own discussions (with replies) but
 * cannot view other people's, start or reply in that board only.
 * Rejecting a partnered application restores the approved single
 * state. Rejection/revocation of a single application removes
 * that group membership. A partnered member may re-apply as
 * single (material required); approval restores group + posts.
 * On apply, every admin (and the applicant, as a receipt) gets an
 * in-site notification; on every decision the applicant is notified
 * and the pending notifications are withdrawn. Applicants may
 * re-apply after a rejection or revocation.
 *
 * Material images are required, stored outside the public web root
 * (storage/dating-cert-materials, random names), visible to admins
 * only through the authenticated endpoint above, and deleted on
 * approve/reject/revoke; only review metadata (original name, mime,
 * size, upload/deletion times) is kept on the application row.
 */
class DatingCertController implements RequestHandlerInterface
{
    private const MATERIAL_MIMES = [
        'image/jpeg' => 'jpg',
        'image/png' => 'png',
        'image/webp' => 'webp',
    ];

    public function __construct(
        private SettingsRepositoryInterface $settings,
        private NotificationSyncer $notifications,
        private Paths $paths,
    ) {
    }

    private function get(string $key, string $default = ''): string
    {
        $value = $this->settings->get('leungking-dating-cert.'.$key, $default);

        return $value === null ? $default : (string) $value;
    }

    private function on(string $key): bool
    {
        return $this->get($key, '1') !== '0';
    }

    private function error(string $detail, int $status): JsonResponse
    {
        return new JsonResponse(['errors' => [['detail' => $detail]]], $status);
    }

    private function groupId(string $name): ?int
    {
        $row = DB::connection()->table('groups')->where('name_singular', $name)->first();

        return $row ? (int) $row->id : null;
    }

    private function inGroup(User $user, ?int $groupId): bool
    {
        if (! $groupId) {
            return false;
        }

        return DB::connection()->table('group_user')
            ->where('user_id', $user->id)
            ->where('group_id', $groupId)
            ->exists();
    }

    private function isCertifiedResident(User $user): bool
    {
        if ($user->isAdmin()) {
            return true;
        }

        return $this->inGroup($user, $this->groupId($this->get('resident_group', '认证住户')));
    }

    private function singleGroupId(): ?int
    {
        return $this->groupId($this->get('single_group', '单身认证'));
    }

    private function setSingleGroup(int $userId, bool $member): void
    {
        $groupId = $this->singleGroupId();
        if (! $groupId) {
            return;
        }
        $db = DB::connection();
        if ($member) {
            $exists = $db->table('group_user')
                ->where('user_id', $userId)->where('group_id', $groupId)->exists();
            if (! $exists) {
                $db->table('group_user')->insert([
                    'user_id' => $userId,
                    'group_id' => $groupId,
                    'created_at' => Carbon::now(),
                ]);
            }
        } else {
            $db->table('group_user')
                ->where('user_id', $userId)->where('group_id', $groupId)->delete();
        }
    }

    private function rowFor(int $userId)
    {
        return DB::connection()->table('hooey_dating_certs')->where('user_id', $userId)->first();
    }

    /** Append one apply/decision event to the review history. */
    private function logHistory($row, string $action, ?int $reviewerId, ?string $note, ?string $historyStatus = null): void
    {
        try {
            if (! DB::schema()->hasTable('hooey_dating_cert_history')) {
                return;
            }
            $fields = [
                'cert_id' => $row ? (int) $row->id : null,
                'user_id' => (int) $row->user_id,
                'action' => $action,
                'status' => $historyStatus ?? $row->status,
                'reviewed_by' => $reviewerId,
                'review_note' => $note,
                'material_status' => ! empty($row->material_file ?? null)
                    ? 'uploaded'
                    : (! empty($row->material_deleted_at ?? null) ? 'deleted' : 'none'),
                'material_original_name' => $row->material_original_name ?? null,
                'material_size' => $row->material_size ?? null,
                'created_at' => Carbon::now(),
            ];
            if (DB::schema()->hasColumn('hooey_dating_cert_history', 'apply_type')) {
                $fields['apply_type'] = $row->apply_type ?? 'single';
            }
            DB::connection()->table('hooey_dating_cert_history')->insert($fields);
        } catch (\Throwable $e) {
            // History must never block the workflow itself.
        }
    }

    private function displayName(?int $userId): ?string
    {
        if (! $userId) {
            return null;
        }
        $user = User::find($userId);

        return $user ? $user->display_name : ('#'.$userId);
    }

    private function materialMaxBytes(): int
    {
        $mb = (int) $this->get('material_max_mb', '5');
        $mb = max(1, min(20, $mb ?: 5));

        return $mb * 1024 * 1024;
    }

    private function present($row): ?array
    {
        if (! $row) {
            return null;
        }

        return [
            'id' => (int) $row->id,
            'user_id' => (int) $row->user_id,
            'status' => $row->status,
            'apply_type' => $row->apply_type ?? 'single',
            'review_note' => $row->review_note,
            'reviewed_by' => isset($row->reviewed_by) && $row->reviewed_by ? (int) $row->reviewed_by : null,
            'reviewed_at' => $row->reviewed_at,
            'created_at' => $row->created_at,
            'updated_at' => $row->updated_at,
            'has_material' => ! empty($row->material_file ?? null),
            'material_status' => ! empty($row->material_file ?? null)
                ? 'uploaded'
                : (! empty($row->material_deleted_at ?? null) ? 'deleted' : 'none'),
            'material_original_name' => $row->material_original_name ?? null,
            'material_mime' => $row->material_mime ?? null,
            'material_size' => isset($row->material_size) ? (int) $row->material_size : null,
            'material_uploaded_at' => $row->material_uploaded_at ?? null,
            'material_deleted_at' => $row->material_deleted_at ?? null,
        ];
    }

    /**
     * Send a fresh notification. Core sync() only un-deletes an
     * existing record for the same type/subject/from-user, keeping
     * its old read_at and data — a re-application or a second
     * decision would never surface as new. Hard-delete the matching
     * rows first so every event lands as a new unread notification.
     */
    private function notifyFresh(DatingCertBlueprint $blueprint, array $recipients): void
    {
        try {
            DB::connection()->table('notifications')
                ->where('type', DatingCertBlueprint::getType())
                ->where('subject_id', $blueprint->user->id)
                ->where('from_user_id', $blueprint->fromUser?->id)
                ->delete();
            $this->notifications->sync($blueprint, $recipients);
        } catch (\Throwable $e) {
            // A notification failure must never block the workflow.
        }
    }

    private function notifyPending(User $applicant, string $applyType = 'single'): void
    {
        $adminIds = DB::connection()->table('group_user')
            ->where('group_id', 1)->pluck('user_id')->all();
        $recipients = User::whereIn('id', array_unique([...$adminIds, $applicant->id]))->get()->all();
        $this->notifyFresh(
            new DatingCertBlueprint($applicant, 'pending', null, $applicant, $applyType),
            $recipients
        );
    }

    private function withdrawPending(User $applicant): void
    {
        try {
            DB::connection()->table('notifications')
                ->where('type', DatingCertBlueprint::getType())
                ->where('subject_id', $applicant->id)
                ->where('from_user_id', $applicant->id)
                ->delete();
        } catch (\Throwable $e) {
        }
    }

    private function notifyDecision(User $applicant, string $status, ?string $note, User $from, string $applyType = 'single'): void
    {
        $this->withdrawPending($applicant);
        $this->notifyFresh(
            new DatingCertBlueprint($applicant, $status, $note, $from, $applyType),
            [$applicant]
        );
    }

    /** Dating visibility changed: drop guest page/API caches. */
    private function clearGuestCache(): void
    {
        foreach (['main-guest', 'api-guest'] as $dir) {
            foreach (glob($this->paths->storage.'/cache/'.$dir.'/*.cache') ?: [] as $file) {
                @unlink($file);
            }
        }
    }

    private function materialDir(): string
    {
        return $this->paths->storage.'/dating-cert-materials';
    }

    /** Delete the stored material file (if any); metadata stays. */
    private function deleteMaterialFile($row): void
    {
        if (! $row || empty($row->material_file ?? null)) {
            return;
        }
        $path = $this->materialDir().'/'.basename((string) $row->material_file);
        if (is_file($path)) {
            @unlink($path);
        }
        DB::connection()->table('hooey_dating_certs')->where('id', $row->id)->update([
            'material_file' => null,
            'material_deleted_at' => Carbon::now(),
        ]);
    }

    /**
     * Validate + store an uploaded material image.
     * Returns [storedName, originalName, mime, size] or an error code.
     */
    private function storeMaterial($file): array|string
    {
        if ($file->getError() !== UPLOAD_ERR_OK) {
            return 'material_upload_failed';
        }
        $size = (int) $file->getSize();
        if ($size <= 0 || $size > $this->materialMaxBytes()) {
            return 'material_too_large';
        }
        $tmp = $file->getStream()->getMetadata('uri');
        $info = is_string($tmp) ? @getimagesize($tmp) : false;
        $mime = $info['mime'] ?? null;
        if (! $mime || ! isset(self::MATERIAL_MIMES[$mime])) {
            return 'material_type_invalid';
        }
        $dir = $this->materialDir();
        if (! is_dir($dir)) {
            @mkdir($dir, 0700, true);
        }
        $name = bin2hex(random_bytes(16)).'.'.self::MATERIAL_MIMES[$mime];
        try {
            $file->moveTo($dir.'/'.$name);
        } catch (\Throwable $e) {
            return 'material_upload_failed';
        }
        @chmod($dir.'/'.$name, 0600);
        $original = mb_substr((string) ($file->getClientFilename() ?? ''), 0, 200);

        return [$name, $original !== '' ? $original : null, $mime, $size];
    }

    public function handle(ServerRequestInterface $request): ResponseInterface
    {
        $actor = RequestUtil::getActor($request);
        $path = $request->getUri()->getPath();
        $body = (array) $request->getParsedBody();
        $db = DB::connection();

        if (! $this->on('enabled')) {
            return $this->error('disabled', 403);
        }
        if ($actor->isGuest()) {
            return $this->error('login_required', 403);
        }

        // ---- my status ----
        if (str_ends_with($path, '/me')) {
            $row = $this->rowFor($actor->id);

            return new JsonResponse([
                'is_admin' => $actor->isAdmin(),
                'is_certified_resident' => $this->isCertifiedResident($actor),
                'is_single_certified' => $actor->isAdmin() || $this->inGroup($actor, $this->singleGroupId()),
                'is_partnered' => $row && $row->status === 'partnered',
                'require_resident' => $this->on('require_resident'),
                'material_required' => true,
                'material_max_mb' => intdiv($this->materialMaxBytes(), 1024 * 1024),
                'privacy_enabled' => $this->on('privacy_enabled'),
                'tag_slug' => $this->get('tag_slug', 'dating') ?: 'dating',
                'application' => $this->present($row),
            ]);
        }

        // ---- apply / re-apply ----
        if (str_ends_with($path, '/apply')) {
            if ($this->on('require_resident') && ! $this->isCertifiedResident($actor)) {
                return $this->error('resident_required', 403);
            }
            $applyType = (string) Arr::get($body, 'apply_type', 'single');
            if (! in_array($applyType, ['single', 'partnered'], true)) {
                return $this->error('apply_type_invalid', 422);
            }
            $row = $this->rowFor($actor->id);
            if ($row && $row->status === 'pending') {
                return $this->error('already_pending', 409);
            }
            if ($applyType === 'partnered') {
                // Only a currently approved single member can report
                // having partnered. Until approval they keep the
                // group and full board access.
                if (! $row || $row->status !== 'approved'
                    || ! $this->inGroup($actor, $this->singleGroupId())) {
                    return $this->error('partnered_requires_single', 422);
                }
            } elseif ($row && $row->status === 'approved') {
                return $this->error('already_approved', 409);
            }
            // Single: marriage-proof material is required.
            // Partnered: material is optional (a new relationship
            // has no marriage proof to show); if supplied it is
            // validated and stored the same way. Validate and store
            // before the row changes so a bad upload changes nothing.
            $files = $request->getUploadedFiles();
            $file = $files['material'] ?? null;
            $material = null;
            if (! $file || $file->getError() === UPLOAD_ERR_NO_FILE) {
                if ($applyType === 'single') {
                    return $this->error('material_required', 422);
                }
            } else {
                $material = $this->storeMaterial($file);
                if (is_string($material)) {
                    return $this->error($material, 422);
                }
            }
            $now = Carbon::now();
            $fields = [
                'status' => 'pending',
                'statement' => null,
                'review_note' => null,
                'reviewed_by' => null,
                'reviewed_at' => null,
                'material_file' => $material[0] ?? null,
                'material_original_name' => $material[1] ?? null,
                'material_mime' => $material[2] ?? null,
                'material_size' => $material[3] ?? null,
                'material_uploaded_at' => $material ? $now : null,
                'material_deleted_at' => null,
                'updated_at' => $now,
            ];
            if (DB::schema()->hasColumn('hooey_dating_certs', 'apply_type')) {
                $fields['apply_type'] = $applyType;
            }
            if ($row) {
                // A leftover file from a previous round (should not
                // exist: decisions delete it) must not linger.
                if (! empty($row->material_file ?? null)) {
                    $old = $this->materialDir().'/'.basename((string) $row->material_file);
                    if (is_file($old)) {
                        @unlink($old);
                    }
                }
                $db->table('hooey_dating_certs')->where('id', $row->id)->update($fields);
            } else {
                $db->table('hooey_dating_certs')->insert([
                    'user_id' => $actor->id,
                    'created_at' => $now,
                    ...$fields,
                ]);
            }
            $this->notifyPending($actor, $applyType);
            $this->logHistory($this->rowFor($actor->id), 'apply', null, null);

            return new JsonResponse(['application' => $this->present($this->rowFor($actor->id))]);
        }

        // ---- admin only below ----
        if (! $actor->isAdmin()) {
            return $this->error('admin_required', 403);
        }

        if (str_ends_with($path, '/admin/list')) {
            $rows = $db->table('hooey_dating_certs')
                ->orderByRaw("CASE status WHEN 'pending' THEN 0 WHEN 'approved' THEN 1 ELSE 2 END")
                ->orderByDesc('updated_at')
                ->get();
            $out = [];
            foreach ($rows as $row) {
                $user = User::find($row->user_id);
                $item = $this->present($row);
                $item['display_name'] = $user ? $user->display_name : ('#'.$row->user_id);
                $item['reviewer_name'] = $this->displayName($item['reviewed_by']);
                $item['is_certified_resident'] = $user ? $this->isCertifiedResident($user) : false;
                $item['is_single_certified'] = $user ? $this->inGroup($user, $this->singleGroupId()) : false;
                $out[] = $item;
            }

            return new JsonResponse(['applications' => $out]);
        }

        if (str_ends_with($path, '/admin/records')) {
            $params = $request->getQueryParams();
            $filter = (string) ($params['status'] ?? 'all');
            if (! in_array($filter, ['all', 'pending', 'approved', 'rejected', 'revoked', 'partnered'], true)) {
                $filter = 'all';
            }

            // Certified users: single-certified group members, with
            // their application state when one exists.
            $certified = [];
            $groupId = $this->singleGroupId();
            if ($groupId) {
                $members = $db->table('group_user')->where('group_id', $groupId)
                    ->orderBy('created_at')->get();
                foreach ($members as $member) {
                    $user = User::find($member->user_id);
                    $row = $this->rowFor((int) $member->user_id);
                    $certified[] = [
                        'user_id' => (int) $member->user_id,
                        'display_name' => $user ? $user->display_name : ('#'.$member->user_id),
                        'joined_at' => $member->created_at ?? null,
                        'status' => $row->status ?? null,
                        'apply_type' => $row->apply_type ?? 'single',
                        'reviewed_at' => $row->reviewed_at ?? null,
                        'reviewer_name' => $this->displayName(
                            isset($row->reviewed_by) && $row->reviewed_by ? (int) $row->reviewed_by : null
                        ),
                    ];
                }
            }

            $records = [];
            $counts = ['all' => 0, 'pending' => 0, 'approved' => 0, 'rejected' => 0, 'revoked' => 0, 'partnered' => 0];
            if (DB::schema()->hasTable('hooey_dating_cert_history')) {
                foreach ($db->table('hooey_dating_cert_history')
                    ->selectRaw('status, COUNT(*) as c')->groupBy('status')->get() as $c) {
                    if (isset($counts[$c->status])) {
                        $counts[$c->status] = (int) $c->c;
                        $counts['all'] += (int) $c->c;
                    }
                }
                $query = $db->table('hooey_dating_cert_history')->orderByDesc('id')->limit(500);
                if ($filter !== 'all') {
                    $query->where('status', $filter);
                }
                foreach ($query->get() as $h) {
                    $records[] = [
                        'id' => (int) $h->id,
                        'cert_id' => $h->cert_id ? (int) $h->cert_id : null,
                        'user_id' => (int) $h->user_id,
                        'display_name' => $this->displayName((int) $h->user_id),
                        'action' => $h->action,
                        'status' => $h->status,
                        'apply_type' => $h->apply_type ?? 'single',
                        'reviewer_name' => $this->displayName(
                            $h->reviewed_by ? (int) $h->reviewed_by : null
                        ),
                        'review_note' => $h->review_note,
                        'material_status' => $h->material_status,
                        'material_original_name' => $h->material_original_name,
                        'material_size' => $h->material_size ? (int) $h->material_size : null,
                        'created_at' => $h->created_at,
                    ];
                }
            }

            return new JsonResponse([
                'certified_users' => $certified,
                'records' => $records,
                'counts' => $counts,
                'filter' => $filter,
            ]);
        }

        $id = (int) Arr::get($request->getAttribute('routeParameters'), 'id');
        $row = $db->table('hooey_dating_certs')->where('id', $id)->first();
        if (! $row) {
            return $this->error('not_found', 404);
        }

        // ---- admin: view material (authenticated, never public) ----
        if (str_ends_with($path, '/material')) {
            if (empty($row->material_file ?? null)) {
                return $this->error('material_not_found', 404);
            }
            $filePath = $this->materialDir().'/'.basename((string) $row->material_file);
            if (! is_file($filePath)) {
                return $this->error('material_not_found', 404);
            }
            $stream = new Stream($filePath, 'r');

            return new Response($stream, 200, [
                'Content-Type' => $row->material_mime ?: 'application/octet-stream',
                'Content-Length' => (string) filesize($filePath),
                'Content-Disposition' => 'inline; filename="material.'.(self::MATERIAL_MIMES[$row->material_mime] ?? 'bin').'"',
                'X-Content-Type-Options' => 'nosniff',
                'Cache-Control' => 'private, no-store',
            ]);
        }

        $applicant = User::find($row->user_id);
        if (! $applicant) {
            return $this->error('user_not_found', 404);
        }
        $note = trim((string) Arr::get($body, 'note', ''));
        $now = Carbon::now();
        $applyType = $row->apply_type ?? 'single';
        $hasApplyType = DB::schema()->hasColumn('hooey_dating_certs', 'apply_type');

        if (str_ends_with($path, '/approve')) {
            if ($applyType === 'partnered') {
                // Confirm partnered: leave the single group. Dating
                // discussions/replies auto-hide from everyone else
                // via the visibility scopes; the author still views
                // their own discussions, cannot view others', start
                // or reply in this board. Other boards unaffected.
                $fields = [
                    'status' => 'partnered',
                    'review_note' => $note !== '' ? $note : null,
                    'reviewed_by' => $actor->id,
                    'reviewed_at' => $now,
                    'updated_at' => $now,
                ];
                $db->table('hooey_dating_certs')->where('id', $id)->update($fields);
                $this->setSingleGroup($applicant->id, false);
                $this->deleteMaterialFile($row);
                $this->logHistory($db->table('hooey_dating_certs')->where('id', $id)->first(), 'partnered', $actor->id, $note !== '' ? $note : null);
                $this->clearGuestCache();
                $this->notifyDecision($applicant, 'partnered', $note !== '' ? $note : null, $actor, 'partnered');
            } else {
                if ($this->on('require_resident') && ! $this->isCertifiedResident($applicant)) {
                    return $this->error('resident_required', 422);
                }
                $db->table('hooey_dating_certs')->where('id', $id)->update([
                    'status' => 'approved',
                    'review_note' => $note !== '' ? $note : null,
                    'reviewed_by' => $actor->id,
                    'reviewed_at' => $now,
                    'updated_at' => $now,
                ]);
                $this->setSingleGroup($applicant->id, true);
                $this->deleteMaterialFile($row);
                $this->logHistory($db->table('hooey_dating_certs')->where('id', $id)->first(), 'approved', $actor->id, $note !== '' ? $note : null);
                $this->clearGuestCache();
                $this->notifyDecision($applicant, 'approved', $note !== '' ? $note : null, $actor);
            }
        } elseif (str_ends_with($path, '/reject')) {
            if ($note === '') {
                return $this->error('note_required', 422);
            }
            if ($applyType === 'partnered') {
                // Rejecting a partnered report restores the approved
                // single state; group membership never changed.
                $fields = [
                    'status' => 'approved',
                    'review_note' => $note,
                    'reviewed_by' => $actor->id,
                    'reviewed_at' => $now,
                    'updated_at' => $now,
                ];
                if ($hasApplyType) {
                    $fields['apply_type'] = 'single';
                }
                $db->table('hooey_dating_certs')->where('id', $id)->update($fields);
                $this->deleteMaterialFile($row);
                $fresh = $db->table('hooey_dating_certs')->where('id', $id)->first();
                if ($hasApplyType) {
                    $fresh->apply_type = 'partnered';
                }
                $this->logHistory($fresh, 'rejected', $actor->id, $note, 'rejected');
                $this->notifyDecision($applicant, 'partnered_rejected', $note, $actor, 'partnered');
            } else {
                $db->table('hooey_dating_certs')->where('id', $id)->update([
                    'status' => 'rejected',
                    'review_note' => $note,
                    'reviewed_by' => $actor->id,
                    'reviewed_at' => $now,
                    'updated_at' => $now,
                ]);
                $this->setSingleGroup($applicant->id, false);
                $this->deleteMaterialFile($row);
                $this->logHistory($db->table('hooey_dating_certs')->where('id', $id)->first(), 'rejected', $actor->id, $note !== '' ? $note : null);
                $this->notifyDecision($applicant, 'rejected', $note, $actor);
            }
        } elseif (str_ends_with($path, '/revoke')) {
            $fields = [
                'status' => 'revoked',
                'review_note' => $note !== '' ? $note : null,
                'reviewed_by' => $actor->id,
                'reviewed_at' => $now,
                'updated_at' => $now,
            ];
            if ($hasApplyType) {
                $fields['apply_type'] = 'single';
            }
            $db->table('hooey_dating_certs')->where('id', $id)->update($fields);
            $this->setSingleGroup($applicant->id, false);
            $this->deleteMaterialFile($row);
            $this->logHistory($db->table('hooey_dating_certs')->where('id', $id)->first(), 'revoked', $actor->id, $note !== '' ? $note : null);
            $this->notifyDecision($applicant, 'revoked', $note !== '' ? $note : null, $actor);
        } else {
            return $this->error('unknown_action', 404);
        }

        return new JsonResponse([
            'application' => $this->present($db->table('hooey_dating_certs')->where('id', $id)->first()),
        ]);
    }
}
