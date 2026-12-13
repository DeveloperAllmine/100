// Multi Auth server SDK 2.8.0 — copied from sdk-server/src/auth-api.ts by scripts/sync-public-sdk.sh; don't edit here
/**
 * The standard auth API of your backend (`/auth/*`), framework-free. Your web and mobile apps call it with the App
 * SDK; it calls the Multi Auth platform with your secret key. A framework adapter (NestJS controller, Next.js route
 * handler…) turns its request into an AuthRequest, calls `handle`, and writes the AuthResponse back: cookies for web
 * apps, tokens in the body for mobile apps.
 *
 *   const authApi = createAuthApi({ baseUrl: process.env.MULTI_AUTH_URL!, secretKey: process.env.MULTI_AUTH_SECRET_KEY! });
 *   const response = await authApi.handle(request);        // the /auth/* endpoints
 *   const user = await authApi.verifyAccessToken(token);   // your own endpoints
 */
import { AuthError, createSDKClient, memoryStorage, type SDKClient } from "./client.js";
import type { LoginResponse, PasskeyContext, Tokens, TwoFactorChallenge } from "./types.js";

/** Web (cookie mode) keeps the session in these httpOnly cookies; mobile (token mode, `X-Auth-Mode: token`) gets tokens in the body */
export const COOKIES = { access: "ma_at", refresh: "ma_rt", device: "ma_dev", flow: "ma_flow" } as const;
/** Max-Age in seconds. The access cookie lives as long as the refresh one: an expired access token is refreshed, not lost. */
export const COOKIE_MAX_AGE = { ma_at: 30 * 24 * 3600, ma_rt: 30 * 24 * 3600, ma_dev: 180 * 24 * 3600, ma_flow: 10 * 60 } as const;

export type AuthRequest = {
    method: string;
    /** The path after /auth, e.g. "/login" or "/sessions/abc" */
    path: string;
    body: Record<string, any>;
    /** true when the client sent `X-Auth-Mode: token` (mobile apps) */
    tokenMode: boolean;
    /** Token mode: `Authorization: Bearer` + `X-Device-Token`. Cookie mode: the ma_* cookies. */
    tokens: { accessToken?: string | null; refreshToken?: string | null; deviceToken?: string | null };
    /** Cookie mode: the ma_flow cookie (a social sign-in in progress) */
    flowSecret?: string | null;
    /** The `X-Requested-With` header; cookie-mode writes need it (CSRF: a cross-site form can't set it) */
    requestedWith?: string | null;
    /** The end user's IP and browser, so the auth platform rate-limits and lists sessions per user, not per server */
    ip?: string | null;
    userAgent?: string | null;
    /**
     * The `Origin` header (browsers send it; native apps don't). Passkeys on the web are bound to it: it must be one of
     * the project's allowed origins. Without it (mobile) the passkey endpoints take `rpId` from the body.
     */
    origin?: string | null;
};

export type AuthResponse = {
    status: number;
    body: object;
    /** Cookie mode: write these cookies (an empty value = delete). Absent: leave them. */
    cookies?: Partial<Record<(typeof COOKIES)[keyof typeof COOKIES], string>>;
};

export type AuthApiConfig = {
    /** The Multi Auth platform: https://auth.freewillstudio.co */
    baseUrl: string;
    /** A secret key (sk_…) of the project. Server only. */
    secretKey: string;
};

/** A server SDK client for one request, holding this user's tokens (refreshed tokens end up in the storage) */
const clientFor = (config: AuthApiConfig, req: AuthRequest) => {
    const storage = memoryStorage();
    const { accessToken, deviceToken } = req.tokens;
    // Token mode sends the refresh token only where it's needed: in the body of /refresh and /logout
    const refreshToken = req.tokens.refreshToken ?? (req.tokenMode && typeof req.body?.refreshToken === "string" ? req.body.refreshToken : null);
    if (accessToken || refreshToken || deviceToken) {
        storage.set({ accessToken: accessToken ?? "", refreshToken: refreshToken ?? "", deviceToken: deviceToken ?? undefined });
    }
    const sdk = createSDKClient({
        baseUrl: config.baseUrl,
        apiKey: config.secretKey,
        tokenStorage: storage,
        endUser: { ip: req.ip, userAgent: req.userAgent },
    });
    return { sdk, storage };
};

