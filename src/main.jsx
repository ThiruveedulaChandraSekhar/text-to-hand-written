import React, { useEffect, useMemo, useState } from 'react';
import { createRoot } from 'react-dom/client';
import { Download, Eraser, FileText, FolderOpen, ImagePlus, LayoutDashboard, Library, MoreHorizontal, Plus, RefreshCw, Settings, Trash2, Undo2, Upload, WandSparkles, ZoomIn, ZoomOut } from 'lucide-react';
import { deleteSample, getDocuments, getSamples, putDocument, putSample, sampleMap } from './db';
import { missingCharacters, renderDocument } from './renderer';
import './styles.css';
import './capture.css';

const alphabet = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789'.split('');
const defaults = { paperSize: 'A4', orientation: 'portrait', handwritingSize: 42, characterSpacing: 2, wordSpacing: 10, lineSpacing: 1.55, paragraphSpacing: 12, inkColor: 'blue', customColor: '#4474c8', paperBackground: 'ruled', randomness: 2, rotation: 3, margin: 48 };
const starterText = 'Dear future self,\n\nThis page is written in your own hand. Every letter carries a little variation, so the page feels made rather than typed.\n\nKeep making beautiful things.';

function App() {
  const [active, setActive] = useState('dashboard');
  const [samples, setSamples] = useState([]);
  const [documents, setDocuments] = useState([]);
  const [text, setText] = useState(starterText);
  const [settings, setSettings] = useState(defaults);
  const [seed, setSeed] = useState(42);
  const [rendered, setRendered] = useState(null);
  const [page, setPage] = useState(0);
  const [zoom, setZoom] = useState(0.75);
  const [busy, setBusy] = useState(false);
  const [toast, setToast] = useState('');
  const map = useMemo(() => sampleMap(samples), [samples]);
  const uploaded = samples.length;
  const completion = Math.round((uploaded / 310) * 100);
  const missing = useMemo(() => missingCharacters(text, map), [text, map]);

  useEffect(() => {
    Promise.all([getSamples(), getDocuments()]).then(([savedSamples, savedDocuments]) => {
      setSamples(savedSamples);
      setDocuments(savedDocuments.sort((a, b) => b.createdAt - a.createdAt));
    }).catch(() => setToast('Could not open browser storage.'));
  }, []);

  useEffect(() => {
    const timer = setTimeout(() => setToast(''), 3500);
    return () => clearTimeout(timer);
  }, [toast]);

  const generate = async (newSeed = seed) => {
    if (!text.trim()) return setToast('Add some text before generating a document.');
    setBusy(true);
    try {
      const output = await renderDocument(text, map, settings, newSeed);
      setRendered(output);
      setPage(0);
      setActive('create');
    } catch (error) {
      setToast(`Rendering failed: ${error.message}`);
    } finally { setBusy(false); }
  };

  const regenerate = () => { const newSeed = Math.floor(Math.random() * 999999); setSeed(newSeed); generate(newSeed); };

  const upload = (character, slot, file) => {
    if (!file) return;
    if (!['image/png', 'image/jpeg'].includes(file.type)) return setToast('Please choose a PNG or JPG image.');
    if (file.size > 5 * 1024 * 1024) return setToast('Images must be smaller than 5 MB.');
    const reader = new FileReader();
    reader.onload = async () => {
      const sample = { id: `${character}-${slot}`, character, slot, name: file.name, dataUrl: reader.result, updatedAt: Date.now() };
      await putSample(sample);
      setSamples((current) => [...current.filter((item) => item.id !== sample.id), sample]);
      setToast(`${character} variation ${slot + 1} saved.`);
    };
    reader.readAsDataURL(file);
  };

  const remove = async (id) => { await deleteSample(id); setSamples((current) => current.filter((item) => item.id !== id)); };

  const saveSample = async (sample) => { await putSample(sample); setSamples((current) => [...current.filter((item) => item.id !== sample.id), sample]); };

  const saveDocument = async () => {
    const item = { id: crypto.randomUUID(), title: text.split('\n').find(Boolean)?.slice(0, 40) || 'Untitled document', text, settings, seed, createdAt: Date.now(), preview: rendered?.pages?.[0] };
    await putDocument(item);
    setDocuments((current) => [item, ...current]);
    setToast('Document saved to your history.');
  };

  const downloadPdf = async () => {
    if (!rendered) return setToast('Generate a preview first.');
    setBusy(true);
    const { jsPDF } = await import('jspdf');
    const pdf = new jsPDF({ orientation: settings.orientation, unit: 'pt', format: settings.paperSize === 'A4' ? 'a4' : 'letter' });
    rendered.pages.forEach((image, index) => {
      if (index) pdf.addPage(undefined, settings.orientation);
      pdf.addImage(image, 'PNG', 0, 0, rendered.pageWidth, rendered.pageHeight, undefined, 'FAST');
    });
    pdf.save('scriptly-handwritten-document.pdf');
    setBusy(false);
  };

  return <div className="app-shell">
    <Sidebar active={active} setActive={setActive} />
    <main className="main-content">
      <header className="topbar"><div><span className="eyebrow">HANDWRITING STUDIO</span><h1>{active === 'library' ? 'Train My Handwriting' : active === 'create' ? 'Create handwritten document' : active === 'history' ? 'My documents' : active === 'settings' ? 'Settings' : 'Good morning, creator'}</h1></div><div className="top-actions"><span className="storage-dot"><i /> Autosaved locally</span><button className="avatar">JS</button></div></header>
      {active === 'dashboard' && <Dashboard completion={completion} uploaded={uploaded} documents={documents} create={() => setActive('create')} />}
      {active === 'library' && <CaptureView map={map} samples={samples} saveSample={saveSample} remove={remove} completion={completion} />}
      {active === 'create' && <CreateView text={text} setText={setText} settings={settings} setSettings={setSettings} rendered={rendered} page={page} setPage={setPage} zoom={zoom} setZoom={setZoom} generate={() => generate(seed)} regenerate={regenerate} downloadPdf={downloadPdf} saveDocument={saveDocument} busy={busy} missing={missing} />}
      {active === 'history' && <History documents={documents} open={(item) => { setText(item.text); setSettings(item.settings); setSeed(item.seed); setActive('create'); generate(item.seed); }} />}
      {active === 'settings' && <SettingsView />}
      {toast && <div className="toast">{toast}</div>}
    </main>
  </div>;
}

