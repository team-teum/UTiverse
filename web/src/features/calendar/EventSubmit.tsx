import { type FormEvent, useState } from "react";
import { Link } from "react-router";
import { repo } from "../../api/repository";
import ui from "../../components/Cosmic.module.css";
import { todayKst } from "./calendarDates";
import styles from "./EventSubmit.module.css";
import { KNOWN_ORGANIZERS } from "./OrganizerSocialLinks";

const TYPED = "직접 입력";

/** 캘린더 「+ 일정 등록하기」: 참가자가 행사를 알리면 관리자가 확인한 뒤 올라간다. */
export function EventSubmit() {
	const [host, setHost] = useState<string | null>(null);
	const [typedHost, setTypedHost] = useState("");
	const [busy, setBusy] = useState(false);
	const [error, setError] = useState("");
	const [sent, setSent] = useState(false);

	const submit = async (event: FormEvent<HTMLFormElement>) => {
		event.preventDefault();
		const form = new FormData(event.currentTarget);
		const text = (name: string) => String(form.get(name) ?? "").trim();
		const hostName = host === TYPED ? typedHost.trim() : (host ?? "");
		if (!hostName) return setError("여는 곳을 골라 주세요.");
		setBusy(true);
		setError("");
		try {
			await repo.submitEvent({
				title: text("title"),
				date: text("date"),
				time: text("time") || null,
				place: text("place"),
				host: hostName,
				url: text("url") || null,
			});
			setSent(true);
		} catch (cause) {
			setError(
				cause instanceof Error
					? cause.message
					: "보내지 못했어요. 다시 보내 주세요.",
			);
		} finally {
			setBusy(false);
		}
	};

	if (sent)
		return (
			<section className={ui.page} aria-labelledby="submit-heading">
				<div className={styles.sheet}>
					<h1 id="submit-heading" className={styles.heading}>
						보냈어요!
					</h1>
					<p className={styles.lead}>
						관리자가 확인한 뒤 캘린더에 올라가요. 며칠 걸릴 수 있어요.
					</p>
					<Link to="/calendar" className={styles.send}>
						캘린더로
					</Link>
				</div>
			</section>
		);

	return (
		<section className={ui.page} aria-labelledby="submit-heading">
			<form className={styles.sheet} onSubmit={(e) => void submit(e)}>
				<h1 id="submit-heading" className={styles.heading}>
					행사 알리기
				</h1>
				<p className={styles.lead}>
					우리 단체나 모임의 행사를 알려 주세요. 관리자가 확인한 뒤 캘린더에
					올라가요.
				</p>
				<label className={styles.field}>
					<span>행사 이름</span>
					<input name="title" required maxLength={80} />
				</label>
				<div className={styles.row}>
					<label className={styles.field}>
						<span>날짜</span>
						<input name="date" type="date" required min={todayKst()} />
					</label>
					<label className={styles.field}>
						<span>
							시간 <small>(선택)</small>
						</span>
						<input name="time" maxLength={30} placeholder="예: 오후 3:00" />
					</label>
				</div>
				<label className={styles.field}>
					<span>장소</span>
					<input
						name="place"
						required
						maxLength={60}
						placeholder="예: 온라인, 서울 마포"
					/>
				</label>
				<fieldset className={styles.hosts}>
					<legend>여는 곳</legend>
					<div className={styles.hostGrid}>
						{[...KNOWN_ORGANIZERS, TYPED].map((name) => (
							<button
								key={name}
								type="button"
								aria-pressed={host === name}
								onClick={() => setHost(name)}
							>
								{name}
							</button>
						))}
					</div>
					{host === TYPED && (
						<label className={styles.field}>
							<span className="sr-only">여는 곳 이름</span>
							<input
								value={typedHost}
								onChange={(e) => setTypedHost(e.target.value)}
								maxLength={40}
								placeholder="단체나 모임 이름"
								required
							/>
						</label>
					)}
				</fieldset>
				<label className={styles.field}>
					<span>
						안내 링크 <small>(선택)</small>
					</span>
					<input name="url" type="url" maxLength={500} placeholder="https://" />
				</label>
				{error && (
					<p className={styles.error} role="alert">
						{error}
					</p>
				)}
				<div className={styles.actions}>
					<Link to="/calendar" className={styles.cancel}>
						취소
					</Link>
					<button type="submit" className={styles.send} disabled={busy}>
						{busy ? "보내는 중…" : "보내기"}
					</button>
				</div>
			</form>
		</section>
	);
}
