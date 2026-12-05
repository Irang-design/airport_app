self.addEventListener('message', (event) => {
  if (event.data === 'HELPER_CLIENT_ID' && event.source?.id) {
    event.source.postMessage({ type: 'HELPER_CLIENT_ID', clientId: event.source.id });
  }
});

self.addEventListener('notificationclick', (event) => {
  event.notification.close();
  event.waitUntil((async () => {
    const clients = await self.clients.matchAll({ type: 'window', includeUncontrolled: true });
    const page = clients.find((client) => client.id === event.notification.data?.clientId);
    if (page) await page.focus();
  })());
});
