const { z } = require('zod');
const {
  optionalField,
  companyNameField,
  contactPersonField,
  businessTypeField,
  gstinField,
  panField,
  cinField,
  addressField,
  cityField,
  stateField,
  pincodeField,
  websiteField,
} = require('../../utils/validators');

// GST number stays read-only on casual profile edits (changed via resubmission when rejected).
const updateSellerProfileSchema = z.object({
  companyName: optionalField(companyNameField),
  contactPerson: optionalField(contactPersonField),
  businessType: optionalField(businessTypeField),
  panNumber: optionalField(panField, { emptyToNull: true }),
  cinNumber: optionalField(cinField, { emptyToNull: true }),
  website: optionalField(websiteField, { emptyToNull: true }),
  address: optionalField(addressField),
  city: optionalField(cityField),
  state: optionalField(stateField),
  pincode: optionalField(pincodeField),
});

const resubmitSellerSchema = updateSellerProfileSchema.extend({
  gstNumber: optionalField(gstinField),
});

module.exports = { updateSellerProfileSchema, resubmitSellerSchema };
