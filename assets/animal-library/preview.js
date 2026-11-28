/* Independent, read-only asset reviewer. No game or editor storage is accessed. */
(() => {
  'use strict';
  const data = window.ANIMAL_LIBRARY;
  const $ = id => document.getElementById(id);
  if (!data || !Array.isArray(data.animals)) { $('load-error').hidden = false; return; }
  const animals = [...data.animals].sort((a, b) => a.displayNumber - b.displayNumber);
  const categories = Array.isArray(data.categories) ? data.categories : [];
  const metadata = data.metadataById || {};
  const quality = window.ANIMAL_LIBRARY_QUALITY;
  const qualityMatchesCatalog = quality?.assetVersion === data.assetVersion && quality?.stage === data.stage && quality?.databaseSha256 === data.sourceDatabaseSha256;
  const sizes = {small: {label: 'S', side: 22, range: '300–400'}, medium: {label: 'M', side: 26, range: '400–500'}, large: {label: 'L', side: 28, range: '500–600'}};
  let selected = animals.find(a => a.status === 'ready')?.animalId || animals[0]?.animalId;
  let size = 'large', category = 'all', query = '', status = 'all';
  const readyCount = animals.filter(a => a.status === 'ready').length;
  $('ready-count').textContent = readyCount;
  $('image-count').textContent = readyCount * 5;
  $('pending-count').textContent = animals.length - readyCount;
  $('status-filter').options[1].textContent = `已制作的 ${readyCount} 种动物`;
  function node(tag, className, text) { const n = document.createElement(tag); if(className) n.className=className; if(text !== undefined) n.textContent=text; return n; }
  function append(parent, ...children) { children.filter(Boolean).forEach(child => parent.append(child)); return parent; }
  function path(value) { if(typeof value !== 'string' || !value || /^(?:[a-z]+:|\/|\\)/i.test(value) || value.split(/[\\/]/).includes('..')) return null; return value.replaceAll('\\','/'); }
  function number(value, decimals=0) { return Number.isFinite(Number(value)) && value !== null && value !== '' ? Number(value).toFixed(decimals) : '待检测'; }
  function metaFor(animal) { return metadata[animal.animalId] || animal.metadata || {}; }
  function qualityFor(animal) { return qualityMatchesCatalog ? quality.animalsById?.[animal.animalId] : null; }
  function hasQualityRecord(animal, key) {
    const q=qualityFor(animal);
    return q?.status==='ready' && (key?[key]:['small','medium','large','collection','silhouette']).every(k=>q.variants?.[k]?.path===animal.files?.[k] && typeof q.variants?.[k]?.passed==='boolean');
  }
  function variantFor(animal, key=size) { const m=metaFor(animal); return hasQualityRecord(animal,key)?qualityFor(animal).variants[key]:(m.variants?.[key] || m.sizes?.[key] || {}); }
  function errorList(animal, key) {
    const m=metaFor(animal), q=qualityFor(animal);
    return [...new Set([...(m.errors || []),...(key?(m.variants?.[key]?.errors || []):Object.values(m.variants || {}).flatMap(v=>v.errors || [])),...(qualityMatchesCatalog?(quality.errors || []):[]),...(q?.errors || []),...(key?(q?.variants?.[key]?.errors || []):Object.values(q?.variants || {}).flatMap(v=>v.errors || []))])];
  }
  function warningList(animal,key) { const m=metaFor(animal),q=qualityFor(animal);return [...new Set([...(m.warnings || []),...(m.variants?.[key]?.warnings || []),...(q?.warnings || []),...(q?.variants?.[key]?.warnings || []),...(qualityMatchesCatalog?(quality.warnings || []):[])])]; }
  function categoryName(id) { return categories.find(c => (c.categoryId || c.id) === id)?.name || id; }
  function padded(animal) { return String(animal.displayNumber).padStart(3,'0'); }
  function checked(animal,key=size) { const q=qualityFor(animal);return hasQualityRecord(animal,key) && q.passed===true && q.variants[key].passed===true && errorList(animal,key).length===0; }
  function image(src, alt, className) {
    const img=node('img',className); img.alt=alt; img.loading='lazy'; const safe=path(src);
    if(safe) img.src=safe;
    img.addEventListener('error',()=> { const fallback=node('span','asset-missing','素材文件未找到'); img.replaceWith(fallback); },{once:true});
    if(!safe) return node('span','asset-missing','素材路径待补充');
    return img;
  }
  function download(src, label, primary=false) {
    const safe=path(src); if(!safe) return null;
    const a=node('a',`download-link${primary?' primary':''}`,label); a.href=safe; a.download=safe.split('/').pop(); return a;
  }
  function setCategory(value) { category=value; renderCategories(); renderList(); }
  function renderCategories() {
    const area=$('categories'); area.replaceChildren();
    [{categoryId:'all',name:'全部分类'},...categories].forEach(c=> {
      const id=c.categoryId || c.id; const b=node('button','',c.name); b.type='button'; b.setAttribute('aria-pressed',String(category===id)); b.onclick=()=>setCategory(id); area.append(b);
    });
  }
  function renderList() {
    const filtered=animals.filter(a=> {
      const searchText=`${a.name} ${a.animalId} ${a.displayNumber} ${padded(a)} ${categoryName(a.categoryId)}`.toLowerCase();
      return (category==='all'||a.categoryId===category) && (!query||searchText.includes(query)) && (status==='all'||(status==='issues'?a.status==='ready'&&errorList(a).length>0:status==='unchecked'?a.status==='ready'&&!hasQualityRecord(a):a.status===status));
    });
    $('result-count').textContent=`${filtered.length} / ${animals.length}`;
    if(filtered.length && !filtered.some(a=>a.animalId===selected)) {
      selected=filtered[0].animalId;
      renderDetail();
    }
    const list=$('animal-list'); list.replaceChildren();
    if(!filtered.length) list.append(node('p','empty-results',status==='issues'?'当前筛选中未发现检测不合格素材。尚未生产的动物不计入质量通过项。':'没有匹配的动物，请调整名称、分类或状态。'));
    filtered.forEach(a=> {
      const b=node('button',`animal-item${a.animalId===selected?' active':''}`); b.type='button'; b.setAttribute('aria-pressed',String(a.animalId===selected)); b.setAttribute('aria-label',`${a.name}，图鉴编号${padded(a)}，${a.status==='ready'?'已制作':'尚未生产'}`);
      const thumb=node('span','animal-thumb'); if(a.status==='ready') thumb.append(image(a.files?.large,`${a.name} L 版缩略图`)); else thumb.append(node('span','pending-thumb',padded(a)));
      const label=node('span'); label.append(node('span','animal-label',a.name)); const code=node('span','animal-code'); append(code,node('span','',`#${padded(a)}`),node('span',a.status==='ready'?'ready-label':'',a.status==='ready'?'已制作':'待生产')); label.append(code); append(b,thumb,label);
      b.onclick=()=>{selected=a.animalId; renderList(); renderDetail();}; list.append(b);
    });
  }
  function renderPending(animal) {
    const wrap=node('div','empty-detail'), inner=node('div','empty-detail-inner');
    append(inner,node('span','pill neutral','尚未生产'),node('h2','',animal.name),node('p','',`${categoryName(animal.categoryId)} · 图鉴编号 ${padded(animal)}`));
    const placeholder=node('div','pending-box'); append(placeholder,node('strong','',padded(animal)),node('p','','此处保留原资料库映射，不放置临时动物图片。')); inner.append(placeholder);
    append(inner,node('p','pending-identity',animal.animalId),node('p','',`当前已制作 ${readyCount} 种动物，此动物尚未完成。请以文件及检测报告为准。`));
    const b=node('button','','查看已制作样例'); b.style.marginTop='20px'; b.onclick=()=>{status='ready';category='all';query='';$('search').value='';$('status-filter').value=status;selected=animals.find(a=>a.status==='ready')?.animalId;renderCategories();renderList();renderDetail();}; inner.append(b); wrap.append(inner); return wrap;
  }
  function renderDetail() {
    const area=$('detail'); area.replaceChildren(); const animal=animals.find(a=>a.animalId===selected); if(!animal) return;
    if(animal.status!=='ready') {area.append(renderPending(animal)); return;}
    const meta=metaFor(animal), variant=variantFor(animal), config=sizes[size], errors=errorList(animal,size), warnings=warningList(animal,size);
    const header=node('div','detail-head'), identity=node('div'), title=node('div','detail-title');
    append(title,node('span','catalog-number',`#${padded(animal)}`),node('h2','',animal.name),node('span',`pill ${errors.length?'error':checked(animal)?'success':'neutral'}`,errors.length?'需修复':checked(animal)?'数值检测通过':'待检测'));
    append(identity,title,node('p','animal-id',animal.animalId),node('span','category-name',categoryName(animal.categoryId))); append(header,identity,download(animal.files?.[size],`下载 ${config.label} 版 PNG`,true)); area.append(header);
    if(!hasQualityRecord(animal,size)) area.append(node('p','notice','尚无与当前目录及文件路径匹配的检测记录。旧制作元数据仅供参考，请运行 art-tools/validate_library.py 并刷新本页后复核。'));
    else area.append(node('p','color-footnote',`最近检测：${quality.checkedAt || '时间未记录'}。本页展示该次实际检测；修改 PNG 后须重新运行质量检查并刷新。`));
    const workspace=node('div','workspace'), canvasPanel=node('div','canvas-panel'), toolbar=node('div','panel-top'), segment=node('div','segment'); segment.setAttribute('role','group');segment.setAttribute('aria-label','素材尺寸');
    Object.entries(sizes).forEach(([key,cfg])=> { const b=node('button','',`${cfg.label} · ${cfg.side}×${cfg.side}`); b.type='button'; b.setAttribute('aria-pressed',String(size===key)); b.onclick=()=>{size=key;renderDetail();}; segment.append(b); });
    append(toolbar,segment,node('span','canvas-caption','最近邻像素预览')); canvasPanel.append(toolbar);
    const stage=node('div','pixel-stage checker'); append(stage,image(animal.files?.[size],`${animal.name} ${config.label} 版放大像素图`),node('span','stage-label','透明背景 · 仅预览底纹')); canvasPanel.append(stage);
    const native=node('div','native-block'), nativeText=node('div','native-copy'); append(nativeText,node('strong','',`原生 ${variant.width || config.side} × ${variant.height || config.side} 像素`),node('p','','右侧按 1 个图像像素 = 1 个 CSS 像素显示。')); const nativeBox=node('div','native-box checker'), nativeImage=image(animal.files?.[size],`${animal.name} ${config.label} 版原生尺寸`);nativeImage.style.width=`${variant.width || config.side}px`;nativeImage.style.height=`${variant.height || config.side}px`;nativeBox.append(nativeImage);append(native,nativeText,nativeBox);canvasPanel.append(native);
    const stats=node('div','stats-panel'), statsTop=node('div','stats-top');append(statsTop,node('h3','','规格与色彩'),node('span','muted',`${config.label} 版`));stats.append(statsTop);
    const metrics=node('div','metric-grid');[
      ['有效像素',number(variant.effectivePixels),`目标 ${config.range}`],['有效颜色',number(variant.colorCount),'固定六色'],['最小 ΔE00',number(variant.minDeltaE00,2),'最低 20'],['透明边缘',variant.semiTransparentPixels===0 || variant.halfAlphaPixels===0 || variant.checks?.binaryAlpha===true?'纯透明':checked(animal)&&!errors.some(e=>/alpha|半透明|透明度/i.test(String(e)))?'见检测报告':'待检测','无抗锯齿']
    ].forEach(([label,value,hint])=>{const box=node('div');append(box,node('span','metric-label',label),node('strong','metric-value',value),node('span','metric-label',hint));metrics.append(box);});stats.append(metrics);
    const paletteTitle=node('div','palette-heading');append(paletteTitle,node('h3','','六色分布'),node('span','','像素 / 占比'));stats.append(paletteTitle);
    const palette=Array.isArray(variant.palette)?variant.palette:[], bar=node('div','distribution'), rows=node('div','palette-rows');
    palette.forEach(c=>{const hex=typeof c==='string'?c:c.hex; if(!/^#[0-9a-f]{6}$/i.test(hex || '')) return; const count=c.count ?? c.pixelCount, pct=c.percentage ?? c.percent ?? (Number.isFinite(count)&&variant.effectivePixels?count/variant.effectivePixels*100:null); const bit=node('span');bit.style.backgroundColor=hex;bit.style.flex=`${pct || 0} 1 0`;bit.title=`${hex} · ${number(pct,1)}%`;bar.append(bit);const row=node('div','color-row'),swatch=node('span','color-swatch');swatch.style.backgroundColor=hex;append(row,swatch,node('span','color-hex',hex.toUpperCase()),node('span','color-count',number(count)),node('span','color-pct',`${number(pct,1)}%`));rows.append(row);});append(stats,bar,rows,node('p','color-footnote','ΔE00 使用 CIEDE2000；两两比较取最小值。每色占比建议 ≥ 3%。颜色模拟用于辅助审阅，不等同于可访问性保证。'));append(workspace,canvasPanel,stats);area.append(workspace);
    if(errors.length || warnings.length){const notice=node('div',`notice${errors.length?' error':''}`);notice.append(node('strong','',errors.length?'检测发现需修复项':'人工审阅提示'));const ul=node('ul');[...new Set([...errors,...warnings])].forEach(message=>ul.append(node('li','',typeof message==='string'?message:JSON.stringify(message))));notice.append(ul);area.append(notice);}
    const a11y=node('section','section'),a11yHeading=node('div','section-heading');append(a11yHeading,node('h3','','灰度与色觉模拟'),node('p','','基于 L 版，辅助检查区域区分度，不计入六色素材。'));a11y.append(a11yHeading);const simulationGrid=node('div','accessibility-grid');
    [['grayscale','灰度','亮度对照'],['protanopia','红色觉缺陷','Protanopia'],['deuteranopia','绿色觉缺陷','Deuteranopia'],['tritanopia','蓝色觉缺陷','Tritanopia']].forEach(([key,label,english])=>{const card=node('div','simulation-card'),imgWrap=node('div','simulation-image checker');const source=meta.previews?.[key] || meta.variants?.large?.previews?.[key] || meta.variants?.large?.simulations?.[key] || `${animal.directory}/previews/large-${key}.png`;imgWrap.append(image(source,`${animal.name} ${label}模拟预览`));const caption=node('div','simulation-label',label);caption.append(node('span','',english));append(card,imgWrap,caption);simulationGrid.append(card);});a11y.append(simulationGrid);area.append(a11y);
    const collection=node('section','section'),collectionHeading=node('div','section-heading');append(collectionHeading,node('h3','','图鉴素材'),node('p','','512 × 512 PNG · 最近邻放大 · 展示图与剪影共用轮廓'));collection.append(collectionHeading);const collectionGrid=node('div','collection-grid');
    [['collection','图鉴展示图','完整轮廓与六色表现'],['silhouette','图鉴剪影','单色填充 · 透明背景']].forEach(([key,label,desc])=>{const card=node('div','collection-card'),imageWrap=node('div','collection-image checker');imageWrap.append(image(animal.files?.[key],`${animal.name}${label}`));const caption=node('div','collection-caption'),text=node('div');append(text,node('strong','',label),node('p','',desc));const link=download(animal.files?.[key],'下载 PNG');if(link)link.className='';append(caption,text,link);append(card,imageWrap,caption);collectionGrid.append(card);});collection.append(collectionGrid);area.append(collection);
  }
  $('search').addEventListener('input',event=>{query=event.target.value.trim().toLowerCase();renderList();});
  $('status-filter').addEventListener('change',event=>{status=event.target.value;renderList();});
  renderCategories();renderList();renderDetail();
})();
