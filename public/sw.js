/* Kaka service worker: offline page + push notifications with task buttons. */
const CACHE = "kaka-v1";
const OFFLINE = "/offline.html";
const PRECACHE = [OFFLINE, "/icons/icon-192.png", "/icons/badge-96.png"];

self.addEventListener("install", (e) => {
  e.waitUntil(caches.open(CACHE).then((c) => c.addAll(PRECACHE)).then(() => self.skipWaiting()));
});

self.addEventListener("activate", (e) => {
  e.waitUntil(
    caches
      .keys()
      .then((keys) => Promise.all(keys.filter((k) => k !== CACHE).map((k) => caches.delete(k))))
      .then(() => self.clients.claim())
  );
});

// Pages always come from the network (data must be fresh); if offline, show the offline page.
self.addEventListener("fetch", (e) => {
  if (e.request.mode !== "navigate") return;
  e.respondWith(fetch(e.request).catch(() => caches.match(OFFLINE)));
});

self.addEventListener("push", (e) => {
  let data = {};
  try {
    data = e.data ? e.data.json() : {};
  } catch {
    data = { title: "Adriana", body: e.data ? e.data.text() : "" };
  }
  const opts = {
    body: data.body || "",
    icon: "/icons/icon-192.png",
    badge: "/icons/badge-96.png",
    tag: data.tag || undefined,
    renotify: !!data.tag,
    lang: "bn",
    vibrate: [120, 60, 120],
    data: { url: data.url || "/", taskId: data.taskId || null },
    actions: data.taskActions
      ? [
          { action: "done", title: "✓ শেষ" },
          { action: "snooze", title: "১ ঘণ্টা পরে" },
        ]
      : [],
  };
  e.waitUntil(self.registration.showNotification(data.title || "Adriana", opts));
});

async function openUrl(url) {
  const all = await self.clients.matchAll({ type: "window", includeUncontrolled: true });
  for (const c of all) {
    if ("focus" in c) {
      await c.focus();
      if ("navigate" in c) return c.navigate(url);
      return;
    }
  }
  return self.clients.openWindow(url);
}

self.addEventListener("notificationclick", (e) => {
  const n = e.notification;
  const { url, taskId } = n.data || {};
  n.close();
  if (taskId && (e.action === "done" || e.action === "snooze")) {
    e.waitUntil(
      fetch("/api/tasks/action", {
        method: "POST",
        credentials: "include",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ taskId, action: e.action }),
      })
        .then((r) => {
          if (!r.ok) return openUrl("/tasks");
          return self.registration.showNotification("Adriana", {
            body: e.action === "done" ? "দারুণ! কাজটা শেষ হিসেবে রাখলাম ✓" : "ঠিক আছে, এক ঘণ্টা পরে আবার মনে করাবো।",
            icon: "/icons/icon-192.png",
            badge: "/icons/badge-96.png",
            tag: "ack",
          });
        })
        .catch(() => openUrl("/tasks"))
    );
    return;
  }
  e.waitUntil(openUrl(url || "/"));
});
