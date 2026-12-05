import { useId, useState } from "react";
import type { Star } from "../../api/types";
import { ConfirmDialog } from "../../components/ConfirmDialog";
import { FigmaCloseIcon } from "../../components/icons";
import { ModalDialog } from "../../components/ModalDialog";
import { useDiscardGuard } from "../../hooks/useDiscardGuard";
import { CommentSection } from "./CommentSection";
import styles from "./StarFeedDialog.module.css";

interface StarCommentsDialogProps {
	star: Star;
	focusCommentId: string | null;
	myProfileId: string;
	reportFeedback: string | null;
	onClose: () => void;
	onCommentCreated: (id: string) => void;
	onCommentDeleted: () => void;
	onReport: (id: string) => void;
}

export function StarCommentsDialog({
	star,
	focusCommentId,
	myProfileId,
	reportFeedback,
	onClose,
	onCommentCreated,
	onCommentDeleted,
	onReport,
}: StarCommentsDialogProps) {
	const titleId = useId();
	const [draft, setDraft] = useState("");
	const [editDirty, setEditDirty] = useState(false);
	const { blocker } = useDiscardGuard(draft.trim().length > 0 || editDirty);

	return (
		<>
			<ModalDialog variant="card" labelledBy={titleId} onDismiss={onClose}>
				<header className={styles.header}>
					<h2 id={titleId}>별의 댓글</h2>
					<button
						type="button"
						className="icon-button"
						aria-label="댓글 닫기"
						onClick={onClose}
						data-autofocus
					>
						<FigmaCloseIcon />
					</button>
				</header>
				<div className={styles.scroll}>
					{reportFeedback && <p role="status">{reportFeedback}</p>}
					<CommentSection
						starId={star.id}
						ownerId={star.profileId}
						focusCommentId={focusCommentId}
						myProfileId={myProfileId}
						draft={draft}
						onDraftChange={setDraft}
						onEditDirtyChange={setEditDirty}
						onCommentCreated={onCommentCreated}
						onCommentDeleted={onCommentDeleted}
						onReport={onReport}
					/>
				</div>
			</ModalDialog>
			{blocker.state === "blocked" && (
				<ConfirmDialog
					message={
						editDirty
							? "저장하지 않은 수정 내용이 사라져요"
							: "작성 중인 댓글이 사라져요"
					}
					cancelLabel="계속 쓰기"
					confirmLabel="나가기"
					onCancel={() => blocker.reset()}
					onConfirm={() => blocker.proceed()}
				/>
			)}
		</>
	);
}
