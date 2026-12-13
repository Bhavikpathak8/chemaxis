import { useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { CheckCircle2, Clock, ShieldAlert } from 'lucide-react';
import { useAuth } from '../../lib/auth.jsx';
import { useFetch } from '../../lib/useFetch.js';
import { date, inr, statusLabel } from '../../lib/format.js';
import { Async, Button, Empty, FigureStrip, PageHeader, Panel, StatusMark } from '../../ui/bits.jsx';
import { ChartFrame, Columns, SERIES } from '../../ui/charts.jsx';
import ResubmitVerificationModal from '../seller/ResubmitVerificationModal.jsx';

export default function Dashboard() {
  const { profile, reloadProfile } = useAuth();
  const navigate = useNavigate();
  const ov = useFetch('/analytics/buyer/overview');
  const orders = useFetch('/purchase-orders/mine');
  const rfqs = useFetch('/quotation-requests/mine');
  const invoices = useFetch('/invoices/mine');
  const [resubmitOpen, setResubmitOpen] = useState(false);

  const toAccept = (rfqs.data ?? []).filter((r) => r.status === 'QUOTED');
  const unpaid = (invoices.data ?? []).filter((i) => Number(i.outstanding) > 0.005);

  const status = profile?.verification_status || 'PENDING';
  const isApproved = status === 'APPROVED';
  const isRejected = status === 'REJECTED';
  const isPending = status === 'PENDING' || status === 'UNDER_REVIEW';

  return (
    <>
      <PageHeader
        title={profile?.company_name ?? 'Dashboard'}
        subtitle="Your quotations, orders and invoices at a glance."
        actions={
          <div className="flex items-center gap-2">
            {isApproved ? (
              <span className="inline-flex items-center gap-1.5 rounded-full bg-[#e4f2ec] px-3 py-1 text-xs font-bold text-[#0b7a55] border border-[#0b7a55]/20">
                <CheckCircle2 size={14} />
                <span>Verified Buyer</span>
              </span>
            ) : isRejected ? (
              <button
                type="button"
                onClick={() => setResubmitOpen(true)}
                className="inline-flex items-center gap-1.5 rounded-full bg-red-50 px-3 py-1 text-xs font-bold text-red-700 border border-red-200 hover:bg-red-100 transition-colors"
              >
                <ShieldAlert size={14} />
                <span>Verification Rejected (Resubmit)</span>
              </button>
            ) : (
              <span className="inline-flex items-center gap-1.5 rounded-full bg-amber-50 px-3 py-1 text-xs font-bold text-amber-700 border border-amber-200">
                <Clock size={14} />
                <span>Verification Under Review</span>
              </span>
            )}
            <Button variant="primary" onClick={() => navigate('/buyer/chemicals')}>
              Browse chemicals
            </Button>
          </div>
        }
      />

      {isRejected && (
        <div className="mb-5 rounded-2xl border border-red-200 bg-red-50 p-4 text-xs text-red-800 shadow-xs flex items-start justify-between gap-4">
          <div className="space-y-1">
            <div className="font-bold text-sm text-red-900 flex items-center gap-1.5">
              <ShieldAlert size={18} />
              <span>Buyer Verification Action Required</span>
            </div>
            <p className="text-red-700">
              Your application was reviewed by the compliance desk: <strong>{profile.rejection_reason || 'Incomplete company details or compliance documents'}</strong>.
            </p>
          </div>
          <button
            type="button"
            onClick={() => setResubmitOpen(true)}
            className="shrink-0 h-9 px-4 rounded-xl bg-red-700 text-white font-bold hover:bg-red-800 transition-all shadow-xs"
          >
            Update & Resubmit
          </button>
        </div>
      )}

      {isPending && (
        <div className="mb-5 rounded-2xl border border-amber-200 bg-amber-50 p-4 text-xs text-amber-900 shadow-xs flex items-center justify-between gap-4">
          <div className="flex items-center gap-2">
            <Clock size={18} className="text-amber-700 shrink-0" />
            <div>
              <span className="font-bold block text-[13px]">Corporate Verification in Progress</span>
              <span className="text-amber-700 text-[11.5px]">
                Your company profile and compliance certificates are being reviewed. You can request quotations once approved.
              </span>
            </div>
          </div>
          <button
            type="button"
            onClick={() => navigate('/buyer/profile')}
            className="shrink-0 text-xs font-bold text-amber-800 underline hover:text-amber-900"
          >
            Review Documents
          </button>
        </div>
      )}

      <Async state={ov}>
        {(d) => (
          <>
            <FigureStrip items={[
              { label: 'Quotations in progress', value: d.openRfqs },
              { label: 'Quotes ready to accept', value: d.quotationsToAccept, tone: d.quotationsToAccept ? 'wait' : undefined },
              { label: 'Active orders', value: d.activeOrders, hint: `${d.shipmentsInTransit} on the road` },
              { label: 'Outstanding', value: inr(d.outstanding), hint: `of ${inr(d.totalBilled)} billed`, tone: d.outstanding > 0 ? 'wait' : undefined },
            ]} />

            <div className="grid gap-5 xl:grid-cols-[minmax(0,1.4fr)_minmax(0,1fr)]">
              <ChartFrame title="Monthly spend" subtitle="Order value before GST, last 6 months" table={{ columns: [{ label: 'Month', value: (r) => r.label }, { label: 'Spend', value: (r) => inr(r.spend) }], rows: d.monthlySpend }}>
                <Columns data={d.monthlySpend} series={[{ key: 'spend', label: 'Spend', color: SERIES.blue }]} />
              </ChartFrame>

              <Panel title="Needs your attention">
                {toAccept.length === 0 && unpaid.length === 0 ? <p className="py-6 text-center text-[13.5px] text-ink-3">Nothing is waiting on you.</p> : (
                  <ul className="divide-y divide-line">
                    {toAccept.map((r) => (
                      <li key={r.id} className="flex items-center justify-between gap-3 py-2.5"><span className="text-[14px]">Quotation ready for <strong className="font-medium">{r.chemical_name}</strong></span><Link to="/buyer/rfqs" className="text-[13px] font-medium text-brand hover:underline">Review</Link></li>
                    ))}
                    {unpaid.map((i) => (
                      <li key={i.id} className="flex items-center justify-between gap-3 py-2.5"><span className="text-[14px]">Invoice <span className="fig">{i.invoice_number}</span> · <span className="fig">{inr(i.outstanding)}</span> due {date(i.due_date)}</span><Link to="/buyer/invoices" className="text-[13px] font-medium text-brand hover:underline">View</Link></li>
                    ))}
                  </ul>
                )}
              </Panel>
            </div>

            <Panel title="Recent orders" className="mt-5" flush actions={<Link to="/buyer/orders" className="text-[13px] font-medium text-brand hover:underline">All orders</Link>}>
              {(orders.data ?? []).length === 0 ? <Empty title="No orders yet" hint="Request a quotation to get started." /> : (
                <div className="overflow-x-auto"><table className="tbl">
                  <thead><tr><th>Order</th><th>Placed</th><th>Chemicals</th><th className="text-right">Amount</th><th>Status</th></tr></thead>
                  <tbody>{orders.data.slice(0, 5).map((o) => (
                    <tr key={o.id}><td className="fig font-medium">{o.po_number}</td><td>{date(o.created_at)}</td><td>{o.items.map((i) => i.chemical_name).join(', ')}</td><td className="fig text-right">{inr(o.total_amount)}</td><td><StatusMark status={o.status} label={statusLabel(o.status)} /></td></tr>
                  ))}</tbody>
                </table></div>
              )}
            </Panel>
          </>
        )}
      </Async>

      <ResubmitVerificationModal
        isOpen={resubmitOpen}
        onClose={() => setResubmitOpen(false)}
        kind="buyer"
        profile={profile}
        onResubmitted={() => {
          if (reloadProfile) reloadProfile();
        }}
      />
    </>
  );
}
