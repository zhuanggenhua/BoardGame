const params = new URLSearchParams(window.location.search);
const staticListUrl = document.querySelector('meta[name="e2e-viewer-list"]')?.content ?? "";
const directory = params.get("dir") ?? "";
const directoryKey = params.get("key") ?? "";
const focusPath = params.get("focus") ?? "";
const selectedPaths = params.getAll("show").filter(Boolean);
const directoryLabel = document.querySelector("#directory");
const board = document.querySelector("#board");
const viewport = document.querySelector("#viewport");
const summary = document.querySelector("#summary");
const selection = document.querySelector("#selection");
const refreshButton = document.querySelector("#refresh");
const autoRefresh = document.querySelector("#autoRefresh");
const zoomInButton = document.querySelector("#zoomIn");
const zoomOutButton = document.querySelector("#zoomOut");
const fitViewButton = document.querySelector("#fitView");
const resetViewButton = document.querySelector("#resetView");
const copyTextButton = document.querySelector("#copyText");
const indexPanel = document.querySelector("#indexPanel");
const toggleIndexButton = document.querySelector("#toggleIndex");
const indexMeta = document.querySelector("#indexMeta");
const indexList = document.querySelector("#indexList");
const indexSearch = document.querySelector("#indexSearch");
const clearIndexSearchButton = document.querySelector("#clearIndexSearch");
const indexResizeHandle = document.querySelector("#indexResizeHandle");
const empty = document.querySelector("#empty");
const imageDetail = document.querySelector("#imageDetail");
const imageDetailTitle = document.querySelector("#imageDetailTitle");
const imageDetailDescription = document.querySelector("#imageDetailDescription");
const imageDetailEffect = document.querySelector("#imageDetailEffect");
const imageDetailEffectText = document.querySelector("#imageDetailEffectText");
const imageDetailClose = document.querySelector("#imageDetailClose");
const imageDetailPrevious = document.querySelector("#imageDetailPrevious");
const imageDetailNext = document.querySelector("#imageDetailNext");
const imageDetailViewport = document.querySelector("#imageDetailViewport");
const imageDetailSummary = document.querySelector("#imageDetailSummary");
const imageDetailPosition = document.querySelector("#imageDetailPosition");

const MIN_SCALE = 0.12;
const TILE_WIDTH = 360;
const TILE_GAP = 26;
const LABEL_HEIGHT = 34;
const BOARD_PADDING = 60;
const RENDER_MARGIN = 700;
const MEDIA_LOAD_SCALE = 0.28;
const MAX_MEDIA_TILES = 80;
const MAX_RENDER_TILES = 480;
const DRAG_THRESHOLD = 4;
const FOCUS_SCALE = 0.72;
const INDEX_COLLAPSED_STORAGE_KEY = "boardgame:e2e-image-viewer:index-collapsed";
const INDEX_WIDTH_STORAGE_KEY = "boardgame:e2e-image-viewer:index-width";
const INDEX_MIN_WIDTH = 140;
const INDEX_MAX_WIDTH = 600;
const VIEWPORT_MIN_WIDTH = 180;

let items = [];
let positionedItems = [];
let selectedPath = "";
let indexMatchedCount = 0;
let indexWidth = 360;
let indexResizeState = null;
let transform = { x: 64, y: 48, scale: 0.72 };
let boardSize = { width: 1, height: 1 };
let dragState = null;
let visibleRenderFrame = 0;
let renderedTiles = new Map();
let renderStats = { visible: 0, mounted: 0, loaded: 0 };
let listSignature = "";
let hasLoadedDirectory = false;
let directoryLoadPromise = null;
let suppressTileClickUntil = 0;
let indexCollapsed = false;
let lastAppliedFocusToken = "";
let detailItem = null;
let detailMediaElement = null;
let detailTransform = { x: 0, y: 0, scale: 1 };
let detailNaturalSize = { width: 1, height: 1 };
let detailDragState = null;

const clamp = (value, min, max) => Math.min(max, Math.max(min, value));
const clampScale = (value) => Math.max(MIN_SCALE, value);

const formatBytes = (value) => {
  if (!Number.isFinite(value)) return "";
  if (value < 1024) return `${value} B`;
  if (value < 1024 * 1024) return `${(value / 1024).toFixed(1)} KB`;
  return `${(value / 1024 / 1024).toFixed(1)} MB`;
};

const formatTime = (value) => {
  if (!value) return "";
  return new Date(value).toLocaleString("zh-CN", { hour12: false });
};

const displayTitle = (item) => {
  const title = (item.displayTitle || item.relativePath).replace(/^\d+\s*[·.、_-]\s*/, "");
  const position = items.indexOf(item);
  return position < 0 ? title : `${String(position + 1).padStart(2, "0")} · ${title}`;
};

const displayDescription = (item) => item.description || "";

const mediaTitle = (item) => [
  displayTitle(item),
  displayDescription(item),
  `${formatBytes(item.size)} · ${formatTime(item.modifiedAt)}`,
].filter(Boolean).join("\n");

