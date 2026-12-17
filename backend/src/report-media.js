import { createHash, randomUUID, timingSafeEqual } from 'node:crypto';
import { mkdir, open, readFile, stat, unlink } from 'node:fs/promises';
import path from 'node:path';
import Busboy from 'busboy';
import sharp from 'sharp';
import { HttpError } from './errors.js';

export const MAX_REPORT_PHOTO_BYTES = 5 * 1024 * 1024;
const MAX_IMAGE_PIXELS = 25_000_000;
const pngMagic = Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]);
const photoKey = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\.(?:jpg|png)$/;
const uuidV4 = /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

function imageType(bytes) {
  if (bytes.subarray(0, 8).equals(pngMagic)) return { format: 'png', mime: 'image/png', extension: 'png' };
  if (bytes.length >= 3 && bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff) {
    return { format: 'jpeg', mime: 'image/jpeg', extension: 'jpg' };
  }
  throw new HttpError(415, 'Only JPEG or PNG photos are supported');
}

export function hashReporterToken(token) {
  if (typeof token !== 'string' || !uuidV4.test(token)) return null;
  return createHash('sha256').update(token.toLowerCase(), 'utf8').digest('hex');
}

export function isReportOwner(storedHash, token) {
  const supplied = hashReporterToken(token);
  if (!supplied || typeof storedHash !== 'string' || !/^[0-9a-f]{64}$/.test(storedHash)) return false;
  return timingSafeEqual(Buffer.from(storedHash, 'hex'), Buffer.from(supplied, 'hex'));
}

// T32 passes the multipart file stream here and stores photoRef only after its
// report INSERT succeeds. Call removeReportPhoto(photoRef, directory) on rollback.
export async function storeReportPhoto(stream, { mimeType, directory }) {
  if (!['image/jpeg', 'image/png'].includes(mimeType)) throw new HttpError(415, 'Only JPEG or PNG photos are supported');
  await mkdir(directory, { recursive: true, mode: 0o700 });
  const name = randomUUID();
  const temporary = path.join(directory, `${name}.tmp`);
  let finalPath;
  let completed = false;
  let handle;
  try {
    handle = await open(temporary, 'wx', 0o600);
    let size = 0;
    for await (const chunk of stream) {
      size += chunk.length;
      if (size > MAX_REPORT_PHOTO_BYTES) throw new HttpError(413, 'Photo exceeds 5 MB');
      await handle.writeFile(chunk);
    }
    await handle.close();
    handle = null;
    if (!size) throw new HttpError(415, 'Photo is empty');

    const input = await readFile(temporary);
    const type = imageType(input);
    if (type.mime !== mimeType) throw new HttpError(415, 'Photo content does not match its type');
    let output;
    try {
      const image = sharp(input, { failOn: 'error', limitInputPixels: MAX_IMAGE_PIXELS });
      const metadata = await image.metadata();
      if (metadata.format !== type.format || metadata.pages > 1 || !metadata.width || !metadata.height) {
        throw new HttpError(415, 'Photo must be a single JPEG or PNG image');
      }
      // Rotate pixels according to EXIF, then re-encode without input metadata.
      output = await (type.format === 'jpeg' ? image.rotate().jpeg({ quality: 85 }) : image.rotate().png()).toBuffer();
    } catch (error) {
      if (error instanceof HttpError) throw error;
      throw new HttpError(415, 'Photo cannot be decoded');
    }
    if (output.length > MAX_REPORT_PHOTO_BYTES) throw new HttpError(413, 'Processed photo exceeds 5 MB');
    const photoRef = `${name}.${type.extension}`;
    finalPath = path.join(directory, photoRef);
    const saved = await open(finalPath, 'wx', 0o600);
    try { await saved.writeFile(output); }
    finally { await saved.close(); }
    completed = true;
    return { photoRef, mimeType: type.mime, size: output.length };
  } finally {
    await handle?.close();
    await unlink(temporary).catch(error => { if (error.code !== 'ENOENT') throw error; });
    if (finalPath && !completed) await unlink(finalPath).catch(error => { if (error.code !== 'ENOENT') throw error; });
  }
}

// T32 calls this for multipart POST /api/reports, validates the returned fields,
// then inserts the report. If insertion fails, it must remove the returned photo.
export async function parseReportMultipart(req, { directory }) {
  let parser;
  try {
    parser = Busboy({ headers: req.headers, limits: {
      fileSize: MAX_REPORT_PHOTO_BYTES, files: 2, fields: 8, parts: 10, fieldSize: 2048,
    } });
  } catch { throw new HttpError(400, 'Invalid multipart request'); }
  const fields = Object.create(null);
  let photoTask;
  let problem;
  let count = 0;
  parser.on('field', (name, value, info) => {
    if (info.nameTruncated || info.valueTruncated || Object.hasOwn(fields, name)) {
      problem ??= new HttpError(400, 'Invalid or repeated report field');
    } else fields[name] = value;
  });
  parser.on('file', (name, stream, info) => {
    count++;
    if (name !== 'photo' || count !== 1 || !['image/jpeg', 'image/png'].includes(info.mimeType)) {
      problem ??= new HttpError(415, 'Only one JPEG or PNG photo is supported');
      stream.resume();
      return;
    }
    stream.on('limit', () => { problem ??= new HttpError(413, 'Photo exceeds 5 MB'); });
    photoTask = storeReportPhoto(stream, { mimeType: info.mimeType, directory });
    // A rejection must be observed even if the parser is still draining.
    photoTask.catch(() => {});
  });
  for (const event of ['filesLimit', 'fieldsLimit', 'partsLimit']) {
    parser.on(event, () => { problem ??= new HttpError(413, 'Report upload has too many parts'); });
  }
  const completed = new Promise((resolve, reject) => {
    parser.once('close', resolve);
    parser.once('error', reject);
    req.once('aborted', () => parser.destroy(new HttpError(400, 'Upload interrupted')));
  });
  req.pipe(parser);
  let photo;
  try {
    await completed;
    photo = await photoTask?.catch(error => { throw problem ?? error; });
    if (problem) throw problem;
    return { fields, photo: photo ?? null };
  } catch (error) {
    photo ??= await photoTask?.catch(() => null);
    if (photo) await removeReportPhoto(photo.photoRef, directory);
    if (error instanceof HttpError) throw error;
    throw new HttpError(400, 'Invalid multipart request');
  }
}

export async function removeReportPhoto(ref, directory) {
  if (!photoKey.test(ref)) return;
  await unlink(path.join(directory, ref)).catch(error => { if (error.code !== 'ENOENT') throw error; });
}

export async function readReportPhoto(ref, directory) {
  if (typeof ref !== 'string' || !photoKey.test(ref)) throw new HttpError(404, 'Photo not found');
  try {
    const fullPath = path.join(directory, ref);
    if ((await stat(fullPath)).size > MAX_REPORT_PHOTO_BYTES) throw new HttpError(404, 'Photo not found');
    const bytes = await readFile(fullPath);
    if (bytes.length > MAX_REPORT_PHOTO_BYTES) throw new HttpError(404, 'Photo not found');
    return { bytes, mimeType: ref.endsWith('.png') ? 'image/png' : 'image/jpeg' };
  } catch (error) {
    if (error.code === 'ENOENT') throw new HttpError(404, 'Photo not found');
    throw error;
  }
}
