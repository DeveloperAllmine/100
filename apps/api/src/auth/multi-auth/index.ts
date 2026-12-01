// Multi Auth server SDK 2.8.0 — copied from sdk-server/src/index.ts by scripts/sync-public-sdk.sh; don't edit here
export { SDKClient, createSDKClient, AuthError, memoryStorage } from "./client.js";
export type { AuthErrorCode } from "./client.js";
export type {
    SDKUser,
    SDKClientConfig,
    OAuthProvider,
    LinkedProvider,
    Impersonation,
    ProviderInfo,
    LinkedResponse,
    Tokens,
    TokenStorage,
    RegisterRequest,
    RegisterResponse,
    UpdateProfileRequest,
    TwoFactorChallenge,
    TwoFactorSetup,
    Session,
    Passkey,
    PasskeyContext,
    TokenVerification,
    LocalTokenVerification,
    LocalTokenInvalidReason,
    Locale,
    LoginRequest,
    LoginResponse,
    RefreshResponse,
    AuthEvent,
    AuthStateListener,
} from "./types.js";
export { createAuthApi, COOKIES, COOKIE_MAX_AGE } from "./auth-api.js";
export type { AuthApi, AuthApiConfig, AuthRequest, AuthResponse } from "./auth-api.js";
