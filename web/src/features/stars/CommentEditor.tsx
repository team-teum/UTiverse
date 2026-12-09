import {
	type FormEvent,
	useId,
	useLayoutEffect,
	useRef,
	useState,
} from "react";
import {
	ModerationError,
	ModerationRateLimitError,
} from "../../api/moderation";
import { repo } from "../../api/repository";
import { COMMENT_MAX_CHARS, type Comment } from "../../api/types";
import { ModerationDialog } from "../../components/ModerationDialog";
import { countChars, lengthError } from "../../lib/postText";
import styles from "./CommentSection.module.css";

export function CommentEditor({
	comment,
	onDirtyChange,
	onSaved,
	onClose,
}: {
	comment: Pick<Comment, "id" | "body">;
	onDirtyChange: (dirty: boolean) => void;
	onSaved: () => void;
	onClose: () => void;
}) {
	const [original] = useState(comment.body);
	const [body, setBody] = useState(original);
	const [saving, setSaving] = useState(false);
	const [validation, setValidation] = useState<string | null>(null);
	const [saveError, setSaveError] = useState<string | null>(null);
	const [moderation, setModeration] = useState<ModerationError | null>(null);
	const input = useRef<HTMLTextAreaElement>(null);
	const counterId = useId();
	const errorId = useId();
	const dirty = body.trim() !== original;
	const length = countChars(body);
	useLayoutEffect(() => input.current?.focus(), []);

	async function save(event: FormEvent) {
		event.preventDefault();
		if (saving || !dirty) return;
		const message = lengthError(body, COMMENT_MAX_CHARS);
		setValidation(message);
		if (message) {
			input.current?.focus();
			return;
		}
		setSaving(true);
		setSaveError(null);
		try {
			await repo.updateComment(comment.id, body);
			onClose();
			onSaved();
		} catch (error) {
			if (error instanceof ModerationError && error.outcome === "rejected")
				setModeration(error);
			else
				setSaveError(
					error instanceof ModerationRateLimitError
						? error.message
						: "댓글을 수정하지 못했어요. 다시 시도해 주세요.",
				);
			setSaving(false);
		}
	}

	return (
		<>
			<form
				className={styles.form}
				aria-label="댓글 수정"
				onSubmit={save}
				noValidate
			>
				<textarea
					ref={input}
					name="body"
					aria-label="수정할 댓글"
					aria-invalid={validation ? true : undefined}
					aria-describedby={validation ? `${counterId} ${errorId}` : counterId}
					required
					className={styles.input}
					rows={3}
					value={body}
					readOnly={saving}
					onChange={(event) => {
						const text = event.target.value;
						setBody(text);
						onDirtyChange(text.trim() !== original);
						setValidation(null);
						setSaveError(null);
					}}
				/>
				<div className={styles.formRow}>
					<span
						id={counterId}
						className={`${styles.counter} ${length > COMMENT_MAX_CHARS ? styles.over : ""}`}
					>
						{length}/{COMMENT_MAX_CHARS}
					</span>
					<div className={styles.actions}>
						<button
							type="button"
							className={styles.replyButton}
							disabled={saving}
							onClick={onClose}
						>
							취소
						</button>
						<button
							type="submit"
							className="button-plain"
							disabled={!dirty || saving}
						>
							{saving ? "저장 중…" : "저장"}
						</button>
					</div>
				</div>
				{validation && (
					<p id={errorId} className="error-text" role="alert">
						{validation}
					</p>
				)}
				{saveError && (
					<p className="error-text" role="alert">
						{saveError}
					</p>
				)}
			</form>
			{moderation && (
				<ModerationDialog
					notice={{
						kind: "rejected",
						target: "comment",
						category: moderation.category,
					}}
					onClose={() => {
						setModeration(null);
						input.current?.focus();
					}}
				/>
			)}
		</>
	);
}