function Sidebar({ active, setActive }) { const nav = [['dashboard', LayoutDashboard, 'Dashboard'], ['library', Library, 'Train my handwriting'], ['create', WandSparkles, 'Create document'], ['history', FolderOpen, 'My documents']]; return <aside className="sidebar"><div className="brand"><div className="brand-mark">S</div><span>scriptly</span></div><div className="workspace-label">WORKSPACE</div><nav>{nav.map(([key, Icon, label]) => <button className={active === key ? 'nav-item active' : 'nav-item'} onClick={() => setActive(key)} key={key}><Icon size={18} /><span>{label}</span>{key === 'library' && <b>NEW</b>}</button>)}</nav><div className="sidebar-bottom"><button className={active === 'settings' ? 'nav-item active' : 'nav-item'} onClick={() => setActive('settings')}><Settings size={18} /><span>Settings</span></button><div className="upgrade-card"><span className="spark">✦</span><strong>Make it personal</strong><small>Capture your first sample to begin.</small><button onClick={() => setActive('library')}>Open trainer <span>→</span></button></div><div className="user-row"><div className="avatar">JS</div><div><strong>Jordan Smith</strong><small>Personal workspace</small></div><MoreHorizontal size={17} /></div></div></aside>; }

function Dashboard({ completion, uploaded, documents, create }) { return <div className="dashboard"><section className="hero-banner"><div><span className="eyebrow light">YOUR CREATIVE SPACE</span><h2>Make every word<br /><em>feel like yours.</em></h2><p>Turn your handwriting into beautiful, printable documents with a little bit of magic.</p><button className="primary-button" onClick={create}><Plus size={18} /> Create a document</button></div><div className="hero-paper"><span>your words,</span><strong>your hand</strong><i>✦</i></div></section><div className="stats-grid"><Stat icon={<Library />} label="Library completion" value={`${completion}%`} sub={`${uploaded} of 310 samples`} color="purple" /><Stat icon={<ImagePlus />} label="Samples uploaded" value={uploaded} sub="Across your library" color="blue" /><Stat icon={<FileText />} label="Documents created" value={documents.length} sub="Saved in your workspace" color="orange" /></div><section className="section-heading"><div><span className="eyebrow">GET STARTED</span><h2>Bring your handwriting to life</h2></div><button className="text-button" onClick={create}>View all <span>→</span></button></section><div className="getting-started"><div className="start-card"><div className="start-icon purple-bg"><Library /></div><div><span className="step">STEP 01</span><h3>Build your library</h3><p>Upload up to 5 variations for every character to capture your natural rhythm.</p><button className="text-button" onClick={() => document.querySelector('.nav-item:nth-child(2)')?.click()}>Upload samples <span>→</span></button></div></div><div className="start-card"><div className="start-icon blue-bg"><WandSparkles /></div><div><span className="step">STEP 02</span><h3>Write something</h3><p>Paste a letter, notes, or an entire essay. Your library does the rest.</p><button className="text-button" onClick={create}>Start writing <span>→</span></button></div></div></div><section className="section-heading recent-heading"><div><span className="eyebrow">RECENT WORK</span><h2>Latest documents</h2></div></section>{documents.length ? <History documents={documents.slice(0, 3)} compact /> : <div className="empty-line">Your saved documents will appear here.</div>}</div>; }
function Stat({ icon, label, value, sub, color }) { return <div className="stat-card"><div className={`stat-icon ${color}-bg`}>{icon}</div><div><span>{label}</span><strong>{value}</strong><small>{sub}</small></div></div>; }

