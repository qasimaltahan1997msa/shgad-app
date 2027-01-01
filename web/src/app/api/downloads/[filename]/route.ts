import fs from 'fs';
import path from 'path';
import { Readable } from 'stream';
import { NextResponse } from 'next/server';

const ALLOWED_FILES: Record<string, { contentType: string }> = {
  'shgad-v1.0.0-play-debug.apk': {
    contentType: 'application/vnd.android.package-archive',
  },
  'shgad-v1.0.0-play-release-unsigned.aab': {
    contentType: 'application/octet-stream',
  },
  'shgad-source-v1.0.0-no-secrets.tar.gz': {
    contentType: 'application/gzip',
  },
  'SHA256SUMS.txt': {
    contentType: 'text/plain; charset=utf-8',
  },
};

export async function GET(
  _req: Request,
  context: { params: Promise<{ filename: string }> }
) {
  const { filename } = await context.params;
  const meta = ALLOWED_FILES[filename];
  if (!meta) {
    return NextResponse.json({ error: 'FILE_NOT_FOUND' }, { status: 404 });
  }

  const distDir = path.resolve(process.cwd(), '../dist');
  const filePath = path.join(distDir, filename);
  if (!fs.existsSync(filePath)) {
    return NextResponse.json({ error: 'FILE_MISSING' }, { status: 404 });
  }

  const stat = fs.statSync(filePath);
  const nodeStream = fs.createReadStream(filePath);
  const webStream = Readable.toWeb(nodeStream) as ReadableStream;

  return new Response(webStream, {
    status: 200,
    headers: {
      'Content-Type': meta.contentType,
      'Content-Length': String(stat.size),
      'Content-Disposition': `attachment; filename="${filename}"`,
      'Cache-Control': 'no-store',
    },
  });
}
