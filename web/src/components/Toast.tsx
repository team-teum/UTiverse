import { useEffect } from "react";
import { createPortal } from "react-dom";
import styles from "./Toast.module.css";

interface ToastProps {
	message: string | null;
	onDone: () => void;
	action?: { label: string; onSelect: () => void; returnFocus: () => void };
}

/** 행동이 있는 알림은 선택하거나 닫을 때까지 유지한다. */
export function Toast({ message, onDone, action }: ToastProps) {
	const actionable = Boolean(action);
	useEffect(() => {
		if (!message || actionable) return;
		const timer = window.setTimeout(onDone, 2500);
		return () => window.clearTimeout(timer);
	}, [actionable, message, onDone]);

	const root = document.getElementById("overlay-root");
	if (!root) return null;

	if (action) {
		function choose(button: HTMLButtonElement, callback: () => void) {
			if (button === document.activeElement) action?.returnFocus();
			callback();
		}
		return createPortal(
			<section
				className={`${styles.region} ${styles.actionRegion}`}
				aria-label={message ? "알림" : undefined}
			>
				<div
					className={
						message ? `${styles.toast} ${styles.actionToast}` : undefined
					}
				>
					<p className={styles.message} role="status">
						{message}
					</p>
					{message && (
						<div className={styles.actions}>
							<button
								type="button"
								className="button-secondary"
								onClick={(event) =>
									choose(event.currentTarget, action.onSelect)
								}
							>
								{action.label}
							</button>
							<button
								type="button"
								className={styles.dismiss}
								onClick={(event) => choose(event.currentTarget, onDone)}
							>
								닫기
							</button>
						</div>
					)}
				</div>
			</section>,
			root,
		);
	}

	return createPortal(
		<div className={styles.region} role="status" aria-live="polite">
			{message && <p className={styles.toast}>{message}</p>}
		</div>,
		root,
	);
}
