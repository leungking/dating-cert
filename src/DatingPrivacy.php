<?php
namespace Hooey\DatingCert;
use Carbon\Carbon;
use Flarum\Settings\SettingsRepositoryInterface;
use Flarum\User\User;
use Illuminate\Database\Capsule\Manager as DB;
/**
 * Dating-board privacy, unified in the dating-cert plugin (moved
 * from residences in 1.0.7; same hooey_dating_privacy table, no
 * data change): discussions in the dating tag are visible only to
 * certified residents, single-certified members, admins and the
 * author, unless the author explicitly sets the discussion public.
 * Contact details are stored separately and hidden unless the
 * author turns them on.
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
    private function inGroupNamed(User $actor, string $name): bool
    {
        $group = DB::table('groups')->where('name_singular', $name)->first();
        if (! $group) return false;
        return DB::table('group_user')->where('user_id', (int) $actor->id)
            ->where('group_id', $group->id)->exists();
    }
    public function isCertified(User $actor): bool
    {
        if ($actor->isGuest()) return false;
        if ($actor->isAdmin()) return true;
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
        return $this->inGroupNamed($actor, $this->get('single_group', '单身认证'));
    }
    public function isDatingDiscussion(int $discussionId): bool
    {
        if (! DB::schema()->hasTable('discussion_tag') || ! DB::schema()->hasTable('tags')) return false;
        return DB::table('discussion_tag')->join('tags', 'tags.id', '=', 'discussion_tag.tag_id')
            ->where('discussion_tag.discussion_id', $discussionId)
            ->where('tags.slug', $this->tagSlug())->exists();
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
