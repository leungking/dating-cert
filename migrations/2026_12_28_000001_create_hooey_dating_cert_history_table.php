<?php

use Illuminate\Database\Capsule\Manager as DB;
use Illuminate\Database\Schema\Blueprint;

/**
 * Application/review history for the admin records page.
 *
 * hooey_dating_certs keeps one row per user (re-applying overwrites
 * it), so every apply/approve/reject/revoke event is also appended
 * here: applicant, action, resulting status, reviewer, reason and
 * the material state at that moment. Existing applications are
 * backfilled as one record each from their current row.
 */
return [
    'up' => function () {
        $schema = DB::schema();
        if (! $schema->hasTable('hooey_dating_cert_history')) {
            $schema->create('hooey_dating_cert_history', function (Blueprint $table) {
                $table->increments('id');
                $table->unsignedInteger('cert_id')->nullable();
                $table->unsignedInteger('user_id');
                // apply|approved|rejected|revoked
                $table->string('action', 20);
                $table->string('status', 20);
                $table->unsignedInteger('reviewed_by')->nullable();
                $table->string('review_note', 500)->nullable();
                // uploaded|deleted|none
                $table->string('material_status', 20)->default('none');
                $table->string('material_original_name')->nullable();
                $table->unsignedInteger('material_size')->nullable();
                $table->dateTime('created_at')->nullable();
                $table->index('user_id');
                $table->index('status');
            });
        }

        $db = DB::connection();
        if ($schema->hasTable('hooey_dating_certs')
            && $db->table('hooey_dating_cert_history')->count() === 0) {
            foreach ($db->table('hooey_dating_certs')->get() as $row) {
                $db->table('hooey_dating_cert_history')->insert([
                    'cert_id' => $row->id,
                    'user_id' => $row->user_id,
                    'action' => $row->status === 'pending' ? 'apply' : $row->status,
                    'status' => $row->status,
                    'reviewed_by' => $row->reviewed_by ?? null,
                    'review_note' => $row->review_note ?? null,
                    'material_status' => ! empty($row->material_file ?? null)
                        ? 'uploaded'
                        : (! empty($row->material_deleted_at ?? null) ? 'deleted' : 'none'),
                    'material_original_name' => $row->material_original_name ?? null,
                    'material_size' => $row->material_size ?? null,
                    'created_at' => $row->reviewed_at ?? $row->updated_at ?? $row->created_at,
                ]);
            }
        }
    },
    'down' => function () {
        // Keep the table: review history must survive a rollback.
    },
];
