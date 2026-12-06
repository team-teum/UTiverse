import {
	useEffect,
	useEffectEvent,
	useId,
	useLayoutEffect,
	useRef,
	useState,
} from "react";
import { repo, usesSupabase } from "../../api/repository";
import type {
	BodyEdit,
	Profile,
	ReportTarget,
	Star,
	StarFeedCursor,
	StarFeedDirection,
	StarFeedItem,
	StarFeedPage,
} from "../../api/types";
import { ConfirmDialog } from "../../components/ConfirmDialog";
import { FigmaCloseIcon } from "../../components/icons";
import { ModalDialog } from "../../components/ModalDialog";
import {
	useParticipation,
	useParticipationFeedback,
} from "../auth/ParticipationGate";
import { ReportDialog } from "./ReportDialog";
import { StarCommentsDialog } from "./StarCommentsDialog";
import styles from "./StarFeedDialog.module.css";
import { StarFeedPost } from "./StarFeedPost";
import { useStarFeedViews } from "./useStarFeedViews";
import { WriteStarDialog } from "./WriteStarDialog";

interface StarFeedDialogProps {
	profile: Profile;
	anchorId: string;
	visitId?: string;
	commentStarId: string | null;
	focusCommentId: string | null;
	myProfileId: string;
	onClose: () => void;
	onOpenComments: (starId: string) => void;
	onCloseComments: () => void;
	onCommentCreated: (id: string) => void;
	onEntryDeleted: () => void;
}

interface FeedEdge {
	cursor: StarFeedCursor | null;
	error: boolean;
}
interface FeedEntry {
	starId: string;
}
interface Feed {
	entry: FeedEntry;
	stars: StarFeedItem[];
	newer: FeedEdge;
	older: FeedEdge;
}

function nextEdge(page: StarFeedPage, direction: StarFeedDirection): FeedEdge {
	const cursor = direction === "newer" ? page.stars[0] : page.stars.at(-1);
	return { cursor: page.hasMore ? (cursor ?? null) : null, error: false };
}

function PageEdge({
	direction,
	edge,
	loading,
	onLoad,
}: {
	direction: StarFeedDirection;
	edge: FeedEdge;
	loading: boolean;
	onLoad: (trigger: HTMLButtonElement, manual: boolean) => void;
}) {
	const buttonRef = useRef<HTMLButtonElement>(null);
	const autoLoad = useEffectEvent((trigger: HTMLButtonElement) =>
		onLoad(trigger, false),
	);

	useEffect(() => {
		const button = buttonRef.current;
		if (!button || edge.error || loading || !("IntersectionObserver" in window))
			return;
		const observer = new IntersectionObserver(
			(entries) => {
				if (entries.some((entry) => entry.isIntersecting)) autoLoad(button);
			},
			{ root: button.closest(`.${styles.scroll}`), rootMargin: "200px 0px" },
		);
		observer.observe(button);
		return () => observer.disconnect();
	}, [edge, loading]);

	if (!edge.cursor) {
		return direction === "older" ? (
			<p className={styles.muted}>여기까지 읽었어요.</p>
		) : null;
	}
	return (
		<div className={styles.edge}>
			{edge.error && <p role="status">별을 더 불러오지 못했어요.</p>}
			<button
				ref={buttonRef}
				type="button"
				className={styles.loadButton}
				aria-disabled={loading}
				onClick={(event) => onLoad(event.currentTarget, true)}
			>
				{loading
					? "불러오는 중…"
					: direction === "newer"
						? "최신 별 더 보기"
						: "이전 별 더 보기"}
			</button>
		</div>
	);
}

