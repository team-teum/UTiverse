import ui from "../../components/Cosmic.module.css";
import styles from "./Calendar.module.css";

export function EventSourceLinks({
	host,
	organizerUrl,
	announcementUrl,
	title,
}: {
	host: string;
	organizerUrl: string;
	announcementUrl: string;
	title: string;
}) {
	return (
		<div className={styles.sourceLinks}>
			<a
				className={styles.organizerLink}
				href={organizerUrl}
				target="_blank"
				rel="noopener noreferrer"
			>
				{host}
				<span className="sr-only"> 공식 사이트 (새 탭)</span>
			</a>
			<a
				className={`${ui.pill} ${styles.announcementLink}`}
				href={announcementUrl}
				target="_blank"
				rel="noopener noreferrer"
				title="행사 공지 보기"
			>
				<span className="sr-only">행사 공지 보기: {title} (새 탭)</span>
				<svg viewBox="0 0 24 24" aria-hidden="true">
					<path d="M13 5h6v6m0-6-9 9m7-1v6H5V7h6" />
				</svg>
			</a>
		</div>
	);
}
