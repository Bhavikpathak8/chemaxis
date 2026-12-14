import { useEffect, useState } from 'react';
import { createPortal } from 'react-dom';
import {
  AlertTriangle,
  Building2,
  CheckCircle2,
  CreditCard,
  Landmark,
  Loader2,
  Lock,
  QrCode,
  ShieldCheck,
  Smartphone,
  X,
} from 'lucide-react';
import { api } from '../../lib/api.js';
import { inr } from '../../lib/format.js';
import { Button } from '../../ui/bits.jsx';

const METHODS = [
  { id: 'UPI', label: 'UPI / QR', sub: 'GPay, PhonePe, Paytm, BHIM', icon: Smartphone },
  { id: 'CARD', label: 'Card', sub: 'Visa, Mastercard, RuPay Corporate', icon: CreditCard },
  { id: 'NETBANKING', label: 'NetBanking', sub: 'Corporate & Retail Banks', icon: Landmark },
];

const BANKS = [
  'HDFC Corporate Bank',
  'ICICI Corporate Internet Banking',
  'SBI YONO Business',
  'Axis Bank Corporate',
  'Kotak Mahindra Bank',
  'IndusInd Bank',
];

function round2(n) {
  return Math.max(0, Math.round(Number(n || 0) * 100) / 100);
}

function formatCardNumber(raw) {
  const digits = String(raw || '').replace(/\D/g, '').slice(0, 16);
  return digits.replace(/(.{4})/g, '$1 ').trim();
}

function formatExpiry(raw) {
  const digits = String(raw || '').replace(/\D/g, '').slice(0, 4);
  if (digits.length <= 2) return digits;
  return `${digits.slice(0, 2)}/${digits.slice(2)}`;
}

