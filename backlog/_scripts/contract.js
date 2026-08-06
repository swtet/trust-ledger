"use strict";

const CONTRACT_VERSION = "1";

function nowIso() {
  return new Date().toISOString();
}

function success(command, data) {
  return {
    ok: true,
    command,
    data,
    error: null,
    meta: {
      contractVersion: CONTRACT_VERSION,
      timestamp: nowIso(),
    },
  };
}

function failure(command, code, message, details = null) {
  return {
    ok: false,
    command,
    data: null,
    error: {
      code,
      message,
      details,
    },
    meta: {
      contractVersion: CONTRACT_VERSION,
      timestamp: nowIso(),
    },
  };
}

function printJsonLine(obj) {
  process.stdout.write(JSON.stringify(obj) + "\n");
}

module.exports = {
  CONTRACT_VERSION,
  success,
  failure,
  printJsonLine,
};