const readIndexCollapsed = () => {
  try {
    return window.localStorage.getItem(INDEX_COLLAPSED_STORAGE_KEY) === "true";
  } catch {
    return false;
  }
};

const writeIndexCollapsed = (collapsed) => {
  try {
    window.localStorage.setItem(INDEX_COLLAPSED_STORAGE_KEY, String(collapsed));
  } catch {
    // localStorage 不可用时仍允许本次页面内收起。
  }
};

const readIndexWidth = () => {
  try {
    const storedWidth = Number(window.localStorage.getItem(INDEX_WIDTH_STORAGE_KEY));
    return Number.isFinite(storedWidth) && storedWidth > 0 ? storedWidth : null;
  } catch {
    return null;
  }
};

const writeIndexWidth = (width) => {
  try {
    window.localStorage.setItem(INDEX_WIDTH_STORAGE_KEY, String(Math.round(width)));
  } catch {
    // localStorage 不可用时仍允许本次页面内调整宽度。
  }
};

const getIndexWidthBounds = () => {
  const max = Math.max(INDEX_MIN_WIDTH, Math.min(INDEX_MAX_WIDTH, window.innerWidth - VIEWPORT_MIN_WIDTH));
  return { min: Math.min(INDEX_MIN_WIDTH, max), max };
};

const applyIndexWidth = (width, { persist = false } = {}) => {
  const { min, max } = getIndexWidthBounds();
  indexWidth = Math.round(clamp(width, min, max));
  indexPanel.style.setProperty("--index-panel-width", `${indexWidth}px`);
  indexResizeHandle.setAttribute("aria-valuemin", String(min));
  indexResizeHandle.setAttribute("aria-valuemax", String(max));
  indexResizeHandle.setAttribute("aria-valuenow", String(indexWidth));
  indexResizeHandle.setAttribute("aria-valuetext", `${indexWidth} 像素`);
  if (persist) writeIndexWidth(indexWidth);
};

const initializeIndexWidth = () => {
  const storedWidth = readIndexWidth();
  const defaultWidth = Number.parseFloat(getComputedStyle(indexPanel).flexBasis) || 360;
  applyIndexWidth(storedWidth ?? defaultWidth);
};

const applyIndexCollapsed = (collapsed) => {
  indexCollapsed = collapsed;
  indexPanel.classList.toggle("collapsed", collapsed);
  toggleIndexButton.textContent = collapsed ? ">" : "<";
  toggleIndexButton.title = collapsed ? "展开截图索引" : "收起截图索引";
  toggleIndexButton.setAttribute("aria-label", collapsed ? "展开截图索引" : "收起截图索引");
  toggleIndexButton.setAttribute("aria-expanded", String(!collapsed));
};

const signatureForItems = (nextItems) => (
  nextItems.map((item) => `${item.relativePath}:${item.modifiedAt}:${item.size}:${item.displayTitle ?? ""}:${item.description ?? ""}:${item.effectReference ?? ""}`).join("|")
);

const updateSummary = () => {
  const zoom = Math.round(transform.scale * 100);
  summary.textContent = `${items.length} 个媒体文件 · 当前挂载 ${renderStats.mounted}/${renderStats.visible} 张 · 加载图片 ${renderStats.loaded} 张 · 缩放 ${zoom}%`;
};

const updateDetailSummary = () => {
  if (!detailItem) {
    imageDetailSummary.textContent = "点击图片后加载原图。";
    imageDetailPosition.textContent = "";
    return;
  }
  const width = Math.round(detailNaturalSize.width);
  const height = Math.round(detailNaturalSize.height);
  const zoom = Math.round(detailTransform.scale * 100);
  imageDetailSummary.textContent = `${width}×${height} 原图 · 缩放 ${zoom}%`;
};

const updateDetailNavigation = () => {
  const index = detailItem ? items.findIndex((item) => item.relativePath === detailItem.relativePath) : -1;
  const hasCurrentItem = index >= 0;
  const hasPreviousItem = hasCurrentItem && index > 0;
  const hasNextItem = hasCurrentItem && index < items.length - 1;
  imageDetailPrevious.disabled = !hasPreviousItem;
  imageDetailNext.disabled = !hasNextItem;
  imageDetailPosition.textContent = hasCurrentItem ? `${index + 1} / ${items.length}` : "";
  imageDetailPrevious.title = hasPreviousItem ? "上一张图片" : "已经是第一张";
  imageDetailNext.title = hasNextItem ? "下一张图片" : "已经是最后一张";
};

const applyTransform = () => {
  board.style.transform = `translate(${transform.x}px, ${transform.y}px) scale(${transform.scale})`;
  scheduleVisibleRender();
};

const applyDetailTransform = () => {
  if (!detailMediaElement) return;
  if (detailMediaElement instanceof HTMLVideoElement) {
    // 视频控件必须按实际显示尺寸布局，否则原生控制条也会被 transform 缩小。
    detailMediaElement.style.width = `${detailNaturalSize.width * detailTransform.scale}px`;
    detailMediaElement.style.height = `${detailNaturalSize.height * detailTransform.scale}px`;
    detailMediaElement.style.transform = `translate(${detailTransform.x}px, ${detailTransform.y}px)`;
  } else {
    detailMediaElement.style.transform = `translate(${detailTransform.x}px, ${detailTransform.y}px) scale(${detailTransform.scale})`;
  }
  updateDetailSummary();
};

