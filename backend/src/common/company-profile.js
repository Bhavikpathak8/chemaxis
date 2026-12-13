const { pool } = require('../db/pool');
const { NotFoundError } = require('../utils/errors');
const { notifyRole } = require('./notify');

const ENTITIES = {
  buyer: {
    table: 'buyers',
    docTable: 'buyer_documents',
    fk: 'buyer_id',
    label: 'Buyer',
    notifType: 'BUYER_RESUBMITTED',
  },
  seller: {
    table: 'sellers',
    docTable: 'seller_documents',
    fk: 'seller_id',
    label: 'Seller',
    notifType: 'SELLER_RESUBMITTED',
  },
};

const PROFILE_FIELD_MAP = {
  companyName: 'company_name',
  contactPerson: 'contact_person',
  businessType: 'business_type',
  panNumber: 'pan_number',
  cinNumber: 'cin_number',
  website: 'website',
  address: 'address',
  city: 'city',
  state: 'state',
  pincode: 'pincode',
};

function metaFor(kind) {
  const meta = ENTITIES[kind];
  if (!meta) throw new Error(`Unknown company profile entity: ${kind}`);
  return meta;
}

/** Fetches the company profile, account contact fields, and uploaded compliance documents. */
async function getCompanyProfile(kind, userId) {
  const m = metaFor(kind);
  const { rows } = await pool.query(
    `SELECT t.*, u.email, u.phone, u.full_name, u.is_active
     FROM ${m.table} t
     JOIN users u ON u.id = t.user_id
     WHERE t.user_id = $1`,
    [userId],
  );
  if (rows.length === 0) throw new NotFoundError(`${m.label} profile not found`);
  const record = rows[0];

  const docPromise = pool.query(
    `SELECT * FROM ${m.docTable} WHERE ${m.fk} = $1 ORDER BY uploaded_at DESC`,
    [record.id],
  );

  if (kind === 'seller') {
    const [chemicals, documents] = await Promise.all([
      pool.query(
        `SELECT id, name, is_active, (buyer_price IS NOT NULL) AS is_listed
         FROM chemicals WHERE seller_id = $1 ORDER BY created_at DESC`,
        [record.id],
      ),
      docPromise,
    ]);
    return { ...record, chemicals: chemicals.rows, documents: documents.rows };
  }

  const [orders, documents] = await Promise.all([
    pool.query(`SELECT COUNT(*)::int AS order_count FROM purchase_orders WHERE buyer_id = $1`, [record.id]),
    docPromise,
  ]);
  return { ...record, order_count: orders.rows[0]?.order_count ?? 0, documents: documents.rows };
}

/** Updates company profile fields uniformly for buyers and sellers and returns the refreshed profile. */
async function updateCompanyProfile(kind, userId, dto) {
  const m = metaFor(kind);
  const sets = [];
  const values = [];
  let i = 1;

  for (const [key, column] of Object.entries(PROFILE_FIELD_MAP)) {
    if (dto[key] !== undefined) {
      sets.push(`${column} = $${i}`);
      values.push(dto[key]);
      i++;
    }
  }
  if (sets.length === 0) return getCompanyProfile(kind, userId);

  sets.push('updated_at = now()');
  values.push(userId);

  const { rows } = await pool.query(
    `UPDATE ${m.table} SET ${sets.join(', ')} WHERE user_id = $${i} RETURNING id`,
    values,
  );
  if (rows.length === 0) throw new NotFoundError(`${m.label} profile not found`);

  if (dto.contactPerson) {
    await pool.query('UPDATE users SET full_name = $1, updated_at = now() WHERE id = $2', [
      dto.contactPerson,
      userId,
    ]);
  }

  return getCompanyProfile(kind, userId);
}

/** Records a newly uploaded compliance document for either a buyer or a seller. */
async function attachCompanyDocument(kind, userId, type, fileUrl, docName = null) {
  const m = metaFor(kind);
  const { rows: parentRows } = await pool.query(`SELECT id FROM ${m.table} WHERE user_id = $1`, [userId]);
  if (parentRows.length === 0) throw new NotFoundError(`${m.label} profile not found`);

  const { rows } = await pool.query(
    `INSERT INTO ${m.docTable} (${m.fk}, type, file_url, doc_name)
     VALUES ($1, $2, $3, $4)
     RETURNING *`,
    [parentRows[0].id, type, fileUrl, docName || type],
  );
  return rows[0];
}

/** Resubmits a rejected buyer or seller dossier for compliance re-verification. */
async function resubmitCompanyVerification(kind, userId, dto) {
  const m = metaFor(kind);
  const { rows: parentRows } = await pool.query(
    `SELECT id, company_name FROM ${m.table} WHERE user_id = $1`,
    [userId],
  );
  if (parentRows.length === 0) throw new NotFoundError(`${m.label} profile not found`);

  const fieldMap = { ...PROFILE_FIELD_MAP, gstNumber: 'gst_number' };
  const sets = [
    "verification_status = 'UNDER_REVIEW'",
    'resubmitted_at = now()',
    'rejection_reason = NULL',
    'updated_at = now()',
  ];
  const values = [];
  let i = 1;

  for (const [key, column] of Object.entries(fieldMap)) {
    if (dto[key] !== undefined) {
      sets.push(`${column} = $${i}`);
      values.push(dto[key]);
      i++;
    }
  }

  values.push(userId);
  await pool.query(`UPDATE ${m.table} SET ${sets.join(', ')} WHERE user_id = $${i}`, values);

  if (dto.contactPerson) {
    await pool.query('UPDATE users SET full_name = $1, updated_at = now() WHERE id = $2', [
      dto.contactPerson,
      userId,
    ]);
  }

  await notifyRole(
    ['SUPER_ADMIN', 'TRADER_STAFF'],
    m.notifType,
    'Verification Resubmitted',
    `${parentRows[0].company_name} (${m.label}) has corrected and resubmitted their compliance details for review.`,
  );

  return getCompanyProfile(kind, userId);
}

module.exports = {
  getCompanyProfile,
  updateCompanyProfile,
  attachCompanyDocument,
  resubmitCompanyVerification,
};
