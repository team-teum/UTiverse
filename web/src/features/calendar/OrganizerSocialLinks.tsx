import styles from "./Calendar.module.css";

// Profile URLs linked by the three pilot organizers on their official sites.
const organizerSocials = new Map<string, { instagram: string; x: string }>([
	[
		"한국레즈비언상담소",
		{
			instagram: "https://www.instagram.com/l.sang.dam/",
			x: "https://twitter.com/lsangdam",
		},
	],
	[
		"친구사이",
		{
			instagram: "https://www.instagram.com/weare79_sai",
			x: "https://twitter.com/chingusai_gay",
		},
	],
	[
		"제주퀴어프라이드",
		{
			instagram: "https://www.instagram.com/jejuqueerpride/",
			x: "https://twitter.com/jejuqueerpride",
		},
	],
]);

/** 행사 알리기에서 고를 수 있는 단체. 고르면 캘린더에 SNS 아이콘이 같이 붙는다. */
export const KNOWN_ORGANIZERS = [...organizerSocials.keys()];

export function OrganizerSocialLinks({ host }: { host: string }) {
	const links = organizerSocials.get(host);
	if (!links) return null;

	return (
		<span className={styles.socialLinks}>
			<a
				className={styles.socialLink}
				href={links.instagram}
				target="_blank"
				rel="noopener noreferrer"
				title="인스타그램"
			>
				<span className="sr-only">{host} 인스타그램 (새 탭)</span>
				<svg viewBox="0 0 24 24" aria-hidden="true">
					<rect x="3" y="3" width="18" height="18" rx="5" />
					<circle cx="12" cy="12" r="4" />
					<circle
						cx="17.25"
						cy="6.75"
						r="1"
						fill="currentColor"
						stroke="none"
					/>
				</svg>
			</a>
			<a
				className={styles.socialLink}
				href={links.x}
				target="_blank"
				rel="noopener noreferrer"
				title="X(트위터)"
			>
				<span className="sr-only">{host} X(트위터) (새 탭)</span>
				<svg viewBox="0 0 24 24" aria-hidden="true">
					<path d="M4 3h4l12 18h-4zM20 3l-7 8m-2 2-7 8" />
				</svg>
			</a>
		</span>
	);
}
