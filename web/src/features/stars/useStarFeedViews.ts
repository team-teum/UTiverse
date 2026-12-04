import { type RefObject, useEffect, useEffectEvent, useRef } from "react";
import { repo } from "../../api/repository";
import type { StarFeedItem } from "../../api/types";
import { recordStarViewWithRetry } from "./recordStarViewWithRetry";

const READING_LINE = 28;
const OPENING_HEIGHT = 48;
const MIN_VISIBLE_OPENING = 24;
const VIEW_DELAY = 1000;
const SESSION_KEY = "utiverse:star-view-session";
const VISIT_KEY = "utiverse:star-viewed:";
let tabSessionId: string | undefined;

function getViewSession() {
	if (tabSessionId) return tabSessionId;
	const id = crypto.randomUUID();
	try {
		tabSessionId = sessionStorage.getItem(SESSION_KEY) || id;
		sessionStorage.setItem(SESSION_KEY, tabSessionId);
	} catch {
		tabSessionId ??= id;
	}
	return tabSessionId;
}

function readSubmittedViews(visitId: string): Set<string> {
	try {
		const saved: unknown = JSON.parse(
			sessionStorage.getItem(VISIT_KEY + visitId) ?? "[]",
		);
		if (Array.isArray(saved))
			return new Set(
				saved.filter((id): id is string => typeof id === "string"),
			);
	} catch {
		// Counting still works without storage for the current open reader.
	}
	return new Set();
}

export function useStarFeedViews(
	scrollRef: RefObject<HTMLDivElement | null>,
	visitId: string | undefined,
	anchorId: string,
	stars: StarFeedItem[] | undefined,
	blocked: boolean,
	onCount: (starId: string, total: number) => void,
) {
	const visit = useRef<{
		id: string;
		sent: Set<string>;
		anchor?: { id: string; top: number; moved: boolean };
	} | null>(null);
	const updateCount = useEffectEvent(onCount);

	useEffect(() => {
		if (!visitId) return;
		const currentVisit =
			visit.current?.id === visitId
				? visit.current
				: { id: visitId, sent: readSubmittedViews(visitId), anchor: undefined };
		visit.current = currentVisit;
		const scroll = scrollRef.current;
		if (!scroll || !stars?.length || blocked) return;
		const posts = scroll.querySelectorAll<HTMLElement>("[data-feed-star-id]");
		const anchor = scroll.querySelector<HTMLElement>(
			`[data-feed-star-id="${CSS.escape(anchorId)}"]`,
		);
		if (!anchor) return;
		const anchorPosition =
			currentVisit.anchor?.id === anchorId
				? currentVisit.anchor
				: {
						id: anchorId,
						top:
							anchor.getBoundingClientRect().top -
							scroll.getBoundingClientRect().top,
						moved: false,
					};
		currentVisit.anchor = anchorPosition;
		let observer: IntersectionObserver | undefined;
		let timer: number | undefined;
		let candidate: string | undefined;
		let active = true;

		function readingPost() {
			if (
				!scroll ||
				!anchor ||
				document.hidden ||
				scroll.clientHeight <= READING_LINE
			)
				return;
			const rect = scroll.getBoundingClientRect();
			let y = rect.top + READING_LINE;
			if (!anchorPosition.moved) {
				// Near the end of a feed, a tall reader cannot scroll the selected
				// post all the way to the top. Count its visible opening instead.
				const opening = anchor.getBoundingClientRect();
				const top = Math.max(rect.top, opening.top);
				const bottom = Math.min(
					rect.top + scroll.clientHeight,
					opening.bottom,
					opening.top + OPENING_HEIGHT,
				);
				if (bottom - top < MIN_VISIBLE_OPENING) return;
				y = (top + bottom) / 2;
			}
			const hit = document.elementFromPoint(
				rect.left + scroll.clientWidth / 2,
				y,
			);
			const post = hit?.closest<HTMLElement>("[data-feed-star-id]");
			if (
				post &&
				scroll.contains(post) &&
				(anchorPosition.moved || post === anchor)
			)
				return post.dataset.feedStarId;
		}

		function observeCandidate() {
			const next = readingPost();
			if (next === candidate) return;
			window.clearTimeout(timer);
			candidate = next;
			if (!next || currentVisit.sent.has(next)) return;
			timer = window.setTimeout(() => {
				if (readingPost() !== next) {
					observeCandidate();
					return;
				}
				currentVisit.sent.add(next);
				// A lost response may be a committed view. Remember the attempt on
				// this history entry even after the database retry record expires.
				try {
					sessionStorage.setItem(
						VISIT_KEY + visitId,
						JSON.stringify([...currentVisit.sent]),
					);
				} catch {
					// In-memory deduplication still covers scrolling in this reader.
				}
				const sessionId = getViewSession();
				void recordStarViewWithRetry(
					() => repo.recordStarView(next, currentVisit.id, sessionId),
					() => active && readingPost() === next,
				).then(
					(total) => {
						if (total !== null) updateCount(next, total);
					},
					() => {
						// Best effort. Resubmitting on a later restore could double count.
					},
				);
			}, VIEW_DELAY);
		}

		const resize = new ResizeObserver(() => {
			if (scroll.clientHeight <= READING_LINE) {
				observer?.disconnect();
				observeCandidate();
				return;
			}
			observer?.disconnect();
			// Observe a one-pixel strip, not the entire viewport: only one post
			// at a time occupies the reader's top reading position.
			observer = new IntersectionObserver(observeCandidate, {
				root: scroll,
				rootMargin: `-${READING_LINE}px 0px -${scroll.clientHeight - READING_LINE - 1}px 0px`,
			});
			for (const post of posts) observer.observe(post);
		});
		function handleScroll() {
			if (!scroll || !anchor || anchorPosition.moved) return;
			const top =
				anchor.getBoundingClientRect().top - scroll.getBoundingClientRect().top;
			// Loading newer pages preserves the anchor's on-screen position.
			if (Math.abs(top - anchorPosition.top) <= 1) return;
			anchorPosition.moved = true;
			observeCandidate();
		}

		resize.observe(scroll);
		scroll.addEventListener("scroll", handleScroll, { passive: true });
		document.addEventListener("visibilitychange", observeCandidate);
		return () => {
			active = false;
			window.clearTimeout(timer);
			observer?.disconnect();
			resize.disconnect();
			scroll.removeEventListener("scroll", handleScroll);
			document.removeEventListener("visibilitychange", observeCandidate);
		};
	}, [scrollRef, visitId, anchorId, stars, blocked]);
}
