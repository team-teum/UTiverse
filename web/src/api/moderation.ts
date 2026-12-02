/** AI 검사가 거절한 이유의 범주. 서버(Edge Function)가 돌려주는 이름과 같다. */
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

/** 샌드박스 전용: 실제 AI 대신 정해진 문구로 팝업 흐름을 확인한다. */
export function sandboxModeration(body: string): ModerationError | null {
	if (body.includes("#거절테스트")) {
		return new ModerationError("rejected", "identity_hate");
	}
	if (body.includes("#확인테스트")) return new ModerationError("pending");
	return null;
}