function CaptureView({ map, samples, saveSample, remove, completion }) { const [characterIndex, setCharacterIndex] = useState(0); const [slot, setSlot] = useState(0); const [strokes, setStrokes] = useState([]); const [penSize, setPenSize] = useState(5); const character = alphabet[characterIndex]; const current = map[character]?.[slot]; const completed = samples.length; const choose = (index, variation = 0) => { setCharacterIndex(index); setSlot(variation); setStrokes([]); }; const save = async (dataUrl) => { const sample = { id: `${character}-${slot}`, character, slot, name: `captured-${character}-${slot + 1}`, dataUrl, updatedAt: Date.now(), source: 'canvas' }; await saveSample(sample); setStrokes([]); if (slot < 4) setSlot(slot + 1); else if (characterIndex < alphabet.length - 1) { setCharacterIndex(characterIndex + 1); setSlot(0); } }; return <div className="capture-view"><div className="capture-summary"><div><span className="eyebrow">TRAIN MY HANDWRITING</span><h2>Teach Scriptly your hand</h2><p>Write each character naturally. Five variations give your documents a convincing rhythm.</p></div><div className="capture-progress"><strong>{completed} <small>/ 310 samples</small></strong><div className="progress-line"><span style={{ width: `${completion}%` }} /></div><small>{completion}% library complete</small></div></div><div className="capture-layout"><CaptureWorkspace character={character} slot={slot} penSize={penSize} setPenSize={setPenSize} strokes={strokes} setStrokes={setStrokes} save={save} current={current} /><aside className="capture-index"><div className="panel-heading"><div><span className="eyebrow">CHARACTER INDEX</span><h2>Collection progress</h2></div></div><div className="capture-index-list">{alphabet.map((item, index) => { const count = (map[item] || []).filter(Boolean).length; return <button className={index === characterIndex ? 'capture-character selected' : 'capture-character'} onClick={() => choose(index, 0)} key={item}><span>{item}</span><small>{count}/5</small><i style={{ width: `${count * 20}%` }} /></button>; })}</div></aside></div></div>; }

