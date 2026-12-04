/* eslint-disable @typescript-eslint/no-require-imports */
const { FieldValue } = require("firebase-admin/firestore");

const INQUIRY_ID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const PROPERTY_TYPES = new Set(["rv_space", "rv_park", "other"]);

class ProspectiveHostInquiryError extends Error {
  constructor(code, message) {
    super(message);
    this.name = "ProspectiveHostInquiryError";
    this.code = code;
  }
}

function fail(code, message) {
  throw new ProspectiveHostInquiryError(code, message);
}

function boundedText(value, field, maximum, required = true) {
  if (typeof value !== "string" || value.length > maximum
    || (required && !value.trim())) {
    fail("invalid-argument", `${field} is invalid.`);
  }
  return value.trim();
}

async function createProspectiveHostInquiry(db, auth, data) {
  if (!auth || typeof auth.uid !== "string" || !auth.uid) {
    fail("unauthenticated", "Sign in before sending a prospective-host inquiry.");
  }
  if (auth.token?.email_verified !== true) {
    fail("failed-precondition", "Verify your email before sending a prospective-host inquiry.");
  }
  const email = auth.token.email;
  if (typeof email !== "string" || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
    fail("failed-precondition", "A verified account email is required.");
  }
  const inquiryId = data?.inquiryId;
  if (typeof inquiryId !== "string" || !INQUIRY_ID_PATTERN.test(inquiryId)) {
    fail("invalid-argument", "Inquiry ID must be a UUID.");
  }
  const city = boundedText(data?.city, "City", 100);
  const region = boundedText(data?.region, "State or region", 80);
  if (!PROPERTY_TYPES.has(data?.propertyType)) {
    fail("invalid-argument", "Choose a supported property type.");
  }
  const message = boundedText(data?.message, "Message", 1200);
  const inquiryRef = db.collection("prospectiveHostInquiries").doc(inquiryId);
  let duplicate = false;
  await db.runTransaction(async (transaction) => {
    const existing = await transaction.get(inquiryRef);
    if (existing.exists) {
      const current = existing.data();
      if (current.ownerId === auth.uid
        && current.city === city
        && current.region === region
        && current.propertyType === data.propertyType
        && current.message === message) {
        duplicate = true;
        return;
      }
      fail("already-exists", "This inquiry ID has already been used.");
    }
    transaction.create(inquiryRef, {
      ownerId: auth.uid,
      contactEmail: email.toLowerCase(),
      displayName: typeof auth.token?.name === "string" ? auth.token.name.slice(0, 100) : "",
      city,
      region,
      propertyType: data.propertyType,
      message,
      status: "new",
      createdAt: FieldValue.serverTimestamp(),
    });
  });
  return { inquiryId, duplicate };
}

module.exports = {
  ProspectiveHostInquiryError,
  createProspectiveHostInquiry,
};
