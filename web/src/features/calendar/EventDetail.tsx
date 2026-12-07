import { Link, useParams } from "react-router-dom";
import { repo } from "../../api/repository";
import { AssetImage } from "../../components/AssetImage";
import ui from "../../components/Cosmic.module.css";
import { useRepositoryData } from "../../hooks/useRepositoryData";
import calendarStyles from "./Calendar.module.css";
import { formatDay } from "./calendarDates";
import { EventArtwork } from "./EventArtwork";
import styles from "./EventDetail.module.css";
import { EventSourceLinks } from "./EventSourceLinks";
import { kindOf, tagTone } from "./eventLook";
import { OrganizerSocialLinks } from "./OrganizerSocialLinks";
import { useEventBookmark } from "./useEventBookmark";

/** 행사 상세 (캘린더와 같은 우주 도트 화면): 표지 · 제목 · 일시 · 장소 · 주최 · 설명 · 링크 · 책갈피 */
export function EventDetail() {
	const { eventId = "" } = useParams();
	const { data: event, error } = useRepositoryData(`event:${eventId}`, () =>
		repo.getEvent(eventId),
	);
	const {
		saved,
		busy,
		error: bookmarkError,
		toggle,
	} = useEventBookmark(eventId);

	if (error) return <p className={ui.empty}>행사를 불러오지 못했어요.</p>;
	if (event === undefined) return <p className={ui.empty}>불러오는 중…</p>;
	if (event === null) {
		return (
			<div className={ui.page}>
				<p className={ui.empty}>없는 행사예요.</p>
				<Link to="/calendar" className={ui.cta}>
					캘린더로 가기
				</Link>
			</div>
		);
	}

	const [y, m, d] = event.date.split("-").map(Number);
	const announcement = event.link;

	// Keep old direct links readable without giving holidays an event detail card.
	if (kindOf(event) === "day") {
		return (
			<section className={ui.page}>
				<Link to="/calendar" className={ui.pill}>
					← 캘린더
				</Link>
				<p>
					{y}년 {formatDay(event.date)}
				</p>
				<h1 className={calendarStyles.holidayBanner}>{event.title}</h1>
			</section>
		);
	}

	return (
		<article
			className={`${ui.page} ${styles.detail}${announcement?.organizerUrl ? ` ${styles.linkedDetail}` : ""}`}
			aria-labelledby="event-title"
		>
			<AssetImage
				assetKey="deco.sparkle"
				alt=""
				className={`${ui.deco} ${styles.sparkle}`}
			/>
			<Link to="/calendar" className={`${ui.pill} ${styles.back}`}>
				← 캘린더
			</Link>

			<div
				className={`${ui.panel} ${styles.cover}${event.thumbnailJpeg ? ` ${styles.thumbnailCover}` : ""}`}
			>
				<EventArtwork
					event={event}
					fallbackClassName={styles.icon}
					thumbnailClassName={styles.coverArt}
				/>
				<div className={styles.date} aria-hidden="true">
					<span>{m}월</span>
					<strong>{d}</strong>
				</div>
			</div>

			<h1 id="event-title" className={ui.title}>
				{event.title}
				{event.isExample && <span className={ui.badge}>예시</span>}
			</h1>
			{announcement?.organizerUrl ? (
				<div className={`${ui.panel} ${styles.facts}`}>
					<p>
						<time dateTime={event.date}>
							{y}년 {formatDay(event.date)}
						</time>
					</p>
					<div className={styles.organizer}>
						<span className={styles.label}>여는 곳</span>
						<EventSourceLinks
							host={event.host}
							organizerUrl={announcement.organizerUrl}
						/>
					</div>
				</div>
			) : (
				<>
					<p className={ui.tags}>
						{event.tags.map((tag, i) => (
							<span key={tag} className={`${ui.tag} ${ui[tagTone(i)]}`}>
								{tag}
							</span>
						))}
					</p>

					<div className={`${ui.panel} ${styles.facts}`}>
						<p>
							<span className={styles.label}>언제</span>
							{y}년 {formatDay(event.date)} · {event.time ?? "종일"}
						</p>
						<p>
							<span className={styles.label}>어디서</span>
							{event.place}
						</p>
						<div className={styles.organizer}>
							<span className={styles.label}>여는 곳</span>
							<div className={calendarStyles.sourceLinks}>
								<span>{event.host}</span>
								<OrganizerSocialLinks host={event.host} />
							</div>
						</div>
					</div>
				</>
			)}

			<div className={styles.actions}>
				<button
					type="button"
					className={saved ? ui.pill : ui.cta}
					aria-pressed={saved ?? false}
					disabled={busy}
					onClick={toggle}
				>
					<svg
						viewBox="0 0 35 52"
						aria-hidden="true"
						className={`${ui.markIcon} ${saved ? ui.markOn : ""}`}
					>
						<path d="M0 0h35v52L17.5 38.8 0 52z" />
					</svg>
					{saved ? "책갈피했어요" : "책갈피"}
				</button>
				{bookmarkError && (
					<p className={ui.empty} role="alert">
						{bookmarkError}
					</p>
				)}
				{event.link && !announcement?.organizerUrl && (
					<a
						className={ui.pill}
						href={event.link.url}
						target="_blank"
						rel="noopener noreferrer"
					>
						{event.link.label} ↗
					</a>
				)}
			</div>

			{announcement?.organizerUrl ? (
				<section
					className={`${ui.panel} ${styles.about}`}
					aria-labelledby="about-heading"
				>
					<h2 id="about-heading" className={ui.panelTitle}>
						행사 안내
					</h2>
					{event.description && (
						<blockquote cite={announcement.url} className={styles.excerpt}>
							<p>{event.description}</p>
						</blockquote>
					)}
					<p>
						참여하기 전에 최신 일정과 참여 방법을 공식 공지에서 확인해 주세요.
					</p>
					<a
						className={`${ui.cta} ${styles.officialNotice}`}
						href={announcement.url}
						target="_blank"
						rel="noopener noreferrer"
					>
						공식 공지 보기 <span aria-hidden="true">↗</span>
						<span className="sr-only">(새 탭)</span>
					</a>
				</section>
			) : (
				<section
					className={`${ui.panel} ${styles.about}`}
					aria-labelledby="about-heading"
				>
					<h2 id="about-heading" className={ui.panelTitle}>
						행사 소개
					</h2>
					<p>{event.description}</p>
					{event.isExample && (
						<p className={styles.example}>
							실제 일정이 확인되지 않은 예시예요. 참여 전에 주최 측 공지를 꼭
							확인해 주세요.
						</p>
					)}
				</section>
			)}
		</article>
	);
}