const clampDetailScale = (value) => Math.max(0.05, value);

const detailMediaDimensions = (media) => {
  if (media instanceof HTMLVideoElement) {
    return { width: media.videoWidth || 1, height: media.videoHeight || 1 };
  }
  return { width: media.naturalWidth || 1, height: media.naturalHeight || 1 };
};

const detailFitScale = (naturalSize, availableWidth, availableHeight) => Math.min(
  1,
  availableWidth / Math.max(1, naturalSize.width),
  availableHeight / Math.max(1, naturalSize.height),
);

const fitDetailMedia = () => {
  if (!detailMediaElement) return;
  detailNaturalSize = detailMediaDimensions(detailMediaElement);
  const availableWidth = Math.max(1, imageDetailViewport.clientWidth - 64);
  const availableHeight = Math.max(1, imageDetailViewport.clientHeight - 64);
  detailTransform.scale = detailFitScale(detailNaturalSize, availableWidth, availableHeight);
  detailTransform.x = (imageDetailViewport.clientWidth - detailNaturalSize.width * detailTransform.scale) / 2;
  detailTransform.y = (imageDetailViewport.clientHeight - detailNaturalSize.height * detailTransform.scale) / 2;
  applyDetailTransform();
};

const closeDetail = () => {
  detailDragState = null;
  detailItem = null;
  detailMediaElement?.remove();
  detailMediaElement = null;
  imageDetail.classList.remove("open");
  imageDetail.setAttribute("aria-hidden", "true");
  updateDetailNavigation();
  updateDetailSummary();
};

const openDetail = (item) => {
  if (!item) return;
  detailDragState = null;
  detailItem = item;
  detailMediaElement?.remove();
  updateDetailNavigation();

  const media = item.kind === "video" ? document.createElement("video") : document.createElement("img");
  media.className = "image-detail-media";
  media.src = item.url;
  media.draggable = false;
  if (item.kind === "video") {
    media.controls = true;
    media.preload = "auto";
    media.playsInline = true;
    media.setAttribute("aria-label", `播放视频：${displayTitle(item)}`);
  } else {
    media.alt = displayTitle(item);
    media.decoding = "sync";
  }

  detailMediaElement = media;
  imageDetailTitle.textContent = displayTitle(item);
  imageDetailDescription.textContent = displayDescription(item);
  imageDetailEffect.open = false;
  imageDetailEffect.hidden = !item.effectReference;
  imageDetailEffectText.textContent = item.effectReference || "";
  imageDetailViewport.replaceChildren(media);
  imageDetail.classList.add("open");
  imageDetail.setAttribute("aria-hidden", "false");
  imageDetailSummary.textContent = "正在加载原图...";

  const onReady = () => {
    if (detailItem?.relativePath !== item.relativePath) return;
    fitDetailMedia();
  };
  if (item.kind === "video") {
    media.addEventListener("loadedmetadata", onReady, { once: true });
  } else {
    media.addEventListener("load", onReady, { once: true });
  }
  if (item.kind !== "video" && media.complete) {
    onReady();
  }
};

const navigateDetail = (offset) => {
  if (!detailItem) return;
  const currentIndex = items.findIndex((item) => item.relativePath === detailItem.relativePath);
  const nextItem = items[currentIndex + offset];
  if (!nextItem) return;
  selectItem(nextItem);
  openDetail(nextItem);
};

const zoomDetailAt = (clientX, clientY, nextScale) => {
  if (!detailMediaElement) return;
  const rect = imageDetailViewport.getBoundingClientRect();
  const oldScale = detailTransform.scale;
  const scale = clampDetailScale(nextScale);
  const px = clientX - rect.left;
  const py = clientY - rect.top;
  const mediaX = (px - detailTransform.x) / oldScale;
  const mediaY = (py - detailTransform.y) / oldScale;
  detailTransform = {
    x: px - mediaX * scale,
    y: py - mediaY * scale,
    scale,
  };
  applyDetailTransform();
};

const estimateMediaHeight = (item) => {
  if (item.kind === "video") return 236;
  if (item.relativePath.toLowerCase().endsWith(".gif")) return 236;
  return 236;
};

const chooseColumnCount = () => {
  if (items.length <= 1) return 1;
  const viewportRatio = clamp(viewport.clientWidth / Math.max(1, viewport.clientHeight), 1, 2.2);
  return clamp(Math.ceil(Math.sqrt(items.length * viewportRatio)), 1, 20);
};