/** S10: starts at the linked post, with newer posts above and older posts below. */
export function StarFeedDialog({
	profile,
	anchorId,
	visitId,
	commentStarId,
	focusCommentId,
	myProfileId,
	onClose,
	onOpenComments,
	onCloseComments,
	onCommentCreated,
	onEntryDeleted,
}: StarFeedDialogProps) {
	const titleId = useId();
	const titleRef = useRef<HTMLHeadingElement>(null);
	const scrollRef = useRef<HTMLDivElement>(null);
	const authorize = useParticipation();
	const { message: reported, show: setReported } = useParticipationFeedback();
	const [reporting, setReporting] = useState<ReportTarget | null>(null);
	const [editing, setEditing] = useState<Star | null>(null);
	const [editSaved, setEditSaved] = useState(false);
	const [deleting, setDeleting] = useState<Star | null>(null);
	const [deleteError, setDeleteError] = useState(false);
	// Rebuilt history entries start at the thread's post, not the original star.
	const [entry, setEntry] = useState<FeedEntry>(() => ({
		starId: commentStarId ?? anchorId,
	}));
	const [loadedFeed, setFeed] = useState<Feed | null>(null);
	const feed = loadedFeed?.entry === entry ? loadedFeed : null;
	const [failedEntry, setFailedEntry] = useState<FeedEntry | null>(null);
	const [loading, setLoading] = useState<
		Record<StarFeedDirection, FeedEntry | null>
	>({ newer: null, older: null });
	const loadingPage = useRef<Partial<Record<StarFeedDirection, FeedEntry>>>({});
	const activeEntry = useRef<FeedEntry | null>(null);
	const positionedEntry = useRef<FeedEntry | null>(null);
	const previousCommentStar = useRef<string | null>(null);
	const prependPosition = useRef<{ post: HTMLElement; top: number } | null>(
		null,
	);
	const pageFocus = useRef<{
		trigger: HTMLButtonElement;
		id: string | null;
	} | null>(null);

	useLayoutEffect(() => {
		activeEntry.current = entry;
		prependPosition.current = null;
		pageFocus.current = null;
		return () => {
			activeEntry.current = null;
		};
	}, [entry]);

	useEffect(() => {
		let active = true;
		repo
			.getStar(entry.starId)
			.then(async (anchor) => {
				if (!active) return;
				if (!anchor || anchor.profileId !== profile.id) {
					const end = { cursor: null, error: false };
					setFeed({ entry, stars: [], newer: end, older: end });
					return;
				}
				const [newer, older] = await Promise.all([
					repo.listStarFeedPage(profile.id, anchor, "newer"),
					repo.listStarFeedPage(profile.id, anchor, "older"),
				]);
				if (active) {
					setFeed({
						entry,
						stars: [...newer.stars, anchor, ...older.stars],
						newer: nextEdge(newer, "newer"),
						older: nextEdge(older, "older"),
					});
				}
			})
			.catch(() => active && setFailedEntry(entry));
		return () => {
			active = false;
		};
	}, [entry, profile.id]);

	useLayoutEffect(() => {
		const scroll = scrollRef.current;
		if (!feed || !scroll) return;
		if (positionedEntry.current !== entry) {
			positionedEntry.current = entry;
			const post = document.getElementById(`feed-star-${entry.starId}`);
			if (post) {
				scroll.scrollTop +=
					post.getBoundingClientRect().top -
					scroll.getBoundingClientRect().top -
					12;
				if (!commentStarId)
					post.querySelector("h3")?.focus({ preventScroll: true });
			}
		}
		const prepend = prependPosition.current;
		if (prepend) {
			prependPosition.current = null;
			scroll.scrollTop +=
				prepend.post.getBoundingClientRect().top - prepend.top;
		}
		const focus = pageFocus.current;
		if (focus) {
			pageFocus.current = null;
			if (
				document.activeElement === focus.trigger ||
				(!focus.trigger.isConnected && document.activeElement === document.body)
			) {
				const heading =
					focus.id &&
					document.getElementById(`feed-star-${focus.id}`)?.querySelector("h3");
				(heading || titleRef.current)?.focus();
			}
		}
	}, [commentStarId, entry, feed]);

	const commentStar = feed?.stars.find((star) => star.id === commentStarId);
	const [viewCounts, setViewCounts] = useState<Record<string, number>>({});
	useStarFeedViews(
		scrollRef,
		visitId,
		entry.starId,
		feed?.stars,
		Boolean(commentStarId || reporting || deleting || editing),
		(starId, total) =>
			setViewCounts((current) => ({ ...current, [starId]: total })),
	);
	// Forward can also reopen a thread after the old feed has already been rebuilt.
	useEffect(() => {
		if (feed && commentStarId && !commentStar && entry.starId !== commentStarId)
			setEntry({ starId: commentStarId });
	}, [commentStar, commentStarId, entry.starId, feed]);
	useLayoutEffect(() => {
		const last = previousCommentStar.current;
		previousCommentStar.current = commentStar?.id ?? null;
		if (last && !commentStar) {
			const trigger = document
				.getElementById(`feed-star-${last}`)
				?.querySelector<HTMLButtonElement>("[data-comment-trigger]");
			(trigger ?? titleRef.current)?.focus({ preventScroll: true });
		}
	}, [commentStar]);

	async function loadMore(
		direction: StarFeedDirection,
		trigger: HTMLButtonElement,
		manual: boolean,
	) {
		const cursor = feed?.[direction].cursor;
		if (!feed || !cursor || loadingPage.current[direction] === entry) return;
		loadingPage.current[direction] = entry;
		setLoading((state) => ({ ...state, [direction]: entry }));
		try {
			const page = await repo.listStarFeedPage(profile.id, cursor, direction);
			if (activeEntry.current !== entry) return;
			const next = nextEdge(page, direction);
			const newer = direction === "newer";
			const nearer = newer ? page.stars.at(-1) : page.stars[0];
			const firstPost = scrollRef.current?.querySelector("article");
			if (direction === "newer" && firstPost && nearer) {
				prependPosition.current = {
					post: firstPost,
					top: firstPost.getBoundingClientRect().top,
				};
			}
			// Auto-loading never moves focus unless it removes the focused button.
			if (
				document.activeElement === trigger &&
				(!next.cursor || (manual && nearer))
			) {
				const edgePost = nearer ?? (newer ? feed.stars[0] : feed.stars.at(-1));
				pageFocus.current = { trigger, id: edgePost?.id ?? null };
			}
			setFeed((current) =>
				current?.entry === entry
					? {
							...current,
							stars: newer
								? [...page.stars, ...current.stars]
								: [...current.stars, ...page.stars],
							[direction]: next,
						}
					: current,
			);
		} catch {
			setFeed((current) =>
				current?.entry === entry
					? {
							...current,
							[direction]: { cursor, error: true },
						}
					: current,
			);
		} finally {
			if (loadingPage.current[direction] === entry) {
				delete loadingPage.current[direction];
				if (activeEntry.current === entry)
					setLoading((state) => ({ ...state, [direction]: null }));
			}
		}
	}

	function updateCommentCount(starId: string, delta: 1 | -1) {
		setFeed(
			(current) =>
				current && {
					...current,
					stars: current.stars.map((star) =>
						star.id === starId
							? {
									...star,
									commentCount: Math.max(0, star.commentCount + delta),
								}
							: star,
					),
				},
		);
	}

	function applyEdit(starId: string, edit: BodyEdit) {
		setFeed(
			(current) =>
				current && {
					...current,
					stars: current.stars.map((star) =>
						star.id === starId ? { ...star, ...edit } : star,
					),
				},
		);
		setEditing(null);
		setEditSaved(true);
	}

	async function deleteStar() {
		const target = deleting;
		if (!target) return;
		setDeleting(null);
		setDeleteError(false);
		try {
			await repo.deleteStar(target.id);
			if (target.id === anchorId) onEntryDeleted();
			else {
				titleRef.current?.focus({ preventScroll: true });
				setFeed(
					(current) =>
						current && {
							...current,
							stars: current.stars.filter((star) => star.id !== target.id),
						},
				);
			}
		} catch {
			setDeleteError(true);
		}
	}

	return (
		<>
			<ModalDialog variant="feed" labelledBy={titleId} onDismiss={onClose}>
				<header className={styles.header}>
					<h2 id={titleId} ref={titleRef} tabIndex={-1}>
						{profile.nickname}님의 별
					</h2>
					<button
						type="button"
						className="icon-button"
						aria-label="별 목록 닫기"
						onClick={onClose}
						data-autofocus
					>
						<FigmaCloseIcon />
					</button>
				</header>
				<p className="sr-only" role="status">
					{editSaved ? "별을 수정했어요." : ""}
				</p>
				{deleteError && (
					<p className={styles.notice} role="alert">
						별을 지우지 못했어요. 다시 시도해 주세요.
					</p>
				)}
				{reported && !commentStar && (
					<p className={styles.notice} role="status">
						{reported}
					</p>
				)}
				<div
					ref={scrollRef}
					className={`${styles.scroll} ${styles.feedScroll}`}
				>
					{failedEntry === entry ? (
						<div className={styles.edge}>
							<p role="status">별을 불러오지 못했어요.</p>
							<button
								type="button"
								className={styles.loadButton}
								onClick={() => setEntry({ starId: entry.starId })}
							>
								다시 시도하기
							</button>
						</div>
					) : !feed ? (
						<p className={styles.muted} role="status">
							불러오는 중…
						</p>
					) : feed.stars.length === 0 ? (
						<p className={styles.muted} role="status">
							별을 찾을 수 없어요.
						</p>
					) : (
						<>
							<PageEdge
								direction="newer"
								edge={feed.newer}
								loading={loading.newer === entry}
								onLoad={(trigger, manual) =>
									void loadMore("newer", trigger, manual)
								}
							/>
							{feed.stars.map((star) => (
								<StarFeedPost
									key={star.id}
									star={star}
									viewCount={Math.max(star.viewCount, viewCounts[star.id] ?? 0)}
									author={profile}
									isEntry={star.id === entry.starId}
									isMine={star.profileId === myProfileId}
									onComments={() => onOpenComments(star.id)}
									onEdit={() => {
										setEditSaved(false);
										setEditing(star);
									}}
									onAction={() =>
										star.profileId === myProfileId
											? setDeleting(star)
											: setReporting({ kind: "star", id: star.id })
									}
								/>
							))}
							<PageEdge
								direction="older"
								edge={feed.older}
								loading={loading.older === entry}
								onLoad={(trigger, manual) =>
									void loadMore("older", trigger, manual)
								}
							/>
						</>
					)}
				</div>
			</ModalDialog>
			{commentStar && (
				<StarCommentsDialog
					key={commentStar.id}
					star={commentStar}
					focusCommentId={focusCommentId}
					myProfileId={myProfileId}
					reportFeedback={reported}
					onClose={onCloseComments}
					onCommentCreated={(id) => {
						updateCommentCount(commentStar.id, 1);
						onCommentCreated(id);
					}}
					onCommentDeleted={() => updateCommentCount(commentStar.id, -1)}
					onReport={(id) => setReporting({ kind: "comment", id })}
				/>
			)}
			{editing && (
				<WriteStarDialog
					star={editing}
					onClose={() => setEditing(null)}
					onSaved={(edit) => applyEdit(editing.id, edit)}
				/>
			)}
			{reporting && (
				<ReportDialog
					what={reporting.kind === "comment" ? "댓글" : "별"}
					onCancel={() => setReporting(null)}
					onSubmit={async (input) => {
						const beforeSignIn = repo.readScope?.() ?? 0;
						if (!(await authorize())) return;
						const scope = repo.readScope?.() ?? 0;
						try {
							await repo.report(reporting, input);
						} catch (error) {
							if (beforeSignIn === scope) throw error;
							// Signing in can remount the feed, so the old dialog cannot show the error.
							setReported("신고하지 못했어요. 다시 시도해 주세요.", scope);
							return;
						}
						setReporting(null);
						setReported(
							usesSupabase
								? "신고를 접수했어요."
								: "신고가 접수됐어요. (테스트 모드라 실제로 전달되지는 않아요)",
							scope,
						);
					}}
				/>
			)}
			{deleting && (
				<ConfirmDialog
					message="이 별을 지울까요?"
					detail="별에 달린 댓글과 반응도 함께 사라지고 되돌릴 수 없어요."
					cancelLabel="취소"
					confirmLabel="삭제"
					onCancel={() => setDeleting(null)}
					onConfirm={deleteStar}
				/>
			)}
		</>
	);
}
