// "Refresh app": fetch every file again and rebuild the offline copy.
// Only cached app files are removed. Records, settings, sign-in and stored documents are not touched.

const fresh = url => fetch(url, { cache: 'reload' }).then(response => {
  if (!response.ok) throw new Error(`${response.status} ${url}`);
  return response;
});

/** Every file the app is made of, including the icon addresses the page and manifest use. */
async function appFiles() {
  const worker = await (await fresh('./service-worker.js')).text();
  const shell = worker.slice(worker.indexOf('const SHELL'), worker.indexOf('];', worker.indexOf('const SHELL')));
  const manifest = await (await fresh('./manifest.webmanifest')).json();
  const linked = [...document.querySelectorAll('link[rel~="icon"], link[rel="apple-touch-icon"]')].map(link => link.getAttribute('href'));
  return [...new Set([...[...shell.matchAll(/'(\.\/[^']*)'/g)].map(m => m[1]), ...manifest.icons.map(i => i.src), ...linked])];
}

/** Reloads the page with the newest version. Throws, changing nothing, if the site cannot be reached. */
export async function forceRefresh() {
  // Download first: removing the offline copy without a replacement would break offline use.
  await Promise.all((await appFiles()).map(fresh));
  const registrations = await navigator.serviceWorker?.getRegistrations() || [];
  await Promise.all(registrations.map(r => r.unregister()));
  const names = await globalThis.caches?.keys() || [];
  await Promise.all(names.filter(n => n.startsWith('pb-workspace-')).map(n => caches.delete(n)));
  location.reload();
}
