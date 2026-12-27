<?php

namespace Hooey\DatingCert\Notification;

use Flarum\Database\AbstractModel;
use Flarum\Notification\AlertableInterface;
use Flarum\Notification\Blueprint\BlueprintInterface;
use Flarum\User\User;

class DatingCertBlueprint implements BlueprintInterface, AlertableInterface
{
    public function __construct(
        public User $user,
        public string $status,
        public ?string $note = null,
        public ?User $fromUser = null,
        public string $applyType = 'single',
    ) {
    }

    public function getSubject(): ?AbstractModel
    {
        return $this->user;
    }

    public function getFromUser(): ?User
    {
        return $this->fromUser;
    }

    public function getData(): mixed
    {
        return [
            'status' => $this->status,
            'note' => $this->note,
            'applicant_name' => $this->user->display_name,
            'apply_type' => $this->applyType,
        ];
    }

    public static function getType(): string
    {
        return 'datingCert';
    }
    public static function getSubjectModel(): string
    {
        return User::class;
    }
}
