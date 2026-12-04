import { type RefObject, useEffect, useEffectEvent, useRef } from "react";
import { useLocation } from "react-router-dom";
import { repo } from "../../api/repository";
import type { StarFeedItem } from "../../api/types";

const READING_LINE = 28;
const OPENING_HEIGHT = 48;
const MIN_VISIBLE_OPENING = 24;
const VIEW_DELAY = 1000;
const SESSION_KEY = "utiverse:star-view-session";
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

export function useStarFeedViews(
	scrollRef: RefObject<HTMLDivElement | null>,
	anchorId: string,
	stars: StarFeedItem[] | undefined,
	blocked: boolean,
	onCount: (starId: string, total: number) => void,
) {
	const { key } = useLocation();
	const visit = useRef<{
		id: string;
		sent: Set<string>;
		anchor?: { id: string; top: number; moved: boolean };
	} | null>(null);
	const updateCount = useEffectEvent(onCount);

	useEffect(() => {
		if (!crypto.randomUUID) return;
		// The same reader can push a comments entry. Both entries share a visit,
		// while reopening the reader creates a fresh entry and a fresh visit.
		const state = window.history.state;
		if ((state?.key ?? "default") !== key) return;
		const storedId = state?.starFeedVisitId;
		const id =
			typeof storedId === "string"
				? storedId
				: (visit.current?.id ?? crypto.randomUUID());
		if (storedId !== id)
			window.history.replaceState({ ...state, starFeedVisitId: id }, "");
		const currentVisit =
			visit.current?.id === id
				? visit.current
				: { id, sent: new Set<string>(), anchor: undefined };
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
				void repo.recordStarView(next, currentVisit.id, getViewSession()).then(
					(total) => updateCount(next, total),
					() => currentVisit.sent.delete(next),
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
			window.clearTimeout(timer);
			observer?.disconnect();
			resize.disconnect();
			scroll.removeEventListener("scroll", handleScroll);
			document.removeEventListener("visibilitychange", observeCandidate);
		};
	}, [scrollRef, anchorId, stars, blocked, key]);
}