const layoutItems = () => {
  const columns = chooseColumnCount();
  const positioned = [];
  const columnHeights = Array.from({ length: columns }, () => BOARD_PADDING);

  for (const item of items) {
    let column = 0;
    for (let index = 1; index < columnHeights.length; index += 1) {
      if (columnHeights[index] < columnHeights[column]) {
        column = index;
      }
    }

    const height = estimateMediaHeight(item) + LABEL_HEIGHT;
    const x = BOARD_PADDING + column * (TILE_WIDTH + TILE_GAP);
    const y = columnHeights[column];
    columnHeights[column] += height + TILE_GAP;
    positioned.push({ item, x, y, width: TILE_WIDTH, height });
  }

  boardSize = {
    width: BOARD_PADDING * 2 + columns * TILE_WIDTH + Math.max(0, columns - 1) * TILE_GAP,
    height: Math.max(...columnHeights, 1) + BOARD_PADDING,
  };
  return positioned;
};

const getVisibleBoardRect = () => ({
  left: (-transform.x) / transform.scale - RENDER_MARGIN,
  top: (-transform.y) / transform.scale - RENDER_MARGIN,
  right: (viewport.clientWidth - transform.x) / transform.scale + RENDER_MARGIN,
  bottom: (viewport.clientHeight - transform.y) / transform.scale + RENDER_MARGIN,
});

const intersectsVisibleRect = (entry, rect) => (
  entry.x <= rect.right
  && entry.x + entry.width >= rect.left
  && entry.y <= rect.bottom
  && entry.y + entry.height >= rect.top
);

const distanceToRectCenter = (entry, rect) => {
  const centerX = (rect.left + rect.right) / 2;
  const centerY = (rect.top + rect.bottom) / 2;
  const tileCenterX = entry.x + entry.width / 2;
  const tileCenterY = entry.y + entry.height / 2;
  return Math.hypot(tileCenterX - centerX, tileCenterY - centerY);
};

const chooseRenderEntries = (visibleEntries, rect) => {
  if (visibleEntries.length <= MAX_RENDER_TILES) return visibleEntries;
  return [...visibleEntries]
    .sort((left, right) => distanceToRectCenter(left, rect) - distanceToRectCenter(right, rect))
    .slice(0, MAX_RENDER_TILES);
};

const createTile = (entry, shouldLoadMedia) => {
  const tile = document.createElement("button");
  tile.type = "button";
  tile.className = "tile";
  tile.dataset.loadMode = shouldLoadMedia ? "media" : "placeholder";
  if (!shouldLoadMedia) {
    tile.classList.add("placeholder");
  }
  tile.dataset.path = entry.item.relativePath;
  tile.title = mediaTitle(entry.item);
  updateTilePosition(tile, entry);

  if (shouldLoadMedia) {
    const media = entry.item.kind === "video" ? document.createElement("video") : document.createElement("img");
    media.src = entry.item.url;
    if (entry.item.kind === "video") {
      media.muted = true;
      media.preload = "metadata";
      media.playsInline = true;
      media.setAttribute("aria-label", `打开视频详情：${displayTitle(entry.item)}`);
    } else {
      media.alt = displayTitle(entry.item);
      media.loading = "lazy";
      media.decoding = "async";
      media.draggable = false;
    }
    tile.append(media);
  } else {
    const placeholder = document.createElement("span");
    placeholder.className = "tile-placeholder";
    placeholder.textContent = "放大后加载";
    tile.append(placeholder);
  }

  const label = document.createElement("span");
  label.className = "tile-label";
  label.textContent = displayTitle(entry.item);

  tile.append(label);
  tile.addEventListener("click", (event) => {
    if (performance.now() < suppressTileClickUntil) {
      event.preventDefault();
      return;
    }
    selectItem(entry.item);
    openDetail(entry.item);
  });
  tile.addEventListener("dblclick", (event) => {
    if (performance.now() < suppressTileClickUntil) {
      event.preventDefault();
      return;
    }
    copyPath(entry.item);
  });
  return tile;
};

const updateIndexSelection = () => {
  for (const entry of indexList.querySelectorAll(".index-item")) {
    entry.classList.toggle("selected", entry.dataset.path === selectedPath);
  }
};

const updateTilePosition = (tile, entry) => {
  tile.style.left = `${entry.x}px`;
  tile.style.top = `${entry.y}px`;
  tile.style.width = `${entry.width}px`;
  tile.style.height = `${entry.height}px`;
};

const selectItem = (item, announce = true) => {
  selectedPath = item?.relativePath ?? "";
  copyTextButton.disabled = !item;
  copyTextButton.title = item ? `复制当前截图的标题和说明：${displayTitle(item)}` : "当前没有可复制文字";
  for (const tile of board.querySelectorAll(".tile")) {
    tile.classList.toggle("selected", tile.dataset.path === selectedPath);
  }
  updateIndexSelection();
  if (!item) {
    selection.textContent = "拖拽画布或图片平移，滚轮缩放。";
    return;
  }
  if (announce) {
    const description = displayDescription(item);
    selection.textContent = `${displayTitle(item)}${description ? ` · ${description}` : ""}`;
  }
};

