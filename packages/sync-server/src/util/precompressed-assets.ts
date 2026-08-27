import { existsSync } from 'node:fs';
import { extname, join, normalize, resolve, sep } from 'node:path';

import type { NextFunction, Request, Response } from 'express';

/**
 * Serve pre-generated `.br` / `.gz` siblings of static files when the client
 * accepts the encoding. The middleware rewrites the request URL to point to
 * the sibling and sets the Content-Encoding and (original) Content-Type
 * headers; the static file handler that follows serves the sibling bytes.
 */

const ENCODINGS: Array<{ name: 'br' | 'gzip'; ext: string }> = [
  { name: 'br', ext: '.br' },
  { name: 'gzip', ext: '.gz' },
];

function decodedPath(req: Request): string | null {
  try {
    return decodeURIComponent(req.path);
  } catch {
    return null;
  }
}

function isInsideRoot(root: string, filePath: string): boolean {
  const resolved = resolve(filePath);
  return resolved === root || resolved.startsWith(root + sep);
}

export function pickPrecompressed(
  req: Request,
  root: string,
  relativePath: string,
): { encoding: 'br' | 'gzip'; ext: string } | null {
  const filePath = normalize(join(root, relativePath));
  if (!isInsideRoot(root, filePath)) {
    return null;
  }
  for (const { name, ext } of ENCODINGS) {
    if (req.acceptsEncodings(name) && existsSync(filePath + ext)) {
      return { encoding: name, ext };
    }
  }
  return null;
}

export function precompressedAssets(webRoot: string) {
  const root = resolve(webRoot);
  return (req: Request, res: Response, next: NextFunction) => {
    if (req.method !== 'GET' && req.method !== 'HEAD') {
      next();
      return;
    }
    const path = decodedPath(req);
    if (path === null) {
      next();
      return;
    }
    res.vary('Accept-Encoding');
    const match = pickPrecompressed(req, root, path);
    if (match !== null) {
      req.url = req.url.replace(req.path, req.path + match.ext);
      res.set('Content-Encoding', match.encoding);
      // `send` keeps a Content-Type that is already set, so the sibling is
      // served with the original file's type instead of octet-stream.
      const ext = extname(path);
      if (ext !== '') {
        res.type(ext);
      }
    }
    next();
  };
}

/**
 * Send a single file (the SPA HTML fallback), preferring a pre-generated
 * compressed sibling when the client accepts it.
 */
export function sendPrecompressedFile(
  req: Request,
  res: Response,
  webRoot: string,
  fileName: string,
): void {
  const root = resolve(webRoot);
  res.vary('Accept-Encoding');
  const match = pickPrecompressed(req, root, fileName);
  if (match === null) {
    res.sendFile(fileName, { root });
    return;
  }
  res.type(fileName);
  res.sendFile(fileName + match.ext, {
    root,
    headers: { 'Content-Encoding': match.encoding },
  });
}
