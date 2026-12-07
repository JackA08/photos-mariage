"use strict";

const { createHash } = require("node:crypto");

class ApiError extends Error {
  constructor(status, code, message) {
    super(message);
    this.status = status;
    this.code = code;
  }
}

const uuidPattern = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const shaPattern = /^[0-9a-f]{64}$/;

function invalid(message = "La requête est invalide.") {
  return new ApiError(400, "INVALID_REQUEST", message);
}

function textField(value, maxLength) {
  if (typeof value !== "string" || !value.trim() || value.length > maxLength ||
      !value.isWellFormed() || /[\p{Cc}\p{Cf}]/u.test(value)) {
    throw invalid();
  }
  return value.trim().normalize("NFC");
}

function normalizeGuest(value) {
  return value.normalize("NFD").replace(/\p{M}/gu, "").toLowerCase().trim().replace(/\s+/gu, " ");
}

function sha256(value) {
  return createHash("sha256").update(value).digest("hex");
}

function photoId(request) {
  const id = request.params.photoId;
  if (!uuidPattern.test(id)) throw invalid("Identifiant photo invalide.");
  return id.toLowerCase();
}

module.exports = { ApiError, invalid, normalizeGuest, photoId, sha256, shaPattern, textField, uuidPattern };
