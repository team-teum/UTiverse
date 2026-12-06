import { type FormEvent, useId, useState } from "react";
import { changePassword } from "../../api/supabaseClient";
import { ModalDialog } from "../../components/ModalDialog";
import ui from "../../components/SpaceUi.module.css";
import styles from "./AuthDialog.module.css";

export function ChangePasswordDialog({
	onClose,
	onChanged,
}: {
	onClose: () => void;
	onChanged: () => void;
}) {
	const id = useId();
	const [busy, setBusy] = useState(false);
	const [error, setError] = useState<string | null>(null);

	async function submit(event: FormEvent<HTMLFormElement>) {
		event.preventDefault();
		if (busy) return;
		const fields = new FormData(event.currentTarget);
		const current = fields.get("currentPassword");
		const next = fields.get("newPassword");
		if (typeof current !== "string" || typeof next !== "string") return;
		setError(null);
		setBusy(true);
		try {
			await changePassword(current, next);
		} catch (cause) {
			setError(
				cause instanceof Error ? cause.message : "비밀번호를 바꾸지 못했어요.",
			);
			return;
		} finally {
			setBusy(false);
		}
		onChanged();
	}

	return (
		<ModalDialog
			variant="space"
			labelledBy={`${id}-title`}
			onDismiss={busy ? undefined : onClose}
		>
			<h2 id={`${id}-title`} className={`${ui.title} dialog-title`}>
				비밀번호 변경
			</h2>
			<form className={styles.form} method="post" onSubmit={submit}>
				<label className={ui.label}>
					현재 비밀번호
					<input
						className={ui.field}
						name="currentPassword"
						type="password"
						autoComplete="current-password"
						required
						readOnly={busy}
						data-autofocus
					/>
				</label>
				<label className={ui.label}>
					새 비밀번호 (8자 이상)
					<input
						className={ui.field}
						name="newPassword"
						type="password"
						autoComplete="new-password"
						required
						minLength={8}
						readOnly={busy}
					/>
				</label>
				{error && (
					<p className={ui.error} role="alert">
						{error}
					</p>
				)}
				<div className={ui.actions}>
					<button
						type="button"
						className={ui.secondary}
						onClick={onClose}
						disabled={busy}
					>
						취소
					</button>
					<button type="submit" className={ui.primary} aria-disabled={busy}>
						{busy ? "바꾸는 중…" : "바꾸기"}
					</button>
				</div>
			</form>
		</ModalDialog>
	);
}
