/**
 * Invite link of the WhatsApp offers group or channel, set in WHATSAPP_GROUP_URL.
 * Read on every request, so a new link only needs a service restart. Anything that
 * is neither a WhatsApp invite nor a Grupromo link (which redirects to the current
 * group's invite) is ignored and the page says the group is not open yet.
 */
export function groupInvite(value = process.env.WHATSAPP_GROUP_URL) {
  const link = value?.trim() || '';
  return /^https:\/\/(chat\.whatsapp\.com|(www\.)?whatsapp\.com\/channel|app\.grupromo\.com\.br\/g)\/[\w-]+(\?[\w=&%-]*)?$/.test(link) ? link : '';
}
