import { useState, useMemo } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import {
  CheckCircle2,
  ShieldCheck,
  Lock,
  Building2,
  User,
  Mail,
  Smartphone,
  MapPin,
  ArrowRight,
  AlertCircle,
  RefreshCw,
  Check,
} from 'lucide-react';
import { api } from '../../lib/api.js';
import { useAuth } from '../../lib/auth.jsx';
import { normalizeIndianPhone, v } from '../../lib/form.js';
import AuthLayout from './AuthLayout.jsx';
import {
  PasswordStrengthMeter,
  OtpInput,
  OtpCountdownBar,
  DemoOtpBanner,
  formatOtpChannelHint,
} from '../../components/auth/SecurityWidgets.jsx';

const GST_STATE_MAP = {
  '24': 'Gujarat',
  '27': 'Maharashtra',
  '33': 'Tamil Nadu',
  '36': 'Telangana',
  '29': 'Karnataka',
  '07': 'Delhi',
  '08': 'Rajasthan',
  '19': 'West Bengal',
  '06': 'Haryana',
  '09': 'Uttar Pradesh',
};

const BUSINESS_TYPES = [
  'Pharmaceutical & API Synthesis',
  'Agrochemical & Fertilizer Formulation',
  'Specialty Chemicals & Intermediates',
  'Dyes, Inks & Pigment Manufacturing',
  'Paints, Polymers & Coatings',
  'Water & Effluent Neutralization',
  'Textile Processing & Auxiliary',
  'Institutional Chemical Trader / Distributor',
];

function validateBuyerField(field, val, all) {
  switch (field) {
    case 'fullName':
      return v.required('contact person full name')(val) || v.personName('Authorized buyer name')(val);
    case 'phone':
      return v.required('10-digit mobile number')(val) || v.phone()(val);
    case 'email':
      return v.required('official business email address')(val) || v.email()(val);
    case 'companyName':
      return v.required('company legal name')(val) || v.companyName()(val);
    case 'businessType':
      return v.required('business classification')(val) || v.businessType()(val);
    case 'gstNumber':
      return v.gstin()(val);
    case 'panNumber': {
      const panErr = v.pan()(val);
      if (panErr) return panErr;
      const gst = String(all.gstNumber || '').trim().toUpperCase();
      const pan = String(val || '').trim().toUpperCase();
      if (gst.length === 15 && pan.length === 10 && pan !== gst.slice(2, 12)) {
        return 'PAN must match characters 3–12 of your GSTIN';
      }
      return null;
    }
    case 'cinNumber':
      return v.cin()(val);
    case 'website':
      return v.url()(val);
    case 'address':
      return v.required('registered address')(val) || v.minLen(5, 'Registered address')(val);
    case 'city':
      return v.required('city')(val) || v.cityState('City')(val);
    case 'state':
      return v.required('state')(val) || v.cityState('State')(val);
    case 'pincode':
      return v.required('6-digit pincode')(val) || v.pincode()(val);
    case 'password':
      return v.required('password')(val) || v.strongPassword()(val);
    case 'confirmPassword':
      if (!val) return 'Re-enter your password';
      return val === all.password ? null : 'Passwords do not match';
    case 'agreeTerms':
      return val ? null : 'Please accept the Commercial Terms of Trade and Privacy Policy';
    default:
      return null;
  }
}

const BUYER_FIELDS = [
  'fullName', 'phone', 'email', 'companyName', 'businessType',
  'gstNumber', 'panNumber', 'cinNumber', 'website',
  'address', 'city', 'state', 'pincode', 'password', 'confirmPassword', 'agreeTerms',
];

function fieldCls(baseCls, err) {
  return `${baseCls} ${err ? 'border-red-400 bg-red-50/30 focus:border-red-500' : 'border-[#d0ded7] focus:border-[#0b7a55]'}`;
}

