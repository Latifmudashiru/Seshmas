// The players columns every list screen needs. `photo` (the old base64 selfie, hundreds of KB per
// guest) is deliberately NOT here: selfies are URLs in avatar_url now, and Avatar falls back to
// `photo` only for a guest row that already carries it.
export const PLAYER_COLUMNS = 'id,name,snapchat,instagram,tiktok,team_id,created_at,avatar_url,is_admin,no_drink'

// If the database ever lacks one of those columns (error 42703), the list must not go blank:
// fall back to select('*') once and stay on it for the rest of the session.
let useAllColumns = false

export async function fetchPlayers(client) {
  if (!useAllColumns) {
    const res = await client.from('players').select(PLAYER_COLUMNS)
    if (!res.error || res.error.code !== '42703') return res
    useAllColumns = true
  }
  return client.from('players').select('*')
}
