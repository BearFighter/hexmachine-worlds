/**
 * Resolve a file in public/ against the deployment base path, so the app
 * works both at the dev root and under a GitHub Pages project subpath.
 */
export function asset(path: string): string {
  return `${import.meta.env.BASE_URL}${path}`
}

/** Hide an image that failed to load instead of showing a broken icon. */
export function hideBrokenImage(e: { currentTarget: HTMLImageElement }): void {
  e.currentTarget.style.display = 'none'
}