function CaptureWorkspace({ character, slot, penSize, setPenSize, strokes, setStrokes, save, current }) { const canvasRef = React.useRef(null); const drawing = React.useRef(false); const lastPoint = React.useRef(null); useEffect(() => { const canvas = canvasRef.current; const context = canvas.getContext('2d'); context.clearRect(0, 0, canvas.width, canvas.height); context.fillStyle = '#fff'; context.fillRect(0, 0, canvas.width, canvas.height); context.lineCap = 'round'; context.lineJoin = 'round'; context.strokeStyle = '#20232d'; context.lineWidth = penSize; strokes.forEach((stroke) => { context.beginPath(); stroke.forEach((point, index) => { if (!index) context.moveTo(point.x, point.y); else context.lineTo(point.x, point.y); }); context.stroke(); }); }, [strokes, penSize]); const point = (event) => { const bounds = canvasRef.current.getBoundingClientRect(); return { x: (event.clientX - bounds.left) * (canvasRef.current.width / bounds.width), y: (event.clientY - bounds.top) * (canvasRef.current.height / bounds.height) }; }; const start = (event) => { event.currentTarget.setPointerCapture(event.pointerId); drawing.current = true; lastPoint.current = point(event); setStrokes((items) => [...items, [lastPoint.current]]); }; const move = (event) => { if (!drawing.current) return; const next = point(event); lastPoint.current = next; setStrokes((items) => items.map((stroke, index) => index === items.length - 1 ? [...stroke, next] : stroke)); }; const stop = () => { drawing.current = false; lastPoint.current = null; }; const clear = () => setStrokes([]); const undo = () => setStrokes((items) => items.slice(0, -1)); const saveDrawing = () => { const canvas = canvasRef.current; if (!strokes.length) return; const bounds = cropCanvas(canvas); save(bounds.toDataURL('image/png')); }; return <section className="capture-workspace"><div className="capture-heading"><div><span className="eyebrow">CHARACTER {character}</span><h2>Variation {slot + 1} <small>of 5</small></h2></div>{current && <span className="saved-chip">Saved variation</span>}</div><div className="target-letter">{character}</div><canvas ref={canvasRef} className="drawing-canvas" width="900" height="430" onPointerDown={start} onPointerMove={move} onPointerUp={stop} onPointerCancel={stop} /><div className="drawing-controls"><button className="secondary-button" onClick={clear}><Eraser size={16} /> Clear</button><button className="secondary-button" onClick={undo} disabled={!strokes.length}><Undo2 size={16} /> Undo</button><label className="pen-control">Pen thickness <input type="range" min="2" max="18" value={penSize} onChange={(event) => setPenSize(Number(event.target.value))} /><output>{penSize}px</output></label><button className="primary-button capture-save" onClick={saveDrawing} disabled={!strokes.length}>Save & next <span>→</span></button></div><div className="variation-strip">{[0, 1, 2, 3, 4].map((index) => <div className={index === slot ? 'variation-thumb active' : 'variation-thumb'} key={index}><span>{index + 1}</span>{index === slot && !current ? <div className="thumb-empty">Draw</div> : current && index === slot ? <img src={current.dataUrl} alt={`${character} saved variation ${index + 1}`} /> : <small>{index < slot ? 'Saved' : 'Pending'}</small>}</div>)}</div></section>; }

