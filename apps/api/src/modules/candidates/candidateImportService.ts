import * as XLSX from 'xlsx';
import { z } from 'zod';
import { ErrorCodes } from '@signalbench/contracts';
import { AppError } from '../../shared/errors';

const MAX_IMPORT_BYTES = 5 * 1024 * 1024;
const EmailCheck = z.string().email();

export interface NormalizedCandidateRow {
  row_number: number;
  candidate_number: string;
  full_name: string;
  email: string;
  years_of_experience: number;
}

export interface InvalidCandidateRow {
  row_number: number;
  raw: Record<string, unknown>;
  errors: string[];
}

export interface CandidateImportPreview {
  total_rows: number;
  valid_rows: NormalizedCandidateRow[];
  invalid_rows: InvalidCandidateRow[];
  duplicate_emails_in_file: string[];
  error_report_csv: string;
}

function normalizeHeader(key: string): string {
  return key.toLowerCase().replace(/[^a-z0-9]/g, '');
}

function pickColumn(row: Record<string, unknown>, aliases: string[]): unknown {
  const entries = Object.entries(row);
  for (const [k, v] of entries) {
    const norm = normalizeHeader(k);
    if (aliases.includes(norm)) {
      return v;
    }
  }
  return undefined;
}

export function buildErrorReportCsv(invalidRows: InvalidCandidateRow[]): string {
  const header = 'row_number,candidate_number,full_name,email,years_of_experience,errors';
  const escape = (val: unknown) => {
    const str = String(val ?? '');
    if (str.includes(',') || str.includes('"') || str.includes('\n')) {
      return `"${str.replace(/"/g, '""')}"`;
    }
    return str;
  };
  const lines = invalidRows.map((r) =>
    [
      r.row_number,
      escape(pickColumn(r.raw, ['candidatenumber', 'candno', 'id', 'number'])),
      escape(pickColumn(r.raw, ['candidatename', 'name', 'fullname'])),
      escape(pickColumn(r.raw, ['email', 'emailaddress', 'mail'])),
      escape(pickColumn(r.raw, ['yoe', 'yearsofexperience', 'experience', 'exp'])),
      escape(r.errors.join('; ')),
    ].join(',')
  );
  return [header, ...lines].join('\n');
}

export function parseAndValidateCandidateSheet(
  buffer: Buffer,
  filename: string
): CandidateImportPreview {
  if (!buffer || buffer.length === 0) {
    throw new AppError(422, ErrorCodes.VALIDATION_ERROR, 'Uploaded spreadsheet is empty.');
  }
  if (buffer.length > MAX_IMPORT_BYTES) {
    throw new AppError(422, ErrorCodes.VALIDATION_ERROR, 'Spreadsheet exceeds 5 MB limit.');
  }

  const lower = filename.toLowerCase();
  if (!lower.endsWith('.xlsx') && !lower.endsWith('.xls') && !lower.endsWith('.csv')) {
    throw new AppError(
      422,
      ErrorCodes.VALIDATION_ERROR,
      'Unsupported spreadsheet format. Upload .xlsx or .csv.'
    );
  }

  const workbook = XLSX.read(buffer, { type: 'buffer' });
  const firstSheetName = workbook.SheetNames[0];
  if (!firstSheetName) {
    throw new AppError(422, ErrorCodes.VALIDATION_ERROR, 'Spreadsheet contains no worksheets.');
  }

  const sheet = workbook.Sheets[firstSheetName];
  const rawRows = XLSX.utils.sheet_to_json<Record<string, unknown>>(sheet, { defval: '' });
  if (rawRows.length === 0) {
    throw new AppError(422, ErrorCodes.VALIDATION_ERROR, 'Spreadsheet contains no candidate rows.');
  }
  if (rawRows.length > 500) {
    throw new AppError(422, ErrorCodes.VALIDATION_ERROR, 'Maximum 500 candidates per batch import.');
  }

  const validRows: NormalizedCandidateRow[] = [];
  const invalidRows: InvalidCandidateRow[] = [];
  const seenEmails = new Set<string>();
  const duplicateEmailsInFile: string[] = [];

  rawRows.forEach((raw, idx) => {
    const rowNumber = idx + 2; // 1-indexed + header row
    const errors: string[] = [];

    const rawCandNo = String(
      pickColumn(raw, ['candidatenumber', 'candno', 'number', 'candidateid']) ?? ''
    ).trim();
    const rawName = String(
      pickColumn(raw, ['candidatename', 'name', 'fullname']) ?? ''
    ).trim();
    const rawEmail = String(
      pickColumn(raw, ['email', 'emailaddress', 'mail']) ?? ''
    )
      .trim()
      .toLowerCase();
    const rawYoe = pickColumn(raw, [
      'yoe',
      'yearsofexperience',
      'experience',
      'experienceyears',
      'exp',
    ]);

    if (!rawCandNo) {
      errors.push('Missing Candidate Number');
    }
    if (!rawName || rawName.length < 2) {
      errors.push('Missing or invalid Candidate Name');
    }
    if (!rawEmail || !EmailCheck.safeParse(rawEmail).success) {
      errors.push('Invalid or missing Email Address');
    } else if (seenEmails.has(rawEmail)) {
      errors.push(`Duplicate email in file (${rawEmail})`);
      duplicateEmailsInFile.push(rawEmail);
    }

    let yoe = 0;
    if (rawYoe === '' || rawYoe === undefined || rawYoe === null) {
      errors.push('Missing Years of Experience (YOE)');
    } else {
      const parsedNum = Number(rawYoe);
      if (Number.isNaN(parsedNum) || parsedNum < 0 || parsedNum > 60) {
        errors.push('Years of Experience must be a number between 0 and 60');
      } else {
        yoe = Math.round(parsedNum * 10) / 10;
      }
    }

    if (errors.length > 0) {
      invalidRows.push({ row_number: rowNumber, raw, errors });
    } else {
      seenEmails.add(rawEmail);
      validRows.push({
        row_number: rowNumber,
        candidate_number: rawCandNo,
        full_name: rawName,
        email: rawEmail,
        years_of_experience: yoe,
      });
    }
  });

  return {
    total_rows: rawRows.length,
    valid_rows: validRows,
    invalid_rows: invalidRows,
    duplicate_emails_in_file: Array.from(new Set(duplicateEmailsInFile)),
    error_report_csv: buildErrorReportCsv(invalidRows),
  };
}