const copyPath = async (item) => {
  if (!item) return;
  try {
    await navigator.clipboard.writeText(item.absolutePath);
    selection.textContent = `已复制本地路径：${displayTitle(item)}`;
  } catch (error) {
    selection.textContent = `复制失败，请检查浏览器剪贴板权限：${displayTitle(item)}`;
    throw error;
  }
};

const copyItemText = async (item) => {
  if (!item) {
    selection.textContent = "当前没有可复制文字";
    return;
  }
  const text = [displayTitle(item), displayDescription(item)].filter(Boolean).join("\n");
  try {
    await navigator.clipboard.writeText(text);
    selection.textContent = `已复制文字：${displayTitle(item)}`;
  } catch (error) {
    selection.textContent = `复制失败，请检查浏览器剪贴板权限：${displayTitle(item)}`;
    throw error;
  }
};

const centerItem = (item) => {
  const entry = positionedItems.find((candidate) => candidate.item.relativePath === item.relativePath);
  if (!entry) return;
  const scale = clampScale(Math.max(transform.scale, FOCUS_SCALE));
  transform = {
    x: viewport.clientWidth / 2 - (entry.x + entry.width / 2) * scale,
    y: viewport.clientHeight / 2 - (entry.y + entry.height / 2) * scale,
    scale,
  };
  applyTransform();
};

const focusItem = (item) => {
  selectItem(item);
  centerItem(item);
};

const renderIndex = () => {
  const searchTerm = indexSearch.value.trim().toLocaleLowerCase();
  const visibleItems = searchTerm
    ? items.filter((item) => [item.displayTitle || item.relativePath, displayDescription(item), item.relativePath]
      .some((value) => value.toLocaleLowerCase().includes(searchTerm)))
    : items;

  indexList.textContent = "";
  clearIndexSearchButton.hidden = searchTerm.length === 0;
  if (searchTerm) {
    indexMeta.textContent = `${visibleItems.length} / ${items.length} 张匹配`;
  } else if (indexMatchedCount > 0) {
    indexMeta.textContent = `${items.length} 张 · ${indexMatchedCount} 条中文说明`;
  } else {
    indexMeta.textContent = `${items.length} 张 · 未找到中文索引`;
  }

  if (searchTerm && visibleItems.length === 0) {
    const noResults = document.createElement("p");
    noResults.className = "index-empty";
    noResults.setAttribute("role", "status");
    noResults.textContent = "没有匹配的截图";
    indexList.append(noResults);
    updateIndexSelection();
    return;
  }

  for (const item of visibleItems) {
    const button = document.createElement("button");
    button.type = "button";
    button.className = "index-item";
    button.dataset.path = item.relativePath;
    button.title = `点击定位：${displayTitle(item)}；双击图片可复制本地路径`;

    const title = document.createElement("span");
    title.className = "index-item-title";
    title.textContent = displayTitle(item);
    button.append(title);

    const description = displayDescription(item);
    if (description) {
      const detail = document.createElement("span");
      detail.className = "index-item-description";
      detail.textContent = description;
      detail.title = description;
      button.append(detail);
    }

    button.addEventListener("click", () => {
      const hasSelectedText = Boolean(window.getSelection()?.toString().trim());
      focusItem(item);
      if (detailItem) {
        openDetail(item);
      }
      if (!hasSelectedText) {
        copyPath(item).catch(() => {});
      }
    });

    indexList.append(button);
  }

  updateIndexSelection();
};

const renderBoard = () => {
  board.textContent = "";
  renderedTiles = new Map();
  positionedItems = layoutItems();
  board.style.width = `${boardSize.width}px`;
  board.style.height = `${boardSize.height}px`;
  renderVisibleTiles();
  empty.classList.toggle("hidden", items.length > 0);
  selectItem(items.find((item) => item.relativePath === selectedPath) ?? items[0], false);
};

const renderVisibleTiles = () => {
  const visibleRect = getVisibleBoardRect();
  const visibleEntries = positionedItems.filter((entry) => intersectsVisibleRect(entry, visibleRect));
  const renderEntries = chooseRenderEntries(visibleEntries, visibleRect);
  const canLoadMedia = transform.scale >= MEDIA_LOAD_SCALE || renderEntries.length <= MAX_MEDIA_TILES;
  const nextKeys = new Set();
  let mediaTiles = 0;

  for (const entry of renderEntries) {
    const shouldLoadMedia = canLoadMedia && mediaTiles < MAX_MEDIA_TILES;
    const loadMode = shouldLoadMedia ? "media" : "placeholder";
    const key = entry.item.relativePath;
    const existing = renderedTiles.get(key);
    if (shouldLoadMedia) {
      mediaTiles += 1;
    }

    nextKeys.add(key);
    if (existing?.element?.dataset.loadMode === loadMode) {
      updateTilePosition(existing.element, entry);
      existing.element.title = mediaTitle(entry.item);
      existing.element.classList.toggle("selected", key === selectedPath);
      continue;
    }

    if (existing?.element) {
      existing.element.remove();
    }
    const tile = createTile(entry, shouldLoadMedia);
    tile.classList.toggle("selected", key === selectedPath);
    board.append(tile);
    renderedTiles.set(key, { element: tile });
  }

  for (const [key, rendered] of renderedTiles) {
    if (nextKeys.has(key)) continue;
    rendered.element.remove();
    renderedTiles.delete(key);
  }

  selectItem(items.find((item) => item.relativePath === selectedPath), false);
  renderStats = { visible: visibleEntries.length, mounted: renderEntries.length, loaded: mediaTiles };
  updateSummary();
};

