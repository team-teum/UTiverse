import { useRef, useState } from "react";
import { useNavigate } from "react-router";
import { repo } from "../../api/repository";
import type { CommunityEvent } from "../../api/types";
import { AssetImage } from "../../components/AssetImage";
import ui from "../../components/Cosmic.module.css";
import { HelpButton, Mark } from "../../components/HelpButton";
import { Toast } from "../../components/Toast";
import { useRepositoryData } from "../../hooks/useRepositoryData";
import { preferredScrollBehavior } from "../../lib/motion";
import { useParticipation } from "../auth/ParticipationGate";
import styles from "./Calendar.module.css";
import {
	addMonths,
	type CalendarSelection,
	focusedDate,
	formatMonth,
	monthCells,
	monthOf,
	selectedMonth,
	todayKst,
	weekdayOf,
} from "./calendarDates";
import { EventCard } from "./EventCard";
import { EVENT_DOT, kindOf } from "./eventLook";

const SWIPE = 50;
const WEEK = ["일", "월", "화", "수", "목", "금", "토"];

export function Calendar() {
	const today = todayKst();
	const [selection, setSelection] = useState<CalendarSelection>({
		month: monthOf(today),
	});
	const month = selectedMonth(selection);
	const [toast, setToast] = useState<string | null>(null);
	const navigate = useNavigate();
	const participate = useParticipation();
	const [slide, setSlide] = useState<"next" | "prev" | null>(null);
	const start = useRef<{ x: number; y: number } | null>(null);
	const listRef = useRef<HTMLElement>(null);
	const { data: events, error } = useRepositoryData(`events:${month}`, () =>
		repo.listEvents(month),
	);

	const byDate = new Map<string, CommunityEvent[]>();
	for (const event of events ?? []) {
		byDate.set(event.date, [...(byDate.get(event.date) ?? []), event]);
	}

	const focus = focusedDate(selection, events ?? [], today);
	const dayEvents = focus ? (byDate.get(focus) ?? []) : [];

	function go(delta: number) {
		setSlide(delta > 0 ? "next" : "prev");
		setSelection((current) => ({
			month: addMonths(selectedMonth(current), delta),
		}));
	}

	function pick(date: string) {
		setSelection({ date });
		requestAnimationFrame(() => {
			const list = listRef.current;
			if (
				!list ||
				getComputedStyle(list).getPropertyValue("--calendar-side-by-side") ===
					"1"
			) {
				return;
			}
			list.scrollIntoView({
				behavior: preferredScrollBehavior(),
				block: "start",
			});
		});
	}

	const [, fm, fd] = focus?.split("-").map(Number) ?? [];

	return (
		<section
			className={`${ui.page} ${styles.calendar}`}
			aria-labelledby="calendar-heading"
		>
			<AssetImage
				assetKey="deco.planet"
				alt=""
				className={`${ui.deco} ${styles.planet}`}
			/>
			<AssetImage
				assetKey="deco.ufo"
				alt=""
				className={`${ui.deco} ${styles.ufo}`}
			/>

			<header className={ui.head}>
				<AssetImage assetKey="deco.calendar" alt="" className={ui.headIcon} />
				<h1 id="calendar-heading" className={ui.title}>
					행사 캘린더
				</h1>
				<HelpButton
					className={ui.help}
					label="캘린더"
					heading="캘린더는 이렇게 써!"
					items={[
						{
							title: "날짜별 행사",
							body: (
								<>
									날짜를 누르면 그날 열리는 퀴어 행사와 기념일을 볼 수 있어.
									주요 단체 공지에서 <Mark>매일 자동으로</Mark> 모아 와.
								</>
							),
						},
						{
							title: "여는 곳",
							body: (
								<>
									행사를 여는 단체 옆 아이콘을 누르면{" "}
									<Mark>인스타그램이나 X</Mark>로 바로 갈 수 있어.
								</>
							),
						},
						{
							title: "책갈피",
							body: (
								<>
									마음에 드는 행사는 책갈피해 두면 메뉴의{" "}
									<Mark>「내 책갈피」</Mark>에서 다시 모아 볼 수 있어.
								</>
							),
						},
					]}
				/>
			</header>

			<div className={ui.panel}>
				<div className={styles.monthRow}>
					<div className={styles.monthNavigation}>
						<button
							type="button"
							className={ui.square}
							aria-label="이전 달"
							onClick={() => go(-1)}
						>
							<svg viewBox="0 0 24 24" aria-hidden="true">
								<path d="m15 5-7 7 7 7" />
							</svg>
						</button>
						<h2 className={styles.month} aria-live="polite">
							{formatMonth(month)}
						</h2>
						<button
							type="button"
							className={ui.square}
							aria-label="다음 달"
							onClick={() => go(1)}
						>
							<svg viewBox="0 0 24 24" aria-hidden="true">
								<path d="m9 5 7 7-7 7" />
							</svg>
						</button>
					</div>
					<button
						type="button"
						className={`${ui.pill} ${styles.today}`}
						onClick={() => {
							setSlide(null);
							setSelection({ date: today });
						}}
					>
						오늘로
					</button>
				</div>

				{/* 좌우로 밀어 달을 넘긴다. 세로 스크롤은 그대로 */}
				<div
					className={styles.gridWrap}
					onPointerDown={(event) => {
						start.current = { x: event.clientX, y: event.clientY };
					}}
					onPointerUp={(event) => {
						const s = start.current;
						start.current = null;
						if (!s) return;
						const dx = event.clientX - s.x;
						const dy = event.clientY - s.y;
						if (Math.abs(dx) > SWIPE && Math.abs(dx) > Math.abs(dy) * 1.4) {
							go(dx < 0 ? 1 : -1);
						}
					}}
					onPointerCancel={() => {
						start.current = null;
					}}
				>
					<div
						key={month}
						className={`${styles.grid} ${slide ? styles[slide] : ""}`}
					>
						{WEEK.map((day, i) => (
							<span
								key={day}
								aria-hidden="true"
								className={`${styles.weekday} ${i === 0 ? styles.sun : i === 6 ? styles.sat : ""}`}
							>
								{day}
							</span>
						))}
						{monthCells(month).map((date, index) => {
							if (!date) {
								// biome-ignore lint/suspicious/noArrayIndexKey: 앞쪽 빈칸은 순서만 있고 바뀌지 않는다
								return <span key={`empty-${index}`} className={styles.blank} />;
							}
							const items = byDate.get(date) ?? [];
							const holidays = items.filter((event) => kindOf(event) === "day");
							const gatherings = items.filter(
								(event) => kindOf(event) !== "day",
							);
							const dayLabel = [
								`${Number(date.slice(5, 7))}월 ${Number(date.slice(8))}일 ${weekdayOf(date)}요일`,
								...holidays.map((holiday) => holiday.title),
								...(gatherings.length ? [`행사 ${gatherings.length}개`] : []),
							].join(", ");
							return (
								<button
									key={date}
									type="button"
									className={styles.day}
									aria-current={date === today ? "date" : undefined}
									aria-pressed={focus === date}
									aria-label={dayLabel}
									onClick={() => pick(date)}
								>
									<span className={styles.num}>{Number(date.slice(8))}</span>
									{holidays.map((holiday) => (
										<span
											key={holiday.id}
											className={styles.holidayChip}
											aria-hidden="true"
										>
											{holiday.title}
										</span>
									))}
									<span className={styles.dots} aria-hidden="true">
										{gatherings.slice(0, 3).map((event) => (
											<span
												key={event.id}
												style={{ background: EVENT_DOT[kindOf(event)] }}
											/>
										))}
									</span>
								</button>
							);
						})}
					</div>
				</div>
			</div>

			<section
				ref={listRef}
				className={styles.dayPanel}
				data-tour="calendar-day"
				aria-labelledby="day-heading"
			>
				<div className={styles.dayHead}>
					<h2 id="day-heading" className={ui.panelTitle}>
						{focus ? (
							<>
								{fm}월 {fd}일{" "}
								<span className={ui.accent}>{weekdayOf(focus)}요일</span>
							</>
						) : (
							`${formatMonth(month)} 일정`
						)}
					</h2>
					{!error && dayEvents.length > 0 && (
						<p className={styles.eventCount}>일정 {dayEvents.length}개</p>
					)}
				</div>
				{error ? (
					<p className={ui.empty} role="alert">
						행사를 불러오지 못했어요.
					</p>
				) : !events ? (
					<p className={ui.empty} role="status">
						불러오는 중…
					</p>
				) : dayEvents.length === 0 ? (
					<p className={ui.empty}>
						{events.length === 0
							? focus
								? "이날은 행사가 없어요."
								: "이달은 행사가 없어요."
							: "이날은 일정이 없어요. 표시가 있는 날을 눌러 보세요."}
					</p>
				) : (
					// biome-ignore lint/a11y/noRedundantRoles: Safari drops list semantics with list-style: none.
					<ul className={styles.events} role="list">
						{dayEvents.map((event) => (
							<li key={event.id}>
								{kindOf(event) === "day" ? (
									<p className={styles.holidayBanner}>{event.title}</p>
								) : (
									<EventCard event={event} />
								)}
							</li>
						))}
					</ul>
				)}
				<div className={styles.tools}>
					<button
						type="button"
						className={ui.pill}
						onClick={async () => {
							// 신청은 관리자 확인 목록에 들어가므로 로그인한 참가자만 보낸다.
							if (await participate()) navigate("/calendar/new");
						}}
					>
						+ 일정 등록하기
					</button>
					<button
						type="button"
						className={ui.pill}
						onClick={() => setToast("외부 캘린더 가져오기는 준비 중이에요")}
					>
						외부 캘린더로 가져오기
					</button>
				</div>
			</section>

			<p className={ui.footer}>
				<b>U-Tiverse</b> ✦ 당신의 오늘도, 더 넓은 우주의 한 조각이에요
			</p>
			<Toast message={toast} onDone={() => setToast(null)} />
		</section>
	);
}
