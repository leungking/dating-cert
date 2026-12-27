<?php
namespace Hooey\DatingCert\Access;
use Flarum\User\User;
use Hooey\DatingCert\DatingPrivacy;
use Illuminate\Database\Eloquent\Builder;
/**
 * Dating-board post visibility (this board only):
 *
 * - Posts outside the dating board: untouched.
 * - Posts in a hidden discussion (author no longer
 *   single-certified): only the discussion author and admins,
 *   and a reply by another no-longer-single user stays hidden
 *   even there. The partnered author thus still reads their own
 *   discussion including replies from single members.
 * - Replies by a no-longer-single user in a single author's
 *   discussion: hidden from everyone except the reply author
 *   and admins.
 * - Otherwise the discussion rules apply: restricted discussions
 *   need single certification (or authorship), public ones are
 *   open. A partnered member cannot read other people's posts.
 */
class ScopeDatingPostVisibility
{
    public function __construct(private DatingPrivacy $privacy) {}
    public function __invoke(User $actor, Builder $query, string $ability = 'view'): void
    {
        if ($ability !== 'view') return;
        if (! $this->privacy->enabled() || ! $this->privacy->tablesReady()) return;
        if ($actor->isAdmin()) return;
        $actorId = (int) $actor->id;
        $privacy = $this->privacy;
        $isSingle = $this->privacy->isSingleCertified($actor);

        $query->where(function ($q) use ($actorId, $privacy, $isSingle) {
            // Outside the dating board: untouched.
            $q->whereNotIn('posts.discussion_id', function ($sub) use ($privacy) {
                $privacy->datingIds($sub);
            });
            // Inside the dating board.
            $q->orWhere(function ($q2) use ($actorId, $privacy, $isSingle) {
                $q2->whereIn('posts.discussion_id', function ($sub) use ($privacy) {
                    $privacy->datingIds($sub);
                });
                // A no-longer-single author's reply is visible only
                // to themselves (and admins, handled above).
                $q2->where(function ($q3) use ($actorId, $privacy) {
                    $q3->whereIn('posts.user_id', function ($sub) use ($privacy) {
                        $privacy->singleUserIds($sub);
                    });
                    if ($actorId > 0) {
                        $q3->orWhere('posts.user_id', $actorId);
                    }
                });
                // Discussion-level access: own discussion always;
                // single-author discussions per privacy setting.
                $q2->where(function ($q4) use ($actorId, $privacy, $isSingle) {
                    if ($actorId > 0) {
                        $q4->whereIn('posts.discussion_id', function ($sub) use ($actorId) {
                            $sub->from('discussions')->where('user_id', $actorId)->select('id');
                        });
                    }
                    $q4->orWhere(function ($q5) use ($privacy, $isSingle) {
                        $q5->whereNotIn('posts.discussion_id', function ($sub) use ($privacy) {
                            $privacy->hiddenAuthorIds($sub);
                        });
                        if (! $isSingle) {
                            $q5->whereNotIn('posts.discussion_id', function ($sub) use ($privacy) {
                                $privacy->restrictedIds($sub);
                            });
                        }
                    });
                });
            });
        });
    }
}