const scheduleVisibleRender = () => {
  if (visibleRenderFrame) return;
  visibleRenderFrame = window.requestAnimationFrame(() => {
    visibleRenderFrame = 0;
    renderVisibleTiles();
  });
};

const zoomAt = (clientX, clientY, nextScale) => {
  const rect = viewport.getBoundingClientRect();
  const oldScale = transform.scale;
  const scale = clampScale(nextScale);
  const px = clientX - rect.left;
  const py = clientY - rect.top;
  const boardX = (px - transform.x) / oldScale;
  const boardY = (py - transform.y) / oldScale;
  transform = {
    x: px - boardX * scale,
    y: py - boardY * scale,
    scale,
  };
  applyTransform();
};

const fitView = () => {
  if (items.length === 0) return;
  const availableWidth = Math.max(1, viewport.clientWidth - 80);
  const availableHeight = Math.max(1, viewport.clientHeight - 80);
  const scale = clampScale(Math.min(availableWidth / boardSize.width, availableHeight / boardSize.height, 1));
  transform = {
    x: (viewport.clientWidth - boardSize.width * scale) / 2,
    y: (viewport.clientHeight - boardSize.height * scale) / 2,
    scale,
  };
  applyTransform();
};

const resetView = ({ rerender = true } = {}) => {
  transform = { x: 64, y: 48, scale: 0.72 };
  if (rerender) {
    renderBoard();
  }
  applyTransform();
};

const focusRequestFromPayload = (payload, nextItems) => {
  const stateFocusPath = payload.focus?.relativePath ?? "";
  const stateFocusToken = payload.focus?.updatedAt ? `state:${payload.focus.updatedAt}:${stateFocusPath}` : "";
  const stateFocusItem = stateFocusPath ? nextItems.find((item) => item.relativePath === stateFocusPath) : null;
  if (stateFocusItem && stateFocusToken) return { item: stateFocusItem, token: stateFocusToken };
  const urlFocusItem = focusPath ? nextItems.find((item) => item.relativePath === focusPath) : null;
  return urlFocusItem ? { item: urlFocusItem, token: `url:${focusPath}` } : null;
};

const applyFocusRequest = (request) => {
  if (!request || request.token === lastAppliedFocusToken) return false;
  focusItem(request.item);
  lastAppliedFocusToken = request.token;
  return true;
};

// 自动轮询与手动刷新共享当前读取，慢响应不能积成阻塞图片的请求队列。
const loadDirectory = ({ preserveView = true } = {}) => {
  if (directoryLoadPromise) return directoryLoadPromise;
  directoryLoadPromise = (async () => {
    const hasDirectoryTarget = Boolean(directory || directoryKey || staticListUrl);
    if (!hasLoadedDirectory) directoryLabel.textContent = hasDirectoryTarget ? "正在读取截图目录..." : "未提供目录";
    if (!hasDirectoryTarget) {
      summary.textContent = "缺少 dir 或 key 参数。";
      empty.textContent = "缺少 dir 或 key 参数。";
      return;
    }

    const previousSignature = listSignature;
    const query = new URLSearchParams();
    if (directoryKey) {
      query.set("key", directoryKey);
    } else {
      query.set("dir", directory);
    }
    if (focusPath) {
      query.set("focus", focusPath);
    }
    for (const selectedPath of selectedPaths) {
      query.append("show", selectedPath);
    }
    const response = await fetch(staticListUrl || `/api/list?${query.toString()}`, { cache: "no-store" });
    if (!response.ok) {
      const body = await response.text();
      throw new Error(body || `读取失败: ${response.status}`);
    }

    const payload = await response.json();
    const nextItems = payload.items;
    const focusRequest = focusRequestFromPayload(payload, nextItems);
    if (focusRequest && !selectedPath) {
      selectedPath = focusRequest.item.relativePath;
    }
    const nextSignature = `${payload.directory}|${signatureForItems(nextItems)}`;
    summary.dataset.directory = payload.directory;
    directoryLabel.textContent = payload.directoryTitle
      ? `${payload.directoryTitle}${payload.autoSelectedDirectory ? "（自动定位最新截图）" : ""}`
      : "端到端截图目录";

    if (hasLoadedDirectory && previousSignature === nextSignature) {
      applyFocusRequest(focusRequest);
      updateSummary();
      return;
    }

    items = nextItems;
    listSignature = nextSignature;
    hasLoadedDirectory = true;
    if (detailItem) {
      const refreshedDetailItem = nextItems.find((item) => item.relativePath === detailItem.relativePath);
      if (refreshedDetailItem) {
        detailItem = refreshedDetailItem;
        updateDetailNavigation();
      } else {
        closeDetail();
      }
    }
    renderBoard();
    indexMatchedCount = payload.indexMatchedCount ?? 0;
    renderIndex();
    if (!preserveView || previousSignature.length === 0) {
      resetView({ rerender: false });
    } else {
      applyTransform();
    }
    applyFocusRequest(focusRequest);
  })().finally(() => { directoryLoadPromise = null; });
  return directoryLoadPromise;
};

