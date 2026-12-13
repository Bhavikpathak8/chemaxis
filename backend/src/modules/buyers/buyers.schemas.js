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

const updateBuyerProfileSchema = z.object({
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

const resubmitBuyerSchema = updateBuyerProfileSchema.extend({
  gstNumber: optionalField(gstinField, { emptyToNull: true }),
});

module.exports = { updateBuyerProfileSchema, resubmitBuyerSchema };
