self.addEventListener("push", (event) => {
  const fallback = { title: "Rate updated", body: "A tracked rate changed." };
  let payload = fallback;
  try {
    const parsed = event.data ? event.data.json() : null;
    if (parsed && typeof parsed.title === "string" && typeof parsed.body === "string") {
      payload = parsed;
    }
  } catch {
    payload = fallback;
  }

  event.waitUntil(
    self.registration.showNotification(payload.title, {
      body: payload.body,
      icon: "/icon.svg",
      data: { url: "/" },
    }),
  );
});

self.addEventListener("message", (event) => {
  const data = event.data;
  if (!data || data.type !== "show-alert") return;
  const title = typeof data.title === "string" ? data.title : "Rate updated";
  const body = typeof data.body === "string" ? data.body : "A tracked rate changed.";
  event.waitUntil(
    self.registration.showNotification(title, {
      body,
      icon: "/icon.svg",
      data: { url: "/" },
    }),
  );
});

self.addEventListener("notificationclick", (event) => {
  event.notification.close();
  const target = event.notification.data?.url || "/";
  event.waitUntil(
    self.clients.matchAll({ type: "window", includeUncontrolled: true }).then((windows) => {
      for (const windowClient of windows) {
        if (windowClient.url.endsWith(target) && "focus" in windowClient) {
          return windowClient.focus();
        }
      }
      return self.clients.openWindow(target);
    }),
  );
});
