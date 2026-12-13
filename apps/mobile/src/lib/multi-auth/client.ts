// Multi Auth app SDK 1.1.0 — copied from sdk-app/src/client.ts by scripts/sync-public-sdk.sh; don't edit here
import type {
    AppAuthConfig,
    AuthEvent,
    AuthStateListener,
    NativePasskeys,
    Passkey,
    Provider,
    Session,
    SignInResult,
    TokenStorage,
    Tokens,
    TwoFactorChallenge,
    User,
} from "./types";

/** Error codes of the auth API (passed through from the auth platform), plus NETWORK_ERROR from the SDK itself */
export type AuthErrorCode =
    | "INVALID_CREDENTIALS" | "EMAIL_NOT_VERIFIED" | "EMAIL_TAKEN" | "ACCOUNT_DISABLED" | "TOO_MANY_ATTEMPTS"
    | "WEAK_PASSWORD" | "BREACHED_PASSWORD" | "SAME_EMAIL" | "INVALID_CODE" | "INVALID_2FA_CODE" | "CHALLENGE_EXPIRED"
    | "TWO_FACTOR_REQUIRED" | "VERIFICATION_REQUIRED" | "REAUTH_REQUIRED" | "INVALID_TOKEN" | "NOT_CONFIGURED"
    | "NOT_SIGNED_IN" | "SESSION_EXPIRED" | "INVALID_PHONE" | "PHONE_TAKEN" | "SAME_PHONE" | "SMS_FAILED"
    | "PROVIDER_NOT_ENABLED" | "REDIRECT_NOT_ALLOWED" | "ACCESS_DENIED" | "OAUTH_FAILED" | "LAST_SIGN_IN_METHOD"
    | "NOT_LINKED" | "IMPERSONATION_FORBIDDEN" | "VALIDATION_ERROR" | "NETWORK_ERROR"
    | "PASSKEY_NOT_SUPPORTED" | "PASSKEY_CANCELLED" | "PASSKEY_EXISTS" | "PASSKEY_FAILED" | "PASSKEY_LIMIT" | "INVALID_PASSKEY"
    | "ORIGIN_REQUIRED" | "ORIGIN_NOT_ALLOWED" | "TEST_MODE_RESTRICTED" | (string & {});

export class AuthError extends Error {
    /** HTTP status of the backend's answer; 0 when there was none (network) */
    readonly status: number;
    readonly code?: AuthErrorCode;
    constructor(message: string, status: number, code?: AuthErrorCode) {
        super(message);
        this.name = "AuthError";
        this.status = status;
        this.code = code;
    }
}

/** In-memory token storage (token mode default): the session is lost when the process/app restarts */
export const memoryStorage = (): TokenStorage => {
    let tokens: Tokens | null = null;
    return { get: () => tokens, set: (value) => { tokens = value; }, clear: () => { tokens = null; } };
};

type Body = Record<string, unknown>;
type Wire = { status: "signed_in"; user: User; tokens?: Tokens & { expiresIn?: number } } | TwoFactorChallenge;

/**
 * Client for the standard auth API of your own backend (`<baseUrl>/auth/*`). Works in browsers (cookie mode: the
 * session is in httpOnly cookies set by your backend) and in React Native / Node (token mode: tokens in
 * `tokenStorage`, sent as Bearer). Your backend talks to the auth platform; this never needs an API key.
 */
export class AppAuthClient {
    private readonly baseUrl: string;
    private readonly mode: "cookie" | "token";
    private readonly storage?: TokenStorage;
    private readonly listeners = new Set<AuthStateListener>();
    private refreshing: Promise<void> | null = null;
    /** undefined = not known yet; null = signed out */
    private user: User | null | undefined = undefined;
    /** Token mode: the secret of a provider sign-in started with startProviderSignIn() */
    private flowSecret: string | null = null;
    private readonly passkey?: NativePasskeys;

    constructor(config: AppAuthConfig) {
        if (!config.baseUrl) throw new Error("baseUrl is required (your backend's API URL)");
        this.baseUrl = config.baseUrl.replace(/\/+$/, "");
        // React Native defines `window` but no `document`: it is a token client
        const browser = typeof window !== "undefined" && typeof document !== "undefined";
        this.mode = config.mode ?? (browser ? "cookie" : "token");
        if (this.mode === "token") this.storage = config.tokenStorage ?? memoryStorage();
        this.passkey = config.passkey;
    }

