import React, { useEffect, useState } from 'react';
import { DEFAULTS, KEYS, resolveUrl } from '../content';
import { GROUPS } from './schema';
import { checkToken, getToken, lastDeploy, readContent, setToken, uploadImage, writeContent } from './github';

const clone = (v) => JSON.parse(JSON.stringify(v));

// ── шляхи на кшталт «church.services» ───────────────────────
const getAt = (obj, path) => path.split('.').reduce((o, k) => (o == null ? undefined : o[k]), obj);
function setAt(obj, path, value) {
  const keys = path.split('.');
  const out = clone(obj);
  let o = out;
  keys.slice(0, -1).forEach((k) => { if (o[k] == null) o[k] = {}; o = o[k]; });
  o[keys[keys.length - 1]] = value;
  return out;
}

// стандартні фото в content не зберігаємо (null = «стандартне фото»)
const isImg = (k) => k === 'image' || k === 'instagram' || k === 'photos';
function stripImages(v, img = false) {
  if (Array.isArray(v)) return v.map((x) => stripImages(x, img));
  if (v && typeof v === 'object') return Object.fromEntries(Object.entries(v).map(([k, x]) => [k, stripImages(x, img || isImg(k))]));
  return img && typeof v === 'string' ? null : v;
}
const BLANK = Object.fromEntries(KEYS.map((k) => [k, stripImages(DEFAULTS[k], isImg(k))]));

/** content.json + стандартні значення для полів, яких у файлі ще немає */
function withDefaults(json) {
  const out = clone(BLANK);
  if (!json) return out;
  for (const k of KEYS) {
    if (!(k in json)) continue;
    if (Array.isArray(json[k]) || typeof json[k] !== 'object' || json[k] === null) out[k] = json[k];
    else out[k] = { ...out[k], ...json[k] };
  }
  return out;
}

export default function Admin() {
  const [token, setTok] = useState(getToken());
  const [ready, setReady] = useState(false);
  const [content, setContent] = useState(null);
  const [saved, setSaved] = useState('');
  const [sha, setSha] = useState(null);
  const [group, setGroup] = useState(() => location.hash.slice(1) || 'sections');
  const [status, setStatus] = useState('');
  const [busy, setBusy] = useState(false);
  const [previews, setPreviews] = useState({});        // щойно завантажені фото, поки сайт не оновився

  const dirty = content && JSON.stringify(content) !== saved;

  useEffect(() => {
    if (!token) return;
    (async () => {
      try {
        setStatus('Перевіряю ключ…');
        await checkToken();
        const { json, sha: s } = await readContent();
        const c = withDefaults(json);
        setContent(c); setSaved(JSON.stringify(c)); setSha(s); setReady(true);
        setStatus(json ? 'Завантажено поточний вміст сайту' : 'Вміст ще не змінювали — показано стандартний');
      } catch (e) { setStatus('Помилка: ' + e.message); setToken(''); setTok(''); }
    })();
  }, [token]);

  useEffect(() => {
    const warn = (e) => { if (dirty) { e.preventDefault(); e.returnValue = ''; } };
    window.addEventListener('beforeunload', warn);
    return () => window.removeEventListener('beforeunload', warn);
  }, [dirty]);

  useEffect(() => { history.replaceState(null, '', '#' + group); window.scrollTo(0, 0); }, [group]);

  if (!token || !ready) return <Login status={status} onToken={(t) => { setToken(t); setTok(t); }} />;

  const update = (path, value) => setContent((c) => setAt(c, path, value));

  const preview = () => {
    localStorage.setItem('sz-draft', JSON.stringify(content));
    window.open('./?preview=1', '_blank');
  };

  const publish = async () => {
    setBusy(true); setStatus('Зберігаю…');
    try {
      const newSha = await writeContent(content, sha);
      setSha(newSha); setSaved(JSON.stringify(content));
      setStatus('Збережено. Сайт оновлюється — зазвичай 1–2 хвилини');
      watchDeploy(setStatus);
    } catch (e) {
      setStatus('Не вдалося зберегти: ' + e.message + (/sha|match/i.test(e.message) ? ' — хтось змінив сайт паралельно. Оновіть сторінку.' : ''));
    }
    setBusy(false);
  };

  const g = GROUPS.find((x) => x.id === group) || GROUPS[0];
  return (
    <div className="adm">
      <header className="adm__top">
        <a className="adm__logo" href="./" target="_blank" rel="noreferrer">Світанкова Зоря <span>адмін-панель</span></a>
        <p className="adm__status" role="status">{dirty ? 'Є незбережені зміни' : status}</p>
        <div className="adm__actions">
          <button className="btn btn--ghost" onClick={preview}>Переглянути</button>
          <button className="btn" onClick={publish} disabled={!dirty || busy}>{busy ? 'Зберігаю…' : 'Опублікувати'}</button>
        </div>
      </header>
      <aside className="adm__nav">
        {GROUPS.map((x) => (
          <button key={x.id} className={x.id === g.id ? 'on' : ''} onClick={() => setGroup(x.id)}>
            {x.title}
            {x.id !== 'sections' && sectionOff(content, x.id) && <em>сховано</em>}
          </button>
        ))}
        <button className="adm__logout" onClick={() => { if (!dirty || confirm('Вийти без збереження?')) { setToken(''); location.reload(); } }}>Вийти</button>
      </aside>
      <main className="adm__main">
        <h1>{g.title}</h1>
        {g.hint && <p className="adm__hint">{g.hint}</p>}
        {g.fields.map((f) => (
          <Field key={f.path} f={f} value={getAt(content, f.path)} def={getAt(DEFAULTS, f.path)}
            onChange={(v) => update(f.path, v)} previews={previews} setPreviews={setPreviews} setStatus={setStatus} />
        ))}
      </main>
    </div>
  );
}

