// Multi Auth server SDK 2.8.0 — copied from sdk-server/src/client.ts by scripts/sync-public-sdk.sh; don't edit here
import type {
    AuthEvent,
    AuthStateListener,
    Locale,
    LocalTokenInvalidReason,
    LocalTokenVerification,
    LoginRequest,
    LinkedResponse,
    LoginResponse,
    OAuthProvider,
    Passkey,
    PasskeyContext,
    ProviderInfo,
    RefreshResponse,
    RegisterRequest,
    RegisterResponse,
    SDKClientConfig,
    SDKUser,
    TokenStorage,
    Tokens,
    Session,
    TokenVerification,
    TwoFactorChallenge,
    TwoFactorSetup,
    UpdateProfileRequest,
} from "./types.js";

/** Codes the API (and the SDK itself) put on errors. Unknown codes are passed through as-is. */
export type AuthErrorCode =
    | "INVALID_CREDENTIALS"
    | "TOO_MANY_ATTEMPTS"
    | "ACCOUNT_DISABLED"
    | "EMAIL_NOT_VERIFIED"
    | "EMAIL_TAKEN"
    | "INVALID_TOKEN"
    | "NOT_CONFIGURED"
    | "VALIDATION_ERROR"
    | "NETWORK_ERROR"
    | "NOT_SIGNED_IN"
    | "UNSUPPORTED_LOCALE"
    | "SECRET_KEY_REQUIRED"
    // password policy, account changes, email code sign-in
    | "WEAK_PASSWORD"
    | "BREACHED_PASSWORD"
    | "SAME_EMAIL"
    | "INVALID_CODE"
    | "VERIFICATION_REQUIRED"
    | "TWO_FACTOR_REQUIRED"
    // two-factor authentication
    | "INVALID_2FA_CODE"
    | "CHALLENGE_EXPIRED"
    | "REAUTH_REQUIRED"
    | "2FA_NOT_STARTED"
    | "2FA_NOT_ENABLED"
    | "2FA_ALREADY_ENABLED"
    // social login (from ?sdk_error=…)
    | "PROVIDER_NOT_ENABLED"
    | "ACCESS_DENIED"
    | "OAUTH_FAILED"
    // passkeys
    | "PASSKEY_NOT_SUPPORTED"
    | "PASSKEY_CANCELLED"
    | "PASSKEY_EXISTS"
    | "PASSKEY_LIMIT"
    | "INVALID_PASSKEY"
    | "PASSKEY_FAILED"
    | "ORIGIN_REQUIRED"
    | "ORIGIN_NOT_ALLOWED"
    | "EMAIL_DOMAIN_NOT_ALLOWED"
    // linked accounts
    | "PROVIDER_ALREADY_LINKED"
    | "SESSION_MISMATCH"
    | "LAST_SIGN_IN_METHOD"
    | "NOT_LINKED"
    // phone sign-in, mobile and native sign-in
    | "INVALID_PHONE"
    | "PHONE_TAKEN"
    | "SAME_PHONE"
    | "SMS_FAILED"
    | "REDIRECT_NOT_ALLOWED"
    | "TEST_MODE_RESTRICTED"
    // a dashboard admin is signed in as the user
    | "IMPERSONATION_FORBIDDEN"
    | (string & {});

export class AuthError extends Error {
    /** HTTP status, or 0 when there was no HTTP response (network failure, social login redirect error) */
    readonly status: number;
    readonly code?: AuthErrorCode;

    constructor(message: string, status: number, code?: AuthErrorCode) {
        super(message);
        this.name = "AuthError";
        this.status = status;
        this.code = code;
    }
}

const REDIRECT_ERRORS: Record<string, string> = {
    provider_not_enabled: "This sign-in method isn't enabled for this app",
    access_denied: "Sign-in was cancelled",
    oauth_failed: "Sign-in with the provider failed. Please try again.",
    email_not_verified: "Your email address isn't verified with this provider",
    redirect_not_allowed: "This app's return address isn't allowed for this project",
    account_disabled: "This account has been disabled",
    email_domain_not_allowed: "This app doesn't allow sign-ins from your email domain",
    provider_already_linked: "That account is already linked to another user, or you already linked one from this provider",
    session_mismatch: "Linking must be finished in the browser that started it. Try again.",
    test_mode_restricted: "This account isn't on this project's test allowlist",
};

/** In-memory token storage (the server default). Holds one session; create one client per user/request. */
export const memoryStorage = (): TokenStorage => {
    let tokens: Tokens | null = null;
    return {
        get: () => tokens,
        set: (value) => { tokens = value; },
        clear: () => { tokens = null; },
    };
};

// ---- Local token verification (JWKS) ------------------------------------------
// Module-level, not per client: servers create one client per request, the keys are the same for all of them.

const TOKEN_ISSUER = "multi-auth";
const TOKEN_AUDIENCE = { app: "multi-auth-app", access: "multi-auth-sdk" } as const;
const CLOCK_SKEW_SECONDS = 30;
const JWKS_REFETCH_COOLDOWN_MS = 10_000; // at most one refetch per 10 s for tokens naming an unknown key

type Jwks = { keys: Map<string, Promise<CryptoKey>>; fetchedAt: number; freshUntil: number };
const jwksCache = new Map<string, Jwks>();
const jwksLoading = new Map<string, Promise<Jwks>>();
const projectIds = new Map<string, Promise<{ projectId: string; environment: "live" | "test" }>>();

const fromBase64Url = (value: string) =>
    Uint8Array.from(atob(value.replace(/-/g, "+").replace(/_/g, "/")), (c) => c.charCodeAt(0));

