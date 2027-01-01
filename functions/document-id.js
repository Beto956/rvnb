function validateDocumentId(value, field, fail) {
  const reserved = typeof value === "string"
    && value.length >= 4
    && value.startsWith("__")
    && value.endsWith("__");
  if (typeof value !== "string"
    || value.length < 1
    || value.length > 150
    || value.includes("/")
    || value === "."
    || value === ".."
    || reserved) {
    fail("invalid-argument", `${field} is invalid.`);
  }
  return value;
}

module.exports = { validateDocumentId };