function cropCanvas(source) { const context = source.getContext('2d'); const pixels = context.getImageData(0, 0, source.width, source.height); let minX = source.width; let minY = source.height; let maxX = 0; let maxY = 0; for (let y = 0; y < source.height; y += 1) for (let x = 0; x < source.width; x += 1) { const index = (y * source.width + x) * 4; const brightness = (pixels.data[index] + pixels.data[index + 1] + pixels.data[index + 2]) / 3; if (brightness < 245) { minX = Math.min(minX, x); minY = Math.min(minY, y); maxX = Math.max(maxX, x); maxY = Math.max(maxY, y); pixels.data[index + 3] = 255; } else pixels.data[index + 3] = 0; } const padding = 18; const width = Math.max(1, maxX - minX + padding * 2); const height = Math.max(1, maxY - minY + padding * 2); const result = document.createElement('canvas'); result.width = width; result.height = height; result.getContext('2d').putImageData(pixels, -minX + padding, -minY + padding); return result; }

function CreateView({ text, setText, settings, setSettings, rendered, page, setPage, zoom, setZoom, generate, regenerate, downloadPdf, saveDocument, busy, missing }) { const update = (key, value) => setSettings((current) => ({ ...current, [key]: value })); return <div className="create-view"><div className="create-layout"><section className="editor-panel"><div className="panel-heading"><div><span className="eyebrow">YOUR CONTENT</span><h2>Write your document</h2></div><span className="autosave">● Draft saved</span></div><textarea value={text} onChange={(event) => setText(event.target.value)} placeholder="Start writing here..." /><div className="editor-footer"><span>{text.length} characters</span><span>{text.trim() ? text.trim().split(/\s+/).length : 0} words</span><span>English · Plain text</span></div><div className="generate-row"><button className="primary-button" onClick={generate} disabled={busy}><WandSparkles size={17} />{busy ? 'Creating...' : 'Generate preview'}</button><button className="secondary-button" onClick={saveDocument} disabled={!rendered}><FileText size={17} /> Save document</button></div>{missing.length > 0 && <div className="warning"><span>!</span><div><strong>Some characters need samples</strong><p>Upload variations for: {missing.slice(0, 16).join(', ')}{missing.length > 16 ? '…' : ''}. These characters will appear as blank gaps in the preview.</p></div></div>}</section><Customization settings={settings} update={update} /></div><section className="preview-section"><div className="preview-toolbar"><div><span className="eyebrow">LIVE PREVIEW</span><h2>Your handwritten page</h2></div><div className="preview-actions"><button title="Zoom out" onClick={() => setZoom(Math.max(0.5, zoom - 0.1))}><ZoomOut size={17} /></button><span>{Math.round(zoom * 100)}%</span><button title="Zoom in" onClick={() => setZoom(Math.min(1.2, zoom + 0.1))}><ZoomIn size={17} /></button><span className="toolbar-divider" /><button title="Regenerate" onClick={regenerate}><RefreshCw size={17} /></button><button className="download-button" onClick={downloadPdf} disabled={!rendered || busy}><Download size={17} /> Download PDF</button></div></div><div className="preview-stage">{rendered ? <img className="document-image" style={{ width: `${rendered.pageWidth * zoom}px` }} src={rendered.pages[page]} alt={`Handwritten page ${page + 1}`} /> : <div className="preview-empty"><div className="empty-icon"><WandSparkles /></div><h3>Your page will appear here</h3><p>Write some text, then generate a preview to see your handwriting come to life.</p></div>}</div>{rendered && <div className="page-navigation"><button disabled={page === 0} onClick={() => setPage(page - 1)}>← Previous</button><span>Page <strong>{page + 1}</strong> of <strong>{rendered.pages.length}</strong></span><button disabled={page === rendered.pages.length - 1} onClick={() => setPage(page + 1)}>Next →</button></div>}</section></div>; }
function Customization({ settings, update }) { return <aside className="custom-panel"><div className="panel-heading"><div><span className="eyebrow">APPEARANCE</span><h2>Customize</h2></div><Settings size={18} /></div><label className="field-label">Paper size<div className="segmented">{['A4', 'Letter'].map((item) => <button className={settings.paperSize === item ? 'selected' : ''} onClick={() => update('paperSize', item)} key={item}>{item}</button>)}</div></label><label className="field-label">Orientation<div className="segmented">{[['portrait', 'Portrait'], ['landscape', 'Landscape']].map(([value, label]) => <button className={settings.orientation === value ? 'selected' : ''} onClick={() => update('orientation', value)} key={value}>{label}</button>)}</div></label><Slider label="Handwriting size" value={settings.handwritingSize} min={24} max={72} onChange={(value) => update('handwritingSize', value)} suffix="px" /><Slider label="Character spacing" value={settings.characterSpacing} min={0} max={8} onChange={(value) => update('characterSpacing', value)} suffix="px" /><Slider label="Word spacing" value={settings.wordSpacing} min={2} max={24} onChange={(value) => update('wordSpacing', value)} suffix="px" /><Slider label="Line spacing" value={settings.lineSpacing} min={1.1} max={2.2} step={0.05} onChange={(value) => update('lineSpacing', value)} suffix="×" /><div className="field-label">Ink color<div className="color-options">{[['blue', '#4474c8'], ['black', '#22252c'], ['red', '#bf5360']].map(([value, color]) => <button title={value} className={settings.inkColor === value ? 'selected' : ''} style={{ background: color }} onClick={() => update('inkColor', value)} key={value} />)}<input aria-label="Custom ink color" title="Custom ink color" type="color" value={settings.customColor} onChange={(event) => { update('customColor', event.target.value); update('inkColor', 'custom'); }} /></div></div><label className="field-label">Paper background<select value={settings.paperBackground} onChange={(event) => update('paperBackground', event.target.value)}><option value="plain">Plain white</option><option value="ruled">Ruled</option><option value="grid">Grid</option></select></label><Slider label="Natural variation" value={settings.randomness} min={0} max={8} onChange={(value) => update('randomness', value)} suffix="px" /><Slider label="Rotation" value={settings.rotation} min={0} max={8} onChange={(value) => update('rotation', value)} suffix="°" /></aside>; }
function Slider({ label, value, min, max, step = 1, onChange, suffix }) { return <label className="field-label slider-label"><span>{label}<output>{value}{suffix}</output></span><input type="range" min={min} max={max} step={step} value={value} onChange={(event) => onChange(Number(event.target.value))} /></label>; }

