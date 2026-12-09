import { type FormEvent, useCallback, useEffect, useState } from "react";
import type { Database } from "../../api/database.types";
import { getSupabaseClient } from "../../api/supabaseClient";
import { httpsUrl, thumbnailUrl } from "../../api/supabasePreferences";
import { formatDay, todayKst } from "../calendar/calendarDates";
import styles from "./Admin.module.css";

type CandidateRow =
	Database["public"]["Functions"]["admin_event_candidates"]["Returns"][number];

// 함수 반환 칸의 null 여부는 생성된 타입에 남지 않는다. 비어 있을 수 있는 칸을 여기서 밝힌다.
interface Candidate {
	id: string;
	source: "crawler" | "community";
	sourceUrl: string | null;
	title: string;
	date: string | null;
	endDate: string | null;
	time: string | null;
	place: string;
	host: string;
	thumbnail: string | undefined;
}

function toCandidate(row: CandidateRow): Candidate {
	return {
		id: row.id,
		source: row.source === "community" ? "community" : "crawler",
		sourceUrl: row.source_url ?? null,
		title: row.title,
		date: row.date ?? null,
		endDate: row.end_date ?? null,
		time: row.time ?? null,
		place: row.place,
		host: row.host,
		thumbnail: thumbnailUrl(row.thumbnail_webp),
	};
}

interface LiveEvent {
	id: string;
	title: string;
	date: string;
	endDate: string | null;
	time: string | null;
	place: string;
	host: string;
	url: string | undefined;
}

/** 고쳐서 올리기·직접 추가·수정이 같이 쓰는 입력값 */
interface EventFields {
	title: string;
	date: string;
	endDate: string;
	time: string;
	place: string;
	host: string;
	url: string;
}

type Editing =
	| { kind: "candidate"; candidate: Candidate }
	| { kind: "new" }
	| { kind: "live"; event: LiveEvent };

type Notice = { text: string; undo?: () => Promise<void> };

function fieldsOf(editing: Editing): EventFields {
	const source =
		editing.kind === "candidate"
			? { ...editing.candidate, url: editing.candidate.sourceUrl }
			: editing.kind === "live"
				? editing.event
				: null;
	return {
		title: source?.title ?? "",
		date: source?.date ?? "",
		endDate: source?.endDate ?? "",
		time: source?.time ?? "",
		place: source?.place ?? "",
		host: source?.host ?? "",
		url: source?.url ?? "",
	};
}

// 빈 칸은 보내지 않아 DB 기본값(null)이 쓰이게 한다.
function rpcFields(fields: EventFields) {
	return {
		new_title: fields.title,
		new_date: fields.date,
		new_place: fields.place,
		new_host: fields.host,
		...(fields.endDate && { new_end_date: fields.endDate }),
		...(fields.time && { new_time: fields.time }),
		...(fields.url && { new_url: fields.url }),
	};
}

function whenText(event: {
	date: string | null;
	endDate: string | null;
	time: string | null;
}) {
	if (!event.date) return "날짜 없음";
	const day = event.endDate
		? `${formatDay(event.date)} ~ ${formatDay(event.endDate)}`
		: formatDay(event.date);
	return event.time ? `${day} ${event.time}` : day;
}

