import { type ReactNode, useId, useState } from "react";
import { AssetImage } from "./AssetImage";
import styles from "./HelpButton.module.css";
import { ModalDialog } from "./ModalDialog";

export interface HelpItem {
	title: string;
	body: ReactNode;
}

/**
 * 화면 설명을 원할 때만 여는 ? 버튼. 튜토리얼에서 뺀 화면별 안내를 맡는다.
 * 설명 속 강조는 <Mark>로 감싸 레몬색으로 보인다.
 */
export function HelpButton({
	label,
	heading,
	items,
	className,
}: {
	/** 버튼 이름: 「탐색」이면 「탐색 도움말」로 읽힌다 */
	label: string;
	heading: string;
	items: readonly HelpItem[];
	className?: string;
}) {
	const [open, setOpen] = useState(false);
	const titleId = useId();
	return (
		<>
			<button
				type="button"
				className={`${styles.button} ${className ?? ""}`}
				aria-label={`${label} 도움말`}
				aria-haspopup="dialog"
				onClick={() => setOpen(true)}
			>
				?
			</button>
			{open && (
				<ModalDialog
					variant="space"
					labelledBy={titleId}
					onDismiss={() => setOpen(false)}
				>
					<div className={styles.heading}>
						<AssetImage
							assetKey="character.tiniTalk"
							alt=""
							className={styles.tini}
						/>
						<h2 id={titleId} className="dialog-title">
							{heading}
						</h2>
					</div>
					<dl className={styles.list}>
						{items.map((item) => (
							<div key={item.title} className={styles.item}>
								<dt className={styles.itemTitle}>{item.title}</dt>
								<dd className={styles.itemBody}>{item.body}</dd>
							</div>
						))}
					</dl>
					<button
						type="button"
						className={`button-secondary ${styles.done}`}
						onClick={() => setOpen(false)}
						data-autofocus
					>
						알겠어!
					</button>
				</ModalDialog>
			)}
		</>
	);
}

/** 도움말 본문에서 강조할 말 */
export function Mark({ children }: { children: ReactNode }) {
	return <strong className={styles.mark}>{children}</strong>;
}