// Simulated Razorpay-compatible checkout modal for university demonstration & E2E verification.
export function RazorpayCheckoutModal({ open, invoice, buyerName, onClose, onSuccess }) {
  const outstanding = round2(invoice?.outstanding ?? invoice?.total_amount ?? 0);

  const [step, setStep] = useState('form'); // 'form' | 'processing' | 'failed' | 'success'
  const [method, setMethod] = useState('UPI');
  const [amountInput, setAmountInput] = useState('');
  const [upiId, setUpiId] = useState('surat.ind@okicici');
  const [cardNum, setCardNum] = useState('4111 1111 1111 1111');
  const [cardExpiry, setCardExpiry] = useState('12/29');
  const [cardCvv, setCardCvv] = useState('123');
  const [cardName, setCardName] = useState('Surat Industries Pvt Ltd');
  const [bankName, setBankName] = useState(BANKS[0]);
  const [error, setError] = useState('');
  const [failReason, setFailReason] = useState('');
  const [receipt, setReceipt] = useState(null);

  useEffect(() => {
    if (!open || !invoice?.id) return;
    setStep('form');
    setMethod('UPI');
    setAmountInput(String(round2(invoice.outstanding ?? invoice.total_amount ?? 0)));
    setUpiId('surat.ind@okicici');
    setCardNum('4111 1111 1111 1111');
    setCardExpiry('12/29');
    setCardCvv('123');
    setCardName(buyerName || 'Authorized Signatory');
    setBankName(BANKS[0]);
    setError('');
    setFailReason('');
    setReceipt(null);
    // Reset only when modal opens or switches to a different invoice ID so
    // background list/order refreshes after onSuccess never wipe the receipt view.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, invoice?.id]);

  useEffect(() => {
    if (!open) return undefined;
    const onKey = (e) => {
      if (e.key === 'Escape' && step !== 'processing') onClose();
    };
    document.addEventListener('keydown', onKey);
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => {
      document.removeEventListener('keydown', onKey);
      document.body.style.overflow = prevOverflow;
    };
  }, [open, step, onClose]);

  if (!open || !invoice) return null;

  const parsedAmount = round2(Number(amountInput));

  function validateInputs() {
    if (!Number.isFinite(parsedAmount) || parsedAmount <= 0) {
      return 'Enter a valid payment amount greater than ₹0.00.';
    }
    if (parsedAmount > outstanding + 0.01) {
      return `Payment amount cannot exceed remaining balance (${inr(outstanding)}).`;
    }
    if (method === 'UPI') {
      if (!/^[a-zA-Z0-9._-]{2,}@[a-zA-Z0-9.-]{2,}$/.test(upiId.trim())) {
        return 'Enter a valid UPI ID (for example, name@okicici or success@razorpay).';
      }
    } else if (method === 'CARD') {
      const digits = cardNum.replace(/\s+/g, '');
      if (!/^\d{13,19}$/.test(digits)) {
        return 'Enter a valid 13 to 19 digit card number.';
      }
      const expMatch = cardExpiry.trim().match(/^(\d{2})\/(\d{2})$/);
      if (!expMatch || Number(expMatch[1]) < 1 || Number(expMatch[1]) > 12) {
        return 'Enter a valid card expiry date in MM/YY format.';
      }
      if (!/^\d{3,4}$/.test(cardCvv.trim())) {
        return 'Enter a valid 3 or 4 digit CVV.';
      }
      if (cardName.trim().length < 2) {
        return 'Enter the cardholder name.';
      }
    }
    return '';
  }

  function paymentSummaryLabel() {
    if (method === 'UPI') return upiId.trim();
    if (method === 'CARD') {
      const digits = cardNum.replace(/\s+/g, '');
      return `Card ending ${digits.slice(-4)}`;
    }
    return bankName;
  }

  async function submitCheckout({ simulateFailure = false } = {}) {
    const validationErr = validateInputs();
    if (validationErr) {
      setError(validationErr);
      return;
    }
    setError('');
    setStep('processing');

    await new Promise((resolve) => setTimeout(resolve, 650));

    if (simulateFailure) {
      setFailReason(
        `Simulated gateway failure (PAYMENT_DECLINED) for ${inr(parsedAmount)} via ${method}. No amount was debited or recorded.`,
      );
      setStep('failed');
      return;
    }

    try {
      const data = await api.post('/payments/mine/checkout', {
        invoiceId: invoice.id,
        amount: parsedAmount,
        gatewayMethod: method,
        paymentDetails: paymentSummaryLabel(),
      });
      setReceipt(data);
      setStep('success');
      onSuccess?.(data);
    } catch (err) {
      setFailReason(err.message || 'Payment authorization failed at the test gateway.');
      setStep('failed');
    }
  }

  return createPortal(
    <div className="fixed inset-0 z-[80] flex items-center justify-center p-4" role="dialog" aria-modal="true" aria-label="Razorpay Test Checkout">
      <div
        className="anim-scrim absolute inset-0 bg-[#0f172a]/70 backdrop-blur-sm"
        onClick={() => step !== 'processing' && onClose()}
        aria-hidden
      />

      <div className="anim-rise relative z-10 w-full max-w-[460px] overflow-hidden rounded-xl border border-[#1e3a5f]/25 bg-white shadow-2xl">
        {/* Razorpay-style merchant header */}
        <header className="bg-[#0c2444] px-5 py-4 text-white">
          <div className="flex items-start justify-between gap-3">
            <div className="flex items-center gap-3">
              <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg bg-[#2b83ea] font-bold text-white shadow-inner">
                <Building2 size={20} />
              </div>
              <div>
                <div className="flex items-center gap-2">
                  <span className="text-[15px] font-bold tracking-tight">ChemAxis Trade Desk</span>
                  <span className="rounded bg-amber-400/20 px-1.5 py-0.5 text-[10px] font-bold uppercase tracking-wider text-amber-300 border border-amber-400/30">
                    Test Mode
                  </span>
                </div>
                <p className="mt-0.5 text-[12px] text-slate-300">
                  Razorpay Simulated Checkout · Invoice <span className="font-mono text-white">{invoice.invoice_number}</span>
                </p>
              </div>
            </div>
            <button
              type="button"
              disabled={step === 'processing'}
              onClick={onClose}
              aria-label="Close payment gateway"
              className="rounded-lg p-1.5 text-slate-300 hover:bg-white/10 hover:text-white disabled:opacity-40"
            >
              <X size={18} />
            </button>
          </div>

          <div className="mt-4 flex items-center justify-between rounded-lg bg-white/10 px-3.5 py-2.5">
            <div>
              <p className="text-[11px] uppercase tracking-wider text-slate-300">Balance Due ({invoice.po_number || 'Order'})</p>
              <p className="fig text-[19px] font-bold text-white">{inr(receipt ? receipt.outstanding : outstanding)}</p>
            </div>
            <div className="text-right text-[11px] text-emerald-300 flex items-center gap-1">
              <ShieldCheck size={14} />
              <span>256-bit Demo SSL</span>
            </div>
          </div>
        </header>

        {/* Body */}
        <div className="max-h-[75vh] overflow-y-auto p-5">
          {step === 'form' ? (
            <div className="space-y-4">
              {error ? (
                <div role="alert" className="flex items-start gap-2 rounded-lg border border-red-200 bg-red-50 px-3 py-2.5 text-[13px] text-red-700">
                  <AlertTriangle size={16} className="mt-0.5 shrink-0" />
                  <span>{error}</span>
                </div>
              ) : null}

              {/* Payable amount control */}
              <div>
                <div className="flex items-center justify-between">
                  <label htmlFor="rzp-amount" className="text-[12.5px] font-semibold text-ink">
                    Payment Amount (INR)
                  </label>
                  <div className="flex gap-1.5">
                    <button
                      type="button"
                      onClick={() => { setAmountInput(String(outstanding)); setError(''); }}
                      className="rounded border border-line px-2 py-0.5 text-[11px] font-medium text-brand hover:bg-brand-soft"
                    >
                      Full ({inr(outstanding)})
                    </button>
                    {outstanding >= 2 ? (
                      <button
                        type="button"
                        onClick={() => { setAmountInput(String(round2(outstanding / 2))); setError(''); }}
                        className="rounded border border-line px-2 py-0.5 text-[11px] font-medium text-ink-2 hover:bg-surface-2"
                      >
                        50% Partial
                      </button>
                    ) : null}
                  </div>
                </div>
                <div className="relative mt-1.5">
                  <span className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-[14px] font-semibold text-ink-2">₹</span>
                  <input
                    id="rzp-amount"
                    type="number"
                    min="0.01"
                    max={outstanding}
                    step="0.01"
                    value={amountInput}
                    onChange={(e) => { setAmountInput(e.target.value); setError(''); }}
                    className="fig w-full rounded-lg border border-line-strong bg-white py-2 pl-7 pr-3 text-[15px] font-semibold text-ink focus:border-[#2b83ea] focus:outline-none"
                  />
                </div>
              </div>

              {/* Payment method tabs */}
              <div>
                <p className="mb-2 text-[12.5px] font-semibold text-ink">Select Payment Method</p>
                <div className="grid grid-cols-3 gap-2">
                  {METHODS.map((m) => {
                    const Icon = m.icon;
                    const active = method === m.id;
                    return (
                      <button
                        key={m.id}
                        type="button"
                        onClick={() => { setMethod(m.id); setError(''); }}
                        className={`flex flex-col items-start rounded-lg border p-2.5 text-left transition-all ${
                          active
                            ? 'border-[#2b83ea] bg-[#2b83ea]/8 ring-1 ring-[#2b83ea]'
                            : 'border-line bg-surface-2/40 hover:border-line-strong'
                        }`}
                      >
                        <Icon size={16} className={active ? 'text-[#2b83ea]' : 'text-ink-2'} />
                        <span className="mt-1.5 text-[12.5px] font-semibold text-ink">{m.label}</span>
                        <span className="mt-0.5 line-clamp-1 text-[10.5px] text-ink-3">{m.sub}</span>
                      </button>
                    );
                  })}
                </div>
              </div>

              {/* Method-specific test inputs */}
              {method === 'UPI' ? (
                <div className="rounded-lg border border-line bg-surface-2/40 p-3.5 space-y-3">
                  <div className="flex items-center gap-3">
                    <div className="flex h-16 w-16 shrink-0 flex-col items-center justify-center rounded-lg border border-dashed border-[#2b83ea]/50 bg-white text-[#0c2444]">
                      <QrCode size={32} />
                      <span className="text-[9px] font-semibold text-[#2b83ea]">DEMO QR</span>
                    </div>
                    <div className="min-w-0 flex-1">
                      <label htmlFor="rzp-upi" className="block text-[12px] font-semibold text-ink">
                        UPI ID / VPA
                      </label>
                      <input
                        id="rzp-upi"
                        type="text"
                        value={upiId}
                        onChange={(e) => { setUpiId(e.target.value); setError(''); }}
                        placeholder="company@okicici or success@razorpay"
                        className="mt-1 w-full rounded-md border border-line-strong bg-white px-2.5 py-1.5 text-[13px] text-ink focus:border-[#2b83ea] focus:outline-none"
                      />
                      <div className="mt-1.5 flex flex-wrap gap-1.5">
                        {['success@razorpay', 'surat.ind@okicici', 'buyer@oksbi'].map((preset) => (
                          <button
                            key={preset}
                            type="button"
                            onClick={() => { setUpiId(preset); setError(''); }}
                            className="rounded bg-white px-2 py-0.5 text-[10.5px] text-ink-2 border border-line hover:border-[#2b83ea] hover:text-[#2b83ea]"
                          >
                            {preset}
                          </button>
                        ))}
                      </div>
                    </div>
                  </div>
                </div>
              ) : null}

              {method === 'CARD' ? (
                <div className="rounded-lg border border-line bg-surface-2/40 p-3.5 space-y-2.5">
                  <div className="flex items-center justify-between">
                    <span className="text-[12px] font-semibold text-ink">Test Card Details</span>
                    <button
                      type="button"
                      onClick={() => {
                        setCardNum('4111 1111 1111 1111');
                        setCardExpiry('12/29');
                        setCardCvv('123');
                        setError('');
                      }}
                      className="text-[11px] font-semibold text-[#2b83ea] hover:underline"
                    >
                      Fill Visa Test Card
                    </button>
                  </div>
                  <div>
                    <label htmlFor="rzp-card-num" className="block text-[11.5px] text-ink-2">Card Number</label>
                    <input
                      id="rzp-card-num"
                      type="text"
                      inputMode="numeric"
                      value={cardNum}
                      onChange={(e) => { setCardNum(formatCardNumber(e.target.value)); setError(''); }}
                      placeholder="4111 1111 1111 1111"
                      className="fig mt-0.5 w-full rounded-md border border-line-strong bg-white px-2.5 py-1.5 text-[13px] focus:border-[#2b83ea] focus:outline-none"
                    />
                  </div>
                  <div className="grid grid-cols-2 gap-2.5">
                    <div>
                      <label htmlFor="rzp-card-exp" className="block text-[11.5px] text-ink-2">Expiry (MM/YY)</label>
                      <input
                        id="rzp-card-exp"
                        type="text"
                        inputMode="numeric"
                        value={cardExpiry}
                        onChange={(e) => { setCardExpiry(formatExpiry(e.target.value)); setError(''); }}
                        placeholder="12/29"
                        className="fig mt-0.5 w-full rounded-md border border-line-strong bg-white px-2.5 py-1.5 text-[13px] focus:border-[#2b83ea] focus:outline-none"
                      />
                    </div>
                    <div>
                      <label htmlFor="rzp-card-cvv" className="block text-[11.5px] text-ink-2">CVV</label>
                      <input
                        id="rzp-card-cvv"
                        type="password"
                        inputMode="numeric"
                        maxLength={4}
                        value={cardCvv}
                        onChange={(e) => { setCardCvv(e.target.value.replace(/\D/g, '').slice(0, 4)); setError(''); }}
                        placeholder="123"
                        className="fig mt-0.5 w-full rounded-md border border-line-strong bg-white px-2.5 py-1.5 text-[13px] focus:border-[#2b83ea] focus:outline-none"
                      />
                    </div>
                  </div>
                  <div>
                    <label htmlFor="rzp-card-name" className="block text-[11.5px] text-ink-2">Cardholder Name</label>
                    <input
                      id="rzp-card-name"
                      type="text"
                      value={cardName}
                      onChange={(e) => { setCardName(e.target.value); setError(''); }}
                      className="mt-0.5 w-full rounded-md border border-line-strong bg-white px-2.5 py-1.5 text-[13px] focus:border-[#2b83ea] focus:outline-none"
                    />
                  </div>
                </div>
              ) : null}

              {method === 'NETBANKING' ? (
                <div className="rounded-lg border border-line bg-surface-2/40 p-3.5 space-y-2">
                  <label htmlFor="rzp-bank" className="block text-[12px] font-semibold text-ink">
                    Select Corporate / Retail Bank
                  </label>
                  <select
                    id="rzp-bank"
                    value={bankName}
                    onChange={(e) => setBankName(e.target.value)}
                    className="w-full rounded-md border border-line-strong bg-white px-2.5 py-2 text-[13px] text-ink focus:border-[#2b83ea] focus:outline-none"
                  >
                    {BANKS.map((b) => (
                      <option key={b} value={b}>{b}</option>
                    ))}
                  </select>
                </div>
              ) : null}

              <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-line">
                <button
                  type="button"
                  onClick={() => submitCheckout({ simulateFailure: true })}
                  className="text-[12px] font-medium text-danger hover:underline"
                >
                  Simulate Failed Payment
                </button>
                <div className="flex items-center gap-2">
                  <Button variant="ghost" onClick={onClose}>Cancel</Button>
                  <button
                    type="button"
                    onClick={() => submitCheckout({ simulateFailure: false })}
                    className="inline-flex items-center gap-2 rounded-lg bg-[#2b83ea] px-4 py-2 text-[13.5px] font-semibold text-white shadow-sm hover:bg-[#1e6fd1] transition-colors"
                  >
                    <Lock size={14} />
                    Pay {inr(parsedAmount || 0)}
                  </button>
                </div>
              </div>
            </div>
          ) : null}

          {step === 'processing' ? (
            <div className="py-10 text-center space-y-3">
              <Loader2 size={34} className="mx-auto animate-spin text-[#2b83ea]" />
              <p className="text-[15px] font-semibold text-ink">Authorizing Payment via Razorpay Test…</p>
              <p className="text-[12.5px] text-ink-3">
                Confirming {inr(parsedAmount)} via {method} ({paymentSummaryLabel()})
              </p>
            </div>
          ) : null}

          {step === 'failed' ? (
            <div className="py-4 space-y-4 text-center">
              <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-full bg-red-100 text-red-600">
                <AlertTriangle size={24} />
              </div>
              <div>
                <h3 className="text-[16px] font-bold text-ink">Payment Declined</h3>
                <p className="mt-1.5 text-[13px] text-ink-2">{failReason}</p>
              </div>
              <div className="flex justify-center gap-2 pt-2">
                <Button variant="ghost" onClick={onClose}>Close</Button>
                <button
                  type="button"
                  onClick={() => { setStep('form'); setFailReason(''); }}
                  className="rounded-lg bg-[#0c2444] px-4 py-2 text-[13.5px] font-semibold text-white hover:bg-[#163661]"
                >
                  Retry Payment
                </button>
              </div>
            </div>
          ) : null}

          {step === 'success' && receipt ? (
            <div className="py-2 space-y-4">
              <div className="text-center">
                <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-full bg-emerald-100 text-emerald-600">
                  <CheckCircle2 size={26} />
                </div>
                <h3 className="mt-2.5 text-[16px] font-bold text-ink">Payment Successful</h3>
                <p className="mt-0.5 text-[12.5px] text-ink-2">
                  Recorded immediately on your ChemAxis invoice & ledger
                </p>
              </div>

              <dl className="rounded-lg border border-line bg-surface-2/50 p-3.5 text-[13px] space-y-2">
                <div className="flex justify-between">
                  <dt className="text-ink-3">Amount Paid</dt>
                  <dd className="fig font-bold text-brand">{inr(receipt.payment?.amount)}</dd>
                </div>
                <div className="flex justify-between">
                  <dt className="text-ink-3">Razorpay Payment ID</dt>
                  <dd className="fig font-medium text-ink">{receipt.razorpayPaymentId}</dd>
                </div>
                <div className="flex justify-between">
                  <dt className="text-ink-3">Razorpay Order ID</dt>
                  <dd className="fig text-ink-2">{receipt.razorpayOrderId}</dd>
                </div>
                <div className="flex justify-between">
                  <dt className="text-ink-3">Invoice / PO</dt>
                  <dd className="fig text-ink">{receipt.invoiceNumber} · {receipt.poNumber}</dd>
                </div>
                <div className="flex justify-between">
                  <dt className="text-ink-3">Method</dt>
                  <dd className="text-ink">{receipt.gatewayMethod}</dd>
                </div>
                <div className="flex justify-between border-t border-line pt-2">
                  <dt className="text-ink-3">Remaining Balance</dt>
                  <dd className={`fig font-semibold ${receipt.fullyPaid ? 'text-brand' : 'text-amber'}`}>
                    {receipt.fullyPaid ? '₹0.00 (Paid in Full)' : inr(receipt.outstanding)}
                  </dd>
                </div>
              </dl>

              <div className="flex justify-end">
                <Button variant="primary" onClick={onClose}>Done</Button>
              </div>
            </div>
          ) : null}
        </div>

        {/* Footer trust note */}
        <footer className="flex items-center justify-between border-t border-line bg-surface-2/40 px-5 py-2.5 text-[11px] text-ink-3">
          <span>Powered by Razorpay Test Simulator</span>
          <span>ChemAxis Academic Demo</span>
        </footer>
      </div>
    </div>,
    document.body,
  );
}