export function AdminEvents() {
	const [list, setList] = useState<"pending" | "live">("pending");
	const [candidates, setCandidates] = useState<Candidate[] | null>(null);
	const [live, setLive] = useState<LiveEvent[] | null>(null);
	const [showPast, setShowPast] = useState(false);
	const [editing, setEditing] = useState<Editing | null>(null);
	const [notice, setNotice] = useState<Notice | null>(null);
	const [error, setError] = useState("");
	const [busy, setBusy] = useState(false);

	const load = useCallback(async () => {
		const client = await getSupabaseClient();
		const pending = await client.rpc("admin_event_candidates");
		let events = client
			.from("events")
			.select("id,title,date,end_date,time,place,host,link,tags")
			.eq("is_example", false)
			.order("date");
		if (!showPast) events = events.gte("date", todayKst());
		const shown = await events;
		if (pending.error || shown.error) {
			setError("목록을 불러오지 못했어요. 새로고침해 주세요.");
			return;
		}
		setCandidates(pending.data.map(toCandidate));
		setLive(
			shown.data
				// 국제 기념일은 운영진이 미리 넣어 둔 것이라 여기서 다루지 않는다.
				.filter((row) => !row.tags.includes("기념일"))
				.map((row) => ({
					id: row.id,
					title: row.title,
					date: row.date,
					endDate: row.end_date,
					time: row.time,
					place: row.place,
					host: row.host,
					url:
						row.link && typeof row.link === "object" && !Array.isArray(row.link)
							? httpsUrl(row.link.url)
							: undefined,
				})),
		);
	}, [showPast]);

	useEffect(() => {
		void load();
	}, [load]);

	// 버튼 하나를 누르면 그 일을 하고 목록을 새로 받는다.
	const run = async (
		action: () => PromiseLike<{ error: unknown }>,
		done: Notice | null,
	) => {
		setBusy(true);
		setError("");
		const { error } = await action();
		setBusy(false);
		if (error) {
			setError("저장하지 못했어요. 다시 해 주세요.");
			return false;
		}
		setNotice(done);
		await load();
		return true;
	};

	const publish = async (candidate: Candidate) => {
		const client = await getSupabaseClient();
		await run(
			async () =>
				client.rpc("admin_publish_candidate", {
					candidate_id: candidate.id,
					...rpcFields(fieldsOf({ kind: "candidate", candidate })),
				}),
			{ text: `「${candidate.title}」을 앱 캘린더에 올렸어요.` },
		);
	};

	const dismiss = async (candidate: Candidate) => {
		const client = await getSupabaseClient();
		const setDismissed = (dismissed: boolean) =>
			client.rpc("admin_set_candidate_dismissed", {
				candidate_id: candidate.id,
				dismissed,
			});
		await run(() => setDismissed(true), {
			text: `「${candidate.title}」을 없앴어요. 다음 크롤링에서도 다시 뜨지 않아요.`,
			undo: async () => {
				await run(() => setDismissed(false), null);
			},
		});
	};

	const remove = async (event: LiveEvent) => {
		const client = await getSupabaseClient();
		await run(
			async () =>
				client.rpc("admin_remove_event", {
					target_id: event.id,
				}),
			{
				text: `「${event.title}」을 앱 캘린더에서 내렸어요.`,
				undo: async () => {
					await run(
						async () =>
							client.rpc("admin_restore_event", {
								target_id: event.id,
							}),
						null,
					);
				},
			},
		);
	};

	const save = async (fields: EventFields) => {
		if (!editing) return;
		const client = await getSupabaseClient();
		const saved = await run(
			async () =>
				editing.kind === "candidate"
					? client.rpc("admin_publish_candidate", {
							candidate_id: editing.candidate.id,
							...rpcFields(fields),
						})
					: client.rpc("admin_save_event", {
							...rpcFields(fields),
							...(editing.kind === "live" && { target_id: editing.event.id }),
						}),
			{
				text:
					editing.kind === "live"
						? `「${fields.title}」을 고쳤어요.`
						: `「${fields.title}」을 앱 캘린더에 올렸어요.`,
			},
		);
		if (saved) setEditing(null);
	};

	return (
		<section aria-labelledby="events-heading">
			<h1 id="events-heading" className={styles.title}>
				행사 관리
			</h1>
			<p className={styles.lead}>
				{list === "pending"
					? "매주 월요일 오전 8시에 단체 공지를 살펴보고, 새로 찾은 행사를 여기 넣어 둬요. 「올리기」를 눌러야 앱 캘린더에 보여요."
					: "지금 앱 캘린더에 보이는 행사예요."}
			</p>
			<div className={styles.toolbar}>
				<div className={styles.segment}>
					<button
						type="button"
						aria-pressed={list === "pending"}
						onClick={() => setList("pending")}
					>
						올라가기 기다리는 행사 <b>{candidates?.length ?? ""}</b>
					</button>
					<button
						type="button"
						aria-pressed={list === "live"}
						onClick={() => setList("live")}
					>
						지금 올라가 있는 행사 <b>{live?.length ?? ""}</b>
					</button>
				</div>
				<button
					type="button"
					className={styles.secondary}
					onClick={() => setEditing({ kind: "new" })}
				>
					+ 행사 직접 추가
				</button>
			</div>

			{error && (
				<p className={styles.error} role="alert">
					{error}
				</p>
			)}
			{notice && (
				<div className={styles.notice} role="status">
					<span>{notice.text}</span>
					{notice.undo && (
						<button
							type="button"
							className={styles.link}
							disabled={busy}
							onClick={() => void notice.undo?.()}
						>
							되돌리기
						</button>
					)}
				</div>
			)}

			{editing && (
				<EventForm
					key={
						editing.kind === "candidate"
							? editing.candidate.id
							: editing.kind === "live"
								? editing.event.id
								: "new"
					}
					heading={
						editing.kind === "live"
							? "행사 고치기"
							: editing.kind === "new"
								? "행사 직접 추가"
								: "고쳐서 올리기"
					}
					submitLabel={editing.kind === "live" ? "저장" : "올리기"}
					initial={fieldsOf(editing)}
					busy={busy}
					onCancel={() => setEditing(null)}
					onSubmit={(fields) => void save(fields)}
				/>
			)}

			{list === "pending" ? (
				candidates === null ? (
					<p>불러오는 중…</p>
				) : candidates.length === 0 ? (
					<p className={styles.empty}>기다리는 행사가 없어요.</p>
				) : (
					<ul className={styles.cards}>
						{candidates.map((candidate) => (
							<li key={candidate.id} className={styles.card}>
								{candidate.thumbnail ? (
									<img
										className={styles.thumb}
										src={candidate.thumbnail}
										alt=""
									/>
								) : (
									<div className={styles.thumb} aria-hidden="true" />
								)}
								<div className={styles.cardBody}>
									<p className={styles.from}>
										{candidate.source === "community"
											? "직접 신청 · 앱에서 보냄"
											: `${candidate.host} 공지에서 찾음`}
									</p>
									<h2 className={styles.cardTitle}>{candidate.title}</h2>
									<p className={styles.meta}>
										{whenText(candidate)}
										{candidate.place && ` · ${candidate.place}`}
										{httpsUrl(candidate.sourceUrl) && (
											<>
												{" · "}
												<a
													href={httpsUrl(candidate.sourceUrl)}
													target="_blank"
													rel="noreferrer"
												>
													원문 보기
												</a>
											</>
										)}
									</p>
									{!candidate.date && (
										<p className={styles.warn}>
											원문에 정확한 날짜가 없어요. 날짜를 넣어야 올릴 수 있어요.
										</p>
									)}
								</div>
								<div className={styles.actions}>
									{candidate.date ? (
										<button
											type="button"
											className={styles.primary}
											disabled={busy}
											onClick={() => void publish(candidate)}
										>
											올리기
										</button>
									) : (
										<button
											type="button"
											className={styles.primary}
											disabled={busy}
											onClick={() =>
												setEditing({ kind: "candidate", candidate })
											}
										>
											날짜 넣고 올리기
										</button>
									)}
									<button
										type="button"
										className={styles.secondary}
										disabled={busy}
										onClick={() => void dismiss(candidate)}
									>
										없애기
									</button>
									{candidate.date && (
										<button
											type="button"
											className={styles.link}
											disabled={busy}
											onClick={() =>
												setEditing({ kind: "candidate", candidate })
											}
										>
											고쳐서 올리기
										</button>
									)}
								</div>
							</li>
						))}
					</ul>
				)
			) : live === null ? (
				<p>불러오는 중…</p>
			) : (
				<>
					<table className={styles.table}>
						<thead>
							<tr>
								<th scope="col">날짜</th>
								<th scope="col">행사</th>
								<th scope="col">여는 곳</th>
								<th scope="col">링크</th>
								<th scope="col">작업</th>
							</tr>
						</thead>
						<tbody>
							{live.length === 0 && (
								<tr>
									<td colSpan={5} className={styles.empty}>
										올라가 있는 행사가 없어요.
									</td>
								</tr>
							)}
							{live.map((event) => (
								<tr key={event.id}>
									<td>{whenText(event)}</td>
									<td>{event.title}</td>
									<td>{event.host}</td>
									<td>
										{event.url && (
											<a href={event.url} target="_blank" rel="noreferrer">
												원문
											</a>
										)}
									</td>
									<td>
										<div className={styles.rowActions}>
											<button
												type="button"
												className={styles.secondary}
												disabled={busy}
												onClick={() => setEditing({ kind: "live", event })}
											>
												수정
											</button>
											<button
												type="button"
												className={styles.secondary}
												disabled={busy}
												onClick={() => void remove(event)}
											>
												내리기
											</button>
										</div>
									</td>
								</tr>
							))}
						</tbody>
					</table>
					<label className={styles.check}>
						<input
							type="checkbox"
							checked={showPast}
							onChange={(e) => setShowPast(e.target.checked)}
						/>
						지난 행사도 보기
					</label>
				</>
			)}
		</section>
	);
}

