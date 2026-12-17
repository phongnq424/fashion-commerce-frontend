// =====================================================================
// BE GIẢ (mock server) — chạy ở http://localhost:8080, ĐÚNG địa chỉ của Backend thật.
//
//   npm run mock      -> chỉ bật BE giả
//   npm run demo      -> bật BE giả + web khách (5173) + trang quản trị (5174)
//
// Web khách và trang quản trị đều gọi /api/v1/... qua proxy của Vite tới cổng 8080, nên:
//   - Đang chạy BE giả  -> dùng dữ liệu mẫu trong mock-server/.data/db.json (2 app dùng chung).
//   - Tắt BE giả, bật Backend thật (cũng cổng 8080) -> FE gọi thẳng BE thật, KHÔNG cần sửa code FE.
//
// Chỉ dùng thư viện có sẵn của Node (không cần cài thêm gói nào).
// =====================================================================
import http from 'node:http';
import fs from 'node:fs';
import nodePath from 'node:path';
import { randomUUID } from 'node:crypto';
import { fileURLToPath } from 'node:url';
import { handleMockRequest, mockRoutes } from './lib/router.js';
import { loadDb, resetDb } from './lib/db.js';
import { DEMO_OTP, DEMO_PASSWORD, describeDemoAccounts } from './lib/seed.js';

const PORT = Number(process.env.MOCK_PORT ?? 8080);
const BASE = '/api/v1';
const MAX_BODY = 2 * 1024 * 1024;

// Ảnh tải lên (ảnh minh chứng trả hàng, ảnh đánh giá...) — BE thật chưa có API upload.
// FE (services/uploadService.js) gửi thẳng nội dung ảnh: POST /__mock/uploads (Content-Type: image/*)
// -> lưu vào mock-server/.data/uploads, trả { key, url }. Xem ảnh: GET /__mock/uploads/<tên file>.
const UPLOAD_DIR = nodePath.resolve(nodePath.dirname(fileURLToPath(import.meta.url)), '.data', 'uploads');
const MAX_UPLOAD = 8 * 1024 * 1024;
const UPLOAD_TYPES = { 'image/jpeg': 'jpg', 'image/png': 'png', 'image/webp': 'webp', 'image/gif': 'gif' };
const UPLOAD_EXT_TYPES = Object.fromEntries(Object.entries(UPLOAD_TYPES).map(([type, ext]) => [ext, type]));

function readRawBody(req, limit) {
  return new Promise((resolve, reject) => {
    let size = 0;
    const chunks = [];
    req.on('data', (chunk) => {
      size += chunk.length;
      if (size > limit) {
        reject(Object.assign(new Error('Ảnh quá lớn'), { status: 413, code: 'REQUEST_TOO_LARGE' }));
        req.destroy();
        return;
      }
      chunks.push(chunk);
    });
    req.on('end', () => resolve(Buffer.concat(chunks)));
    req.on('error', reject);
  });
}

// Lấy phần "file" đầu tiên trong body multipart/form-data -> { type, data } | null
function multipartFile(body, contentType) {
  const boundary = /boundary=(?:"([^"]+)"|([^;]+))/i.exec(String(contentType ?? ''));
  if (!boundary) return null;
  const delimiter = Buffer.from(`--${boundary[1] ?? boundary[2]}`);
  let start = body.indexOf(delimiter);
  while (start !== -1) {
    const headerEnd = body.indexOf('\r\n\r\n', start);
    if (headerEnd === -1) return null;
    const headers = body.subarray(start + delimiter.length, headerEnd).toString('utf8');
    const next = body.indexOf(delimiter, headerEnd);
    if (next === -1) return null;
    if (/name="file"/i.test(headers)) {
      const type = (/content-type:\s*([^\r\n;]+)/i.exec(headers)?.[1] ?? '').trim().toLowerCase();
      return { type, data: body.subarray(headerEnd + 4, next - 2) }; // bỏ \r\n trước dấu phân cách
    }
    start = next;
  }
  return null;
}

