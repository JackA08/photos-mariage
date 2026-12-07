"use strict";

function getLocalTestDatabaseUrl(value) {
  if (!value) {
    return null;
  }

  let parsed;

  try {
    parsed = new URL(value);
  } catch {
    throw new Error("TEST_DATABASE_URL must be a valid PostgreSQL URL.");
  }

  const databaseName = decodeURIComponent(parsed.pathname.slice(1));
  const isLoopback = [
    "localhost",
    "127.0.0.1",
    "::1",
    "[::1]"
  ].includes(parsed.hostname);

  if (!isLoopback || !/(^test$|_test$)/i.test(databaseName)) {
    throw new Error(
      "TEST_DATABASE_URL must target a local database named test or ending in _test."
    );
  }

  return value;
}

module.exports = { getLocalTestDatabaseUrl };