    // ---- Session ----------------------------------------------------------------------

    /** The signed-in user, or null. Refreshes the session once if the access token expired. */
    async getSession(): Promise<User | null> {
        if (this.mode === "token" && !(await this.tokens())) return this.setUser(null);
        try {
            return this.setUser((await this.authed<{ user: User }>("GET", "/me")).user);
        } catch (error) {
            if (error instanceof AuthError && error.status === 401) return this.setUser(null);
            throw error;
        }
    }

    /** Ends the session on the server and here. Never throws for an already-ended session. */
    async logout(): Promise<void> {
        try {
            const tokens = await this.tokens();
            await this.request("POST", "/logout", { body: tokens?.refreshToken ? { refreshToken: tokens.refreshToken } : {}, auth: true });
        } catch {
            // signed out locally either way
        } finally {
            await this.signedOut();
        }
    }

    /** SIGNED_IN, SIGNED_OUT, USER_UPDATED. Returns an unsubscribe function. */
    onAuthStateChange(listener: AuthStateListener): () => void {
        this.listeners.add(listener);
        return () => { this.listeners.delete(listener); };
    }

    /**
     * fetch() for your backend's own endpoints, signed in: token mode adds `Authorization: Bearer`, cookie mode sends
     * the cookies. On a 401 it refreshes the session once and retries. Relative paths are resolved against baseUrl.
     */
    async fetch(input: string, init: RequestInit = {}): Promise<Response> {
        const url = /^https?:\/\//.test(input) ? input : `${this.baseUrl}${input.startsWith("/") ? "" : "/"}${input}`;
        const send = async () => {
            const headers = new Headers(init.headers);
            const tokens = await this.tokens();
            if (this.mode === "token" && tokens?.accessToken) headers.set("authorization", `Bearer ${tokens.accessToken}`);
            headers.set("x-requested-with", "multi-auth");
            return fetch(url, { ...init, headers, credentials: this.mode === "cookie" ? "include" : "omit" });
        };
        const response = await send();
        if (response.status !== 401) return response;
        try {
            await this.refresh();
        } catch {
            return response;
        }
        return send();
    }

    /** Renews the session (normally automatic). A refused refresh signs out (SIGNED_OUT). */
    refresh(): Promise<void> {
        return (this.refreshing ??= this.doRefresh().finally(() => { this.refreshing = null; }));
    }

    // ---- Sign-up and sign-in --------------------------------------------------------------

    /** `requiresEmailVerification`: tell the user to confirm their email before signing in */
    register(body: { email: string; password: string; name?: string; locale?: string }): Promise<{ requiresEmailVerification: boolean; user?: User }> {
        return this.request("POST", "/register", { body });
    }

    /** Passwordless sign-up: emails a 6-digit code (no verification link). Finish with signInWithEmailCode, which verifies the email. */
    registerWithEmailCode(body: { email: string; name?: string; locale?: string }): Promise<{ success: true; requiresEmailCode: true }> {
        return this.request("POST", "/register", { body });
    }

    /** A session, or a TwoFactorChallenge (finish with verifyTwoFactor) */
    async login(body: { email: string; password: string }): Promise<SignInResult> {
        return this.signIn("/login", body);
    }

    /** Second step for 2FA users: authenticator code or backup code */
    async verifyTwoFactor(body: { challenge: string; code: string }): Promise<SignInResult> {
        return this.signIn("/2fa/verify", body);
    }

    /** Emails a 6-digit sign-in code (same answer whether or not the account exists) */
    sendEmailCode(email: string): Promise<{ success: true }> {
        return this.request("POST", "/email-code", { body: { email } });
    }

    signInWithEmailCode(body: { email: string; code: string }): Promise<SignInResult> {
        return this.signIn("/email-code/verify", body);
    }

    /** Texts a 6-digit code. International format (+905551112233); spaces/dashes are fine. */
    sendPhoneCode(phone: string, options: { locale?: string } = {}): Promise<{ success: true; expiresIn: number }> {
        return this.request("POST", "/phone-code", { body: { phone, locale: options.locale } });
    }

