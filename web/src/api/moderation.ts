/** AI 검사가 거절한 이유의 범주. Worker(web/worker/moderation.mjs)가 돌려주는 이름과 같다. */
export type ModerationCategory =
	| "identity_hate"
	| "harassment"
	| "sexual"
	| "privacy"
	| "spam";

/**
 * 저장소가 글·댓글을 저장하지 않았을 때 던진다.
 * rejected: 올리지 못함(쓰던 글은 화면에 그대로 둔다) · pending: 운영진 확인 뒤 공개.
 */
export class ModerationError extends Error {
	readonly outcome: "rejected" | "pending";
	readonly category: ModerationCategory | null;

	constructor(
		outcome: "rejected" | "pending",
		category: ModerationCategory | null = null,
	) {
		super(
			outcome === "rejected"
				? "자동 검사에서 올릴 수 없는 글로 판단했어요."
				: "운영진 확인 뒤에 공개돼요.",
		);
		this.name = "ModerationError";
		this.outcome = outcome;
		this.category = category;
	}
}

export class ModerationRateLimitError extends Error {
	constructor() {
		super("잠시 뒤 다시 시도해 주세요. 쓴 내용은 그대로 있어요.");
		this.name = "ModerationRateLimitError";
	}
}

export type ModerationInput =
	| { surface: "star" | "comment"; text: string }
	| { surface: "profile"; nickname: string; tagline: string };

export interface ModerationResult {
	/** hold: 별·댓글은 저장하되 운영진 확인 뒤 공개 · reject: 프로필을 저장하지 않음 */
	verdict: "allow" | "hold" | "reject";
	category: ModerationCategory | null;
	/** DB 트리거가 확인하는 서명. 저장 요청의 x-utiverse-moderation 헤더로 보낸다. */
	token: string | null;
}

const CATEGORIES = new Set<string>([
	"identity_hate",
	"harassment",
	"sexual",
	"privacy",
	"spam",
]);

/**
 * Worker(/api/moderate)에 저장할 글을 검사받는다.
 * 검사 서버에 닿지 못하면 null: 토큰 없이 저장을 시도하고, 검사를 켠 DB가 거절한다.
 */
export async function checkModeration(
	input: ModerationInput,
	accessToken: string,
): Promise<ModerationResult | null> {
	const response = await fetch("/api/moderate", {
		method: "POST",
		headers: {
			Authorization: `Bearer ${accessToken}`,
			"Content-Type": "application/json",
		},
		body: JSON.stringify(input),
	}).catch(() => null);
	if (response?.status === 429) throw new ModerationRateLimitError();
	if (!response?.ok) return null;
	const data: unknown = await response.json().catch(() => null);
	if (typeof data !== "object" || data === null) return null;
	const { verdict, category, token } = data as Record<string, unknown>;
	if (verdict !== "allow" && verdict !== "hold" && verdict !== "reject")
		return null;
	return {
		verdict,
		category:
			typeof category === "string" && CATEGORIES.has(category)
				? (category as ModerationCategory)
				: null,
		token: typeof token === "string" ? token : null,
	};
}
