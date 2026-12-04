import { useEffect, useRef, useState, useSyncExternalStore } from "react";
import { repo } from "../../api/repository";
import {
	REACTION_TYPES,
	type ReactionSummary,
	type ReactionType,
} from "../../api/types";
import { useParticipation } from "../auth/ParticipationGate";
import { reportTourAction } from "../tour/tourStore";
import styles from "./ReactionBar.module.css";

// 알록달록한 이모지와 선택된 반응의 배경색.
const REACTIONS: Record<
	ReactionType,
	{ label: string; emoji: string; tone: string }
> = {
	empathy: { label: "공감", emoji: "💗", tone: "pink" },
	cheer: { label: "응원", emoji: "👏", tone: "yellow" },
	metoo: { label: "나도 그래", emoji: "🙋", tone: "sky" },
	hug: { label: "토닥토닥", emoji: "🤗", tone: "peach" },
	sparkle: { label: "반짝", emoji: "✨", tone: "lilac" },
};

// A sandbox repository always uses the same test profile for reactions.
const readReactionScope = repo.readScope ?? (() => 0);

/** 긍정 반응 5종. 개수만 보이고 누가 눌렀는지는 보이지 않는다. */
export function ReactionBar({
	starId,
	tourTarget,
}: {
	starId: string;
	tourTarget: boolean;
}) {
	const authorize = useParticipation();
	const scope = useSyncExternalStore(repo.subscribe, readReactionScope);
	const [summary, setSummary] = useState<{
		starId: string;
		scope: number;
		data: ReactionSummary | null;
	} | null>(null);
	const current =
		summary?.scope === scope && summary.starId === starId ? summary : null;
	const data = current?.data;
	const [revision, setRevision] = useState(0);
	const [pending, setPending] = useState(false);
	const [failed, setFailed] = useState(false);
	const lastPress = useRef(0);

	// Other posts and unrelated writes cannot change this summary.
	// biome-ignore lint/correctness/useExhaustiveDependencies: a successful toggle or retry reloads this post alone.
	useEffect(() => {
		let active = true;
		repo.getReactions(starId).then(
			(data) => active && setSummary({ starId, scope, data }),
			() => active && setSummary({ starId, scope, data: null }),
		);
		return () => {
			active = false;
		};
	}, [scope, starId, revision]);

	async function toggle(type: ReactionType) {
		// 진행 중이거나 150ms 안의 연타는 무시한다.
		const now = Date.now();
		if (!data || pending || now - lastPress.current < 150) return;
		lastPress.current = now;
		setPending(true);
		setFailed(false);
		try {
			if (!(await authorize())) return;
			await repo.toggleReaction(starId, type);
			setRevision((value) => value + 1);
			reportTourAction("reaction");
		} catch {
			setFailed(true);
		} finally {
			setPending(false);
		}
	}

	return (
		<div>
			<ul
				className={styles.bar}
				aria-label="반응"
				data-tour={tourTarget ? "reactions" : undefined}
			>
				{REACTION_TYPES.map((type) => {
					const pressed = data?.mine.includes(type) ?? false;
					const count = data?.counts[type] ?? 0;
					return (
						<li key={type}>
							<button
								type="button"
								className={`${styles.reaction} ${styles[REACTIONS[type].tone]} ${pressed ? styles.pressed : ""}`}
								aria-pressed={pressed}
								aria-label={`${REACTIONS[type].label} ${count}개`}
								disabled={!data}
								aria-disabled={pending}
								onClick={() => toggle(type)}
							>
								<span className={styles.iconRow} aria-hidden="true">
									<span className={styles.emoji}>{REACTIONS[type].emoji}</span>
									{count > 0 && <span className={styles.count}>{count}</span>}
								</span>
								<span className={styles.label} aria-hidden="true">
									{REACTIONS[type].label}
								</span>
							</button>
						</li>
					);
				})}
			</ul>
			{current && !data && (
				<p className="error-text" role="status">
					반응을 불러오지 못했어요.{" "}
					<button
						type="button"
						className="button-plain"
						onClick={() => setRevision((value) => value + 1)}
					>
						다시 불러오기
					</button>
				</p>
			)}
			{failed && (
				<p className="error-text" role="alert">
					반응을 저장하지 못했어요. 다시 눌러 주세요.
				</p>
			)}
		</div>
	);
}
