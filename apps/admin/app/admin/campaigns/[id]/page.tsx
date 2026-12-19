'use client';

import { useMyAdminPermissions } from '@/lib/admin-permissions';
import { campaignAccess } from '@/lib/campaign-access';
import { platformAccess } from '@/lib/platform-access';
import { payoutAccess } from '@/lib/payout-access';
import { AdminShell, formatAdminCurrency, formatAdminDate } from '@/components/admin-shell';
import { AdminStatusBadge } from '@/components/admin-status-badge';
import {
  activateAdminCampaign,
  extendAdminCampaign,
  resumeAdminCampaign,
  getAdminCampaignSnapshot,
  getAdminCampaigns,
  updateAdminCampaignPayoutPolicy,
  updateAdminCampaignStatus,
  rejectAdminCampaign,
} from '@/lib/dashboard';
import { CampaignStatus } from '@tamiym/types';
import {
  Button,
  Card,
  CardContent,
  CardHeader,
  CardTitle,
  Input,
  Label,
  Textarea,
} from '@tamiym/ui';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import Link from 'next/link';
import { useParams } from 'next/navigation';
import { useMemo, useState } from 'react';

const payoutPolicyOptions = [
  { value: 'keep', label: 'Use site default' },
  { value: 'MANUAL', label: 'Manual payout mode' },
  { value: 'AUTO_APPROVAL_REQUIRED', label: 'Auto with admin approval' },
  { value: 'AUTO_EXECUTE', label: 'Auto execute' },
];

const statusOptions = [
  CampaignStatus.PAUSED,
  CampaignStatus.DISABLED,
  CampaignStatus.ENDED,
  CampaignStatus.DRAFT,
];

/** The earliest day an end date can be set to: tomorrow, as a UTC date (YYYY-MM-DD). */
function tomorrowUtc(): string {
  return new Date(Date.now() + 86_400_000).toISOString().slice(0, 10);
}