const fetchJwks = (baseUrl: string): Promise<Jwks> => {
    let loading = jwksLoading.get(baseUrl);
    if (loading) return loading;
    loading = (async () => {
        const subtle = globalThis.crypto?.subtle;
        if (!subtle) throw new Error("verifyTokenLocally needs WebCrypto (globalThis.crypto.subtle): Node 20+, Bun, Deno or a browser");
        let response: Response;
        try {
            response = await fetch(`${baseUrl}/api/sdk/jwks.json`);
        } catch {
            throw new AuthError("Could not reach the auth server", 0, "NETWORK_ERROR");
        }
        if (!response.ok) throw new AuthError(`Could not load the signing keys (${response.status})`, response.status);
        const { keys = [] } = (await response.json()) as { keys?: (JsonWebKey & { kid?: string })[] };
        const maxAge = Number(/max-age=(\d+)/.exec(response.headers.get("cache-control") ?? "")?.[1] ?? 300);
        const jwks: Jwks = { keys: new Map(), fetchedAt: Date.now(), freshUntil: Date.now() + maxAge * 1000 };
        for (const jwk of keys) {
            if (jwk.kid && jwk.kty === "EC" && jwk.crv === "P-256") {
                jwks.keys.set(jwk.kid, subtle.importKey("jwk", jwk, { name: "ECDSA", namedCurve: "P-256" }, false, ["verify"]));
            }
        }
        jwksCache.set(baseUrl, jwks);
        return jwks;
    })().finally(() => jwksLoading.delete(baseUrl));
    jwksLoading.set(baseUrl, loading);
    return loading;
};

/** Public key `kid` of the auth server at baseUrl, or undefined when it doesn't publish one */
const jwksKey = async (baseUrl: string, kid: string): Promise<CryptoKey | undefined> => {
    let jwks = jwksCache.get(baseUrl);
    const now = Date.now();
    if (!jwks || now > jwks.freshUntil || (!jwks.keys.has(kid) && now - jwks.fetchedAt > JWKS_REFETCH_COOLDOWN_MS)) {
        const stale = jwks;
        jwks = await fetchJwks(baseUrl).catch((error) => {
            if (!stale) throw error;
            // Auth server unreachable: keep using the keys we have (a key is only unpublished after its tokens
            // expired) and try again after the cooldown
            stale.fetchedAt = now;
            stale.freshUntil = now + JWKS_REFETCH_COOLDOWN_MS;
            return stale;
        });
    }
    return jwks.keys.get(kid)?.catch(() => undefined);
};

export class SDKClient {
    private readonly apiKey: string;
    private readonly baseUrl: string;
    private readonly endUser?: SDKClientConfig["endUser"];
    /** Set in server mode (Bearer tokens); undefined in browsers, where the httpOnly cookies carry the session */
    private readonly storage?: TokenStorage;
    private readonly listeners = new Set<AuthStateListener>();
    private refreshing: Promise<RefreshResponse> | null = null;
    /** undefined = not known yet; null = signed out (so SIGNED_OUT fires once per sign-out, not on every failed refresh) */
    private user: SDKUser | null | undefined = undefined;
    private readonly browser: boolean;
    /** Tells this app's other tabs about sign-in/out (browser only) */
    private readonly channel?: BroadcastChannel;
    private refreshTimer?: ReturnType<typeof setTimeout>;
    private refreshDueAt = 0;
    private appToken: { token: string; expiresAt: number } | null = null;

    /** The secret of the provider sign-in started with startProviderSignIn(), sent with the code in handleRedirect() */
    private pendingFlowSecret: string | null = null;

    constructor(config: SDKClientConfig) {
        if (!config.apiKey) throw new Error("apiKey is required");
        if (!config.baseUrl) throw new Error("baseUrl is required");
        // React Native defines `window` too (but no `document`) and has no cookies to rely on: it is a token client
        const reactNative = (typeof navigator !== "undefined" && (navigator as { product?: string }).product === "ReactNative") ||
            (typeof window !== "undefined" && typeof document === "undefined");
        const browser = typeof window !== "undefined" && !reactNative;
        if ((browser || reactNative) && config.apiKey.startsWith("sk_")) {
            throw new Error("Secret keys (sk_…) must never be used in a browser or mobile app. Use a publishable key (pk_…).");
        }
        this.apiKey = config.apiKey;
        this.baseUrl = config.baseUrl.replace(/\/+$/, "");
        this.endUser = config.endUser;
        this.storage = config.tokenStorage ?? (browser ? undefined : memoryStorage());
        this.browser = browser;

        if (browser && typeof BroadcastChannel !== "undefined") {
            this.channel = new BroadcastChannel(`multi-auth:${this.baseUrl}:${this.apiKey.slice(0, 12)}`);
            (this.channel as { unref?: () => void }).unref?.(); // never keep a Node/SSR process alive
            this.channel.onmessage = (event) => {
                if (event.data === "SIGNED_OUT") void this.signedOut(false);
                if (event.data === "SIGNED_IN") void this.getSession().then((user) => { if (user) this.emit("SIGNED_IN"); });
            };
        }
        if (browser && typeof document !== "undefined") {
            // Timers sleep in background tabs: when the tab comes back after the refresh was due, do it now
            document.addEventListener("visibilitychange", () => {
                if (document.visibilityState === "visible" && this.refreshDueAt && Date.now() >= this.refreshDueAt) {
                    this.refresh().catch(() => {});
                }
            });
        }
    }

    // ---- Email + password -------------------------------------------------

    register(body: RegisterRequest): Promise<RegisterResponse> {
        return this.request("/register", { body });
    }

    /**
     * Passwordless sign-up (project needs email-code sign-in on): emails a 6-digit code, no verification link.
     * Finish with signInWithEmailCode, which also marks the email verified. Same answer if the email is taken.
     */
    registerWithEmailCode(body: Omit<RegisterRequest, "password">): Promise<{ success: true; requiresEmailCode: true }> {
        return this.request("/register", { body });
    }

