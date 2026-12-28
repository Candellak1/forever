// Use the gift's fixed UTC offset on both the preview and the server.
// A leap day anniversary falls on the last day of February.
export function oneYearLater(now, offset = 0) {
  const local = new Date(now - offset * 60000)
  const month = local.getUTCMonth()
  local.setUTCFullYear(local.getUTCFullYear() + 1)
  if (local.getUTCMonth() !== month) local.setUTCDate(0)
  return local.getTime() + offset * 60000
}
