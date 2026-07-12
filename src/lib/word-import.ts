import "server-only";

import mammoth from "mammoth";
import {
  MAX_MANUSCRIPT_BODY_CHARS,
  MAX_MANUSCRIPT_HTML_CHARS,
} from "@/lib/validation";

const MAX_WORD_FILE_SIZE = 12 * 1024 * 1024;
const MAX_WORD_FILE_NAME_CHARS = 255;
const MAX_WORD_UNCOMPRESSED_SIZE = 40 * 1024 * 1024;
const MAX_WORD_COMPRESSION_RATIO = 100;
const MAX_WORD_ZIP_ENTRIES = 2_000;
const WORD_DOCX_MIME =
  "application/vnd.openxmlformats-officedocument.wordprocessingml.document";

export type ImportedWordDocument = {
  contentHtml: string;
  fileBaseName: string;
  plainText: string;
};

export class WordImportError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "WordImportError";
  }
}

export async function parseWordDocument(file: File): Promise<ImportedWordDocument> {
  validateWordFile(file);

  const arrayBuffer = await file.arrayBuffer();
  const buffer = Buffer.from(arrayBuffer);
  validateDocxArchive(buffer);
  const [htmlResult, textResult] = await Promise.all([
    mammoth.convertToHtml(
      { buffer },
      {
        externalFileAccess: false,
        ignoreEmptyParagraphs: false,
        includeDefaultStyleMap: true,
      },
    ),
    mammoth.extractRawText({ buffer }),
  ]);
  const plainText = normalizePlainText(textResult.value);
  const contentHtml = sanitizeMammothHtml(htmlResult.value) || plainTextToHtml(plainText);

  if (!plainText.trim()) {
    throw new WordImportError("문서에서 가져올 수 있는 텍스트를 찾지 못했습니다.");
  }

  if (plainText.length > MAX_MANUSCRIPT_BODY_CHARS) {
    throw new WordImportError("가져온 문서 본문이 허용 길이를 초과했습니다.");
  }

  if (contentHtml.length > MAX_MANUSCRIPT_HTML_CHARS) {
    throw new WordImportError("가져온 문서 서식 데이터가 허용 길이를 초과했습니다.");
  }

  return {
    contentHtml,
    fileBaseName: getFileBaseName(file.name),
    plainText,
  };
}

function validateDocxArchive(buffer: Buffer) {
  const eocdOffset = findEndOfCentralDirectory(buffer);

  if (eocdOffset < 0 || eocdOffset + 22 > buffer.length) {
    throw new WordImportError("올바른 .docx ZIP 구조가 아닙니다.");
  }

  const entryCount = buffer.readUInt16LE(eocdOffset + 10);
  const centralDirectorySize = buffer.readUInt32LE(eocdOffset + 12);
  const centralDirectoryOffset = buffer.readUInt32LE(eocdOffset + 16);

  if (
    entryCount === 0xffff ||
    centralDirectorySize === 0xffffffff ||
    centralDirectoryOffset === 0xffffffff
  ) {
    throw new WordImportError("ZIP64 형식의 .docx 문서는 가져올 수 없습니다.");
  }

  if (
    entryCount === 0 ||
    entryCount > MAX_WORD_ZIP_ENTRIES ||
    centralDirectoryOffset + centralDirectorySize > buffer.length
  ) {
    throw new WordImportError(".docx 문서의 압축 구조가 허용 범위를 벗어났습니다.");
  }

  let offset = centralDirectoryOffset;
  let totalCompressedSize = 0;
  let totalUncompressedSize = 0;

  for (let index = 0; index < entryCount; index += 1) {
    if (offset + 46 > buffer.length || buffer.readUInt32LE(offset) !== 0x02014b50) {
      throw new WordImportError(".docx 중앙 디렉터리가 손상되었습니다.");
    }

    const flags = buffer.readUInt16LE(offset + 8);
    const compressedSize = buffer.readUInt32LE(offset + 20);
    const uncompressedSize = buffer.readUInt32LE(offset + 24);
    const fileNameLength = buffer.readUInt16LE(offset + 28);
    const extraLength = buffer.readUInt16LE(offset + 30);
    const commentLength = buffer.readUInt16LE(offset + 32);

    if ((flags & 0x1) !== 0) {
      throw new WordImportError("암호화된 .docx 문서는 가져올 수 없습니다.");
    }

    totalCompressedSize += compressedSize;
    totalUncompressedSize += uncompressedSize;

    if (totalUncompressedSize > MAX_WORD_UNCOMPRESSED_SIZE) {
      throw new WordImportError(".docx 압축 해제 크기가 허용 범위를 초과했습니다.");
    }

    offset += 46 + fileNameLength + extraLength + commentLength;

    if (offset > centralDirectoryOffset + centralDirectorySize) {
      throw new WordImportError(".docx 중앙 디렉터리 범위가 올바르지 않습니다.");
    }
  }

  const compressionBase = Math.max(totalCompressedSize, 1);

  if (totalUncompressedSize / compressionBase > MAX_WORD_COMPRESSION_RATIO) {
    throw new WordImportError(".docx 압축률이 안전 허용치를 초과했습니다.");
  }
}

