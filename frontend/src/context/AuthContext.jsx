import { useCallback, useEffect, useState } from "react";
import { getCurrentUser, loginAccount } from "../api/auth";
import { AuthContext } from "./useAuth";

const STORAGE_KEY = "pawsstore-access-token";
const SIGNED_OUT = { token: null, user: null, error: false };
const MAX_TIMEOUT_MS = 2_147_483_647;

function getTokenExpiry(token) {
  try {
    const payload = token.split(".")[1].replaceAll("-", "+").replaceAll("_", "/");
    const { exp } = JSON.parse(atob(payload));
    return Number.isFinite(exp) ? exp * 1000 : 0;
  } catch {
    return 0;
  }
}

function restoreSession() {
  try {
    const token = sessionStorage.getItem(STORAGE_KEY);
    if (token && getTokenExpiry(token) > Date.now()) {
      return { ...SIGNED_OUT, token };
    }
  } catch {
    // Auth can run in memory if browser storage is unavailable.
  }
  return SIGNED_OUT;
}

export function AuthProvider({ children }) {
  const [session, setSession] = useState(restoreSession);
  const [verificationAttempt, setVerificationAttempt] = useState(0);
  const { token, user, error } = session;

  useEffect(() => {
    try {
      if (token) sessionStorage.setItem(STORAGE_KEY, token);
      else sessionStorage.removeItem(STORAGE_KEY);
    } catch {
      // The current tab can keep using the in-memory token.
    }
  }, [token]);

  useEffect(() => {
    if (!token || user) return;

    const controller = new AbortController();
    const { signal } = controller;
    getCurrentUser(token, signal)
      .then((profile) => {
        if (!signal.aborted) {
          setSession((current) =>
            current.token === token ? { token, user: profile, error: false } : current,
          );
        }
      })
      .catch((failure) => {
        if (signal.aborted) return;
        const failedSession =
          failure.status === 401 ? SIGNED_OUT : { ...SIGNED_OUT, token, error: true };
        setSession((current) => current.token === token ? failedSession : current);
      });

    return () => controller.abort();
  }, [token, user, verificationAttempt]);

  useEffect(() => {
    if (!token) return;

    // Expiry controls UI timing only. FastAPI checks the token and role.
    const expiresAt = getTokenExpiry(token);
    let timer;
    function endExpiredSession() {
      const remaining = expiresAt - Date.now();
      if (remaining <= 0) {
        setSession((current) => (current.token === token ? SIGNED_OUT : current));
      } else {
        timer = setTimeout(endExpiredSession, Math.min(remaining, MAX_TIMEOUT_MS));
      }
    }
    const delay = Math.max(0, Math.min(expiresAt - Date.now(), MAX_TIMEOUT_MS));
    timer = setTimeout(endExpiredSession, delay);
    return () => clearTimeout(timer);
  }, [token]);

  async function signIn(credentials, signal) {
    const { access_token: nextToken } = await loginAccount(credentials, signal);
    const profile = await getCurrentUser(nextToken, signal);
    if (!signal?.aborted) setSession({ token: nextToken, user: profile, error: false });
  }

  function signOut() {
    setSession(SIGNED_OUT);
  }

  const invalidateSession = useCallback((expiredToken) => {
    setSession((current) => (current.token === expiredToken ? SIGNED_OUT : current));
  }, []);

  function retrySession() {
    setSession((current) => ({ ...current, error: false }));
    setVerificationAttempt((attempt) => attempt + 1);
  }

  return (
    <AuthContext.Provider
      value={{ token, user, sessionError: error, signIn, signOut, retrySession, invalidateSession }}
    >
      {children}
    </AuthContext.Provider>
  );
}
