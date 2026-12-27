<?php

use Illuminate\Database\Capsule\Manager as DB;
use Illuminate\Database\Schema\Blueprint;

/**
 * Dynamic single status: an approved member may later apply as
 * "partnered" (已脱单). apply_type records what the current
 * application asks for (single|partnered); on approval of a
 * partnered application the row status becomes "partnered", the
 * user leaves the single-certified group, and their dating-board
 * discussions/replies are hidden from everyone else (the author
 * can still view their own discussions, but cannot view other
 * people's, start or reply). Re-applying as single (with material)
 * and being approved again restores everything.
 */
return [
    'up' => function () {
        $schema = DB::schema();
        if ($schema->hasTable('hooey_dating_certs')
            && ! $schema->hasColumn('hooey_dating_certs', 'apply_type')) {
            $schema->table('hooey_dating_certs', function (Blueprint $table) {
                $table->string('apply_type', 20)->default('single');
            });
        }
        if ($schema->hasTable('hooey_dating_cert_history')
            && ! $schema->hasColumn('hooey_dating_cert_history', 'apply_type')) {
            $schema->table('hooey_dating_cert_history', function (Blueprint $table) {
                $table->string('apply_type', 20)->default('single');
            });
        }
    },
    'down' => function () {
        // Keep the columns: application type must survive a rollback.
    },
];