    /** Signs in, or returns a TwoFactorChallenge when the user has 2FA on (finish with verifyTwoFactor). */
    async login(body: LoginRequest): Promise<LoginResponse | TwoFactorChallenge> {
        const deviceToken = (await this.storage?.get())?.deviceToken; // server mode: this device signed in before
        return this.signedInOrChallenge(await this.request<LoginResponse | TwoFactorChallenge>("/login", { body, deviceToken }));
    }

    /** Second sign-in step for 2FA users: a 6-digit authenticator code or a backup code */
    async verifyTwoFactor(body: { challenge: string; code: string }): Promise<LoginResponse> {
        return this.signedIn(await this.request<LoginResponse>("/2fa/verify", { body }));
    }

    // ---- Two-factor authentication (signed-in user) ------------------------

    /**
     * Step 1: a new authenticator secret; show `otpauthUrl` as a QR code. Requires a sign-in from the last
     * 15 minutes (AuthError REAUTH_REQUIRED otherwise).
     */
    setupTwoFactor(): Promise<TwoFactorSetup> {
        return this.authed("/2fa/setup", undefined);
    }

    /** Step 2: the first code from the app turns 2FA on. Returns 10 one-time backup codes; show them once. */
    async enableTwoFactor(code: string): Promise<{ backupCodes: string[] }> {
        const result = await this.authed<{ backupCodes: string[] }>("/2fa/enable", { code });
        if (this.user) this.user = { ...this.user, twoFactorEnabled: true };
        this.emit("USER_UPDATED");
        return result;
    }

    /** Turns 2FA off with a current authenticator code or a backup code */
    async disableTwoFactor(code: string): Promise<void> {
        await this.authed("/2fa/disable", { code });
        if (this.user) this.user = { ...this.user, twoFactorEnabled: false };
        this.emit("USER_UPDATED");
    }

    /** New backup codes (the old ones stop working). Needs a current authenticator code. */
    regenerateBackupCodes(code: string): Promise<{ backupCodes: string[] }> {
        return this.authed("/2fa/backup-codes", { code });
    }

    /** Revokes the session on the server and clears local state. Never throws for an already-ended session. */
    async logout(): Promise<void> {
        const tokens = await this.tokens();
        try {
            await this.request("/logout", { token: tokens?.refreshToken ?? tokens?.accessToken });
        } finally {
            await this.signedOut();
        }
    }

    /** Current user, or null when signed out. Refreshes the access token once if it expired. */
    async getSession(): Promise<SDKUser | null> {
        if (this.storage && !(await this.tokens())) return null;
        try {
            this.user = await this.withRefresh(async () => {
                const tokens = await this.tokens();
                return (await this.request<{ user: SDKUser }>("/me", { method: "GET", token: tokens?.accessToken })).user;
            });
            return this.user;
        } catch (error) {
            if (error instanceof AuthError && error.status === 401) return null;
            throw error;
        }
    }

    // ---- Account (signed-in user) --------------------------------------------

    /**
     * Changes the password (needs the current one). Other devices are signed out; this one stays signed in.
     * WEAK_PASSWORD / BREACHED_PASSWORD when the project's password policy refuses the new one.
     */
    async changePassword(body: { currentPassword: string; newPassword: string }): Promise<{ signedOutSessions: number }> {
        return this.authed("/password", body);
    }

    /**
     * Emails a confirmation link to the new address; the email changes (or is added, for phone sign-in accounts)
     * once it's clicked. Needs the password; accounts without one (social or phone sign-in) need a sign-in from
     * the last 15 minutes instead (REAUTH_REQUIRED).
     */
    async changeEmail(body: { newEmail: string; password?: string }): Promise<void> {
        await this.authed("/email", body);
    }

    /** Finishes an email change from your own page, if the link points to it with ?token= */
    confirmEmailChange(token: string): Promise<{ success: true }> {
        return this.request("/email/confirm", { body: { token } });
    }

    /**
     * Emails a 6-digit code that confirms deleting the account. For users without a password (Google/GitHub
     * only); everyone else can confirm with their password instead.
     */
    async requestAccountDeletionCode(): Promise<void> {
        await this.authed("/me/delete-code", undefined);
    }

    /**
     * Permanently deletes the account. It can't be undone, so it always needs proof: the password, or the code
     * from requestAccountDeletionCode() — plus `twoFactorCode` (authenticator or backup code) when 2FA is on.
     * Errors: VERIFICATION_REQUIRED, INVALID_CREDENTIALS, INVALID_CODE, TWO_FACTOR_REQUIRED, INVALID_2FA_CODE.
     * Signs this client out.
     */
    async deleteAccount(body: { password: string; twoFactorCode?: string } | { code: string; twoFactorCode?: string }): Promise<void> {
        await this.withRefresh(async () => {
            const tokens = await this.tokens();
            return this.request("/me", { method: "DELETE", body, token: tokens?.accessToken });
        });
        await this.signedOut();
    }

    // ---- Sign-in with an email code ------------------------------------------

    /** Emails a 6-digit sign-in code (if the project allows it). USER_NOT_FOUND (404) when the email has no account. */
    sendEmailCode(email: string): Promise<{ success: true }> {
        return this.request("/login/email-code", { body: { email } });
    }

    /** Signs in with the emailed code, or returns a TwoFactorChallenge when the user has 2FA on */
    async signInWithEmailCode(body: { email: string; code: string }): Promise<LoginResponse | TwoFactorChallenge> {
        return this.signedInOrChallenge(await this.request<LoginResponse | TwoFactorChallenge>("/login/email-code/verify", { body }));
    }

    // ---- Sign-in with a phone number (SMS code) ----------------------------------

    /**
     * Texts a 6-digit sign-in code (if the project allows phone sign-in). `phone` in international format
     * (+905551112233; spaces, dashes and brackets are fine). INVALID_PHONE, NOT_CONFIGURED, TOO_MANY_ATTEMPTS.
     */
    sendPhoneCode(phone: string, options: { locale?: string } = {}): Promise<{ success: true; expiresIn: number }> {
        return this.request("/login/phone", { body: { phone, locale: options.locale } });
    }