function History({ documents, open, compact }) { return <div className={compact ? 'history-list compact' : 'history-list'}>{documents.length ? documents.map((item) => <button className="history-item" onClick={() => open?.(item)} key={item.id}>{item.preview ? <img src={item.preview} alt="" /> : <div className="history-placeholder"><FileText /></div>}<div><strong>{item.title}</strong><span>{new Date(item.createdAt).toLocaleDateString(undefined, { month: 'short', day: 'numeric', year: 'numeric' })} · {item.text.length} characters</span></div><span className="history-arrow">→</span></button>) : <div className="empty-state"><FolderOpen size={24} /><h3>No saved documents yet</h3><p>Generate and save your first handwritten document.</p></div>}</div>; }
function SettingsView() { return <div className="settings-view"><div className="settings-card"><span className="eyebrow">ACCOUNT</span><h2>Workspace settings</h2><div className="settings-row"><div><strong>Workspace name</strong><small>Used in your local workspace only.</small></div><input value="Jordan's workspace" readOnly /></div><div className="settings-row"><div><strong>Storage</strong><small>Your samples never leave this browser.</small></div><span className="storage-badge">IndexedDB · Local</span></div><div className="settings-row"><div><strong>Supported files</strong><small>PNG and JPG images up to 5 MB each.</small></div><span className="storage-badge">Ready</span></div></div></div>; }

createRoot(document.getElementById('root')).render(<App />);
