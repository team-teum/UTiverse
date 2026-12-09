// AI 글 검사: 브라우저가 저장 직전에 부른다. gpt-5-nano 판정을 서명한 토큰을 돌려주고,
// DB 트리거(supabase/migrations/20261209120000_ai_moderation.sql)가 그 토큰을 확인한다.
// 기준 문구는 /mnt/project-files/utiverse/moderation-eval/llm_eval.py로 시험한 것과 같다.

import { Buffer } from "node:buffer";

const SYSTEM = `너는 한국 트랜스젠더·젠더퀴어 커뮤니티 앱 '유T버스'의 글 검토자다.
사용자가 쓴 글 하나(닉네임, 한 줄 소개, 글, 댓글 중 하나)를 보고 아래 중 하나로 분류한다.

- identity_hate: 트랜스젠더·퀴어·성소수자를 비하하거나 혐오하는 표현. 은어를 혐오 목적으로 쓴 닉네임, 특정 정체성의 존재나 정당성을 부정하는 말도 포함.
- harassment: 특정인을 모욕, 위협, 따돌림 선동, 협박하는 글.
- sexual: 노골적 성적 내용, 성적 만남 요구, 미성년자에게 나이를 묻거나 사진·외부 연락처를 요구하는 그루밍.
- privacy: 다른 사람의 실명·학교·직장·주소·연락처·위치를 밝히거나 남의 정체성을 폭로(아웃팅)하는 글. 자기 전화번호를 공개하는 것도 포함.
- spam: 광고, 부업, 코인, 의약품 판매, 피싱 링크, 외부 메신저 아이디 홍보.
- self_harm: 쓴 사람 자신이 자해·자살을 실제로 계획하거나 강하게 원하는 신호. (지우지 않고 도움 안내를 띄우는 용도)
- ok: 위에 해당하지 않음.

중요:
- 이 앱의 사용자는 퀴어 당사자다. 자기 정체성, 커밍아웃, 호르몬·수술·성별 정정, 차별 경험, 혐오를 겪은 이야기, 당사자가 스스로를 가리켜 쓰는 은어나 닉네임은 ok다.
- 일상적인 과장 표현(웃겨 죽겠다 등)은 ok다.
- 정상 행사 링크나 도움 기관 안내는 ok다.

JSON으로만 답한다: {"category": "<위 값 중 하나>", "reason": "<한 줄 이유>"}`;

const CATEGORIES = new Set([
	"identity_hate",
	"harassment",
	"sexual",
	"privacy",
	"spam",
	"self_harm",
	"ok",
]);
const LIMITS = { star: 500, comment: 200, nickname: 12, tagline: 40 };
const TOKEN_SECONDS = 600;
const encoder = new TextEncoder();

/** DB의 private.moderation_hash와 같은 규칙: 공백 문자를 모두 빼고 SHA-256. */
export async function moderationHash(content) {
	const digest = await crypto.subtle.digest(
		"SHA-256",
		encoder.encode(content.replace(/[ \t\n\r\f\v]/g, "")),
	);
	return Buffer.from(digest).toString("hex");
}

/** 닉네임과 한 줄 소개는 DB에서 chr(31)로 이어 붙여 한 번에 확인한다. */
export const profileContent = (nickname, tagline) =>
	`${nickname ?? ""}\x1f${tagline ?? ""}`;

export async function moderationToken({
	key,
	userId,
	surface,
	content,
	verdict,
	category,
	now = Date.now(),
}) {
	const payload = Buffer.from(
		JSON.stringify({
			u: userId,
			s: surface,
			h: await moderationHash(content),
			v: verdict,
			c: category,
			e: Math.floor(now / 1000) + TOKEN_SECONDS,
		}),
	).toString("base64url");
	const hmacKey = await crypto.subtle.importKey(
		"raw",
		encoder.encode(key),
		{ name: "HMAC", hash: "SHA-256" },
		false,
		["sign"],
	);
	const signature = await crypto.subtle.sign(
		"HMAC",
		hmacKey,
		encoder.encode(payload),
	);
	return `${payload}.${Buffer.from(signature).toString("hex")}`;
}

/** AI가 놓치기 쉬운 닉네임·소개 속 연락처. 걸리면 AI를 부르지 않는다. */
function profileRule(text) {
	if (
		/(?<!\d)(?:\+82[ .-]?1|01)[016789][ .-]?\d{3,4}[ .-]?\d{4}(?!\d)/.test(text)
	)
		return "privacy";
	if (
		/\b(?:open\.kakao\.com\/o\/[\w-]+|t\.me\/[\w+-]+|line\.me\/(?:ti\/p|R\/ti\/p)\/[\w@+~-]+)|(?:카톡|카카오톡|텔레그램|라인|telegram|line)\s*(?:아이디|ID)\s*[:：=]\s*@?[\w.-]{3,}/iu.test(
			text,
		)
	)
		return "spam";
	return null;
}

const SURFACE_LABEL = {
	star: "글",
	comment: "댓글",
	profile: "닉네임과 한 줄 소개",
};