    /**
     * Signs in with the texted code, or returns a TwoFactorChallenge when the user has 2FA on. A number without an
     * account gets one (no email, no password); `name` and `locale` are used for it.
     */
    async signInWithPhone(body: { phone: string; code: string; name?: string; locale?: string }): Promise<LoginResponse | TwoFactorChallenge> {
        return this.signedInOrChallenge(await this.request<LoginResponse | TwoFactorChallenge>("/login/phone/verify", { body }));
    }

    /**
     * Adds or changes the signed-in user's phone number, step 1: texts a code to it. Needs a sign-in from the last
     * 15 minutes (REAUTH_REQUIRED). PHONE_TAKEN when another account has it.
     */
    async addPhone(phone: string): Promise<{ success: true; expiresIn: number }> {
        return this.authed("/me/phone", { phone });
    }

    /** Step 2: the texted code saves the number (a way to sign in from now on). Emits USER_UPDATED. */
    async verifyPhone(body: { phone: string; code: string }): Promise<SDKUser> {
        this.user = (await this.authed<{ user: SDKUser }>("/me/phone/verify", body)).user;
        this.emit("USER_UPDATED");
        return this.user;
    }

    /** Removes the phone number. Refused with LAST_SIGN_IN_METHOD when the user would have no way left to sign in. */
    async removePhone(): Promise<void> {
        await this.withRefresh(async () => {
            const tokens = await this.tokens();
            return this.request("/me/phone", { method: "DELETE", token: tokens?.accessToken });
        });
        if (this.user) this.user = { ...this.user, phone: null };
        this.emit("USER_UPDATED");
    }

    // ---- Passkeys (WebAuthn) ------------------------------------------------------
    // Browsers: registerPasskey() / signInWithPasskey() run the whole ceremony. Servers (secret key) run the two
    // steps around the user's browser or device themselves, naming where it happens (PasskeyContext).

    /** True when this browser can create and use passkeys */
    isPasskeySupported(): boolean {
        return typeof window !== "undefined" && typeof window.PublicKeyCredential === "function" && !!navigator.credentials;
    }

    /**
     * Adds a passkey to the signed-in user's account (the browser asks for fingerprint, face or device PIN).
     * Needs a sign-in from the last 15 minutes (REAUTH_REQUIRED) and the project's Passkeys setting (NOT_CONFIGURED).
     * `name` defaults to the browser and OS, e.g. "Chrome on macOS".
     */
    async registerPasskey(options: { name?: string } = {}): Promise<Passkey> {
        this.requirePasskeys();
        const json = await this.getPasskeyRegistrationOptions();
        const credential = (await this.webauthn(() => navigator.credentials.create({
            publicKey: {
                ...json,
                challenge: fromBase64url(json.challenge),
                user: { ...json.user, id: fromBase64url(json.user.id) },
                excludeCredentials: (json.excludeCredentials ?? []).map(descriptor),
            } as PublicKeyCredentialCreationOptions,
        }))) as PublicKeyCredential;
        const response = credential.response as AuthenticatorAttestationResponse;
        const body = {
            response: {
                ...credentialJSON(credential),
                response: {
                    clientDataJSON: toBase64url(response.clientDataJSON),
                    attestationObject: toBase64url(response.attestationObject),
                    transports: response.getTransports?.() ?? [],
                },
            },
            name: options.name,
        };
        return this.verifyPasskeyRegistration(body);
    }

    /**
     * Signs in with a passkey. Without `email` the browser offers every passkey the user has for this site; with
     * it, only that account's. No 2FA step: a passkey already needs the device plus fingerprint/face/PIN.
     */
    async signInWithPasskey(options: { email?: string } = {}): Promise<LoginResponse> {
        this.requirePasskeys();
        const json = await this.getPasskeySignInOptions({ email: options.email });
        const credential = (await this.webauthn(() => navigator.credentials.get({
            publicKey: {
                ...json,
                challenge: fromBase64url(json.challenge),
                allowCredentials: (json.allowCredentials ?? []).map(descriptor),
            } as PublicKeyCredentialRequestOptions,
        }))) as PublicKeyCredential;
        const response = credential.response as AuthenticatorAssertionResponse;
        const body = {
            response: {
                ...credentialJSON(credential),
                response: {
                    clientDataJSON: toBase64url(response.clientDataJSON),
                    authenticatorData: toBase64url(response.authenticatorData),
                    signature: toBase64url(response.signature),
                    userHandle: response.userHandle ? toBase64url(response.userHandle) : undefined,
                },
            },
        };
        return this.verifyPasskeySignIn(body);
    }

    /**
     * Adding a passkey, step 1 (servers; browsers use registerPasskey): WebAuthn options (JSON, base64url) for the
     * user's navigator.credentials.create() or native passkey API. Signed-in user, sign-in within 15 minutes.
     */
    getPasskeyRegistrationOptions(context: PasskeyContext = {}): Promise<Record<string, any>> {
        return this.authed("/passkeys/register/options", context);
    }

    /** Adding a passkey, step 2: the authenticator's answer (WebAuthn JSON). `name` defaults to the end user's browser and OS. */
    async verifyPasskeyRegistration(body: { response: Record<string, any>; name?: string } & PasskeyContext): Promise<Passkey> {
        return (await this.authed<{ passkey: Passkey }>("/passkeys/register/verify", body)).passkey;
    }

    /** Passkey sign-in, step 1 (servers; browsers use signInWithPasskey): options for navigator.credentials.get(). `email` allows only that account's passkeys. */
    getPasskeySignInOptions(body: { email?: string } & PasskeyContext = {}): Promise<Record<string, any>> {
        return this.request("/passkeys/login/options", { body });
    }

