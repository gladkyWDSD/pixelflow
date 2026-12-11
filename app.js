const $ = (selector) => document.querySelector(selector);
const $$ = (selector) => [...document.querySelectorAll(selector)];

const canvas = $('#photoCanvas');
const ctx = canvas.getContext('2d');
const brushCanvas = document.createElement('canvas');
const brushCtx = brushCanvas.getContext('2d');

const state = {
  tab: 'photo', tool: 'select', zoom: 1, filter: 'none', image: null,
  fileName: 'sample-sunrise.png', textColor: '#ffffff', brightness: 100,
  contrast: 100, saturation: 100, canvasFlipX: false, canvasFlipY: false,
  layers: [], selectedLayerId: 'background', clipboard: null, fileMode: 'background',
  history: [], historyIndex: -1, drawing: false, dragging: false, dragStart: null,
  brushColor: '#ffffff', videoTime: 0, playing: false,
};

const makeId = (prefix = 'layer') => `${prefix}-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
const backgroundLayer = () => ({ id: 'background', type: 'background', name: 'Background photo', visible: true, locked: true, opacity: 1 });

function showToast(message) {
  const toast = $('#toast'); toast.textContent = message; toast.classList.add('show'); clearTimeout(showToast.timer);
  showToast.timer = setTimeout(() => toast.classList.remove('show'), 2600);
}

function markSaved() {
  $('#saveStatus').innerHTML = '<i></i> Saved locally';
  localStorage.setItem('pixelflow-project', JSON.stringify({ name: $('#projectName').textContent, fileName: state.fileName }));
}

function resetBrushCanvas() { brushCanvas.width = canvas.width; brushCanvas.height = canvas.height; brushCtx.clearRect(0, 0, brushCanvas.width, brushCanvas.height); }

function filterString() {
  const filters = { none: '', warm: 'sepia(.28) saturate(1.38) brightness(1.04)', cool: 'hue-rotate(20deg) saturate(.92) brightness(1.04)', mono: 'grayscale(1) contrast(1.08)' };
  return `${filters[state.filter] || ''} brightness(${state.brightness}%) contrast(${state.contrast}%) saturate(${state.saturation}%)`;
}

function drawSampleBase(target) {
  const gradient = target.createLinearGradient(0, 0, canvas.width, canvas.height);
  gradient.addColorStop(0, '#7968e5'); gradient.addColorStop(.42, '#e879ad'); gradient.addColorStop(1, '#ffcf6a'); target.fillStyle = gradient; target.fillRect(0, 0, canvas.width, canvas.height);
  target.globalAlpha = .2; target.fillStyle = '#fff'; for (let i = 0; i < 8; i += 1) { target.beginPath(); target.arc(90 + i * 126, 90 + (i % 3) * 130, 95 + i * 12, 0, Math.PI * 2); target.fill(); }
  target.globalAlpha = 1; target.fillStyle = '#ffdb77'; target.beginPath(); target.arc(694, 144, 65, 0, Math.PI * 2); target.fill(); target.fillStyle = '#25263a'; target.globalAlpha = .13; target.beginPath(); target.ellipse(canvas.width / 2, canvas.height - 110, 300, 75, 0, 0, Math.PI * 2); target.fill(); target.globalAlpha = 1;
  target.fillStyle = '#fff'; target.font = '800 48px Inter, sans-serif'; target.fillText('Make it yours.', 74, canvas.height - 145); target.fillStyle = '#ffffffcc'; target.font = '500 18px Inter, sans-serif'; target.fillText('A little color goes a long way ✦', 78, canvas.height - 110);
}

function drawBackground(target) {
  target.save(); target.filter = filterString();
  if (state.image) { const scale = Math.max(canvas.width / state.image.width, canvas.height / state.image.height); const width = state.image.width * scale; const height = state.image.height * scale; target.drawImage(state.image, (canvas.width - width) / 2, (canvas.height - height) / 2, width, height); } else drawSampleBase(target);
  target.restore();
}

function drawLayer(target, layer) {
  if (!layer.visible || layer.type === 'background') return; target.save(); target.globalAlpha = layer.opacity ?? 1;
  if (layer.type === 'text') { target.translate(layer.x, layer.y); target.rotate((layer.rotation || 0) * Math.PI / 180); target.scale(layer.flipX ? -1 : 1, layer.flipY ? -1 : 1); target.fillStyle = layer.color; target.font = `800 ${layer.size}px Inter, sans-serif`; target.shadowColor = '#0008'; target.shadowBlur = 8; target.fillText(layer.value, 0, 0); }
  else if (layer.type === 'image' && layer.image) { target.translate(layer.x, layer.y); target.rotate((layer.rotation || 0) * Math.PI / 180); target.scale(layer.flipX ? -1 : 1, layer.flipY ? -1 : 1); target.drawImage(layer.image, -layer.width / 2, -layer.height / 2, layer.width, layer.height); }
  target.restore();
}

function renderScene(target = ctx) {
  target.clearRect(0, 0, canvas.width, canvas.height); target.save(); target.translate(canvas.width / 2, canvas.height / 2); target.scale(state.canvasFlipX ? -1 : 1, state.canvasFlipY ? -1 : 1); target.translate(-canvas.width / 2, -canvas.height / 2); drawBackground(target); state.layers.forEach((layer) => drawLayer(target, layer)); if (brushCanvas.width) target.drawImage(brushCanvas, 0, 0); target.restore();
}

function layerBounds(layer) {
  if (!layer || layer.type === 'background') return null;
  if (layer.type === 'text') { ctx.save(); ctx.font = `800 ${layer.size}px Inter, sans-serif`; const width = Math.max(34, ctx.measureText(layer.value).width); ctx.restore(); return { x: layer.x, y: layer.y - layer.size * 1.18, width, height: layer.size * 1.35 }; }
  return { x: layer.x - layer.width / 2, y: layer.y - layer.height / 2, width: layer.width, height: layer.height };
}

function updateSelectionBox() {
  const layer = getSelectedLayer(); const box = $('#selectionBox'); if (!layer || layer.type === 'background' || !layer.visible) { box.hidden = true; return; }
  const bounds = layerBounds(layer); box.hidden = false; box.style.left = `${bounds.x / canvas.width * 100}%`; box.style.top = `${bounds.y / canvas.height * 100}%`; box.style.width = `${bounds.width / canvas.width * 100}%`; box.style.height = `${bounds.height / canvas.height * 100}%`; box.style.transform = `rotate(${layer.rotation || 0}deg) scale(${layer.flipX ? -1 : 1}, ${layer.flipY ? -1 : 1})`; box.querySelector('.selection-label').textContent = layer.name;
}

function escapeHtml(value) { return value.replace(/[&<>"']/g, (character) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#039;' }[character])); }
function getSelectedLayer() { return state.layers.find((layer) => layer.id === state.selectedLayerId) || null; }

function updateLayerList() {
  const list = $('#layerList'); const layers = [...state.layers].reverse();
  list.innerHTML = layers.map((layer) => `<button class="layer-item ${layer.id === state.selectedLayerId ? 'selected' : ''}" type="button" data-layer-id="${layer.id}"><span class="layer-thumb ${layer.type === 'text' ? 'text-thumb' : layer.type === 'image' ? 'image-thumb' : 'photo-thumb'}">${layer.type === 'text' ? 'T' : ''}</span><span><strong>${escapeHtml(layer.name)}</strong><small>${layer.locked ? 'Locked • ' : ''}${layer.type === 'text' ? 'Text layer' : layer.type === 'image' ? 'Image layer' : 'JPG / PNG'}</small></span><span class="layer-eye" data-toggle-layer="${layer.id}">${layer.visible ? '◉' : '○'}</span></button>`).join('');
  $('#layerEmpty').hidden = layers.length > 1; const selected = getSelectedLayer(); $('#selectedLayerName').textContent = selected?.name || 'Nothing selected'; const opacity = selected ? Math.round((selected.opacity ?? 1) * 100) : 100; $('#layerOpacity').value = opacity; $('#opacityValue').textContent = `${opacity}%`; $('#layerCount').textContent = String(state.layers.length); updateSelectionBox();
}

function render() { renderScene(); $('#canvasPaper').style.transform = `scale(${state.zoom})`; $('#zoomLabel').textContent = `${Math.round(state.zoom * 100)}%`; $('#canvasSize').textContent = `${canvas.width} × ${canvas.height} px`; updateLayerList(); }
function cloneLayer(layer, offset = 0) { return { ...layer, id: makeId(layer.type), name: `${layer.name} copy`, x: (layer.x || 0) + offset, y: (layer.y || 0) + offset }; }
function snapshot() { return { image: state.image, fileName: state.fileName, filter: state.filter, brightness: state.brightness, contrast: state.contrast, saturation: state.saturation, canvasFlipX: state.canvasFlipX, canvasFlipY: state.canvasFlipY, selectedLayerId: state.selectedLayerId, layers: state.layers.map((layer) => ({ ...layer })), brushData: brushCanvas.toDataURL() }; }
function saveHistory() { state.history = state.history.slice(0, state.historyIndex + 1); state.history.push(snapshot()); if (state.history.length > 30) state.history.shift(); state.historyIndex = state.history.length - 1; }
function restoreHistory(index) { if (index < 0 || index >= state.history.length) return; const saved = state.history[index]; Object.assign(state, saved); state.layers = saved.layers.map((layer) => ({ ...layer })); state.historyIndex = index; const brushImage = new Image(); brushImage.onload = () => { resetBrushCanvas(); brushCtx.drawImage(brushImage, 0, 0, canvas.width, canvas.height); render(); }; brushImage.src = saved.brushData; render(); showToast('Change restored'); }
function undo() { if (state.historyIndex > 0) restoreHistory(state.historyIndex - 1); else showToast('Nothing to undo yet'); }
function redo() { if (state.historyIndex < state.history.length - 1) redoHistory(); else showToast('Nothing to redo yet'); }
function redoHistory() { restoreHistory(state.historyIndex + 1); }
function selectLayer(id) { state.selectedLayerId = id; render(); }

function hitTest(point) { for (const layer of [...state.layers].reverse()) { if (!layer.visible || layer.type === 'background') continue; const bounds = layerBounds(layer); if (bounds && point.x >= bounds.x && point.x <= bounds.x + bounds.width && point.y >= bounds.y && point.y <= bounds.y + bounds.height) return layer; } return state.layers[0]; }
function pointerPosition(event) { const rect = canvas.getBoundingClientRect(); return { x: (event.clientX - rect.left) * canvas.width / rect.width, y: (event.clientY - rect.top) * canvas.height / rect.height }; }
function drawBrush(event) { if (!state.drawing) return; const point = pointerPosition(event); brushCtx.save(); brushCtx.globalCompositeOperation = state.tool === 'erase' ? 'destination-out' : 'source-over'; brushCtx.fillStyle = state.brushColor; brushCtx.beginPath(); brushCtx.arc(point.x, point.y, Math.max(7, canvas.width / 90), 0, Math.PI * 2); brushCtx.fill(); brushCtx.restore(); render(); }

function setTool(tool) { state.tool = tool; $$('.tool-button').forEach((button) => button.classList.toggle('active', button.dataset.tool === tool)); $('#cropBox').hidden = tool !== 'crop'; $('#applyCrop').hidden = tool !== 'crop'; if (tool === 'brush') showToast('Brush ready — draw on your picture'); if (tool === 'erase') showToast('Eraser ready — rub out brush marks'); if (tool === 'text') { $('#textInput').focus(); showToast('Type your words on the right, then click Add'); } if (tool === 'crop') showToast('Crop preview ready — click Apply crop when it looks right'); }

function addText() { const value = $('#textInput').value.trim(); if (!value) return; const layer = { id: makeId('text'), type: 'text', name: 'Words', value, x: 78, y: canvas.height - 105, size: Math.max(32, canvas.width / 20), color: state.textColor, opacity: 1, visible: true, flipX: false, flipY: false, rotation: 0 }; state.layers.push(layer); state.selectedLayerId = layer.id; setTool('select'); saveHistory(); markSaved(); render(); showToast('Words added — drag them on the canvas'); }

function openFile(mode = 'background') { state.fileMode = mode; $('#fileInput').click(); }
function loadFile(file) {
  if (!file) return; state.fileName = file.name; if (file.type.startsWith('video/')) { showToast('Video added — switch to Video maker to edit it'); setTab('video'); return; }
  const image = new Image(); image.onload = () => {
    if (state.fileMode === 'layer') { const maxWidth = Math.min(canvas.width * .62, image.naturalWidth); const scale = maxWidth / image.naturalWidth; const layer = { id: makeId('image'), type: 'image', name: file.name, image, src: image.src, width: maxWidth, height: image.naturalHeight * scale, x: canvas.width / 2, y: canvas.height / 2, opacity: 1, visible: true, flipX: false, flipY: false, rotation: 0 }; state.layers.push(layer); state.selectedLayerId = layer.id; saveHistory(); markSaved(); render(); showToast('Image layer added — move it around'); return; }
    state.image = image; canvas.width = image.naturalWidth; canvas.height = image.naturalHeight; state.layers = [backgroundLayer()]; state.selectedLayerId = 'background'; state.canvasFlipX = state.canvasFlipY = false; resetBrushCanvas(); $('#canvasFileName').textContent = file.name; $('#canvasFileName').nextElementSibling.textContent = file.type.includes('png') ? 'PNG' : 'JPG'; render(); saveHistory(); markSaved(); showToast('Picture opened — make it yours!');
  }; image.src = URL.createObjectURL(file);
}

function copySelected() { const selected = getSelectedLayer(); if (!selected) return; if (selected.type === 'background') { renderScene(); const image = new Image(); image.onload = () => { state.clipboard = { type: 'image', name: 'Copied canvas', image, width: canvas.width, height: canvas.height }; showToast('Canvas copied'); }; image.src = canvas.toDataURL('image/png'); return; } state.clipboard = cloneLayer(selected); showToast(`${selected.name} copied`); }
function pasteCopied(inPlace = false) { const copied = state.clipboard; if (!copied) { showToast('Copy a layer first'); return; } const layer = copied.type === 'image' && copied.image ? { ...copied, id: makeId('image'), name: `${copied.name} copy`, x: canvas.width / 2 + (inPlace ? 0 : 24), y: canvas.height / 2 + (inPlace ? 0 : 24), visible: true, opacity: 1, flipX: false, flipY: false, rotation: 0 } : cloneLayer(copied, inPlace ? 0 : 24); state.layers.push(layer); state.selectedLayerId = layer.id; saveHistory(); markSaved(); render(); showToast('Pasted as a new layer'); }
function duplicateSelected() { copySelected(); setTimeout(() => pasteCopied(false), 0); }
function deleteSelected() { const selected = getSelectedLayer(); if (!selected || selected.locked) { showToast('The background is locked'); return; } state.layers = state.layers.filter((layer) => layer.id !== selected.id); state.selectedLayerId = 'background'; saveHistory(); markSaved(); render(); showToast('Layer deleted'); }
function transformSelected(action) { const layer = getSelectedLayer(); if (!layer || layer.locked) { showToast('Select an editable layer first'); return; } if (action === 'flipX') layer.flipX = !layer.flipX; if (action === 'flipY') layer.flipY = !layer.flipY; if (action === 'rotateLeft') layer.rotation = (layer.rotation || 0) - 15; if (action === 'rotateRight') layer.rotation = (layer.rotation || 0) + 15; saveHistory(); markSaved(); render(); }

function transformCanvas(action) {
  if (action === 'flipX') state.canvasFlipX = !state.canvasFlipX; if (action === 'flipY') state.canvasFlipY = !state.canvasFlipY;
  if (action === 'rotateLeft' || action === 'rotateRight') { renderScene(); const source = document.createElement('canvas'); source.width = canvas.width; source.height = canvas.height; source.getContext('2d').drawImage(canvas, 0, 0); const oldWidth = canvas.width; canvas.width = source.height; canvas.height = source.width; const target = canvas.getContext('2d'); target.save(); target.translate(canvas.width / 2, canvas.height / 2); target.rotate((action === 'rotateRight' ? 90 : -90) * Math.PI / 180); target.drawImage(source, -oldWidth / 2, -source.height / 2); target.restore(); const image = new Image(); image.onload = () => { state.image = image; state.layers = [backgroundLayer()]; state.selectedLayerId = 'background'; state.filter = 'none'; state.brightness = state.contrast = state.saturation = 100; state.canvasFlipX = state.canvasFlipY = false; resetBrushCanvas(); saveHistory(); markSaved(); render(); showToast('Canvas rotated'); }; image.src = canvas.toDataURL('image/png'); return; }
  saveHistory(); markSaved(); render(); showToast('Canvas flipped');
}

function applyCrop() { renderScene(); const left = Math.round(canvas.width * .12); const top = Math.round(canvas.height * .12); const width = Math.round(canvas.width * .76); const height = Math.round(canvas.height * .76); const cropped = document.createElement('canvas'); cropped.width = width; cropped.height = height; cropped.getContext('2d').drawImage(canvas, left, top, width, height, 0, 0, width, height); const image = new Image(); image.onload = () => { state.image = image; canvas.width = width; canvas.height = height; state.layers = [backgroundLayer()]; state.selectedLayerId = 'background'; state.filter = 'none'; state.brightness = state.contrast = state.saturation = 100; state.canvasFlipX = state.canvasFlipY = false; resetBrushCanvas(); setTool('select'); saveHistory(); markSaved(); render(); showToast('Crop applied'); }; image.src = cropped.toDataURL('image/png'); }
function resetAdjustments() { state.filter = 'none'; state.brightness = state.contrast = state.saturation = 100; ['brightness', 'contrast', 'saturation'].forEach((id) => { $(`#${id}`).value = 100; $(`#${id}Value`).textContent = '100'; }); $$('.filter-chip').forEach((button) => button.classList.toggle('active', button.dataset.filter === 'none')); saveHistory(); markSaved(); render(); showToast('Adjustments reset'); }
function setRange(id, value) { state[id] = Number(value); $(`#${id}Value`).textContent = value; render(); saveHistory(); markSaved(); }
function exportPhoto() { renderScene(); const link = document.createElement('a'); link.download = `${state.fileName.replace(/\.[^.]+$/, '') || 'pixelflow-creation'}-edited.png`; link.href = canvas.toDataURL('image/png'); link.click(); showToast('Your picture is downloading ✦'); }

