/**
 * OLM app helper for React Native and Expo apps.
 *
 * One file, no dependencies and no native code: copy it into an app, or depend
 * on the package. It only parses strings and calls `fetch`; reading the install
 * referrer and the opening URL is done with whatever the app already uses
 * (expo-application, expo-linking, react-native's Linking).
 *
 * See docs/genel.md for how the pieces fit together.
 */

export interface Campaign {
	source?: string;
	medium?: string;
	campaign?: string;
	term?: string;
	content?: string;
}

const UTM_TO_FIELD = {
	utm_source: "source",
	utm_medium: "medium",
	utm_campaign: "campaign",
	utm_term: "term",
	utm_content: "content",
} as const;

function decode(value: string): string {
	try {
		return decodeURIComponent(value.replace(/\+/g, " "));
	} catch {
		return value;
	}
}

/**
 * Parses a query string by hand: React Native's `URL` does not understand
 * custom schemes such as `myapp://screen?x=1`.
 */
export function parseQuery(query: string): Record<string, string> {
	const out: Record<string, string> = {};
	for (const pair of query.replace(/^[?#]/, "").split("&")) {
		if (!pair) continue;
		const at = pair.indexOf("=");
		const key = decode(at === -1 ? pair : pair.slice(0, at));
		if (key) out[key] = at === -1 ? "" : decode(pair.slice(at + 1));
	}
	return out;
}

/** Query parameters of any URL, including custom-scheme deeplinks. */
export function paramsFromUrl(url: string): Record<string, string> {
	const hashAt = url.indexOf("#");
	const withoutHash = hashAt === -1 ? url : url.slice(0, hashAt);
	const queryAt = withoutHash.indexOf("?");
	return queryAt === -1 ? {} : parseQuery(withoutHash.slice(queryAt + 1));
}

function campaignFromParams(params: Record<string, string>): Campaign | null {
	const campaign: Campaign = {};
	let found = false;
	for (const [key, field] of Object.entries(UTM_TO_FIELD) as Array<[keyof typeof UTM_TO_FIELD, keyof Campaign]>) {
		const value = params[key]?.trim();
		if (value) {
			campaign[field] = value;
			found = true;
		}
	}
	return found ? campaign : null;
}

/**
 * The campaign a deeplink or universal link carries, or null when it has no
 * `utm_*` parameters. Call it with the URL the app was opened with and send the
 * result to the app's analytics.
 */
export function campaignFromUrl(url: string | null | undefined): Campaign | null {
	return url ? campaignFromParams(paramsFromUrl(url)) : null;
}

export interface InstallReferrer {
	/** Short name of the OLM link the install came from; null for organic installs. */
	link: string | null;
	/** Screen to open after the first launch, as a deeplink with its parameters. */
	deeplink: string | null;
	campaign: Campaign | null;
	/** Everything else the link carried (its own parameters, without the `olm_*` keys). */
	params: Record<string, string>;
}

/**
 * Parses the Google Play install referrer. OLM adds `olm_link` and, when the
 * link has one, `olm_deeplink` next to the campaign parameters.
 */
export function parseInstallReferrer(referrer: string | null | undefined): InstallReferrer {
	const all = parseQuery(referrer ?? "");
	const { olm_link: link, olm_deeplink: deeplink, ...params } = all;
	return { link: link || null, deeplink: deeplink || null, campaign: campaignFromParams(params), params };
}

export interface InstallReport {
	/** False when the install did not come from an OLM link (or the link no longer exists). */
	attributed: boolean;
	deeplink: string | null;
	params: Record<string, string>;
}

type FetchLike = (
	url: string,
	init?: { method?: string; headers?: Record<string, string>; body?: string },
) => Promise<{ ok: boolean; json(): Promise<unknown> }>;

const trimSlash = (value: string) => value.replace(/\/+$/, "");

/**
 * Tells OLM about a first launch so the link's download count goes up. Call it
 * once per installation and remember that it was sent; `installId` makes
 * repeats harmless. Never throws: a failed report must not break app start-up.
 *
 * @param options.endpoint Origin of the OLM instance, e.g. `https://go.example.com`.
 * @param options.installId A random id the app generates once and stores.
 * @param options.referrer The raw Play install referrer (Android only).
 */
export async function reportInstall(options: {
	endpoint: string;
	installId: string;
	platform: "android" | "ios";
	referrer?: string | null;
	fetch?: FetchLike;
}): Promise<InstallReport> {
	const none: InstallReport = { attributed: false, deeplink: null, params: {} };
	// Organic installs have nothing to attribute; skip the request entirely.
	if (!parseInstallReferrer(options.referrer).link) return none;
	try {
		const send = options.fetch ?? (globalThis.fetch as unknown as FetchLike);
		const response = await send(`${trimSlash(options.endpoint)}/api/installs`, {
			method: "POST",
			headers: { "content-type": "application/json" },
			body: JSON.stringify({ installId: options.installId, platform: options.platform, referrer: options.referrer }),
		});
		if (!response.ok) return none;
		const body = (await response.json()) as Partial<InstallReport>;
		return { attributed: body.attributed === true, deeplink: body.deeplink ?? null, params: body.params ?? {} };
	} catch {
		return none;
	}
}

export interface ResolvedLink {
	deeplink: string | null;
	webUrl: string;
	params: Record<string, string>;
}

/**
 * Only for apps opened through a Universal Link / App Link on an OLM custom
 * domain: the OS hands the app the short URL, and this asks OLM which screen it
 * stands for. Returns null when the URL is not a short link or cannot be resolved.
 */
export async function resolveShortLink(url: string, fetchImpl?: FetchLike): Promise<ResolvedLink | null> {
	const match = /^(https:\/\/[^/?#]+)\/([^/?#]+)(\?[^#]*)?/.exec(url);
	if (!match) return null;
	const [, origin, slug, query = ""] = match;
	try {
		const send = fetchImpl ?? (globalThis.fetch as unknown as FetchLike);
		const response = await send(`${origin}/api/resolve/${slug}${query}`);
		if (!response.ok) return null;
		const body = (await response.json()) as Partial<ResolvedLink>;
		if (typeof body.webUrl !== "string") return null;
		return { deeplink: body.deeplink ?? null, webUrl: body.webUrl, params: body.params ?? {} };
	} catch {
		return null;
	}
}
