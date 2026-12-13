/**
 * YouTube's own thumbnail for a video id, used when a saved song has no
 * cover. It is letterboxed 4:3, so Artwork crops the bars (data-letterboxed).
 */
export function videoThumbnail(id: string | undefined): string | undefined {
  return id && /^[\w-]{11}$/.test(id) ? `https://i.ytimg.com/vi/${id}/hqdefault.jpg` : undefined;
}

/** Resize a YouTube thumbnail URL to the requested square size. */
export function artwork(url: string | undefined, size = 544): string {
  if (!url) return '';
  if (url.includes('ytimg.com') || url.includes('googleusercontent.com')) {
    return url.replace(/=w\d+-h\d+.*$/, `=w${size}-h${size}-l90-rj`);
  }
  return url;
}
