import { useEffect, useRef, useState } from "react";
import { Link, Navigate, useLocation, useNavigate } from "react-router-dom";
import { registerAccount } from "../../api/auth";
import RequestStatus from "../../components/RequestStatus/RequestStatus";
import { useAuth } from "../../context/useAuth";
import "./AuthPage.css";

const MIN_PASSWORD_LENGTH = 12;

function getReturnPath(state) {
  const path = state?.returnTo;
  if (
    typeof path !== "string" ||
    !path.startsWith("/") ||
    path.startsWith("//") ||
    path.includes("\\") ||
    /^\/(login|register)(\/|[?#]|$)/i.test(path)
  ) {
    return "/account";
  }
  return path;
}

function getFormError(error, isRegistering) {
  if (error.status === 401) return "Incorrect email or password.";
  if (error.status === 409) return "An account with this email already exists.";
  if (error.status === 422) return "Check your email and password, then try again.";
  return isRegistering
    ? "Could not create your account. Try again."
    : "Could not log in. Try again.";
}

function AuthPanel({ title, children }) {
  return (
    <div className="page auth-page">
      <div className="container">
        <section className="auth-panel" aria-labelledby="auth-title">
          <h1 id="auth-title" className="page__title">{title}</h1>
          {children}
        </section>
      </div>
    </div>
  );
}

function AuthPage({ isRegistering = false }) {
  const location = useLocation();
  const navigate = useNavigate();
  const { token, user, signIn } = useAuth();
  const [error, setError] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const requestRef = useRef(null);
  const returnTo = getReturnPath(location.state);
  const registeredEmail = location.state?.registeredEmail;
  const title = isRegistering ? "Create an account" : "Log in";

  useEffect(() => () => requestRef.current?.abort(), []);

  async function handleSubmit(event) {
    event.preventDefault();
    if (requestRef.current) return;

    const fields = new FormData(event.currentTarget);
    const credentials = {
      email: String(fields.get("email")).trim(),
      password: String(fields.get("password")),
    };
    if (isRegistering && credentials.password !== fields.get("confirmPassword")) {
      setError("Passwords must match.");
      return;
    }

    const controller = new AbortController();
    const { signal } = controller;
    requestRef.current = controller;
    setError("");
    setSubmitting(true);

    try {
      if (isRegistering) {
        const account = await registerAccount(credentials, signal);
        if (!signal.aborted) {
          navigate("/login", {
            replace: true,
            state: { returnTo, registeredEmail: account.email },
          });
        }
      } else {
        await signIn(credentials, signal);
      }
    } catch (failure) {
      if (!signal.aborted) setError(getFormError(failure, isRegistering));
    } finally {
      requestRef.current = null;
      if (!signal.aborted) setSubmitting(false);
    }
  }

  if (token) return <Navigate to={user ? returnTo : "/account"} replace />;

  return (
    <AuthPanel title={title}>
      {registeredEmail && !isRegistering && (
        <p className="auth-panel__notice" role="status">
          Account created. Log in to continue.
        </p>
      )}
      <form className="auth-form" onSubmit={handleSubmit} aria-busy={submitting}>
        <label className="auth-form__field">
          Email
          <input
            type="email"
            name="email"
            autoComplete="username"
            defaultValue={registeredEmail}
            required
            disabled={submitting}
          />
        </label>
        <div className="auth-form__field">
          <label htmlFor="auth-password">Password</label>
          <input
            id="auth-password"
            type="password"
            name="password"
            autoComplete={isRegistering ? "new-password" : "current-password"}
            minLength={isRegistering ? MIN_PASSWORD_LENGTH : undefined}
            aria-describedby={isRegistering ? "password-requirements" : undefined}
            required
            disabled={submitting}
          />
          {isRegistering && (
            <small id="password-requirements">At least {MIN_PASSWORD_LENGTH} characters.</small>
          )}
        </div>
        {isRegistering && (
          <label className="auth-form__field">
            Confirm password
            <input
              type="password"
              name="confirmPassword"
              autoComplete="new-password"
              required
              disabled={submitting}
            />
          </label>
        )}
        {error && (
          <p className="auth-form__error" role="alert">{error}</p>
        )}
        <button
          className="auth-panel__button"
          type="submit"
          disabled={submitting}
        >
          {submitting ? "Please wait…" : title}
        </button>
      </form>
      <p className="auth-panel__switch">
        {isRegistering ? "Already have an account?" : "New to PawsStore?"}{" "}
        <Link
          to={isRegistering ? "/login" : "/register"}
          state={{ returnTo }}
        >
          {isRegistering ? "Log in" : "Create an account"}
        </Link>
      </p>
    </AuthPanel>
  );
}

export function AccountPage() {
  const { token, user, sessionError, retrySession, signOut } = useAuth();

  if (!token) return <Navigate to="/login" replace />;

  return (
    <AuthPanel title="Your account">
      {user ? (
        <dl className="auth-profile">
          <dt>Email</dt>
          <dd>{user.email}</dd>
          <dt>Role</dt>
          <dd>{user.role === "admin" ? "Administrator" : "Customer"}</dd>
        </dl>
      ) : (
        <RequestStatus
          message={sessionError ? "Could not verify your session." : "Checking your session…"}
          onRetry={sessionError ? retrySession : undefined}
        />
      )}
      {user?.role === "admin" && (
        <Link className="auth-panel__manage" to="/admin/products">
          Manage products
        </Link>
      )}
      <div className="auth-panel__actions">
        <button className="auth-panel__button" type="button" onClick={signOut}>
          Log out
        </button>
        <Link to="/">Back to shop</Link>
      </div>
    </AuthPanel>
  );
}

export default AuthPage;
