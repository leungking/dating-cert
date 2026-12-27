<?php
namespace Hooey\DatingCert;
use Carbon\Carbon;
use Flarum\Settings\SettingsRepositoryInterface;
use Flarum\User\User;
use Illuminate\Database\Capsule\Manager as DB;
/**
 * Dating-board privacy + dynamic single status, unified in the
 * dating-cert plugin (moved from residences in 1.0.7; same
 * hooey_dating_privacy table, no data change).
 *
 * Only this board is affected; every other board is untouched.
 *
 * Visibility inside the dating board:
 * - A discussion by a currently single-certified author: visible to
 *   single-certified members and admins, or to everyone when the
 *   author explicitly set it public. The author always sees it.
 * - A discussion by an author who is no longer single-certified
 *   (partnered / revoked / never certified): auto-hidden from
 *   everyone else, whatever its privacy setting. The author can
 *   still view their own discussion including its replies, and
 *   admins can view it for moderation.
 * - A reply by a no-longer-single-certified user in someone else's
 *   discussion: hidden from everyone except its author and admins.
 *   The partnered user cannot view other people's discussions at
 *   all, and (having left the single-certified group) cannot start
 *   or reply in this board.
 *
 * "Certified" keeps the residences semantics without depending on
 * that plugin's classes: admin, an active residence membership
 * (hooey_residence_memberships, when present), membership of the
 * resident group, or membership of the single-certified group.
 */
class DatingPrivacy
{
    public function __construct(private SettingsRepositoryInterface $settings) {}
    private function get(string $key, string $default = ''): string
    {
        $v = $this->settings->get('leungking-dating-cert.'.$key, $default);
        return $v === null ? $default : (string) $v;
    }
    public function enabled(): bool
    {
        return $this->get('privacy_enabled', '1') !== '0';
    }
    public function tagSlug(): string
    {
        $v = trim($this->get('tag_slug', 'dating'));
        return $v === '' ? 'dating' : $v;
    }
    private function groupIdNamed(string $name): ?int
    {
        $group = DB::table('groups')->where('name_singular', $name)->first();
        return $group ? (int) $group->id : null;
    }
    private function inGroupNamed(User $actor, string $name): bool
    {
        $groupId = $this->groupIdNamed($name);
        if (! $groupId) return false;
        return DB::table('group_user')->where('user_id', (int) $actor->id)
            ->where('group_id', $groupId)->exists();
    }
    public function singleGroupId(): ?int
    {
        return $this->groupIdNamed($this->get('single_group', '单身认证'));
    }
    public function isSingleCertified(User $actor): bool
    {
        if ($actor->isGuest()) return false;
        if ($actor->isAdmin()) return true;
        $groupId = $this->singleGroupId();
        if (! $groupId) return false;
        return DB::table('group_user')->where('user_id', (int) $actor->id)
            ->where('group_id', $groupId)->exists();
    }
    public function isPartnered(User $actor): bool
    {
        if ($actor->isGuest() || ! DB::schema()->hasTable('hooey_dating_certs')) return false;
        return DB::table('hooey_dating_certs')
            ->where('user_id', (int) $actor->id)
            ->where('status', 'partnered')->exists();
    }
    public function isCertified(User $actor): bool
    {
        if ($actor->isGuest()) return false;
        if ($actor->isAdmin()) return true;
        // Partnered members keep resident certification for the rest
        // of the forum, but inside this board they may only view
        // their own discussions (handled by the visibility scopes).
        if (DB::schema()->hasTable('hooey_residence_memberships')) {
            $active = DB::table('hooey_residence_memberships')
                ->where('user_id', (int) $actor->id)
                ->where('status', 'active')
                ->where(function ($q) {
                    $q->whereNull('expires_at')
                      ->orWhere('expires_at', '>', Carbon::now());
                })->exists();
            if ($active) return true;
        }
        if ($this->inGroupNamed($actor, $this->get('resident_group', '认证住户'))) return true;
        return $this->isSingleCertified($actor);
    }
    public function isDatingDiscussion(int $discussionId): bool
    {
        if (! DB::schema()->hasTable('discussion_tag') || ! DB::schema()->hasTable('tags')) return false;
        return DB::table('discussion_tag')->join('tags', 'tags.id', '=', 'discussion_tag.tag_id')
            ->where('discussion_tag.discussion_id', $discussionId)
            ->where('tags.slug', $this->tagSlug())->exists();
    }
    /** Subquery: user ids that currently count as single (group + admins). */
    public function singleUserIds($query)
    {
        $groupIds = array_filter([$this->singleGroupId(), 1]);
        $query->from('group_user')->whereIn('group_id', $groupIds ?: [-1])
            ->select('user_id');
        return $query;
    }
    /** Subquery: all dating-board discussion ids. */
    public function datingIds($query)
    {
        $query->from('discussion_tag')
            ->join('tags', 'tags.id', '=', 'discussion_tag.tag_id')
            ->where('tags.slug', $this->tagSlug())
            ->select('discussion_tag.discussion_id');
        return $query;
    }
    /**
     * Subquery: dating discussions whose author is no longer
     * single-certified. Auto-hidden from everyone except the
     * author and admins, regardless of the privacy setting.
     */
    public function hiddenAuthorIds($query)
    {
        $privacy = $this;
        $query->from('discussion_tag')
            ->join('tags', 'tags.id', '=', 'discussion_tag.tag_id')
            ->join('discussions', 'discussions.id', '=', 'discussion_tag.discussion_id')
            ->where('tags.slug', $this->tagSlug())
            ->whereNotIn('discussions.user_id', function ($sub) use ($privacy) {
                $privacy->singleUserIds($sub);
            })
            ->select('discussion_tag.discussion_id');
        return $query;
    }
    /** Subquery of restricted (certified-only) dating discussion ids. */
    public function restrictedIds($query)
    {
        $query->from('discussion_tag')
            ->join('tags', 'tags.id', '=', 'discussion_tag.tag_id')
            ->leftJoin('hooey_dating_privacy', 'hooey_dating_privacy.discussion_id', '=', 'discussion_tag.discussion_id')
            ->where('tags.slug', $this->tagSlug())
            ->where(function ($q) {
                $q->whereNull('hooey_dating_privacy.id')
                    ->orWhere('hooey_dating_privacy.visibility', '!=', 'public');
            })
            ->select('discussion_tag.discussion_id');
        return $query;
    }
    public function tablesReady(): bool
    {
        return DB::schema()->hasTable('hooey_dating_privacy')
            && DB::schema()->hasTable('discussion_tag')
            && DB::schema()->hasTable('tags');
    }
}
