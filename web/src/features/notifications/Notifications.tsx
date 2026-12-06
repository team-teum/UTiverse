import { useState } from "react";
import { Link } from "react-router-dom";
import { repo, usesSupabase } from "../../api/repository";
import ui from "../../components/Cosmic.module.css";
import { useRepositoryData } from "../../hooks/useRepositoryData";
import { formatStarDate } from "../../lib/dateFormat";
import styles from "./Notifications.module.css";

export function Notifications() {
	const [saving, setSaving] = useState(false);
	const [saveFailed, setSaveFailed] = useState(false);
	const { data, error } = useRepositoryData(
		"comment-notifications",
		async () => {
			if (!usesSupabase) return { items: [], profile: null };
			const profile = await repo.getMyProfile();
			return {
				profile,
				items: profile ? await repo.listCommentNotifications() : [],
			};
		},
	);
	const { data: invitations, error: invitationsError } = useRepositoryData(
		`friend-notifications:${data?.profile?.id ?? ""}`,
		async () => {
			if (!data?.profile) return [];
			return (await repo.listFriendships()).filter(
				(entry) => entry.state === "incoming",
			);
		},
	);
	const unread = data?.items.filter((item) => !item.isRead) ?? [];

	async function markRead() {
		setSaving(true);
		setSaveFailed(false);
		try {
			await repo.markCommentNotificationsRead(
				unread.map((item) => item.commentId),
			);
		} catch {
			setSaveFailed(true);
		} finally {
			setSaving(false);
		}
	}

	return (
		<section className={ui.page} aria-labelledby="notifications-heading">
			<header className={ui.head}>
				<h1 className={ui.title} id="notifications-heading">
					알림
				</h1>
				<p className={ui.subtitle}>친구 신청과 새 댓글·답글을 모아 봐요</p>
			</header>
			{!!invitationsError && (
				<p className={ui.empty} role="alert">
					친구 신청을 불러오지 못했어요.
				</p>
			)}
			{data?.profile && invitations && invitations.length > 0 && (
				<div className={ui.panel}>
					<Link className={styles.item} to="/me/friends">
						<span className={styles.itemTitle}>
							받은 친구 신청 {invitations.length}건
						</span>
					</Link>
				</div>
			)}
			<div className={ui.panel}>
				{!usesSupabase ? (
					<p className={ui.empty}>
						테스트 모드에서는 다른 사람의 알림을 받을 수 없어요.
					</p>
				) : error ? (
					<p className={ui.empty} role="alert">
						알림을 불러오지 못했어요.
					</p>
				) : !data ? (
					<p className={ui.empty} role="status">
						불러오는 중…
					</p>
				) : !data.profile ? (
					<p className={ui.empty}>
						<Link to="/settings">로그인</Link>하면 알림을 볼 수 있어요.
					</p>
				) : data.items.length === 0 ? (
					<p className={ui.empty}>아직 댓글·답글 알림이 없어요.</p>
				) : (
					<>
						<div className={styles.actions}>
							<button
								type="button"
								className="button-secondary"
								disabled={saving || !unread.length}
								onClick={() => void markRead()}
							>
								모두 읽음으로 표시
							</button>
							{saveFailed && (
								<p role="alert">
									읽음으로 표시하지 못했어요. 다시 시도해 주세요.
								</p>
							)}
						</div>
						<ul className={styles.list}>
							{data.items.map((item) => {
								const path =
									item.starOwnerId === data.profile?.id
										? "/me"
										: `/ship/${item.starOwnerId}`;
								const query = new URLSearchParams({
									star: item.starId,
									comment: item.commentId,
								});
								return (
									<li key={item.commentId}>
										<Link
											className={
												item.isRead
													? styles.item
													: `${styles.item} ${styles.unread}`
											}
											to={`${path}?${query}`}
										>
											<span className={styles.itemTitle}>
												{!item.isRead && (
													<span className="sr-only">안 읽음: </span>
												)}
												{item.kind === "reply"
													? "내 댓글에 답글이 달렸어요"
													: "내 별에 댓글이 달렸어요"}
											</span>
											<time className={styles.meta} dateTime={item.createdAt}>
												{formatStarDate(item.createdAt)}
											</time>
										</Link>
									</li>
								);
							})}
						</ul>
					</>
				)}
			</div>
		</section>
	);
}
