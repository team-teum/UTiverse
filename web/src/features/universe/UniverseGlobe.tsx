import {
	type CSSProperties,
	type MouseEvent,
	type PointerEvent,
	type ReactNode,
	useCallback,
	useEffect,
	useEffectEvent,
	useId,
	useLayoutEffect,
	useMemo,
	useRef,
	useState,
} from "react";
import { Link, useNavigate } from "react-router-dom";
import type { GlobeSky } from "../../api/types";
import { usePinchZoom } from "../../hooks/usePinchZoom";
import { useReducedMotion } from "../../lib/motion";
import { prepareShipVisit } from "../ship/prepareShipVisit";
import { reportTourAction } from "../tour/tourStore";
import { DistantStarfield } from "./DistantStarfield";
import { GlobeTrail } from "./GlobeTrail";
import {
	blendRotation,
	facePair,
	facePoint,
	NO_ROTATION,
	projectPoint,
	type Rotation,
	rotateBy,
	spherePoint,
} from "./globeProjection";
import { startIdleRotation } from "./idleRotation";
import styles from "./UniverseGlobe.module.css";

const STEP = Math.PI / 8;
const SKY_TURN_RATIO = 0.28;
const DRAG_RADIANS_PER_PIXEL = -Math.PI / 450;
const FLICK_WINDOW_MS = 140;
const RELEASE_PAUSE_MS = 100;
const MIN_FLICK_SPEED = 0.12;
const COAST_MS = 900;
// The same turn as a 24px drag: 9.6° at most, even after a fast flick.
const COAST_TRAVEL_PX = 24;
const KEYBOARD_ZOOM_STEP = 1.1;
const FLIGHT_MS = 680;
const TRAIL_FOCUS_MS = 800;
const RECENTER_MS = 600;
const VISIT_STATE = { fromUniverse: true };
const STREAKS = Array.from({ length: 24 }, (_, index) => ({
	angle: `${(index * 137.5) % 360}deg`,
	start: `${5 + ((index * 7) % 25)}cqw`,
	end: `${26 + ((index * 11) % 50)}cqw`,
	length: `${5 + ((index * 13) % 29)}px`,
	delay: (index * 29) % 170,
}));
const DIRECTIONS = [
	{ key: "ArrowLeft", name: "왼쪽으로", yaw: STEP, pitch: 0 },
	{ key: "ArrowUp", name: "위로", yaw: 0, pitch: STEP },
	{ key: "ArrowDown", name: "아래로", yaw: 0, pitch: -STEP },
	{ key: "ArrowRight", name: "오른쪽으로", yaw: -STEP, pitch: 0 },
];

type VisitTrigger = { profileId: string; starId?: string } | "telescope";

interface GlobeView {
	rotation: Rotation;
	skyRotation: Rotation;
	scale: number;
	trigger?: VisitTrigger;
}

/**
 * 우주 기록별 시점 복원: 브라우저 뒤로·앞으로 돌아오면 해당 기록의 회전을 우선 복원한다.
 * 기록이 없는 홈 이동은 마지막 우주 시점을 이어 본다(resumeView). 둘 다 없으면 기본 방향이다.
 * 함께 저장한 방문 버튼이 있으면 그곳에 초점을 돌리고, 선택할 수 없으면 우주 조작 버튼에 둔다.
 * 복원한 시점은 시작 회전을 하지 않는다. 기록은 페이지를 새로고침하면 초기화한다.
 */
// A completed flight belongs to this history entry, not to the resumed camera view.
type HistoryView = GlobeView & { completedFlight?: boolean };
const historyViews = new Map<string, HistoryView>();
const latestViews = new Map<string | null, GlobeView>();

function rememberView(viewerId: string | null, key: string, view: HistoryView) {
	historyViews.set(key, {
		...view,
		completedFlight:
			view.completedFlight ?? historyViews.get(key)?.completedFlight,
	});
	latestViews.set(viewerId, view);
}

function findStarLink(globe: HTMLDivElement | null, profileId: string) {
	return globe?.querySelector<HTMLAnchorElement>(
		`[data-profile-id="${CSS.escape(profileId)}"]`,
	);
}