type Ctx = {
    sdk: SDKClient;
    req: AuthRequest;
    body: Record<string, any>;
    params: Record<string, string>;
    /** Cookies to write (cookie mode) */
    out: NonNullable<AuthResponse["cookies"]>;
    /** This request's tokens, as they are now */
    tokens: () => Tokens | null;
};
type Route = [method: string, path: string, run: (ctx: Ctx) => Promise<object>];

/** A sign-in's answer: the user (plus tokens in token mode), or the 2FA challenge */
const result = (r: LoginResponse | TwoFactorChallenge, ctx: Ctx): Record<string, unknown> =>
    "twoFactorRequired" in r
        ? { status: "two_factor_required", challenge: r.challenge, expiresIn: r.expiresIn }
        : {
            status: "signed_in",
            user: r.user,
            ...(ctx.req.tokenMode ? { tokens: { accessToken: r.accessToken, refreshToken: r.refreshToken, deviceToken: r.deviceToken, expiresIn: r.expiresIn } } : {}),
        };

const ok = { success: true };

/** Where a passkey ceremony happens: the browser's origin, else (native apps) the rpId the app sent */
const passkeyContext = ({ req, body }: Ctx): PasskeyContext =>
    req.origin ? { origin: req.origin } : { rpId: typeof body.rpId === "string" ? body.rpId : undefined };