export default function AdminCampaignDetailPage() {
  const params = useParams<{ id: string }>();
  const campaignId = params.id;
  const queryClient = useQueryClient();
  const permissions = useMyAdminPermissions();
  const access = payoutAccess(permissions.held, !permissions.isLoading && !permissions.isError);
  const permissionsReady = !permissions.isLoading && !permissions.isError;
  const { canReview } = campaignAccess(permissions.held, permissionsReady);
  // TTW-326: the snapshot (balance, paid orders, last payout) needs `analytics.view`.
  const { canViewAnalytics } = platformAccess(permissions.held, permissionsReady);
  const [rejectionReason, setRejectionReason] = useState('');
  const [rejectionNotes, setRejectionNotes] = useState('');
  const [selectedStatus, setSelectedStatus] = useState(CampaignStatus.PAUSED);
  const [selectedPayoutPolicy, setSelectedPayoutPolicy] = useState('keep');
  const [extendDate, setExtendDate] = useState('');
  const [message, setMessage] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const campaignsQuery = useQuery({
    queryKey: ['admin-campaigns', 'detail-source'],
    queryFn: getAdminCampaigns,
  });
  const campaign = useMemo(
    () => campaignsQuery.data?.find((entry) => entry.id === campaignId),
    [campaignId, campaignsQuery.data]
  );
  const snapshotQuery = useQuery({
    queryKey: ['admin-campaign-snapshot', campaignId],
    queryFn: () => getAdminCampaignSnapshot(campaignId),
    enabled: !!campaign && canViewAnalytics,
  });

  async function refreshCampaignData() {
    await queryClient.invalidateQueries({ queryKey: ['admin-campaigns'] });
    await queryClient.invalidateQueries({ queryKey: ['admin-campaign-snapshot', campaignId] });
  }

  const activateMutation = useMutation({
    mutationFn: () => activateAdminCampaign(campaignId),
    onSuccess: async () => {
      setMessage('Campaign activated successfully.');
      setError(null);
      await refreshCampaignData();
    },
    onError: (mutationError: Error) => {
      setError(mutationError.message || 'Campaign activation failed.');
      setMessage(null);
    },
  });

  const resumeMutation = useMutation({
    mutationFn: () => resumeAdminCampaign(campaignId),
    onSuccess: async () => {
      setMessage('Campaign resumed.');
      setError(null);
      await refreshCampaignData();
    },
    onError: (mutationError: Error) => {
      setError(mutationError.message || 'Campaign could not be resumed.');
      setMessage(null);
    },
  });

  const extendMutation = useMutation({
    // The date picker gives a day; the campaign runs to the end of that day (UTC).
    mutationFn: () => extendAdminCampaign(campaignId, `${extendDate}T23:59:59.000Z`),
    onSuccess: async () => {
      setMessage('Campaign extended.');
      setError(null);
      setExtendDate('');
      await refreshCampaignData();
    },
    onError: (mutationError: Error) => {
      setError(mutationError.message || 'Campaign could not be extended.');
      setMessage(null);
    },
  });

  const rejectMutation = useMutation({
    mutationFn: () => rejectAdminCampaign(campaignId, rejectionReason, rejectionNotes || undefined),
    onSuccess: async () => {
      setMessage('Campaign rejected and returned to draft.');
      setError(null);
      setRejectionReason('');
      setRejectionNotes('');
      await refreshCampaignData();
    },
    onError: (mutationError: Error) => {
      setError(mutationError.message || 'Campaign rejection failed.');
      setMessage(null);
    },
  });

  const statusMutation = useMutation({
    mutationFn: () => updateAdminCampaignStatus(campaignId, selectedStatus),
    onSuccess: async () => {
      setMessage('Campaign status updated.');
      setError(null);
      await refreshCampaignData();
    },
    onError: (mutationError: Error) => {
      setError(mutationError.message || 'Campaign status update failed.');
      setMessage(null);
    },
  });

  const payoutPolicyMutation = useMutation({
    mutationFn: () =>
      updateAdminCampaignPayoutPolicy(
        campaignId,
        selectedPayoutPolicy === 'keep' ? null : selectedPayoutPolicy
      ),
    onSuccess: async () => {
      setMessage('Payout policy updated.');
      setError(null);
      await refreshCampaignData();
    },
    onError: (mutationError: Error) => {
      setError(mutationError.message || 'Payout policy update failed.');
      setMessage(null);
    },
  });

  return (
    <AdminShell
      activeNav="campaigns"
      title="Campaign detail"
      description="Campaign review, intervention, and payout-policy controls are grouped here so status changes happen with fundraising context."
    >
      {campaignsQuery.isLoading ? (
        <p className="text-sm text-black/55">Loading campaign detail...</p>
      ) : !campaign ? (
        <Card className="rounded-[1.75rem] border-black/8 shadow-none">
          <CardContent className="space-y-4 p-8">
            <h2 className="text-xl font-semibold text-tamiym-blue">Campaign unavailable</h2>
            <p className="text-sm text-black/65">
              This campaign could not be found in the admin queue response.
            </p>
            <Link
              href="/admin/campaigns"
              className="inline-flex h-11 items-center justify-center rounded-xl bg-accent px-5 text-sm font-medium text-accent-foreground"
            >
              Back to campaigns
            </Link>
          </CardContent>
        </Card>
      ) : (
        <div className="grid gap-6 xl:grid-cols-[minmax(0,1fr)_360px]">
          <div className="space-y-6">
            <Card className="rounded-[1.75rem] border-black/8 shadow-none">
              <CardHeader>
                <CardTitle>Campaign summary</CardTitle>
              </CardHeader>
              <CardContent className="grid gap-4 md:grid-cols-2">
                <div className="rounded-2xl bg-[#f7f9fc] p-4">
                  <p className="text-xs font-semibold uppercase tracking-[0.18em] text-black/45">
                    Campaign
                  </p>
                  <p className="mt-2 text-lg font-semibold text-tamiym-blue">{campaign.title}</p>
                  <p className="mt-1 text-sm text-black/55">{campaign.slug}</p>
                  <div className="mt-3 flex flex-wrap gap-2">
                    <AdminStatusBadge value={campaign.status} />
                    {campaign.moderationStatus ? (
                      <AdminStatusBadge value={campaign.moderationStatus} />
                    ) : null}
                  </div>
                </div>
                <div className="rounded-2xl bg-[#f7f9fc] p-4">
                  <p className="text-xs font-semibold uppercase tracking-[0.18em] text-black/45">
                    Organizer
                  </p>
                  <p className="mt-2 text-sm font-semibold text-black">
                    {[campaign.organizer?.firstName, campaign.organizer?.lastName]
                      .filter(Boolean)
                      .join(' ') || 'Unknown organizer'}
                  </p>
                  <p className="mt-1 text-sm text-black/65">
                    {campaign.organizer?.email ?? 'No email'}
                  </p>
                  <p className="mt-3 text-xs text-black/55">
                    Last updated context comes from the list endpoint and fundraising analytics
                    snapshot.
                  </p>
                </div>
                <div className="rounded-2xl bg-[#f7f9fc] p-4">
                  <p className="text-xs font-semibold uppercase tracking-[0.18em] text-black/45">
                    Raised
                  </p>
                  <p className="mt-2 text-2xl font-semibold text-tamiym-blue">
                    {formatAdminCurrency(Number(campaign.currentAmount ?? 0), campaign.currency)}
                  </p>
                  <p className="mt-1 text-sm text-black/55">
                    Goal:{' '}
                    {campaign.goalAmount != null
                      ? formatAdminCurrency(Number(campaign.goalAmount), campaign.currency)
                      : 'Not set'}
                  </p>
                </div>
                <div className="rounded-2xl bg-[#f7f9fc] p-4">
                  <p className="text-xs font-semibold uppercase tracking-[0.18em] text-black/45">
                    Payout policy
                  </p>
                  <p className="mt-2 text-sm font-semibold text-black">
                    {campaign.payoutModeOverride || 'Using site default'}
                  </p>
                  {snapshotQuery.data?.lastPayoutAt ? (
                    <p className="mt-2 text-xs text-black/55">
                      Last payout: {formatAdminDate(snapshotQuery.data.lastPayoutAt)}
                    </p>
                  ) : null}
                </div>
              </CardContent>
            </Card>

            <Card className="rounded-[1.75rem] border-black/8 shadow-none">
              <CardHeader>
                <CardTitle>Fundraising snapshot</CardTitle>
              </CardHeader>
              <CardContent className="grid gap-4 md:grid-cols-3">
                {canViewAnalytics ? (
                  <>
                    <div className="rounded-2xl bg-[#f7f9fc] p-4">
                      <p className="text-xs font-semibold uppercase tracking-[0.18em] text-black/45">
                        Eligible balance
                      </p>
                      <p className="mt-2 text-xl font-semibold text-tamiym-blue">
                        {formatAdminCurrency(
                          Number(snapshotQuery.data?.eligibleBalance ?? 0),
                          campaign.currency
                        )}
                      </p>
                    </div>
                    <div className="rounded-2xl bg-[#f7f9fc] p-4">
                      <p className="text-xs font-semibold uppercase tracking-[0.18em] text-black/45">
                        Paid orders
                      </p>
                      <p className="mt-2 text-xl font-semibold text-tamiym-blue">
                        {snapshotQuery.data?.paidOrdersCount ?? 0}
                      </p>
                    </div>
                  </>
                ) : null}
                <div className="rounded-2xl bg-[#f7f9fc] p-4">
                  <p className="text-xs font-semibold uppercase tracking-[0.18em] text-black/45">
                    Products in campaign
                  </p>
                  <p className="mt-2 text-xl font-semibold text-tamiym-blue">
                    {campaign.products?.length ?? 0}
                  </p>
                </div>
              </CardContent>
            </Card>

            <Card className="rounded-[1.75rem] border-black/8 shadow-none">
              <CardHeader>
                <CardTitle>Products</CardTitle>
              </CardHeader>
              <CardContent className="space-y-3">
                {campaign.products?.length ? (
                  campaign.products.map((entry) => (
                    <div
                      key={entry.id}
                      className="rounded-2xl border border-black/8 bg-[#f7f9fc] px-4 py-3 text-sm font-medium text-black/75"
                    >
                      {entry.product.name}
                    </div>
                  ))
                ) : (
                  <p className="text-sm text-black/55">No campaign products were returned.</p>
                )}
              </CardContent>
            </Card>
          </div>

          <div className="space-y-6">
            <Card className="rounded-[1.75rem] border-black/8 shadow-none">
              <CardHeader>
                <CardTitle>Review actions</CardTitle>
              </CardHeader>
              <CardContent className="space-y-5">
                {permissionsReady && !canReview ? (
                  <p className="rounded-2xl bg-[#f7f9fc] px-4 py-3 text-sm text-black/60">
                    Your role can view this campaign but not decide on it. Ask an admin who can
                    review campaigns.
                  </p>
                ) : null}
                {canReview ? (
                  <>
                    <Button
                      className="w-full"
                      disabled={activateMutation.isPending}
                      onClick={() => {
                        setMessage(null);
                        setError(null);
                        activateMutation.mutate();
                      }}
                    >
                      {activateMutation.isPending ? 'Activating...' : 'Activate campaign'}
                    </Button>

                    {campaign?.status === CampaignStatus.PAUSED ? (
                      <Button
                        className="w-full"
                        disabled={resumeMutation.isPending}
                        onClick={() => {
                          setMessage(null);
                          setError(null);
                          resumeMutation.mutate();
                        }}
                      >
                        {resumeMutation.isPending ? 'Resuming...' : 'Resume campaign'}
                      </Button>
                    ) : null}

                    {campaign?.status === CampaignStatus.ACTIVE ||
                    campaign?.status === CampaignStatus.ENDED ? (
                      <div className="space-y-2">
                        <Label htmlFor="extendDate">New end date</Label>
                        <Input
                          id="extendDate"
                          type="date"
                          min={tomorrowUtc()}
                          aria-describedby="extendDateHelp"
                          value={extendDate}
                          onChange={(event) => setExtendDate(event.target.value)}
                        />
                        <p id="extendDateHelp" className="text-xs text-muted-foreground">
                          The campaign runs until the end of this day, UTC (one hour into the next
                          day in Lagos).
                        </p>
                        <Button
                          className="w-full"
                          disabled={extendMutation.isPending || !extendDate}
                          onClick={() => {
                            setMessage(null);
                            setError(null);
                            extendMutation.mutate();
                          }}
                        >
                          {extendMutation.isPending ? 'Extending...' : 'Extend campaign'}
                        </Button>
                      </div>
                    ) : null}

                    <div className="space-y-2">
                      <Label htmlFor="rejectionReason">Rejection reason</Label>
                      <Textarea
                        id="rejectionReason"
                        value={rejectionReason}
                        onChange={(event) => setRejectionReason(event.target.value)}
                        placeholder="Reason visible to the organizer"
                      />
                    </div>
                    <div className="space-y-2">
                      <Label htmlFor="rejectionNotes">Internal notes</Label>
                      <Textarea
                        id="rejectionNotes"
                        value={rejectionNotes}
                        onChange={(event) => setRejectionNotes(event.target.value)}
                        placeholder="Optional internal context"
                      />
                    </div>
                    <Button
                      variant="secondary"
                      className="w-full"
                      disabled={rejectMutation.isPending || !rejectionReason.trim()}
                      onClick={() => {
                        setMessage(null);
                        setError(null);
                        rejectMutation.mutate();
                      }}
                    >
                      {rejectMutation.isPending ? 'Rejecting...' : 'Reject campaign'}
                    </Button>

                    {message ? (
                      <p role="status" className="text-sm text-emerald-700">
                        {message}
                      </p>
                    ) : null}
                    {error ? (
                      <p role="alert" className="text-sm text-red-700">
                        {error}
                      </p>
                    ) : null}
                  </>
                ) : null}
              </CardContent>
            </Card>

            <Card className="rounded-[1.75rem] border-black/8 shadow-none">
              <CardHeader>
                <CardTitle>Status controls</CardTitle>
              </CardHeader>
              <CardContent className="space-y-4">
                {permissionsReady && !canReview ? (
                  <p className="rounded-2xl bg-[#f7f9fc] px-4 py-3 text-sm text-black/60">
                    Changing the status needs the right to review campaigns.
                  </p>
                ) : null}
                {canReview ? (
                  <>
                    <div className="space-y-2">
                      <Label htmlFor="campaignStatus">New status</Label>
                      <select
                        id="campaignStatus"
                        value={selectedStatus}
                        onChange={(event) =>
                          setSelectedStatus(event.target.value as CampaignStatus)
                        }
                        className="h-11 w-full rounded-xl border border-black/10 bg-white px-3 text-sm"
                      >
                        {statusOptions.map((status) => (
                          <option key={status} value={status}>
                            {status.replaceAll('_', ' ')}
                          </option>
                        ))}
                      </select>
                    </div>
                    <Button
                      className="w-full"
                      onClick={() => {
                        setMessage(null);
                        setError(null);
                        statusMutation.mutate();
                      }}
                      disabled={statusMutation.isPending}
                    >
                      {statusMutation.isPending ? 'Updating...' : 'Update campaign status'}
                    </Button>
                  </>
                ) : null}

                {access.canApprove ? (
                  <>
                    <div className="space-y-2">
                      <Label htmlFor="payoutPolicy">Payout policy override</Label>
                      <select
                        id="payoutPolicy"
                        value={selectedPayoutPolicy}
                        onChange={(event) => setSelectedPayoutPolicy(event.target.value)}
                        className="h-11 w-full rounded-xl border border-black/10 bg-white px-3 text-sm"
                      >
                        {payoutPolicyOptions.map((option) => (
                          <option key={option.value} value={option.value}>
                            {option.label}
                          </option>
                        ))}
                      </select>
                    </div>
                    <Button
                      variant="secondary"
                      className="w-full"
                      onClick={() => {
                        setMessage(null);
                        setError(null);
                        payoutPolicyMutation.mutate();
                      }}
                      disabled={payoutPolicyMutation.isPending}
                    >
                      {payoutPolicyMutation.isPending ? 'Saving...' : 'Update payout policy'}
                    </Button>
                  </>
                ) : null}

                {access.canView ? (
                  <Link
                    href="/admin/payouts/manual"
                    className="inline-flex h-11 w-full items-center justify-center rounded-xl bg-transparent px-5 text-sm font-medium text-foreground transition-colors hover:bg-primary-50"
                  >
                    Open manual payout workspace
                  </Link>
                ) : null}
              </CardContent>
            </Card>
          </div>
        </div>
      )}
    </AdminShell>
  );
}