interface Drag {
	pointerId: number;
	x: number;
	y: number;
	rotation: Rotation;
	skyRotation: Rotation;
	moved: boolean;
	samples: { x: number; y: number; time: number }[];
}

/** 실제 구면 좌표를 투영한다. 점 하나 = 프로필 하나, 뒤쪽 점은 앞에 올 때만 선택된다. */
/** 이번 방문(새로고침 전)에 한 번이라도 우주를 돌렸는지 */
let swipedOnce = false;

export function UniverseGlobe({
	entryKey,
	profiles,
	viewerId,
	linkedIds,
	resumeView,
	showRotationHint,
	showPostPreviews,
	autoRotate,
	focusProfileId,
	revealTrails,
	writeAction,
}: GlobeSky & {
	entryKey: string;
	resumeView: boolean;
	showRotationHint: boolean;
	showPostPreviews: boolean;
	autoRotate: boolean;
	/** 튜토리얼 v2가 가리키는 우주선. 뒤쪽에 있으면 한 번 앞으로 돌려 둔다 */
	focusProfileId?: string;
	revealTrails?: readonly GlobeSky["profiles"][number][];
	writeAction: (visiting: boolean) => ReactNode;
}) {
	const helpId = useId();
	const navigate = useNavigate();
	const globeRef = useRef<HTMLDivElement>(null);
	const zoomRef = useRef<Animation | null>(null);
	const handleRef = useRef<HTMLButtonElement>(null);
	const telescopeRef = useRef<HTMLButtonElement>(null);
	const dragRef = useRef<Drag | null>(null);
	const coastFrame = useRef(0);
	const stopCoast = useCallback(() => {
		window.cancelAnimationFrame(coastFrame.current);
		coastFrame.current = 0;
	}, []);
	const suppressClick = useRef(false);
	const [origin] = useState(
		() =>
			historyViews.get(entryKey) ??
			(resumeView ? latestViews.get(viewerId) : undefined),
	);
	const zoom = usePinchZoom(0.7, 1.32, origin?.scale);
	const scale = zoom.scale;
	const ownSlot = profiles.findIndex((p) => p.id === viewerId);
	const [rotation, setRotation] = useState<Rotation>(() => {
		if (origin) return origin.rotation;
		return ownSlot < 0
			? NO_ROTATION
			: facePoint(spherePoint(ownSlot, profiles.length));
	});
	const [skyRotation, setSkyRotation] = useState(
		() => origin?.skyRotation ?? NO_ROTATION,
	);
	const rotationRef = useRef(rotation);
	rotationRef.current = rotation;
	const [readyReveal, setReadyReveal] = useState<typeof revealTrails>();
	const visibleReveal = readyReveal === revealTrails ? revealTrails : undefined;
	const reframing = useRef<{ cancel: () => void; finish: () => void } | null>(
		null,
	);
	const reducedMotion = useReducedMotion();
	const [dragging, setDragging] = useState(false);
	const [flight, setFlight] = useState<{
		x: number;
		y: number;
		profileId: string;
	} | null>(null);
	const [announcement, setAnnouncement] = useState("");
	function frameRotation(to: Rotation, duration: number, onFinish: () => void) {
		stopCoast();
		reframing.current?.cancel();
		const from = rotationRef.current;
		let frame = 0;
		function cancel() {
			window.cancelAnimationFrame(frame);
			if (reframing.current?.cancel === cancel) reframing.current = null;
		}
		function finish() {
			cancel();
			setRotation(to);
			onFinish();
		}
		if (reducedMotion) {
			finish();
			return;
		}
		const start = performance.now();
		function tick(now: number) {
			const progress = Math.max(0, (now - start) / duration);
			if (progress >= 1) {
				finish();
				return;
			}
			const eased = (1 - Math.cos(Math.PI * progress)) / 2;
			setRotation(blendRotation(from, to, eased));
			frame = window.requestAnimationFrame(tick);
		}
		reframing.current = { cancel, finish };
		frame = window.requestAnimationFrame(tick);
		return cancel;
	}

	const frameTrails = useEffectEvent(
		(trails: NonNullable<typeof revealTrails>) => {
			const primary = trails.at(-1)?.id;
			const neighbor = profiles.findIndex((profile) => profile.id === primary);
			if (ownSlot < 0 || neighbor < 0) return;
			const to = facePair(
				spherePoint(ownSlot, profiles.length),
				spherePoint(neighbor, profiles.length),
				rotationRef.current,
			);
			return frameRotation(to, TRAIL_FOCUS_MS, () => setReadyReveal(trails));
		},
	);
	useLayoutEffect(() => {
		if (revealTrails) return frameTrails(revealTrails);
	}, [revealTrails]);
	useLayoutEffect(() => {
		if (reducedMotion) {
			stopCoast();
			reframing.current?.finish();
		}
	}, [reducedMotion, stopCoast]);

	useEffect(() => {
		const listeners = new AbortController();
		const options = { capture: true, passive: true, signal: listeners.signal };
		for (const event of [
			"pointerdown",
			"keydown",
			"wheel",
			"focusin",
			"visibilitychange",
		]) {
			document.addEventListener(event, stopCoast, options);
		}
		window.addEventListener("blur", stopCoast, options);
		return () => {
			listeners.abort();
			stopCoast();
		};
	}, [stopCoast]);
	// 손가락 안내(튜토리얼 격): 한 번 돌려 보면 다시 나오지 않는다 (샌드박스는 새로고침하면 처음부터)
	const [showSwipeHint, setShowSwipeHint] = useState(!swipedOnce);
	function hideSwipeHint() {
		swipedOnce = true;
		setShowSwipeHint(false);
	}

	function adjustCamera(factor: number) {
		if (zoomRef.current || dragRef.current || zoom.isPinching()) return false;
		stopCoast();
		reframing.current?.cancel();
		hideSwipeHint();
		zoom.zoomBy(factor);
		return true;
	}

	const zoomFromTrackpad = useEffectEvent(adjustCamera);
	useEffect(() => {
		const globe = globeRef.current;
		if (!globe) return;
		const listeners = new AbortController();
		const options = { passive: false, signal: listeners.signal };
		const desktopPointer = window.matchMedia(
			"(hover: hover) and (pointer: fine)",
		);
		let gestureScale: number | undefined;
		// Chromium/Firefox expose trackpad pinch as a Ctrl-modified wheel event.
		// Ordinary scrolling, and browser zoom outside this surface, still work.
		globe.addEventListener(
			"wheel",
			(event) => {
				if (!event.ctrlKey || !event.cancelable || gestureScale !== undefined)
					return;
				const deltaMode = event.deltaMode;
				const unit =
					deltaMode === WheelEvent.DOM_DELTA_LINE
						? 16
						: deltaMode === WheelEvent.DOM_DELTA_PAGE
							? globe.clientHeight
							: 1;
				if (zoomFromTrackpad(Math.exp(-event.deltaY * unit * 0.004)))
					event.preventDefault();
			},
			options,
		);
		// Desktop Safari emits GestureEvents instead. On touchscreens the pointer
		// pinch handler owns the gesture, so we must not apply both streams.
		globe.addEventListener(
			"gesturestart",
			(event) => {
				if (
					!desktopPointer.matches ||
					!event.cancelable ||
					!zoomFromTrackpad(1)
				)
					return;
				gestureScale = 1;
				event.preventDefault();
			},
			options,
		);
		globe.addEventListener(
			"gesturechange",
			(event) => {
				if (gestureScale === undefined) return;
				const next = "scale" in event ? event.scale : null;
				if (typeof next !== "number" || !Number.isFinite(next) || next <= 0)
					return;
				zoomFromTrackpad(next / gestureScale);
				gestureScale = next;
				event.preventDefault();
			},
			options,
		);
		globe.addEventListener(
			"gestureend",
			() => {
				gestureScale = undefined;
			},
			options,
		);
		return () => listeners.abort();
	}, []);

	useEffect(() => {
		const globe = globeRef.current;
		if (!globe || !autoRotate || reducedMotion || flight) return;
		return startIdleRotation(globe, (yaw) => {
			setRotation((current) => rotateBy(current, yaw, 0));
		});
	}, [autoRotate, flight, reducedMotion]);

	useEffect(
		() => () => {
			zoomRef.current?.cancel();
			reframing.current?.cancel();
		},
		[],
	);

	useLayoutEffect(() => {
		// End the current flight without playing the remaining zoom.
		if (reducedMotion && flight) zoomRef.current?.finish();
	}, [flight, reducedMotion]);

	// 회전 값은 일부러 의존성에 넣지 않는다: 가리키기 시작할 때 한 번만 돌리고, 그 뒤는 사용자가 돌린다.
	useEffect(() => {
		if (!focusProfileId) return;
		const slot = profiles.findIndex((p) => p.id === focusProfileId);
		if (slot < 0) return;
		const point = spherePoint(slot, profiles.length);
		if (projectPoint(point, rotationRef.current).depth < -0.3) return;
		setRotation(facePoint(point));
	}, [focusProfileId, profiles]);

	useLayoutEffect(() => {
		const trigger = origin?.trigger;
		if (!trigger) return;
		const preview =
			trigger !== "telescope" && trigger.starId
				? globeRef.current?.querySelector<HTMLAnchorElement>(
						`[data-preview-id="${CSS.escape(trigger.starId)}"]:not([inert])`,
					)
				: null;
		const target =
			trigger === "telescope"
				? telescopeRef.current
				: (preview ?? findStarLink(globeRef.current, trigger.profileId));
		const control = target?.tabIndex === 0 ? target : handleRef.current;
		control?.focus({ preventScroll: true });
	}, [origin]);

	useLayoutEffect(() => {
		const trigger = rotation === origin?.rotation ? origin.trigger : undefined;
		rememberView(viewerId, entryKey, { rotation, skyRotation, scale, trigger });
	}, [entryKey, origin, rotation, skyRotation, scale, viewerId]);

	function handleVisitClick(
		event: MouseEvent<HTMLAnchorElement>,
		profile: GlobeSky["profiles"][number],
		front: boolean,
		starId?: string,
	) {
		if (
			!front ||
			(event.detail > 0 && (suppressClick.current || zoom.suppressClick()))
		) {
			event.preventDefault();
			return;
		}
		if (
			event.defaultPrevented ||
			event.button !== 0 ||
			event.altKey ||
			event.ctrlKey ||
			event.metaKey ||
			event.shiftKey
		)
			return;

		if (zoomRef.current) {
			event.preventDefault();
			return;
		}

		reframing.current?.cancel();
		const trigger = { profileId: profile.id, starId };
		if (
			!starId &&
			!historyViews.get(entryKey)?.completedFlight &&
			startVisitFlight(profile, event.currentTarget, trigger)
		) {
			event.preventDefault();
		} else {
			rememberView(viewerId, entryKey, {
				rotation,
				skyRotation,
				scale,
				trigger,
			});
		}
	}

	function openExplore() {
		if (zoomRef.current) return;
		// 돌아오면 같은 방향과 「탐색하기」 버튼 초점을 되살린다.
		rememberView(viewerId, entryKey, {
			rotation,
			skyRotation,
			scale,
			trigger: "telescope",
		});
		navigate("/explore");
	}

	function finishVisitFlight(
		profile: GlobeSky["profiles"][number],
		trigger: VisitTrigger,
		preparedVisitId: number | undefined,
	) {
		rememberView(viewerId, entryKey, {
			rotation,
			skyRotation,
			scale,
			trigger,
			completedFlight: true,
		});
		navigate(profile.id === viewerId ? "/me" : `/ship/${profile.id}`, {
			state: { ...VISIT_STATE, arrivedByFlight: true, preparedVisitId },
		});
	}

	function startVisitFlight(
		profile: GlobeSky["profiles"][number],
		target: Element,
		trigger: VisitTrigger,
	) {
		const globe = globeRef.current;
		if (!globe?.animate || reducedMotion) {
			return false;
		}

		// 링크의 44px 영역 중심은 별의 중심이다. 이름을 눌러도 별에 초점을 맞춘다.
		const bounds = globe.getBoundingClientRect();
		const link = target.getBoundingClientRect();
		const x = link.left + link.width / 2 - bounds.left;
		const y = link.top + link.height / 2 - bounds.top;
		const transformOrigin = `${x}px ${y}px`;
		const origin = { x: x - bounds.width / 2, y: y - bounds.height / 2 };
		const center = `translate(${-origin.x}px, ${-origin.y}px)`;
		// 선택한 별을 중심으로 시선을 옮기면서 한 번에 가속한다.
		const zoom = globe.animate(
			[
				{
					transformOrigin,
					transform: "translate(0px, 0px) scale(1)",
					opacity: 1,
					easing: "cubic-bezier(0.3, 0, 0.32, 1)",
				},
				{
					offset: 0.56,
					transformOrigin,
					transform: `${center} scale(1.65)`,
					opacity: 0.84,
					easing: "cubic-bezier(0.4, 0, 0.7, 1)",
				},
				{
					transformOrigin,
					transform: `${center} scale(4.1)`,
					opacity: 0,
				},
			],
			{ duration: FLIGHT_MS, fill: "forwards" },
		);
		zoomRef.current = zoom;
		setFlight({ ...origin, profileId: profile.id });
		setAnnouncement(`${profile.nickname}의 우주선으로 이동 중이에요.`);
		const prepared =
			profile.id === viewerId ? undefined : prepareShipVisit(profile.id);
		void zoom.finished.then(
			() => finishVisitFlight(profile, trigger, prepared?.id),
			() => {
				prepared?.discard();
				if (zoomRef.current !== zoom || !globe.isConnected) return;
				zoomRef.current = null;
				setFlight(null);
				setAnnouncement("");
			},
		);
		return true;
	}

	function recenter() {
		if (ownSlot < 0 || zoomRef.current || dragRef.current || zoom.isPinching())
			return;
		const point = spherePoint(ownSlot, profiles.length);
		const current = rotationRef.current;
		if (projectPoint(point, current).depth < -1 + 1e-8) {
			reframing.current?.cancel();
			setAnnouncement("내 별이 이미 가운데에 있어요.");
			return;
		}
		setAnnouncement("");
		frameRotation(facePoint(point, current), RECENTER_MS, () => {
			setAnnouncement("내 별을 가운데로 옮겼어요.");
		});
	}

	function rotateWithKey(direction: (typeof DIRECTIONS)[number]) {
		if (zoomRef.current) return;
		reframing.current?.cancel();
		turnManually(direction.yaw, direction.pitch);
		setAnnouncement(`우주를 ${direction.name} 돌렸어요.`);
		reportTourAction("globe-drag");
	}

	function startGlobeGesture(event: PointerEvent<HTMLDivElement>) {
		if (zoomRef.current) return;
		if (zoom.start(event)) {
			dragRef.current = null;
			reframing.current?.cancel();
			hideSwipeHint();
			setDragging(true);
			setAnnouncement("");
			return;
		}
		startDrag(event);
	}

	function startDrag(event: PointerEvent<HTMLDivElement>) {
		if (
			zoomRef.current ||
			!event.isPrimary ||
			event.button !== 0 ||
			zoom.isPinching() ||
			dragRef.current
		)
			return;
		reframing.current?.cancel();
		suppressClick.current = false;
		setAnnouncement("");
		dragRef.current = {
			pointerId: event.pointerId,
			x: event.clientX,
			y: event.clientY,
			rotation,
			skyRotation,
			moved: false,
			samples: [{ x: event.clientX, y: event.clientY, time: event.timeStamp }],
		};
		// 원래 누른 링크/버튼이 capture해야 짧은 탭의 native click이 유지된다.
		const target =
			(event.target as Element).closest<HTMLElement>("a, button") ??
			event.currentTarget;
		target.setPointerCapture(event.pointerId);
	}

	function moveDrag(event: PointerEvent<HTMLDivElement>) {
		zoom.move(event);
		const drag = dragRef.current;
		if (!drag || drag.pointerId !== event.pointerId) return;
		const { clientX: x, clientY: y, timeStamp: time } = event;
		drag.samples = drag.samples.filter(
			(sample) => time - sample.time <= FLICK_WINDOW_MS,
		);
		drag.samples.push({ x, y, time });
		const dx = x - drag.x;
		const dy = y - drag.y;
		if (!drag.moved && Math.hypot(dx, dy) < 6) return;
		if (!drag.moved) {
			drag.moved = true;
			suppressClick.current = true;
			setDragging(true);
			hideSwipeHint();
			reportTourAction("globe-drag");
			// 뒤쪽으로 이동하는 링크에 초점이 남지 않게 한다.
			handleRef.current?.focus({ preventScroll: true });
		}
		turnManually(
			dx * DRAG_RADIANS_PER_PIXEL,
			dy * DRAG_RADIANS_PER_PIXEL,
			drag,
		);
	}

	function turnManually(
		yaw: number,
		pitch: number,
		from?: Pick<GlobeView, "rotation" | "skyRotation">,
	) {
		setRotation((current) => rotateBy(from?.rotation ?? current, yaw, pitch));
		if (!reducedMotion) {
			setSkyRotation((current) =>
				rotateBy(
					from?.skyRotation ?? current,
					yaw * SKY_TURN_RATIO,
					pitch * SKY_TURN_RATIO,
				),
			);
		}
	}

	function coastAfterDrag(drag: Drag, releasedAt: number) {
		if (reducedMotion) return;
		const last = drag.samples.at(-1);
		const first = drag.samples.find(
			(sample) => releasedAt - sample.time <= FLICK_WINDOW_MS,
		);
		if (
			!first ||
			!last ||
			last.time <= first.time ||
			releasedAt - last.time >= RELEASE_PAUSE_MS
		)
			return;
		const dx = last.x - first.x;
		const dy = last.y - first.y;
		const distance = Math.hypot(dx, dy);
		if (distance < MIN_FLICK_SPEED * Math.max(8, releasedAt - first.time))
			return;
		const coastX = (dx / distance) * COAST_TRAVEL_PX;
		const coastY = (dy / distance) * COAST_TRAVEL_PX;
		const releaseX = last.x - drag.x;
		const releaseY = last.y - drag.y;
		const start = performance.now();
		function tick(now: number) {
			const t = Math.min(1, (now - start) / COAST_MS);
			// Integrated smoothstep: drift from 0 to 1, slowing to a stop.
			const drift = 2 * t - 2 * t ** 3 + t ** 4;
			turnManually(
				(releaseX + coastX * drift) * DRAG_RADIANS_PER_PIXEL,
				(releaseY + coastY * drift) * DRAG_RADIANS_PER_PIXEL,
				drag,
			);
			coastFrame.current = t < 1 ? window.requestAnimationFrame(tick) : 0;
		}
		coastFrame.current = window.requestAnimationFrame(tick);
	}

	function endGesture(event: PointerEvent<HTMLDivElement>) {
		zoom.end(event);
		const drag = dragRef.current;
		if (drag && drag.pointerId === event.pointerId) {
			if (event.type !== "pointerup") suppressClick.current = true;
			else if (drag.moved) {
				setAnnouncement("우주를 돌렸어요.");
				coastAfterDrag(drag, event.timeStamp);
			}
			dragRef.current = null;
		}
		if (!dragRef.current && !zoom.isPinching()) setDragging(false);
	}

	const slots = useMemo(
		() =>
			Array.from({ length: profiles.length }, (_, index) =>
				spherePoint(index, profiles.length),
			),
		[profiles.length],
	);
	const linked = new Set(linkedIds);
	const stars = profiles.map((profile, index) => ({
		profile,
		slot: slots[index],
		point: projectPoint(slots[index], rotation, scale),
	}));
	const mine = stars[ownSlot];
	const neighbors = stars.filter(({ profile }) => linked.has(profile.id));

	return (
		<div
			className={`${styles.view} ${dragging ? styles.dragging : ""}`}
			onClickCapture={(event) => {
				// Keyboard or assistive activation may dispatch a click without a pointer.
				if (event.detail === 0) stopCoast();
			}}
			onPointerMove={moveDrag}
			onPointerUp={endGesture}
			onPointerCancel={endGesture}
			onLostPointerCapture={endGesture}
		>
			<div
				className={styles.dragSurface}
				aria-hidden="true"
				onPointerDown={(event) => {
					if (event.pointerType === "mouse") startDrag(event);
				}}
			/>
			<p id={helpId} className="sr-only">
				방향키로 우주를 돌리고, 더하기와 빼기 키로 거리를 바꿀 수 있어요.
			</p>
			<div
				className={`${styles.stage}${flight ? ` ${styles.flightStage}` : ""}`}
			>
				<DistantStarfield
					rotation={reducedMotion ? NO_ROTATION : skyRotation}
				/>
				<div
					ref={globeRef}
					className={styles.globe}
					style={{ "--globe-zoom": scale } as CSSProperties}
					onKeyDownCapture={(event) => {
						if (event.key === "Tab") reframing.current?.cancel();
					}}
					onPointerDown={startGlobeGesture}
				>
					{/* 처음 한 번: 구 위에서 손가락이 좌우로 밀어 보인다. 한 번 돌리면 다시 나오지 않는다 */}
					{showRotationHint && showSwipeHint && !flight && !reducedMotion && (
						<span className={styles.swipeHint} aria-hidden="true">
							<span className={styles.swipeFinger}>
								<svg viewBox="0 0 24 24" aria-hidden="true">
									{/* 검지를 편 손: 손 전체를 닫힌 한 모양으로, 손가락 사이는 선으로 */}
									<path d="M8 2.5a1.8 1.8 0 0 1 1.8 1.8v5.2a1.6 1.6 0 0 1 3.2 0v1a1.6 1.6 0 0 1 3.2 0v1a1.6 1.6 0 0 1 3.2 0V15a7 7 0 0 1-7 7h-1.4a5.5 5.5 0 0 1-4.2-2L3.4 16a1.6 1.6 0 0 1 2.4-2.1l.4.5V4.3A1.8 1.8 0 0 1 8 2.5Z" />
									<path d="M9.8 9.5V13M13 10.5V13.5M16.2 11.5V14" fill="none" />
								</svg>
							</span>
						</span>
					)}
					<button
						ref={handleRef}
						type="button"
						className={styles.handle}
						aria-label="우주 돌리기"
						data-tour="globe-rotate"
						aria-describedby={helpId}
						onKeyDown={(event) => {
							if (event.altKey || event.ctrlKey || event.metaKey) return;
							if (event.key === "+" || event.key === "=" || event.key === "-") {
								event.preventDefault();
								adjustCamera(
									event.key === "-"
										? 1 / KEYBOARD_ZOOM_STEP
										: KEYBOARD_ZOOM_STEP,
								);
								return;
							}
							const direction = DIRECTIONS.find(({ key }) => key === event.key);
							if (!direction) return;
							event.preventDefault();
							rotateWithKey(direction);
						}}
					/>
					{mine && neighbors.length > 0 && (
						<svg
							className={styles.connections}
							viewBox="-200 -200 400 400"
							aria-hidden="true"
						>
							{neighbors.map(({ profile, slot, point }) => (
								<GlobeTrail
									key={profile.id}
									id={profile.id}
									from={mine.slot}
									to={slot}
									rotation={rotation}
									zoom={scale}
									visible={mine.point.depth < 0 || point.depth < 0}
									reveal={
										!reducedMotion &&
										visibleReveal?.some(({ id }) => id === profile.id)
									}
								/>
							))}
						</svg>
					)}
					<ul className={styles.stars} aria-label="우주선 목록">
						{stars.map(({ profile, point }) => {
							const self = profile.id === viewerId;
							const revealed =
								visibleReveal &&
								(self || visibleReveal.some(({ id }) => id === profile.id));
							const front = point.depth <= 0;
							const to = self ? "/me" : `/ship/${profile.id}`;
							const latest = profile.latestStar;
							// Depth is -1 at the center of the front hemisphere and 0 at its edge.
							const previewFade = 0.35 - Math.max(0, scale - 1) * 0.4;
							const previewOpacity = Math.min(
								1,
								(-0.25 - point.depth) / previewFade,
							);
							return (
								<li
									key={profile.id}
									className={`${styles.star} ${front ? styles.front : styles.back} ${flight?.profileId === profile.id ? styles.destination : ""}`}
									inert={!front}
									aria-hidden={!front}
									style={
										{
											"--star-layer": Math.round((1 - point.depth) * 100),
											"--star-x": `calc(${point.x} * var(--dp))`,
											"--star-y": `calc(${point.y} * var(--dp))`,
											"--star-scale": point.scale,
											"--star-light": front
												? 0.82 - 0.18 * point.depth
												: 0.64 - 0.34 * point.depth,
										} as CSSProperties
									}
								>
									<Link
										to={to}
										state={VISIT_STATE}
										className={styles.link}
										data-profile-id={profile.id}
										aria-label={
											self
												? "내 우주선 방문"
												: `${profile.nickname} 우주선 방문${linked.has(profile.id) ? ", 친구" : ""}`
										}
										title={profile.nickname}
										draggable={false}
										tabIndex={front ? 0 : -1}
										onClick={(event) => handleVisitClick(event, profile, front)}
									>
										<span
											className={`${styles.dot} ${revealed ? styles.revealStar : ""}`}
											aria-hidden="true"
										>
											{self && <span className={styles.ownDust} />}
										</span>
										<span className={styles.name}>
											{profile.nickname}
											{self ? " · 나" : ""}
										</span>
									</Link>
									{showPostPreviews &&
										!flight &&
										latest &&
										previewOpacity > 0 && (
											<Link
												className={styles.preview}
												data-preview-id={latest.id}
												inert={!reducedMotion && previewOpacity < 0.8}
												to={`${to}?star=${latest.id}`}
												state={{ ...VISIT_STATE, sheet: true }}
												style={
													{
														"--preview-opacity": previewOpacity,
													} as CSSProperties
												}
												draggable={false}
												onClick={(event) =>
													handleVisitClick(event, profile, front, latest.id)
												}
											>
												<span className="sr-only">
													{profile.nickname}의 최근 별:{" "}
												</span>
												<span className={styles.previewText} dir="auto">
													{latest.preview}
												</span>
											</Link>
										)}
								</li>
							);
						})}
					</ul>
				</div>
				{flight && (
					<div
						className={styles.flyby}
						aria-hidden="true"
						style={
							{
								"--flight-duration": `${FLIGHT_MS}ms`,
								"--origin-x": `${flight.x}px`,
								"--origin-y": `${flight.y}px`,
							} as CSSProperties
						}
					>
						{STREAKS.map(({ angle, start, end, length, delay }) => (
							<span
								key={angle}
								className={styles.streak}
								style={
									{
										"--angle": angle,
										"--start": start,
										"--end": end,
										"--length": length,
										"--delay": `${delay}ms`,
									} as CSSProperties
								}
							/>
						))}
					</div>
				)}
			</div>
			<div className={styles.controls}>
				<p className={styles.help}>
					끌어서 돌리고, 두 손가락으로 확대해요.
					<br />
					이름을 누르면 우주선으로 이동해요.
				</p>
				{mine && (
					<button
						type="button"
						className={styles.recenter}
						aria-disabled={flight !== null}
						onClick={recenter}
					>
						<svg viewBox="0 0 24 24" aria-hidden="true">
							<path d="M12 2.5 14.2 9.8 21.5 12 14.2 14.2 12 21.5 9.8 14.2 2.5 12 9.8 9.8Z" />
						</svg>
						내 별 찾기
					</button>
				)}
				<div className={styles.primaryActions}>
					{/* Figma 50:6604 「탐색하기」: 노란 원 + 쌍안경 → 랜덤/주변 탐색 */}
					<button
						type="button"
						ref={telescopeRef}
						className={styles.telescope}
						data-tour="explore"
						aria-disabled={flight !== null}
						onClick={openExplore}
					>
						<svg
							viewBox="0 0 24 24"
							fill="none"
							stroke="currentColor"
							strokeWidth="1.8"
							strokeLinecap="round"
							strokeLinejoin="round"
							aria-hidden="true"
						>
							<circle cx="5.5" cy="16" r="3.75" />
							<circle cx="18.5" cy="16" r="3.75" />
							<path d="M2 14.5 5.3 6a2 2 0 0 1 3.95.5V16m5.5 0V6.5A2 2 0 0 1 18.7 6l3.3 8.5M9.25 8h5.5" />
						</svg>
						탐색하기
					</button>
					{writeAction(flight !== null)}
				</div>
			</div>
			<p className="sr-only" role="status">
				{announcement}
			</p>
		</div>
	);
}