    /** Passkey sign-in, step 2: the signed challenge (WebAuthn JSON). A session, never a TwoFactorChallenge. */
    async verifyPasskeySignIn(body: { response: Record<string, any> } & PasskeyContext): Promise<LoginResponse> {
        return this.signedIn(await this.request<LoginResponse>("/passkeys/login/verify", { body }));
    }

    /** The signed-in user's passkeys, newest first */
    async listPasskeys(): Promise<Passkey[]> {
        return (await this.withRefresh(async () => {
            const tokens = await this.tokens();
            return this.request<{ passkeys: Passkey[] }>("/passkeys", { method: "GET", token: tokens?.accessToken });
        })).passkeys;
    }

    async renamePasskey(id: string, name: string): Promise<Passkey> {
        return (await this.withRefresh(async () => {
            const tokens = await this.tokens();
            return this.request<{ passkey: Passkey }>(`/passkeys/${encodeURIComponent(id)}`, { method: "PATCH", body: { name }, token: tokens?.accessToken });
        })).passkey;
    }

    /** Removes a passkey from the account (the device may keep listing it until the user deletes it there) */
    async deletePasskey(id: string): Promise<void> {
        await this.withRefresh(async () => {
            const tokens = await this.tokens();
            return this.request(`/passkeys/${encodeURIComponent(id)}`, { method: "DELETE", token: tokens?.accessToken });
        });
    }

    /** Updates the signed-in user's name and/or language. Emits USER_UPDATED. */
    async updateProfile(body: UpdateProfileRequest): Promise<SDKUser> {
        this.user = await this.withRefresh(async () => {
            const tokens = await this.tokens();
            return (await this.request<{ user: SDKUser }>("/me", { method: "PATCH", body, token: tokens?.accessToken })).user;
        });
        this.emit("USER_UPDATED");
        return this.user;
    }

    // ---- Tokens for your own backend ----------------------------------------

    /**
     * A short-lived token (5 minutes) to send to your own backend as `Authorization: Bearer …`, where
     * `verifyToken()` (secret key) checks it. It is not the session: the auth API accepts it nowhere else, so if
     * it leaks it can't be used to manage the account, and the real session stays in httpOnly cookies.
     * Cached until 30 s before it expires; refreshes the session once if needed; null when signed out.
     */
    async getAppToken(): Promise<string | null> {
        if (this.appToken && this.appToken.expiresAt - Date.now() > 30_000) return this.appToken.token;
        if (this.storage && !(await this.tokens())) return null;
        try {
            const result = await this.withRefresh(async () => {
                const tokens = await this.tokens();
                return this.request<{ token: string; expiresIn: number }>("/token", { token: tokens?.accessToken });
            });
            this.appToken = { token: result.token, expiresAt: Date.now() + result.expiresIn * 1000 };
            return result.token;
        } catch (error) {
            if (error instanceof AuthError && error.status === 401) return null;
            throw error;
        }
    }

    /**
     * Server only (secret key): checks a token your frontend sent you (from getAppToken(), or a server client's
     * access token). Valid means signed by the platform,
     * not expired, for this project, its session not signed out and the user not banned. Call it per request
     * (or cache for a few seconds); never trust a token you only decoded.
     */
    verifyToken(token: string): Promise<TokenVerification> {
        return this.request<TokenVerification>("/introspect", { body: { token } });
    }

    /**
     * Server side: checks a token without a request to the auth server, against the platform's public keys
     * (JWKS, cached per its max-age and refetched when a token names a key it hasn't seen). Verifies the ES256
     * signature, issuer, audience (this project and `audience`: "app" for getAppToken() tokens, "access" for a
     * server client's access token), expiry and not-before, with 30 s clock skew.
     * Trade-off: it can't see a session signed out or a user banned until the token expires (app tokens ≤5 min,
     * access tokens ≤15 min). Use verifyToken() where that matters.
     */
    async verifyTokenLocally(token: string, options: { audience?: "app" | "access" } = {}): Promise<LocalTokenVerification> {
        const type = options.audience ?? "app";
        const inactive = (reason: LocalTokenInvalidReason): LocalTokenVerification => ({ active: false, reason });
        const [head, body, signature, extra] = token.split(".");
        if (!head || !body || !signature || extra !== undefined) return inactive("malformed");
        let header: { alg?: unknown; kid?: unknown };
        let claims: Record<string, any>;
        try {
            header = JSON.parse(new TextDecoder().decode(fromBase64Url(head)));
            claims = JSON.parse(new TextDecoder().decode(fromBase64Url(body)));
        } catch {
            return inactive("malformed");
        }
        if (header.alg !== "ES256" || typeof header.kid !== "string") return inactive("unsupported_algorithm");

        const key = await jwksKey(this.baseUrl, header.kid);
        if (!key) return inactive("unknown_key");
        const valid = await crypto.subtle
            .verify({ name: "ECDSA", hash: "SHA-256" }, key, fromBase64Url(signature), new TextEncoder().encode(`${head}.${body}`))
            .catch(() => false);
        if (!valid) return inactive("invalid_signature");

        const now = Date.now() / 1000;
        if (claims.iss !== TOKEN_ISSUER) return inactive("wrong_issuer");
        const audiences = Array.isArray(claims.aud) ? claims.aud : [claims.aud];
        const { projectId, environment } = await this.projectInfo();
        const expectedAudience = `${TOKEN_AUDIENCE[type]}:${projectId}${environment === "test" ? ":test" : ""}`;
        if (claims.type !== type || !audiences.includes(expectedAudience)) return inactive("wrong_audience");
        if (typeof claims.exp !== "number" || claims.exp <= now - CLOCK_SKEW_SECONDS) return inactive("expired");
        if ((claims.nbf ?? claims.iat ?? 0) > now + CLOCK_SKEW_SECONDS) return inactive("not_yet_valid");
        return {
            active: true,
            user: { id: claims.userId, email: claims.email ?? null, organizationId: claims.organizationId, projectId: claims.projectId, roles: claims.roles ?? [] },
            sessionId: claims.sid,
            expiresAt: new Date(claims.exp * 1000).toISOString(),
        };
    }

