import { useCompanyProfile } from '@/shared/hooks/useCompanyProfile';
import { IconCreditCard, IconRefresh } from '@tabler/icons-react';

const statusLabels: Record<string, string> = {
  ACTIVE: 'Active',
  FREE_TRIAL: 'Free trial',
  SUSPENDED: 'Suspended',
  EXPIRED: 'Expired',
};

export const SubscriptionManager = () => {
  const { data: company, isLoading, isFetching, refetch } = useCompanyProfile();
  const status = company?.status;
  const trialEnd = company?.trialEndAt && new Date(company.trialEndAt);
  const statusClass = status === 'ACTIVE' ? 'bg-emerald-50 text-emerald-800'
    : status === 'FREE_TRIAL' ? 'bg-blue-50 text-blue-800' : 'bg-amber-50 text-amber-900';

  return (
    <section className="max-w-4xl rounded-xl border border-slate-200 bg-white text-slate-900 shadow-sm">
      <header className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-200 p-5">
        <h2 className="flex items-center gap-3 text-lg font-semibold">
          <IconCreditCard className="h-9 w-9 rounded-lg bg-blue-50 p-2 text-blue-700" />
          Billing &amp; Subscription
        </h2>
        <button type="button" onClick={() => void refetch()} disabled={isFetching}
          className="inline-flex items-center gap-2 rounded-md border border-slate-300 px-3 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50 disabled:opacity-60">
          <IconRefresh className={isFetching ? 'h-4 w-4 animate-spin' : 'h-4 w-4'} /> Refresh
        </button>
      </header>
      <div className="p-5" aria-live="polite">
        {isLoading ? <p>Loading subscription…</p> : !company ? (
          <p role="alert">Unable to load your subscription. Select Refresh to try again.</p>
        ) : (
          <dl className="grid gap-5 text-sm sm:grid-cols-2">
            <div>
              <dt className="mb-2 text-slate-600">Organization</dt>
              <dd className="break-words font-semibold">{company.companyName || 'Unavailable'}</dd>
            </div>
            <div>
              <dt className="mb-2 text-slate-600">Subscription status</dt>
              <dd><span className={'rounded-full px-3 py-1 font-semibold ' + statusClass}>{statusLabels[status] ?? 'Unavailable'}</span></dd>
            </div>
            {status === 'FREE_TRIAL' && trialEnd && Number.isFinite(trialEnd.getTime()) && (
              <div>
                <dt className="mb-2 text-slate-600">Trial ends</dt>
                <dd>{trialEnd.toLocaleDateString('en-IN', { dateStyle: 'medium' })}</dd>
              </div>
            )}
          </dl>
        )}
      </div>
      <p className="border-t border-slate-200 bg-slate-50 px-5 py-4 text-sm text-slate-600">
        Contact support for billing invoices, payment methods or plan changes.
      </p>
    </section>
  );
};