    /** Signs in with the texted code; a new number gets an account (no email), with `name`/`locale` */
    signInWithPhone(body: { phone: string; code: string; name?: string; locale?: string }): Promise<SignInResult> {
        return this.signIn("/phone-code/verify", body);
    }

    verifyEmail(token: string): Promise<{ success: true }> {
        return this.request("POST", "/verify-email", { body: { token } });
    }

    resendVerification(email: string): Promise<{ success: true }> {
        return this.request("POST", "/resend-verification", { body: { email } });
    }

    forgotPassword(email: string): Promise<{ success: true }> {
        return this.request("POST", "/forgot-password", { body: { email } });
    }

    resetPassword(token: string, password: string): Promise<{ success: true }> {
        return this.request("POST", "/reset-password", { body: { token, password } });
    }

    // ---- Social sign-in ----------------------------------------------------------------

    /** The project's enabled providers, for buttons */
    async getProviders(): Promise<Provider[]> {
        return (await this.request<{ providers: Provider[] }>("GET", "/providers")).providers;
    }

    /**
     * Web: navigates to the provider. It comes back to `redirectTo` (a page of this site); call handleRedirect()
     * there. The flow's secret stays in an httpOnly cookie of your backend.
     */
    async signInWithProvider(provider: string, options: { redirectTo: string; locale?: string }): Promise<void> {
        const { url } = await this.startProviderSignIn(provider, options);
        window.location.assign(url);
    }

    /**
     * Mobile: returns the provider URL to open in a browser (WebBrowser.openAuthSessionAsync(url, redirectTo));
     * `redirectTo` is the app's deep link (myapp://auth). Then pass the URL the browser came back with to
     * handleRedirect(url). Keep using this client instance: it holds the flow's secret.
     */
    async startProviderSignIn(provider: string, options: { redirectTo: string; locale?: string }): Promise<{ url: string }> {
        const { url, flowSecret } = await this.request<{ url: string; flowSecret?: string }>(
            "POST", `/oauth/${encodeURIComponent(provider)}/start`, { body: { redirectTo: options.redirectTo, locale: options.locale } }
        );
        this.flowSecret = flowSecret ?? null;
        return { url };
    }

    /**
     * Finishes a provider sign-in on the page/deep link it came back to (`?sdk_code=` or `?sdk_error=`). Returns
     * null when the URL has neither. Web: removes the parameters from the address bar.
     */
    async handleRedirect(url: string = window.location.href): Promise<SignInResult | null> {
        const params = new URL(url).searchParams;
        if (!params.has("sdk_code") && !params.has("sdk_error")) return null;
        if (this.mode === "cookie" && typeof window !== "undefined" && typeof window.history?.replaceState === "function") {
            const clean = new URL(window.location.href);
            for (const name of ["sdk_code", "sdk_error", "sdk_linked"]) clean.searchParams.delete(name);
            window.history.replaceState(window.history.state, "", clean.pathname + clean.search + clean.hash);
        }
        const flowSecret = this.flowSecret;
        this.flowSecret = null;
        return this.signIn("/oauth/callback", { url, ...(flowSecret ? { flowSecret } : {}) });
    }

    /**
     * Native sign-in with the provider's own SDK: Apple `idToken` (+ `name` on the first sign-in), Google `idToken`,
     * Facebook `accessToken` (or Limited Login `idToken`). `nonce`: the raw nonce you gave the provider SDK.
     */
    signInWithIdToken(body: { provider: string; idToken?: string; accessToken?: string; nonce?: string; name?: string; locale?: string }): Promise<SignInResult> {
        const { provider, ...rest } = body;
        return this.signIn(`/oauth/${encodeURIComponent(provider)}/native`, rest);
    }

    // ---- Account (signed-in user) ------------------------------------------------------------

    async updateProfile(body: { name?: string | null; locale?: string }): Promise<User> {
        const user = this.setUser((await this.authed<{ user: User }>("PATCH", "/me", body)).user)!;
        this.emit("USER_UPDATED");
        return user;
    }

    changePassword(body: { currentPassword: string; newPassword: string }): Promise<{ signedOutSessions: number }> {
        return this.authed("POST", "/password", body);
    }

    /** Emails a link to the new address. Without a password (phone/social accounts) a recent sign-in is required. */
    changeEmail(body: { newEmail: string; password?: string }): Promise<{ success: true }> {
        return this.authed("POST", "/email", body);
    }

