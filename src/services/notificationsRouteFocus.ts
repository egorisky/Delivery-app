/** True while the Notifications tab/screen is focused — suppress duplicate foreground push UI. */
let notificationsRouteFocused = false;

export function setNotificationsRouteFocused(value: boolean): void {
  notificationsRouteFocused = value;
}

export function isNotificationsRouteFocused(): boolean {
  return notificationsRouteFocused;
}
