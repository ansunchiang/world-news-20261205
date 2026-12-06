import { copyFileSync, mkdirSync, readFileSync, statSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const MAX_BYTES = 1_048_576;
const MAX_DIMENSION = 1024;

interface ImageDimensions {
  format: 'PNG' | 'JPEG';
  width: number;
  height: number;
}

function inspectImageHeader(buffer: Buffer): ImageDimensions | null {
  const isPng =
    buffer.length >= 24 &&
    buffer[0] === 0x89 &&
    buffer[1] === 0x50 &&
    buffer[2] === 0x4e &&
    buffer[3] === 0x47 &&
    buffer[4] === 0x0d &&
    buffer[5] === 0x0a &&
    buffer[6] === 0x1a &&
    buffer[7] === 0x0a &&
    buffer.subarray(12, 16).toString('ascii') === 'IHDR';

  if (isPng) {
    return {
      format: 'PNG',
      width: buffer.readUInt32BE(16),
      height: buffer.readUInt32BE(20),
    };
  }

  if (buffer.length >= 4 && buffer[0] === 0xff && buffer[1] === 0xd8 && buffer[2] === 0xff) {
    let offset = 2;
    while (offset + 9 <= buffer.length && buffer[offset] === 0xff) {
      const marker = buffer[offset + 1]!;
      if (marker === 0xff) {
        offset += 1;
      } else if (marker === 0x01 || (marker >= 0xd0 && marker <= 0xd8)) {
        offset += 2;
      } else if (marker >= 0xc0 && marker <= 0xcf && marker !== 0xc4 && marker !== 0xc8 && marker !== 0xcc) {
        return {
          format: 'JPEG',
          height: buffer.readUInt16BE(offset + 5),
          width: buffer.readUInt16BE(offset + 7),
        };
      } else if (marker === 0xd9 || marker === 0xda) {
        return null;
      } else {
        offset += 2 + buffer.readUInt16BE(offset + 2);
      }
    }
  }

  return null;
}

function reportGateWarnings(imagePath: string): void {
  const fileSize = statSync(imagePath).size;
  const rawBytes = readFileSync(imagePath);
  const info = inspectImageHeader(rawBytes);
  const issues: string[] = [];

  if (fileSize > MAX_BYTES) {
    issues.push(`file size ${fileSize.toLocaleString('en-US')} bytes exceeds ${MAX_BYTES.toLocaleString('en-US')} byte limit`);
  }
  if (info === null) {
    issues.push('file header is neither a valid PNG nor a readable JPEG');
  } else if (info.width < 1 || info.height < 1 || info.width > MAX_DIMENSION || info.height > MAX_DIMENSION) {
    issues.push(`${info.format} dimensions ${info.width}x${info.height} exceed ${MAX_DIMENSION}x${MAX_DIMENSION}`);
  }

  if (issues.length > 0) {
    const summary = info === null ? `${fileSize.toLocaleString('en-US')} bytes` : `${info.format} ${info.width}x${info.height}, ${fileSize.toLocaleString('en-US')} bytes`;
    console.error(`main.ts gate warning for ${imagePath} (${summary}):`);
    for (const issue of issues) {
      console.error(`  - ${issue}`);
    }
  }
}

const entryDirectory = dirname(fileURLToPath(import.meta.url));
const sourceImagePath = join(entryDirectory, 'entry.png');
const targetDirectory = process.env.MAKEFUN_OUTPUT_DIR ?? '/output';
const targetImagePath = join(targetDirectory, 'entry.png');

mkdirSync(targetDirectory, { recursive: true });
copyFileSync(sourceImagePath, targetImagePath);
reportGateWarnings(sourceImagePath);

