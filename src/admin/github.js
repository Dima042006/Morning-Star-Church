// Збереження через GitHub: адмін-панель записує файли прямо в репозиторій сайту,
// після чого GitHub Actions сам публікує оновлений сайт (1–2 хвилини).
export const REPO = { owner: 'Dima042006', name: 'Morning-Star-Church', branch: 'main' };
const API = `https://api.github.com/repos/${REPO.owner}/${REPO.name}`;

const TOKEN_KEY = 'sz-gh-token';
export const getToken = () => localStorage.getItem(TOKEN_KEY) || '';
export const setToken = (t) => (t ? localStorage.setItem(TOKEN_KEY, t) : localStorage.removeItem(TOKEN_KEY));

async function gh(path, opts = {}) {
  const res = await fetch(API + path, {
    ...opts,
    headers: { Accept: 'application/vnd.github+json', Authorization: `Bearer ${getToken()}`, ...(opts.headers || {}) },
  });
  if (res.status === 404) return null;
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(data.message || `GitHub: помилка ${res.status}`);
  return data;
}

/** Перевірка ключа: чи має він право записувати в репозиторій */
export async function checkToken() {
  const repo = await gh('');
  if (!repo) throw new Error('Репозиторій не знайдено — ключ не має доступу до нього');
  if (!repo.permissions?.push) throw new Error('Ключ має лише читання. Потрібен дозвіл Contents: Read and write');
  return true;
}

const toB64 = (str) => {
  const bytes = new TextEncoder().encode(str);
  let bin = '';
  bytes.forEach((b) => { bin += String.fromCharCode(b); });
  return btoa(bin);
};
const fromB64 = (b64) => new TextDecoder().decode(Uint8Array.from(atob(b64.replace(/\n/g, '')), (c) => c.charCodeAt(0)));

/** Поточний content.json з репозиторію (найсвіжіший, навіть якщо сайт ще публікується) */
export async function readContent() {
  const f = await gh(`/contents/public/content.json?ref=${REPO.branch}&t=${Date.now()}`);
  return f ? { json: JSON.parse(fromB64(f.content)), sha: f.sha } : { json: null, sha: null };
}

export async function writeContent(json, sha) {
  const body = { message: 'Адмін-панель: оновлення вмісту сайту', branch: REPO.branch, content: toB64(JSON.stringify(json, null, 2) + '\n') };
  if (sha) body.sha = sha;
  const r = await gh('/contents/public/content.json', { method: 'PUT', body: JSON.stringify(body) });
  return r.content.sha;
}

/** Завантаження фото в public/uploads/. Повертає шлях «uploads/…» */
export async function uploadImage(file) {
  const dataUrl = await compress(file);
  const name = `uploads/${Date.now()}-${file.name.replace(/\.[^.]+$/, '').toLowerCase().replace(/[^a-z0-9]+/g, '-').slice(0, 40) || 'foto'}.jpg`;
  await gh(`/contents/public/${name}`, { method: 'PUT', body: JSON.stringify({ message: `Адмін-панель: фото ${name}`, branch: REPO.branch, content: dataUrl.split(',')[1] }) });
  return { path: name, preview: dataUrl };
}

/** Зменшує фото до 1800 px і стискає в JPEG, щоб сайт вантажився швидко */
function compress(file, max = 1800) {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.onload = () => {
      const k = Math.min(1, max / Math.max(img.width, img.height));
      const c = document.createElement('canvas');
      c.width = Math.round(img.width * k); c.height = Math.round(img.height * k);
      c.getContext('2d').drawImage(img, 0, 0, c.width, c.height);
      resolve(c.toDataURL('image/jpeg', 0.84));
      URL.revokeObjectURL(img.src);
    };
    img.onerror = () => reject(new Error('Не вдалося відкрити фото'));
    img.src = URL.createObjectURL(file);
  });
}

/** Стан останньої публікації сайту */
export async function lastDeploy() {
  const r = await gh('/actions/runs?per_page=1');
  const run = r?.workflow_runs?.[0];
  return run ? { status: run.status, conclusion: run.conclusion, at: run.created_at } : null;
}
