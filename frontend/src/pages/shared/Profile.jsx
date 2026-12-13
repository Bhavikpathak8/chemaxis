import { useState } from 'react';
import { ShieldAlert } from 'lucide-react';
import { useAuth } from '../../lib/auth.jsx';
import { api } from '../../lib/api.js';
import { useForm, v } from '../../lib/form.js';
import { useAction, useFetch } from '../../lib/useFetch.js';
import { date } from '../../lib/format.js';
import { Field, FileInput } from '../../ui/Field.jsx';
import { Async, Banner, Button, Facts, PageHeader, Panel, StatusMark, Tabs } from '../../ui/bits.jsx';
import { DocLink } from '../../ui/domain.jsx';
import SecuritySettings from './SecuritySettings.jsx';
import ResubmitVerificationModal from '../seller/ResubmitVerificationModal.jsx';

const BUSINESS_CLASSIFICATIONS = [
  'Primary Synthesis Chemical Manufacturer',
  'Bulk Solvent Refinery & Distiller',
  'Chlor-Alkali & Acid Producer',
  'Bonded Terminal / Port Tank Farm Operator',
  'Pharmaceutical & API Synthesis',
  'Agrochemical & Fertilizer Formulation',
  'Specialty Chemicals & Intermediates',
  'Dyes, Inks & Pigment Manufacturing',
  'Paints, Polymers & Coatings',
  'Water & Effluent Neutralization',
  'Textile Processing & Auxiliary',
  'Institutional Chemical Trader / Distributor',
];

function CompanyForm({ profile, base, onSaved }) {
  const save = useAction((vals) => api.patch(`${base}/me`, vals), { success: 'Company details saved' });
  const form = useForm({
    initial: {
      companyName: profile.company_name || '',
      contactPerson: profile.contact_person || '',
      businessType: profile.business_type || '',
      panNumber: profile.pan_number || '',
      cinNumber: profile.cin_number || '',
      address: profile.address || '',
      city: profile.city || '',
      state: profile.state || '',
      pincode: profile.pincode || '',
      website: profile.website || '',
    },
    rules: {
      companyName: [v.required('your company legal name'), v.companyName()],
      contactPerson: [v.required('contact person full name'), v.personName()],
      businessType: [v.required('business classification'), v.businessType()],
      panNumber: v.pan(),
      cinNumber: v.cin(),
      address: [v.required('your registered address'), v.minLen(5, 'Registered address')],
      city: [v.required('your city'), v.cityState('City')],
      state: [v.required('your state'), v.cityState('State')],
      pincode: [v.required('your pincode'), v.pincode()],
      website: v.url(),
    },
    onSubmit: async (vals) => {
      const payload = {
        companyName: vals.companyName.trim(),
        contactPerson: vals.contactPerson.trim(),
        businessType: vals.businessType.trim(),
        panNumber: vals.panNumber.trim().toUpperCase(),
        cinNumber: vals.cinNumber.trim().toUpperCase(),
        address: vals.address.trim(),
        city: vals.city.trim(),
        state: vals.state.trim(),
        pincode: vals.pincode.trim(),
        website: vals.website.trim(),
      };
      const r = await save.run(payload);
      if (r.ok) onSaved();
      return r.ok;
    },
  });

  return (
    <form onSubmit={form.submit} noValidate className="space-y-4">
      <Field label="Company legal name" required {...form.bind('companyName')} />
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
        <Field label="Contact person" required placeholder="e.g. Rajesh Patel" {...form.bind('contactPerson')} />
        <div>
          <Field
            label="Business classification"
            required
            list="chemaxis-business-types"
            placeholder="Select or enter sector"
            {...form.bind('businessType')}
          />
          <datalist id="chemaxis-business-types">
            {BUSINESS_CLASSIFICATIONS.map((opt) => (
              <option key={opt} value={opt} />
            ))}
          </datalist>
        </div>
      </div>
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
        <Field
          label="Company PAN number"
          placeholder="ABCDE1234F"
          maxLength={10}
          className="uppercase"
          {...form.bind('panNumber')}
          onChange={(e) => form.set('panNumber', e.target.value.toUpperCase())}
        />
        <Field
          label="CIN / LLPIN"
          placeholder="U24110GJ2015PTC082910"
          maxLength={21}
          {...form.bind('cinNumber')}
          onChange={(e) => form.set('cinNumber', e.target.value.toUpperCase())}
        />
      </div>
      <Field as="textarea" rows={2} label="Registered address" required {...form.bind('address')} />
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
        <Field label="City" required {...form.bind('city')} />
        <Field label="State" required {...form.bind('state')} />
        <Field label="Pincode" required inputMode="numeric" maxLength={6} {...form.bind('pincode')} />
      </div>
      <Field label="Company website" {...form.bind('website')} placeholder="https://..." />
      <p className="text-[12.5px] text-ink-3">
        GST number and verified email cannot be changed here because ChemAxis verified them. Contact ChemAxis compliance to update either.
      </p>
      <Button type="submit" variant="primary" loading={form.busy} disabled={!form.dirty}>
        Save changes
      </Button>
    </form>
  );
}

const DOC_TYPES = [
  { value: 'GST_CERTIFICATE', label: 'GST certificate (Form REG-06)' },
  { value: 'COMPANY_LICENSE', label: 'Company licence / Incorporation' },
  { value: 'PAN_CARD', label: 'Company PAN card' },
  { value: 'ADDRESS_PROOF', label: 'Factory address proof / GIDC allotment' },
  { value: 'FACTORY_LICENSE', label: 'Factory License / Pollution Board Consent' },
  { value: 'OTHER', label: 'Other technical / compliance document' },
];

