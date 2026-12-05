import { type FormEvent, useEffect, useId, useRef, useState } from "react";
import { ModerationError } from "../../api/moderation";
import { repo } from "../../api/repository";
import { COMMENT_MAX_CHARS, type Comment } from "../../api/types";
import { ConfirmDialog } from "../../components/ConfirmDialog";
import { ModerationDialog } from "../../components/ModerationDialog";
import { useRepositoryData } from "../../hooks/useRepositoryData";
import { commentsByParent } from "../../lib/commentThreads";
import { formatRelative } from "../../lib/dateFormat";
import { preferredScrollBehavior } from "../../lib/motion";
import { countChars, lengthError } from "../../lib/postText";
import { AuthDialog } from "../auth/AuthDialog";
import { queueNewTrail } from "../universe/pendingTrails";
import { CommentEditor } from "./CommentEditor";
import styles from "./CommentSection.module.css";

interface CommentSubmission {
	body: string;
	parentId: string | null;
}

interface CommentSectionProps {
	starId: string;
	onCommentCreated: (id: string) => void;
	onCommentDeleted: () => void;
	/** 이 댓글로 스크롤하고 잠깐 강조 */
	focusCommentId?: string | null;
	/** 별 주인 (점 색: 주인 분홍 · 다른 사람 하늘) */
	ownerId: string;
	myProfileId: string;
	draft: string;
	onDraftChange: (draft: string) => void;
	onEditDirtyChange: (dirty: boolean) => void;
	/** 남의 댓글 신고 */
	onReport?: (commentId: string) => void;
}

/**
 * 댓글 목록(시간순)과 입력 칸. 「답글」로 대댓글을 달면 그 아래로 가지처럼 이어진다(별자리 가지와 같은 관계).
 * 입력 중인 글은 부모가 들고 있다(닫기 확인용).
 */
