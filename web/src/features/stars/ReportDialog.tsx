import { type FormEvent, useId, useState } from "react";
import { usesSupabase } from "../../api/repository";
import {
	REPORT_REASONS,
	type ReportInput,
	type ReportReason,
} from "../../api/types";
import { ModalDialog } from "../../components/ModalDialog";
import styles from "./ReportDialog.module.css";

interface ReportDialogProps {
	what: "별" | "댓글";
	onCancel: () => void;
	onSubmit: (input: ReportInput) => Promise<void>;
}

// Display wording can change without rewriting saved report reasons.
const reasonCopy: Record<ReportReason, { label?: string; hint: string }> = {
	괴롭힘·혐오: {
		hint: "예: 반복적인 모욕, 성적 지향이나 성별 정체성을 이유로 한 비하·차별",
	},
	"성적 괴롭힘·그루밍": {
		label: "성적 괴롭힘·착취",
		hint: "예: 원치 않는 성적 요구, 성적 착취를 목적으로 한 접근(그루밍)",
	},
	"개인정보 노출": {
		label: "아웃팅·개인정보 노출",
		hint: "예: 동의 없이 다른 사람의 성적 지향이나 성별 정체성, 연락처를 알리는 행동",
	},
	"위협·폭력 조장": {
		hint: "예: 해치겠다는 협박, 다른 사람에게 폭력을 부추기는 말",
	},
	스팸: { hint: "예: 반복 광고, 무관한 홍보 링크" },
	기타: {
		hint: "어느 항목인지 잘 모르겠다면, 걱정된 점을 편한 만큼 적어 주세요.",
	},
};

export function ReportDialog({ what, onCancel, onSubmit }: ReportDialogProps) {
	const titleId = useId();
	const detailsHintId = useId();
	const [reason, setReason] = useState<ReportReason | null>(null);
	const [details, setDetails] = useState("");
	const [submitting, setSubmitting] = useState(false);
	const [error, setError] = useState<string | null>(null);

	async function submit(event: FormEvent<HTMLFormElement>) {
		event.preventDefault();
		if (!reason || submitting) return;
		setSubmitting(true);
		setError(null);
		try {
			await onSubmit({ reason, details: details.trim() || null });
		} catch {
			setError("신고하지 못했어요. 내용을 그대로 두었으니 다시 시도해 주세요.");
		} finally {
			setSubmitting(false);
		}
	}

	return (
		<ModalDialog
			variant="confirm"
			labelledBy={titleId}
			onDismiss={() => {
				if (!submitting) onCancel();
			}}
		>
			<form className={styles.form} onSubmit={submit}>
				<h2 id={titleId} className="dialog-title">
					이 {what}을 신고할까요?
				</h2>
				<fieldset className={styles.reasons} disabled={submitting}>
					<legend className="sr-only">신고 사유</legend>
					{REPORT_REASONS.map((item) => (
						<label key={item} className={styles.reason}>
							<input
								type="radio"
								name="report-reason"
								required
								checked={reason === item}
								onChange={() => setReason(item)}
							/>
							{reasonCopy[item].label ?? item}
						</label>
					))}
				</fieldset>
				{reason && (
					<div className={styles.details}>
						<label>
							자세한 내용 (선택)
							<textarea
								name="details"
								rows={3}
								maxLength={500}
								aria-describedby={detailsHintId}
								readOnly={submitting}
								value={details}
								onChange={(event) => setDetails(event.target.value)}
							/>
						</label>
						<p id={detailsHintId} className={styles.note}>
							{reasonCopy[reason].hint}
							<br />
							최대 500자예요. 실명, 연락처, 다른 사람의 정체성은 그대로 옮겨
							적지 마세요.
						</p>
					</div>
				)}
				<p className={styles.note}>
					{usesSupabase
						? "신고 내용은 운영자만 확인해요."
						: "테스트 모드라 실제로 전달되지는 않아요."}
				</p>
				{error && (
					<p role="alert" className={styles.error}>
						{error}
					</p>
				)}
				<div className={styles.actions}>
					<button
						type="button"
						className="button-plain"
						disabled={submitting}
						onClick={onCancel}
					>
						취소
					</button>
					<button type="submit" className={styles.submit} disabled={submitting}>
						{submitting ? "보내는 중…" : "신고하기"}
					</button>
				</div>
			</form>
		</ModalDialog>
	);
}