function EventForm({
	heading,
	submitLabel,
	initial,
	busy,
	onCancel,
	onSubmit,
}: {
	heading: string;
	submitLabel: string;
	initial: EventFields;
	busy: boolean;
	onCancel: () => void;
	onSubmit: (fields: EventFields) => void;
}) {
	const [fields, setFields] = useState(initial);
	const set = (name: keyof EventFields) => (value: string) =>
		setFields((current) => ({ ...current, [name]: value }));

	const submit = (event: FormEvent) => {
		event.preventDefault();
		onSubmit({
			...fields,
			// 끝나는 날이 시작보다 앞이면 하루 행사로 본다.
			endDate: fields.endDate > fields.date ? fields.endDate : "",
		});
	};

	return (
		<form className={styles.form} onSubmit={submit} aria-label={heading}>
			<h2 className={styles.formTitle}>{heading}</h2>
			<div className={styles.formGrid}>
				<TextField
					label="행사 이름"
					value={fields.title}
					onChange={set("title")}
					required
					wide
				/>
				<TextField
					label="날짜"
					type="date"
					value={fields.date}
					onChange={set("date")}
					required
				/>
				<TextField
					label="끝나는 날 (여러 날일 때만)"
					type="date"
					value={fields.endDate}
					onChange={set("endDate")}
				/>
				<TextField
					label="시간 (예: 오후 2:00)"
					value={fields.time}
					onChange={set("time")}
				/>
				<TextField label="장소" value={fields.place} onChange={set("place")} />
				<TextField label="여는 곳" value={fields.host} onChange={set("host")} />
				<TextField
					label="원문 링크"
					type="url"
					value={fields.url}
					onChange={set("url")}
					wide
				/>
			</div>
			<div className={styles.formActions}>
				<button type="submit" className={styles.primary} disabled={busy}>
					{submitLabel}
				</button>
				<button type="button" className={styles.secondary} onClick={onCancel}>
					취소
				</button>
			</div>
		</form>
	);
}

function TextField({
	label,
	value,
	onChange,
	type = "text",
	required,
	wide,
}: {
	label: string;
	value: string;
	onChange: (value: string) => void;
	type?: "text" | "date" | "url";
	required?: boolean;
	wide?: boolean;
}) {
	return (
		<label className={`${styles.field} ${wide ? styles.wide : ""}`}>
			<span>
				{label}
				{required && " *"}
			</span>
			<input
				type={type}
				value={value}
				required={required}
				onChange={(e) => onChange(e.target.value)}
			/>
		</label>
	);
}
