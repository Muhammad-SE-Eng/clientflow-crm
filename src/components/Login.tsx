"use client";
import Link from "next/link";
import { useState } from "react";
import { signIn } from "next-auth/react";
import { ArrowRight, Eye, EyeOff, LockKeyhole, Mail } from "lucide-react";
import { api, Brand, values } from "./shared";
export default function Login({ token }: { token?: string }) {
  const [register, set] = useState(!!token),
    [error, fail] = useState(""),
    [busy, wait] = useState(false),
    [show, toggle] = useState(false);
  return (
    <main className="login">
      <section>
        <Brand />
        <div className="panel">
          <h1>
            {register
              ? token
                ? "Join your team"
                : "Create your account"
              : "Welcome back"}
          </h1>
          <p className="muted mt-1 mb-6">
            {register
              ? token
                ? "Use the email address on your invitation."
                : "Set up your ClientFlow workspace."
              : "Sign in to your ClientFlow workspace."}
          </p>
          <form
            className="grid gap-4"
            onSubmit={async (e) => {
              e.preventDefault();
              wait(true);
              fail("");
              const data = values(e.currentTarget);
              try {
                if (register)
                  await api("/api/register", "POST", { ...data, token });
                const result = await signIn("credentials", {
                  redirect: false,
                  email: data.email,
                  password: data.password,
                });
                if (!result?.ok || result.error)
                  throw Error(
                    "Check your email and password or try again later.",
                  );
                if (register) location.replace("/");
                else location.reload();
              } catch (err) {
                fail((err as Error).message);
                wait(false);
              }
            }}
          >
            {register && (
              <>
                <label>
                  Full name
                  <input required name="name" autoComplete="name" />
                </label>
                {!token && (
                  <label>
                    Organization
                    <input required name="organization" />
                  </label>
                )}
              </>
            )}
            <label>
              Email address
              <span className="withIcon">
                <Mail size={17} />
                <input
                  type="email"
                  name="email"
                  autoComplete="email"
                  placeholder="you@company.com"
                  required
                />
              </span>
            </label>
            <label>
              Password
              <span className="withIcon">
                <LockKeyhole size={17} />
                <input
                  name="password"
                  autoComplete={register ? "new-password" : "current-password"}
                  placeholder={
                    register ? "At least 12 characters" : "Enter your password"
                  }
                  type={show ? "text" : "password"}
                  required
                  minLength={register ? 12 : 1}
                />
                <button
                  type="button"
                  className="plain"
                  aria-label="Show or hide password"
                  onClick={() => toggle(!show)}
                >
                  {show ? <EyeOff size={17} /> : <Eye size={17} />}
                </button>
              </span>
            </label>
            {error && (
              <p role="alert" className="error">
                {error}
              </p>
            )}
            <button disabled={busy} className="primary mt-1">
              {busy ? "Please wait…" : register ? "Create account" : "Sign in"}
              <ArrowRight size={17} />
            </button>
          </form>
          {!token && !register && (
            <Link className="btn w-full mt-3" href="/?demo=1">
              Try Live Demo <ArrowRight size={17} />
            </Link>
          )}
          <div className="text-center mt-6 muted">
            {register ? "Already have an account?" : "New to ClientFlow?"}{" "}
            <button
              className="link"
              onClick={() => {
                set(!register);
                fail("");
              }}
            >
              {register ? "Sign in" : "Create account"}
            </button>
          </div>
        </div>
      </section>
    </main>
  );
}
