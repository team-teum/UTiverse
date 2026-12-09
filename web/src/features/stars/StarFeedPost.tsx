import { useId, useRef, useState } from "react";
import type { Profile, StarFeedItem } from "../../api/types";
import { MoreIcon } from "../../components/icons";
import { formatMonthDay } from "../../lib/dateFormat";
import { PixelCanvas } from "../../pixel/PixelCanvas";
import { ReactionBar } from "./ReactionBar";
import styles from "./StarFeedDialog.module.css";

interface StarFeedPostProps {
	star: StarFeedItem;
	viewCount: number;
	author: Pick<Profile, "nickname" | "look">;
	isEntry: boolean;
	isMine: boolean;
	onComments: () => void;
	onEdit: () => void;
	onAction: () => void;
}

export function StarFeedPost({
	star,
	viewCount,
	author,
	isEntry,
	isMine,
	onComments,
	onEdit,
	onAction,
}: StarFeedPostProps) {
	const titleId = useId();
	const moreButton = useRef<HTMLButtonElement>(null);
	const [showAction, setShowAction] = useState(false);

	function choose(action: () => void) {
		moreButton.current?.focus({ preventScroll: true });
		setShowAction(false);
		action();
	}

	return (
		<article
			id={`feed-star-${star.id}`}
			data-feed-star-id={star.id}
			aria-labelledby={titleId}
			className={styles.post}
		>
			<header className={styles.postHeader}>
				<div className={styles.byline}>
					<PixelCanvas
						kind="head"
						look={author.look}
						label=""
						className={styles.avatarHead}
					/>
					<div className={styles.bylineText}>
						<h3 id={titleId} tabIndex={-1} className={styles.authorLine}>
							<span className={styles.nickname}>{author.nickname}</span>{" "}
							<time dateTime={star.createdAt} className={styles.date}>
								{formatMonthDay(star.createdAt)}
							</time>
							{star.editedAt && <span className={styles.date}>수정됨</span>}
						</h3>
						<p className={styles.viewCount}>
							조회수: {viewCount.toLocaleString("ko-KR")}
						</p>
					</div>
				</div>
				<div className={styles.menuWrap}>
					<button
						ref={moreButton}
						type="button"
						className="icon-button"
						aria-label="별 더보기"
						aria-expanded={showAction}
						onClick={() => setShowAction(!showAction)}
					>
						<MoreIcon />
					</button>
					{showAction && (
						<div className={styles.postActions}>
							{isMine && (
								<button
									type="button"
									className={styles.menuItem}
									onClick={() => choose(onEdit)}
								>
									수정하기
								</button>
							)}
							<button
								type="button"
								className={`${styles.menuItem} ${styles.menuDanger}`}
								onClick={() => choose(onAction)}
							>
								{isMine ? "삭제하기" : "신고하기"}
							</button>
						</div>
					)}
				</div>
			</header>
			{star.photo && (
				<img
					className={styles.photo}
					src={star.photo.url}
					width={star.photo.width ?? undefined}
					height={star.photo.height ?? undefined}
					alt={star.photo.description ?? ""}
					loading="lazy"
					decoding="async"
				/>
			)}
			<p className={styles.body}>{star.body}</p>
			<ReactionBar starId={star.id} tourTarget={isEntry} />
			<button
				type="button"
				className={styles.commentsButton}
				aria-haspopup="dialog"
				data-comment-trigger=""
				data-tour={isEntry ? "comments-button" : undefined}
				onClick={(event) => {
					event.currentTarget.focus({ preventScroll: true });
					onComments();
				}}
			>
				{star.commentCount > 1
					? `댓글 보기(${star.commentCount})`
					: "댓글 보기"}
			</button>
		</article>
	);
}
