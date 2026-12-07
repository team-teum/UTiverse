const inbox = window.location.pathname === "/notifications";
document.querySelector("#inbox").hidden = !inbox;
document.querySelector("#pilot").hidden = inbox;
if (!inbox) void setupPilot();

async function setupPilot() {
	const setup = document.querySelector("#setup");
	const status = document.querySelector("#status");
	const pairing = document.querySelector("#pairing");
	const enable = document.querySelector("#enable");
	const disable = document.querySelector("#disable");
	const standalone =
		matchMedia("(display-mode: standalone)").matches ||
		navigator.standalone === true;
	// Only for the install hint; PushManager capability chooses the actual path.
	const likelyIOS =
		/iPhone|iPad|iPod/.test(navigator.userAgent) ||
		(/Macintosh/.test(navigator.userAgent) && navigator.maxTouchPoints > 1);
	if (likelyIOS && !standalone) {
		setup.textContent =
			"공유 메뉴에서 ‘홈 화면에 추가’를 선택하고, 추가한 아이콘으로 열어 주세요.";
		return;
	}
	if (
		!isSecureContext ||
		(!window.pushManager &&
			!("PushManager" in window && "serviceWorker" in navigator))
	) {
		setup.textContent = "이 브라우저에서는 테스트 알림을 받을 수 없어요.";
		return;
	}

	let manager;
	let applicationServerKey;
	let current;
	try {
		setup.textContent = window.pushManager
			? "선언형 알림 · 서비스 워커 없이 테스트"
			: "서비스 워커 알림 · 호환 경로";
		manager = window.pushManager;
		if (!manager) {
			await navigator.serviceWorker.register("/sw.js");
			manager = (await navigator.serviceWorker.ready).pushManager;
		}
		const response = await fetch("/config.json");
		if (!response.ok) throw new Error("Unavailable pilot");
		const config = await response.json();
		const base64 = config.applicationServerKey
			.replaceAll("-", "+")
			.replaceAll("_", "/");
		applicationServerKey = Uint8Array.from(atob(base64), (byte) =>
			byte.charCodeAt(0),
		);
		current = await manager.getSubscription();
	} catch {
		status.textContent = "테스트를 준비하지 못했어요. 새로고침해 주세요.";
		return;
	}
	enable.disabled = false;
	disable.disabled = !current;
	if (current)
		status.textContent =
			"기기 구독이 있어요. 서버를 다시 켰다면 껐다가 다시 연결해 주세요.";

	async function pair(method, code, subscription) {
		const response = await fetch("/subscription", {
			method,
			headers: {
				Authorization: `Bearer ${code}`,
				"Content-Type": "application/json",
			},
			body: JSON.stringify(subscription.toJSON()),
		});
		if (!response.ok) throw new Error("Could not pair device");
	}

	enable.addEventListener("click", async () => {
		const code = pairing.value.trim();
		if (!code) {
			status.textContent = "테스트 코드를 입력해 주세요.";
			return;
		}
		enable.disabled = disable.disabled = true;
		let next = current;
		try {
			// Start the permission-bearing call during the tap, before any network wait.
			next ??= await manager.subscribe({
				userVisibleOnly: true,
				applicationServerKey,
			});
			await pair("POST", code, next);
			current = next;
			status.textContent =
				"연결했어요. 앱을 닫고 테스트 알림을 보내 달라고 해 주세요.";
		} catch {
			if (next && !current) await next.unsubscribe().catch(() => {});
			status.textContent =
				!next && window.Notification?.permission === "denied"
					? "기기 설정에서 이 앱의 알림을 허용해 주세요."
					: "연결하지 못했어요. 테스트 코드와 기존 구독을 확인해 주세요.";
		} finally {
			enable.disabled = false;
			disable.disabled = !current;
		}
	});

	disable.addEventListener("click", async () => {
		const code = pairing.value.trim();
		if (!code) {
			status.textContent = "테스트 코드를 입력해 주세요.";
			return;
		}
		enable.disabled = disable.disabled = true;
		try {
			await pair("DELETE", code, current);
			await current.unsubscribe();
			current = null;
			status.textContent = "테스트 알림을 껐어요.";
		} catch {
			status.textContent = "연결을 끊지 못했어요. 테스트 코드를 확인해 주세요.";
		} finally {
			enable.disabled = false;
			disable.disabled = !current;
		}
	});
}