function send(res, status, data, contentType = 'application/json; charset=utf-8') {
  const payload = data == null ? '' : typeof data === 'string' && !contentType.includes('json') ? data : JSON.stringify(data);
  res.writeHead(status, {
    'Content-Type': contentType,
    'Cache-Control': 'no-store',
    // Cho phép gọi thẳng (không qua proxy) từ 2 app khi dev
    'Access-Control-Allow-Origin': res.req.headers.origin ?? '*',
    'Access-Control-Allow-Headers': 'Authorization, Content-Type, Idempotency-Key, X-Device-Label',
    'Access-Control-Allow-Methods': 'GET, POST, PUT, PATCH, DELETE, OPTIONS',
  });
  res.end(status === 204 ? undefined : payload);
}

function readBody(req) {
  return new Promise((resolve, reject) => {
    let size = 0;
    const chunks = [];
    req.on('data', (chunk) => {
      size += chunk.length;
      if (size > MAX_BODY) {
        reject(Object.assign(new Error('Body quá lớn'), { status: 413, code: 'REQUEST_TOO_LARGE' }));
        req.destroy();
        return;
      }
      chunks.push(chunk);
    });
    req.on('end', () => {
      const text = Buffer.concat(chunks).toString('utf8');
      if (!text) return resolve(undefined);
      try {
        resolve(JSON.parse(text));
      } catch {
        reject(Object.assign(new Error('JSON không hợp lệ'), { status: 400, code: 'REQUEST_INVALID' }));
      }
    });
    req.on('error', reject);
  });
}

const apiError = (status, code, message, path, fieldErrors = []) => ({ timestamp: new Date().toISOString(), status, code, message, path, fieldErrors });

