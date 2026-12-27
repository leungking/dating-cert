<?php

namespace Hooey\DatingCert\Listener;

use Flarum\Discussion\Event\Saving as DiscussionSaving;
use Flarum\Foundation\ValidationException;
use Flarum\Post\Event\Saving as PostSaving;
use Hooey\DatingCert\DatingPrivacy;
use Illuminate\Database\Capsule\Manager as DB;
use Illuminate\Support\Arr;

/**
 * Mandatory dating-board post template.
 *
 * New dating discussions (and edits of their first post) must use
 * the fixed format: the 【当前情况】 section with 年龄 / 身高 /
 * 工作 / 住房 / 婚姻状况 all filled in. 【更多介绍】 is optional
 * and may be left empty. Admins are exempt (announcements).
 * Other boards are untouched.
 */
class ValidateDatingTemplate
{
    public const REQUIRED_FIELDS = ['年龄', '身高', '工作', '住房', '婚姻状况'];

    public function __construct(private DatingPrivacy $privacy)
    {
    }

    /** @return string[] missing/invalid required field names */
    public static function missingFields(string $content): array
    {
        $missing = [];
        if (! str_contains($content, '【当前情况】')) {
            return self::REQUIRED_FIELDS;
        }
        foreach (self::REQUIRED_FIELDS as $field) {
            if (! preg_match('/^'.preg_quote($field, '/').'[：:]\s*(.+)$/mu', $content, $m)
                || trim($m[1]) === '') {
                $missing[] = $field;
                continue;
            }
            // Age and height must at least contain a number.
            if (($field === '年龄' || $field === '身高')
                && ! preg_match('/\d/', trim($m[1]))) {
                $missing[] = $field;
            }
        }

        return $missing;
    }

    private function validate(string $content): void
    {
        $missing = self::missingFields($content);
        if ($missing) {
            throw new ValidationException([
                'content' => '单身姻缘固定模板：请填完自身情况（'.implode('、', $missing).'），更多介绍可空。',
            ]);
        }
    }

    public function discussionSaving(DiscussionSaving $event): void
    {
        if ($event->actor->isAdmin() || $event->discussion->exists) {
            return;
        }
        $tagIds = collect(Arr::get($event->data, 'relationships.tags.data', []))
            ->pluck('id')->map(fn ($id) => (int) $id)->all();
        if (! $tagIds) {
            return;
        }
        $isDating = DB::table('tags')->whereIn('id', $tagIds)
            ->where('slug', $this->privacy->tagSlug())->exists();
        if (! $isDating) {
            return;
        }
        $this->validate((string) Arr::get($event->data, 'attributes.content', ''));
    }

    public function postSaving(PostSaving $event): void
    {
        if ($event->actor->isAdmin()) {
            return;
        }
        $post = $event->post;
        // Only the first post of a dating discussion is templated;
        // replies are free.
        if ((int) $post->number !== 1 || ! $post->discussion_id) {
            return;
        }
        if (! $this->privacy->isDatingDiscussion((int) $post->discussion_id)) {
            return;
        }
        $content = Arr::get($event->data, 'attributes.content');
        if ($content === null) {
            return;
        }
        $this->validate((string) $content);
    }
}
