import { useState } from 'react'

// Shared Google Drive folder for tonight's photos (Share -> "Anyone with the link" -> Editor, so
// guests can add photos as well as see them). VITE_PHOTOS_URL can override it per deployment.
const SESHMAS_DRIVE = 'https://drive.google.com/drive/folders/1ZKuX_YqoHrSbhR93ONJNppTowynJSkaX'
export const PHOTOS_URL = import.meta.env.VITE_PHOTOS_URL || SESHMAS_DRIVE

function CameraIcon() {
  return (
    <svg viewBox="0 0 24 24" width="17" height="17" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d="M4 8h3l2-3h6l2 3h3a1 1 0 0 1 1 1v10a1 1 0 0 1-1 1H4a1 1 0 0 1-1-1V9a1 1 0 0 1 1-1z" />
      <circle cx="12" cy="14" r="3.5" />
    </svg>
  )
}

// "Tonight's photos" on the My QR tab: one slim row to the shared Drive, quality tips tucked away.
export default function PhotoDrive() {
  const [tips, setTips] = useState(false)

  return (
    <section className="photo-drive luxury-card">
      <div className="photo-drive-row">
        <span className="photo-drive-icon">
          <CameraIcon />
        </span>
        <div className="photo-drive-text">
          <span className="photo-drive-kicker">SESHMAS DRIVE</span>
          <strong className="photo-drive-title">Tonight&apos;s Photos</strong>
          <button type="button" className="photo-drive-tips-toggle" onClick={() => setTips((v) => !v)} aria-expanded={tips}>
            Keep full quality {tips ? '–' : '+'}
          </button>
        </div>
        {PHOTOS_URL ? (
          <a
            className="photo-drive-open"
            href={PHOTOS_URL}
            target="_blank"
            rel="noopener noreferrer"
            aria-label="Open the photo Drive to view and upload"
          >
            <svg viewBox="0 0 24 24" width="13" height="13" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
              <path d="M12 16V5" />
              <path d="M7 10l5-5 5 5" />
              <path d="M5 19h14" />
            </svg>
            Upload
          </a>
        ) : (
          <span className="photo-drive-soon">Soon</span>
        )}
      </div>

      {tips && (
        <ul className="photo-drive-tips">
          <li>Upload straight to the Drive, not via WhatsApp or Instagram.</li>
          <li>
            Tap <strong>+</strong> then <strong>Upload</strong> to keep the original file.
          </li>
          <li>Download photos instead of screenshotting them.</li>
        </ul>
      )}
    </section>
  )
}
