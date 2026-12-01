import { requestJson } from "./client";

export function registerAccount(credentials, signal) {
  return requestJson("/api/auth/register", {
    method: "POST",
    body: credentials,
    signal,
  });
}

export function loginAccount(credentials, signal) {
  return requestJson("/api/auth/login", {
    method: "POST",
    body: credentials,
    signal,
  });
}

export function getCurrentUser(token, signal) {
  return requestJson("/api/auth/me", { token, signal });
}