const server = http.createServer(async (req, res) => {
  const url = new URL(req.url, `http://localhost:${PORT}`);
  if (req.method === 'OPTIONS') return send(res, 204, null);
  if (!url.pathname.startsWith(BASE)) {
    return send(res, 404, apiError(404, 'NOT_FOUND', 'BE giả chỉ phục vụ /api/v1', url.pathname));
  }
  const path = url.pathname.slice(BASE.length) + url.search;

  // ----- Route riêng của bản demo (BE thật KHÔNG có) -----
  if (url.pathname === `${BASE}/__mock/accounts` && req.method === 'GET') {
    return send(res, 200, { password: DEMO_PASSWORD, otp: DEMO_OTP, accounts: describeDemoAccounts(loadDb()) });
  }
  if (url.pathname === `${BASE}/__mock/uploads` && req.method === 'POST') {
    const type = String(req.headers['content-type'] ?? '').split(';')[0].trim().toLowerCase();
    if (!UPLOAD_TYPES[type]) {
      return send(res, 415, apiError(415, 'UPLOAD_TYPE_NOT_SUPPORTED', 'Chỉ nhận ảnh JPG, PNG, WEBP, GIF', url.pathname));
    }
    try {
      const data = await readRawBody(req, MAX_UPLOAD);
      if (!data.length) return send(res, 400, apiError(400, 'REQUEST_INVALID', 'Ảnh rỗng', url.pathname));
      const name = `${randomUUID()}.${UPLOAD_TYPES[type]}`;
      fs.mkdirSync(UPLOAD_DIR, { recursive: true });
      fs.writeFileSync(nodePath.join(UPLOAD_DIR, name), data);
      // Link tương đối: đi qua proxy /api của Vite nên dùng được ở cả web khách (5173) và trang quản trị (5174)
      return send(res, 200, { key: name, url: `${BASE}/__mock/uploads/${name}` });
    } catch (error) {
      const status = error?.status ?? 500;
      return send(res, status, apiError(status, error?.code ?? 'INTERNAL_ERROR', error?.message ?? 'Lỗi lưu ảnh', url.pathname));
    }
  }
  // Ảnh đánh giá / minh chứng trả hàng: giống BE thật POST /order-items/{id}/review-images và
  // POST /shop-orders/{id}/return-evidence (multipart, field "file") -> { storageKey, url }.
  // BE giả lưu chung chỗ với /__mock/uploads; storageKey chính là link ảnh để xem được ngay.
  const uploadRoute = /^\/api\/v1\/(order-items\/[^/]+\/review-images|shop-orders\/[^/]+\/return-evidence)$/;
  if (uploadRoute.test(url.pathname) && req.method === 'POST') {
    try {
      const file = multipartFile(await readRawBody(req, MAX_UPLOAD), req.headers['content-type']);
      const ext = file && UPLOAD_TYPES[file.type];
      if (!ext || !file.data.length) {
        return send(res, 400, apiError(400, 'IMAGE_FORMAT_INVALID', 'Chỉ nhận ảnh JPG, PNG, WEBP, GIF', url.pathname));
      }
      const name = `${randomUUID()}.${ext}`;
      fs.mkdirSync(UPLOAD_DIR, { recursive: true });
      fs.writeFileSync(nodePath.join(UPLOAD_DIR, name), file.data);
      const link = `${BASE}/__mock/uploads/${name}`;
      return send(res, 200, { storageKey: link, url: link });
    } catch (error) {
      const status = error?.status ?? 500;
      return send(res, status, apiError(status, error?.code ?? 'INTERNAL_ERROR', error?.message ?? 'Lỗi lưu ảnh', url.pathname));
    }
  }
  if (url.pathname.startsWith(`${BASE}/__mock/uploads/`) && req.method === 'GET') {
    const name = nodePath.basename(url.pathname);
    const type = UPLOAD_EXT_TYPES[nodePath.extname(name).slice(1).toLowerCase()];
    const file = nodePath.join(UPLOAD_DIR, name);
    if (!type || !fs.existsSync(file)) return send(res, 404, apiError(404, 'NOT_FOUND', 'Không có ảnh này', url.pathname));
    res.writeHead(200, { 'Content-Type': type, 'Cache-Control': 'public, max-age=31536000, immutable' });
    return fs.createReadStream(file).pipe(res);
  }
  if (url.pathname === `${BASE}/__mock/reset` && req.method === 'POST') {
    resetDb();
    console.log('[mock] Đã đặt lại dữ liệu demo');
    return send(res, 204, null);
  }

  try {
    const body = ['GET', 'HEAD'].includes(req.method) ? undefined : await readBody(req);
    const headers = { get: (name) => req.headers[String(name).toLowerCase()] ?? null };
    const result = await handleMockRequest({ method: req.method, path, body, headers });
    if (typeof result === 'string') return send(res, 200, result, 'text/csv; charset=utf-8');
    // BE thật trả 201 cho một số API tạo mới; FE chỉ kiểm tra response.ok nên BE giả trả 200 cho gọn.
    if (result == null) return send(res, 204, null);
    return send(res, 200, result);
  } catch (error) {
    const status = error?.status ?? 500;
    if (status >= 500) console.error('[mock] Lỗi', req.method, url.pathname, error);
    return send(res, status, apiError(status, error?.code ?? 'INTERNAL_ERROR', error?.message ?? 'Lỗi BE giả', url.pathname, error?.fieldErrors));
  }
});

server.on('error', (error) => {
  if (error.code === 'EADDRINUSE') {
    console.error(`\n[mock] Cổng ${PORT} đang bận. Có thể Backend thật (hoặc một BE giả khác) đang chạy.`);
    console.error('[mock] Tắt chương trình đang dùng cổng đó, hoặc đặt MOCK_PORT=8081 và sửa proxy trong vite config.\n');
    process.exit(1);
  }
  throw error;
});

server.listen(PORT, () => {
  loadDb();
  console.log(`\n[mock] BE giả đang chạy: http://localhost:${PORT}${BASE}  (${mockRoutes().length} route)`);
  console.log(`[mock] Dữ liệu: mock-server/.data/db.json  |  Mật khẩu demo: ${DEMO_PASSWORD}  |  OTP: ${DEMO_OTP}\n`);
});
