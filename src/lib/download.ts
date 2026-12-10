/** Save a file from the browser (a temporary link with the download attribute). */
export function download(blob: Blob, fileName: string) {
  const url = URL.createObjectURL(blob)
  const a = Object.assign(document.createElement('a'), { href: url, download: fileName })
  document.body.appendChild(a)
  a.click()
  a.remove()
  setTimeout(() => URL.revokeObjectURL(url), 1000)
}

export const safeName = (s: string) => s.replace(/[^\w\-. ]+/g, '').trim().slice(0, 60) || 'structure'
