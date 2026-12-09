import { useCallback, useEffect, useState } from "react";
import type { Database } from "../../api/database.types";
import { getSupabaseClient } from "../../api/supabaseClient";
import styles from "./Admin.module.css";

type HeldPost =
	Database["public"]["Functions"]["admin_held_posts"]["Returns"][number];

const CATEGORY_LABELS: Record<string, string> = {
	identity_hate: "정체성 혐오",
	harassment: "괴롭힘",
	sexual: "성적인 내용",
	privacy: "개인정보",
	spam: "광고·스팸",
};

const timeFormat = new Intl.DateTimeFormat("ko-KR", {
	month: "long",
	day: "numeric",
	hour: "numeric",
	minute: "2-digit",
	timeZone: "Asia/Seoul",
});

/** AI 검사에 걸려 쓴 사람에게만 보이는 별·댓글. 관리자가 읽고 공개하거나 지운다. */
export function AdminHeldPosts() {
	const [posts, setPosts] = useState<HeldPost[] | null>(null);
	const [confirming, setConfirming] = useState<string | null>(null);
	const [notice, setNotice] = useState("");
	const [error, setError] = useState("");
	const [busy, setBusy] = useState(false);

	const load = useCallback(async () => {
		const client = await getSupabaseClient();
		const { data, error } = await client.rpc("admin_held_posts");
		if (error)
			setError("AI가 걸러낸 글을 불러오지 못했어요. 새로고침해 주세요.");
		else setPosts(data);
	}, []);

	useEffect(() => {
		void load();
	}, [load]);

	const resolve = async (post: HeldPost, publish: boolean) => {
		setBusy(true);
		setError("");
		const client = await getSupabaseClient();
		const { error } = await client.rpc("admin_resolve_held", {
			publish,
			...(post.star_id
				? { target_star: post.star_id }
				: { target_comment: post.comment_id }),
		});
		setBusy(false);
		setConfirming(null);
		if (error) return setError("처리하지 못했어요. 다시 해 주세요.");
		setNotice(
			publish
				? "공개했어요. 이제 모두에게 보여요."
				: "지웠어요. 쓴 사람의 기록에 남겨 뒀어요.",
		);
		await load();
	};

	return (
		<section aria-labelledby="held-heading" className={styles.section}>
			<h2 id="held-heading" className={styles.sectionTitle}>
				AI가 걸러낸 글{posts?.length ? ` ${posts.length}개` : ""}
			</h2>
			<p className={styles.lead}>
				AI가 문제 있어 보인다고 판단해 쓴 사람에게만 보이는 글이에요. AI는 틀릴
				수 있어요. 괜찮으면 공개해 주세요.
			</p>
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
			{posts === null ? (
				<p>불러오는 중…</p>
			) : posts.length === 0 ? (
				<p className={styles.empty}>기다리는 글이 없어요.</p>
			) : (
				<ul className={styles.cards}>
					{posts.map((post) => {
						const key = post.star_id ?? post.comment_id;
						const kind = post.star_id ? "글" : "댓글";
						return (
							<li key={key} className={`${styles.card} ${styles.report}`}>
								<div className={styles.cardBody}>
									<p className={styles.from}>
										{CATEGORY_LABELS[post.category] ?? "기타"} · {kind} ·{" "}
										{timeFormat.format(new Date(post.created_at))}
									</p>
									<blockquote className={styles.quote}>{post.body}</blockquote>
									<p className={styles.meta}>
										쓴 사람: 「{post.author_nickname ?? "알 수 없음"}」 ·{" "}
										{post.author_removed_count > 0
											? `이전에 지워진 글 ${post.author_removed_count}개`
											: "이전에 지워진 글 없음"}
									</p>
								</div>
								<div className={styles.actions}>
									{confirming === key ? (
										<>
											<button
												type="button"
												className={styles.danger}
												disabled={busy}
												onClick={() => void resolve(post, false)}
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
												className={styles.primary}
												disabled={busy}
												onClick={() => void resolve(post, true)}
											>
												공개하기
											</button>
											<button
												type="button"
												className={styles.danger}
												disabled={busy}
												onClick={() => setConfirming(key)}
											>
												{kind} 지우기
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
