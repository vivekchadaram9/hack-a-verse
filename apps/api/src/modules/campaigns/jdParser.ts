import path from 'node:path';
import mammoth from 'mammoth';
import pdfParse from 'pdf-parse';
import { ErrorCodes } from '@signalbench/contracts';
import { AppError } from '../../shared/errors';

const MAX_JD_BYTES = 5 * 1024 * 1024; // 5 MB

export interface ParsedJdFile {
  source_type: 'PDF' | 'DOCX' | 'TXT';
  raw_text: string;
  file_name: string;
  file_size_bytes: number;
}

function sanitizeFileName(name: string): string {
  return path.basename(name).replace(/[^a-zA-Z0-9._-]/g, '_').slice(0, 120);
}

export async function parseUploadedJdBuffer(
  buffer: Buffer,
  originalFilename: string,
  mimeType?: string
): Promise<ParsedJdFile> {
  if (!buffer || buffer.length === 0) {
    throw new AppError(422, ErrorCodes.VALIDATION_ERROR, 'Uploaded JD file is empty.');
  }
  if (buffer.length > MAX_JD_BYTES) {
    throw new AppError(422, ErrorCodes.VALIDATION_ERROR, 'JD file exceeds maximum size of 5 MB.');
  }

  const safeName = sanitizeFileName(originalFilename || 'job-description.txt');
  const ext = path.extname(safeName).toLowerCase();

  let sourceType: 'PDF' | 'DOCX' | 'TXT';
  if (ext === '.pdf' || mimeType === 'application/pdf') {
    // Verify PDF magic bytes: %PDF-
    if (buffer.subarray(0, 5).toString('ascii') !== '%PDF-') {
      throw new AppError(422, ErrorCodes.VALIDATION_ERROR, 'Invalid PDF file header.');
    }
    sourceType = 'PDF';
    const pdfRes = await pdfParse(buffer);
    const text = (pdfRes.text ?? '').trim();
    if (text.length < 30) {
      throw new AppError(
        422,
        ErrorCodes.VALIDATION_ERROR,
        'PDF contains insufficient extractable text (minimum 30 characters).'
      );
    }
    return { source_type: sourceType, raw_text: text, file_name: safeName, file_size_bytes: buffer.length };
  }

  if (
    ext === '.docx' ||
    mimeType === 'application/vnd.openxmlformats-officedocument.wordprocessingml.document'
  ) {
    // Verify ZIP/DOCX magic bytes: PK\x03\x04
    if (buffer.length < 4 || buffer[0] !== 0x50 || buffer[1] !== 0x4b) {
      throw new AppError(422, ErrorCodes.VALIDATION_ERROR, 'Invalid DOCX archive header.');
    }
    sourceType = 'DOCX';
    const docxRes = await mammoth.extractRawText({ buffer });
    const text = (docxRes.value ?? '').trim();
    if (text.length < 30) {
      throw new AppError(
        422,
        ErrorCodes.VALIDATION_ERROR,
        'DOCX contains insufficient extractable text (minimum 30 characters).'
      );
    }
    return { source_type: sourceType, raw_text: text, file_name: safeName, file_size_bytes: buffer.length };
  }

  if (ext === '.txt' || mimeType === 'text/plain') {
    sourceType = 'TXT';
    const text = buffer.toString('utf8').replace(/\0/g, '').trim();
    if (text.length < 30) {
      throw new AppError(
        422,
        ErrorCodes.VALIDATION_ERROR,
        'TXT file must contain at least 30 characters.'
      );
    }
    return { source_type: sourceType, raw_text: text, file_name: safeName, file_size_bytes: buffer.length };
  }

  throw new AppError(
    422,
    ErrorCodes.VALIDATION_ERROR,
    'Unsupported JD file type. Allowed formats: .pdf, .docx, .txt'
  );
}