function setTab(tab) { state.tab = tab; const isPhoto = tab === 'photo'; $('#photoWorkspace').hidden = !isPhoto; $('#videoWorkspace').hidden = isPhoto; $$('.side-link[data-tab]').forEach((button) => button.classList.toggle('active', button.dataset.tab === tab)); $('#workspaceTitle').innerHTML = isPhoto ? 'Photo editor <span>✦</span>' : 'Video maker <span>✦</span>'; $('#workspaceDescription').textContent = isPhoto ? 'Fix, draw on, and style a picture in a few clicks.' : 'Put clips together and make a tiny story of your own.'; $('#tipTitle').textContent = isPhoto ? 'Start here' : 'Tiny tip'; $('#tipText').textContent = isPhoto ? 'Open a picture or try the sample canvas.' : 'Short clips are easier to tell stories with.'; $('#learnTitle').textContent = isPhoto ? 'New to editing?' : 'Making a video?'; $('#learnCopy').textContent = isPhoto ? 'No worries. Choose a tool on the left, then click your picture. You can always undo!' : 'Add a clip, press play, and drag your story into the order that feels right.'; $('#learnButton').innerHTML = isPhoto ? 'Show me around <span>→</span>' : 'Video basics <span>→</span>'; }
function newProject() { state.image = null; state.fileName = 'sample-sunrise.png'; state.layers = [backgroundLayer()]; state.selectedLayerId = 'background'; state.filter = 'none'; state.brightness = state.contrast = state.saturation = 100; state.canvasFlipX = state.canvasFlipY = false; canvas.width = 900; canvas.height = 600; resetBrushCanvas(); $('#canvasFileName').textContent = state.fileName; resetAdjustments(); setTab('photo'); showToast('Fresh canvas ready ✦'); }
function togglePlay() { state.playing = !state.playing; $('#videoPlay').textContent = state.playing ? 'Ⅱ' : '▶'; if (state.playing) { state.videoTimer = setInterval(() => { state.videoTime += .1; if (state.videoTime >= 12) state.videoTime = 0; $('#videoProgressBar').style.width = `${state.videoTime / 12 * 100}%`; $('#playhead').style.left = `${69 + (state.videoTime / 12) * 70}%`; $('#videoTime').textContent = `00:${String(Math.floor(state.videoTime)).padStart(2, '0')}`; }, 100); } else clearInterval(state.videoTimer); }
function openHelp() { $('#helpDialog').showModal(); }