    /** Adds/changes the phone number, step 1: texts a code to it (needs a recent sign-in) */
    addPhone(phone: string): Promise<{ success: true; expiresIn: number }> {
        return this.authed("POST", "/phone", { phone });
    }

    /** Step 2: the code saves the number */
    async verifyPhone(body: { phone: string; code: string }): Promise<User> {
        const user = this.setUser((await this.authed<{ user: User }>("POST", "/phone/verify", body)).user)!;
        this.emit("USER_UPDATED");
        return user;
    }

    async removePhone(): Promise<void> {
        await this.authed("DELETE", "/phone");
        if (this.user) this.setUser({ ...this.user, phone: null });
        this.emit("USER_UPDATED");
    }

    async unlinkProvider(provider: string): Promise<void> {
        await this.authed("DELETE", `/providers/${encodeURIComponent(provider)}`);
        if (this.user) this.setUser({ ...this.user, providers: this.user.providers.filter((p) => p.provider !== provider) });
        this.emit("USER_UPDATED");
    }

    async listSessions(): Promise<Session[]> {
        return (await this.authed<{ sessions: Session[] }>("GET", "/sessions")).sessions;
    }

    async revokeSession(id: string): Promise<void> {
        await this.authed("DELETE", `/sessions/${encodeURIComponent(id)}`);
    }

    async revokeOtherSessions(): Promise<number> {
        return (await this.authed<{ revoked: number }>("POST", "/sessions/revoke-others")).revoked;
    }

    /** Step 1: show `otpauthUrl` as a QR code (needs a recent sign-in) */
    setupTwoFactor(): Promise<{ secret: string; otpauthUrl: string }> {
        return this.authed("POST", "/2fa/setup");
    }

    /** Step 2: the first code turns 2FA on; show the backup codes once */
    async enableTwoFactor(code: string): Promise<{ backupCodes: string[] }> {
        const result = await this.authed<{ backupCodes: string[] }>("POST", "/2fa/enable", { code });
        if (this.user) this.setUser({ ...this.user, twoFactorEnabled: true });
        this.emit("USER_UPDATED");
        return result;
    }

    async disableTwoFactor(code: string): Promise<void> {
        await this.authed("POST", "/2fa/disable", { code });
        if (this.user) this.setUser({ ...this.user, twoFactorEnabled: false });
        this.emit("USER_UPDATED");
    }

    /** For accounts without a password: a code by email (or SMS for phone-only accounts) that confirms deleting */
    requestAccountDeletionCode(): Promise<{ success: true }> {
        return this.authed("POST", "/me/delete-code");
    }

    /** Deletes the account for good: `{ password }` or `{ code }`, plus `twoFactorCode` when 2FA is on */
    async deleteAccount(body: { password: string; twoFactorCode?: string } | { code: string; twoFactorCode?: string }): Promise<void> {
        await this.authed("DELETE", "/me", body);
        await this.signedOut();
    }

    // ---- Passkeys ------------------------------------------------------------------------
    // Browsers: navigator.credentials, bound to this page's origin (your backend forwards the Origin header).
    // React Native: the `passkey` option (native passkey API) and its rpId.

    /** True when this browser (or the `passkey` option) can create and use passkeys */
    isPasskeySupported(): boolean {
        return !!this.passkey || (typeof window !== "undefined" && typeof window.PublicKeyCredential === "function" && !!navigator.credentials);
    }

    /**
     * Adds a passkey to the signed-in user's account (fingerprint, face or device PIN). Needs a sign-in from the last
     * 15 minutes (REAUTH_REQUIRED), the project's Passkeys setting (NOT_CONFIGURED); at most 10 (PASSKEY_LIMIT).
     */
    async registerPasskey(options: { name?: string } = {}): Promise<Passkey> {
        const where = this.passkeyWhere();
        const json = await this.authed<Record<string, any>>("POST", "/passkeys/register/options", where);
        const response = await this.ceremony("create", json);
        return (await this.authed<{ passkey: Passkey }>("POST", "/passkeys/register/verify", { response, name: options.name, ...where })).passkey;
    }

