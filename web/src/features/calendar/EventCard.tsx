import { Link } from "react-router-dom";
import type { CommunityEvent } from "../../api/types";
import ui from "../../components/Cosmic.module.css";
import styles from "./Calendar.module.css";
import { formatDay } from "./calendarDates";
import { EventArtwork } from "./EventArtwork";
import { EventSourceLinks } from "./EventSourceLinks";
import { OrganizerSocialLinks } from "./OrganizerSocialLinks";
import { useEventBookmark } from "./useEventBookmark";

export function EventCard({
	event,
	showDate = false,
}: {
	event: CommunityEvent;
	showDate?: boolean;
}) {
	const {
		saved,
		busy,
		error: bookmarkError,
		toggle,
	} = useEventBookmark(event.id);

	const announcement = event.link;

	return (
		<article className={ui.event} aria-labelledby={`event-${event.id}`}>
			<EventArtwork
				event={event}
				fallbackClassName={ui.eventIcon}
				thumbnailClassName={styles.eventThumbnail}
			/>
			<div className={ui.eventBody}>
				<div className={ui.eventHeading}>
					<div>
						<h3 id={`event-${event.id}`} className={ui.eventTitle}>
							<Link to={`/calendar/${event.id}`} className={ui.eventLink}>
								{event.title}
							</Link>
							{event.isExample && <span className={ui.badge}>예시</span>}
						</h3>
						{announcement?.organizerUrl && (
							<p className={ui.eventDate}>
								<time dateTime={event.date}>{formatDay(event.date)}</time>
							</p>
						)}
					</div>
					<button
						type="button"
						className={ui.ribbon}
						aria-pressed={saved ?? false}
						aria-label={`책갈피: ${event.title}`}
						aria-disabled={busy || undefined}
						disabled={saved === undefined}
						onClick={toggle}
					>
						<svg viewBox="0 0 35 52" aria-hidden="true">
							<path d="M0 0h35v52L17.5 38.8 0 52z" />
						</svg>
					</button>
				</div>
				{announcement?.organizerUrl ? (
					<EventSourceLinks
						host={event.host}
						organizerUrl={announcement.organizerUrl}
						announcement={{ url: announcement.url, title: event.title }}
					/>
				) : (
					<>
						<p className={ui.desc}>{event.description}</p>
						<p className={ui.meta}>
							<span>
								<svg viewBox="0 0 24 24" aria-hidden="true">
									<circle cx="12" cy="12" r="9" />
									<path d="M12 7v5l3 2" />
								</svg>
								{showDate && `${formatDay(event.date)} · `}
								{event.time ?? "종일"}
							</span>
							<span className={ui.metaStrong}>
								<svg viewBox="0 0 24 24" aria-hidden="true">
									<path d="M12 21s-7-6.2-7-11.5A7 7 0 0 1 19 9.5C19 14.8 12 21 12 21z" />
									<circle cx="12" cy="9.5" r="2.5" />
								</svg>
								{event.place}
							</span>
						</p>
						<div className={`${ui.eventHost} ${styles.sourceLinks}`}>
							<span>
								<span className="sr-only">주최: </span>
								{event.host}
							</span>
							<OrganizerSocialLinks host={event.host} />
						</div>
					</>
				)}
				{bookmarkError && (
					<p className={ui.empty} role="alert">
						{bookmarkError}
					</p>
				)}
			</div>
		</article>
	);
}
