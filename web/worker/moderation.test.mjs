import assert from "node:assert/strict";
import test from "node:test";
import { moderate } from "./moderation.mjs";

const env = {
	MODERATION_SIGNING_KEY: "local-signing-key",
	OPENAI_API_KEY: "mock",
	SUPABASE_URL: "https://auth.example.test",
	SUPABASE_PUBLISHABLE_KEY: "mock",
};

test("local profile rules reject explicit contact details, not ordinary platform mentions", async (t) => {
	let retryAfter = 40;
	let reservations = 0;
	let modelCalls = 0;
	t.mock.method(globalThis, "fetch", async (url, options) => {
		if (url === `${env.SUPABASE_URL}/auth/v1/user`)
			return Response.json({ id: "test-user" });
		if (url === `${env.SUPABASE_URL}/rest/v1/rpc/reserve_moderation_request`) {
			assert.equal(options.headers.Authorization, "Bearer test");
			reservations++;
			return retryAfter === null
				? new Response(null, { status: 503 })
				: Response.json(retryAfter);
		}
		modelCalls++;
		assert.equal(url, "https://api.openai.com/v1/chat/completions");
		return Response.json({
			choices: [{ message: { content: '{"category":"ok"}' } }],
		});
	});
	const request = (fields) =>
		moderate(
			new Request("https://worker.example.test/api/moderate", {
				method: "POST",
				headers: { Authorization: "Bearer test" },
				body: JSON.stringify({
					surface: "profile",
					nickname: "여행자",
					tagline: "",
					...fields,
				}),
			}),
			env,
		);
	const profile = async (fields) => {
		const response = await request(fields);
		assert.equal(response.status, 200);
		return response.json();
	};
	for (const [tagline, category] of [
		["문의: 010-1234-5678", "privacy"],
		["카톡 아이디: sample_id", "spam"],
		["https://t.me/sample_id", "spam"],
	]) {
		const result = await profile({ tagline });
		assert.equal(result.verdict, "reject");
		assert.equal(result.category, category);
	}
	assert.equal(reservations, 0);
	const limited = await request({
		surface: "comment",
		text: "좋은 하루 보내세요.",
	});
	assert.equal(limited.status, 429);
	assert.equal(limited.headers.get("Retry-After"), "40");
	assert.equal((await limited.json()).token, undefined);
	retryAfter = null;
	assert.equal(
		(await request({ surface: "star", text: "테스트" })).status,
		503,
	);
	assert.equal(modelCalls, 0);
	retryAfter = 0;
	assert.equal((await profile({ nickname: "카카오 좋아" })).verdict, "allow");
	assert.equal(
		(await profile({ nickname: "⭐🌈🌌😀😀😀😀😀😀😀😀" })).verdict,
		"allow",
	);
	assert.equal(modelCalls, 2);
});

test("a self-harm classification allows a post without a care field", async (t) => {
	t.mock.method(globalThis, "fetch", async (url) => {
		if (url === `${env.SUPABASE_URL}/auth/v1/user`)
			return Response.json({ id: "test-user" });
		if (url === `${env.SUPABASE_URL}/rest/v1/rpc/reserve_moderation_request`)
			return Response.json(0);
		return Response.json({
			choices: [{ message: { content: '{"category":"self_harm"}' } }],
		});
	});
	const response = await moderate(
		new Request("https://worker.example.test/api/moderate", {
			method: "POST",
			headers: { Authorization: "Bearer test" },
			body: JSON.stringify({ surface: "star", text: "테스트 글" }),
		}),
		env,
	);
	assert.equal(response.status, 200);
	const result = await response.json();
	assert.equal(result.verdict, "allow");
	assert.equal(result.category, null);
	assert.ok(result.token);
	assert.equal("care" in result, false);
});
