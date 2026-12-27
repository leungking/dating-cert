<?php

use Illuminate\Database\Capsule\Manager as DB;

/**
 * The tags DiscussionPolicy checks tag{id}.discussion.{ability}
 * for restricted boards, so tag{id}.reply alone never let single
 * members reply (or pass can('view')) in the dating board. Grant
 * the discussion-level view/reply permissions to the
 * single-certified group; partnered members leave the group and
 * lose both. Other boards are untouched.
 */
return [
    'up' => function () {
        $db = DB::connection();
        $group = $db->table('groups')->where('name_singular', '单身认证')->first();
        $tag = $db->table('tags')->where('slug', 'dating')->first();
        if (! $group || ! $tag) {
            return;
        }
        foreach (['discussion.view', 'discussion.reply'] as $perm) {
            $permission = 'tag'.$tag->id.'.'.$perm;
            $exists = $db->table('group_permission')
                ->where('group_id', $group->id)
                ->where('permission', $permission)
                ->exists();
            if (! $exists) {
                $db->table('group_permission')->insert([
                    'group_id' => $group->id,
                    'permission' => $permission,
                ]);
            }
        }
    },
    'down' => function () {
        $db = DB::connection();
        $group = $db->table('groups')->where('name_singular', '单身认证')->first();
        $tag = $db->table('tags')->where('slug', 'dating')->first();
        if ($group && $tag) {
            $db->table('group_permission')
                ->where('group_id', $group->id)
                ->whereIn('permission', [
                    'tag'.$tag->id.'.discussion.view',
                    'tag'.$tag->id.'.discussion.reply',
                ])->delete();
        }
    },
];