const GROUP_SECTION = { pastor: 'pastor', about: 'about', schedule: 'schedule', stream: 'stream', firstVisit: 'firstVisit', school: 'sundaySchool', holidays: 'holidays', prayer: 'prayer', donate: 'donate', social: 'social' };
const sectionOff = (c, id) => GROUP_SECTION[id] && c.sections[GROUP_SECTION[id]] === false;

async function watchDeploy(setStatus) {
  for (let i = 0; i < 40; i++) {
    await new Promise((r) => setTimeout(r, 6000));
    try {
      const d = await lastDeploy();
      if (!d) return;
      if (d.status === 'completed') {
        setStatus(d.conclusion === 'success' ? 'Опубліковано ✓ Зміни вже на сайті (оновіть сторінку сайту)' : 'Публікація не вдалася — напишіть розробнику');
        return;
      }
      setStatus('Сайт оновлюється…');
    } catch { return; }
  }
}

// ── вхід ───────────────────────────────────────────────────
function Login({ status, onToken }) {
  const [t, setT] = useState('');
  return (
    <div className="login">
      <h1>Адмін-панель сайту</h1>
      <p>Щоб змінювати сайт, потрібен ключ доступу GitHub. Його вводять один раз на цьому пристрої.</p>
      <form onSubmit={(e) => { e.preventDefault(); if (t.trim()) onToken(t.trim()); }}>
        <input type="password" value={t} onChange={(e) => setT(e.target.value)} placeholder="github_pat_…" autoComplete="off" />
        <button className="btn" type="submit">Увійти</button>
      </form>
      {status && <p className="login__status">{status}</p>}
      <details>
        <summary>Як отримати ключ</summary>
        <ol>
          <li>GitHub → Settings → Developer settings → Personal access tokens → <b>Fine-grained tokens</b> → Generate new token.</li>
          <li>Repository access: <b>Only select repositories</b> → Morning-Star-Church.</li>
          <li>Permissions → Repository: <b>Contents — Read and write</b>, <b>Actions — Read-only</b>.</li>
          <li>Скопіюйте ключ і вставте сюди. Нікому його не пересилайте.</li>
        </ol>
      </details>
    </div>
  );
}

// ── поля ───────────────────────────────────────────────────
function Field({ f, value, def, onChange, previews, setPreviews, setStatus }) {
  const label = <span className="fl__label">{f.label}</span>;
  switch (f.type) {
    case 'toggle':
      return (
        <label className="fl fl--toggle">
          {label}
          <input type="checkbox" checked={value !== false} onChange={(e) => onChange(e.target.checked)} />
          <i aria-hidden="true" />
        </label>
      );
    case 'textarea':
      return <label className="fl">{label}<textarea rows={Math.min(8, Math.max(2, Math.ceil(String(value || '').length / 70)))} value={value ?? ''} onChange={(e) => onChange(e.target.value)} /></label>;
    case 'number':
      return <label className="fl">{label}<input type="number" value={value ?? ''} onChange={(e) => onChange(e.target.value === '' ? '' : Number(e.target.value))} /></label>;
    case 'image':
      return <ImageField label={f.label} value={value} def={def} onChange={onChange} previews={previews} setPreviews={setPreviews} setStatus={setStatus} />;
    case 'images':
      return (
        <div className="fl">{label}
          <div className="imgs">
            {(value || []).map((v, i) => (
              <ImageField key={i} compact value={v} def={def?.[i]} previews={previews} setPreviews={setPreviews} setStatus={setStatus}
                onChange={(x) => onChange(value.map((y, j) => (j === i ? x : y)))} onRemove={() => onChange(value.filter((_, j) => j !== i))} />
            ))}
            <AddImage onAdd={(p) => onChange([...(value || []), p])} setPreviews={setPreviews} setStatus={setStatus} />
          </div>
        </div>
      );
    case 'strings':
    case 'numbers':
      return (
        <div className="fl">{label}
          <ListShell items={value || []} onChange={onChange} add={f.type === 'numbers' ? 0 : ''}
            render={(v, set) => <input type={f.type === 'numbers' ? 'number' : 'text'} value={v} onChange={(e) => set(f.type === 'numbers' ? Number(e.target.value) : e.target.value)} />} />
        </div>
      );
    case 'list':
      return (
        <div className="fl">{label}
          <ListShell items={value || []} onChange={onChange} add={f.add} card
            render={(item, set, i) => (
              <div className="card">
                {f.item.map((sf, k) => (
                  <Field key={sf.key} f={sf} value={item[sf.key]} def={def?.[i]?.[sf.key]}
                    onChange={(v) => set({ ...item, [sf.key]: v })} previews={previews} setPreviews={setPreviews} setStatus={setStatus} />
                ))}
              </div>
            )} />
        </div>
      );
    default:
      if (f.type === 'select') {
        return (
          <label className="fl">{label}
            <select value={String(value ?? '')} onChange={(e) => onChange(f.number ? Number(e.target.value) : e.target.value)}>
              {f.options.map(([v, t]) => <option key={v} value={v}>{t}</option>)}
            </select>
          </label>
        );
      }
      return <label className="fl">{label}<input type={f.type === 'url' ? 'url' : f.type === 'date' ? 'date' : 'text'} value={value ?? ''} onChange={(e) => onChange(e.target.value)} /></label>;
  }
}

