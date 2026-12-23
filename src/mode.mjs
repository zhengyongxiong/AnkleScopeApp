// The public campaign never opens the device database or starts a sync queue.
// Direct invitations from earlier versions still open the paired workflow.
const url = new URL(location.href);
export const showcase = ['/orbit', '/orbit/', '/orbit/link'].includes(url.pathname) || (['/', '/index.html'].includes(url.pathname) &&
  url.searchParams.get('mode') !== 'device' &&
  !/^#pair=\d{8}$/.test(url.hash));
const room = new URLSearchParams(url.hash.slice(1)).get('studio');
export const studioRoom = showcase && /^[a-f0-9]{32}$/.test(room || '') ? room : null;
