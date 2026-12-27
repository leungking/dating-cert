<?php

use Illuminate\Database\Capsule\Manager as DB;
use Illuminate\Database\Schema\Blueprint;

/**
 * Optional marriage-proof material image on an application.
 * The file itself lives outside the public web root and is deleted
 * on approve/reject/revoke; these columns keep only the review
 * metadata (original name, mime, size, upload/deletion times).
 */
return [
    'up' => function () {
        $schema = DB::schema();
        if (! $schema->hasTable('hooey_dating_certs')) {
            return;
        }
        $schema->table('hooey_dating_certs', function (Blueprint $table) use ($schema) {
            if (! $schema->hasColumn('hooey_dating_certs', 'material_file')) {
                $table->string('material_file')->nullable();
            }
            if (! $schema->hasColumn('hooey_dating_certs', 'material_original_name')) {
                $table->string('material_original_name')->nullable();
            }
            if (! $schema->hasColumn('hooey_dating_certs', 'material_mime')) {
                $table->string('material_mime', 50)->nullable();
            }
            if (! $schema->hasColumn('hooey_dating_certs', 'material_size')) {
                $table->unsignedInteger('material_size')->nullable();
            }
            if (! $schema->hasColumn('hooey_dating_certs', 'material_uploaded_at')) {
                $table->dateTime('material_uploaded_at')->nullable();
            }
            if (! $schema->hasColumn('hooey_dating_certs', 'material_deleted_at')) {
                $table->dateTime('material_deleted_at')->nullable();
            }
        });
    },
    'down' => function () {
        $schema = DB::schema();
        if (! $schema->hasTable('hooey_dating_certs')) {
            return;
        }
        foreach (['material_file', 'material_original_name', 'material_mime',
                  'material_size', 'material_uploaded_at', 'material_deleted_at'] as $col) {
            if ($schema->hasColumn('hooey_dating_certs', $col)) {
                $schema->table('hooey_dating_certs', function (Blueprint $table) use ($col) {
                    $table->dropColumn($col);
                });
            }
        }
    },
];
