import { useId, useState } from "react";
import type { ModerationCategory } from "../api/moderation";
import { AssetImage } from "./AssetImage";
import { ModalDialog } from "./ModalDialog";
import styles from "./ModerationDialog.module.css";
import ui from "./SpaceUi.module.css";

type Target = "star" | "comment";

export type ModerationNotice =
	| { kind: "rejected"; target: Target; category: ModerationCategory | null }
	| { kind: "pending" }
	| {
			kind: "removed";
			target: Target;
			category: ModerationCategory | null;
			/** 내려간 글의 앞부분과 어디에 쓴 글인지 (예: "루미의 별, 11월 28일") */
			excerpt: string;
			where: string;
	  };

interface ModerationDialogProps {
	notice: ModerationNotice;
	onClose: () => void;
	/** 없으면 「다시 봐 주세요」가 준비 중 안내를 보여 준다. */
	onAppeal?: () => void;
}

/** 범주별 안내는 팀이 쓴 문구만 쓴다. 어떤 단어가 걸렸는지는 보여 주지 않는다. */
const REASONS: Record<ModerationCategory, string> = {
	identity_hate: "누군가의 정체성을 깎아내리는 표현이 있는 것 같아요.",
	harassment: "특정한 사람을 향한 공격적인 표현이 있는 것 같아요.",
	sexual: "상대가 원하지 않을 수 있는 몸이나 성에 대한 표현이 담긴 것 같아요.",
	privacy: "누군가를 알아볼 수 있는 정보가 담긴 것 같아요.",
	spam: "광고나 같은 내용의 반복으로 보여요.",
};

const FALLBACK_REASON = "유T버스 약속과 맞지 않는 표현이 있는 것 같아요.";

/** 글·댓글이 AI 검사에서 거절·보류됐거나 게시 뒤 내려갔을 때의 안내 (어두운 우주 모달). */
export function ModerationDialog({
	notice,
	onClose,
	onAppeal,
}: ModerationDialogProps) {
	const titleId = useId();
	const [appealNote, setAppealNote] = useState(false);

	function appeal() {
		if (onAppeal) onAppeal();
		else setAppealNote(true);
	}

	const appealButton = (
		<button type="button" className={ui.ghost} onClick={appeal}>
			다시 봐 주세요
		</button>
	);
	const appealStatus = appealNote && (
		<p className={styles.status} role="status">
			다시 봐 달라는 요청은 준비 중이에요.
		</p>
	);

	if (notice.kind === "pending") {
		return (
			<ModalDialog variant="space" labelledBy={titleId} onDismiss={onClose}>
				<span className={styles.spinner} aria-hidden="true" />
				<h2 id={titleId} className={`${ui.title} ${styles.center}`}>
					잠깐 확인하고 있어요
				</h2>
				<p className={`${ui.text} ${styles.center}`}>
					운영진이 한 번 더 읽은 뒤에 띄울게요. 끝나면 알려 드릴게요.
				</p>
				<div className={`${ui.actions} ${styles.centerActions}`}>
					<button
						type="button"
						className={ui.primary}
						onClick={onClose}
						data-autofocus
					>
						알겠어요
					</button>
				</div>
			</ModalDialog>
		);
	}

	const reason = notice.category ? REASONS[notice.category] : FALLBACK_REASON;
	const noun = notice.target === "star" ? "별" : "댓글";
	const title =
		notice.kind === "removed"
			? `올렸던 ${noun}이 내려졌어요`
			: notice.target === "star"
				? "이 별은 지금 띄울 수 없어요"
				: "이 댓글은 남길 수 없어요";

	return (
		<ModalDialog variant="space" labelledBy={titleId} onDismiss={onClose}>
			<div className={ui.head}>
				<h2 id={titleId} className={ui.title}>
					{title}
				</h2>
				<button
					type="button"
					className={ui.close}
					aria-label="닫기"
					onClick={onClose}
				>
					<AssetImage assetKey="icon.close" alt="" fallback="×" />
				</button>
			</div>
			{notice.kind === "removed" && (
				<p className={styles.quote}>
					“{notice.excerpt}” · {notice.where}
				</p>
			)}
			<p className={styles.reason}>
				{notice.kind === "removed"
					? `신고를 받아 운영진이 확인했어요. ${reason}`
					: reason}
			</p>
			<ul className={ui.info}>
				{notice.kind === "removed" ? (
					<>
						<li>7일 안에 다시 봐 달라고 요청할 수 있어요.</li>
						<li>같은 일이 반복되면 글쓰기가 잠시 멈출 수 있어요.</li>
					</>
				) : (
					<>
						<li>쓰던 글은 그대로 남아 있어요. 고쳐서 다시 올릴 수 있어요.</li>
						<li>
							잘못 본 것 같다면 다시 봐 달라고 요청해 주세요. 운영진이 직접
							읽어요.
						</li>
					</>
				)}
			</ul>
			<div className={ui.actions}>
				{appealButton}
				<button
					type="button"
					className={ui.primary}
					onClick={onClose}
					data-autofocus
				>
					{notice.kind === "removed" ? "확인했어요" : "고쳐 쓰기"}
				</button>
			</div>
			{appealStatus}
			{notice.kind === "rejected" && (
				<p className={styles.footnote}>자동 검사 결과라 틀릴 수 있어요.</p>
			)}
		</ModalDialog>
	);
}