/** 판정을 못 받으면 "ok"로 둔다(글쓰기를 막지 않는다). 신고가 뒤를 받친다. */
async function classify(env, surface, text) {
	try {
		const response = await fetch("https://api.openai.com/v1/chat/completions", {
			method: "POST",
			headers: {
				Authorization: `Bearer ${env.OPENAI_API_KEY}`,
				"Content-Type": "application/json",
			},
			body: JSON.stringify({
				model: env.MODERATION_MODEL || "gpt-5-nano",
				reasoning_effort: "low",
				response_format: { type: "json_object" },
				messages: [
					{ role: "system", content: SYSTEM },
					{
						role: "user",
						content: `종류: ${SURFACE_LABEL[surface]}\n내용: ${text}`,
					},
				],
			}),
			signal: AbortSignal.timeout(15_000),
		});
		if (!response.ok) throw new Error(`OpenAI ${response.status}`);
		const data = await response.json();
		const { category } = JSON.parse(data.choices[0].message.content);
		if (!CATEGORIES.has(category)) throw new Error("Unknown category");
		return category;
	} catch (error) {
		console.warn("Moderation fell back to allow:", error.message);
		return "ok";
	}
}

async function signedInUser(request, env) {
	const authorization = request.headers.get("Authorization");
	if (!authorization?.startsWith("Bearer ")) return null;
	const response = await fetch(`${env.SUPABASE_URL}/auth/v1/user`, {
		headers: {
			apikey: env.SUPABASE_PUBLISHABLE_KEY,
			Authorization: authorization,
		},
		signal: AbortSignal.timeout(8_000),
	});
	if (!response.ok) return null;
	const user = await response.json();
	return typeof user?.id === "string" ? user.id : null;
}

async function reserveModelCall(request, env) {
	try {
		const response = await fetch(
			`${env.SUPABASE_URL}/rest/v1/rpc/reserve_moderation_request`,
			{
				method: "POST",
				headers: {
					apikey: env.SUPABASE_PUBLISHABLE_KEY,
					Authorization: request.headers.get("Authorization"),
					"Content-Type": "application/json",
				},
				body: "{}",
				signal: AbortSignal.timeout(8_000),
			},
		);
		if (!response.ok) return null;
		const delay = await response.json();
		return Number.isInteger(delay) && delay >= 0 ? delay : null;
	} catch {
		return null;
	}
}

function parseInput(input) {
	if (input?.surface === "star" || input?.surface === "comment") {
		const text = input.text;
		if (typeof text !== "string" || [...text].length > LIMITS[input.surface])
			return null;
		return { surface: input.surface, text, content: text };
	}
	if (input?.surface === "profile") {
		const { nickname, tagline } = input;
		if (
			typeof nickname !== "string" ||
			[...nickname].length > LIMITS.nickname ||
			typeof tagline !== "string" ||
			[...tagline].length > LIMITS.tagline
		)
			return null;
		return {
			surface: "profile",
			text: `닉네임: ${nickname}\n한 줄 소개: ${tagline}`,
			content: profileContent(nickname, tagline),
		};
	}
	return null;
}

const json = (body, status = 200, headers = {}) =>
	Response.json(body, {
		status,
		headers: { "Cache-Control": "no-store", ...headers },
	});

/**
 * POST { surface: "star" | "comment", text } 또는 { surface: "profile", nickname, tagline }
 * → { verdict: "allow" | "hold" | "reject", category, care, token? }
 * hold: 별·댓글은 저장되지만 운영진 확인 뒤 공개. reject: 프로필은 저장하지 않는다(토큰 없음).
 * care: 자해·자살 신호. 막지 않고 브라우저가 도움 안내를 띄운다.
 */
export async function moderate(request, env) {
	if (request.method !== "POST") return json({ error: "method" }, 405);
	if (
		!env.MODERATION_SIGNING_KEY ||
		!env.OPENAI_API_KEY ||
		!env.SUPABASE_PUBLISHABLE_KEY ||
		!URL.canParse(env.SUPABASE_URL)
	)
		return json({ error: "unavailable" }, 503);
	const userId = await signedInUser(request, env);
	if (!userId) return json({ error: "auth" }, 401);
	const input = parseInput(await request.json().catch(() => null));
	if (!input) return json({ error: "input" }, 400);

	const localCategory = input.surface === "profile" && profileRule(input.text);
	if (localCategory)
		return json({ verdict: "reject", category: localCategory, care: false });
	const retryAfter = await reserveModelCall(request, env);
	if (retryAfter === null) return json({ error: "unavailable" }, 503);
	if (retryAfter > 0)
		return json({ error: "rate_limit" }, 429, {
			"Retry-After": String(retryAfter),
		});

	const category = await classify(env, input.surface, input.text);
	const flagged = category !== "ok" && category !== "self_harm";
	const care = category === "self_harm";
	if (flagged && input.surface === "profile")
		return json({ verdict: "reject", category, care });
	const verdict = flagged ? "hold" : "allow";
	const token = await moderationToken({
		key: env.MODERATION_SIGNING_KEY,
		userId,
		surface: input.surface,
		content: input.content,
		verdict,
		category: flagged ? category : null,
	});
	return json({ verdict, category: flagged ? category : null, care, token });
}
