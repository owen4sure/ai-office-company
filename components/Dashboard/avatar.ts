/** Illustrated avatars via DiceBear (open-source). Seeds are hand-picked per
 *  role so every employee has a stable, distinct, good-looking portrait. */
const SEEDS: Record<string, string> = {
  coo: 'Vivian-7', pm: 'Peipei-3', architect: 'Stone-12', coder: 'Ama-5',
  qa: 'Ayan-9', designer: 'Fafa-2', researcher: 'Atan-8', scribe: 'Note-4', devops: 'Abu-6',
}

export function avatarUrl(role: string, size = 96): string {
  const seed = SEEDS[role] ?? role
  const bg = 'b6e3f4,c0aede,ffd5dc,d1d4f9,ffdfbf'
  return `https://api.dicebear.com/9.x/notionists/svg?seed=${seed}&size=${size}&backgroundColor=${bg}&radius=50`
}
