<?php

use Illuminate\Database\Capsule\Manager as DB;
use Illuminate\Database\Schema\Blueprint;

/**
 * Dating-board privacy table, unified into dating-cert (1.0.7).
 * On sites where residences created it earlier this is a no-op and
 * existing rows are kept untouched.
 */
return [
    'up' => function () {
        $schema = DB::schema();
        if (! $schema->hasTable('hooey_dating_privacy')) {
            $schema->create('hooey_dating_privacy', function (Blueprint $table) {
                $table->increments('id');
                $table->integer('discussion_id')->unsigned();
                $table->string('visibility', 20)->default('certified');
                $table->boolean('show_contact')->default(false);
                $table->string('contact', 200)->nullable();
                $table->timestamps();
                $table->unique('discussion_id', 'hooey_dating_privacy_discussion_unique');
                $table->foreign('discussion_id')->references('id')->on('discussions')->onDelete('cascade');
            });
        }
    },
    'down' => function () {
        // Keep the table: privacy rows must survive a plugin rollback.
    },
];