function findEndOfCentralDirectory(buffer: Buffer) {
  const minimumOffset = Math.max(0, buffer.length - 65_557);

  for (let offset = buffer.length - 22; offset >= minimumOffset; offset -= 1) {
    if (buffer.readUInt32LE(offset) === 0x06054b50) {
      return offset;
    }
  }

  return -1;
}

function validateWordFile(file: File) {
  if (!(file instanceof File) || file.size === 0) {
    throw new WordImportError("가져올 Word 문서를 선택해 주세요.");
  }

  if (file.size > MAX_WORD_FILE_SIZE) {
    throw new WordImportError("12MB 이하의 .docx 문서만 가져올 수 있습니다.");
  }

  if (file.name.length === 0 || file.name.length > MAX_WORD_FILE_NAME_CHARS) {
    throw new WordImportError("Word 문서 파일명은 1~255자여야 합니다.");
  }

  const lowerName = file.name.toLowerCase();

  if (lowerName.endsWith(".doc")) {
    throw new WordImportError("현재 MVP에서는 .docx 문서만 지원합니다. Word에서 .docx로 저장한 뒤 다시 가져와 주세요.");
  }

  if (!lowerName.endsWith(".docx") && file.type !== WORD_DOCX_MIME) {
    throw new WordImportError(".docx 형식의 Word 문서만 가져올 수 있습니다.");
  }
}

function normalizePlainText(value: string) {
  return value
    .replace(/\r\n/g, "\n")
    .replace(/\n{3,}/g, "\n\n")
    .trim();
}

function sanitizeMammothHtml(value: string) {
  return value
    .replace(/<!--[\s\S]*?-->/g, "")
    .replace(/<(script|style|iframe|object|embed|svg|img)\b[\s\S]*?<\/\1>/gi, "")
    .replace(/<(script|style|iframe|object|embed|svg|img)\b[^>]*\/?>/gi, "")
    .replace(
      /<(\/?)(?!p\b|br\b|strong\b|em\b|b\b|i\b|u\b|s\b|strike\b|h1\b|h2\b|h3\b|ul\b|ol\b|li\b|blockquote\b|hr\b)([a-z][a-z0-9-]*)(?:\s[^>]*)?>/gi,
      "",
    )
    .replace(
      /<(p|br|strong|em|b|i|u|s|strike|h1|h2|h3|ul|ol|li|blockquote|hr)\b[^>]*>/gi,
      "<$1>",
    )
    .trim();
}

function plainTextToHtml(value: string) {
  const paragraphs = value
    .split(/\n\s*\n|\n/)
    .map((paragraph) => paragraph.trim())
    .filter(Boolean);

  if (paragraphs.length === 0) {
    return "<p></p>";
  }

  return paragraphs.map((paragraph) => `<p>${escapeHtml(paragraph)}</p>`).join("");
}

function escapeHtml(value: string) {
  return value
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;")
    .replaceAll("'", "&#039;");
}

function getFileBaseName(fileName: string) {
  return fileName.replace(/\.[^.]+$/, "").trim().slice(0, 160) || "가져온 원고";
}
