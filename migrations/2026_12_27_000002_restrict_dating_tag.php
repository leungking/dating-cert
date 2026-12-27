<?php

use Illuminate\Database\Capsule\Manager as DB;

/**
 * Mark the dating board restricted so core tag visibility and the
 * locked-tags directory treat it as members-only: everyone without
 * the single-certified group sees only the board name with a lock.
 */
return [
    'up' => function () {
        DB::connection()->table('tags')->where('slug', 'dating')->update(['is_restricted' => 1]);
    },
    'down' => function () {
        DB::connection()->table('tags')->where('slug', 'dating')->update(['is_restricted' => 0]);
    },
];
