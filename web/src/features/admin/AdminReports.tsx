import { useCallback, useEffect, useState } from "react";
import type { Database } from "../../api/database.types";
import { getSupabaseClient } from "../../api/supabaseClient";
import styles from "./Admin.module.css";
import { AdminHeldPosts } from "./AdminHeldPosts";

type ReportGroup =
	Database["public"]["Functions"]["admin_open_reports"]["Returns"][number];

const timeFormat = new Intl.DateTimeFormat("ko-KR", {
	month: "long",
	day: "numeric",
	hour: "numeric",
	minute: "2-digit",
	timeZone: "Asia/Seoul",
});

/** 신고를 글·댓글별로 묶어 보여 준다. 사유만 보지 않고 원문을 같이 읽게 한다. */
export function AdminReports() {
	const [groups, setGroups] = useState<ReportGroup[] | null>(null);
	const [confirming, setConfirming] = useState<string | null>(null);
	const [notice, setNotice] = useState("");
	const [error, setError] = useState("");
	const [busy, setBusy] = useState(false);

	const load = useCallback(async () => {
		const client = await getSupabaseClient();
		const { data, error } = await client.rpc("admin_open_reports");
		if (error) setError("신고 목록을 불러오지 못했어요. 새로고침해 주세요.");
		else setGroups(data);
	}, []);

	useEffect(() => {
		void load();
	}, [load]);

	const resolve = async (group: ReportGroup, remove: boolean) => {
		setBusy(true);
		setError("");
		const client = await getSupabaseClient();
		const { error } = await client.rpc("admin_resolve_reports", {
			remove,
			...(group.star_id
				? { target_star: group.star_id }
				: { target_comment: group.comment_id }),
		});
		setBusy(false);
		setConfirming(null);
		if (error) return setError("처리하지 못했어요. 다시 해 주세요.");
		setNotice(
			remove
				? "글을 지웠어요. 쓴 사람의 기록에 남겨 뒀어요."
				: "문제없음으로 닫았어요. 글은 그대로 남아요.",
		);
		await load();
	};

	return (
		<section aria-labelledby="reports-heading">
			<h1 id="reports-heading" className={styles.title}>
				신고 확인
			</h1>
			<p className={styles.lead}>
				신고 사유만 보지 말고 원문을 함께 읽어 주세요. 정체성 표현이나 피해 경험
				이야기 자체는 문제가 아니에요.
			</p>
			<AdminHeldPosts />
			<h2 className={styles.sectionTitle}>신고된 글</h2>
			{error && (
				<p className={styles.error} role="alert">
					{error}
				</p>
			)}
			{notice && (
				<div className={styles.notice} role="status">
					<span>{notice}</span>
				</div>
			)}
			{groups === null ? (
				<p>불러오는 중…</p>
			) : groups.length === 0 ? (
				<p className={styles.empty}>확인할 신고가 없어요.</p>
			) : (
				<ul className={styles.cards}>
					{groups.map((group) => {
						const key = group.star_id ?? group.comment_id;
						const kind = group.star_id ? "글" : "댓글";
						return (
							<li key={key} className={`${styles.card} ${styles.report}`}>
								<div className={styles.cardBody}>
									<p className={styles.from}>
										{group.reasons.join(", ")} · {kind} · 신고{" "}
										{group.report_count}건 ·{" "}
										{timeFormat.format(new Date(group.last_reported_at))}
									</p>
									<blockquote className={styles.quote}>
										{group.body || "(지워진 글이에요)"}
									</blockquote>
									{group.details.length > 0 && (
										<div>
											<p className={styles.from}>신고한 사람의 메모</p>
											<ul className={styles.memos}>
												{group.details.map((memo, index) => (
													// 메모는 같은 내용이 겹칠 수 있다.
													// biome-ignore lint/suspicious/noArrayIndexKey: 순서가 바뀌지 않는 읽기 전용 목록
													<li key={index}>{memo}</li>
												))}
											</ul>
										</div>
									)}
									<p className={styles.meta}>
										쓴 사람: 「{group.author_nickname ?? "알 수 없음"}」 ·{" "}
										{group.author_removed_count > 0
											? `이전에 지워진 글 ${group.author_removed_count}개`
											: "이전에 지워진 글 없음"}
										{group.author_id && (
											<>
												{" · "}
												<a
													href={`/ship/${group.author_id}`}
													target="_blank"
													rel="noreferrer"
												>
													앱에서 보기
												</a>
											</>
										)}
									</p>
								</div>
								<div className={styles.actions}>
									{confirming === key ? (
										<>
											<button
												type="button"
												className={styles.danger}
												disabled={busy}
												onClick={() => void resolve(group, true)}
											>
												정말 지우기
											</button>
											<button
												type="button"
												className={styles.secondary}
												onClick={() => setConfirming(null)}
											>
												그만두기
											</button>
										</>
									) : (
										<>
											<button
												type="button"
												className={styles.danger}
												disabled={busy}
												onClick={() => setConfirming(key)}
											>
												{kind} 지우기
											</button>
											<button
												type="button"
												className={styles.secondary}
												disabled={busy}
												onClick={() => void resolve(group, false)}
											>
												문제없음
											</button>
										</>
									)}
								</div>
							</li>
						);
					})}
				</ul>
			)}
		</section>
	);
}