export default function Register() {
  const navigate = useNavigate();
  const { login } = useAuth();

  const [formData, setFormData] = useState({
    fullName: '',
    email: '',
    phone: '',
    companyName: '',
    businessType: 'Pharmaceutical & API Synthesis',
    gstNumber: '',
    panNumber: '',
    cinNumber: '',
    website: '',
    address: '',
    city: 'Ahmedabad',
    state: 'Gujarat',
    pincode: '380015',
    password: '',
    confirmPassword: '',
    agreeTerms: true,
  });

  const [fieldErrors, setFieldErrors] = useState({});
  const [step, setStep] = useState(1); // 1: Form details, 2: OTP Verification, 3: Success
  const [emailOtp, setEmailOtp] = useState('');
  const [demoEmailOtp, setDemoEmailOtp] = useState(null);
  const [otpChannels, setOtpChannels] = useState(null);
  const [otpSentEmail, setOtpSentEmail] = useState('');
  const [otpResetKey, setOtpResetKey] = useState(0);
  const [resendingOtp, setResendingOtp] = useState(false);

  const [loading, setLoading] = useState(false);
  const [error, setError] = useState(null);

  const detectedState = useMemo(() => {
    const rawGst = (formData.gstNumber || '').trim();
    if (rawGst.length >= 2) {
      return GST_STATE_MAP[rawGst.slice(0, 2)] || null;
    }
    return null;
  }, [formData.gstNumber]);

  const handleChange = (field, value) => {
    const updated = { ...formData, [field]: value };
    if (field === 'gstNumber') {
      const upper = value.toUpperCase();
      updated.gstNumber = upper;
      if (upper.length >= 2 && GST_STATE_MAP[upper.slice(0, 2)]) {
        updated.state = GST_STATE_MAP[upper.slice(0, 2)];
      }
      if (upper.length >= 12 && !formData.panNumber) {
        updated.panNumber = upper.slice(2, 12);
      }
    }
    setFormData(updated);
    if (error) setError(null);
    if (fieldErrors[field] || (field === 'password' && fieldErrors.confirmPassword) || (field === 'gstNumber' && fieldErrors.panNumber)) {
      setFieldErrors((fe) => ({
        ...fe,
        [field]: validateBuyerField(field, updated[field], updated),
        ...(field === 'password' && fe.confirmPassword
          ? { confirmPassword: validateBuyerField('confirmPassword', updated.confirmPassword, updated) }
          : {}),
        ...(field === 'gstNumber' && fe.panNumber
          ? { panNumber: validateBuyerField('panNumber', updated.panNumber, updated) }
          : {}),
      }));
    }
  };

  const handleBlur = (field) => {
    setFieldErrors((fe) => ({ ...fe, [field]: validateBuyerField(field, formData[field], formData) }));
  };

  const handleStep1Submit = async (e) => {
    if (e) e.preventDefault();
    setError(null);

    const nextErrs = {};
    for (const f of BUYER_FIELDS) {
      const msg = validateBuyerField(f, formData[f], formData);
      if (msg) nextErrs[f] = msg;
    }
    setFieldErrors(nextErrs);

    const firstKey = Object.keys(nextErrs)[0];
    if (firstKey) {
      setError(nextErrs[firstKey]);
      return;
    }

    const cleanEmail = formData.email.trim().toLowerCase();
    if (otpSentEmail === cleanEmail) {
      setStep(2);
      return;
    }

    setLoading(true);
    try {
      const cleanPhone = normalizeIndianPhone(formData.phone);
      const res = await api.sendOtp(cleanEmail, 'EMAIL_VERIFY', cleanPhone);
      setDemoEmailOtp(res?.debugOtp || null);
      setOtpChannels(res?.channels || null);
      setOtpSentEmail(cleanEmail);
      setEmailOtp('');
      setOtpResetKey((k) => k + 1);
      setStep(2);
    } catch (err) {
      setError(err.message || 'Failed to dispatch verification code. Please check your email.');
    } finally {
      setLoading(false);
    }
  };

  const handleResendOtp = async () => {
    setError(null);
    setResendingOtp(true);
    try {
      const cleanEmail = formData.email.trim().toLowerCase();
      const cleanPhone = normalizeIndianPhone(formData.phone);
      const res = await api.sendOtp(cleanEmail, 'EMAIL_VERIFY', cleanPhone);
      setDemoEmailOtp(res?.debugOtp || null);
      setOtpChannels(res?.channels || null);
      setOtpSentEmail(cleanEmail);
      setEmailOtp('');
      setOtpResetKey((k) => k + 1);
    } catch (err) {
      setError(err.message || 'Unable to resend verification code.');
    } finally {
      setResendingOtp(false);
    }
  };

  const handleVerifyAndRegister = async (e) => {
    if (e) e.preventDefault();
    if (emailOtp.length < 6) {
      setError('Please enter the 6-digit email verification code.');
      return;
    }

    setError(null);
    setLoading(true);

    try {
      await api.verifyOtp(formData.email.trim(), emailOtp.trim(), 'EMAIL_VERIFY', false);

      await api.registerBuyer({
        fullName: formData.fullName.trim(),
        contactPerson: formData.fullName.trim(),
        email: formData.email.trim(),
        phone: normalizeIndianPhone(formData.phone),
        companyName: formData.companyName.trim(),
        businessType: formData.businessType.trim(),
        gstNumber: formData.gstNumber.trim().toUpperCase() || undefined,
        panNumber: formData.panNumber.trim().toUpperCase() || undefined,
        cinNumber: formData.cinNumber.trim().toUpperCase() || undefined,
        website: formData.website.trim() || undefined,
        address: formData.address.trim(),
        city: formData.city.trim(),
        state: formData.state.trim(),
        pincode: formData.pincode.trim(),
        password: formData.password,
      });

      setStep(3);

      setTimeout(async () => {
        try {
          await login(formData.email.trim(), formData.password);
          navigate('/buyer');
        } catch {
          navigate('/login');
        }
      }, 2500);
    } catch (err) {
      setError(err.message || 'Registration failed. Please check your verification code.');
    } finally {
      setLoading(false);
    }
  };

  return (
    <AuthLayout
      title={step === 2 ? 'Verify Corporate Contacts' : 'Industrial Buyer Registration'}
      subtitle={
        step === 2
          ? 'Enter the verification security codes to activate your buyer account.'
          : 'Connect your manufacturing plant to verified chemical synthesis mills and refinery terminals.'
      }
    >
      {/* Step Indicator */}
      <div className="mb-6 flex items-center justify-between border-b border-[#e2e8e5] pb-4">
        {[
          { num: 1, label: 'Plant & Contact' },
          { num: 2, label: 'Identity Verification' },
          { num: 3, label: 'Active Account' },
        ].map((s) => (
          <div key={s.num} className="flex items-center gap-2">
            <span
              className={`flex h-6 w-6 items-center justify-center rounded-full text-xs font-bold transition-colors ${
                step > s.num
                  ? 'bg-[#0b7a55] text-white'
                  : step === s.num
                  ? 'bg-[#0b7a55] text-white ring-4 ring-[#0b7a55]/20'
                  : 'bg-[#e2e8e5] text-[#65717f]'
              }`}
            >
              {step > s.num ? <Check size={12} strokeWidth={3} /> : s.num}
            </span>
            <span
              className={`text-xs font-semibold ${
                step >= s.num ? 'text-[#0f172a]' : 'text-[#94a3b8]'
              } hidden sm:inline`}
            >
              {s.label}
            </span>
          </div>
        ))}
      </div>

      {error && (
        <div className="mb-5 rounded-xl border border-red-200 bg-red-50 p-3.5 text-xs text-red-700 flex items-start gap-2 shadow-xs">
          <AlertCircle size={16} className="shrink-0 mt-0.5" />
          <span>{error}</span>
        </div>
      )}

      {/* STEP 1: Main Registration Form */}
      {step === 1 && (
        <form onSubmit={handleStep1Submit} noValidate className="space-y-4 text-xs">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block font-bold text-[#0f172a] mb-1">
                Authorized Buyer Name *
              </label>
              <div className="relative">
                <User size={15} className="absolute left-3 top-3 text-[#65717f]" />
                <input
                  type="text"
                  required
                  value={formData.fullName}
                  onChange={(e) => handleChange('fullName', e.target.value)}
                  onBlur={() => handleBlur('fullName')}
                  placeholder="e.g. Vikram Mehta"
                  className={fieldCls('h-10 w-full rounded-xl border bg-white pl-9 pr-3 text-xs text-[#0f172a] focus:outline-none', fieldErrors.fullName)}
                />
              </div>
              {fieldErrors.fullName && <p className="mt-1 text-[11px] font-medium text-red-600">{fieldErrors.fullName}</p>}
            </div>

            <div>
              <label className="block font-bold text-[#0f172a] mb-1">
                Work Mobile Number *
              </label>
              <div className="relative">
                <Smartphone size={15} className="absolute left-3 top-3 text-[#65717f]" />
                <input
                  type="tel"
                  required
                  value={formData.phone}
                  onChange={(e) => handleChange('phone', e.target.value)}
                  onBlur={() => handleBlur('phone')}
                  placeholder="e.g. 9825012345"
                  className={fieldCls('h-10 w-full rounded-xl border bg-white pl-9 pr-3 text-xs text-[#0f172a] focus:outline-none', fieldErrors.phone)}
                />
              </div>
              {fieldErrors.phone && <p className="mt-1 text-[11px] font-medium text-red-600">{fieldErrors.phone}</p>}
            </div>
          </div>

          <div>
            <label className="block font-bold text-[#0f172a] mb-1">
              Official Business Email *
            </label>
            <div className="relative">
              <Mail size={15} className="absolute left-3 top-3 text-[#65717f]" />
              <input
                type="email"
                required
                value={formData.email}
                onChange={(e) => handleChange('email', e.target.value)}
                onBlur={() => handleBlur('email')}
                placeholder="e.g. purchase@suratpharma.com"
                className={fieldCls('h-10 w-full rounded-xl border bg-white pl-9 pr-3 text-xs text-[#0f172a] focus:outline-none', fieldErrors.email)}
              />
            </div>
            {fieldErrors.email && <p className="mt-1 text-[11px] font-medium text-red-600">{fieldErrors.email}</p>}
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block font-bold text-[#0f172a] mb-1">
                Company / Plant Legal Name *
              </label>
              <div className="relative">
                <Building2 size={15} className="absolute left-3 top-3 text-[#65717f]" />
                <input
                  type="text"
                  required
                  value={formData.companyName}
                  onChange={(e) => handleChange('companyName', e.target.value)}
                  onBlur={() => handleBlur('companyName')}
                  placeholder="e.g. Surat Pharma Synthetics Ltd"
                  className={fieldCls('h-10 w-full rounded-xl border bg-white pl-9 pr-3 text-xs text-[#0f172a] focus:outline-none', fieldErrors.companyName)}
                />
              </div>
              {fieldErrors.companyName && <p className="mt-1 text-[11px] font-medium text-red-600">{fieldErrors.companyName}</p>}
            </div>

            <div>
              <label className="block font-bold text-[#0f172a] mb-1">
                Business Classification *
              </label>
              <select
                value={formData.businessType}
                onChange={(e) => handleChange('businessType', e.target.value)}
                onBlur={() => handleBlur('businessType')}
                className={fieldCls('h-10 w-full rounded-xl border bg-white px-3 text-xs text-[#0f172a] focus:outline-none', fieldErrors.businessType)}
              >
                {BUSINESS_TYPES.map((t) => (
                  <option key={t} value={t}>
                    {t}
                  </option>
                ))}
              </select>
              {fieldErrors.businessType && <p className="mt-1 text-[11px] font-medium text-red-600">{fieldErrors.businessType}</p>}
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block font-bold text-[#0f172a] mb-1">
                Company GSTIN (Optional)
              </label>
              <input
                type="text"
                value={formData.gstNumber}
                onChange={(e) => handleChange('gstNumber', e.target.value)}
                onBlur={() => handleBlur('gstNumber')}
                placeholder="24AAAAA0000A1Z5"
                maxLength={15}
                className={fieldCls('h-10 w-full rounded-xl border bg-white px-3 font-mono text-xs uppercase text-[#0f172a] focus:outline-none', fieldErrors.gstNumber)}
              />
              {fieldErrors.gstNumber ? (
                <p className="mt-1 text-[11px] font-medium text-red-600">{fieldErrors.gstNumber}</p>
              ) : detectedState ? (
                <span className="text-[10.5px] font-semibold text-[#0b7a55] block mt-0.5">
                  State detected: {detectedState}
                </span>
              ) : null}
            </div>

            <div>
              <label className="block font-bold text-[#0f172a] mb-1">
                Company PAN Details
              </label>
              <input
                type="text"
                value={formData.panNumber}
                onChange={(e) => handleChange('panNumber', e.target.value.toUpperCase())}
                onBlur={() => handleBlur('panNumber')}
                placeholder="ABCDE1234F"
                maxLength={10}
                className={fieldCls('h-10 w-full rounded-xl border bg-white px-3 font-mono text-xs uppercase text-[#0f172a] focus:outline-none', fieldErrors.panNumber)}
              />
              {fieldErrors.panNumber && <p className="mt-1 text-[11px] font-medium text-red-600">{fieldErrors.panNumber}</p>}
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block font-bold text-[#0f172a] mb-1">
                CIN / LLPIN (Optional)
              </label>
              <input
                type="text"
                value={formData.cinNumber}
                onChange={(e) => handleChange('cinNumber', e.target.value.toUpperCase())}
                onBlur={() => handleBlur('cinNumber')}
                placeholder="U24110GJ2015PTC082910"
                maxLength={21}
                className={fieldCls('h-10 w-full rounded-xl border bg-white px-3 font-mono text-xs uppercase text-[#0f172a] focus:outline-none', fieldErrors.cinNumber)}
              />
              {fieldErrors.cinNumber && <p className="mt-1 text-[11px] font-medium text-red-600">{fieldErrors.cinNumber}</p>}
            </div>

            <div>
              <label className="block font-bold text-[#0f172a] mb-1">
                Company Website (Optional)
              </label>
              <input
                type="url"
                value={formData.website}
                onChange={(e) => handleChange('website', e.target.value)}
                onBlur={() => handleBlur('website')}
                placeholder="https://suratpharma.com"
                className={fieldCls('h-10 w-full rounded-xl border bg-white px-3 text-xs text-[#0f172a] focus:outline-none', fieldErrors.website)}
              />
              {fieldErrors.website && <p className="mt-1 text-[11px] font-medium text-red-600">{fieldErrors.website}</p>}
            </div>
          </div>

          <div>
            <label className="block font-bold text-[#0f172a] mb-1">
              Registered Factory / Office Address *
            </label>
            <div className="relative">
              <MapPin size={15} className="absolute left-3 top-3 text-[#65717f]" />
              <input
                type="text"
                required
                value={formData.address}
                onChange={(e) => handleChange('address', e.target.value)}
                onBlur={() => handleBlur('address')}
                placeholder="Plot No. 42, GIDC Industrial Estate, Sachin"
                className={fieldCls('h-10 w-full rounded-xl border bg-white pl-9 pr-3 text-xs text-[#0f172a] focus:outline-none', fieldErrors.address)}
              />
            </div>
            {fieldErrors.address && <p className="mt-1 text-[11px] font-medium text-red-600">{fieldErrors.address}</p>}
          </div>

          <div className="grid grid-cols-3 gap-2">
            <div>
              <label className="block font-bold text-[#0f172a] mb-1">City *</label>
              <input
                type="text"
                required
                value={formData.city}
                onChange={(e) => handleChange('city', e.target.value)}
                onBlur={() => handleBlur('city')}
                className={fieldCls('h-10 w-full rounded-xl border bg-white px-3 text-xs text-[#0f172a] focus:outline-none', fieldErrors.city)}
              />
              {fieldErrors.city && <p className="mt-1 text-[11px] font-medium text-red-600">{fieldErrors.city}</p>}
            </div>
            <div>
              <label className="block font-bold text-[#0f172a] mb-1">State *</label>
              <input
                type="text"
                required
                value={formData.state}
                onChange={(e) => handleChange('state', e.target.value)}
                onBlur={() => handleBlur('state')}
                className={fieldCls('h-10 w-full rounded-xl border bg-white px-3 text-xs text-[#0f172a] focus:outline-none', fieldErrors.state)}
              />
              {fieldErrors.state && <p className="mt-1 text-[11px] font-medium text-red-600">{fieldErrors.state}</p>}
            </div>
            <div>
              <label className="block font-bold text-[#0f172a] mb-1">Pincode *</label>
              <input
                type="text"
                required
                inputMode="numeric"
                value={formData.pincode}
                onChange={(e) => handleChange('pincode', e.target.value.replace(/\D/g, ''))}
                onBlur={() => handleBlur('pincode')}
                maxLength={6}
                className={fieldCls('h-10 w-full rounded-xl border bg-white px-3 font-mono text-xs text-[#0f172a] focus:outline-none', fieldErrors.pincode)}
              />
              {fieldErrors.pincode && <p className="mt-1 text-[11px] font-medium text-red-600">{fieldErrors.pincode}</p>}
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-1">
            <div>
              <label className="block font-bold text-[#0f172a] mb-1">Password *</label>
              <div className="relative">
                <Lock size={15} className="absolute left-3 top-3 text-[#65717f]" />
                <input
                  type="password"
                  required
                  value={formData.password}
                  onChange={(e) => handleChange('password', e.target.value)}
                  onBlur={() => handleBlur('password')}
                  placeholder="Min 8 characters"
                  className={fieldCls('h-10 w-full rounded-xl border bg-white pl-9 pr-3 text-xs text-[#0f172a] focus:outline-none', fieldErrors.password)}
                />
              </div>
              {fieldErrors.password && <p className="mt-1 text-[11px] font-medium text-red-600">{fieldErrors.password}</p>}
            </div>

            <div>
              <label className="block font-bold text-[#0f172a] mb-1">Confirm Password *</label>
              <div className="relative">
                <Lock size={15} className="absolute left-3 top-3 text-[#65717f]" />
                <input
                  type="password"
                  required
                  value={formData.confirmPassword}
                  onChange={(e) => handleChange('confirmPassword', e.target.value)}
                  onBlur={() => handleBlur('confirmPassword')}
                  placeholder="Re-enter password"
                  className={fieldCls('h-10 w-full rounded-xl border bg-white pl-9 pr-3 text-xs text-[#0f172a] focus:outline-none', fieldErrors.confirmPassword)}
                />
              </div>
              {fieldErrors.confirmPassword && <p className="mt-1 text-[11px] font-medium text-red-600">{fieldErrors.confirmPassword}</p>}
            </div>
          </div>

          <PasswordStrengthMeter password={formData.password} />

          <div className="pt-2">
            <label className="flex items-start gap-2 cursor-pointer text-[#4a5666]">
              <input
                type="checkbox"
                checked={formData.agreeTerms}
                onChange={(e) => handleChange('agreeTerms', e.target.checked)}
                className="mt-0.5 rounded border-[#d0ded7] text-[#0b7a55] focus:ring-[#0b7a55]"
              />
              <span className="leading-tight text-[11.5px]">
                I agree to the Commercial Terms of Trade, HazMat freight protocols, and Privacy Policy of ChemAxis.
              </span>
            </label>
            {fieldErrors.agreeTerms && <p className="mt-1 text-[11px] font-medium text-red-600">{fieldErrors.agreeTerms}</p>}
          </div>

          <button
            type="submit"
            disabled={loading}
            className="w-full h-11 rounded-xl bg-[#0b7a55] text-white font-bold hover:bg-[#08603f] disabled:opacity-50 transition-all shadow-md flex items-center justify-center gap-2 mt-4"
          >
            {loading ? (
              <RefreshCw size={14} className="animate-spin" />
            ) : (
              <>
                <span>Continue to Verification</span>
                <ArrowRight size={14} />
              </>
            )}
          </button>
        </form>
      )}

      {/* STEP 2: Dual OTP Verification */}
      {step === 2 && (
        <form onSubmit={handleVerifyAndRegister} className="space-y-5 animate-in fade-in duration-200 text-xs">
          <div className="rounded-xl border border-[#0b7a55]/25 bg-[#e4f2ec] p-4 text-[#0b7a55]">
            <div className="font-bold text-[#08603f] flex items-center gap-1.5 mb-1 text-[13px]">
              <ShieldCheck size={18} />
              <span>Two-Way Corporate Contact Verification</span>
            </div>
            <p className="text-[#4a5666] leading-relaxed">
              {otpChannels?.smsConfigured && otpChannels?.emailConfigured ? (
                <>We dispatched a 6-digit verification code to your email <strong className="text-[#0f172a]">{formData.email}</strong> and mobile SMS <strong className="text-[#0f172a]">{formData.phone}</strong>.</>
              ) : otpChannels?.smsConfigured ? (
                <>We dispatched a 6-digit verification code via SMS to <strong className="text-[#0f172a]">{formData.phone}</strong>.</>
              ) : (
                <>We generated a 6-digit verification code for your email <strong className="text-[#0f172a]">{formData.email}</strong>{formData.phone ? <> and mobile <strong className="text-[#0f172a]">{formData.phone}</strong></> : null}.</>
              )}
            </p>
          </div>

          <div>
            <div className="flex items-center justify-between mb-2">
              <span className="font-bold text-[#0f172a]">Email Verification Code (6 Digits)</span>
              <OtpCountdownBar
                seconds={300}
                resetKey={otpResetKey}
                cooldown={60}
                onResend={handleResendOtp}
                resending={resendingOtp}
              />
            </div>

            <OtpInput value={emailOtp} onChange={setEmailOtp} length={6} disabled={loading} />

            <DemoOtpBanner
              code={demoEmailOtp}
              label="Verification Code"
              buttonLabel="Auto-Fill"
              onFill={setEmailOtp}
              emptyHint={formatOtpChannelHint(otpChannels, 'Enter the 6-digit verification code sent to your email inbox.')}
            />
          </div>

          <div className="flex gap-2 pt-2">
            <button
              type="button"
              onClick={() => setStep(1)}
              className="h-11 px-4 rounded-xl border border-[#d0ded7] font-semibold text-[#4a5666] hover:bg-[#f8faf9]"
            >
              Back
            </button>
            <button
              type="submit"
              disabled={loading || emailOtp.length < 6}
              className="flex-1 h-11 rounded-xl bg-[#0b7a55] text-white font-bold hover:bg-[#08603f] disabled:opacity-50 transition-all shadow-md flex items-center justify-center gap-2"
            >
              {loading ? (
                <RefreshCw size={14} className="animate-spin" />
              ) : (
                <>
                  <span>Activate Buyer Account</span>
                  <ArrowRight size={14} />
                </>
              )}
            </button>
          </div>
        </form>
      )}

      {/* STEP 3: Complete / Redirecting */}
      {step === 3 && (
        <div className="py-8 text-center space-y-4 animate-in fade-in duration-300">
          <div className="flex h-16 w-16 mx-auto items-center justify-center rounded-full bg-[#e4f2ec] text-[#0b7a55] shadow-xs">
            <CheckCircle2 size={36} />
          </div>
          <h3 className="text-xl font-extrabold text-[#0f172a]">
            Buyer Account Verified & Active
          </h3>
          <p className="text-xs text-[#4a5666] max-w-sm mx-auto leading-relaxed">
            Welcome to ChemAxis. Your corporate account for <strong>{formData.companyName}</strong> has been registered on the trade ledger. Redirecting you to your Buyer Workspace...
          </p>
          <div className="flex justify-center pt-2">
            <RefreshCw size={18} className="animate-spin text-[#0b7a55]" />
          </div>
        </div>
      )}

      <div className="mt-6 border-t border-[#edf2ef] pt-4 text-center text-xs text-[#65717f]">
        Already have a registered account?{' '}
        <Link to="/login" className="font-bold text-[#0b7a55] hover:underline">
          Sign In
        </Link>
      </div>
    </AuthLayout>
  );
}
