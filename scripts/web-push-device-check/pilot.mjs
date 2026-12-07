import { randomBytes } from "node:crypto";
import { readFile } from "node:fs/promises";
import { createServer } from "node:http";
import { createInterface } from "node:readline";
import { generateVAPIDKeys, sendNotification } from "web-push";

const port = 4363;
const origin = new URL(process.env.PILOT_ORIGIN ?? `http://127.0.0.1:${port}`);
if (
	origin.href !== `${origin.origin}/` ||
	(origin.protocol !== "https:" && origin.origin !== `http://127.0.0.1:${port}`)
) {
	throw new Error(
		"PILOT_ORIGIN must be the test HTTPS origin, or the local loopback URL.",
	);
}
const contact = process.env.PILOT_CONTACT;
if (!contact?.startsWith("mailto:"))
	throw new Error("Set PILOT_CONTACT to a mailto: address you control.");

const vapidKeys = generateVAPIDKeys();
const pairingCode = randomBytes(12).toString("base64url");
let subscription;
let sending = false;

const files = {
	"/": ["index.html", "text/html; charset=utf-8"],
	"/notifications": ["index.html", "text/html; charset=utf-8"],
	"/client.js": ["client.js", "text/javascript; charset=utf-8"],
	"/sw.js": ["sw.js", "text/javascript; charset=utf-8"],
	"/assets/app-icon-192.png": [
		"../../web/public/assets/brand/app-icon-192.png",
		"image/png",
	],
	"/assets/app-icon-512.png": [
		"../../web/public/assets/brand/app-icon-512.png",
		"image/png",
	],
};

function parseSubscription(input) {
	const endpoint = new URL(input?.endpoint);
	const host = endpoint.hostname;
	if (
		endpoint.protocol !== "https:" ||
		endpoint.username ||
		endpoint.password ||
		endpoint.port ||
		endpoint.hash ||
		!(
			host.endsWith(".push.apple.com") ||
			host === "fcm.googleapis.com" ||
			host === "updates.push.services.mozilla.com"
		)
	)
		throw new Error("Unsupported push provider");
	const { p256dh, auth } = input.keys ?? {};
	if (
		typeof p256dh !== "string" ||
		!/^B[\w-]{86}$/.test(p256dh) ||
		typeof auth !== "string" ||
		!/^[\w-]{22}$/.test(auth)
	) {
		throw new Error("Invalid subscription keys");
	}
	return { endpoint: endpoint.href, keys: { p256dh, auth } };
}

const server = createServer(async (req, res) => {
	const send = (status, body = "", type = "text/plain; charset=utf-8") => {
		res.writeHead(status, {
			"Content-Type": type,
			"Cache-Control": "no-store",
			"Content-Security-Policy":
				"default-src 'self'; style-src 'unsafe-inline'; frame-ancestors 'none'; base-uri 'none'",
			"X-Content-Type-Options": "nosniff",
			"Referrer-Policy": "no-referrer",
		});
		res.end(body);
	};
	const json = (body) => send(200, JSON.stringify(body), "application/json");
	const path = req.url?.split("?", 1)[0];
	if (req.method === "GET") {
		if (path === "/config.json")
			return json({ applicationServerKey: vapidKeys.publicKey });
		if (path === "/manifest.webmanifest") {
			const manifest = {
				id: "/",
				name: "유T버스 알림 테스트",
				short_name: "알림 테스트",
				lang: "ko",
				start_url: "/",
				scope: "/",
				display: "standalone",
				background_color: "#171027",
				icons: [192, 512].map((size) => ({
					src: `/assets/app-icon-${size}.png`,
					sizes: `${size}x${size}`,
					type: "image/png",
				})),
			};
			return send(200, JSON.stringify(manifest), "application/manifest+json");
		}
		if (path && Object.hasOwn(files, path)) {
			const [file, type] = files[path];
			try {
				return send(200, await readFile(new URL(file, import.meta.url)), type);
			} catch {
				return send(500);
			}
		}
		return send(404);
	}
	if (path !== "/subscription" || !["POST", "DELETE"].includes(req.method))
		return send(404);
	if (
		req.headers.origin !== origin.origin ||
		req.headers.authorization !== `Bearer ${pairingCode}`
	)
		return send(403);
	try {
		const chunks = [];
		let bytes = 0;
		for await (const chunk of req.iterator({ destroyOnReturn: false })) {
			bytes += chunk.length;
			if (bytes > 4096) return send(413);
			chunks.push(chunk);
		}
		const next = parseSubscription(
			JSON.parse(Buffer.concat(chunks).toString()),
		);
		if (subscription && subscription.endpoint !== next.endpoint)
			return send(409);
		subscription = req.method === "POST" ? next : undefined;
		return send(204);
	} catch {
		return send(400);
	}
});

server.listen(port, "127.0.0.1", () => {
	console.log(`Pilot: ${origin.origin} (loopback port ${port})`);
	console.log(`Pairing code: ${pairingCode}`);
	console.log(
		"Pair one test device, close or background the app, then press Enter here to send one test push.",
	);
});
createInterface({ input: process.stdin }).on("line", async () => {
	if (!subscription) return console.log("No paired device.");
	if (sending) return;
	sending = true;
	const target = subscription;
	try {
		const response = await sendNotification(
			target,
			JSON.stringify({
				web_push: 8030,
				notification: {
					title: "새 알림이 있어요",
					body: "알림 테스트예요.",
					lang: "ko",
					navigate: new URL("/notifications", origin).href,
				},
			}),
			{
				TTL: 60,
				timeout: 10_000,
				vapidDetails: { subject: contact, ...vapidKeys },
			},
		);
		console.log(
			`Push service accepted the test (HTTP ${response.statusCode}); check the device.`,
		);
	} catch (error) {
		const status =
			typeof error.statusCode === "number" ? error.statusCode : undefined;
		if ((status === 404 || status === 410) && subscription === target)
			subscription = undefined;
		console.log(
			status
				? `Push service returned HTTP ${status}.`
				: "Push could not be sent.",
		);
	} finally {
		sending = false;
	}
});
