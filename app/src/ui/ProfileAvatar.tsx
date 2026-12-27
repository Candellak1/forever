import { useState } from 'react'
import { useAttachment } from '../chat/useAttachment'
import type { Member } from '../data/chat'
import { Icon } from './Icons'

export function ProfileAvatar({ member, className }: { member: Pick<Member, 'name' | 'avatarMediaId'>; className?: string }) {
  const { src } = useAttachment({ mediaId: member.avatarMediaId ?? undefined })
  const [unavailable, setUnavailable] = useState<string>()
  return <span className={`profile-avatar-frame ${className ?? ''}`} aria-hidden>
    {src && src !== unavailable
      ? <img src={src} className="profile-avatar-photo" alt="" onError={() => setUnavailable(src)} />
      : [...member.name.trim()][0]?.toLocaleUpperCase('ru-RU') || <Icon name="user" />}
  </span>
}
