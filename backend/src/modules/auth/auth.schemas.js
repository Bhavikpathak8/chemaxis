const { z } = require('zod');
const {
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
} = require('../../utils/validators');

const docItemSchema = z.object({
  type: z.enum([
    'GST_CERTIFICATE',
    'COMPANY_LICENSE',
    'PAN_CARD',
    'ADDRESS_PROOF',
    'FACTORY_LICENSE',
    'OTHER',
  ]),
  fileUrl: z.string().min(1),
  name: z.string().optional(),
});

const registerSchema = z.object({
  email: emailField,
  password: strongPasswordField,
  phone: optionalField(phoneField),
  role: z.enum(['SELLER', 'BUYER']).optional(),
  fullName: optionalField(contactPersonField),
  companyName: companyNameField,
  businessType: optionalField(businessTypeField),
  gstNumber: optionalField(gstinField),
  panNumber: optionalField(panField),
  cinNumber: optionalField(cinField),
  address: addressField,
  city: cityField,
  state: stateField,
  pincode: pincodeField,
  website: optionalField(websiteField),
});

const buyerRegisterSchema = z
  .object({
    fullName: optionalField(contactPersonField),
    contactPerson: optionalField(contactPersonField),
    email: emailField,
    phone: phoneField,
    companyName: companyNameField,
    businessType: businessTypeField,
    gstNumber: optionalField(gstinField),
    panNumber: optionalField(panField),
    cinNumber: optionalField(cinField),
    address: addressField,
    city: cityField,
    state: stateField,
    pincode: pincodeField,
    website: optionalField(websiteField),
    password: strongPasswordField,
    documents: z.array(docItemSchema).optional(),
  })
  .superRefine((data, ctx) => {
    if (!data.contactPerson && !data.fullName) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ['fullName'],
        message: 'Contact person full name is required',
      });
    }
    validateGstPanMatch(data, ctx);
  });

const sellerRegisterSchema = z
  .object({
    fullName: optionalField(contactPersonField),
    contactPerson: optionalField(contactPersonField),
    email: emailField,
    phone: phoneField,
    companyName: companyNameField,
    businessType: businessTypeField,
    gstNumber: gstinField,
    panNumber: optionalField(panField),
    cinNumber: optionalField(cinField),
    address: addressField,
    city: cityField,
    state: stateField,
    pincode: pincodeField,
    website: optionalField(websiteField),
    password: strongPasswordField,
    documents: z.array(docItemSchema).optional(),
  })
  .superRefine((data, ctx) => {
    if (!data.contactPerson && !data.fullName) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ['contactPerson'],
        message: 'Contact person full name is required',
      });
    }
    validateGstPanMatch(data, ctx);
  });

const loginSchema = z
  .object({
    email: z.string().optional(),
    identifier: z.string().optional(),
    password: z.string().min(1, 'Password is required'),
    rememberMe: z.boolean().optional(),
  })
  .refine((d) => d.email || d.identifier, {
    message: 'Email or mobile number is required',
  });

const verify2FaLoginSchema = z.object({
  tempToken: z.string().min(1, 'Temporary 2FA token is required'),
  code: z.string().optional(),
  backupCode: z.string().optional(),
});

const refreshSchema = z.object({
  refreshToken: z.string().min(1),
});

const forgotPasswordSchema = z.object({
  email: z.string().trim().min(1, 'Email or mobile number is required'),
});

const sendOtpSchema = z.object({
  identifier: z.string().trim().min(1).optional(),
  email: z.string().trim().optional(),
  phone: optionalField(phoneField),
  purpose: z.string().optional(),
});

const verifyOtpSchema = z.object({
  identifier: z.string().trim().min(1).optional(),
  email: z.string().trim().optional(),
  otp: z.string().trim().min(4).max(8),
  purpose: z.string().optional(),
  consume: z.boolean().optional(),
});

const resetPasswordSchema = z.object({
  email: z.string().trim().min(1, 'Email or mobile number is required'),
  otp: z.string().trim().min(4).max(8),
  newPassword: strongPasswordField,
});

const changePasswordSchema = z.object({
  currentPassword: z.string().min(1, 'Current password is required'),
  newPassword: strongPasswordField,
});

const enable2FaSchema = z.object({
  secret: z.string().min(10, 'Valid TOTP secret required'),
  code: z.string().min(6, '6-digit authenticator verification code required'),
});

const disable2FaSchema = z.object({
  currentPassword: z.string().min(1, 'Current password is required to disable 2FA'),
});

module.exports = {
  registerSchema,
  buyerRegisterSchema,
  sellerRegisterSchema,
  loginSchema,
  verify2FaLoginSchema,
  refreshSchema,
  forgotPasswordSchema,
  sendOtpSchema,
  verifyOtpSchema,
  resetPasswordSchema,
  changePasswordSchema,
  enable2FaSchema,
  disable2FaSchema,
};
