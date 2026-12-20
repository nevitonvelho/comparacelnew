/** Timestamp with the São Paulo offset, so the date in metadata is the same calendar day readers see. */
export function saoPauloTimestamp(value: string): string {
  const time = Date.parse(value);
  return Number.isFinite(time) ? `${new Date(time - 3 * 3600000).toISOString().slice(0, 19)}-03:00` : value;
}