function ListShell({ items, onChange, add, render, card }) {
  const move = (i, d) => { const a = [...items]; const [x] = a.splice(i, 1); a.splice(i + d, 0, x); onChange(a); };
  return (
    <div className={`list ${card ? 'list--cards' : ''}`}>
      {items.map((it, i) => (
        <div className="list__row" key={i}>
          <div className="list__body">{render(it, (v) => onChange(items.map((x, j) => (j === i ? v : x))), i)}</div>
          <div className="list__tools">
            <button type="button" onClick={() => move(i, -1)} disabled={i === 0} title="Вище">↑</button>
            <button type="button" onClick={() => move(i, 1)} disabled={i === items.length - 1} title="Нижче">↓</button>
            <button type="button" onClick={() => { if (confirm('Видалити цей пункт?')) onChange(items.filter((_, j) => j !== i)); }} title="Видалити">✕</button>
          </div>
        </div>
      ))}
      <button type="button" className="list__add" onClick={() => onChange([...items, clone(add)])}>+ Додати</button>
    </div>
  );
}

function ImageField({ label, value, def, onChange, onRemove, previews, setPreviews, setStatus, compact }) {
  const src = value ? (previews[value] || resolveUrl(value)) : def;
  const [busy, setBusy] = useState(false);
  const pick = async (e) => {
    const file = e.target.files?.[0]; if (!file) return;
    setBusy(true); setStatus('Завантажую фото…');
    try {
      const { path, preview } = await uploadImage(file);
      setPreviews((p) => ({ ...p, [path]: preview }));
      onChange(path); setStatus('Фото завантажено. Натисніть «Опублікувати», щоб воно з’явилось на сайті');
    } catch (err) { setStatus('Фото не завантажилось: ' + err.message); }
    setBusy(false); e.target.value = '';
  };
  return (
    <div className={`img ${compact ? 'img--compact' : 'fl'}`}>
      {label && <span className="fl__label">{label}</span>}
      <div className="img__row">
        <div className="img__thumb">{src ? <img src={src} alt="" /> : <span>немає</span>}</div>
        <div className="img__tools">
          <label className="btn btn--ghost btn--sm">{busy ? 'Завантажую…' : 'Замінити'}<input type="file" accept="image/*" hidden onChange={pick} disabled={busy} /></label>
          {value && def !== undefined && <button type="button" className="btn btn--ghost btn--sm" onClick={() => onChange(null)}>Стандартне</button>}
          {onRemove && <button type="button" className="btn btn--ghost btn--sm" onClick={onRemove}>Прибрати</button>}
          {!compact && <small>{value ? 'Власне фото' : 'Стандартне фото'}</small>}
        </div>
      </div>
    </div>
  );
}

function AddImage({ onAdd, setPreviews, setStatus }) {
  const [busy, setBusy] = useState(false);
  return (
    <label className="img img--compact img--add">
      <span>{busy ? 'Завантажую…' : '+ Фото'}</span>
      <input type="file" accept="image/*" hidden disabled={busy} onChange={async (e) => {
        const file = e.target.files?.[0]; if (!file) return;
        setBusy(true);
        try { const { path, preview } = await uploadImage(file); setPreviews((p) => ({ ...p, [path]: preview })); onAdd(path); }
        catch (err) { setStatus('Фото не завантажилось: ' + err.message); }
        setBusy(false); e.target.value = '';
      }} />
    </label>
  );
}