refreshButton.addEventListener("click", () => {
  loadDirectory().catch((error) => {
    summary.textContent = error instanceof Error ? error.message : String(error);
  });
});

zoomInButton.addEventListener("click", () => {
  zoomAt(viewport.clientWidth / 2, viewport.clientHeight / 2, transform.scale * 1.18);
});

zoomOutButton.addEventListener("click", () => {
  zoomAt(viewport.clientWidth / 2, viewport.clientHeight / 2, transform.scale / 1.18);
});

fitViewButton.addEventListener("click", fitView);
resetViewButton.addEventListener("click", resetView);
copyTextButton.addEventListener("click", () => {
  const item = items.find((candidate) => candidate.relativePath === selectedPath);
  copyItemText(item).catch(() => {});
});
imageDetailClose.addEventListener("click", closeDetail);
imageDetailPrevious.addEventListener("click", () => navigateDetail(-1));
imageDetailNext.addEventListener("click", () => navigateDetail(1));

imageDetailViewport.addEventListener("wheel", (event) => {
  event.preventDefault();
  event.stopPropagation();
  const direction = event.deltaY > 0 ? 0.9 : 1.1;
  zoomDetailAt(event.clientX, event.clientY, detailTransform.scale * direction);
}, { passive: false });

imageDetailViewport.addEventListener("pointerdown", (event) => {
  event.stopPropagation();
  if (event.button !== 0 && event.button !== 1) return;
  if (event.target instanceof Element && event.target.closest("video")) return;
  detailDragState = {
    pointerId: event.pointerId,
    startX: event.clientX,
    startY: event.clientY,
    originX: detailTransform.x,
    originY: detailTransform.y,
    dragging: false,
  };
  imageDetailViewport.setPointerCapture(event.pointerId);
});

imageDetailViewport.addEventListener("pointermove", (event) => {
  event.stopPropagation();
  if (!detailDragState || event.pointerId !== detailDragState.pointerId) return;
  const offsetX = event.clientX - detailDragState.startX;
  const offsetY = event.clientY - detailDragState.startY;
  if (!detailDragState.dragging && Math.hypot(offsetX, offsetY) < DRAG_THRESHOLD) return;
  detailDragState.dragging = true;
  event.preventDefault();
  imageDetailViewport.classList.add("dragging");
  detailTransform.x = detailDragState.originX + offsetX;
  detailTransform.y = detailDragState.originY + offsetY;
  applyDetailTransform();
});

const stopDetailDrag = (event) => {
  event.stopPropagation();
  if (!detailDragState || event.pointerId !== detailDragState.pointerId) return;
  if (imageDetailViewport.hasPointerCapture(event.pointerId)) {
    imageDetailViewport.releasePointerCapture(event.pointerId);
  }
  detailDragState = null;
  imageDetailViewport.classList.remove("dragging");
};

imageDetailViewport.addEventListener("pointerup", stopDetailDrag);
imageDetailViewport.addEventListener("pointercancel", stopDetailDrag);

initializeIndexWidth();
applyIndexCollapsed(readIndexCollapsed());

indexSearch.addEventListener("input", renderIndex);
clearIndexSearchButton.addEventListener("click", () => {
  indexSearch.value = "";
  renderIndex();
  indexSearch.focus();
});
indexSearch.addEventListener("keydown", (event) => {
  if (event.key !== "Escape" || !indexSearch.value) return;
  event.preventDefault();
  indexSearch.value = "";
  renderIndex();
});

indexResizeHandle.addEventListener("pointerdown", (event) => {
  if (event.button !== 0 || indexCollapsed) return;
  event.preventDefault();
  indexResizeState = { pointerId: event.pointerId, startX: event.clientX, startWidth: indexWidth };
  indexPanel.classList.add("resizing");
  indexResizeHandle.classList.add("dragging");
  indexResizeHandle.setPointerCapture(event.pointerId);
});

indexResizeHandle.addEventListener("pointermove", (event) => {
  if (!indexResizeState || event.pointerId !== indexResizeState.pointerId) return;
  event.preventDefault();
  applyIndexWidth(indexResizeState.startWidth + event.clientX - indexResizeState.startX);
  scheduleVisibleRender();
});

const finishIndexResize = (event) => {
  if (!indexResizeState || event.pointerId !== indexResizeState.pointerId) return;
  if (indexResizeHandle.hasPointerCapture(event.pointerId)) {
    indexResizeHandle.releasePointerCapture(event.pointerId);
  }
  indexResizeState = null;
  indexPanel.classList.remove("resizing");
  indexResizeHandle.classList.remove("dragging");
  writeIndexWidth(indexWidth);
  window.requestAnimationFrame(() => {
    renderBoard();
    applyTransform();
  });
};

