<?php

namespace Hooey\DatingCert\Controller;

use Carbon\Carbon;
use Flarum\Http\RequestUtil;
use Flarum\Notification\NotificationSyncer;
use Flarum\Settings\SettingsRepositoryInterface;
use Flarum\User\User;
use Hooey\DatingCert\Notification\DatingCertBlueprint;
use Illuminate\Database\Capsule\Manager as DB;
use Illuminate\Support\Arr;
use Laminas\Diactoros\Response\JsonResponse;
use Psr\Http\Message\ResponseInterface;
use Psr\Http\Message\ServerRequestInterface;
use Psr\Http\Server\RequestHandlerInterface;

/**
 * Single-status certification workflow.
 *
 * GET  /api/hooey/dating-cert/me                 my status + eligibility
 * POST /api/hooey/dating-cert/apply              {statement} certified residents only
 * GET  /api/hooey/dating-cert/admin/list         admin: all applications
 * POST /api/hooey/dating-cert/admin/{id}/approve admin: approve -> single group
 * POST /api/hooey/dating-cert/admin/{id}/reject  admin: {note} reject with reason
 * POST /api/hooey/dating-cert/admin/{id}/revoke  admin: {note} revoke approval
 *
 * Approval adds the user to the single-certified group, which is the
 * only group (besides admins) with view/start/reply on the dating
 * board. Rejection/revocation removes that group membership.
 * Applicants are notified in-site on every decision and may re-apply
 * after a rejection or revocation.
 */
class DatingCertController implements RequestHandlerInterface
{
    public function __construct(
        private SettingsRepositoryInterface $settings,
        private NotificationSyncer $notifications,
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

    private function present($row): ?array
    {
        if (! $row) {
            return null;
        }

        return [
            'id' => (int) $row->id,
            'user_id' => (int) $row->user_id,
            'status' => $row->status,
            'statement' => $row->statement,
            'review_note' => $row->review_note,
            'reviewed_at' => $row->reviewed_at,
            'created_at' => $row->created_at,
            'updated_at' => $row->updated_at,
        ];
    }

    private function notify(User $applicant, string $status, ?string $note, ?User $from): void
    {
        try {
            $this->notifications->sync(
                new DatingCertBlueprint($applicant, $status, $note, $from),
                [$applicant]
            );
        } catch (\Throwable $e) {
            // A notification failure must never block the decision.
        }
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
                'require_resident' => $this->on('require_resident'),
                'application' => $this->present($row),
            ]);
        }

        // ---- apply / re-apply ----
        if (str_ends_with($path, '/apply')) {
            if ($this->on('require_resident') && ! $this->isCertifiedResident($actor)) {
                return $this->error('resident_required', 403);
            }
            $statement = trim((string) Arr::get($body, 'statement', ''));
            if (mb_strlen($statement) > 1000) {
                return $this->error('statement_too_long', 422);
            }
            $row = $this->rowFor($actor->id);
            if ($row && $row->status === 'pending') {
                return $this->error('already_pending', 409);
            }
            if ($row && $row->status === 'approved') {
                return $this->error('already_approved', 409);
            }
            $now = Carbon::now();
            if ($row) {
                $db->table('hooey_dating_certs')->where('id', $row->id)->update([
                    'status' => 'pending',
                    'statement' => $statement !== '' ? $statement : null,
                    'review_note' => null,
                    'reviewed_by' => null,
                    'reviewed_at' => null,
                    'updated_at' => $now,
                ]);
            } else {
                $db->table('hooey_dating_certs')->insert([
                    'user_id' => $actor->id,
                    'status' => 'pending',
                    'statement' => $statement !== '' ? $statement : null,
                    'created_at' => $now,
                    'updated_at' => $now,
                ]);
            }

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
                $item['is_certified_resident'] = $user ? $this->isCertifiedResident($user) : false;
                $out[] = $item;
            }

            return new JsonResponse(['applications' => $out]);
        }

        $id = (int) Arr::get($request->getAttribute('routeParameters'), 'id');
        $row = $db->table('hooey_dating_certs')->where('id', $id)->first();
        if (! $row) {
            return $this->error('not_found', 404);
        }
        $applicant = User::find($row->user_id);
        if (! $applicant) {
            return $this->error('user_not_found', 404);
        }
        $note = trim((string) Arr::get($body, 'note', ''));
        $now = Carbon::now();

        if (str_ends_with($path, '/approve')) {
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
            $this->notify($applicant, 'approved', $note !== '' ? $note : null, $actor);
        } elseif (str_ends_with($path, '/reject')) {
            if ($note === '') {
                return $this->error('note_required', 422);
            }
            $db->table('hooey_dating_certs')->where('id', $id)->update([
                'status' => 'rejected',
                'review_note' => $note,
                'reviewed_by' => $actor->id,
                'reviewed_at' => $now,
                'updated_at' => $now,
            ]);
            $this->setSingleGroup($applicant->id, false);
            $this->notify($applicant, 'rejected', $note, $actor);
        } elseif (str_ends_with($path, '/revoke')) {
            $db->table('hooey_dating_certs')->where('id', $id)->update([
                'status' => 'revoked',
                'review_note' => $note !== '' ? $note : null,
                'reviewed_by' => $actor->id,
                'reviewed_at' => $now,
                'updated_at' => $now,
            ]);
            $this->setSingleGroup($applicant->id, false);
            $this->notify($applicant, 'revoked', $note !== '' ? $note : null, $actor);
        } else {
            return $this->error('unknown_action', 404);
        }

        return new JsonResponse([
            'application' => $this->present($db->table('hooey_dating_certs')->where('id', $id)->first()),
        ]);
    }
}
