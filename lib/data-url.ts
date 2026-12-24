/** Text inside an inline attachment, or "" when it cannot be decoded. */
export function decodeDataUrl(url: string): string {
  const match = /^data:([^,]*),([\s\S]*)$/.exec(url);
  if (!match) return "";
  try {
    return /;base64$/i.test(match[1]) ? Buffer.from(match[2], "base64").toString("utf8") : decodeURIComponent(match[2]);
  } catch {
    return "";
  }
}
