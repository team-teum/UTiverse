import { useRef, useState } from "react";
import { Link } from "react-router-dom";
import { repo, usesSupabase } from "../../api/repository";
import type { FriendAction, FriendState, Friendship } from "../../api/types";
import ui from "../../components/Cosmic.module.css";
import { useRepositoryData } from "../../hooks/useRepositoryData";
import { queueNewTrail } from "../universe/pendingTrails";
import styles from "./Friends.module.css";

const groups = [
	{ state: "incoming", label: "받은 신청", empty: "아직 받은 신청이 없어요." },
	{ state: "outgoing", label: "보낸 신청", empty: "아직 보낸 신청이 없어요." },
	{ state: "friend", label: "친구 목록", empty: "아직 친구가 없어요." },
] satisfies { state: FriendState; label: string; empty: string }[];

const actions = {
	accept: {
		label: "수락",
		done: "친구가 되었어요. 우주에서 별빛 자취로 이어져요.",
	},
	decline: { label: "거절", done: "친구 신청을 거절했어요." },
	cancel: { label: "신청 취소", done: "친구 신청을 취소했어요." },
	remove: { label: "친구 끊기", done: "친구 연결을 끊었어요." },
} as const;

export function Friends() {
	const { data: me, error } = useRepositoryData("me", () =>
		repo.getMyProfile(),
	);
	return (
		<section
			className={`${ui.page} ${styles.page}`}
			aria-labelledby="friends-heading"
		>
			<header className={styles.heading}>
				<Link className={`${ui.pill} ${styles.back}`} to="/me">
					← MY
				</Link>
				<h1 id="friends-heading" className={ui.title}>
					친구
				</h1>
				<p className={ui.subtitle}>
					서로 친구가 되면 우주에서 별빛 자취로 이어져요.
				</p>
			</header>
			{!usesSupabase ? (
				<p className={ui.empty}>
					테스트 모드에서는 친구 신청을 주고받을 수 없어요.
				</p>
			) : error ? (
				<p role="alert" className={ui.empty}>
					내 정보를 불러오지 못했어요.
				</p>
			) : me === undefined ? (
				<p role="status" className={ui.empty}>
					불러오는 중…
				</p>
			) : me ? (
				<FriendLists key={me.id} viewerId={me.id} />
			) : (
				<p className={ui.empty}>
					<Link to="/me">로그인</Link>하면 친구를 만날 수 있어요.
				</p>
			)}
		</section>
	);
}

function FriendLists({ viewerId }: { viewerId: string }) {
	const { data: entries, error } = useRepositoryData(
		`friends:${viewerId}`,
		() => repo.listFriendships(),
	);
	const [busy, setBusy] = useState(false);
	const [confirm, setConfirm] = useState<string | null>(null);
	const [notice, setNotice] = useState("");
	const [failed, setFailed] = useState(false);
	const statusRef = useRef<HTMLParagraphElement>(null);

	async function change(
		entry: Friendship,
		action: Exclude<FriendAction, "request">,
	) {
		if (busy) return;
		setBusy(true);
		setFailed(false);
		setNotice("");
		try {
			await repo.changeFriendship(entry.profileId, action);
			if (action === "accept") queueNewTrail(viewerId, entry.profileId);
			setConfirm(null);
			setNotice(actions[action].done);
			statusRef.current?.focus();
		} catch {
			setFailed(true);
		} finally {
			setBusy(false);
		}
	}

	function actionButton(
		entry: Friendship,
		action: Exclude<FriendAction, "request">,
	) {
		return (
			<button
				className="button-secondary"
				type="button"
				aria-disabled={busy}
				aria-label={`${actions[action].label}: ${entry.nickname}`}
				onClick={() => void change(entry, action)}
			>
				{actions[action].label}
			</button>
		);
	}

	return (
		<>
			<p role="status" className={styles.notice} tabIndex={-1} ref={statusRef}>
				{notice}
			</p>
			{(error || failed) && (
				<p role="alert" className={ui.empty}>
					{error
						? "친구 목록을 불러오지 못했어요."
						: "처리하지 못했어요. 다시 시도해 주세요."}
				</p>
			)}
			{!entries && !error && (
				<p role="status" className={ui.empty}>
					불러오는 중…
				</p>
			)}
			{entries &&
				groups.map(({ state, label, empty }) => {
					const group = entries.filter((entry) => entry.state === state);
					return (
						<section
							key={state}
							className={ui.panel}
							aria-labelledby={`friends-${state}`}
						>
							<h2 id={`friends-${state}`} className={ui.panelTitle}>
								{label}
							</h2>
							{group.length === 0 ? (
								<p className={styles.empty}>{empty}</p>
							) : (
								<ul className={styles.list}>
									{group.map((entry) => (
										<li className={styles.row} key={entry.profileId}>
											<Link
												className={styles.name}
												to={`/ship/${entry.profileId}`}
											>
												{entry.nickname}
											</Link>
											<div className={styles.actions}>
												{state === "incoming" && (
													<>
														{actionButton(entry, "accept")}
														{actionButton(entry, "decline")}
													</>
												)}
												{state === "outgoing" && actionButton(entry, "cancel")}
												{state === "friend" && (
													<button
														className="button-secondary"
														type="button"
														aria-disabled={busy}
														aria-expanded={confirm === entry.profileId}
														aria-label={`친구 끊기 확인: ${entry.nickname}`}
														onClick={() => {
															if (!busy)
																setConfirm(
																	confirm === entry.profileId
																		? null
																		: entry.profileId,
																);
														}}
													>
														친구 끊기
													</button>
												)}
											</div>
											{state === "friend" && confirm === entry.profileId && (
												<div className={styles.confirm}>
													<p>서로의 우주에서 별빛 자취가 사라져요.</p>
													{actionButton(entry, "remove")}
												</div>
											)}
										</li>
									))}
								</ul>
							)}
						</section>
					);
				})}
		</>
	);
}

export function FriendRequest({
	viewerId,
	profileId,
}: {
	viewerId: string;
	profileId: string;
}) {
	const { data, error } = useRepositoryData(`friends:${viewerId}`, () =>
		repo.listFriendships(),
	);
	const [sending, setSending] = useState(false);
	const [sent, setSent] = useState(false);
	const [failed, setFailed] = useState(false);
	const state = data?.find((entry) => entry.profileId === profileId)?.state;

	async function send() {
		if (sending || sent || state) return;
		setSending(true);
		setFailed(false);
		try {
			await repo.changeFriendship(profileId, "request");
			setSent(true);
		} catch {
			setFailed(true);
		} finally {
			setSending(false);
		}
	}

	return (
		<div className={styles.request}>
			{error ? (
				<p role="alert">친구 상태를 불러오지 못했어요.</p>
			) : !data ? null : state === "incoming" ? (
				<Link className={ui.pill} to="/me/friends">
					받은 친구 신청 보기
				</Link>
			) : state === "friend" ? (
				<Link className={ui.pill} to="/me/friends">
					친구예요
				</Link>
			) : (
				<button
					className="button-secondary"
					type="button"
					aria-disabled={sending || state === "outgoing" || sent}
					onClick={() => void send()}
				>
					{sending
						? "보내는 중…"
						: state === "outgoing" || sent
							? "신청 보냄"
							: "친구 신청"}
				</button>
			)}
			<p role="status" className="sr-only">
				{sent && state !== "incoming" && "친구 신청을 보냈어요."}
			</p>
			{failed && (
				<p role="alert">친구 신청을 보내지 못했어요. 다시 시도해 주세요.</p>
			)}
		</div>
	);
}
