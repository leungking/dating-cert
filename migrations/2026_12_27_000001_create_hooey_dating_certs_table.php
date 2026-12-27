<?php

use Illuminate\Database\Capsule\Manager as DB;
use Illuminate\Database\Schema\Blueprint;

/**
 * Single-status certification applications.
 *
 * One row per user (unique user_id): re-applying after a rejection
 * updates the same row back to pending. Approval also adds the user
 * to the single-certified group (created here if missing) and makes
 * the dating board visible/postable only for that group: the guest
 * viewForum permission on the board is removed and view/start/reply
 * are granted to the single-certified group. Admins bypass tag
 * permissions in core. Everyone else sees only the board name with
 * a lock through the locked-tags board list.
 */
return [
    'up' => function () {
        $schema = DB::schema();
        if (! $schema->hasTable('hooey_dating_certs')) {
            $schema->create('hooey_dating_certs', function (Blueprint $table) {
                $table->increments('id');
                $table->unsignedInteger('user_id')->unique();
                $table->string('status', 20)->default('pending'); // pending|approved|rejected|revoked
                $table->text('statement')->nullable();
                $table->string('review_note', 500)->nullable();
                $table->unsignedInteger('reviewed_by')->nullable();
                $table->dateTime('reviewed_at')->nullable();
                $table->dateTime('created_at')->nullable();
                $table->dateTime('updated_at')->nullable();
            });
        }

        $db = DB::connection();
        $group = $db->table('groups')->where('name_singular', '单身认证')->first();
        if (! $group) {
            $groupId = $db->table('groups')->insertGetId([
                'name_singular' => '单身认证',
                'name_plural' => '单身认证',
                'color' => '#B0526B',
                'icon' => 'fas fa-heart',
                'is_hidden' => 0,
            ]);
        } else {
            $groupId = $group->id;
        }

        $tag = $db->table('tags')->where('slug', 'dating')->first();
        if ($tag) {
            // Board no longer public: guests/members lose view access.
            $db->table('group_permission')
                ->where('permission', 'tag'.$tag->id.'.viewForum')
                ->whereIn('group_id', [2, 3])
                ->delete();
            foreach (['viewForum', 'startDiscussion', 'reply'] as $perm) {
                $exists = $db->table('group_permission')
                    ->where('group_id', $groupId)
                    ->where('permission', 'tag'.$tag->id.'.'.$perm)
                    ->exists();
                if (! $exists) {
                    $db->table('group_permission')->insert([
                        'group_id' => $groupId,
                        'permission' => 'tag'.$tag->id.'.'.$perm,
                    ]);
                }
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
                ->where('permission', 'like', 'tag'.$tag->id.'.%')
                ->delete();
            $exists = $db->table('group_permission')
                ->where('group_id', 2)
                ->where('permission', 'tag'.$tag->id.'.viewForum')
                ->exists();
            if (! $exists) {
                $db->table('group_permission')->insert([
                    'group_id' => 2,
                    'permission' => 'tag'.$tag->id.'.viewForum',
                ]);
            }
        }
        DB::schema()->dropIfExists('hooey_dating_certs');
    },
];
