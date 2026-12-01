// Who may moderate, and which stored files count as unused. No database imports, so these are easy to test.

// ADMIN_EMAILS is a comma-separated list. When it is empty, nobody is an admin.
export function isAdminEmail(email: string | null | undefined, list = process.env.ADMIN_EMAILS) {
  const wanted = String(email || '').trim().toLowerCase();
  if (!wanted) return false;
  return String(list || '').split(',').some((e) => e.trim().toLowerCase() === wanted);
}

// New files are left alone: an upload stores its files a moment before it saves the database row.
export const ORPHAN_MIN_AGE_MS = 60 * 60 * 1000;

export function findOrphans<F extends { url: string; uploadedAt: string | Date }>(
  files: F[], usedUrls: string[], now = Date.now(),
) {
  const used = new Set(usedUrls);
  return files.filter((f) => !used.has(f.url) && now - new Date(f.uploadedAt).getTime() > ORPHAN_MIN_AGE_MS);
}
