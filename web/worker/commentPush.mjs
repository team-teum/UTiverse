import { generateRequestDetails } from "web-push";
import { moderate } from "./moderation.mjs";

function pushConfig(env) {
	try {
		const { origin, publicKey, privateKey, subject } = JSON.parse(
			env.WEB_PUSH_VAPID,
		);
		if (
			!env.WEB_PUSH_SUPABASE_KEY ||
			!URL.canParse(env.SUPABASE_URL) ||
			new URL(origin).protocol !== "https:" ||
			new URL(origin).origin !== origin ||
			!/^[A-Za-z0-9_-]{87}$/.test(publicKey) ||
			!/^[A-Za-z0-9_-]{43}$/.test(privateKey) ||
			!subject?.startsWith("mailto:")
		)
			return null;
		return { origin, publicKey, privateKey, subject };
	} catch {
		return null;
	}
}

async function rpc(env, name, args) {
	const response = await fetch(`${env.SUPABASE_URL}/rest/v1/rpc/${name}`, {
		method: "POST",
		headers: {
			apikey: env.WEB_PUSH_SUPABASE_KEY,
			"Content-Type": "application/json",
		},
		body: JSON.stringify(args),
		signal: AbortSignal.timeout(8_000),
	});
	if (!response.ok) throw new Error(`${name} failed (${response.status})`);
	return response;
}

async function removeStarPhotos(env) {
	const paths = await (
		await rpc(env, "pending_star_photo_removals", {})
	).json();
	if (!paths.length) return;
	const response = await fetch(
		`${env.SUPABASE_URL}/storage/v1/object/star-photos`,
		{
			method: "DELETE",
			headers: {
				apikey: env.WEB_PUSH_SUPABASE_KEY,
				"Content-Type": "application/json",
			},
			body: JSON.stringify({ prefixes: paths }),
			signal: AbortSignal.timeout(8_000),
		},
	);
	await response.body?.cancel();
	if (!response.ok)
		throw new Error(`Star photo removal failed (${response.status})`);
	await rpc(env, "complete_star_photo_removals", { paths });
}

async function deliver(env, { origin, ...vapidDetails }) {
	const devices = await (await rpc(env, "claim_comment_push", {})).json();
	const payload = JSON.stringify({
		web_push: 8030,
		notification: {
			title: "새 알림이 있어요",
			lang: "ko",
			navigate: `${origin}/notifications`,
		},
	});
	const results = await Promise.allSettled(
		devices.map(async (device) => {
			const endpoint = new URL(device.endpoint);
			if (
				endpoint.protocol !== "https:" ||
				!endpoint.hostname.endsWith(".push.apple.com") ||
				endpoint.port ||
				endpoint.username ||
				endpoint.password ||
				endpoint.hash
			) {
				throw new Error("Invalid Apple push endpoint");
			}
			const { headers, body } = generateRequestDetails(
				{
					endpoint: endpoint.href,
					keys: { p256dh: device.p256dh, auth: device.auth_secret },
				},
				payload,
				{ vapidDetails, TTL: 60 },
			);
			// Fetch rejects redirects, so endpoints and authorization cannot leave the provider.
			const response = await fetch(endpoint, {
				method: "POST",
				headers,
				body,
				redirect: "error",
				signal: AbortSignal.timeout(8_000),
			});
			await response.body?.cancel();
			if (response.status === 404 || response.status === 410) {
				await rpc(env, "remove_expired_comment_push", {
					login_id: device.session_id,
					old_endpoint: device.endpoint,
				});
			} else if (!response.ok) {
				throw new Error("Push service rejected delivery");
			}
		}),
	);
	const failures = results.filter(
		(result) => result.status === "rejected",
	).length;
	if (failures) console.warn("Comment push delivery failures:", failures);
}

export default {
	fetch(request, env) {
		const url = new URL(request.url);
		if (url.pathname === "/api/moderate") return moderate(request, env);
		if (url.pathname !== "/api/web-push/config")
			return env.ASSETS.fetch(request);
		const config = pushConfig(env);
		return Response.json(
			{ publicKey: config?.origin === url.origin ? config.publicKey : null },
			{
				status: request.method === "GET" ? 200 : 405,
				headers: { "Cache-Control": "no-store" },
			},
		);
	},
	async scheduled(_controller, env) {
		const config = pushConfig(env);
		await Promise.all([
			config && deliver(env, config),
			env.WEB_PUSH_SUPABASE_KEY &&
				URL.canParse(env.SUPABASE_URL) &&
				removeStarPhotos(env),
		]);
	},
};