$('#openButton').addEventListener('click', () => openFile('background')); $('#addLayerImage').addEventListener('click', () => openFile('layer')); $('#videoUploadButton').addEventListener('click', () => openFile('video')); $('#addClip').addEventListener('click', () => openFile('video')); $('#fileInput').addEventListener('change', (event) => loadFile(event.target.files[0])); $('#newProject').addEventListener('click', newProject); $('#saveProject').addEventListener('click', () => { markSaved(); showToast('Project saved in this browser'); }); $('#helpButton').addEventListener('click', openHelp); $('#closeHelp').addEventListener('click', () => $('#helpDialog').close()); $('#closeHelpButton').addEventListener('click', () => $('#helpDialog').close()); $('#themeButton').addEventListener('click', () => { document.body.classList.toggle('dark'); showToast(document.body.classList.contains('dark') ? 'Night colors on' : 'Sunny colors on'); }); $$('.side-link[data-tab]').forEach((button) => button.addEventListener('click', () => setTab(button.dataset.tab)));
$('#undoButton').addEventListener('click', undo); $('#redoButton').addEventListener('click', redo); $('#applyCrop').addEventListener('click', applyCrop); $('#exportButton').addEventListener('click', () => state.tab === 'photo' ? exportPhoto() : showToast('Video export is next — your timeline is ready to play!')); $('#videoPlay').addEventListener('click', togglePlay); $('#videoFullscreen').addEventListener('click', () => $('#videoStage').requestFullscreen?.()); $('#learnButton').addEventListener('click', openHelp); $('#renameProject').addEventListener('click', () => { const name = prompt('Name your project:', $('#projectName').textContent); if (name && name.trim()) { $('#projectName').textContent = name.trim(); markSaved(); } });
$$('.tool-button[data-tool]').forEach((button) => button.addEventListener('click', () => setTool(button.dataset.tool))); $$('.filter-chip').forEach((button) => button.addEventListener('click', () => { state.filter = button.dataset.filter; $$('.filter-chip').forEach((item) => item.classList.toggle('active', item === button)); saveHistory(); markSaved(); render(); })); [['brightness', 'brightness'], ['contrast', 'contrast'], ['saturation', 'saturation']].forEach(([id, key]) => $(`#${id}`).addEventListener('input', (event) => setRange(key, event.target.value))); $('#resetAdjustments').addEventListener('click', resetAdjustments); $('#addText').addEventListener('click', addText); $$('.swatch').forEach((button) => button.addEventListener('click', () => { state.textColor = button.dataset.color; state.brushColor = state.textColor; $$('.swatch').forEach((item) => item.classList.toggle('active', item === button)); }));
$('#zoomIn').addEventListener('click', () => { state.zoom = Math.min(1.4, state.zoom + .1); render(); }); $('#zoomOut').addEventListener('click', () => { state.zoom = Math.max(.7, state.zoom - .1); render(); }); $('#fitButton').addEventListener('click', () => { state.zoom = 1; render(); }); $('#beforeAfter').addEventListener('click', () => { const previous = { filter: state.filter, brightness: state.brightness, contrast: state.contrast, saturation: state.saturation }; state.filter = 'none'; state.brightness = state.contrast = state.saturation = 100; render(); setTimeout(() => { Object.assign(state, previous); render(); }, 700); });
$('#canvasFlipX').addEventListener('click', () => transformCanvas('flipX')); $('#canvasFlipY').addEventListener('click', () => transformCanvas('flipY')); $('#canvasRotateLeft').addEventListener('click', () => transformCanvas('rotateLeft')); $('#canvasRotateRight').addEventListener('click', () => transformCanvas('rotateRight')); $('#copyLayer').addEventListener('click', copySelected); $('#pasteLayer').addEventListener('click', () => pasteCopied(false)); $('#duplicateLayer').addEventListener('click', duplicateSelected); $('#deleteLayer').addEventListener('click', deleteSelected); $('#layerFlipX').addEventListener('click', () => transformSelected('flipX')); $('#layerFlipY').addEventListener('click', () => transformSelected('flipY')); $('#layerRotateLeft').addEventListener('click', () => transformSelected('rotateLeft')); $('#layerRotateRight').addEventListener('click', () => transformSelected('rotateRight')); $('#layerOpacity').addEventListener('input', (event) => { const layer = getSelectedLayer(); if (layer) { layer.opacity = Number(event.target.value) / 100; $('#opacityValue').textContent = `${event.target.value}%`; render(); } }); $('#layerOpacity').addEventListener('change', () => { saveHistory(); markSaved(); });
$('#layerList').addEventListener('click', (event) => { const toggle = event.target.closest('[data-toggle-layer]'); if (toggle) { event.stopPropagation(); const layer = state.layers.find((item) => item.id === toggle.dataset.toggleLayer); if (layer && !layer.locked) { layer.visible = !layer.visible; saveHistory(); markSaved(); render(); } return; } const item = event.target.closest('[data-layer-id]'); if (item) selectLayer(item.dataset.layerId); }); $$('.inspector-tab[data-panel]').forEach((button) => button.addEventListener('click', () => { const panel = button.dataset.panel; $$('.inspector-tab[data-panel]').forEach((item) => item.classList.toggle('active', item === button)); $('#adjustPanel').hidden = panel !== 'adjust'; $('#layersPanel').hidden = panel !== 'layers'; }));

