'use client';

import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { useMyAdminPermissions } from '@/lib/admin-permissions';
import { campaignAccess } from '@/lib/campaign-access';
import { fundraisingEnabled } from '@/lib/features';
import { ModerationQueueCount } from '@/components/moderation-queue-count';

const tabs = [
  { label: 'Campaigns', href: '/admin/moderation/campaigns', needsModeration: false },
  { label: 'Designs', href: '/admin/moderation/designs', needsModeration: true },
  { label: 'Media', href: '/admin/moderation/media', needsModeration: true },
  { label: 'Appeals', href: '/admin/moderation/appeals', needsModeration: true },
];

export function ModerationQueueNav() {
  const pathname = usePathname();
  const permissions = useMyAdminPermissions();
  // TTW-325: Designs and Media need `moderation.manage`; they stay hidden while the permissions load.
  const { canModerate } = campaignAccess(
    permissions.held,
    !permissions.isLoading && !permissions.isError
  );
  const visibleTabs = tabs
    .filter((tab) => fundraisingEnabled || tab.href !== '/admin/moderation/campaigns')
    .filter((tab) => !tab.needsModeration || canModerate);

  return (
    <div className="mb-6 flex w-fit gap-1 rounded-xl bg-gray-100 p-1">
      {visibleTabs.map((tab) => (
        <Link
          key={tab.href}
          href={tab.href}
          className={[
            'rounded-lg px-4 py-1.5 text-sm font-medium transition-colors',
            pathname?.startsWith(tab.href)
              ? 'bg-white text-foreground shadow-xs'
              : 'text-gray-600 hover:text-foreground',
          ].join(' ')}
        >
          {tab.label}
          <ModerationQueueCount href={tab.href} />
        </Link>
      ))}
    </div>
  );
}
