import { type FormEvent, useEffect, useId, useRef, useState } from "react";
import {
	ModerationError,
	ModerationRateLimitError,
} from "../../api/moderation";
import { repo } from "../../api/repository";
import { type BodyEdit, STAR_MAX_CHARS, type Star } from "../../api/types";
import { ConfirmDialog } from "../../components/ConfirmDialog";
import { FigmaCloseIcon } from "../../components/icons";
import { ModalDialog } from "../../components/ModalDialog";
import { ModerationDialog } from "../../components/ModerationDialog";
import { useDiscardGuard } from "../../hooks/useDiscardGuard";
import { countChars, lengthError } from "../../lib/postText";
import {
	type PreparedStarPhoto,
	prepareStarPhoto,
	STAR_PHOTO_ACCEPT,
	STAR_PHOTO_DESCRIPTION_MAX,
	StarPhotoError,
} from "../../lib/starPhoto";
import { pickWritingPrompt } from "../../lib/writingPrompts";
import styles from "./WriteStarDialog.module.css";

type WriteStarDialogProps = { onClose: () => void } & (
	| { showAudienceCue: boolean; onCreated: (star: Star) => void }
	| { star: Pick<Star, "id" | "body">; onSaved: (edit: BodyEdit) => void }
);

export function WriteStarDialog(props: WriteStarDialogProps) {
	const { onClose } = props;
	const original = "star" in props ? props.star.body : "";
	const editing = "star" in props;
	const showAudienceCue = "showAudienceCue" in props && props.showAudienceCue;
	const titleId = useId();
	const counterId = useId();
	const validationId = useId();
	const audienceId = useId();
	const inputRef = useRef<HTMLTextAreaElement>(null);
	const [validationError, setValidationError] = useState<string | null>(null);
	const [body, setBody] = useState(original);
	const [submitting, setSubmitting] = useState(false);
	const [error, setError] = useState<string | null>(null);
	const [confirmClose, setConfirmClose] = useState(false);
	const [moderation, setModeration] = useState<ModerationError | null>(null);
	// 창을 열 때 한 번 고른다. 닫았다 다시 열면 새 글감.
	const [prompt] = useState(() => (editing ? null : pickWritingPrompt()));
	const [promptClosed, setPromptClosed] = useState(false);
	const question = promptClosed ? null : prompt?.question;
	const [photo, setPhoto] = useState<
		(PreparedStarPhoto & { url: string }) | null
	>(null);
	const [photoBusy, setPhotoBusy] = useState(false);
	const [photoError, setPhotoError] = useState<string | null>(null);
	const [photoDescription, setPhotoDescription] = useState("");
	const [describingPhoto, setDescribingPhoto] = useState(false);
	const photoInputId = useId();
	const photoDescriptionId = useId();
	const photoInputRef = useRef<HTMLInputElement>(null);
	const photoButtonRef = useRef<HTMLButtonElement>(null);
	const photoDescriptionRef = useRef<HTMLTextAreaElement>(null);
	const restorePhotoFocus = useRef(false);
	useEffect(() => {
		if (restorePhotoFocus.current) {
			restorePhotoFocus.current = false;
			(photo ? photoButtonRef : photoInputRef).current?.focus();
		}
		if (photo) return () => URL.revokeObjectURL(photo.url);
	}, [photo]);
	useEffect(() => {
		if (describingPhoto) photoDescriptionRef.current?.focus();
	}, [describingPhoto]);

	const length = countChars(body);
	const dirty = body.trim() !== original || photo !== null;

	async function choosePhoto(file: File | undefined) {
		if (!file) return;
		setPhotoBusy(true);
		setPhotoError(null);
		try {
			const prepared = await prepareStarPhoto(file);
			restorePhotoFocus.current =
				document.activeElement === photoInputRef.current ||
				document.activeElement === document.body;
			setPhoto({ ...prepared, url: URL.createObjectURL(prepared.blob) });
		} catch (cause) {
			setPhotoError(
				cause instanceof StarPhotoError
					? cause.message
					: "사진을 준비하지 못했어요. 다시 골라 주세요.",
			);
		} finally {
			setPhotoBusy(false);
		}
	}
	const { blocker } = useDiscardGuard(dirty);

	function requestClose() {
		if (submitting) return;
		if (dirty) setConfirmClose(true);
		else onClose();
	}

	function validate() {
		const message = lengthError(body, STAR_MAX_CHARS);
		setValidationError(message);
		inputRef.current?.setCustomValidity(message ?? "");
		return message === null;
	}

	async function handleSubmit(event: FormEvent) {
		event.preventDefault();
		if (submitting || (editing && !dirty)) return;
		if (!validate()) {
			inputRef.current?.focus();
			return;
		}
		setSubmitting(true);
		setError(null);
		try {
			if ("star" in props)
				props.onSaved(await repo.updateStar(props.star.id, body));
			else
				props.onCreated(
					await repo.createStar(
						body,
						photo ? { ...photo, description: photoDescription } : undefined,
					),
				);
		} catch (cause) {
			if (
				cause instanceof ModerationError &&
				(!editing || cause.outcome === "rejected")
			)
				setModeration(cause);
			else if (cause instanceof ModerationRateLimitError)
				setError(cause.message);
			else
				setError(
					editing
						? "별을 수정하지 못했어요. 쓴 글은 그대로 있으니 다시 시도해 주세요."
						: "별을 저장하지 못했어요. 쓴 글은 그대로 있으니 다시 시도해 주세요.",
				);
			setSubmitting(false);
		}
	}

	return (
		<>
			<ModalDialog
				variant="modal"
				labelledBy={titleId}
				onDismiss={requestClose}
			>
				<form
					className={styles.form}
					onSubmit={handleSubmit}
					aria-labelledby={titleId}
					noValidate
				>
					<header className={styles.header}>
						<h2 id={titleId} className="dialog-title">
							{editing ? "별 수정하기" : "별 만들기"}
						</h2>
						<button
							type="button"
							className={`icon-button ${styles.close}`}
							aria-label="닫기"
							disabled={submitting}
							onClick={requestClose}
						>
							<FigmaCloseIcon />
						</button>
					</header>
					{question && (
						<section className={styles.prompt} aria-label="오늘의 주제 추천">
							<span className={styles.promptKind}>오늘의 주제 추천</span>
							<p className={styles.promptQuestion}>{question}</p>
							<div className={styles.promptFoot}>
								<span className={styles.promptNote}>
									추천은 추천일 뿐, 다른 얘기 하고 싶으면 그래도 돼요.
								</span>
								<button
									type="button"
									className={styles.promptClose}
									aria-label="주제 추천 닫기"
									onClick={() => {
										setPromptClosed(true);
										inputRef.current?.focus();
									}}
								>
									닫기
								</button>
							</div>
						</section>
					)}
					<textarea
						ref={inputRef}
						name="body"
						required
						className={`${styles.input} ${question || photo ? styles.inputShort : ""}`}
						value={body}
						readOnly={submitting}
						onChange={(event) => {
							const value = event.target.value;
							setBody(value);
							setError(null);
							if (!lengthError(value, STAR_MAX_CHARS)) {
								setValidationError(null);
								event.target.setCustomValidity("");
							}
						}}
						onBlur={() => {
							if (body !== "") validate();
						}}
						placeholder="무엇이든 자유롭게 써보세요."
						aria-label="별에 남길 이야기"
						aria-invalid={validationError ? true : undefined}
						aria-describedby={`${showAudienceCue ? `${audienceId} ` : ""}${counterId}${validationError ? ` ${validationId}` : ""}`}
						rows={12}
						data-autofocus
					/>
					<p
						id={counterId}
						className={`${styles.counter} ${length > STAR_MAX_CHARS ? styles.over : ""}`}
					>
						{length}/{STAR_MAX_CHARS}
					</p>
					{validationError && (
						<p id={validationId} className={styles.error} role="alert">
							{validationError}
						</p>
					)}
					{error && (
						<p className={styles.error} role="alert">
							{error}
						</p>
					)}
					{!editing && (
						<div className={styles.photoRow}>
							{photo ? (
								<>
									<div className={styles.photoPreview}>
										<button
											ref={photoButtonRef}
											type="button"
											className={styles.photoEdit}
											aria-label={
												photoDescription.trim()
													? "ALT: 사진 설명 수정"
													: "ALT: 사진 설명 추가"
											}
											aria-expanded={describingPhoto}
											aria-controls={`${photoDescriptionId}-editor`}
											disabled={submitting}
											onClick={() => setDescribingPhoto(!describingPhoto)}
										>
											<img src={photo.url} alt="" />
											<span>ALT</span>
										</button>
										<button
											type="button"
											className={`icon-button ${styles.photoRemove}`}
											aria-label="사진 빼기"
											disabled={submitting}
											onClick={() => {
												restorePhotoFocus.current = true;
												setDescribingPhoto(false);
												setPhotoDescription("");
												setPhoto(null);
											}}
										>
											<FigmaCloseIcon />
										</button>
									</div>
									<div
										id={`${photoDescriptionId}-editor`}
										className={styles.photoEditor}
										hidden={!describingPhoto}
									>
										<label htmlFor={photoDescriptionId}>사진 설명 (선택)</label>
										<textarea
											ref={photoDescriptionRef}
											id={photoDescriptionId}
											rows={2}
											maxLength={STAR_PHOTO_DESCRIPTION_MAX}
											readOnly={submitting}
											value={photoDescription}
											placeholder="사진에서 중요한 내용을 알려 주세요."
											onChange={(event) =>
												setPhotoDescription(event.target.value)
											}
										/>
										<button
											type="button"
											className={`button-plain ${styles.photoDone}`}
											disabled={submitting}
											onClick={() => {
												photoButtonRef.current?.focus();
												setDescribingPhoto(false);
											}}
										>
											완료
										</button>
									</div>
								</>
							) : (
								<>
									<input
										ref={photoInputRef}
										id={photoInputId}
										type="file"
										accept={STAR_PHOTO_ACCEPT}
										className={`sr-only ${styles.photoInput}`}
										disabled={submitting || photoBusy}
										onChange={(event) => {
											void choosePhoto(event.target.files?.[0]);
											event.target.value = "";
										}}
									/>
									<label htmlFor={photoInputId} className={styles.photoAdd}>
										{photoBusy ? "사진 준비하는 중…" : "사진 붙이기"}
									</label>
								</>
							)}
						</div>
					)}
					{photoError && (
						<p className={styles.error} role="alert">
							{photoError}
						</p>
					)}
					{showAudienceCue && (
						<p id={audienceId} className={styles.hint}>
							이 별은 로그인하지 않은 사람도 읽을 수 있어요. 나누고 싶은 만큼만
							적어 주세요.
						</p>
					)}
					<button
						type="submit"
						className={`button-plain ${styles.submit}`}
						disabled={submitting || photoBusy || (editing && !dirty)}
					>
						{editing
							? submitting
								? "저장하는 중…"
								: "저장하기"
							: submitting
								? "등록하는 중…"
								: "등록하기"}
					</button>
				</form>
			</ModalDialog>
			{moderation && (
				<ModerationDialog
					notice={
						moderation.outcome === "pending"
							? { kind: "pending" }
							: {
									kind: "rejected",
									target: "star",
									category: moderation.category,
								}
					}
					onClose={() => {
						setModeration(null);
						// 보류된 글은 서버가 들고 있으므로 작성 창을 닫는다.
						if (moderation.outcome === "pending") onClose();
						else inputRef.current?.focus();
					}}
				/>
			)}
			{confirmClose && (
				<ConfirmDialog
					message={
						editing
							? "저장하지 않은 수정 내용이 사라져요"
							: "작성 중인 글이 사라져요"
					}
					cancelLabel="계속 쓰기"
					confirmLabel="닫기"
					onCancel={() => setConfirmClose(false)}
					onConfirm={onClose}
				/>
			)}
			{blocker.state === "blocked" && (
				<ConfirmDialog
					message={
						editing
							? "저장하지 않은 수정 내용이 사라져요"
							: "작성 중인 글이 사라져요"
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
