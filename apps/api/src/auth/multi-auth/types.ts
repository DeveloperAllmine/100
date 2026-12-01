// Multi Auth server SDK 2.8.0 — copied from sdk-server/src/types.ts by scripts/sync-public-sdk.sh; don't edit here
export interface SDKUser {
    id: string;
    /** null for accounts made by phone sign-in until the user adds an email (changeEmail) */
    email: string | null;
    /** Verified phone number in E.164 (+905551112233), a way to sign in; null when none */
    phone: string | null;
    name?: string;
    /** Avatar URL (set from the dashboard), null when none */
    image: string | null;
    organizationId: string;
    projectId: string;
    isEmailVerified: boolean;
    /** BCP 47 language, e.g. "tr", "pt-BR" (see getLocales()). Emails to the user are sent in it. */
    locale: string | null;
    /** Keys of the project roles given to the user (defined in the dashboard), e.g. ["admin"] */
    roles: string[];
    twoFactorEnabled: boolean;
    /** Provider accounts linked to the user (sign-in with them works), e.g. [{ provider: "google", linkedAt }] */
    providers: LinkedProvider[];
    /**
     * Set when a project admin signed in as this user from the dashboard (support). Show a banner; the session
     * ends at `expiresAt` (at most 1 hour). null for the user's own sessions.
     */
    impersonated: Impersonation | null;
    /** Only returned by getSession() and updateProfile() */
    lastLoginAt?: string;
    createdAt?: string;
}

export interface LinkedProvider {
    provider: OAuthProvider;
    linkedAt: string;
}

export interface Impersonation {
    /** The dashboard user who signed in as this user */
    by: { id: string; email: string };
    /** Why, as the admin entered it */
    reason: string;
    expiresAt: string;
}

/** "google", "github", "apple", "facebook", or the id of one of the project's OIDC providers (e.g. "okta") */
export type OAuthProvider = "google" | "github" | "apple" | "facebook" | (string & {});

/** A sign-in provider the project has enabled (getProviders) */
export interface ProviderInfo {
    id: OAuthProvider;
    /** Button label, e.g. "Google" or "Acme SSO" */
    name: string;
    type: "oauth" | "oidc";
}

/** handleRedirect() after linkProvider(): the provider was linked to the signed-in user */
export interface LinkedResponse {
    success: true;
    linked: OAuthProvider;
    user: SDKUser;
}

export interface Tokens {
    accessToken: string;
    refreshToken: string;
    /**
     * Server mode: marks this device as one the user signed in from before, so it can still sign in while the
     * account is paused after a password-guessing attack (the browser equivalent is an httpOnly cookie). It names
     * the device, not the session, so it outlives sign-out: then the stored value has empty access/refresh tokens.
     */
    deviceToken?: string;
}

/**
 * Where server-side clients keep tokens: one storage per user (per browser of your app), e.g. backed by your own
 * session store. Methods may be sync or async. After sign-out `set()` is called with only `deviceToken` (empty
 * access/refresh tokens) instead of `clear()`, so keep that value: it is what lets the user back in during a pause.
 */
export interface TokenStorage {
    get(): Tokens | null | Promise<Tokens | null>;
    set(tokens: Tokens): void | Promise<void>;
    clear(): void | Promise<void>;
}

export interface SDKClientConfig {
    /** `pk_live_…`/`pk_test_…` in browsers, `sk_…` on servers */
    apiKey: string;
    /** The Multi Auth platform: https://auth.freewillstudio.co */
    baseUrl: string;
    /**
     * Server/Node and React Native: tokens are kept here and sent as `Authorization: Bearer`. In React Native pass a
     * storage backed by the device keychain (e.g. expo-secure-store) so the user stays signed in across app restarts.
     * Defaults to in-memory storage outside browsers; in browsers the httpOnly cookies are used instead.
     */
    tokenStorage?: TokenStorage;
    /**
     * Server clients acting for one user (your backend, secret key): that user's IP address and browser. The auth
     * server then rate-limits, logs and lists sessions by the user instead of by your server's single address.
     * Ignored unless the key is a secret key.
     */
    endUser?: { ip?: string | null; userAgent?: string | null };
}

