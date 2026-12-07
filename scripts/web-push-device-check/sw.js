// Fallback for browsers that dispatch a push event instead of displaying the JSON themselves.
self.addEventListener("push", (event) => {
	const message = event.data?.json();
	const notification = message?.notification;
	if (
		message?.web_push !== 8030 ||
		!notification ||
		notification.navigate !==
			new URL("/notifications", self.location.origin).href
	)
		return;
	event.waitUntil(
		self.registration.showNotification(notification.title, {
			body: notification.body,
			lang: notification.lang,
			icon: "/assets/app-icon-192.png",
		}),
	);
});

self.addEventListener("notificationclick", (event) => {
	event.notification.close();
	event.waitUntil(self.clients.openWindow("/notifications"));
});
