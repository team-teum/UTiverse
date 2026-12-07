import { useEffect, useState } from "react";
import { getSupabaseClient } from "../../api/supabaseClient";
import cosmic from "../../components/Cosmic.module.css";
import ui from "../../components/SpaceUi.module.css";
import styles from "./Settings.module.css";

declare global {
	interface Window {
		readonly pushManager?: PushManager;
	}
}

export function CommentPushSettings() {
	const [key, setKey] = useState<string>();
	const [enabled, setEnabled] = useState<boolean>();
	const [busy, setBusy] = useState(false);
	const [message, setMessage] = useState("");
	const standalone = matchMedia("(display-mode: standalone)").matches;
	const manager = window.pushManager;

	useEffect(() => {
		const controller = new AbortController();
		void (async () => {
			try {
				const response = await fetch("/api/web-push/config", {
					signal: controller.signal,
				});
				if (!response.ok) return;
				const { publicKey } = await response.json();
				if (typeof publicKey !== "string" || controller.signal.aborted) return;
				setKey(publicKey);
				if (!standalone || !manager) return;
				const client = await getSupabaseClient();
				const { data, error } = await client
					.rpc("comment_push_settings", { action: "status" })
					.abortSignal(controller.signal);
				if (error) throw error;
				if (!controller.signal.aborted) setEnabled(data);
			} catch {
				if (!controller.signal.aborted)
					setMessage("알림 설정을 불러오지 못했어요.");
			}
		})();
		return () => controller.abort();
	}, [standalone]);

	if (!key) return null;

	async function change(turnOn: boolean) {
		setBusy(true);
		setMessage("");
		try {
			// Capture this login before a permission dialog can outlive it.
			const login = getSupabaseClient().then(async (client) => ({
				client,
				...(await client.auth.getSession()).data,
			}));
			// Safari needs the subscribe call itself to happen in the tap handler.
			const subscription =
				turnOn && manager && key
					? manager.subscribe({
							userVisibleOnly: true,
							applicationServerKey: Uint8Array.from(
								atob(key.replaceAll("-", "+").replaceAll("_", "/")),
								(byte) => byte.charCodeAt(0),
							),
						})
					: null;
			const [{ client, session }, device] = await Promise.all([
				login,
				subscription,
			]);
			if (!session) throw new Error("No active login");
			const keys = device?.toJSON().keys;
			if (turnOn && (!device || !keys?.p256dh || !keys.auth))
				throw new Error("Missing push keys");
			const { data, error } = await client
				.rpc(
					"comment_push_settings",
					turnOn
						? {
								action: "enable",
								push_endpoint: device?.endpoint,
								public_key: keys?.p256dh,
								auth_key: keys?.auth,
							}
						: { action: "disable" },
				)
				.setHeader("Authorization", `Bearer ${session.access_token}`);
			if (error) throw error;
			setEnabled(data);
			setMessage(
				data ? "이 기기에서 알림을 받아요." : "이 기기의 알림을 껐어요.",
			);
		} catch (error) {
			setMessage(
				turnOn &&
					error instanceof DOMException &&
					error.name === "NotAllowedError"
					? "알림이 차단되어 있어요. 기기의 알림 설정을 확인해 주세요."
					: "알림 설정을 바꾸지 못했어요. 다시 시도해 주세요.",
			);
		} finally {
			setBusy(false);
		}
	}

	return (
		<section
			className={`${cosmic.panel} ${styles.group}`}
			aria-labelledby="comment-push-heading"
		>
			<h2 id="comment-push-heading">이 기기의 알림</h2>
			{!standalone ? (
				<p>
					Safari 공유 메뉴에서 ‘홈 화면에 추가’를 선택한 뒤, 그 아이콘으로 열어
					주세요.
				</p>
			) : !manager ? (
				<p>이 기기에서는 앱 밖 알림을 아직 지원하지 않아요.</p>
			) : (
				<>
					<p id="comment-push-hint">
						새 댓글과 답글이 오면 알려 드려요. 잠금 화면에는 앱 이름과 아이콘이
						보일 수 있지만, 댓글 내용은 표시하지 않아요.
					</p>
					<button
						type="button"
						className={ui.secondary}
						aria-describedby="comment-push-hint"
						disabled={busy || enabled === undefined}
						onClick={() => void change(!enabled)}
					>
						{enabled ? "이 기기에서 알림 끄기" : "이 기기에서 알림 받기"}
					</button>
					<p role="status">{message}</p>
				</>
			)}
		</section>
	);
}
