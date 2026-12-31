import { IMAGE_TYPES, MAX_IMAGE_BYTES } from './constants'

export const toPreview = (file) => ({ id: `${file.name}-${file.size}-${file.lastModified}-${Math.random().toString(36).slice(2, 7)}`, file, url: URL.createObjectURL(file) })
export const revokeAll = (items = []) => items.forEach((i) => URL.revokeObjectURL(i.url))

/** Returns { accepted: File[], errors: string[] } */
export const filterImages = (files, room) => {
  const accepted = []
  const errors = []
  for (const f of files) {
    if (!IMAGE_TYPES.includes(f.type)) errors.push(`${f.name}: only JPEG, PNG or WebP images are allowed.`)
    else if (f.size > MAX_IMAGE_BYTES) errors.push(`${f.name}: larger than 5 MB.`)
    else if (accepted.length >= room) errors.push('Image limit reached — extra files were skipped.')
    else accepted.push(f)
  }
  return { accepted, errors: [...new Set(errors)] }
}
