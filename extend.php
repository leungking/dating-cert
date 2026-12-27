<?php

use Flarum\Discussion\Discussion;
use Flarum\Extend;
use Flarum\Post\Post;
use Hooey\DatingCert\Access\ScopeDatingDiscussionVisibility;
use Hooey\DatingCert\Access\ScopeDatingPostVisibility;
use Hooey\DatingCert\Controller\DatingCertController;
use Hooey\DatingCert\Controller\DatingPrivacyController;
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
        ->default('leungking-dating-cert.require_resident', '1')
        ->default('leungking-dating-cert.privacy_enabled', '1')
        ->default('leungking-dating-cert.material_max_mb', '5'),

    (new Extend\User())
        ->registerPreference('notify_datingCert_alert', 'boolval', true),

    (new Extend\Notification())
        ->type(DatingCertBlueprint::class, ['alert']),

    (new Extend\Routes('api'))
        ->get('/hooey/dating-cert/me', 'hooey.dating-cert.me', DatingCertController::class)
        ->post('/hooey/dating-cert/apply', 'hooey.dating-cert.apply', DatingCertController::class)
        ->get('/hooey/dating-cert/admin/list', 'hooey.dating-cert.admin.list', DatingCertController::class)
        ->get('/hooey/dating-cert/admin/records', 'hooey.dating-cert.admin.records', DatingCertController::class)
        ->get('/hooey/dating-cert/admin/{id:\d+}/material', 'hooey.dating-cert.admin.material', DatingCertController::class)
        ->post('/hooey/dating-cert/admin/{id}/approve', 'hooey.dating-cert.admin.approve', DatingCertController::class)
        ->post('/hooey/dating-cert/admin/{id}/reject', 'hooey.dating-cert.admin.reject', DatingCertController::class)
        ->post('/hooey/dating-cert/admin/{id}/revoke', 'hooey.dating-cert.admin.revoke', DatingCertController::class)
        // Dating-board privacy (unified here in 1.0.7, same paths
        // and same hooey_dating_privacy table as before).
        ->get('/hooey/dating-privacy/status', 'hooey.dating-privacy.status', DatingPrivacyController::class)
        ->get('/hooey/dating-privacy/mine', 'hooey.dating-privacy.mine', DatingPrivacyController::class)
        ->get('/hooey/dating-privacy/{id:\d+}', 'hooey.dating-privacy.show', DatingPrivacyController::class)
        ->post('/hooey/dating-privacy/{id:\d+}', 'hooey.dating-privacy.update', DatingPrivacyController::class),

    // Closures, not class-strings: core wraps class-string scopers in
    // a by-reference variadic closure, which fatals when a caller
    // passes a literal ability (Post::whereVisibleToInDiscussion).
    (new Extend\ModelVisibility(Discussion::class))
        ->scopeAll(function ($actor, $query, $ability = 'view') {
            resolve(ScopeDatingDiscussionVisibility::class)($actor, $query, $ability);
        }),

    (new Extend\ModelVisibility(Post::class))
        ->scopeAll(function ($actor, $query, $ability = 'view') {
            resolve(ScopeDatingPostVisibility::class)($actor, $query, $ability);
        }),
];