function Documents({ base, docs, onUploaded }) {
  const [type, setType] = useState('GST_CERTIFICATE');
  const [file, setFile] = useState(null);
  const upload = useAction(() => api.upload(`${base}/me/documents?type=${type}`, file), { success: 'Document uploaded' });

  return (
    <Panel
      title="Company documents"
      subtitle="ChemAxis compliance reviews these to verify your corporate account. Upload your GST certificate, PAN card, and company licence."
    >
      {docs.length ? (
        <ul className="mb-5 divide-y divide-line rounded-[5px] border border-line">
          {docs.map((d) => (
            <li key={d.id} className="flex items-center justify-between gap-3 px-3 py-2.5">
              <div className="min-w-0">
                <div className="text-[14px] truncate">
                  {DOC_TYPES.find((t) => t.value === d.type)?.label ?? d.type}
                </div>
                <div className="text-[12px] text-ink-3">
                  {date(d.uploaded_at)}
                  {d.doc_name && d.doc_name !== d.type ? ` · ${d.doc_name}` : ''}
                </div>
              </div>
              <DocLink url={d.file_url}>View</DocLink>
            </li>
          ))}
        </ul>
      ) : (
        <p className="mb-5 text-[13.5px] text-ink-2">No documents uploaded yet.</p>
      )}
      <div className="space-y-3">
        <Field as="select" label="Document type" value={type} onChange={(e) => setType(e.target.value)} options={DOC_TYPES} />
        <div className="flex flex-col gap-3 sm:flex-row sm:items-end">
          <div className="min-w-0 flex-1">
            <FileInput label="File" file={file} onChange={setFile} hint="PDF, PNG, JPEG or WEBP, up to 20 MB" />
          </div>
          <Button
            variant="primary"
            className="shrink-0"
            disabled={!file}
            loading={upload.busy}
            onClick={async () => {
              const r = await upload.run();
              if (r.ok) {
                setFile(null);
                onUploaded();
              }
            }}
          >
            Upload
          </Button>
        </div>
      </div>
    </Panel>
  );
}

export default function Profile() {
  const { user, reloadProfile } = useAuth();
  const [activeTab, setActiveTab] = useState('company');
  const [resubmitOpen, setResubmitOpen] = useState(false);
  const isSeller = user.role === 'SELLER';
  const kind = isSeller ? 'seller' : 'buyer';
  const base = isSeller ? '/sellers' : '/buyers';
  const state = useFetch(`${base}/me`);

  return (
    <>
      <PageHeader
        title="Account & Security"
        subtitle="Manage your registered company profile, compliance documents, and two-factor authentication."
      />

      <div className="mb-5">
        <Tabs
          value={activeTab}
          onChange={setActiveTab}
          tabs={[
            { value: 'company', label: 'Company Profile & Compliance' },
            { value: 'security', label: 'Account Security, 2FA & Sessions' },
          ]}
        />
      </div>

      {activeTab === 'security' ? (
        <SecuritySettings />
      ) : (
        <Async state={state}>
          {(p) => (
            <>
              {p.verification_status === 'REJECTED' ? (
                <Banner
                  tone="bad"
                  title="Verification rejected."
                  action={
                    <Button variant="danger" size="sm" icon={ShieldAlert} onClick={() => setResubmitOpen(true)}>
                      Update & Resubmit
                    </Button>
                  }
                >
                  {p.rejection_reason || 'Please review your company details and documents below, then resubmit for compliance verification.'}
                </Banner>
              ) : null}

              <div className="grid gap-5 xl:grid-cols-[minmax(0,1fr)_minmax(0,1.25fr)]">
                <div className="space-y-5">
                  <Panel title="Verification & Compliance">
                    <Facts
                      items={[
                        ['Status', <StatusMark key="s" status={p.verification_status} />],
                        ['GST number', p.gst_number || 'Not provided', true],
                        ['GST verified', p.gst_verified ? 'Yes, verified by ChemAxis' : 'Not verified'],
                        ['Login email', p.email],
                        p.phone ? ['Mobile phone', p.phone] : null,
                        p.contact_person ? ['Contact person', p.contact_person] : null,
                        p.business_type ? ['Business type', p.business_type] : null,
                        p.pan_number ? ['PAN number', p.pan_number, true] : null,
                        p.cin_number ? ['CIN / LLPIN', p.cin_number, true] : null,
                        p.rejection_reason ? ['Compliance notice', <span key="r" className="text-red-600 font-medium">{p.rejection_reason}</span>] : null,
                        p.verified_at ? ['Approved on', date(p.verified_at)] : null,
                        ['Registered', date(p.created_at)],
                      ]}
                    />
                  </Panel>
                  <Documents
                    base={base}
                    docs={p.documents ?? []}
                    onUploaded={() => {
                      state.refresh();
                      reloadProfile();
                    }}
                  />
                </div>
                <Panel title="Company details">
                  <CompanyForm
                    key={`${p.id}-${p.updated_at ?? ''}`}
                    profile={p}
                    base={base}
                    onSaved={() => {
                      state.refresh();
                      reloadProfile();
                    }}
                  />
                </Panel>
              </div>

              <ResubmitVerificationModal
                isOpen={resubmitOpen}
                onClose={() => setResubmitOpen(false)}
                kind={kind}
                profile={p}
                onResubmitted={() => {
                  state.refresh();
                  reloadProfile();
                }}
              />
            </>
          )}
        </Async>
      )}
    </>
  );
}