const ROUTES: Route[] = [
    // Sign-up and sign-in
    ["POST", "/register", ({ sdk, body: b }) => b.password === undefined
        ? sdk.registerWithEmailCode({ email: b.email, name: b.name, locale: b.locale })
        : sdk.register({ email: b.email, password: b.password, name: b.name, locale: b.locale })],
    ["POST", "/login", async (ctx) => result(await ctx.sdk.login({ email: ctx.body.email, password: ctx.body.password }), ctx)],
    ["POST", "/2fa/verify", async (ctx) => result(await ctx.sdk.verifyTwoFactor({ challenge: ctx.body.challenge, code: ctx.body.code }), ctx)],
    ["POST", "/email-code", ({ sdk, body: b }) => sdk.sendEmailCode(b.email)],
    ["POST", "/email-code/verify", async (ctx) => result(await ctx.sdk.signInWithEmailCode({ email: ctx.body.email, code: ctx.body.code }), ctx)],
    ["POST", "/phone-code", ({ sdk, body: b }) => sdk.sendPhoneCode(b.phone, { locale: b.locale })],
    ["POST", "/phone-code/verify", async (ctx) => {
        const b = ctx.body;
        return result(await ctx.sdk.signInWithPhone({ phone: b.phone, code: b.code, name: b.name, locale: b.locale }), ctx);
    }],
    ["POST", "/verify-email", ({ sdk, body: b }) => sdk.verifyEmail(b.token)],
    ["POST", "/resend-verification", ({ sdk, body: b }) => sdk.resendVerification(b.email)],
    ["POST", "/forgot-password", ({ sdk, body: b }) => sdk.forgotPassword(b.email)],
    ["POST", "/reset-password", ({ sdk, body: b }) => sdk.resetPassword(b.token, b.password)],

    // Social sign-in: web keeps the flow's secret in a cookie, mobile gets it and sends it back with the callback URL
    ["GET", "/providers", async ({ sdk }) => ({ providers: await sdk.getProviders() })],
    ["POST", "/oauth/:provider/start", async (ctx) => {
        const { url, secret } = await ctx.sdk.startProviderSignIn(ctx.params.provider!, { redirectTo: ctx.body.redirectTo, locale: ctx.body.locale });
        if (ctx.req.tokenMode) return { url, flowSecret: secret };
        ctx.out[COOKIES.flow] = secret;
        return { url };
    }],
    ["POST", "/oauth/callback", async (ctx) => {
        const secret = ctx.body.flowSecret ?? ctx.req.flowSecret ?? undefined;
        if (!ctx.req.tokenMode) ctx.out[COOKIES.flow] = ""; // used up either way
        if (typeof ctx.body.url !== "string") throw new AuthError("url is required", 422, "VALIDATION_ERROR");
        const r = await ctx.sdk.handleRedirect(ctx.body.url, { secret });
        if (!r || "linked" in r) throw new AuthError("The URL has no sign-in result", 400, "VALIDATION_ERROR");
        return result(r, ctx);
    }],
    ["POST", "/oauth/:provider/native", async (ctx) => {
        const b = ctx.body;
        return result(await ctx.sdk.signInWithIdToken({
            provider: ctx.params.provider!, idToken: b.idToken, accessToken: b.accessToken, nonce: b.nonce, name: b.name, locale: b.locale,
        }), ctx);
    }],

    // Session
    ["POST", "/refresh", async (ctx) => {
        await ctx.sdk.refresh();
        return ctx.req.tokenMode ? { ...ok, tokens: ctx.tokens() } : ok;
    }],
    ["POST", "/logout", async ({ sdk }) => {
        await sdk.logout();
        return ok;
    }],
    ["GET", "/me", async ({ sdk }) => {
        const user = await sdk.getSession();
        if (!user) throw new AuthError("Not signed in", 401, "NOT_SIGNED_IN");
        return { user };
    }],
    ["PATCH", "/me", async ({ sdk, body: b }) => ({ user: await sdk.updateProfile({ name: b.name, locale: b.locale }) })],
    ["DELETE", "/me", async ({ sdk, body: b }) => {
        await sdk.deleteAccount(b.password !== undefined ? { password: b.password, twoFactorCode: b.twoFactorCode } : { code: b.code, twoFactorCode: b.twoFactorCode });
        return ok;
    }],
    ["POST", "/me/delete-code", async ({ sdk }) => {
        await sdk.requestAccountDeletionCode();
        return ok;
    }],

    // Account
    ["POST", "/password", ({ sdk, body: b }) => sdk.changePassword({ currentPassword: b.currentPassword, newPassword: b.newPassword })],
    ["POST", "/email", async ({ sdk, body: b }) => {
        await sdk.changeEmail({ newEmail: b.newEmail, password: b.password });
        return ok;
    }],
    ["POST", "/phone", ({ sdk, body: b }) => sdk.addPhone(b.phone)],
    ["POST", "/phone/verify", async ({ sdk, body: b }) => ({ user: await sdk.verifyPhone({ phone: b.phone, code: b.code }) })],
    ["DELETE", "/phone", async ({ sdk }) => {
        await sdk.removePhone();
        return ok;
    }],
    ["DELETE", "/providers/:provider", async ({ sdk, params }) => {
        await sdk.unlinkProvider(params.provider!);
        return ok;
    }],
    ["GET", "/sessions", async ({ sdk }) => ({ sessions: await sdk.listSessions() })],
    ["DELETE", "/sessions/:id", async ({ sdk, params }) => {
        await sdk.revokeSession(params.id!);
        return ok;
    }],
    ["POST", "/sessions/revoke-others", async ({ sdk }) => ({ revoked: await sdk.revokeOtherSessions() })],
    ["POST", "/2fa/setup", async ({ sdk }) => ({ ...(await sdk.setupTwoFactor()) })],
    ["POST", "/2fa/enable", ({ sdk, body: b }) => sdk.enableTwoFactor(b.code)],
    ["POST", "/2fa/disable", async ({ sdk, body: b }) => {
        await sdk.disableTwoFactor(b.code);
        return ok;
    }],

    // Passkeys: the browser (or the native passkey API) answers the options; the platform checks it for the origin/rpId
    ["POST", "/passkeys/register/options", (ctx) => ctx.sdk.getPasskeyRegistrationOptions(passkeyContext(ctx))],
    ["POST", "/passkeys/register/verify", async (ctx) =>
        ({ passkey: await ctx.sdk.verifyPasskeyRegistration({ response: ctx.body.response, name: ctx.body.name, ...passkeyContext(ctx) }) })],
    ["POST", "/passkeys/login/options", (ctx) => ctx.sdk.getPasskeySignInOptions({ email: ctx.body.email, ...passkeyContext(ctx) })],
    ["POST", "/passkeys/login/verify", async (ctx) => result(await ctx.sdk.verifyPasskeySignIn({ response: ctx.body.response, ...passkeyContext(ctx) }), ctx)],
    ["GET", "/passkeys", async ({ sdk }) => ({ passkeys: await sdk.listPasskeys() })],
    ["PATCH", "/passkeys/:id", async ({ sdk, params, body: b }) => ({ passkey: await sdk.renamePasskey(params.id!, b.name) })],
    ["DELETE", "/passkeys/:id", async ({ sdk, params }) => {
        await sdk.deletePasskey(params.id!);
        return ok;
    }],
];

