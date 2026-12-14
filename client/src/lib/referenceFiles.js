// Reads files picked from the computer (a whole folder, or single files) into reference material for AI content.
// Text files are read as text; photos are shrunk to a size the AI can take; PDFs are sent as they are.

export const MAX_FILES = 20;
const MAX_TEXT_CHARS = 60000;
const MAX_PDF_BYTES = 10 * 1024 * 1024;
const MAX_TOTAL_DATA = 24_000_000; // base64 characters, about 18 MB of images and PDFs together
const TEXT_EXT = /\.(txt|md|markdown|csv|tsv|json|html?|xml|srt|vtt)$/i;
const IMAGE_EXT = /\.(jpe?g|png|webp|gif|heic|bmp)$/i;
const OFFICE_EXT = /\.(docx?|pptx?|xlsx?|key|pages|numbers|odt|ods|odp|rtf)$/i;
const JUNK = /(^|\/)(\.|~\$|thumbs\.db$|desktop\.ini$)/i;

const readText = (file) => file.text();
const readBase64 = (blob) =>
  new Promise((resolve, reject) => {
    const r = new FileReader();
    r.onload = () => resolve(String(r.result).split(',')[1]);
    r.onerror = () => reject(r.error);
    r.readAsDataURL(blob);
  });

// photos: longest side 1568 px (what the AI looks at anyway), as JPEG
async function shrinkImage(file) {
  if (file.type === 'image/gif' && file.size < 3_500_000) return { mediaType: 'image/gif', data: await readBase64(file) };
  const bmp = await createImageBitmap(file);
  const scale = Math.min(1, 1568 / Math.max(bmp.width, bmp.height));
  const canvas = document.createElement('canvas');
  canvas.width = Math.round(bmp.width * scale);
  canvas.height = Math.round(bmp.height * scale);
  const ctx = canvas.getContext('2d');
  ctx.fillStyle = '#fff'; // transparent PNGs get a white background
  ctx.fillRect(0, 0, canvas.width, canvas.height);
  ctx.drawImage(bmp, 0, 0, canvas.width, canvas.height);
  bmp.close?.();
  const blob = await new Promise((res) => canvas.toBlob(res, 'image/jpeg', 0.85));
  return { mediaType: 'image/jpeg', data: await readBase64(blob) };
}

const sizeLabel = (n) => (n > 1024 * 1024 ? `${(n / 1024 / 1024).toFixed(1)} MB` : `${Math.max(1, Math.round(n / 1024))} KB`);

/**
 * Turns picked files into { files, skipped }. `already` is what is attached so far (to respect the limits).
 * Each file: { kind: 'text'|'image'|'pdf', name, text? | mediaType+data, size }
 */
export async function readReferenceFiles(fileList, already = []) {
  const files = [];
  const skipped = [];
  let count = already.length;
  let dataTotal = already.reduce((n, f) => n + (f.data?.length || 0), 0);
  const names = new Set(already.map((f) => f.name));
  const picked = [...fileList].sort((a, b) => (a.webkitRelativePath || a.name).localeCompare(b.webkitRelativePath || b.name));

  for (const file of picked) {
    const name = file.webkitRelativePath || file.name;
    if (JUNK.test(name) || names.has(name)) continue;
    if (count >= MAX_FILES) {
      skipped.push(`${name} (only ${MAX_FILES} files can be attached)`);
      continue;
    }
    try {
      let item = null;
      if (TEXT_EXT.test(name) || file.type.startsWith('text/')) {
        const text = (await readText(file)).trim();
        if (!text) {
          skipped.push(`${name} (empty)`);
          continue;
        }
        item = { kind: 'text', name, text: text.length > MAX_TEXT_CHARS ? `${text.slice(0, MAX_TEXT_CHARS)}\n[…cut, the file is longer]` : text };
      } else if (/\.pdf$/i.test(name) || file.type === 'application/pdf') {
        if (file.size > MAX_PDF_BYTES) {
          skipped.push(`${name} (PDFs up to 10 MB; this one is ${sizeLabel(file.size)})`);
          continue;
        }
        item = { kind: 'pdf', name, mediaType: 'application/pdf', data: await readBase64(file) };
      } else if (IMAGE_EXT.test(name) || file.type.startsWith('image/')) {
        item = { kind: 'image', name, ...(await shrinkImage(file)) };
      } else if (OFFICE_EXT.test(name)) {
        skipped.push(`${name} (Word, PowerPoint and Excel files can’t be read: save it as PDF)`);
        continue;
      } else {
        skipped.push(`${name} (this kind of file can’t be read)`);
        continue;
      }
      if (item.data && dataTotal + item.data.length > MAX_TOTAL_DATA) {
        skipped.push(`${name} (too much in total: keep images and PDFs under about 18 MB together)`);
        continue;
      }
      dataTotal += item.data?.length || 0;
      item.size = item.data ? Math.round((item.data.length * 3) / 4) : item.text.length;
      files.push(item);
      names.add(name);
      count += 1;
    } catch {
      skipped.push(`${name} (could not be opened)`);
    }
  }
  return { files, skipped };
}

export { sizeLabel };