    // ---- Sessions (signed-in user) ------------------------------------------

    /** The user's signed-in devices, newest activity first */
    async listSessions(): Promise<Session[]> {
        return (await this.withRefresh(async () => {
            const tokens = await this.tokens();
            return this.request<{ sessions: Session[] }>("/sessions", { method: "GET", token: tokens?.accessToken });
        })).sessions;
    }

    /** Signs out one device. Revoking the current session signs this client out too. */
    async revokeSession(sessionId: string): Promise<void> {
        await this.withRefresh(async () => {
            const tokens = await this.tokens();
            return this.request(`/sessions/${encodeURIComponent(sessionId)}`, { method: "DELETE", token: tokens?.accessToken });
        });
        this.appToken = null; // it may belong to the session that just ended
    }

    /** Signs out every device except this one. Returns how many were signed out. */
    async revokeOtherSessions(): Promise<number> {
        return (await this.authed<{ revoked: number }>("/sessions/revoke-others", undefined)).revoked;
    }

    /** Languages users and emails can have (public, cacheable) */
    async getLocales(): Promise<Locale[]> {
        return (await this.request<{ locales: Locale[] }>("/locales", { method: "GET" })).locales;
    }

    /**
     * Rotates the refresh token. Concurrent calls share one request.
     * A 401 (session ended) clears local state and emits SIGNED_OUT.
     */
    refresh(): Promise<RefreshResponse> {
        return (this.refreshing ??= this.doRefresh().finally(() => { this.refreshing = null; }));
    }

    verifyEmail(token: string): Promise<{ success: true }> {
        return this.request("/verify-email", { body: { token } });
    }

    resendVerification(email: string): Promise<{ success: true }> {
        return this.request("/resend-verification", { body: { email } });
    }

    /** Emails a reset link to the project's reset password page. Same answer whether or not the email exists. */
    forgotPassword(email: string): Promise<{ success: true }> {
        return this.request("/forgot-password", { body: { email } });
    }

    /** Sets a new password with the token from the reset link. Signs the user out on every device. */
    resetPassword(token: string, password: string): Promise<{ success: true }> {
        return this.request("/reset-password", { body: { token, password } });
    }

    // ---- Social login -----------------------------------------------------

    /** The project's enabled sign-in providers (Google, GitHub, OIDC), e.g. to render buttons */
    async getProviders(): Promise<ProviderInfo[]> {
        return (await this.request<{ providers: ProviderInfo[] }>("/providers", { method: "GET" })).providers;
    }

    /**
     * Navigates the browser to the provider ("google", "github" or an OIDC provider id). It comes back to
     * `redirectTo` (an allowed origin); call handleRedirect() there.
     */
    signInWithProvider(provider: OAuthProvider, options: { redirectTo: string; /** language for a new account */ locale?: string }): void {
        const query = new URLSearchParams({ key: this.apiKey, redirect_to: options.redirectTo });
        if (options.locale) query.set("locale", options.locale);
        window.location.assign(`${this.baseUrl}/api/sdk/oauth/${encodeURIComponent(provider)}/authorize?${query}`);
    }

    /**
     * Mobile apps (React Native/Expo) and other non-browser apps: starts a provider sign-in and returns the URL to
     * open in a browser (e.g. WebBrowser.openAuthSessionAsync(url, redirectTo)). `redirectTo` is a deep link that
     * matches one of the project's app redirect URLs (myapp://auth) or a page on an allowed origin. Pass the URL the
     * browser came back with to handleRedirect(url): the code there only works together with a secret this client
     * keeps, so another app can't use an intercepted code.
     * Also returns that `secret`: a server that starts the flow in one request and finishes it in another keeps it
     * (e.g. in an httpOnly cookie) and passes it to handleRedirect(url, { secret }).
     */
    async startProviderSignIn(provider: OAuthProvider, options: { redirectTo: string; locale?: string }): Promise<{ url: string; secret: string }> {
        const { url, secret } = await this.request<{ url: string; secret: string }>(
            `/oauth/${encodeURIComponent(provider)}/start`,
            { body: { redirectTo: options.redirectTo, locale: options.locale } }
        );
        this.pendingFlowSecret = secret;
        return { url, secret };
    }

    /**
     * Native sign-in: the app signed the user in with the provider's own SDK and passes what it got.
     * - Apple (expo-apple-authentication): `idToken` = identityToken, plus `name` (Apple gives it only the first time)
     * - Google (@react-native-google-signin): `idToken`
     * - Facebook (react-native-fbsdk-next): `accessToken`, or `idToken` from Limited Login (iOS)
     * `nonce`: the raw nonce you gave the provider SDK, if any (checked against the token). Returns a session, or a
     * TwoFactorChallenge for 2FA users. INVALID_TOKEN, PROVIDER_NOT_ENABLED, EMAIL_NOT_VERIFIED.
     */
    async signInWithIdToken(body: {
        provider: OAuthProvider;
        idToken?: string;
        accessToken?: string;
        nonce?: string;
        name?: string;
        locale?: string;
    }): Promise<LoginResponse | TwoFactorChallenge> {
        const { provider, ...rest } = body;
        return this.signedInOrChallenge(await this.request<LoginResponse | TwoFactorChallenge>(`/oauth/${encodeURIComponent(provider)}/native`, { body: rest }));
    }

    // ---- Linked accounts (signed-in user, browser only) ---------------------

