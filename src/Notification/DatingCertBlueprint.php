<?php

namespace Hooey\DatingCert\Notification;

use Flarum\Notification\Blueprint\BlueprintInterface;
use Flarum\User\User;

class DatingCertBlueprint implements BlueprintInterface
{
    public function __construct(
        public User $user,
        public string $status,
        public ?string $note = null,
        public ?User $fromUser = null,
    ) {
    }

    public function getSubject()
    {
        return $this->user;
    }

    public function getFromUser()
    {
        return $this->fromUser;
    }

    public function getData()
    {
        return [
            'status' => $this->status,
            'note' => $this->note,
        ];
    }

    public static function getType()
    {
        return 'datingCert';
    }
}
