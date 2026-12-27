<?php
namespace Hooey\DatingCert\Access;
use Flarum\User\User;
use Hooey\DatingCert\DatingPrivacy;
use Illuminate\Database\Eloquent\Builder;
use Illuminate\Support\Str;
/**
 * Dating-board discussion visibility (this board only; discussions
 * in every other board are untouched):
 *
 * - Authors who are no longer single-certified (partnered etc.):
 *   their dating discussions are auto-hidden from everyone except
 *   themselves and admins, whatever the privacy setting.
 * - Dating discussions by single authors: single-certified
 *   members, admins and the author only. There is no visibility
 *   choice: never public, never merely certified-resident. A
 *   partnered member therefore cannot view other people's
 *   discussions, but still views their own (author exception).
 *
 * The author exception also has to punch through the tags
 * extension's restricted-tag permission scope (a partnered author
 * has left the single group and lost tag viewForum), which core
 * allows through the "viewForumInRestrictedTags" ability: granting
 * own dating discussions there, and nothing else.
 */
class ScopeDatingDiscussionVisibility
{
    public function __construct(private DatingPrivacy $privacy) {}
    public function __invoke(User $actor, Builder $query, string $ability = 'view'): void
    {
        if (! $this->privacy->enabled() || ! $this->privacy->tablesReady()) return;
        if ($actor->isAdmin()) return;
        $actorId = (int) $actor->id;
        $privacy = $this->privacy;

        if ($ability === 'viewForumInRestrictedTags') {
            // Grant: own dating discussions only (partnered author
            // viewing their own posts). No other board, no others'.
            if ($actorId > 0) {
                $query->where('discussions.user_id', $actorId)
                    ->whereIn('discussions.id', function ($sub) use ($privacy) {
                        $privacy->datingIds($sub);
                    });
            } else {
                $query->whereRaw('1 = 0');
            }
            return;
        }
        if ($ability !== 'view') return;

        $isSingle = $this->privacy->isSingleCertified($actor);
        $query->where(function ($q) use ($actorId, $privacy, $isSingle) {
            // Own discussions (any board, incl. own dating posts).
            if ($actorId > 0) {
                $q->where('discussions.user_id', $actorId);
            }
            // Everything outside the dating board: untouched.
            $q->orWhereNotIn('discussions.id', function ($sub) use ($privacy) {
                $privacy->datingIds($sub);
            });
            // Dating discussions by single authors: single members
            // only. Hidden (no-longer-single author) discussions
            // never match here.
            if ($isSingle) {
                $q->orWhere(function ($q2) use ($privacy) {
                    $q2->whereIn('discussions.id', function ($sub) use ($privacy) {
                        $privacy->datingIds($sub);
                    })->whereNotIn('discussions.id', function ($sub) use ($privacy) {
                        $privacy->hiddenAuthorIds($sub);
                    });
                });
            }
        });
    }
}
