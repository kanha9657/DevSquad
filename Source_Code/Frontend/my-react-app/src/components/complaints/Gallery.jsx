export default function Gallery({ images = [], label = 'Evidence' }) {
  if (!images.length) return null
  return (
    <div className="gallery">
      {images.map((src, i) => (
        <a key={src} href={src} target="_blank" rel="noreferrer noopener" aria-label={`${label} ${i + 1}`}>
          <img src={src} alt={`${label} ${i + 1}`} loading="lazy" />
        </a>
      ))}
    </div>
  )
}