export interface RegisterRequest {
    email: string;
    /** 8–72 characters */
    password: string;
    name?: string;
    /** User's language. Defaults to the browser's Accept-Language, then the project's default language. */
    locale?: string;
}

export interface UpdateProfileRequest {
    /** null clears the name */
    name?: string | null;
    locale?: string;
}

export interface Locale {
    code: string;
    /** Native name, e.g. "Türkçe" */
    name: string;
    dir?: "rtl";
}

/** `requiresEmailVerification: true` is returned whether or not the email already exists */
export type RegisterResponse =
    | { success: true; requiresEmailVerification: true }
    | { success: true; requiresEmailVerification: false; user: SDKUser };

export interface LoginRequest {
    email: string;
    password: string;
}

export interface LoginResponse extends Tokens {
    success: true;
    user: SDKUser;
    /** Access token lifetime in seconds */
    expiresIn: number;
}

/**
 * Returned by login() / handleRedirect() instead of a session when the user has 2FA on.
 * Ask for the authenticator (or backup) code and call verifyTwoFactor({ challenge, code }) within expiresIn seconds.
 */
export interface TwoFactorChallenge {
    twoFactorRequired: true;
    challenge: string;
    expiresIn: number;
}

export interface TwoFactorSetup {
    /** Base32 secret for manual entry */
    secret: string;
    /** Render as a QR code for authenticator apps */
    otpauthUrl: string;
}

/** A signed-in device of the user */
export interface Session {
    id: string;
    /** The session this client is using */
    current: boolean;
    ip: string | null;
    userAgent: string | null;
    device: { type: string | null; os: string | null; browser: string | null };
    /** How the session was started: "password", "email_code", "phone", "passkey", a provider id, or "impersonation" (an admin) */
    method: string | null;
    createdAt: string;
    lastActivityAt: string;
    expiresAt: string;
}

/** A passkey on the user's account */
export interface Passkey {
    id: string;
    /** Defaults to the browser and OS it was added with, e.g. "Chrome on macOS" */
    name: string;
    /** "internal", "hybrid", "usb"… */
    transports: string[];
    createdAt: string;
    lastUsedAt: string | null;
}

/**
 * Server clients (secret key) only: where the end user's passkey ceremony happens. Browsers send their own Origin and
 * pass nothing.
 * - `origin`: the web page the user is on (forward the browser's Origin header); one of the project's allowed origins.
 * - `rpId`: a mobile app's passkey domain (native passkeys); the hostname of one of the project's allowed origins.
 */
export interface PasskeyContext {
    origin?: string;
    rpId?: string;
}

/** Result of verifyToken() on an app backend */
export type TokenVerification =
    | { active: true; user: SDKUser; sessionId: string; expiresAt: string }
    | { active: false };

/**
 * Result of verifyTokenLocally(). Only what the token itself says: valid signature, issuer, audience (this
 * project, this token type) and lifetime. It can't know about a session signed out or a user banned since the
 * token was issued; use verifyToken() when that matters.
 */
export type LocalTokenVerification =
    | {
          active: true;
          /** From the token's claims, as of when it was issued (app tokens: ≤5 minutes ago) */
          user: { id: string; email: string | null; organizationId: string; projectId: string; roles: string[] };
          /** Same id as verifyToken() and listSessions() report */
          sessionId: string;
          expiresAt: string;
      }
    | { active: false; reason: LocalTokenInvalidReason };

export type LocalTokenInvalidReason =
    | "malformed"
    | "unsupported_algorithm"
    | "unknown_key"
    | "invalid_signature"
    | "wrong_issuer"
    | "wrong_audience"
    | "expired"
    | "not_yet_valid";

export interface RefreshResponse extends Tokens {
    success: true;
    /** Access token lifetime in seconds */
    expiresIn: number;
    /** When the session ends unless refreshed again (sliding: 7 days idle, at most 30 days after sign-in) */
    sessionExpiresAt: string;
}

export type AuthEvent = "SIGNED_IN" | "SIGNED_OUT" | "TOKEN_REFRESHED" | "USER_UPDATED";

export type AuthStateListener = (event: AuthEvent, user: SDKUser | null) => void;