    /**
     * Signs in with a passkey. Without `email` the device offers every passkey the user has for this site/app; with
     * it, only that account's. Never a TwoFactorChallenge: a passkey already needs the device plus biometric/PIN.
     */
    async signInWithPasskey(options: { email?: string } = {}): Promise<SignInResult> {
        const where = this.passkeyWhere();
        const json = await this.request<Record<string, any>>("POST", "/passkeys/login/options", { body: { email: options.email, ...where } });
        return this.signIn("/passkeys/login/verify", { response: await this.ceremony("get", json), ...where });
    }

    /** The signed-in user's passkeys, newest first */
    async listPasskeys(): Promise<Passkey[]> {
        return (await this.authed<{ passkeys: Passkey[] }>("GET", "/passkeys")).passkeys;
    }

    async renamePasskey(id: string, name: string): Promise<Passkey> {
        return (await this.authed<{ passkey: Passkey }>("PATCH", `/passkeys/${encodeURIComponent(id)}`, { name })).passkey;
    }

    /** It stops working at once (the device may keep listing it until the user deletes it there) */
    async deletePasskey(id: string): Promise<void> {
        await this.authed("DELETE", `/passkeys/${encodeURIComponent(id)}`);
    }

    // ---- Internals ----------------------------------------------------------------------

    /** Native apps name their passkey domain; browsers are bound to the Origin header the backend forwards */
    private passkeyWhere(): Body {
        if (!this.isPasskeySupported()) throw new AuthError("Passkeys aren't supported here (a browser with WebAuthn, or the passkey option, is needed)", 0, "PASSKEY_NOT_SUPPORTED");
        return this.passkey ? { rpId: this.passkey.rpId } : {};
    }

    /** Runs the device's side: WebAuthn JSON options in, the credential as WebAuthn JSON out */
    private async ceremony(kind: "create" | "get", json: Record<string, any>): Promise<Record<string, unknown>> {
        let credential: any;
        try {
            if (this.passkey) credential = await this.passkey[kind](json);
            else if (kind === "create") {
                credential = await navigator.credentials.create({
                    publicKey: {
                        ...json,
                        challenge: fromBase64url(json.challenge),
                        user: { ...json.user, id: fromBase64url(json.user.id) },
                        excludeCredentials: (json.excludeCredentials ?? []).map(descriptor),
                    } as PublicKeyCredentialCreationOptions,
                });
            } else {
                credential = await navigator.credentials.get({
                    publicKey: { ...json, challenge: fromBase64url(json.challenge), allowCredentials: (json.allowCredentials ?? []).map(descriptor) } as PublicKeyCredentialRequestOptions,
                });
            }
        } catch (error) {
            // DOMException names (browsers); react-native-passkey's `error` ("UserCancelled", "NotSupported"…)
            const name = String((error as { name?: string; error?: string })?.error ?? (error as { name?: string })?.name ?? "");
            if (name === "InvalidStateError") throw new AuthError("This passkey is already added", 0, "PASSKEY_EXISTS");
            if (/NotSupported/i.test(name)) throw new AuthError("Passkeys aren't supported on this device", 0, "PASSKEY_NOT_SUPPORTED");
            if (!/NotAllowed|Abort|Cancel/i.test(name)) throw new AuthError((error as Error)?.message || "Passkey request failed", 0, "PASSKEY_FAILED");
            credential = null;
        }
        if (!credential) throw new AuthError("The passkey request was cancelled or timed out", 0, "PASSKEY_CANCELLED");
        return this.passkey ? credential : credentialJSON(credential as PublicKeyCredential);
    }

    private async signIn(path: string, body: Body): Promise<SignInResult> {
        const result = await this.request<Wire>("POST", path, { body, device: true });
        if (result.status === "two_factor_required") return result;
        if (this.storage && result.tokens) {
            const deviceToken = result.tokens.deviceToken ?? (await this.storage.get())?.deviceToken;
            await this.storage.set({ accessToken: result.tokens.accessToken, refreshToken: result.tokens.refreshToken, deviceToken });
        }
        this.setUser(result.user);
        this.emit("SIGNED_IN");
        return { status: "signed_in", user: result.user };
    }