/** "/sessions/:id" against "/sessions/abc" → { id: "abc" }, or null */
const match = (pattern: string, path: string) => {
    const want = pattern.split("/");
    const got = path.replace(/\/+$/, "").split("/");
    if (want.length !== got.length) return null;
    const params: Record<string, string> = {};
    for (let i = 0; i < want.length; i++) {
        if (want[i]!.startsWith(":")) params[want[i]!.slice(1)] = decodeURIComponent(got[i]!);
        else if (want[i] !== got[i]) return null;
    }
    return params;
};

const error = (status: number, code: string, message: string): AuthResponse => ({ status, body: { error: { code, message } } });

/** The standard auth API for one project: `handle` serves /auth/*, `verifyAccessToken` protects your own endpoints */
export function createAuthApi(config: AuthApiConfig) {
    if (!config.baseUrl) throw new Error("baseUrl is required (the Multi Auth platform URL)");
    if (!config.secretKey?.startsWith("sk_")) throw new Error("secretKey must be a secret key (sk_…)");
    let verifier: SDKClient | null = null;

    return {
        /** Runs one request of the standard auth API */
        async handle(req: AuthRequest): Promise<AuthResponse> {
            let found: { route: Route; params: Record<string, string> } | null = null;
            for (const route of ROUTES) {
                const params = route[0] === req.method ? match(route[1], req.path) : null;
                if (params) {
                    found = { route, params };
                    break;
                }
            }
            if (!found) return error(404, "NOT_FOUND", "Unknown auth endpoint");
            if (!req.tokenMode && req.method !== "GET" && req.requestedWith !== "multi-auth") {
                return error(403, "CSRF", "Missing X-Requested-With header");
            }

            const { sdk, storage } = clientFor(config, req);
            const before = JSON.stringify(storage.get());
            const out: NonNullable<AuthResponse["cookies"]> = {};
            const ctx: Ctx = { sdk, req, body: req.body ?? {}, params: found.params, out, tokens: () => storage.get() as Tokens | null };

            let response: AuthResponse;
            try {
                response = { status: 200, body: await found.route[2](ctx) };
            } catch (e) {
                if (!(e instanceof AuthError)) throw e;
                response = error(e.status || 502, e.code ?? "AUTH_ERROR", e.message);
            }

            // Cookie mode: whatever happened to the tokens (sign-in, refresh, sign-out) goes back into the cookies
            if (!req.tokenMode) {
                const after = storage.get() as Tokens | null;
                if (JSON.stringify(after) !== before) {
                    out[COOKIES.access] = after?.accessToken ?? "";
                    out[COOKIES.refresh] = after?.refreshToken ?? "";
                    if (after?.deviceToken) out[COOKIES.device] = after.deviceToken;
                }
                if (Object.keys(out).length) response.cookies = out;
            }
            return response;
        },

        /**
         * For your own endpoints: the user behind an access token (`Authorization: Bearer …` or the ma_at cookie), or
         * null. Checked locally against the platform's public keys (no network call per request): a sign-out or ban
         * shows up when the token expires (≤15 min). Where it must be immediate, use createSDKClient(…).verifyToken().
         */
        async verifyAccessToken(token: string | null | undefined) {
            if (!token) return null;
            verifier ??= createSDKClient({ baseUrl: config.baseUrl, apiKey: config.secretKey });
            const result = await verifier.verifyTokenLocally(token, { audience: "access" });
            return result.active ? { ...result.user, sessionId: result.sessionId } : null;
        },
    };
}

export type AuthApi = ReturnType<typeof createAuthApi>;