export function CommentSection({
	starId,
	onCommentCreated,
	onCommentDeleted,
	ownerId,
	focusCommentId = null,
	myProfileId,
	draft,
	onDraftChange,
	onEditDirtyChange,
	onReport,
}: CommentSectionProps) {
	const headingId = useId();
	const counterId = useId();
	const validationId = useId();
	const normId = useId();
	const inputRef = useRef<HTMLTextAreaElement>(null);
	const [validationError, setValidationError] = useState<string | null>(null);
	const { data: comments, error } = useRepositoryData(
		`comments:${starId}`,
		() => repo.listComments(starId),
	);
	const [submitting, setSubmitting] = useState(false);
	const [submitError, setSubmitError] = useState<string | null>(null);
	const [deleting, setDeleting] = useState<Comment | null>(null);
	const [editing, setEditing] = useState<{
		id: string;
		trigger: HTMLButtonElement;
	} | null>(null);
	const [editSaved, setEditSaved] = useState(false);
	const [deleteError, setDeleteError] = useState<string | null>(null);
	const [replyTo, setReplyTo] = useState<Comment | null>(null);
	const [moderation, setModeration] = useState<ModerationError | null>(null);
	// 댓글은 회원가입·로그인한 사람만 (샌드박스도 같은 흐름). 가입하면 쓰던 댓글을 그대로 등록한다.
	const { data: session } = useRepositoryData("session", () =>
		repo.getSession(),
	);
	const [authIntent, setAuthIntent] = useState<{
		submission: CommentSubmission | null;
	} | null>(null);
	const hasComments = Boolean(comments?.length);

	useEffect(() => {
		if (!focusCommentId || !hasComments) return;
		const comment = document.getElementById(`comment-${focusCommentId}`);
		comment?.focus({ preventScroll: true });
		comment?.scrollIntoView({
			block: "center",
			behavior: preferredScrollBehavior(),
		});
	}, [focusCommentId, hasComments]);

	const byParent = commentsByParent(comments ?? []);
	const length = countChars(draft);
	const signInOnly = session === null && length === 0;

	function validate() {
		const message = lengthError(draft, COMMENT_MAX_CHARS);
		setValidationError(message);
		inputRef.current?.setCustomValidity(message ?? "");
		return message === null;
	}

	async function handleSubmit(event: FormEvent) {
		event.preventDefault();
		if (submitting) return;
		if (!signInOnly && !validate()) {
			inputRef.current?.focus();
			return;
		}
		const submission = signInOnly
			? null
			: { body: draft.trim(), parentId: replyTo?.id ?? null };
		setSubmitting(true);
		setSubmitError(null);
		try {
			if (!(await repo.getSession())) {
				setAuthIntent({ submission });
				return;
			}
			if (submission) await submitNow(submission);
		} catch {
			setSubmitError("로그인 상태를 확인하지 못했어요. 다시 시도해 주세요.");
		} finally {
			setSubmitting(false);
		}
	}

	async function submitNow({ body, parentId }: CommentSubmission) {
		setSubmitting(true);
		setSubmitError(null);
		try {
			// 실패해도 댓글 등록은 계속하고, 이미 있는 자취는 다시 알리지 않는다.
			const before =
				ownerId === myProfileId
					? null
					: await repo.getGlobeLinks().catch(() => null);
			const comment = await repo.createComment(starId, body, parentId);
			queueNewTrail(before, comment.author.id, ownerId);
			onCommentCreated(comment.id);
			onDraftChange("");
			setReplyTo(null);
		} catch (cause) {
			if (cause instanceof ModerationError) setModeration(cause);
			else setSubmitError("댓글을 저장하지 못했어요. 다시 시도해 주세요.");
		} finally {
			setSubmitting(false);
		}
	}

	async function confirmDelete() {
		if (!deleting) return;
		const target = deleting;
		setDeleting(null);
		setDeleteError(null);
		try {
			await repo.deleteComment(target.id);
			onCommentDeleted();
		} catch {
			setDeleteError("댓글을 지우지 못했어요. 다시 시도해 주세요.");
		}
	}

	function renderThread(comment: Comment, depth: number) {
		const replies = byParent.get(comment.id) ?? [];
		const mine = comment.author.id === myProfileId;
		const isEditing = editing?.id === comment.id;
		return (
			<li
				key={comment.id}
				id={`comment-${comment.id}`}
				tabIndex={comment.id === focusCommentId ? -1 : undefined}
				className={`${styles.item} ${depth > 0 ? styles.reply : ""} ${comment.id === focusCommentId ? styles.focused : ""}`}
			>
				<p className={styles.meta}>
					<span
						className={
							comment.author.id === ownerId ? styles.dotMine : styles.dotOther
						}
						aria-hidden="true"
					/>
					<strong>{comment.author.nickname}</strong>
					<time dateTime={comment.createdAt}>
						{formatRelative(comment.createdAt)}
					</time>
					{comment.editedAt && <span className={styles.edited}>수정됨</span>}
					<span className={styles.actions}>
						<button
							type="button"
							className={styles.replyButton}
							onClick={() => {
								setReplyTo(comment);
								inputRef.current?.focus();
							}}
						>
							답글
						</button>
						{mine ? (
							<>
								{session && (
									<button
										type="button"
										className={styles.replyButton}
										aria-disabled={Boolean(editing)}
										onClick={(event) => {
											if (editing) return;
											setEditSaved(false);
											setEditing({
												id: comment.id,
												trigger: event.currentTarget,
											});
										}}
									>
										수정
									</button>
								)}
								{!isEditing && (
									<button
										type="button"
										className={styles.delete}
										onClick={() => setDeleting(comment)}
									>
										삭제
									</button>
								)}
							</>
						) : (
							onReport && (
								<button
									type="button"
									className={styles.delete}
									aria-label={`${comment.author.nickname}님의 댓글 신고`}
									onClick={() => onReport(comment.id)}
								>
									신고
								</button>
							)
						)}
					</span>
				</p>
				{isEditing ? (
					<CommentEditor
						comment={comment}
						onDirtyChange={onEditDirtyChange}
						onSaved={() => setEditSaved(true)}
						onClose={() => {
							onEditDirtyChange(false);
							editing.trigger.focus({ preventScroll: true });
							setEditing(null);
						}}
					/>
				) : (
					<p className={styles.body}>{comment.body}</p>
				)}
				{replies.length > 0 && (
					<ul className={styles.replies}>
						{replies.map((reply) => renderThread(reply, depth + 1))}
					</ul>
				)}
			</li>
		);
	}

	return (
		<section
			className={styles.root}
			aria-labelledby={headingId}
			data-tour="comments"
		>
			<h3 id={headingId} className={styles.heading}>
				댓글 {comments ? comments.length : ""}
			</h3>
			<p className="sr-only" role="status">
				{editSaved ? "댓글을 수정했어요." : ""}
			</p>

			{!comments && !error && <p className={styles.muted}>불러오는 중…</p>}
			{error !== undefined && (
				<p className="error-text">댓글을 불러오지 못했어요.</p>
			)}
			{comments?.length === 0 && (
				<p className={styles.muted}>
					아직 댓글이 없어요. 첫 마음을 남겨 볼까요?
				</p>
			)}
			{comments && comments.length > 0 && (
				<ul className={styles.list}>
					{byParent.get(null)?.map((comment) => renderThread(comment, 0))}
				</ul>
			)}
			{deleteError && (
				<p className="error-text" role="alert">
					{deleteError}
				</p>
			)}

			<form
				className={styles.form}
				onSubmit={handleSubmit}
				aria-labelledby={headingId}
				noValidate
			>
				{replyTo && (
					<p className={styles.replying}>
						<span>
							<strong>{replyTo.author.nickname}</strong>님에게 답글
						</span>
						<button type="button" onClick={() => setReplyTo(null)}>
							취소
						</button>
					</p>
				)}
				<p id={normId} className={styles.muted}>
					이 별을 읽고 어떤 생각이 들었나요?
				</p>
				<textarea
					ref={inputRef}
					name="body"
					required={session !== null}
					className={styles.input}
					value={draft}
					readOnly={submitting}
					onChange={(event) => {
						const value = event.target.value;
						onDraftChange(value);
						setSubmitError(null);
						if (
							(session === null && !value.trim()) ||
							!lengthError(value, COMMENT_MAX_CHARS)
						) {
							setValidationError(null);
							event.target.setCustomValidity("");
						}
					}}
					onBlur={() => {
						if (draft !== "" && !signInOnly) validate();
					}}
					aria-label={
						replyTo ? `${replyTo.author.nickname}님에게 답글 달기` : "댓글 달기"
					}
					aria-invalid={validationError ? true : undefined}
					aria-describedby={`${normId} ${counterId}${validationError ? ` ${validationId}` : ""}`}
					rows={2}
				/>
				<div className={styles.formRow}>
					<span
						id={counterId}
						className={`${styles.counter} ${length > COMMENT_MAX_CHARS ? styles.over : ""}`}
					>
						{length}/{COMMENT_MAX_CHARS}
					</span>
					<button
						type="submit"
						className="button-plain"
						aria-disabled={submitting}
					>
						{submitting
							? "잠시만요…"
							: session
								? "등록"
								: signInOnly
									? "가입·로그인"
									: "가입하고 등록"}
					</button>
				</div>
				{session === null && (
					<p className={styles.authHint}>
						댓글은 회원가입(또는 로그인)을 하면 남길 수 있어요.
					</p>
				)}
				{validationError && (
					<p id={validationId} className="error-text" role="alert">
						{validationError}
					</p>
				)}
				{submitError && (
					<p className="error-text" role="alert">
						{submitError}
					</p>
				)}
			</form>
			{authIntent && (
				<AuthDialog
					intro={
						authIntent.submission
							? "가입하거나 로그인하면 쓰던 댓글이 등록돼요."
							: "댓글을 남기려면 가입하거나 로그인해 주세요."
					}
					onDone={() => {
						setAuthIntent(null);
						if (authIntent.submission) void submitNow(authIntent.submission);
					}}
					onSkip={() => setAuthIntent(null)}
				/>
			)}

			{moderation && (
				<ModerationDialog
					notice={
						moderation.outcome === "pending"
							? { kind: "pending" }
							: {
									kind: "rejected",
									target: "comment",
									category: moderation.category,
								}
					}
					onClose={() => {
						setModeration(null);
						// 보류된 댓글은 서버가 들고 있으므로 입력 칸을 비운다.
						if (moderation.outcome === "pending") {
							onDraftChange("");
							setReplyTo(null);
						} else inputRef.current?.focus();
					}}
				/>
			)}
			{deleting && (
				<ConfirmDialog
					message="이 댓글을 지울까요?"
					detail="지운 댓글은 되돌릴 수 없어요."
					cancelLabel="취소"
					confirmLabel="삭제"
					onCancel={() => setDeleting(null)}
					onConfirm={confirmDelete}
				/>
			)}
		</section>
	);
}
