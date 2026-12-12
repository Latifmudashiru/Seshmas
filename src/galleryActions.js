// TV gallery data actions. Every function takes the client first (real supabase client or the
// offline demo client) and NEVER throws: failures come back as `error: '<message>'`.
//
// quest_photos only exists once supabase/part14_quests.sql has been run. Until then the fetch
// fails; callers treat any error as "the gallery is not available yet".

const msg = (e) => (e ? e.message || String(e) : null)

// Only what the TV and the admin list need: never the whole row, never anything heavy.
const COLUMNS = 'id,assignment_id,player_id,partner_id,uploader_id,url,thumb_url,caption,width,height,hidden,created_at'

// True when the error says the table itself is not there (as opposed to a network blip).
function isMissingTable(error) {
  if (!error) return false
  if (error.code === '42P01' || error.code === 'PGRST205') return true
  return /does not exist|unknown table|schema cache|could not find the table/i.test(String(error.message || ''))
}

// Every quest photo, oldest first (hidden ones included: callers filter).
export async function fetchGalleryPhotos(client) {
  try {
    const { data, error } = await client.from('quest_photos').select(COLUMNS).order('created_at', { ascending: true })
    if (error) return { photos: [], error: msg(error), missing: isMissingTable(error) }
    return { photos: Array.isArray(data) ? data : [], error: null, missing: false }
  } catch (e) {
    return { photos: [], error: msg(e), missing: false }
  }
}

// Admin: take a photo off the big screen (or put it back). The photo itself is never deleted.
export async function setPhotoHidden(client, id, hidden) {
  try {
    if (!id) return { error: 'Missing photo id.' }
    const { error } = await client.from('quest_photos').update({ hidden: !!hidden }).eq('id', id)
    return { error: msg(error) }
  } catch (e) {
    return { error: msg(e) }
  }
}
