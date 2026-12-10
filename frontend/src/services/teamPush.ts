export async function subscribeToTeamPush(applicationServerKey: Uint8Array<ArrayBuffer>) {
  await navigator.serviceWorker.register("/team-sw.js", { scope: "/" });
  const registration = await navigator.serviceWorker.ready;
  return await registration.pushManager.getSubscription() ??
    registration.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey });
}
