const { z } = require('zod');

const NAME_RE = /^[A-Za-z][A-Za-z\s.'-]{1,79}$/;
const HAS_LETTERS_RE = /[A-Za-z].*[A-Za-z]/;
const PHONE_RE = /^[6-9]\d{9}$/;
const PINCODE_RE = /^[1-9]\d{5}$/;
const GSTIN_RE = /^(0[1-9]|[12]\d|3[0-8]|9[79])[A-Z]{5}\d{4}[A-Z][1-9A-Z]Z[0-9A-Z]$/;
const PAN_RE = /^[A-Z]{5}\d{4}[A-Z]$/;
const CIN_RE = /^([LU]\d{5}[A-Z]{2}\d{4}[A-Z]{3}\d{6}|[A-Z]{3}-\d{4})$/;

const trimStr = (val) => (typeof val === 'string' ? val.trim() : val);

function normalizeIndianPhone(val) {
  if (typeof val !== 'string') return val;
  let cleaned = val.replace(/[\s()-]/g, '');
  if (cleaned.startsWith('+91') && cleaned.length === 13) cleaned = cleaned.slice(3);
  else if (cleaned.startsWith('91') && cleaned.length === 12) cleaned = cleaned.slice(2);
  else if (cleaned.startsWith('0') && cleaned.length === 11) cleaned = cleaned.slice(1);
  return cleaned;
}

/** Wraps a string schema so blank strings normalize to null (clear field) or undefined (skip). */
function optionalField(schema, { emptyToNull = false } = {}) {
  return z.preprocess(
    (v) => {
      if (v === undefined) return undefined;
      if (v === null) return emptyToNull ? null : undefined;
      if (typeof v === 'string' && v.trim() === '') return emptyToNull ? null : undefined;
      return typeof v === 'string' ? v.trim() : v;
    },
    emptyToNull ? schema.nullable().optional() : schema.optional(),
  );
}

const emailField = z
  .string({ required_error: 'Business email address is required' })
  .trim()
  .toLowerCase()
  .email('Enter a valid business email address');

const phoneField = z.preprocess(
  normalizeIndianPhone,
  z.string({ required_error: 'Mobile number is required' }).regex(PHONE_RE, 'Enter a valid 10-digit Indian mobile number starting with 6–9'),
);

const contactPersonField = z
  .string({ required_error: 'Contact person full name is required' })
  .trim()
  .min(2, 'Contact person name must be at least 2 characters')
  .max(80, 'Contact person name must be under 80 characters')
  .regex(NAME_RE, 'Contact person name can only contain letters, spaces, dots, hyphens, and apostrophes');

const companyNameField = z
  .string({ required_error: 'Company legal name is required' })
  .trim()
  .min(2, 'Company legal name must be at least 2 characters')
  .max(150, 'Company legal name must be under 150 characters')
  .regex(HAS_LETTERS_RE, 'Company legal name must contain letters');

const businessTypeField = z
  .string({ required_error: 'Business classification is required' })
  .trim()
  .min(2, 'Business classification must be at least 2 characters')
  .max(100, 'Business classification must be under 100 characters')
  .regex(HAS_LETTERS_RE, 'Business classification must contain descriptive letters');

const gstinField = z.preprocess(
  (v) => (typeof v === 'string' ? v.trim().toUpperCase() : v),
  z
    .string({ required_error: 'GSTIN is required' })
    .regex(GSTIN_RE, 'GSTIN must be 15 valid uppercase characters (e.g. 24AAAAA0000A1Z5)'),
);

const panField = z.preprocess(
  (v) => (typeof v === 'string' ? v.trim().toUpperCase() : v),
  z.string().regex(PAN_RE, 'PAN must be 10 characters (e.g. ABCDE1234F)'),
);

const cinField = z.preprocess(
  (v) => (typeof v === 'string' ? v.trim().toUpperCase() : v),
  z.string().regex(CIN_RE, 'CIN must be 21 characters (e.g. U24110GJ2015PTC082910) or LLPIN (AAA-1234)'),
);

const addressField = z
  .string({ required_error: 'Registered address is required' })
  .trim()
  .min(5, 'Registered address must be at least 5 characters')
  .max(300, 'Registered address must be under 300 characters');

const cityField = z
  .string({ required_error: 'City is required' })
  .trim()
  .min(2, 'City must be at least 2 characters')
  .max(80, 'City must be under 80 characters')
  .regex(NAME_RE, 'City name must only contain letters and standard punctuation');

const stateField = z
  .string({ required_error: 'State is required' })
  .trim()
  .min(2, 'State must be at least 2 characters')
  .max(80, 'State must be under 80 characters')
  .regex(NAME_RE, 'State name must only contain letters and standard punctuation');

const pincodeField = z.preprocess(
  trimStr,
  z.string({ required_error: 'Pincode is required' }).regex(PINCODE_RE, 'Pincode must be a valid 6-digit Indian postal code'),
);

const websiteField = z
  .string()
  .trim()
  .max(200, 'Website URL must be under 200 characters')
  .refine((val) => {
    try {
      const u = new URL(val);
      return (u.protocol === 'http:' || u.protocol === 'https:') && u.hostname.includes('.');
    } catch {
      return false;
    }
  }, 'Enter a valid website URL starting with http:// or https://');

const strongPasswordField = z
  .string({ required_error: 'Password is required' })
  .min(8, 'Password must be at least 8 characters long')
  .refine((v) => /[A-Z]/.test(v), 'Password must include at least one uppercase letter')
  .refine((v) => /[a-z]/.test(v), 'Password must include at least one lowercase letter')
  .refine((v) => /[0-9]/.test(v), 'Password must include at least one number')
  .refine((v) => /[^A-Za-z0-9]/.test(v), 'Password must include at least one special symbol');

function validateGstPanMatch(data, ctx) {
  const gst = typeof data.gstNumber === 'string' ? data.gstNumber.trim().toUpperCase() : '';
  const pan = typeof data.panNumber === 'string' ? data.panNumber.trim().toUpperCase() : '';
  if (gst.length === 15 && pan.length === 10 && pan !== gst.slice(2, 12)) {
    ctx.addIssue({
      code: z.ZodIssueCode.custom,
      path: ['panNumber'],
      message: 'Company PAN must match characters 3–12 of your GSTIN',
    });
  }
}

module.exports = {
  normalizeIndianPhone,
  optionalField,
  emailField,
  phoneField,
  contactPersonField,
  companyNameField,
  businessTypeField,
  gstinField,
  panField,
  cinField,
  addressField,
  cityField,
  stateField,
  pincodeField,
  websiteField,
  strongPasswordField,
  validateGstPanMatch,
};
