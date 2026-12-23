const key = "pair-" + files.join("|");
self.oninstall = (e) =>
  e.waitUntil(caches.open(key).then((c) => c.addAll(files)));
self.onactivate = (e) =>
  e.waitUntil(
    caches
      .keys()
      .then((keys) =>
        Promise.all(
          keys
            .filter((k) => k.startsWith("pair-") && k !== key)
            .map((k) => caches.delete(k)),
        ),
      )
      .then(() => clients.claim()),
  );
self.onfetch = (e) => {
  const u = new URL(e.request.url);
  if (u.origin === location.origin && files.includes(u.pathname))
    e.respondWith(
      caches
        .open(key)
        .then((c) => c.match(u.pathname))
        .then((r) => r || fetch(e.request)),
    );
};
self.onpush = (e) => {
  const { kind, item, id } = e.data.json();
  e.waitUntil(
    self.registration.showNotification("Вдвоём · " + kind, {
      icon: "/192.png",
      tag: String(id),
      data: item,
    }),
  );
};
self.onnotificationclick = (e) => {
  e.notification.close();
  e.waitUntil(clients.openWindow("/?item=" + e.notification.data));
};
self.onmessage = (e) => {
  if (e.data === "activate") e.waitUntil(self.skipWaiting());
};