    private async doRefresh() {
        try {
            if (this.mode === "token") {
                const tokens = await this.tokens();
                if (!tokens?.refreshToken) throw new AuthError("Not signed in", 401, "NOT_SIGNED_IN");
                const result = await this.request<{ tokens: Tokens }>("POST", "/refresh", { body: { refreshToken: tokens.refreshToken } });
                await this.storage!.set({ ...result.tokens, deviceToken: result.tokens.deviceToken ?? tokens.deviceToken });
            } else {
                await this.request("POST", "/refresh", { body: {} });
            }
        } catch (error) {
            if (error instanceof AuthError && error.status === 401) await this.signedOut();
            throw error;
        }
    }

    /** A call that needs the signed-in user: refreshes once on 401 and retries once */
    private async authed<T>(method: string, path: string, body?: Body): Promise<T> {
        try {
            return await this.request<T>(method, path, { body, auth: true });
        } catch (error) {
            if (!(error instanceof AuthError) || error.status !== 401) throw error;
        }
        await this.refresh();
        return this.request<T>(method, path, { body, auth: true });
    }

    private async tokens(): Promise<Tokens | null> {
        const tokens = this.storage ? await this.storage.get() : null;
        return tokens?.accessToken || tokens?.refreshToken ? tokens : null;
    }

    private setUser(user: User | null) {
        this.user = user;
        return user;
    }

    private emit(event: AuthEvent) {
        for (const listener of this.listeners) listener(event, this.user ?? null);
    }

    private async signedOut() {
        const deviceToken = (await this.storage?.get())?.deviceToken;
        if (deviceToken) await this.storage?.set({ accessToken: "", refreshToken: "", deviceToken });
        else await this.storage?.clear();
        const was = this.user;
        this.user = null;
        if (was !== null) this.emit("SIGNED_OUT");
    }

    private async request<T>(method: string, path: string, options: { body?: Body; auth?: boolean; device?: boolean } = {}): Promise<T> {
        const headers: Record<string, string> = { "x-requested-with": "multi-auth" }; // the backend's CSRF check for cookie mode
        if (options.body !== undefined) headers["content-type"] = "application/json";
        if (this.mode === "token") {
            headers["x-auth-mode"] = "token";
            const tokens = await this.storage!.get();
            if (options.auth && tokens?.accessToken) headers.authorization = `Bearer ${tokens.accessToken}`;
            if (options.device && tokens?.deviceToken) headers["x-device-token"] = tokens.deviceToken;
        }
        let response: Response;
        try {
            response = await fetch(`${this.baseUrl}/auth${path}`, {
                method,
                headers,
                credentials: this.mode === "cookie" ? "include" : "omit",
                body: options.body === undefined ? undefined : JSON.stringify(options.body),
            });
        } catch {
            throw new AuthError("Could not reach the server", 0, "NETWORK_ERROR");
        }
        const data = await response.json().catch(() => ({}));
        if (!response.ok) {
            throw new AuthError(data?.error?.message ?? `Request failed (${response.status})`, response.status, data?.error?.code);
        }
        return data as T;
    }
}

export const createAppAuthClient = (config: AppAuthConfig) => new AppAuthClient(config);

// ---- WebAuthn JSON <-> ArrayBuffer (browsers) ----------------------------------------------
// ponytail: same helpers as the server SDK's client.ts; the kits are copied separately, so each carries its own.
// PublicKeyCredential.parse…FromJSON/toJSON() replace them once every browser you support has them.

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

/** A credential from navigator.credentials.create()/get() as the JSON the platform verifies */
const credentialJSON = (credential: PublicKeyCredential) => {
    const r = credential.response as AuthenticatorAttestationResponse & AuthenticatorAssertionResponse;
    return {
        id: credential.id,
        rawId: toBase64url(credential.rawId),
        type: credential.type,
        authenticatorAttachment: credential.authenticatorAttachment ?? undefined,
        clientExtensionResults: credential.getClientExtensionResults(),
        response: r.attestationObject
            ? { clientDataJSON: toBase64url(r.clientDataJSON), attestationObject: toBase64url(r.attestationObject), transports: r.getTransports?.() ?? [] }
            : {
                clientDataJSON: toBase64url(r.clientDataJSON),
                authenticatorData: toBase64url(r.authenticatorData),
                signature: toBase64url(r.signature),
                userHandle: r.userHandle ? toBase64url(r.userHandle) : undefined,
            },
    };
};
