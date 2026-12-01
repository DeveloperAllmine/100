// Multi Auth app SDK 1.1.0 — copied from sdk-app/src/types.ts by scripts/sync-public-sdk.sh; don't edit here
/**
 * Types of the standard auth API that an app's own backend exposes under `<api>/auth/*` (built with the Multi Auth
 * server SDK, see docs/backend-nestjs.md and docs/backend-nextjs-api.md). The App SDK talks only to that backend.
 */

export interface User {
    id: string;
    /** null for accounts made by phone sign-in until the user adds an email */
    email: string | null;
    /** Verified phone number in E.164 (+905551112233), a way to sign in; null when none */
    phone: string | null;
    name?: string;
    /** Avatar URL (set from the dashboard), null when none */
    image: string | null;
    organizationId: string;
    projectId: string;
    isEmailVerified: boolean;
    /** BCP 47, e.g. "tr", "pt-BR" */
    locale: string | null;
    /** Project roles given in the dashboard, e.g. ["admin"] */
    roles: string[];
    twoFactorEnabled: boolean;
    /** Linked social accounts, e.g. [{ provider: "google", linkedAt }] */
    providers: { provider: string; linkedAt: string }[];
    /** Set while a dashboard admin is signed in as this user (support): show a banner */
    impersonated: { by: { id: string; email: string }; reason: string; expiresAt: string } | null;
    lastLoginAt?: string;
    createdAt?: string;
}

/** Tokens of token mode (mobile apps). Web apps never see them: the backend keeps them in httpOnly cookies. */
export interface Tokens {
    accessToken: string;
    refreshToken: string;
    /** Marks this device as one the user signed in from before (kept after sign-out) */
    deviceToken?: string;
}

/** Where token mode keeps the tokens, e.g. expo-secure-store. Methods may be sync or async. */
export interface TokenStorage {
    get(): Tokens | null | Promise<Tokens | null>;
    set(tokens: Tokens): void | Promise<void>;
    clear(): void | Promise<void>;
}

export interface AppAuthConfig {
    /** Your backend's API base URL; the auth endpoints are at `${baseUrl}/auth/…`. Its public https address, or /api for Next.js API routes in the same app */
    baseUrl: string;
    /**
     * "cookie" (default in browsers): the backend keeps the session in httpOnly cookies, nothing in JS.
     * "token" (default elsewhere: React Native, Node): tokens come back in responses and are kept in `tokenStorage`.
     */
    mode?: "cookie" | "token";
    /** Token mode: where tokens are kept (default: memory, lost on restart). Use the keychain on mobile. */
    tokenStorage?: TokenStorage;
    /**
     * React Native: native passkeys (browsers need nothing here). `rpId` is the app's passkey domain (associated
     * domain / Digital Asset Links), the hostname of one of the project's allowed origins; `create`/`get` run the
     * platform's passkey API with WebAuthn JSON in and out, e.g. react-native-passkey:
     * `{ rpId: "example.com", create: (o) => Passkey.create(o), get: (o) => Passkey.get(o) }`.
     */
    passkey?: NativePasskeys;
}

export interface NativePasskeys {
    rpId: string;
    create(options: any): Promise<any>;
    get(options: any): Promise<any>;
}

export interface Passkey {
    id: string;
    /** Defaults to the device's browser and OS, e.g. "Chrome on macOS" */
    name: string;
    /** "internal", "hybrid", "usb"… */
    transports: string[];
    createdAt: string;
    lastUsedAt: string | null;
}

/** Returned instead of a session when the user has 2FA on: ask for the code, then verifyTwoFactor() */
export interface TwoFactorChallenge {
    status: "two_factor_required";
    challenge: string;
    expiresIn: number;
}

export interface SignedIn {
    status: "signed_in";
    user: User;
}

export type SignInResult = SignedIn | TwoFactorChallenge;

export interface Provider {
    id: string;
    /** Button label, e.g. "Google" */
    name: string;
    type: "oauth" | "oidc";
}

export interface Session {
    id: string;
    current: boolean;
    ip: string | null;
    userAgent: string | null;
    device: { type: string | null; os: string | null; browser: string | null };
    /** "password", "email_code", "phone", "passkey", a provider id, "impersonation" */
    method: string | null;
    createdAt: string;
    lastActivityAt: string;
    expiresAt: string;
}

export type AuthEvent = "SIGNED_IN" | "SIGNED_OUT" | "USER_UPDATED";
export type AuthStateListener = (event: AuthEvent, user: User | null) => void;