indexResizeHandle.addEventListener("pointerup", finishIndexResize);
indexResizeHandle.addEventListener("pointercancel", finishIndexResize);
indexResizeHandle.addEventListener("keydown", (event) => {
  const { min, max } = getIndexWidthBounds();
  const step = event.shiftKey ? 48 : 16;
  let nextWidth = indexWidth;
  if (event.key === "ArrowLeft") nextWidth -= step;
  else if (event.key === "ArrowRight") nextWidth += step;
  else if (event.key === "Home") nextWidth = min;
  else if (event.key === "End") nextWidth = max;
  else return;

  event.preventDefault();
  applyIndexWidth(nextWidth, { persist: true });
  renderBoard();
  applyTransform();
});

toggleIndexButton.addEventListener("click", () => {
  applyIndexCollapsed(!indexCollapsed);
  writeIndexCollapsed(indexCollapsed);
  window.requestAnimationFrame(() => {
    renderBoard();
    applyTransform();
  });
});

viewport.addEventListener("wheel", (event) => {
  if (imageDetail.classList.contains("open")) return;
  event.preventDefault();
  const direction = event.deltaY > 0 ? 0.9 : 1.1;
  zoomAt(event.clientX, event.clientY, transform.scale * direction);
}, { passive: false });

viewport.addEventListener("click", (event) => {
  if (performance.now() >= suppressTileClickUntil) return;
  event.preventDefault();
  event.stopPropagation();
}, true);

viewport.addEventListener("dblclick", (event) => {
  if (performance.now() >= suppressTileClickUntil) return;
  event.preventDefault();
  event.stopPropagation();
}, true);

viewport.addEventListener("pointerdown", (event) => {
  if (imageDetail.classList.contains("open")) return;
  if (event.button !== 0 && event.button !== 1) return;
  if (event.button === 1) {
    event.preventDefault();
  }
  dragState = {
    pointerId: event.pointerId,
    startX: event.clientX,
    startY: event.clientY,
    originX: transform.x,
    originY: transform.y,
    dragging: false,
  };
});

viewport.addEventListener("pointermove", (event) => {
  if (!dragState || event.pointerId !== dragState.pointerId) return;
  const offsetX = event.clientX - dragState.startX;
  const offsetY = event.clientY - dragState.startY;
  if (!dragState.dragging && Math.hypot(offsetX, offsetY) < DRAG_THRESHOLD) return;
  dragState.dragging = true;
  if (!viewport.hasPointerCapture(event.pointerId)) {
    viewport.setPointerCapture(event.pointerId);
  }
  event.preventDefault();
  viewport.classList.add("dragging");
  transform.x = dragState.originX + offsetX;
  transform.y = dragState.originY + offsetY;
  applyTransform();
});

const stopDrag = (event) => {
  if (!dragState || event.pointerId !== dragState.pointerId) return;
  if (dragState.dragging) {
    suppressTileClickUntil = performance.now() + 220;
  }
  if (viewport.hasPointerCapture(event.pointerId)) {
    viewport.releasePointerCapture(event.pointerId);
  }
  dragState = null;
  viewport.classList.remove("dragging");
};

viewport.addEventListener("pointerup", stopDrag);
viewport.addEventListener("pointercancel", stopDrag);

window.addEventListener("keydown", (event) => {
  if (event.key === "Escape" && detailItem) {
    closeDetail();
    return;
  }
  if (detailItem && (event.key === "ArrowLeft" || event.key === "ArrowRight")) {
    event.preventDefault();
    navigateDetail(event.key === "ArrowLeft" ? -1 : 1);
    return;
  }
  if (detailItem && (event.key === "+" || event.key === "=" || event.key === "-")) {
    const nextScale = event.key === "-" ? detailTransform.scale / 1.18 : detailTransform.scale * 1.18;
    zoomDetailAt(imageDetailViewport.clientWidth / 2, imageDetailViewport.clientHeight / 2, nextScale);
    return;
  }
  if (event.key === "0") resetView();
  if (event.key === "f" || event.key === "F") fitView();
  if (event.key === "+" || event.key === "=") zoomAt(viewport.clientWidth / 2, viewport.clientHeight / 2, transform.scale * 1.18);
  if (event.key === "-") zoomAt(viewport.clientWidth / 2, viewport.clientHeight / 2, transform.scale / 1.18);
});

window.addEventListener("resize", () => {
  applyIndexWidth(indexWidth);
  renderBoard();
  applyTransform();
  if (detailItem) fitDetailMedia();
});

window.setInterval(() => {
  if (!autoRefresh.checked) return;
  loadDirectory().catch((error) => {
    summary.textContent = error instanceof Error ? error.message : String(error);
  });
}, 2500);

loadDirectory({ preserveView: false }).catch((error) => {
  summary.textContent = error instanceof Error ? error.message : String(error);
  empty.textContent = error instanceof Error ? error.message : String(error);
});