    /**
     * Attaches a provider account to the signed-in user (not a sign-in): navigates to the provider, which comes back
     * to `redirectTo` (an allowed origin) where handleRedirect() returns `{ linked }`. Needs a sign-in from the last
     * 15 minutes (REAUTH_REQUIRED). A provider account already linked to someone else comes back as
     * PROVIDER_ALREADY_LINKED.
     */
    async linkProvider(provider: OAuthProvider, options: { redirectTo: string }): Promise<void> {
        const { url } = await this.authed<{ url: string }>(`/oauth/${encodeURIComponent(provider)}/link`, { redirectTo: options.redirectTo });
        window.location.assign(url);
    }

    /** Unlinks a provider. Refused with LAST_SIGN_IN_METHOD when the user would have no way left to sign in. */
    async unlinkProvider(provider: OAuthProvider): Promise<void> {
        await this.withRefresh(async () => {
            const tokens = await this.tokens();
            return this.request(`/me/providers/${encodeURIComponent(provider)}`, { method: "DELETE", token: tokens?.accessToken });
        });
        if (this.user) this.user = { ...this.user, providers: this.user.providers.filter((p) => p.provider !== provider) };
        this.emit("USER_UPDATED");
    }

    /**
     * Finishes a provider round trip on the `redirectTo` page: exchanges `?sdk_code=` for a session (social login,
     * or an admin's "sign in as user"), returns `{ linked }` for `?sdk_linked=` (linkProvider), or throws an
     * AuthError for `?sdk_error=`. Removes the params from the address bar. Returns null when none is present.
     */
    async handleRedirect(
        url: string = window.location.href,
        options: { /** the secret from startProviderSignIn(), when another client instance started the flow */ secret?: string } = {}
    ): Promise<LoginResponse | TwoFactorChallenge | LinkedResponse | null> {
        const params = new URL(url).searchParams;
        const code = params.get("sdk_code");
        const error = params.get("sdk_error");
        const linked = params.get("sdk_linked");
        if (!code && !error && !linked) return null;
        const secret = options.secret ?? this.pendingFlowSecret;
        this.pendingFlowSecret = null;

        if (this.browser && typeof window.history?.replaceState === "function") {
            const clean = new URL(window.location.href);
            for (const name of ["sdk_code", "sdk_error", "sdk_linked"]) clean.searchParams.delete(name);
            window.history.replaceState(window.history.state, "", clean.pathname + clean.search + clean.hash);
        }

        if (error) throw new AuthError(REDIRECT_ERRORS[error] ?? "Sign-in failed", 0, error.toUpperCase());
        if (linked) {
            const user = await this.getSession();
            if (!user) throw new AuthError("Not signed in", 401, "NOT_SIGNED_IN");
            this.emit("USER_UPDATED");
            return { success: true, linked, user };
        }
        return this.signedInOrChallenge(await this.request<LoginResponse | TwoFactorChallenge>("/oauth/exchange", { body: secret ? { code, secret } : { code } }));
    }

    // ---- Events -----------------------------------------------------------

    /**
     * Called on SIGNED_IN (login, social login), TOKEN_REFRESHED, USER_UPDATED (updateProfile) and SIGNED_OUT (logout, or a refresh the server
     * refused). SIGNED_OUT fires once per sign-out. Returns an unsubscribe function.
     */
    onAuthStateChange(listener: AuthStateListener): () => void {
        this.listeners.add(listener);
        return () => { this.listeners.delete(listener); };
    }

    // ---- Internals --------------------------------------------------------

    private requirePasskeys() {
        if (!this.isPasskeySupported()) throw new AuthError("Passkeys aren't supported here (a browser with WebAuthn is needed)", 0, "PASSKEY_NOT_SUPPORTED");
    }

    /** Runs a navigator.credentials call, turning the browser's DOMExceptions into AuthErrors */
    private async webauthn(call: () => Promise<Credential | null>): Promise<Credential> {
        try {
            const credential = await call();
            if (credential) return credential;
        } catch (error) {
            const name = (error as { name?: string })?.name;
            if (name === "InvalidStateError") throw new AuthError("This passkey is already added", 0, "PASSKEY_EXISTS");
            if (name !== "NotAllowedError" && name !== "AbortError") throw new AuthError((error as Error)?.message || "Passkey request failed", 0, "PASSKEY_FAILED");
        }
        throw new AuthError("The passkey request was cancelled or timed out", 0, "PASSKEY_CANCELLED");
    }

    private emit(event: AuthEvent) {
        for (const listener of this.listeners) listener(event, this.user ?? null);
    }

    /** The stored session, or null (also when only a deviceToken is left after sign-out). A refresh token alone counts. */
    private async tokens(): Promise<Tokens | null> {
        const tokens = this.storage ? await this.storage.get() : null;
        return tokens?.accessToken || tokens?.refreshToken ? tokens : null;
    }

    private async signedIn(data: LoginResponse): Promise<LoginResponse> {
        if (this.storage) {
            const deviceToken = data.deviceToken ?? (await this.storage.get())?.deviceToken;
            await this.storage.set({ accessToken: data.accessToken, refreshToken: data.refreshToken, deviceToken });
        }
        this.user = data.user;
        this.appToken = null;
        this.scheduleRefresh(data.expiresIn);
        this.emit("SIGNED_IN");
        this.channel?.postMessage("SIGNED_IN");
        return data;
    }

    /**
     * Browser only: refresh a minute before the access token expires, so requests don't have to hit a 401 first.
     * A failed proactive refresh changes nothing; the next 401 refreshes again (and only a 401 signs out).
     */
    private scheduleRefresh(expiresIn: number) {
        clearTimeout(this.refreshTimer);
        if (!this.browser || !expiresIn) return;
        const delay = Math.max(5, expiresIn - 60) * 1000;
        this.refreshDueAt = Date.now() + delay;
        this.refreshTimer = setTimeout(() => { this.refresh().catch(() => {}); }, delay);
        (this.refreshTimer as { unref?: () => void }).unref?.();
    }

