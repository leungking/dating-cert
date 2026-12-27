<?php

use Flarum\Extend;
use Hooey\DatingCert\Controller\DatingCertController;
use Hooey\DatingCert\Notification\DatingCertBlueprint;

return [
    (new Extend\Frontend('forum'))
        ->js(__DIR__.'/js/forum.js')
        ->route('/dating-cert', 'hooey.dating-cert'),

    (new Extend\Frontend('admin'))
        ->js(__DIR__.'/js/admin.js'),

    (new Extend\Locales(__DIR__.'/locale')),

    (new Extend\Settings())
        ->default('leungking-dating-cert.enabled', '1')
        ->default('leungking-dating-cert.tag_slug', 'dating')
        ->default('leungking-dating-cert.resident_group', '认证住户')
        ->default('leungking-dating-cert.single_group', '单身认证')
        ->default('leungking-dating-cert.require_resident', '1'),

    (new Extend\User())
        ->registerPreference('notify_datingCert_alert', 'boolval', true),

    (new Extend\Notification())
        ->type(DatingCertBlueprint::class, ['alert']),

    (new Extend\Routes('api'))
        ->get('/hooey/dating-cert/me', 'hooey.dating-cert.me', DatingCertController::class)
        ->post('/hooey/dating-cert/apply', 'hooey.dating-cert.apply', DatingCertController::class)
        ->get('/hooey/dating-cert/admin/list', 'hooey.dating-cert.admin.list', DatingCertController::class)
        ->post('/hooey/dating-cert/admin/{id}/approve', 'hooey.dating-cert.admin.approve', DatingCertController::class)
        ->post('/hooey/dating-cert/admin/{id}/reject', 'hooey.dating-cert.admin.reject', DatingCertController::class)
        ->post('/hooey/dating-cert/admin/{id}/revoke', 'hooey.dating-cert.admin.revoke', DatingCertController::class),
];