canvas.addEventListener('pointerdown', (event) => { if (state.tool === 'brush' || state.tool === 'erase') { state.drawing = true; drawBrush(event); canvas.setPointerCapture(event.pointerId); return; } if (state.tool !== 'select') return; const point = pointerPosition(event); const layer = hitTest(point); state.selectedLayerId = layer.id; render(); if (layer.type !== 'background') { state.dragging = true; state.dragStart = { point, x: layer.x, y: layer.y }; canvas.setPointerCapture(event.pointerId); } });
canvas.addEventListener('pointermove', (event) => { if (state.drawing) drawBrush(event); if (state.dragging) { const layer = getSelectedLayer(); const point = pointerPosition(event); if (layer && state.dragStart) { layer.x = state.dragStart.x + point.x - state.dragStart.point.x; layer.y = state.dragStart.y + point.y - state.dragStart.point.y; render(); } } });
canvas.addEventListener('pointerup', () => { if (state.drawing) { state.drawing = false; saveHistory(); markSaved(); } if (state.dragging) { state.dragging = false; state.dragStart = null; saveHistory(); markSaved(); } });

document.addEventListener('keydown', (event) => { const editing = event.target.matches('input, textarea'); const mod = event.ctrlKey || event.metaKey; if (mod && event.key.toLowerCase() === 'o') { event.preventDefault(); openFile('background'); return; } if (mod && event.key.toLowerCase() === 's') { event.preventDefault(); state.tab === 'photo' ? exportPhoto() : showToast('Project saved in this browser'); return; } if (editing && !mod) return; if (mod && event.key.toLowerCase() === 'z') { event.preventDefault(); event.shiftKey ? redo() : undo(); return; } if (mod && event.key.toLowerCase() === 'y') { event.preventDefault(); redo(); return; } if (mod && event.key.toLowerCase() === 'c') { event.preventDefault(); copySelected(); return; } if (mod && event.key.toLowerCase() === 'v') { event.preventDefault(); pasteCopied(event.shiftKey); return; } if (mod && event.key.toLowerCase() === 'j') { event.preventDefault(); duplicateSelected(); return; } if (event.key === 'Delete' || event.key === 'Backspace') { event.preventDefault(); deleteSelected(); return; } if (event.key === 'Escape') { state.selectedLayerId = 'background'; render(); return; } if (event.key === '1') setTab('photo'); if (event.key === '2') setTab('video'); if (['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight'].includes(event.key)) { const layer = getSelectedLayer(); if (layer && !layer.locked) { const amount = event.shiftKey ? 10 : 1; if (event.key === 'ArrowUp') layer.y -= amount; if (event.key === 'ArrowDown') layer.y += amount; if (event.key === 'ArrowLeft') layer.x -= amount; if (event.key === 'ArrowRight') layer.x += amount; event.preventDefault(); render(); saveHistory(); markSaved(); } } });

state.layers = [backgroundLayer()]; resetBrushCanvas(); drawSampleBase(ctx); saveHistory(); render(); if (location.hash === '#video') setTab('video'); if (location.hash === '#layers') $('.inspector-tab[data-panel="layers"]').click();