    private async signedInOrChallenge(data: LoginResponse | TwoFactorChallenge): Promise<LoginResponse | TwoFactorChallenge> {
        return "twoFactorRequired" in data ? data : this.signedIn(data);
    }

    /** POST to an endpoint that needs the signed-in user (refreshes once on 401) */
    private authed<T>(path: string, body: unknown): Promise<T> {
        return this.withRefresh(async () => {
            const tokens = await this.tokens();
            return this.request<T>(path, { body, token: tokens?.accessToken });
        });
    }

    /** `broadcast` is false when another tab told us (it already told everyone) */
    private async signedOut(broadcast = true) {
        // The device token survives: it identifies this device, not the session, and is what lets the user sign
        // in again while the account is paused after a password-guessing attack
        const deviceToken = (await this.storage?.get())?.deviceToken;
        if (deviceToken) await this.storage?.set({ accessToken: "", refreshToken: "", deviceToken });
        else await this.storage?.clear();
        clearTimeout(this.refreshTimer);
        this.refreshDueAt = 0;
        this.appToken = null;
        const wasSignedOut = this.user === null;
        this.user = null;
        if (!wasSignedOut) {
            this.emit("SIGNED_OUT");
            if (broadcast) this.channel?.postMessage("SIGNED_OUT");
        }
    }

    private async doRefresh(): Promise<RefreshResponse> {
        const tokens = await this.tokens();
        try {
            if (this.storage && !tokens) throw new AuthError("Not signed in", 401, "NOT_SIGNED_IN");
            const data = await this.request<RefreshResponse>("/refresh", { token: tokens?.refreshToken });
            await this.storage?.set({ ...tokens, accessToken: data.accessToken, refreshToken: data.refreshToken });
            this.scheduleRefresh(data.expiresIn);
            this.emit("TOKEN_REFRESHED");
            return data;
        } catch (error) {
            // Only a definitive "no session" signs out; network errors and 429 leave the session alone
            if (error instanceof AuthError && error.status === 401) await this.signedOut();
            throw error;
        }
    }

    /** Runs an authenticated call; on 401 refreshes once and retries once. Never loops. */
    private async withRefresh<T>(call: () => Promise<T>): Promise<T> {
        try {
            return await call();
        } catch (error) {
            if (!(error instanceof AuthError) || error.status !== 401) throw error;
        }
        await this.refresh();
        return call();
    }

    /** The API key's project and environment (what local tokens must be for), fetched once per key and process */
    private projectInfo(): Promise<{ projectId: string; environment: "live" | "test" }> {
        const cacheKey = `${this.baseUrl} ${this.apiKey}`;
        let info = projectIds.get(cacheKey);
        if (!info) {
            const fallbackEnv = /^([ps]k)_test_/.test(this.apiKey) ? ("test" as const) : ("live" as const);
            info = this.request<{ projectId: string; environment?: "live" | "test" }>("/project", { method: "GET" }).then((r) => ({
                projectId: r.projectId,
                environment: r.environment ?? fallbackEnv,
            }));
            info.catch(() => projectIds.delete(cacheKey)); // retry next time
            projectIds.set(cacheKey, info);
        }
        return info;
    }

    private async request<T>(path: string, options: { method?: string; body?: unknown; token?: string; deviceToken?: string } = {}): Promise<T> {
        const headers: Record<string, string> = { "x-api-key": this.apiKey };
        if (options.body !== undefined) headers["content-type"] = "application/json";
        if (options.token) headers.authorization = `Bearer ${options.token}`;
        if (options.deviceToken) headers["x-device-token"] = options.deviceToken;
        if (this.endUser?.ip) headers["x-end-user-ip"] = this.endUser.ip;
        if (this.endUser?.userAgent) headers["x-end-user-agent"] = this.endUser.userAgent;

        let response: Response;
        try {
            response = await fetch(`${this.baseUrl}/api/sdk${path}`, {
                method: options.method ?? "POST",
                headers,
                // Browsers: the httpOnly session cookies live on the API host. Token clients never use cookies.
                credentials: this.browser ? "include" : "omit",
                body: options.body === undefined ? undefined : JSON.stringify(options.body),
            });
        } catch {
            throw new AuthError("Could not reach the auth server", 0, "NETWORK_ERROR");
        }

        const data = await response.json().catch(() => ({}));
        if (!response.ok) {
            throw new AuthError(
                data.error ?? data.summary ?? data.message ?? `Request failed (${response.status})`,
                response.status,
                data.code ?? (response.status === 422 ? "VALIDATION_ERROR" : undefined)
            );
        }
        return data as T;
    }
}

// ---- WebAuthn JSON <-> ArrayBuffer (no dependencies) ----------------------------

const toBase64url = (buffer: ArrayBuffer) => {
    let binary = "";
    for (const byte of new Uint8Array(buffer)) binary += String.fromCharCode(byte);
    return btoa(binary).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
};

const fromBase64url = (value: string): ArrayBuffer => {
    const binary = atob(value.replace(/-/g, "+").replace(/_/g, "/") + "===".slice((value.length + 3) % 4));
    const bytes = new Uint8Array(binary.length);
    for (let i = 0; i < binary.length; i++) bytes[i] = binary.charCodeAt(i);
    return bytes.buffer;
};

const descriptor = (d: { id: string; type?: string; transports?: string[] }) =>
    ({ ...d, type: "public-key", id: fromBase64url(d.id) }) as PublicKeyCredentialDescriptor;

const credentialJSON = (credential: PublicKeyCredential) => ({
    id: credential.id,
    rawId: toBase64url(credential.rawId),
    type: credential.type,
    authenticatorAttachment: credential.authenticatorAttachment ?? undefined,
    clientExtensionResults: credential.getClientExtensionResults(),
});

export const createSDKClient = (config: SDKClientConfig) => new SDKClient(config);
